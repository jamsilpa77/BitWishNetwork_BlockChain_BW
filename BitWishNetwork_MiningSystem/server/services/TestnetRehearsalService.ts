/**
 * BitWishNetwork Mining System
 * [공정 4] 테스트넷(TESTNET) 온체인 리허설 블록 실링 서비스
 *
 * - 메인넷 bitwish_network.blocks 와 100% 물리적으로 분리된 testnet_blocks 컬렉션 사용
 * - TESTNET 트랜잭션(PENDING)을 모아 머클 루트·이전 블록 해시 체인으로 봉인 후 SUCCESS 확정
 */

import crypto from 'crypto';
import mongoose from 'mongoose';
import Transaction from '../models/Transaction';
import { multiValidatorConsensusService } from './MultiValidatorConsensusService';

export class TestnetRehearsalService {
    private static instance: TestnetRehearsalService;
    private isSealing: boolean = false;

    public static getInstance(): TestnetRehearsalService {
        if (!TestnetRehearsalService.instance) {
            TestnetRehearsalService.instance = new TestnetRehearsalService();
        }
        return TestnetRehearsalService.instance;
    }

    private computeMerkleRoot(hashes: string[]): string {
        if (hashes.length === 0) {
            return '0'.repeat(64);
        }
        let level = hashes.map(h => crypto.createHash('sha256').update(h).digest('hex'));
        if (level.length === 1) return level[0];
        while (level.length > 1) {
            const next: string[] = [];
            for (let i = 0; i < level.length; i += 2) {
                const left = level[i];
                const right = level[i + 1] || left;
                next.push(crypto.createHash('sha256').update(left + right).digest('hex'));
            }
            level = next;
        }
        return level[0];
    }

    /**
     * 대기 중인 TESTNET 트랜잭션들을 bitwish_network.testnet_blocks 에 봉인하고 SUCCESS 확정
     */
    public async sealPendingTestnetTransactions(): Promise<void> {
        if (this.isSealing) return;
        this.isSealing = true;
        try {
            if (mongoose.connection.readyState !== 1) return;

            const pendingDocs = await Transaction.find({
                network: 'TESTNET',
                status: 'PENDING'
            }).sort({ timestamp: 1 }).limit(100);

            if (pendingDocs.length === 0) return;

            const networkDb = mongoose.connection.useDb('bitwish_network');
            const testnetBlocksCol = networkDb.collection('testnet_blocks');

            // 1. 제네시스 블록(#0) 부재 시 자동 생성
            let lastBlock: any = await testnetBlocksCol.findOne({}, { sort: { blockHeight: -1 } });
            if (!lastBlock) {
                const genesisTimestamp = Date.now();
                const genesisHeader = {
                    version: 1,
                    previousHash: '0'.repeat(64),
                    merkleRoot: '0'.repeat(64),
                    timestamp: genesisTimestamp,
                    difficulty: 1,
                    nonce: 0,
                    networkId: 'BitWish-Testnet-Rehearsal-v1.0',
                    blockHeight: 0,
                    validator: 'BITWISH_TESTNET_GENESIS',
                    blockReward: '0'
                };
                const genesisHash = crypto.createHash('sha256').update(JSON.stringify(genesisHeader)).digest('hex');
                const genesisDoc = {
                    blockHeight: 0,
                    hash: genesisHash,
                    data: { header: genesisHeader, transactions: [], hash: genesisHash },
                    timestamp: genesisTimestamp
                };
                await testnetBlocksCol.replaceOne({ blockHeight: 0 }, genesisDoc, { upsert: true });
                lastBlock = genesisDoc;
            }

            const prevHeight = lastBlock.blockHeight ?? lastBlock.data?.header?.blockHeight ?? 0;
            const prevHash = lastBlock.hash || lastBlock.data?.hash || '0'.repeat(64);
            const nextHeight = prevHeight + 1;

            const txEntries = pendingDocs.map(doc => ({
                hash: doc.txHash,
                from: doc.senderAddress,
                to: doc.recipientAddress,
                amount: doc.amountStr || String(doc.amount || '0'),
                fee: doc.feeStr || String(doc.fee || '0'),
                type: doc.type || 'TRANSFER',
                timestamp: doc.timestamp ? new Date(doc.timestamp).getTime() : Date.now()
            }));

            const merkleRoot = this.computeMerkleRoot(txEntries.map(t => t.hash));
            const nowMs = Date.now();
            const header = {
                version: 1,
                previousHash: prevHash,
                merkleRoot,
                timestamp: nowMs,
                difficulty: 1,
                nonce: 0,
                networkId: 'BitWish-Testnet-Rehearsal-v1.0',
                blockHeight: nextHeight,
                validator: 'BITWISH_TESTNET_SEALER',
                blockReward: '0'
            };
            const blockHash = crypto.createHash('sha256').update(JSON.stringify(header)).digest('hex');

            // [공정 1-20261213 & 공정 3-20261213] 테스트넷 블록도 분산 다중 검증 노드(2/3 BFT) 교차 검증
            const consensus = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
                blockHeight: nextHeight,
                blockHash,
                previousHash: prevHash,
                expectedPreviousHash: prevHash,
                merkleRoot,
                computedMerkleRoot: merkleRoot,
                transactions: txEntries
            });

            if (!consensus.quorumMet) {
                console.error(`❌ [테스트넷 합의 거부] testnet_blocks #${nextHeight} 정족수 미달 (${consensus.approvedCount}/${consensus.totalValidators})`, consensus.errors);
                return;
            }

            await testnetBlocksCol.replaceOne(
                { blockHeight: nextHeight },
                {
                    blockHeight: nextHeight,
                    hash: blockHash,
                    data: { header, transactions: txEntries, hash: blockHash },
                    consensus: {
                        finalityStatus: consensus.finalityStatus,
                        quorumRequired: consensus.quorumRequired,
                        approvedCount: consensus.approvedCount,
                        totalValidators: consensus.totalValidators,
                        validatorAttestations: consensus.validatorAttestations
                    },
                    timestamp: nowMs
                },
                { upsert: true }
            );

            const sealedHashes = txEntries.map(t => t.hash);
            await Transaction.updateMany(
                { txHash: { $in: sealedHashes }, network: 'TESTNET' },
                {
                    $set: {
                        status: 'SUCCESS',
                        blockHeight: nextHeight,
                        blockHash,
                        merkleRoot
                    }
                }
            );

            console.log(`🧪 [테스트넷 리허설 확정] testnet_blocks #${nextHeight} 봉인 완료 (${sealedHashes.length}건 SUCCESS, blockHash=${blockHash.substring(0, 16)}...)`);
        } catch (err) {
            console.error('❌ [TestnetRehearsalService] 테스트넷 블록 실링 오류:', err);
        } finally {
            this.isSealing = false;
        }
    }
}

export const testnetRehearsalService = TestnetRehearsalService.getInstance();
