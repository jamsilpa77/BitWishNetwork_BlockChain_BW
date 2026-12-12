/**
 * BitWishNetwork Mining System
 * [공정 4-1] 65% 커뮤니티 풀(BitWish-Miner-Pool) -> 유저 지갑 1:1 마이그레이션 에어드롭 엔진
 *
 * - 15일 타임락 만료 시 65% 커뮤니티 풀(13,650,000,000 BW)에서 유저 지갑으로 1:1 온체인 에어드롭 트랜잭션 발행
 * - MonthlySettlement.migrationTxHash 원자적 락을 통해 동일 정산 월 중복 이관 원천 차단
 * - bitwish_network.accounts 의 BitWish-Miner-Pool 잔액 50자리 정밀 차감 및 유저 계정 가산 동기화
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
    amount?: string;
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
     * 단일 월간 정산 레코드에 대한 1:1 마이그레이션 에어드롭 멱등 집행
     */
    public async executeAirdropForSettlement(settlement: IMonthlySettlement): Promise<IMigrationAirdropResult> {
        try {
            if (!settlement || !settlement._id) {
                return { executed: false, reason: 'INVALID_SETTLEMENT' };
            }

            if (settlement.migrationTxHash && settlement.migrationTxHash.trim() !== '') {
                return { executed: false, txHash: settlement.migrationTxHash, reason: 'ALREADY_MIGRATED' };
            }

            const totalAmtDec = new Decimal(settlement.totalAmount || '0');
            if (totalAmtDec.lte(0)) {
                await MonthlySettlement.updateOne(
                    { _id: settlement._id, migrationStatus: { $in: ['LOCKED', 'UNLOCKED'] } },
                    { $set: { migrationStatus: 'MIGRATED', migrationDate: new Date() } }
                );
                return { executed: false, reason: 'ZERO_AMOUNT' };
            }

            const startTime = Date.now();
            const now = new Date();
            const txHash = '0x' + crypto.createHash('sha256')
                .update(`MIGRATION_AIRDROP:${settlement.walletAddress}:${settlement.year}:${settlement.month}:${crypto.randomBytes(8).toString('hex')}`)
                .digest('hex');

            // 1. 원자적 상태 선점: 동일 레코드에 대해 동시 중복 집행 원천 차단
            const lockedDoc = await MonthlySettlement.findOneAndUpdate(
                {
                    _id: settlement._id,
                    migrationStatus: { $in: ['LOCKED', 'UNLOCKED'] },
                    $or: [
                        { migrationTxHash: { $exists: false } },
                        { migrationTxHash: null },
                        { migrationTxHash: '' }
                    ]
                },
                {
                    $set: {
                        migrationStatus: 'MIGRATED',
                        migrationDate: now,
                        migrationTxHash: txHash
                    }
                },
                { new: true }
            );

            if (!lockedDoc) {
                return { executed: false, reason: 'CONCURRENT_OR_ALREADY_DONE' };
            }

            const minerPool = SYSTEM_TOKEN_POOLS.MINER_POOL;
            const amountStr = totalAmtDec.toFixed(50);
            const zeroFeeStr = '0.00000000000000000000000000000000000000000000000000';
            const execMs = Math.max(1, Date.now() - startTime);

            const bwChainCore = (global as any).bwChainCore;
            const isCoreActive = Boolean(bwChainCore && bwChainCore.isInitialized && typeof bwChainCore.enqueueVerifiedTransaction === 'function');

            // 2. Transaction 원장에 65% 커뮤니티 풀 -> 유저 지갑 1:1 에어드롭 영수증 기록
            await Transaction.create({
                txHash,
                senderAddress: minerPool.walletAddress,
                recipientAddress: lockedDoc.walletAddress.trim(),
                amount: Number(totalAmtDec.toFixed(8)),
                amountStr,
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
                    txHash,
                    from: minerPool.walletAddress,
                    to: lockedDoc.walletAddress.trim(),
                    amount: amountStr,
                    fee: zeroFeeStr,
                    nonce: 0,
                    type: 'MIGRATION_AIRDROP',
                    timestamp: now.getTime()
                });
            }

            // 3. bitwish_network.accounts 의 BitWish-Miner-Pool 잔액 차감 및 유저 계정 1:1 가산
            try {
                const networkDb = mongoose.connection.useDb('bitwish_network');
                const accountsCol = networkDb.collection('accounts');

                const poolAcc = await accountsCol.findOne({ address: minerPool.identifier });
                const currentPoolBal = new Decimal(poolAcc?.balance || minerPool.totalAllocation || '13650000000');
                const nextPoolBal = Decimal.max(0, currentPoolBal.minus(totalAmtDec));

                await accountsCol.updateOne(
                    { address: minerPool.identifier },
                    {
                        $set: {
                            balance: nextPoolBal.toString(),
                            walletAddress: minerPool.walletAddress,
                            systemWalletIdentifier: minerPool.identifier,
                            isSystemWallet: true
                        }
                    },
                    { upsert: true }
                );

                const userAddr = lockedDoc.walletAddress.trim();
                const userAcc = await accountsCol.findOne({
                    address: { $regex: new RegExp('^' + userAddr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }
                });
                const currentUserBal = new Decimal(userAcc?.balance || '0');
                const nextUserBal = currentUserBal.plus(totalAmtDec);

                await accountsCol.updateOne(
                    { address: userAcc ? userAcc.address : userAddr },
                    {
                        $set: {
                            balance: nextUserBal.toString(),
                            walletAddress: userAddr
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
            } catch (accErr) {
                console.warn('⚠️ [MigrationAirdropService] accounts 풀 잔액 동기화 경고:', accErr);
            }

            console.log(`🎁 [공정 4-1 1:1 마그 에어드롭 완료] ${minerPool.walletAddress} -> ${lockedDoc.walletAddress} | +${totalAmtDec.toFixed(8)} BW | txHash=${txHash}`);

            return {
                executed: true,
                txHash,
                amount: amountStr
            };
        } catch (error) {
            console.error('❌ [MigrationAirdropService] 1:1 에어드롭 집행 실패:', error);
            return { executed: false, reason: 'EXECUTION_ERROR' };
        }
    }
}

export const migrationAirdropService = MigrationAirdropService.getInstance();
