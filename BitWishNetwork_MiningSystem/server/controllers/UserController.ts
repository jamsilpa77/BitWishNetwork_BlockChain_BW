/**
 * BitWishNetwork Mining System
 * User Controller
 * 
 * ⚠️ 중요 준수 사항:
 * 1. 지갑 생성 시 서버에 영구 저장 (데이터 손실 방지)
 * 2. 2차 비밀번호 해시 검증
 * 3. 추천인 코드 유효성 검사 및 보너스 관계 설정
 */

import { Request, Response } from 'express';
import crypto from 'crypto';
import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import MonthlySettlement from '../models/MonthlySettlement';
import { Transaction } from '../models/Transaction';
import SystemConfig, { getSigPolicy } from '../models/SystemConfig';
import Decimal from 'decimal.js';
import { BlockMiningService } from '../services/BlockMiningService';
import { migrationAirdropService } from '../services/MigrationAirdropService';
import { signWalletJwt } from '../middleware/authWallet';
import { COMPRESSED_PUBKEY_REGEX, buildBindingProofPayload, verifyPayloadSignature } from '../utils/signingVerifier';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const ML_DSA65_PUBLIC_KEY_BYTES = 1952;
const ML_DSA65_SIGNATURE_BYTES = 3309;
const HEX_ONLY_REGEX = /^[0-9a-fA-F]+$/;

export class UserController {

    /**
     * [공정 1 정합] 테스트넷 초기 지급(GENESIS / AUTOSEED) 원장 기록 헬퍼
     * - 중복 생성 원천 차단 (동일 지갑의 초기 FAUCET 기록이 이미 있으면 스킵)
     * - 메인넷 실자산(availableBalance)과는 network: 'TESTNET' 조건으로 100% 격리
     */
    private async recordInitialTestnetFaucetTx(walletAddress: string, amountStr: string, reason: 'GENESIS' | 'AUTOSEED'): Promise<void> {
        try {
            const cleanAddress = walletAddress.trim();
            const escaped = cleanAddress.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            const existing = await Transaction.findOne({
                recipientAddress: new RegExp('^' + escaped + '$', 'i'),
                senderAddress: 'BITWISH_TESTNET_FAUCET',
                network: 'TESTNET',
                type: 'FAUCET'
            });
            if (existing) return;

            const amtDec = new Decimal(amountStr || '100');
            const txHash = '0x' + crypto.createHash('sha256')
                .update(`TESTNET_${reason}_FAUCET:${cleanAddress.toUpperCase()}`)
                .digest('hex');

            await Transaction.create({
                txHash,
                senderAddress: 'BITWISH_TESTNET_FAUCET',
                recipientAddress: cleanAddress,
                amount: parseFloat(amtDec.toFixed(8)),
                amountStr: amtDec.toFixed(50),
                fee: 0,
                feeStr: '0.00000000000000000000000000000000000000000000000000',
                executionTimeMs: 0,
                type: 'FAUCET',
                network: 'TESTNET',
                status: 'SUCCESS',
                isFeeSplit: false,
                timestamp: new Date()
            });
        } catch (faucetTxErr) {
            console.warn('[UserController] 초기 Testnet Faucet 원장 기록 경고:', faucetTxErr);
        }
    }

