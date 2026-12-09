/**
 * BitWish Network System Wallet Service
 * [BitWish Network 1차 백서 (Whitepaper v1.0)] 제1.2절 및 제1.5절 공인 시스템 지갑 부트스트랩 및 원장 관리
 */

import mongoose from 'mongoose';
import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import { SYSTEM_TREASURY_WALLETS, SYSTEM_TOKEN_POOLS, ALL_SYSTEM_WALLETS, ISystemWalletDefinition } from '../constants/SystemWallets';
import { userController } from '../controllers/UserController';
import Decimal from 'decimal.js';

export class SystemWalletService {
    private static instance: SystemWalletService;

    public static getInstance(): SystemWalletService {
        if (!SystemWalletService.instance) {
            SystemWalletService.instance = new SystemWalletService();
        }
        return SystemWalletService.instance;
    }

    /**
     * [공정 4] 서버 부팅 시 백서 v1.0 공인 5대 시스템 지갑(수수료 금고 2개 + 토큰 분배 풀 3개) 자동 초기화 및 원장 안착
     */
    public async initializeAllSystemWallets(): Promise<void> {
        try {
            console.log('🏛️ [SystemWalletService] 백서 v1.0 공인 5대 시스템 지갑 부트스트랩 개시...');

            for (const w of ALL_SYSTEM_WALLETS) {
                await this.ensureSystemWalletExists(w);
            }

            // bitwish_network.accounts 의 3대 토큰 풀 문서에도 공식 BW 주소 메타데이터 동기화
            try {
                const networkDb = mongoose.connection.useDb('bitwish_network');
                const accountsCol = networkDb.collection('accounts');
                for (const pool of [SYSTEM_TOKEN_POOLS.MINER_POOL, SYSTEM_TOKEN_POOLS.PARTNER_POOL, SYSTEM_TOKEN_POOLS.FOUNDATION_POOL]) {
                    await accountsCol.updateOne(
                        { address: pool.identifier },
                        {
                            $set: {
                                walletAddress: pool.walletAddress,
                                systemWalletIdentifier: pool.identifier,
                                isSystemWallet: true
                            },
                            $setOnInsert: {
                                address: pool.identifier,
                                balance: pool.totalAllocation || '0',
                                nonce: 0,
                                codeHash: '',
                                storageRoot: '',
                                isContract: false
                            }
                        },
                        { upsert: true }
                    );
                }
            } catch (poolSyncErr) {
                console.warn('⚠️ [SystemWalletService] 3대 풀 온체인 계정 메타데이터 동기화 대기:', poolSyncErr);
            }

            console.log('✅ [SystemWalletService] 백서 v1.0 공인 5대 시스템 지갑 원장 안착 완료!');
            console.log(`   - [금고 1] 생태계 조성 자금(60%): ${SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress}`);
            console.log(`   - [금고 2] 개발팀 운영 자금(40%): ${SYSTEM_TREASURY_WALLETS.DEV_FEE_40.walletAddress}`);
            console.log(`   - [풀 1]   마이너/커뮤니티(65%): ${SYSTEM_TOKEN_POOLS.MINER_POOL.walletAddress} (${SYSTEM_TOKEN_POOLS.MINER_POOL.totalAllocation} BW)`);
            console.log(`   - [풀 2]   파트너/사업자(15%):   ${SYSTEM_TOKEN_POOLS.PARTNER_POOL.walletAddress} (${SYSTEM_TOKEN_POOLS.PARTNER_POOL.totalAllocation} BW)`);
            console.log(`   - [풀 3]   재단/개발운영(20%):   ${SYSTEM_TOKEN_POOLS.FOUNDATION_POOL.walletAddress} (${SYSTEM_TOKEN_POOLS.FOUNDATION_POOL.totalAllocation} BW)`);
        } catch (error) {
            console.error('❌ [SystemWalletService] 5대 시스템 지갑 부트스트랩 실패:', error);
        }
    }

    /**
     * [하위 호환 래퍼] 기존 2대 수수료 금고 부트스트랩 호출 시 5대 시스템 지갑 전체 부트스트랩 실행
     */
    public async initializeSystemTreasuryWallets(): Promise<void> {
        await this.initializeAllSystemWallets();
    }

    /**
     * 개별 시스템 지갑 존재 보장 및 원자적 등록 (findOneAndUpdate upsert)
     * - [공정 4] isKycVerified: false 및 isSystemWallet: true 강제 설정으로 대기자·랭킹 오염 원천 차단
     */
    private async ensureSystemWalletExists(def: ISystemWalletDefinition): Promise<void> {
        const address = def.walletAddress.trim();
        const addressRegex = new RegExp('^' + address + '$', 'i');

        // 1. User 컬렉션에 시스템 공식 계정 등록 (기존 금고 계정도 isSystemWallet: true & isKycVerified: false 보정)
        const referralCode = def.identifier.replace(/[^a-zA-Z0-9]/g, '').substring(0, 12).toUpperCase();

        await User.findOneAndUpdate(
            { walletAddress: addressRegex },
            {
                $set: {
                    isSystemWallet: true,
                    systemWalletIdentifier: def.identifier,
                    isKycVerified: false
                },
                $setOnInsert: {
                    walletAddress: address,
                    publicKey: address,
                    encryptedMnemonic: def.isFeeTreasury ? 'SYSTEM_RESERVED_TREASURY_VAULT' : 'SYSTEM_RESERVED_TOKEN_POOL',
                    secondPasswordHash: 'SYSTEM_SECURED_MASTER_KEY',
                    myReferralCode: referralCode,
                    referrerCode: null,
                    isOTPEnabled: true,
                    ipAddress: '127.0.0.1'
                }
            },
            { upsert: true, new: true }
        );

        // 2. MiningState 컬렉션 초기화
        await MiningState.findOneAndUpdate(
            { walletAddress: addressRegex },
            {
                $setOnInsert: {
                    walletAddress: address,
                    isMining: false,
                    accumulatedReward: '0.00000000000000000000000000000000000000000000000000',
                    referralCount: 0,
                    currentBaseRate: '0.00000000',
                    currentTotalRate: '0.00000000',
                    referralBonusRate: '0.00',
                    attendanceBonusRate: '0.00',
                    extensionBonusRate: '0.00',
                    partnerStatus: 'NOT_REGISTERED'
                }
            },
            { upsert: true, new: true }
        );

        // 3. BonusRecord 컬렉션 초기화
        await BonusRecord.findOneAndUpdate(
            { walletAddress: addressRegex },
            {
                $setOnInsert: {
                    walletAddress: address,
                    referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                    referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
                    referralList: [],
                    attendanceHistory: []
                }
            },
            { upsert: true, new: true }
        );
    }

