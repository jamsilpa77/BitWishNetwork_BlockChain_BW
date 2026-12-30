/**
 * BitWishNetwork Mining System
 * [공정 4-1 & 공정 P-4] 65% 커뮤니티 풀(BitWish-Miner-Pool) / 15% 파트너 풀(BitWish-Partner-Pool) 1:1 이중 풀 마이그레이션 에어드롭 엔진
 *
 * - 15일 타임락 만료 시:
 *   • communityAmount -> 65% 커뮤니티 풀(13,650,000,000 BW)에서 migrationTxHash 원자적 락으로 출금
 *   • partnerAmount   -> 15% 파트너 풀(3,150,000,000 BW)에서 partnerMigrationTxHash 원자적 락으로 출금
 * - 구형 정산 레코드(communityAmount/partnerAmount 미존재)는 totalAmount 전량을 MINER_POOL(65%)로 하위 호환 출금
 * - bitwish_network.accounts 의 각 풀 잔액 50자리 정밀 차감 및 유저 계정 1:1 가산 동기화
 */

import crypto from 'crypto';
import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import MonthlySettlement, { IMonthlySettlement } from '../models/MonthlySettlement';
import Transaction from '../models/Transaction';
import { SYSTEM_TOKEN_POOLS } from '../constants/SystemWallets';

Decimal.set({ precision: 50 });

export interface IMigrationAirdropResult {
    executed: boolean;
    txHash?: string;
    partnerTxHash?: string;
    amount?: string;
    communityAmount?: string;
    partnerAmount?: string;
    reason?: string;
}

export class MigrationAirdropService {
    private static instance: MigrationAirdropService;

    public static getInstance(): MigrationAirdropService {
        if (!MigrationAirdropService.instance) {
            MigrationAirdropService.instance = new MigrationAirdropService();
        }
        return MigrationAirdropService.instance;
    }