    /**
     * [공정 1 수복] 사용자 지갑 50자리 초정밀 회계 정산 엔진
     * - MonthlySettlement UNLOCKED / MIGRATED 전수 합산
     * - Transaction 입출금 합산 차감/가산
     * - 15일 타임락 즉시 점검
     */
    public async calculateWalletAccounting(walletAddress: string) {
        const cleanAddress = walletAddress.trim();
        const addressRegex = new RegExp('^' + cleanAddress + '$', 'i');

        // 1. 유저 조회 및 기존 유저 테스트넷 잔액 자동 시딩 (Auto-Seed 100 Test-BW + 원장 기록)
        const user = await User.findOne({ walletAddress: addressRegex });
        const DEFAULT_TESTNET_BALANCE = '100.00000000000000000000000000000000000000000000000000';
        if (user && !user.isSystemWallet && (user.testnetAvailableBalance === undefined || user.testnetAvailableBalance === null || user.testnetAvailableBalance === '')) {
            await User.updateOne(
                { _id: user._id },
                { $set: { testnetAvailableBalance: DEFAULT_TESTNET_BALANCE } }
            );
            user.testnetAvailableBalance = DEFAULT_TESTNET_BALANCE;
            await this.recordInitialTestnetFaucetTx(user.walletAddress, DEFAULT_TESTNET_BALANCE, 'AUTOSEED');
        }

        // 2. 15일 만료 타임락 즉시 점검 (KYC 승인자 한정, 기준일: max(settledAt, kycVerifiedDate))
        // [공정 4-1] global_migration_status === true 시 65% 커뮤니티 풀 1:1 마그 에어드롭(MIGRATED) 자동 집행
        const now = new Date();
        const timelockDuration = 15 * 24 * 60 * 60 * 1000;
        const isKycApproved = Boolean(user?.isKycVerified || user?.kycApplication?.status === 'APPROVED');

        if (isKycApproved) {
            const migrationConfig = await SystemConfig.findOne({ key: 'global_migration_status' });
            const isGlobalActive = migrationConfig ? Boolean(migrationConfig.value) : false;

            const kycTime = user?.kycVerifiedDate ? new Date(user.kycVerifiedDate).getTime() : 0;
            const lockedList = await MonthlySettlement.find({
                walletAddress: addressRegex,
                migrationStatus: 'LOCKED'
            });
            const unlockIds: any[] = [];
            for (const item of lockedList) {
                const settledTime = item.settledAt
                    ? new Date(item.settledAt).getTime()
                    : (item.createdAt ? new Date(item.createdAt).getTime() : 0);
                const baseTime = Math.max(settledTime, kycTime);
                if (baseTime > 0 && (now.getTime() - baseTime) >= timelockDuration) {
                    if (isGlobalActive) {
                        await migrationAirdropService.executeAirdropForSettlement(item);
                    } else {
                        unlockIds.push(item._id);
                    }
                }
            }
            if (unlockIds.length > 0) {
                await MonthlySettlement.updateMany(
                    { _id: { $in: unlockIds } },
                    { $set: { migrationStatus: 'UNLOCKED', migrationDate: now } }
                );
            }

            // 게이트 ON 시 기존 UNLOCKED 대기 건도 소급 1:1 에어드롭 집행
            if (isGlobalActive) {
                const unmigratedUnlocked = await MonthlySettlement.find({
                    walletAddress: addressRegex,
                    migrationStatus: 'UNLOCKED',
                    $or: [
                        { migrationTxHash: { $exists: false } },
                        { migrationTxHash: null },
                        { migrationTxHash: '' }
                    ]
                });
                for (const pending of unmigratedUnlocked) {
                    await migrationAirdropService.executeAirdropForSettlement(pending);
                }
            }
        }

        // 3. 정산 장부(MonthlySettlement) 전수 집계 (50자리 정밀도)
        const settlements = await MonthlySettlement.find({ walletAddress: addressRegex });
        let totalSettled = new Decimal(0);
        let unlockedSettled = new Decimal(0);

        for (const item of settlements) {
            const itemTotal = new Decimal(item.totalAmount || '0');
            totalSettled = totalSettled.plus(itemTotal);

            if (item.migrationStatus === 'UNLOCKED' || item.migrationStatus === 'MIGRATED') {
                unlockedSettled = unlockedSettled.plus(itemTotal);
            }
        }

        // 4. P2P 거래 내역(Transaction) 출금/입금 집계 (메인넷 전용 — 테스트넷 거래 100% 격리, 50자리 amountStr/feeStr 우선)
        const sentTxs = await Transaction.find({
            senderAddress: addressRegex,
            isFeeSplit: { $ne: true },
            network: { $ne: 'TESTNET' },
            status: { $in: ['SUCCESS', 'PENDING'] }
        });

        let totalSent = new Decimal(0);
        for (const tx of sentTxs) {
            const amt = new Decimal(tx.amountStr || tx.amount || 0);
            const fee = new Decimal(tx.feeStr || tx.fee || 0);
            totalSent = totalSent.plus(amt).plus(fee);
        }

        // [공정 4-1] MIGRATION_AIRDROP은 위 unlockedSettled에 이미 포함되므로 수신 합산에서 제외해 이중 합산 원천 차단
        const receivedTxs = await Transaction.find({
            recipientAddress: addressRegex,
            network: { $ne: 'TESTNET' },
            type: { $ne: 'MIGRATION_AIRDROP' },
            status: { $in: ['SUCCESS', 'COMPLETED'] }
        });

        let totalReceived = new Decimal(0);
        for (const tx of receivedTxs) {
            const amt = new Decimal(tx.amountStr || tx.amount || 0);
            totalReceived = totalReceived.plus(amt);
        }

        // 5. 실 거래 가능한 순수 사용 가능 잔액 (availableBalance) 산출: 0 하한선 보장
        const availableBalanceDecimal = Decimal.max(
            0,
            unlockedSettled.plus(totalReceived).minus(totalSent)
        );

        return {
            walletAddress: cleanAddress,
            availableBalance: availableBalanceDecimal.toFixed(50),
            testnetAvailableBalance: new Decimal(user?.testnetAvailableBalance || DEFAULT_TESTNET_BALANCE).toFixed(50),
            totalSettledAmount: totalSettled.toFixed(50),
            unlockedSettledAmount: unlockedSettled.toFixed(50),
            totalSent: totalSent.toFixed(50),
            totalReceived: totalReceived.toFixed(50),
            user
        };
    }