    /**
     * 2대 수수료 금고 지갑의 실시간 자산 및 통계 현황 집계
     * [공정 2] 원천별 소계 (P2P 송금 수수료 vs 블록 주조 수수료) 50자리 초정밀 집계
     */
    public async getTreasuryStats() {
        const ecoDef = SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60;
        const devDef = SYSTEM_TREASURY_WALLETS.DEV_FEE_40;

        const [ecoAccounting, devAccounting] = await Promise.all([
            userController.calculateWalletAccounting(ecoDef.walletAddress),
            userController.calculateWalletAccounting(devDef.walletAddress)
        ]);

        // [공정 2] MongoDB 트랜잭션 원장에서 원천별(P2P vs 블록 주조) 실 수신액 정밀 집계
        const Transaction = (await import('../models/Transaction')).default;

        // 1. 생태계 금고 원천별 소계 집계 (메인넷 전용 — 테스트넷 거래 100% 격리)
        const ecoTxs = await Transaction.find({
            recipientAddress: new RegExp('^' + ecoDef.walletAddress.trim() + '$', 'i'),
            status: { $in: ['SUCCESS', 'COMPLETED'] },
            network: { $ne: 'TESTNET' }
        }).lean();

        let ecoP2pTotal = new Decimal(0);
        let ecoBlockTotal = new Decimal(0);

        ecoTxs.forEach(tx => {
            const amountVal = new Decimal(tx.amountStr || tx.amount || 0);
            if (tx.senderAddress === 'BITWISH_BLOCK_MINT_GENESIS' || (tx.txHash && tx.txHash.startsWith('BLOCK_MINT_FEE_'))) {
                ecoBlockTotal = ecoBlockTotal.plus(amountVal);
            } else {
                ecoP2pTotal = ecoP2pTotal.plus(amountVal);
            }
        });

        // 2. 개발팀 금고 원천별 소계 집계 (메인넷 전용 — 테스트넷 거래 100% 격리)
        const devTxs = await Transaction.find({
            recipientAddress: new RegExp('^' + devDef.walletAddress.trim() + '$', 'i'),
            status: { $in: ['SUCCESS', 'COMPLETED'] },
            network: { $ne: 'TESTNET' }
        }).lean();

        let devP2pTotal = new Decimal(0);
        let devBlockTotal = new Decimal(0);

        devTxs.forEach(tx => {
            const amountVal = new Decimal(tx.amountStr || tx.amount || 0);
            if (tx.senderAddress === 'BITWISH_BLOCK_MINT_GENESIS' || (tx.txHash && tx.txHash.startsWith('BLOCK_MINT_FEE_'))) {
                devBlockTotal = devBlockTotal.plus(amountVal);
            } else {
                devP2pTotal = devP2pTotal.plus(amountVal);
            }
        });

        const totalP2pCollected = ecoP2pTotal.plus(devP2pTotal).toFixed(50);
        const totalBlockCollected = ecoBlockTotal.plus(devBlockTotal).toFixed(50);
        const totalFeeCollected = new Decimal(ecoAccounting.totalReceived)
            .plus(new Decimal(devAccounting.totalReceived))
            .toFixed(50);

        return {
            timestamp: new Date().toISOString(),
            ecosystem: {
                identifier: ecoDef.identifier,
                name: ecoDef.name,
                address: ecoDef.walletAddress,
                shareRatio: '60%',
                balance: ecoAccounting.availableBalance,
                totalReceived: ecoAccounting.totalReceived,
                totalSent: ecoAccounting.totalSent,
                p2pFeeTotal: ecoP2pTotal.toFixed(50),
                blockFeeTotal: ecoBlockTotal.toFixed(50),
                description: ecoDef.description
            },
            development: {
                identifier: devDef.identifier,
                name: devDef.name,
                address: devDef.walletAddress,
                shareRatio: '40%',
                balance: devAccounting.availableBalance,
                totalReceived: devAccounting.totalReceived,
                totalSent: devAccounting.totalSent,
                p2pFeeTotal: devP2pTotal.toFixed(50),
                blockFeeTotal: devBlockTotal.toFixed(50),
                description: devDef.description
            },
            totalFeeCollected,
            totalP2pCollected,
            totalBlockCollected
        };
    }
}

export const systemWalletService = SystemWalletService.getInstance();
