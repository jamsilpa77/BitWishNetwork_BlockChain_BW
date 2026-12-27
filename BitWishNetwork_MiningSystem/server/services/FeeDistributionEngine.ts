/**
 * BitWish Network Fee Distribution Engine (v1.0)
 * [BitWish Network 1차 백서 (Whitepaper v1.0)] 제1.2절 공인 6:4 원자적 수수료 분할 및 정산 엔진
 */

import Decimal from 'decimal.js';
import crypto from 'crypto';
import mongoose from 'mongoose';
import speakeasy from 'speakeasy';
import { Transaction, ITransaction, IFeeDistribution } from '../models/Transaction';
import { SYSTEM_TREASURY_WALLETS, isSystemWalletAddress } from '../constants/SystemWallets';
import { userController } from '../controllers/UserController';
import User from '../models/User';
import { DEFAULT_TREASURY_POLICY, getTreasuryPolicy, getNetworkPhasePolicy } from '../models/SystemConfig';
import {
    SignatureScheme,
    SignatureDowngradeError,
    assertNoDowngrade,
    buildCanonicalTransferPayload,
    computeWitnessDigest,
    verifyPayloadSignature
} from '../utils/signingVerifier';
import { runWithAcidSession } from '../utils/dbHealthCheck';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

// 50자리 초정밀 연산 강제
Decimal.set({ precision: 50 });

export const BW_ADDRESS_REGEX = /^BW[0-9A-Fa-f]{40}$/;

export class TransferSecurityError extends Error {
    public readonly code: string;
    public readonly statusCode: number;

    constructor(code: string, statusCode: number, message: string) {
        super(message);
        this.name = 'TransferSecurityError';
        this.code = code;
        this.statusCode = statusCode;
    }
}

export interface ICalculateFeeResult {
    amount: string;             // 전송 원금 (50자리)
    totalFee: string;           // 총 수수료 (건당 고정 0.01 BW, 50자리)
    ecosystemFee: string;       // 생태계 조성 자금 (60%, 50자리)
    devFee: string;             // 개발팀 운영 자금 (40%, 50자리)
    totalDeduction: string;     // 송신자 총 차감액 (Amount + Fee, 50자리)
    isValid: boolean;           // 6:4 분할 오차 0 검증 통과 여부
}

export interface ITransferExecutionParams {
    senderAddress: string;
    recipientAddress: string;
    amount: string | number;
    otpCode?: string;           // [공정 5] 메인넷 실시간 Google OTP 6자리 코드
    customFeeRate?: number;     // 레거시 호환용 (건당 고정 0.01 BW 정책 우선)
    executionTimeMs?: number;
    network?: 'MAINNET' | 'TESTNET'; // [공정 3-2] 메인넷 / 테스트넷 분기
    signature?: string;         // [공정 2] ECDSA(secp256k1) 전자서명 (DER Hex)
    nonce?: number;             // [공정 2] 리플레이 방어용 송신자 트랜잭션 순번
    timestamp?: number;         // [공정 2] 서명 생성 시각 (ms, ±5분 유효성 검증)
    pqcSignature?: string;      // [공정 B-4] ML-DSA-65 양자내성 서명 (Hex, 테스트넷 PoC)
    sigScheme?: SignatureScheme; // [공정 B-4] 요청 서명 알고리즘 버전
}

export interface ITransferExecutionResult {
    success: boolean;
    network: 'MAINNET' | 'TESTNET';
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: string;
    fee: string;
    executionTimeMs: number;
    feeDistribution: IFeeDistribution;
    senderNewBalance: string;
    recipientNewBalance: string;
    message?: string;
}

export class FeeDistributionEngine {
    private static instance: FeeDistributionEngine;

    public static readonly FIXED_P2P_FEE = new Decimal(DEFAULT_TREASURY_POLICY.fixedTxFee).toFixed(50);

    public static getInstance(): FeeDistributionEngine {
        if (!FeeDistributionEngine.instance) {
            FeeDistributionEngine.instance = new FeeDistributionEngine();
        }
        return FeeDistributionEngine.instance;
    }

    /**
     * [알고리즘 1] 50자리 초정밀 6:4 수수료 분할 계산 및 무결성 검증
     * - 블록체인 메인넷 표준(Pi Network 등 동일): 송금 수량과 무관한 트랜잭션 1건당 '고정 수수료 0.01 BW'
     * - 1 BW든, 100 BW든, 1,000 BW든, 1억 BW든 거래 수수료는 무조건 0.01 BW 고정 부과!
     * - Fee_Total = 0.01 BW (고정)
     * - Fee_Eco = Fee_Total * 0.60 = 0.006 BW (60% 생태계 조성 자금)
     * - Fee_Dev = Fee_Total * 0.40 = 0.004 BW (40% 개발팀 운영 자금)
     * - 오차 검증: Fee_Eco + Fee_Dev == Fee_Total (0.006 + 0.004 == 0.01)
     */
    public calculateFeeSplit(amountInput: string | number, fixedFeeInput?: string | number): ICalculateFeeResult {
        const amountDec = new Decimal(amountInput.toString().trim() || '0');

        if (amountDec.lte(0)) {
            throw new Error('전송 수량은 0보다 커야 합니다.');
        }

        // 트랜잭션 1건당 고정 0.01 BW 수수료 적용
        const totalFeeDec = new Decimal(
            fixedFeeInput !== undefined ? fixedFeeInput.toString().trim() : FeeDistributionEngine.FIXED_P2P_FEE
        );

        // 6:4 정밀 분할 (60% 생태계 조성: 0.006 BW / 40% 개발팀 운영: 0.004 BW)
        const ecoRatio = new Decimal(0.60);
        const devRatio = new Decimal(0.40);

        const ecoFeeDec = totalFeeDec.mul(ecoRatio);
        const devFeeDec = totalFeeDec.mul(devRatio);

        // 무결성 검증: 60% + 40% = 100% (단 1 Wei의 오차도 없어야 함)
        const sumSplit = ecoFeeDec.plus(devFeeDec);
        const isValid = sumSplit.equals(totalFeeDec);

        // 송신자 총 차감액 = 전송 원금 + 고정 수수료 (0.01 BW)
        // 수신자는 전송 원금 100% 온전하게 입금됨 (수수료 차감 없음)
        const totalDeductionDec = amountDec.plus(totalFeeDec);

        return {
            amount: amountDec.toFixed(50),
            totalFee: totalFeeDec.toFixed(50),
            ecosystemFee: ecoFeeDec.toFixed(50),
            devFee: devFeeDec.toFixed(50),
            totalDeduction: totalDeductionDec.toFixed(50),
            isValid
        };
    }