    /**
     * [공정 1 수복] 사용자 상태 조회 API (/api/user/status/:walletAddress)
     */
    public async getUserStatus(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.params;
            if (!walletAddress) {
                res.status(400).json({ success: false, message: 'Wallet address required' });
                return;
            }

            const accounting = await this.calculateWalletAccounting(walletAddress);
            const user = accounting.user;

            if (!user) {
                res.status(404).json({ success: false, message: 'User not found' });
                return;
            }

            const bonusRecord = await BonusRecord.findOne({
                walletAddress: new RegExp('^' + walletAddress.trim() + '$', 'i')
            });

            const safeUser = user.toObject();

            res.status(200).json({
                success: true,
                user: {
                    walletAddress: safeUser.walletAddress,
                    publicKey: safeUser.publicKey,
                    myReferralCode: safeUser.myReferralCode,
                    isKycVerified: Boolean(safeUser.isKycVerified),
                    kycVerifiedDate: safeUser.kycVerifiedDate || null,
                    isOTPEnabled: Boolean(safeUser.isOTPEnabled),
                    signingPublicKey: safeUser.signingPublicKey || null,
                    sigScheme: safeUser.sigScheme || 'ECDSA_SECP256K1_V1',
                    txNonce: typeof safeUser.txNonce === 'number' ? safeUser.txNonce : 0,
                    testnetNonce: typeof safeUser.testnetNonce === 'number' ? safeUser.testnetNonce : 0,
                    isSystemWallet: Boolean(safeUser.isSystemWallet),
                    createdAt: safeUser.createdAt,
                    lastLoginAt: safeUser.lastLoginAt,
                    hasSecondPassword: Boolean(safeUser.secondPasswordHash),
                    availableBalance: accounting.availableBalance,
                    testnetAvailableBalance: accounting.testnetAvailableBalance,
                    totalSettledAmount: accounting.totalSettledAmount,
                    unlockedSettledAmount: accounting.unlockedSettledAmount,
                    totalSent: accounting.totalSent,
                    totalReceived: accounting.totalReceived,
                    referralBonusStorage: bonusRecord?.referralBonusStorage || '0',
                    referralRewardStorage: bonusRecord?.referralRewardStorage || '0',
                    partnerBonusStorage: bonusRecord?.partnerBonusStorage || '0',
                    partnerMiningBonusStorage: bonusRecord?.partnerMiningBonusStorage || '0',
                    referralList: bonusRecord?.referralList || []
                }
            });
        } catch (error) {
            console.error('[UserController] getUserStatus error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 사용자 등록 (지갑 생성 시 호출)
     */
    public async register(req: Request, res: Response): Promise<void> {
        try {
            const {
                walletAddress,
                publicKey,
                encryptedMnemonic,
                secondPasswordHash,
                myReferralCode,
                referrerCode,
                ipAddress,
                signingPublicKey,
                proofSignature,
                pqcPublicKey,
                pqcProofSignature,
                sigScheme
            } = req.body;

            console.log(`[REGISTER] New user registration: ${walletAddress}`);

            // [공정 A-2 보완-20261226] 클라이언트 req.body.ipAddress 스푸핑 차단 — 서버 확인 req.ip만 신뢰
            void ipAddress;
            const resolvedIp = req.ip || '127.0.0.1';

            // [보안 강화] IP당 최대 지갑 생성 개수 제한 (3개)
            const MAX_WALLETS_PER_IP = 10;
            const existingWalletCount = await User.countDocuments({ ipAddress: resolvedIp });
            if (existingWalletCount >= MAX_WALLETS_PER_IP) {
                console.log(`[REGISTER] IP 제한 차단 - IP: ${resolvedIp}, 기존 지갑 수: ${existingWalletCount}`);
                res.status(403).json({
                    success: false,
                    message: 'IP당 최대 지갑 생성 개수(10개)를 초과하였습니다.'
                });
                return;
            }

            let verifiedSigningPublicKey: string | null = null;
            if (
                signingPublicKey &&
                typeof signingPublicKey === 'string' &&
                proofSignature &&
                typeof proofSignature === 'string' &&
                COMPRESSED_PUBKEY_REGEX.test(signingPublicKey.trim()) &&
                walletAddress &&
                typeof walletAddress === 'string'
            ) {
                const cleanPubKey = signingPublicKey.trim();
                const cleanSig = proofSignature.trim();
                const proofPayload = buildBindingProofPayload(walletAddress.trim());
                if (verifyPayloadSignature(proofPayload, cleanSig, cleanPubKey)) {
                    verifiedSigningPublicKey = cleanPubKey;
                } else {
                    console.warn(`[REGISTER] signingPublicKey proof verification failed for ${walletAddress}`);
                }
            }

            // [공정 C-1] HYBRID(ECDSA + ML-DSA-65) 공개키 즉시 영구 바인딩 검증
            const sigPolicy = await getSigPolicy();
            let verifiedPqcPublicKey: string | null = null;
            const hasPqcInput = (
                typeof pqcPublicKey === 'string' && pqcPublicKey.trim().length > 0 &&
                typeof pqcProofSignature === 'string' && pqcProofSignature.trim().length > 0
            );

            if (hasPqcInput) {
                const cleanPqcPub = pqcPublicKey.trim().toLowerCase();
                const cleanPqcSig = pqcProofSignature.trim().toLowerCase();
                const validFormat = (
                    HEX_ONLY_REGEX.test(cleanPqcPub) &&
                    HEX_ONLY_REGEX.test(cleanPqcSig) &&
                    cleanPqcPub.length === ML_DSA65_PUBLIC_KEY_BYTES * 2 &&
                    cleanPqcSig.length === ML_DSA65_SIGNATURE_BYTES * 2
                );
                if (!validFormat || !verifiedSigningPublicKey || !walletAddress) {
                    res.status(400).json({
                        success: false,
                        errorCode: 'INVALID_PQC_PUBLIC_KEY',
                        message: '유효한 HYBRID(ECDSA + ML-DSA-65) 공개키 및 소유권 서명 형식이 아닙니다.'
                    });
                    return;
                }
                const proofPayload = buildBindingProofPayload(walletAddress.trim());
                const msgHash = crypto.createHash('sha256').update(proofPayload, 'utf8').digest();
                let isPqcValid = false;
                try {
                    isPqcValid = Boolean(
                        ml_dsa65.verify(
                            new Uint8Array(Buffer.from(cleanPqcSig, 'hex')),
                            new Uint8Array(msgHash),
                            new Uint8Array(Buffer.from(cleanPqcPub, 'hex'))
                        )
                    );
                } catch {
                    isPqcValid = false;
                }
                if (!isPqcValid) {
                    res.status(403).json({
                        success: false,
                        errorCode: 'INVALID_PQC_SIGNATURE',
                        message: 'ML-DSA-65 공개키 소유권 서명 검증에 실패했습니다.'
                    });
                    return;
                }
                verifiedPqcPublicKey = cleanPqcPub;
            } else if (sigPolicy.newWalletRequireHybrid) {
                res.status(400).json({
                    success: false,
                    errorCode: 'PQC_KEY_REQUIRED',
                    message: '현재 보안 정책(sig_policy)에 따라 신규 지갑은 HYBRID(ECDSA + ML-DSA-65) 공개키 등록이 필수입니다.'
                });
                return;
            }

            void sigScheme;
            const resolvedSigScheme = verifiedPqcPublicKey ? 'HYBRID_ECDSA_MLDSA65_V1' : 'ECDSA_SECP256K1_V1';

            // [핵심 수정] findOneAndUpdate + upsert 방식으로 Race Condition 완전 차단
            // 동시에 2번 호출되더라도 절대 2개 문서가 생성되지 않음
            const result = await User.findOneAndUpdate(
                { walletAddress: new RegExp('^' + walletAddress + '$', 'i') },
                {
                    $setOnInsert: {
                        walletAddress,
                        publicKey,
                        encryptedMnemonic,
                        secondPasswordHash,
                        myReferralCode,
                        referrerCode,
                        ipAddress: resolvedIp,
                        sigScheme: resolvedSigScheme,
                        ...(verifiedSigningPublicKey ? { signingPublicKey: verifiedSigningPublicKey } : {}),
                        ...(verifiedPqcPublicKey ? { pqcPublicKey: verifiedPqcPublicKey, pqcKeyBoundAt: new Date() } : {})
                    }
                },
                { upsert: true, new: true, rawResult: true }
            ) as any;

            // rawResult.lastErrorObject.updatedExisting === true 이면 이미 존재하는 유저
            const isExistingUser = result.lastErrorObject?.updatedExisting === true;

            if (isExistingUser) {
                console.log(`[REGISTER] User already exists, skipping duplicate: ${walletAddress}`);
                // 이미 존재해도 200 OK로 반환 (프론트엔드 setSecondPassword 호환성 보존)
                res.status(200).json({ success: true, data: result.value, duplicate: true, token: signWalletJwt(walletAddress, 'USER') });
                return;
            }

            console.log(`[REGISTER] User saved (NEW)`);

            // [공정 1 정합] 신규 지갑 생성 시 기본 지급된 100 Test-BW 내역을 테스트넷 원장에 영구 기록
            const DEFAULT_TESTNET_BALANCE = '100.00000000000000000000000000000000000000000000000000';
            await this.recordInitialTestnetFaucetTx(walletAddress, DEFAULT_TESTNET_BALANCE, 'GENESIS');

            // 3. 마이닝 상태 초기화 (역시 upsert로 중복 방지)
            await MiningState.findOneAndUpdate(
                { walletAddress: new RegExp('^' + walletAddress + '$', 'i') },
                {
                    $setOnInsert: {
                        walletAddress,
                        isMining: false,
                        accumulatedReward: '0.00000000000000000000000000000000000000000000000000',
                        referralCount: 0
                    }
                },
                { upsert: true, new: true }
            );
            console.log(`[REGISTER] MiningState created`);

            // 4. 보너스 레코드 초기화 (1BW 가입 보상 정책 반영, upsert 중복 방지)
            await BonusRecord.findOneAndUpdate(
                { walletAddress: new RegExp('^' + walletAddress + '$', 'i') },
                {
                    $setOnInsert: {
                        walletAddress,
                        referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                        referralRewardStorage: referrerCode ? '1.00000000000000000000000000000000000000000000000000' : '0.00000000000000000000000000000000000000000000000000',
                        referralList: [],
                        attendanceHistory: []
                    }
                },
                { upsert: true, new: true }
            );
            console.log(`[REGISTER] BonusRecord created`);

            // 5. 추천인 관계 처리 (Step 2: 검증 강화 - 빈 문자열 및 공백 체크 강화)
            if (referrerCode && typeof referrerCode === 'string' && referrerCode.trim().length > 0) {
                const cleanCode = referrerCode.trim();
                console.log(`[REGISTER] Processing referral code: ${cleanCode}`);
                await this.processReferral(cleanCode, walletAddress);
            }

            res.status(201).json({ success: true, data: result.value, token: signWalletJwt(walletAddress, 'USER') });
        } catch (error: any) {
            console.error('[REGISTER] Error:', error);
            console.error('[REGISTER] Error message:', error.message);
            console.error('[REGISTER] Error stack:', error.stack);
            res.status(500).json({
                success: false,
                message: 'Internal server error',
                error: error.message // 개발 중에만 사용
            });
        }
    }

    /**
     * [공정 A-2-20261226] 레거시 사용자 로그인 비활성화 (410 GONE)
     * - 프론트엔드/확장프로그램 전수 검색 결과 미사용 확인
     * - secondPasswordHash 대조 기반 JWT 발급 경로를 폐쇄하고 ECDSA 챌린지-응답으로 단일화
     */
    public async login(_req: Request, res: Response): Promise<void> {
        res.status(410).json({
            success: false,
            errorCode: 'LEGACY_LOGIN_DEPRECATED',
            message: '레거시 로그인 엔드포인트(/api/user/login)는 보안 정책에 따라 폐기되었습니다. /api/user/auth/challenge 및 /api/user/auth/verify (ECDSA 서명 인증)를 사용해 주십시오.'
        });
    }

    /**
     * 추천인 코드 검증
     */
    public async checkReferralCode(req: Request, res: Response): Promise<void> {
        try {
            const { code } = req.params;
            const user = await User.findOne({ myReferralCode: code });

            if (user) {
                res.status(200).json({ success: true, isValid: true, owner: user.walletAddress });
            } else {
                res.status(200).json({ success: true, isValid: false });
            }
        } catch (error) {
            console.error('Check referral code error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 내부 로직: 추천인 처리
     */
    private async processReferral(referrerCode: string, newWalletAddress: string): Promise<void> {
        try {
            console.log(`[REFERRAL] Start - Code: ${referrerCode}, New user: ${newWalletAddress}`);

            const referrer = await User.findOne({ myReferralCode: referrerCode });

            // [Step 2 강화] 추천인이 유효하지 않거나, 본인 지갑을 본인이 추천하는 경우 차단
            if (!referrer) {
                console.log(`[REFERRAL] Referrer not found: ${referrerCode}`);
                return;
            }
            if (referrer.walletAddress === newWalletAddress) {
                console.log(`[REFERRAL] Self-referral blocked: ${newWalletAddress}`);
                return;
            }

            console.log(`[REFERRAL] Referrer validated: ${referrer.walletAddress}`);

            // [Phase 2 최종완성] 1. 추천인 보너스 장부 '원자적 결합(upsert: true)' 으로 전면 교체 (대소문자 무시 검색 적용)
            const referrerBonusRecord = await BonusRecord.findOneAndUpdate(
                { walletAddress: new RegExp('^' + referrer.walletAddress + '$', 'i') },
                {
                    $push: {
                        referralList: {
                            childWalletAddress: newWalletAddress,
                            joinedAt: new Date(),
                            accumulatedBonus: '0.00000000000000000000000000000000000000000000000000',
                            isKycVerified: false,
                            rewardStatus: 'PENDING'
                        }
                    },
                    $setOnInsert: {
                        referralBonusStorage: '0.00000000000000000000000000000000000000000000000000'
                    }
                },
                { new: true, upsert: true }
            );

            // 추천인에게 코드 제공 대가 1BW 지정 지급
            const refCurrentReward = new Decimal(referrerBonusRecord.referralRewardStorage || '0');
            referrerBonusRecord.referralRewardStorage = refCurrentReward.plus(1).toString();
            await referrerBonusRecord.save();
            // [필수 로직 복원] 추천인의 실제 추천 명단 수(realReferralCount) 기반 마이닝 속도 2% 연동 결합
            const realReferralCount = referrerBonusRecord.referralList.length;

            const updatedMiningState = await MiningState.findOneAndUpdate(
                { walletAddress: new RegExp('^' + referrer.walletAddress + '$', 'i') },
                { $set: { referralCount: realReferralCount } },
                { new: true, upsert: true }
            );

            if (updatedMiningState) {
                const initialBonus = new Decimal(0.02);
                const newReferralRate = initialBonus.plus(new Decimal(realReferralCount).mul(0.02));

                updatedMiningState.referralBonusRate = newReferralRate.toString();

                const baseRate = new Decimal(updatedMiningState.currentBaseRate || '0.25');
                const attendanceRate = updatedMiningState.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
                const partnerRate = (updatedMiningState.partnerStatus === 'REGISTERED' || updatedMiningState.partnerStatus === 'APPROVED')
                    ? new Decimal(updatedMiningState.partnerBonusRate || '0.3')
                    : new Decimal(0);
                const extensionRate = new Decimal(updatedMiningState.extensionBonusRate || '0');

                updatedMiningState.currentTotalRate = baseRate
                    .mul(new Decimal(1).plus(attendanceRate))
                    .mul(new Decimal(1).plus(newReferralRate))
                    .mul(new Decimal(1).plus(partnerRate))
                    .mul(new Decimal(1).plus(extensionRate))
                    .toString();

                await updatedMiningState.save();
                console.log(`[REFERRAL] Referrer mining correctly tied to RealCount: ${realReferralCount}, Rate: ${updatedMiningState.currentTotalRate}`);
            }

            // [Phase 2 최종완성] 3. 신규 가입자 2BW 중복 지급 결함 트리거 영구 삭제 (Dead Code 파기)
            // 신규 가입자(newUser)는 이미 위의 'register' 함수 실행 순간 무조건 1.0 BW를 받고 내려오기 때문에, 여기서 한 번 더 주면 생태계가 붕괴됨.
            // 기존에 불필요하게 newUserBonusRecord를 찾아서 currentReward.plus(1)을 중복 집행하던 논리적 오류 블록 전체를 완전 삭제함.

            // [3월 3일 Step 2 복구] 가입자 본인의 마이닝 2% 보항 보너스 엔진 장착 (대소문자 무시 검색 적용)
            let newUserMiningState = await MiningState.findOne({ walletAddress: new RegExp('^' + newWalletAddress + '$', 'i') });
            if (!newUserMiningState) {
                newUserMiningState = new MiningState({
                    walletAddress: newWalletAddress,
                    isMining: false,
                    currentBaseRate: '0.25',
                    referralCount: 0,
                    referralBonusRate: '0.02',
                    isAttendanceActive: false,
                    attendanceBonusRate: '0',
                    partnerStatus: 'NOT_REGISTERED',
                    currentTotalRate: '0.255',
                    accumulatedReward: '0',
                });
            } else {
                if (new Decimal(newUserMiningState.referralBonusRate || '0').isZero()) {
                    newUserMiningState.referralBonusRate = '0.02';
                }
                const baseRate = new Decimal(newUserMiningState.currentBaseRate || '0.25');
                const attendanceRate = newUserMiningState.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
                const partnerRate = (newUserMiningState.partnerStatus === 'REGISTERED' || newUserMiningState.partnerStatus === 'APPROVED')
                    ? new Decimal(newUserMiningState.partnerBonusRate || '0.3')
                    : new Decimal(0);
                const refRate = new Decimal(newUserMiningState.referralBonusRate || '0');
                const extensionRate = new Decimal(newUserMiningState.extensionBonusRate || '0');

                newUserMiningState.currentTotalRate = baseRate
                    .mul(new Decimal(1).plus(attendanceRate))
                    .mul(new Decimal(1).plus(refRate))
                    .mul(new Decimal(1).plus(partnerRate))
                    .mul(new Decimal(1).plus(extensionRate))
                    .toString();
            }
            await newUserMiningState.save();
            console.log(`[REFERRAL] New user 2% policy engine restored: ${newWalletAddress}`);
            console.log(`[REFERRAL] Process completed successfully`);

            // [공정 1-1 수복 & 공정 2-20261217 & 공정 2-20261218] 추천인 가입 완료 즉시 2BW 발행 감지 -> 물리 블록 주조 후 부모(#1)·자식(#2) 실제 블록 높이 1:1 매칭
            const parentWallet = referrer.walletAddress;
            setImmediate(async () => {
                try {
                    console.log(`⚡ [추천인 가입 온체인 직통] 부 1BW + 자 1BW 감지 -> 물리 블록 즉각 동기화 개시`);
                    const syncResult = await BlockMiningService.auditAndSyncGlobalBlocks();
                    const createdHeights = syncResult.createdHeights || [];

                    const targets: Array<{ wallet: string; preferredHeights?: number[] }> = [
                        {
                            wallet: parentWallet,
                            preferredHeights: createdHeights.length >= 1 ? [createdHeights[0]] : undefined
                        },
                        {
                            wallet: newWalletAddress,
                            preferredHeights: createdHeights.length >= 2
                                ? [createdHeights[1]]
                                : (createdHeights.length === 1 ? [createdHeights[0]] : undefined)
                        }
                    ];

                    for (const target of targets) {
                        const walletRegex = new RegExp('^' + target.wallet.trim() + '$', 'i');
                        const [mState, bRecord] = await Promise.all([
                            MiningState.findOne({ walletAddress: walletRegex }),
                            BonusRecord.findOne({ walletAddress: walletRegex })
                        ]);
                        if (mState && bRecord) {
                            const recorded = await BlockMiningService.recordPersonalBlockProofs(
                                target.wallet,
                                mState,
                                bRecord,
                                target.preferredHeights ? { preferredHeights: target.preferredHeights } : undefined
                            );
                            if (recorded > 0 || bRecord.isModified()) {
                                await bRecord.save();
                            }
                            if (mState.isModified()) {
                                await mState.save();
                            }
                        }
                    }
                } catch (syncErr) {
                    console.error('❌ [추천인 가입 온체인 블록 동기화 오류]:', syncErr);
                }
            });
        } catch (error) {
            console.error('[REFERRAL] Error:', error);
        }
    }
}

export const userController = new UserController();