    /**
     * bitwish_network.accounts 에서 특정 시스템 풀 차감 및 유저 계정 1:1 가산 헬퍼
     */
    private async syncPoolAndUserAccounts(params: {
        poolIdentifier: string;
        poolWalletAddress: string;
        defaultAllocation: string;
        userAddress: string;
        amountDec: Decimal;
    }): Promise<void> {
        const networkDb = mongoose.connection.useDb('bitwish_network');
        const accountsCol = networkDb.collection('accounts');

        const poolAcc = await accountsCol.findOne({ address: params.poolIdentifier });
        const currentPoolBal = new Decimal(poolAcc?.balance || params.defaultAllocation);
        const nextPoolBal = Decimal.max(0, currentPoolBal.minus(params.amountDec));

        await accountsCol.updateOne(
            { address: params.poolIdentifier },
            {
                $set: {
                    balance: nextPoolBal.toString(),
                    walletAddress: params.poolWalletAddress,
                    systemWalletIdentifier: params.poolIdentifier,
                    isSystemWallet: true
                }
            },
            { upsert: true }
        );

        const cleanUserAddr = params.userAddress.trim();
        const userAcc = await accountsCol.findOne({
            address: { $regex: new RegExp('^' + cleanUserAddr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }
        });
        const currentUserBal = new Decimal(userAcc?.balance || '0');
        const nextUserBal = currentUserBal.plus(params.amountDec);

        await accountsCol.updateOne(
            { address: userAcc ? userAcc.address : cleanUserAddr },
            {
                $set: {
                    balance: nextUserBal.toString(),
                    walletAddress: cleanUserAddr
                },
                $setOnInsert: {
                    nonce: 0,
                    codeHash: '',
                    storageRoot: '',
                    isContract: false
                }
            },
            { upsert: true }
        );
    }

    /**
     * 단일 월간 정산 레코드에 대한 65% 커뮤니티 / 15% 파트너 이중 풀 1:1 에어드롭 멱등 집행
     */
    public async executeAirdropForSettlement(settlement: IMonthlySettlement): Promise<IMigrationAirdropResult> {
        try {
            if (!settlement || !settlement._id) {
                return { executed: false, reason: 'INVALID_SETTLEMENT' };
            }

            // [공정 P-4] 구형 정산 레코드 하위 호환: split 필드 미존재 시 totalAmount 전량을 커뮤니티 풀(65%)로 처리
            const hasSplitFields =
                (settlement.communityAmount !== undefined && settlement.communityAmount !== null && settlement.communityAmount !== '') ||
                (settlement.partnerAmount !== undefined && settlement.partnerAmount !== null && settlement.partnerAmount !== '');

            const communityAmtDec = hasSplitFields
                ? new Decimal(settlement.communityAmount || '0')
                : new Decimal(settlement.totalAmount || '0');
            const partnerAmtDec = hasSplitFields
                ? new Decimal(settlement.partnerAmount || '0')
                : new Decimal('0');
            const totalAmtDec = communityAmtDec.plus(partnerAmtDec);

            if (totalAmtDec.lte(0)) {
                await MonthlySettlement.updateOne(
                    { _id: settlement._id, migrationStatus: { $in: ['LOCKED', 'UNLOCKED'] } },
                    { $set: { migrationStatus: 'MIGRATED', migrationDate: new Date() } }
                );
                return { executed: false, reason: 'ZERO_AMOUNT' };
            }

            const existingCommunityTx = (settlement.migrationTxHash || '').trim();
            const existingPartnerTx = (settlement.partnerMigrationTxHash || '').trim();

            const needCommunity = communityAmtDec.gt(0) && !existingCommunityTx;
            const needPartner = partnerAmtDec.gt(0) && !existingPartnerTx;

            if (!needCommunity && !needPartner) {
                return {
                    executed: false,
                    txHash: existingCommunityTx || undefined,
                    partnerTxHash: existingPartnerTx || undefined,
                    reason: 'ALREADY_MIGRATED'
                };
            }

            const startTime = Date.now();
            const now = new Date();
            const communityTxHash = needCommunity
                ? '0x' + crypto.createHash('sha256')
                    .update(`MIGRATION_AIRDROP:${settlement.walletAddress}:${settlement.year}:${settlement.month}:${crypto.randomBytes(8).toString('hex')}`)
                    .digest('hex')
                : '';
            const partnerTxHash = needPartner
                ? '0x' + crypto.createHash('sha256')
                    .update(`PARTNER_MIGRATION_AIRDROP:${settlement.walletAddress}:${settlement.year}:${settlement.month}:${crypto.randomBytes(8).toString('hex')}`)
                    .digest('hex')
                : '';

            // 1. 원자적 상태 선점: 필요한 풀 레그의 txHash 필드가 비어 있을 때만 단일 원자적 업데이트로 락 획득
            const lockConditions: any[] = [{ _id: settlement._id }];
            if (needCommunity) {
                lockConditions.push({
                    $or: [
                        { migrationTxHash: { $exists: false } },
                        { migrationTxHash: null },
                        { migrationTxHash: '' }
                    ]
                });
            }
            if (needPartner) {
                lockConditions.push({
                    $or: [
                        { partnerMigrationTxHash: { $exists: false } },
                        { partnerMigrationTxHash: null },
                        { partnerMigrationTxHash: '' }
                    ]
                });
            }

            const setPayload: Record<string, any> = {
                migrationStatus: 'MIGRATED',
                migrationDate: now
            };
            if (needCommunity) setPayload.migrationTxHash = communityTxHash;
            if (needPartner) setPayload.partnerMigrationTxHash = partnerTxHash;

            const lockedDoc = await MonthlySettlement.findOneAndUpdate(
                { $and: lockConditions },
                { $set: setPayload },
                { new: true }
            );

            if (!lockedDoc) {
                return { executed: false, reason: 'CONCURRENT_OR_ALREADY_DONE' };
            }

            const zeroFeeStr = '0.00000000000000000000000000000000000000000000000000';
            const execMs = Math.max(1, Date.now() - startTime);
            const userAddr = lockedDoc.walletAddress.trim();
            const bwChainCore = (global as any).bwChainCore;
            const isCoreActive = Boolean(bwChainCore && bwChainCore.isInitialized && typeof bwChainCore.enqueueVerifiedTransaction === 'function');

            // 2-A. 65% 커뮤니티 풀(BitWish-Miner-Pool) 출금 집행
            if (needCommunity) {
                const minerPool = SYSTEM_TOKEN_POOLS.MINER_POOL;
                const communityAmountStr = communityAmtDec.toFixed(50);

                await Transaction.create({
                    txHash: communityTxHash,
                    senderAddress: minerPool.walletAddress,
                    recipientAddress: userAddr,
                    amount: Number(communityAmtDec.toFixed(8)),
                    amountStr: communityAmountStr,
                    fee: 0,
                    feeStr: zeroFeeStr,
                    executionTimeMs: execMs,
                    type: 'MIGRATION_AIRDROP',
                    network: 'MAINNET',
                    status: isCoreActive ? 'PENDING' : 'SUCCESS',
                    isFeeSplit: false,
                    timestamp: now
                });

                if (isCoreActive) {
                    bwChainCore.enqueueVerifiedTransaction({
                        txHash: communityTxHash,
                        from: minerPool.walletAddress,
                        to: userAddr,
                        amount: communityAmountStr,
                        fee: zeroFeeStr,
                        nonce: 0,
                        type: 'MIGRATION_AIRDROP',
                        timestamp: now.getTime()
                    });
                }

                try {
                    await this.syncPoolAndUserAccounts({
                        poolIdentifier: minerPool.identifier,
                        poolWalletAddress: minerPool.walletAddress,
                        defaultAllocation: minerPool.totalAllocation || '13650000000',
                        userAddress: userAddr,
                        amountDec: communityAmtDec
                    });
                } catch (accErr) {
                    console.warn('⚠️ [MigrationAirdropService] MINER_POOL accounts 동기화 경고:', accErr);
                }

                console.log(`🎁 [공정 P-4 65% 커뮤니티 풀 에어드롭 완료] ${minerPool.walletAddress} -> ${userAddr} | +${communityAmtDec.toFixed(8)} BW | txHash=${communityTxHash}`);
            }

            // 2-B. 15% 파트너 풀(BitWish-Partner-Pool) 출금 집행
            if (needPartner) {
                const partnerPool = SYSTEM_TOKEN_POOLS.PARTNER_POOL;
                const partnerAmountStr = partnerAmtDec.toFixed(50);

                await Transaction.create({
                    txHash: partnerTxHash,
                    senderAddress: partnerPool.walletAddress,
                    recipientAddress: userAddr,
                    amount: Number(partnerAmtDec.toFixed(8)),
                    amountStr: partnerAmountStr,
                    fee: 0,
                    feeStr: zeroFeeStr,
                    executionTimeMs: execMs,
                    type: 'PARTNER_MIGRATION_AIRDROP',
                    network: 'MAINNET',
                    status: isCoreActive ? 'PENDING' : 'SUCCESS',
                    isFeeSplit: false,
                    timestamp: now
                });

                if (isCoreActive) {
                    bwChainCore.enqueueVerifiedTransaction({
                        txHash: partnerTxHash,
                        from: partnerPool.walletAddress,
                        to: userAddr,
                        amount: partnerAmountStr,
                        fee: zeroFeeStr,
                        nonce: 0,
                        type: 'PARTNER_MIGRATION_AIRDROP',
                        timestamp: now.getTime()
                    });
                }

                try {
                    await this.syncPoolAndUserAccounts({
                        poolIdentifier: partnerPool.identifier,
                        poolWalletAddress: partnerPool.walletAddress,
                        defaultAllocation: partnerPool.totalAllocation || '3150000000',
                        userAddress: userAddr,
                        amountDec: partnerAmtDec
                    });
                } catch (accErr) {
                    console.warn('⚠️ [MigrationAirdropService] PARTNER_POOL accounts 동기화 경고:', accErr);
                }

                console.log(`🏪 [공정 P-4 15% 파트너 풀 에어드롭 완료] ${partnerPool.walletAddress} -> ${userAddr} | +${partnerAmtDec.toFixed(8)} BW | txHash=${partnerTxHash}`);
            }

            return {
                executed: true,
                txHash: communityTxHash || existingCommunityTx || undefined,
                partnerTxHash: partnerTxHash || existingPartnerTx || undefined,
                amount: totalAmtDec.toFixed(50),
                communityAmount: communityAmtDec.toFixed(50),
                partnerAmount: partnerAmtDec.toFixed(50)
            };
        } catch (error) {
            console.error('❌ [MigrationAirdropService] 1:1 이중 풀 에어드롭 집행 실패:', error);
            return { executed: false, reason: 'EXECUTION_ERROR' };
        }
    }
}

export const migrationAirdropService = MigrationAirdropService.getInstance();