    /**
     * [알고리즘 2] 원자적(Atomic) P2P 송금 실행 및 6:4 수수료 2대 금고 실시간 이체
     */
    public async executeP2PTransfer(params: ITransferExecutionParams): Promise<ITransferExecutionResult> {
        const startTime = Date.now();
        const { senderAddress, recipientAddress, amount, otpCode } = params;
        const targetNetwork: 'MAINNET' | 'TESTNET' = params.network === 'TESTNET' ? 'TESTNET' : 'MAINNET';

        const cleanSender = String(senderAddress || '').trim().toUpperCase();
        const cleanRecipient = String(recipientAddress || '').trim().toUpperCase();

        // [공정 5 - 1단계] 지갑 주소 규격(/BW + 40자리 Hex/) 및 자기 자신 송금 원천 차단
        if (!BW_ADDRESS_REGEX.test(cleanSender) || !BW_ADDRESS_REGEX.test(cleanRecipient)) {
            throw new TransferSecurityError(
                'INVALID_ADDRESS_FORMAT',
                400,
                '유효하지 않은 지갑 주소 형식입니다. (BW로 시작하는 42자리 주소 필요)'
            );
        }

        if (cleanSender === cleanRecipient) {
            throw new TransferSecurityError(
                'SELF_TRANSFER_FORBIDDEN',
                400,
                '본인 지갑으로는 P2P 송금을 진행할 수 없습니다.'
            );
        }

        if (isSystemWalletAddress(cleanSender) || isSystemWalletAddress(cleanRecipient)) {
            throw new TransferSecurityError(
                'SYSTEM_WALLET_PROTECTED',
                403,
                '시스템 금고 및 토큰 풀 지갑은 P2P 송금 대상으로 사용할 수 없습니다.'
            );
        }

        // 송신자 및 수신자 DB 계정 존재 검증
        const [senderUser, recipientUser] = await Promise.all([
            User.findOne({ walletAddress: new RegExp('^' + cleanSender + '$', 'i') }),
            User.findOne({ walletAddress: new RegExp('^' + cleanRecipient + '$', 'i') })
        ]);

        if (!senderUser) {
            throw new TransferSecurityError('SENDER_NOT_FOUND', 404, '송신자 지갑 계정을 찾을 수 없습니다.');
        }
        if (!recipientUser) {
            throw new TransferSecurityError('RECIPIENT_NOT_FOUND', 404, '수신자 지갑 계정을 찾을 수 없습니다.');
        }

        if (senderUser.isSystemWallet || recipientUser.isSystemWallet) {
            throw new TransferSecurityError(
                'SYSTEM_WALLET_PROTECTED',
                403,
                '시스템 금고 지갑은 P2P 송금 대상으로 사용할 수 없습니다.'
            );
        }

        // [공정 5 - 2/3/4단계] MAINNET 전용 보안 관문 및 폐쇄형 방화벽(Enclosed Mainnet Guard) 강제 집행
        if (targetNetwork === 'MAINNET') {
            const networkPhasePolicy = await getNetworkPhasePolicy();
            if (networkPhasePolicy.networkMode === 'ENCLOSED_MAINNET' && !networkPhasePolicy.allowExternalBridge) {
                if (!senderUser.isKycVerified || !recipientUser.isKycVerified) {
                    throw new TransferSecurityError(
                        !senderUser.isKycVerified ? 'KYC_REQUIRED_SENDER' : 'KYC_REQUIRED_RECIPIENT',
                        403,
                        !senderUser.isKycVerified
                            ? '폐쇄형 메인넷 방화벽 정책: 송신자 KYC 인증이 완료되어야 메인넷 P2P 송금을 이용할 수 있습니다.'
                            : '폐쇄형 메인넷 방화벽 정책: 수신자 지갑이 KYC 인증을 완료해야 메인넷 P2P 송금을 받을 수 있습니다.'
                    );
                }
            }

            // 3단계: 송·수신자 KYC 승인 검증
            if (!senderUser.isKycVerified) {
                throw new TransferSecurityError(
                    'KYC_REQUIRED_SENDER',
                    403,
                    '송신자 KYC 인증이 완료되지 않아 메인넷 송금을 이용할 수 없습니다.'
                );
            }
            if (!recipientUser.isKycVerified) {
                throw new TransferSecurityError(
                    'KYC_REQUIRED_RECIPIENT',
                    403,
                    '수신자 지갑이 아직 KYC 인증을 완료하지 않아 메인넷 P2P 송금을 받을 수 없습니다.'
                );
            }

            // 4단계: Google OTP 활성화 및 6자리 실시간 TOTP 수학적 검증
            if (!senderUser.isOTPEnabled || !senderUser.otpSecret) {
                throw new TransferSecurityError(
                    'OTP_NOT_ENABLED',
                    403,
                    'Google OTP 2단계 보안 인증을 먼저 등록해 주십시오.'
                );
            }

            const cleanOtp = String(otpCode || '').trim();
            if (!/^\d{6}$/.test(cleanOtp)) {
                throw new TransferSecurityError(
                    'OTP_REQUIRED',
                    400,
                    '메인넷 송금을 위해 Google OTP 6자리 숫자 코드를 정확히 입력해 주십시오.'
                );
            }

            const isOtpValid = speakeasy.totp.verify({
                secret: senderUser.otpSecret,
                encoding: 'base32',
                token: cleanOtp,
                window: 1
            });

            if (!isOtpValid) {
                throw new TransferSecurityError(
                    'OTP_INVALID',
                    403,
                    'Google OTP 6자리 인증 코드가 일치하지 않거나 만료되었습니다.'
                );
            }
        }

        // [공정 5 - 5단계] 거버넌스 정책 기반 고정 0.01 BW 수수료 및 6:4 초정밀 연산
        const treasuryPolicy = await getTreasuryPolicy();
        const fixedPolicyFee = treasuryPolicy.fixedTxFee || DEFAULT_TREASURY_POLICY.fixedTxFee;
        const feeCalculation = this.calculateFeeSplit(amount, fixedPolicyFee);
        if (!feeCalculation.isValid) {
            throw new TransferSecurityError('FEE_SPLIT_ERROR', 500, '수수료 6:4 분할 연산 무결성 검증 실패 (단수 차이 발생)');
        }

        const totalDeductionDec = new Decimal(feeCalculation.totalDeduction);
        const amountDec = new Decimal(feeCalculation.amount);
        const txHash = '0x' + crypto.randomBytes(32).toString('hex');
        const now = new Date();
        const ecoWalletAddress = treasuryPolicy.ecosystemTreasuryAddress || SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress;
        const devWalletAddress = treasuryPolicy.devOperationAddress || SYSTEM_TREASURY_WALLETS.DEV_FEE_40.walletAddress;

        const feeDistributionData: IFeeDistribution = {
            ecosystemFee: feeCalculation.ecosystemFee,
            devFee: feeCalculation.devFee,
            ecosystemAddress: ecoWalletAddress,
            devAddress: devWalletAddress,
            distributedAt: now
        };

        // ══════════════════════════════════════════════════════════════════════════
        // [공정 3-2 & 공정 1-20261213] TESTNET 분기
        // - KYC·15일 타임락·OTP만 체험용 면제, 나머지 ECDSA 서명·testnetNonce·6:4 수수료 분할은 MAINNET과 100% 동일
        // ══════════════════════════════════════════════════════════════════════════
        if (targetNetwork === 'TESTNET') {
            const currentTestnetNonce = typeof senderUser.testnetNonce === 'number' ? senderUser.testnetNonce : 0;
            if (!senderUser.signingPublicKey || senderUser.signingPublicKey.trim() === '') {
                throw new TransferSecurityError(
                    'SIGNING_KEY_REQUIRED',
                    403,
                    '지갑 전자서명 공개키가 아직 등록되지 않았습니다. 2차 비밀번호로 지갑 서명 키를 먼저 등록해 주십시오.'
                );
            }

            const parsedTestNonce = typeof params.nonce === 'number' ? params.nonce : Number(params.nonce);
            if (!Number.isInteger(parsedTestNonce) || parsedTestNonce < 0 || parsedTestNonce !== currentTestnetNonce) {
                throw new TransferSecurityError(
                    'INVALID_NONCE',
                    409,
                    `유효하지 않은 테스트넷 트랜잭션 순번(nonce)입니다. (요청: ${String(params.nonce)}, 현재: ${currentTestnetNonce})`
                );
            }

            const cleanTestSignature = String(params.signature || '').trim();
            if (!cleanTestSignature) {
                throw new TransferSecurityError(
                    'SIGNATURE_REQUIRED',
                    400,
                    '테스트넷 P2P 송금에도 메인넷과 동일하게 지갑 개인키 전자서명(signature)이 필요합니다.'
                );
            }

            const parsedTestTimestamp = typeof params.timestamp === 'number' ? params.timestamp : Number(params.timestamp);
            const MAX_TEST_SIG_SKEW_MS = 5 * 60 * 1000;
            if (!Number.isFinite(parsedTestTimestamp) || Math.abs(Date.now() - parsedTestTimestamp) > MAX_TEST_SIG_SKEW_MS) {
                throw new TransferSecurityError(
                    'SIGNATURE_EXPIRED',
                    400,
                    '전자서명 유효 시간(5분)이 만료되었습니다. 다시 시도해 주십시오.'
                );
            }

            const testCanonicalPayload = buildCanonicalTransferPayload({
                senderAddress: cleanSender,
                recipientAddress: cleanRecipient,
                amountFixed50: feeCalculation.amount,
                feeFixed50: feeCalculation.totalFee,
                network: 'TESTNET',
                nonce: parsedTestNonce,
                timestamp: parsedTestTimestamp
            });

            // [공정 B-4 & C-2] HYBRID 지갑 다운그레이드 차단 및 ML-DSA-65 이중 서명 검증
            const senderScheme: SignatureScheme = (senderUser.sigScheme || 'ECDSA_SECP256K1_V1') as SignatureScheme;
            const cleanTestPqcSig = String(params.pqcSignature || '').trim().toLowerCase();
            if (senderScheme === 'HYBRID_ECDSA_MLDSA65_V1' && !cleanTestPqcSig && params.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
                throw new TransferSecurityError(
                    'PQC_SIGNATURE_REQUIRED',
                    400,
                    'HYBRID 지갑 송금에는 ML-DSA-65 양자내성 서명(pqcSignature)이 필수입니다.'
                );
            }
            const requestedTestScheme: SignatureScheme = (
                params.sigScheme || (cleanTestPqcSig ? 'HYBRID_ECDSA_MLDSA65_V1' : 'ECDSA_SECP256K1_V1')
            ) as SignatureScheme;

            try {
                assertNoDowngrade(senderScheme, requestedTestScheme);
            } catch (err) {
                if (err instanceof SignatureDowngradeError) {
                    throw new TransferSecurityError('SIG_SCHEME_DOWNGRADE_FORBIDDEN', 403, err.message);
                }
                throw err;
            }

            const isTestSigValid = verifyPayloadSignature(
                testCanonicalPayload,
                cleanTestSignature,
                senderUser.signingPublicKey
            );
            if (!isTestSigValid) {
                throw new TransferSecurityError(
                    'INVALID_SIGNATURE',
                    403,
                    '지갑 전자서명 검증에 실패했습니다. 위변조되었거나 본인 지갑의 서명이 아닙니다.'
                );
            }

            if (senderScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
                if (!cleanTestPqcSig) {
                    throw new TransferSecurityError(
                        'SIG_SCHEME_DOWNGRADE_FORBIDDEN',
                        403,
                        'HYBRID 지갑 송금은 ECDSA와 ML-DSA-65 이중 서명이 모두 필요합니다.'
                    );
                }
                let isPqcTxValid = false;
                try {
                    const pqcPubHex = String(senderUser.pqcPublicKey || '').trim().toLowerCase();
                    if (/^[0-9a-f]+$/.test(cleanTestPqcSig) && /^[0-9a-f]+$/.test(pqcPubHex) && cleanTestPqcSig.length === 3309 * 2 && pqcPubHex.length === 1952 * 2) {
                        const msgHash = crypto.createHash('sha256').update(testCanonicalPayload, 'utf8').digest();
                        isPqcTxValid = Boolean(
                            ml_dsa65.verify(
                                new Uint8Array(Buffer.from(cleanTestPqcSig, 'hex')),
                                new Uint8Array(msgHash),
                                new Uint8Array(Buffer.from(pqcPubHex, 'hex'))
                            )
                        );
                    }
                } catch {
                    isPqcTxValid = false;
                }
                if (!isPqcTxValid) {
                    throw new TransferSecurityError(
                        'INVALID_PQC_SIGNATURE',
                        403,
                        'ML-DSA-65 양자내성 서명 검증에 실패했습니다.'
                    );
                }
            }

            const testWitnessDigest = computeWitnessDigest(cleanTestSignature, cleanTestPqcSig || null);

            const DEFAULT_TESTNET_BALANCE = '100.00000000000000000000000000000000000000000000000000';
            const prevSenderStr = senderUser.testnetAvailableBalance || DEFAULT_TESTNET_BALANCE;
            const prevRecipientStr = recipientUser.testnetAvailableBalance || DEFAULT_TESTNET_BALANCE;

            const senderTestnetDec = new Decimal(prevSenderStr);
            const recipientTestnetDec = new Decimal(prevRecipientStr);

            if (senderTestnetDec.lt(totalDeductionDec)) {
                throw new TransferSecurityError(
                    'INSUFFICIENT_BALANCE',
                    400,
                    `테스트넷 가용 잔액이 부족합니다. (필요: ${feeCalculation.totalDeduction} Test-BW, 보유: ${senderTestnetDec.toFixed(8)} Test-BW)`
                );
            }

            const newSenderTestnetStr = senderTestnetDec.minus(totalDeductionDec).toFixed(50);
            const newRecipientTestnetStr = recipientTestnetDec.plus(amountDec).toFixed(50);
            const executionTimeMs = params.executionTimeMs || (Date.now() - startTime);

            const testnetMainTx = new Transaction({
                txHash,
                senderAddress: cleanSender,
                recipientAddress: cleanRecipient,
                amount: parseFloat(amountDec.toFixed(8)),
                amountStr: feeCalculation.amount,
                fee: parseFloat(new Decimal(feeCalculation.totalFee).toFixed(8)),
                feeStr: feeCalculation.totalFee,
                feeDistribution: feeDistributionData,
                executionTimeMs,
                status: 'PENDING',
                type: 'TRANSFER',
                nonce: parsedTestNonce,
                signature: cleanTestSignature,
                signingPublicKey: senderUser.signingPublicKey,
                sigScheme: senderScheme,
                witnessDigest: testWitnessDigest,
                network: 'TESTNET',
                isFeeSplit: false,
                timestamp: now
            });

            // 테스트넷 6:4 수수료 분할 트랜잭션 2건 동일 생성 (메인넷 금고와 network: 'TESTNET'으로 100% 격리)
            const testnetEcoFeeTx = new Transaction({
                txHash: `${txHash}_FEE_ECO_60`,
                senderAddress: cleanSender,
                recipientAddress: ecoWalletAddress,
                amount: parseFloat(new Decimal(feeCalculation.ecosystemFee).toFixed(8)),
                amountStr: feeCalculation.ecosystemFee,
                fee: 0,
                feeStr: '0.00000000000000000000000000000000000000000000000000',
                status: 'PENDING',
                nonce: parsedTestNonce,
                network: 'TESTNET',
                timestamp: now,
                isFeeSplit: true
            });

            const testnetDevFeeTx = new Transaction({
                txHash: `${txHash}_FEE_DEV_40`,
                senderAddress: cleanSender,
                recipientAddress: devWalletAddress,
                amount: parseFloat(new Decimal(feeCalculation.devFee).toFixed(8)),
                amountStr: feeCalculation.devFee,
                fee: 0,
                feeStr: '0.00000000000000000000000000000000000000000000000000',
                status: 'PENDING',
                nonce: parsedTestNonce,
                network: 'TESTNET',
                timestamp: now,
                isFeeSplit: true
            });

            const testTxDocs = [testnetMainTx, testnetEcoFeeTx, testnetDevFeeTx];
            const testNonceFilter = {
                _id: senderUser._id,
                $or: [
                    { testnetNonce: parsedTestNonce },
                    ...(parsedTestNonce === 0 ? [{ testnetNonce: { $exists: false } }] : [])
                ]
            };

            // [공정 4-20261213] Replica Set 단일 ACID 세션 우선 실행, Standalone 개발 환경 보상 롤백 폴백
            await runWithAcidSession(
                async (session) => {
                    const lockRes = await User.updateOne(
                        testNonceFilter,
                        { $set: { testnetNonce: parsedTestNonce + 1, testnetAvailableBalance: newSenderTestnetStr } },
                        { session }
                    );
                    if (lockRes.modifiedCount !== 1) {
                        throw new TransferSecurityError('INVALID_NONCE', 409, '동일한 테스트넷 트랜잭션 순번으로 이미 처리 중인 요청이 있습니다.');
                    }
                    await User.updateOne({ _id: recipientUser._id }, { $set: { testnetAvailableBalance: newRecipientTestnetStr } }, { session });
                    await Transaction.insertMany(testTxDocs.map(d => d.toObject()), { session });
                },
                async () => {
                    const lockRes = await User.updateOne(
                        testNonceFilter,
                        { $set: { testnetNonce: parsedTestNonce + 1, testnetAvailableBalance: newSenderTestnetStr } }
                    );
                    if (lockRes.modifiedCount !== 1) {
                        throw new TransferSecurityError('INVALID_NONCE', 409, '동일한 테스트넷 트랜잭션 순번으로 이미 처리 중인 요청이 있습니다.');
                    }
                    const savedTestIds: any[] = [];
                    try {
                        await User.updateOne({ _id: recipientUser._id }, { $set: { testnetAvailableBalance: newRecipientTestnetStr } });
                        for (const doc of testTxDocs) {
                            const saved = await doc.save();
                            savedTestIds.push(saved._id);
                        }
                    } catch (err) {
                        if (savedTestIds.length > 0) {
                            await Transaction.deleteMany({ _id: { $in: savedTestIds } }).catch(() => { });
                        }
                        await User.updateOne({ _id: senderUser._id }, { $set: { testnetAvailableBalance: prevSenderStr } }).catch(() => { });
                        await User.updateOne({ _id: recipientUser._id }, { $set: { testnetAvailableBalance: prevRecipientStr } }).catch(() => { });
                        await User.updateOne({ _id: senderUser._id, testnetNonce: parsedTestNonce + 1 }, { $set: { testnetNonce: parsedTestNonce } }).catch(() => { });
                        throw err;
                    }
                }
            );

            console.log(`[FeeDistributionEngine] 🧪 테스트넷 P2P 송금(ECDSA 서명·6:4 분할) 접수 완료 (${executionTimeMs}ms)`);
            console.log(`   - 송신자: ${cleanSender} (-${feeCalculation.totalDeduction} Test-BW, nonce=${parsedTestNonce})`);
            console.log(`   - 수신자: ${cleanRecipient} (+${feeCalculation.amount} Test-BW)`);

            return {
                success: true,
                network: 'TESTNET',
                txHash,
                senderAddress: cleanSender,
                recipientAddress: cleanRecipient,
                amount: feeCalculation.amount,
                fee: feeCalculation.totalFee,
                executionTimeMs,
                feeDistribution: feeDistributionData,
                senderNewBalance: newSenderTestnetStr,
                recipientNewBalance: newRecipientTestnetStr
            };
        }

        // ══════════════════════════════════════════════════════════════════════════
        // MAINNET 파이프라인
        // ══════════════════════════════════════════════════════════════════════════
        // [공정 2] ECDSA(secp256k1) 전자서명 및 Nonce 리플레이 방어 검증
        const currentNonce = typeof senderUser.txNonce === 'number' ? senderUser.txNonce : 0;
        if (!senderUser.signingPublicKey || senderUser.signingPublicKey.trim() === '') {
            throw new TransferSecurityError(
                'SIGNING_KEY_REQUIRED',
                403,
                '지갑 전자서명 공개키가 아직 등록되지 않았습니다. 2차 비밀번호로 지갑 서명 키를 먼저 등록해 주십시오.'
            );
        }

        const parsedNonce = typeof params.nonce === 'number' ? params.nonce : Number(params.nonce);
        if (!Number.isInteger(parsedNonce) || parsedNonce < 0 || parsedNonce !== currentNonce) {
            throw new TransferSecurityError(
                'INVALID_NONCE',
                409,
                `유효하지 않은 트랜잭션 순번(nonce)입니다. (요청: ${String(params.nonce)}, 현재: ${currentNonce})`
            );
        }

        const cleanSignature = String(params.signature || '').trim();
        if (!cleanSignature) {
            throw new TransferSecurityError(
                'SIGNATURE_REQUIRED',
                400,
                '메인넷 P2P 송금을 위해 지갑 개인키 전자서명(signature)이 필요합니다.'
            );
        }

        const parsedTimestamp = typeof params.timestamp === 'number' ? params.timestamp : Number(params.timestamp);
        const MAX_SIG_SKEW_MS = 5 * 60 * 1000;
        if (!Number.isFinite(parsedTimestamp) || Math.abs(Date.now() - parsedTimestamp) > MAX_SIG_SKEW_MS) {
            throw new TransferSecurityError(
                'SIGNATURE_EXPIRED',
                400,
                '전자서명 유효 시간(5분)이 만료되었습니다. 다시 시도해 주십시오.'
            );
        }

        const canonicalPayload = buildCanonicalTransferPayload({
            senderAddress: cleanSender,
            recipientAddress: cleanRecipient,
            amountFixed50: feeCalculation.amount,
            feeFixed50: feeCalculation.totalFee,
            network: targetNetwork,
            nonce: parsedNonce,
            timestamp: parsedTimestamp
        });

        // [공정 C-2] MAINNET HYBRID 지갑 이중 서명(AND) 및 다운그레이드 영구 차단
        const mainnetSenderScheme: SignatureScheme = (senderUser.sigScheme || 'ECDSA_SECP256K1_V1') as SignatureScheme;
        const cleanMainnetPqcSig = String(params.pqcSignature || '').trim().toLowerCase();
        if (mainnetSenderScheme === 'HYBRID_ECDSA_MLDSA65_V1' && !cleanMainnetPqcSig && params.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
            throw new TransferSecurityError(
                'PQC_SIGNATURE_REQUIRED',
                400,
                'HYBRID 지갑 송금에는 ML-DSA-65 양자내성 서명(pqcSignature)이 필수입니다.'
            );
        }
        const requestedMainnetScheme: SignatureScheme = (
            params.sigScheme || (cleanMainnetPqcSig ? 'HYBRID_ECDSA_MLDSA65_V1' : 'ECDSA_SECP256K1_V1')
        ) as SignatureScheme;

        try {
            assertNoDowngrade(mainnetSenderScheme, requestedMainnetScheme);
        } catch (err) {
            if (err instanceof SignatureDowngradeError) {
                throw new TransferSecurityError('SIG_SCHEME_DOWNGRADE_FORBIDDEN', 403, err.message);
            }
            throw err;
        }

        const isSignatureValid = verifyPayloadSignature(
            canonicalPayload,
            cleanSignature,
            senderUser.signingPublicKey
        );
        if (!isSignatureValid) {
            throw new TransferSecurityError(
                'INVALID_SIGNATURE',
                403,
                '지갑 전자서명 검증에 실패했습니다. 위변조되었거나 본인 지갑의 서명이 아닙니다.'
            );
        }

        if (mainnetSenderScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
            if (!cleanMainnetPqcSig) {
                throw new TransferSecurityError(
                    'SIG_SCHEME_DOWNGRADE_FORBIDDEN',
                    403,
                    'HYBRID 지갑 송금은 ECDSA와 ML-DSA-65 이중 서명이 모두 필요합니다.'
                );
            }
            let isMainnetPqcValid = false;
            try {
                const pqcPubHex = String(senderUser.pqcPublicKey || '').trim().toLowerCase();
                if (/^[0-9a-f]+$/.test(cleanMainnetPqcSig) && /^[0-9a-f]+$/.test(pqcPubHex) && cleanMainnetPqcSig.length === 3309 * 2 && pqcPubHex.length === 1952 * 2) {
                    const msgHash = crypto.createHash('sha256').update(canonicalPayload, 'utf8').digest();
                    isMainnetPqcValid = Boolean(
                        ml_dsa65.verify(
                            new Uint8Array(Buffer.from(cleanMainnetPqcSig, 'hex')),
                            new Uint8Array(msgHash),
                            new Uint8Array(Buffer.from(pqcPubHex, 'hex'))
                        )
                    );
                }
            } catch {
                isMainnetPqcValid = false;
            }
            if (!isMainnetPqcValid) {
                throw new TransferSecurityError(
                    'INVALID_PQC_SIGNATURE',
                    403,
                    'ML-DSA-65 양자내성 서명 검증에 실패했습니다.'
                );
            }
        }

        const mainnetWitnessDigest = computeWitnessDigest(cleanSignature, cleanMainnetPqcSig || null);

        // 3. 송신자 잔액 확인 (사용 가능 금액 availableBalance >= Amount + Fee)
        const senderAccounting = await userController.calculateWalletAccounting(cleanSender);
        const senderAvailableDec = new Decimal(senderAccounting.availableBalance);

        if (senderAvailableDec.lt(totalDeductionDec)) {
            throw new TransferSecurityError(
                'INSUFFICIENT_BALANCE',
                400,
                `사용 가능 잔액이 부족합니다. (필요: ${feeCalculation.totalDeduction} BW, 보유: ${senderAccounting.availableBalance} BW)`
            );
        }

        const executionTimeMs = params.executionTimeMs || (Date.now() - startTime);

        const initialMainnetStatus: 'PENDING' | 'SUCCESS' = (global as any).bwChainCore?.isInitialized ? 'PENDING' : 'SUCCESS';

        // 4-1. 메인 P2P 전송 트랜잭션 (송신자 -> 수신자)
        const mainTx = new Transaction({
            txHash,
            senderAddress: cleanSender,
            recipientAddress: cleanRecipient,
            amount: parseFloat(amountDec.toFixed(8)),
            amountStr: feeCalculation.amount,
            fee: parseFloat(new Decimal(feeCalculation.totalFee).toFixed(8)),
            feeStr: feeCalculation.totalFee,
            feeDistribution: feeDistributionData,
            executionTimeMs,
            status: initialMainnetStatus,
            nonce: parsedNonce,
            signature: cleanSignature,
            signingPublicKey: senderUser.signingPublicKey,
            sigScheme: mainnetSenderScheme,
            witnessDigest: mainnetWitnessDigest,
            network: 'MAINNET',
            timestamp: now
        });

        // 4-2. 생태계 금고(60%) 수수료 수신 트랜잭션 (isFeeSplit: true 설정으로 송신자 이중 차감 방지)
        const ecoFeeTx = new Transaction({
            txHash: `${txHash}_FEE_ECO_60`,
            senderAddress: cleanSender,
            recipientAddress: ecoWalletAddress,
            amount: parseFloat(new Decimal(feeCalculation.ecosystemFee).toFixed(8)),
            amountStr: feeCalculation.ecosystemFee,
            fee: 0,
            feeStr: '0.00000000000000000000000000000000000000000000000000',
            status: initialMainnetStatus,
            nonce: parsedNonce,
            network: 'MAINNET',
            timestamp: now,
            isFeeSplit: true
        });

        // 4-3. 개발팀 금고(40%) 수수료 수신 트랜잭션 (isFeeSplit: true 설정으로 송신자 이중 차감 방지)
        const devFeeTx = new Transaction({
            txHash: `${txHash}_FEE_DEV_40`,
            senderAddress: cleanSender,
            recipientAddress: devWalletAddress,
            amount: parseFloat(new Decimal(feeCalculation.devFee).toFixed(8)),
            amountStr: feeCalculation.devFee,
            fee: 0,
            feeStr: '0.00000000000000000000000000000000000000000000000000',
            status: initialMainnetStatus,
            nonce: parsedNonce,
            network: 'MAINNET',
            timestamp: now,
            isFeeSplit: true
        });

        // [공정 4-20261213] User.txNonce 선점 + mainTx/ecoFeeTx/devFeeTx 저장을 단일 ACID 세션으로 통합 (Standalone 폴백 지원)
        const txDocs = [mainTx, ecoFeeTx, devFeeTx];
        const mainnetNonceFilter = {
            _id: senderUser._id,
            $or: [
                { txNonce: parsedNonce },
                ...(parsedNonce === 0 ? [{ txNonce: { $exists: false } }] : [])
            ]
        };

        await runWithAcidSession(
            async (session) => {
                const nonceLockResult = await User.updateOne(
                    mainnetNonceFilter,
                    { $set: { txNonce: parsedNonce + 1 } },
                    { session }
                );
                if (nonceLockResult.modifiedCount !== 1) {
                    throw new TransferSecurityError(
                        'INVALID_NONCE',
                        409,
                        '동일한 트랜잭션 순번으로 이미 처리 중인 요청이 있습니다. 잠시 후 다시 시도해 주십시오.'
                    );
                }
                await Transaction.insertMany(txDocs.map(d => d.toObject()), { session });
            },
            async () => {
                const nonceLockResult = await User.updateOne(
                    mainnetNonceFilter,
                    { $set: { txNonce: parsedNonce + 1 } }
                );
                if (nonceLockResult.modifiedCount !== 1) {
                    throw new TransferSecurityError(
                        'INVALID_NONCE',
                        409,
                        '동일한 트랜잭션 순번으로 이미 처리 중인 요청이 있습니다. 잠시 후 다시 시도해 주십시오.'
                    );
                }
                const savedIds: any[] = [];
                try {
                    for (const doc of txDocs) {
                        const saved = await doc.save();
                        savedIds.push(saved._id);
                    }
                } catch (saveErr) {
                    if (savedIds.length > 0) {
                        await Transaction.deleteMany({ _id: { $in: savedIds } }).catch(() => { });
                    }
                    await User.updateOne(
                        { _id: senderUser._id, txNonce: parsedNonce + 1 },
                        { $set: { txNonce: parsedNonce } }
                    ).catch(() => { });
                    throw saveErr;
                }
            }
        );

        // [공정 3] bwChainCore 멤풀(pendingTransactions)에 메인 송금 + 6:4 수수료 분할 3건 동시 적재 (동일 블록 봉인 보장)
        const bwChainCore = (global as any).bwChainCore;
        if (bwChainCore && typeof bwChainCore.enqueueVerifiedTransaction === 'function') {
            bwChainCore.enqueueVerifiedTransaction({
                txHash,
                from: cleanSender,
                to: cleanRecipient,
                amount: feeCalculation.amount,
                fee: feeCalculation.totalFee,
                nonce: parsedNonce,
                signature: cleanSignature,
                type: 'TRANSFER',
                timestamp: now.getTime()
            });
            bwChainCore.enqueueVerifiedTransaction({
                txHash: `${txHash}_FEE_ECO_60`,
                from: cleanSender,
                to: ecoWalletAddress,
                amount: feeCalculation.ecosystemFee,
                fee: '0',
                nonce: parsedNonce,
                type: 'FEE_SPLIT_ECO_60',
                timestamp: now.getTime()
            });
            bwChainCore.enqueueVerifiedTransaction({
                txHash: `${txHash}_FEE_DEV_40`,
                from: cleanSender,
                to: devWalletAddress,
                amount: feeCalculation.devFee,
                fee: '0',
                nonce: parsedNonce,
                type: 'FEE_SPLIT_DEV_40',
                timestamp: now.getTime()
            });
        }

        // 5. 거래 후 최종 잔액 실시간 재집계
        const [updatedSenderAccounting, updatedRecipientAccounting] = await Promise.all([
            userController.calculateWalletAccounting(cleanSender),
            userController.calculateWalletAccounting(cleanRecipient)
        ]);

        console.log(`[FeeDistributionEngine] ⚡ P2P 초고속 송금 및 6:4 수수료 분배 성공 (${executionTimeMs}ms)`);
        console.log(`   - 송신자: ${cleanSender} (-${feeCalculation.totalDeduction} BW)`);
        console.log(`   - 수신자: ${cleanRecipient} (+${feeCalculation.amount} BW)`);
        console.log(`   - 🏛️ ECO 60%: ${ecoWalletAddress} (+${feeCalculation.ecosystemFee} BW)`);
        console.log(`   - 💻 DEV 40%: ${devWalletAddress} (+${feeCalculation.devFee} BW)`);

        return {
            success: true,
            network: 'MAINNET',
            txHash,
            senderAddress: cleanSender,
            recipientAddress: cleanRecipient,
            amount: feeCalculation.amount,
            fee: feeCalculation.totalFee,
            executionTimeMs,
            feeDistribution: feeDistributionData,
            senderNewBalance: updatedSenderAccounting.availableBalance,
            recipientNewBalance: updatedRecipientAccounting.availableBalance
        };
    }

