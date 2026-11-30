/**
 * BitWish Network System Wallet Service
 * [BitWish Network 1차 백서 (Whitepaper v1.0)] 제1.2절 및 제1.5절 공인 시스템 지갑 부트스트랩 및 원장 관리
 */

import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import { SYSTEM_TREASURY_WALLETS, ISystemWalletDefinition } from '../constants/SystemWallets';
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
     * [공정 1-1] 서버 부팅 시 2대 수수료 금고 지갑 자동 초기화 및 원장 안착
     */
    public async initializeSystemTreasuryWallets(): Promise<void> {
        try {
            console.log('🏛️ [SystemWalletService] 백서 v1.0 공인 2대 수수료 금고 지갑 부트스트랩 개시...');

            const wallets = [
                SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60,
                SYSTEM_TREASURY_WALLETS.DEV_FEE_40
            ];

            for (const w of wallets) {
                await this.ensureSystemWalletExists(w);
            }

            console.log('✅ [SystemWalletService] 2대 수수료 금고 지갑 원장 안착 완료!');
            console.log(`   - 생태계 조성 자금(60%): ${SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress}`);
            console.log(`   - 개발팀 운영 자금(40%): ${SYSTEM_TREASURY_WALLETS.DEV_FEE_40.walletAddress}`);
        } catch (error) {
            console.error('❌ [SystemWalletService] 수수료 금고 지갑 부트스트랩 실패:', error);
        }
    }

    /**
     * 개별 시스템 지갑 존재 보장 및 원자적 등록 (findAndModify upsert)
     */
    private async ensureSystemWalletExists(def: ISystemWalletDefinition): Promise<void> {
        const address = def.walletAddress.trim();
        const addressRegex = new RegExp('^' + address + '$', 'i');

        // 1. User 컬렉션에 시스템 공식 계정 등록
        const referralCode = def.identifier.replace(/_/g, '').substring(0, 12).toUpperCase();

        await User.findOneAndUpdate(
            { walletAddress: addressRegex },
            {
                $setOnInsert: {
                    walletAddress: address,
                    publicKey: address,
                    encryptedMnemonic: 'SYSTEM_RESERVED_TREASURY_VAULT',
                    secondPasswordHash: 'SYSTEM_SECURED_MASTER_KEY',
                    myReferralCode: referralCode,
                    referrerCode: null,
                    isKycVerified: true,
                    kycVerifiedDate: new Date('2026-01-01T00:00:00.000Z'),
                    isOTPEnabled: true,
                    isSystemWallet: true,
                    systemWalletIdentifier: def.identifier,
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
     */
    public async getTreasuryStats() {
        const ecoDef = SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60;
        const devDef = SYSTEM_TREASURY_WALLETS.DEV_FEE_40;

        const [ecoAccounting, devAccounting] = await Promise.all([
            userController.calculateWalletAccounting(ecoDef.walletAddress),
            userController.calculateWalletAccounting(devDef.walletAddress)
        ]);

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
                description: devDef.description
            },
            totalFeeCollected: new Decimal(ecoAccounting.totalReceived)
                .plus(new Decimal(devAccounting.totalReceived))
                .toFixed(50)
        };
    }
}

export const systemWalletService = SystemWalletService.getInstance();