    /**
     * [알고리즘 3] 블록 생성 수수료(건당 고정 0.001 BW) 6:4 원자적 분배
     * - 백서 v1.0 제1.2절 명문화: 블록 1개 생성 시마다 0.001 BW 수수료 발생
     * - 60% 생태계 조성 자금 금고: 0.001 * 0.60 = 0.00060000... BW
     * - 40% 개발팀 운영 자금 금고: 0.001 * 0.40 = 0.00040000... BW
     * - 0.0006 + 0.0004 = 0.001 BW (단 1 Wei 오차 없는 Zero-Sum 무결성 보장)
     */
    public async distributeBlockCreationFee(blockHeight: number): Promise<void> {
        try {
            const blockFeeAmount = '0.00100000000000000000000000000000000000000000000000';
            const totalFeeDec = new Decimal(blockFeeAmount);
            const ecoFeeDec = totalFeeDec.mul(0.60); // 0.0006 BW
            const devFeeDec = totalFeeDec.mul(0.40); // 0.0004 BW

            const now = new Date();
            const txHash = `BLOCK_MINT_FEE_${blockHeight}_${now.getTime()}`;

            const ecoWalletAddress = SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress;
            const devWalletAddress = SYSTEM_TREASURY_WALLETS.DEV_FEE_40.walletAddress;

            const ecoFeeTx = new Transaction({
                txHash: `${txHash}_ECO_60`,
                senderAddress: 'BITWISH_BLOCK_MINT_GENESIS',
                recipientAddress: ecoWalletAddress,
                amount: parseFloat(ecoFeeDec.toFixed(8)),
                amountStr: ecoFeeDec.toFixed(50),
                fee: 0,
                feeStr: '0.00000000000000000000000000000000000000000000000000',
                type: 'BLOCK_MINT_FEE',
                status: 'SUCCESS',
                isFeeSplit: true,
                executionTimeMs: 0,
                timestamp: now,
                blockHeight
            });

            const devFeeTx = new Transaction({
                txHash: `${txHash}_DEV_40`,
                senderAddress: 'BITWISH_BLOCK_MINT_GENESIS',
                recipientAddress: devWalletAddress,
                amount: parseFloat(devFeeDec.toFixed(8)),
                amountStr: devFeeDec.toFixed(50),
                fee: 0,
                feeStr: '0.00000000000000000000000000000000000000000000000000',
                type: 'BLOCK_MINT_FEE',
                status: 'SUCCESS',
                isFeeSplit: true,
                executionTimeMs: 0,
                timestamp: now,
                blockHeight
            });

            await Promise.all([ecoFeeTx.save(), devFeeTx.save()]);
            console.log(`[FeeDistributionEngine] ⛏️ 블록 #${blockHeight} 생성 수수료(0.001 BW) 6:4 분배 완료 (생태계: +${ecoFeeDec.toFixed(8)} BW, 개발팀: +${devFeeDec.toFixed(8)} BW)`);
        } catch (error) {
            console.error(`[FeeDistributionEngine] ❌ 블록 #${blockHeight} 수수료 분배 실패:`, error);
        }
    }
}

export const feeDistributionEngine = FeeDistributionEngine.getInstance();
