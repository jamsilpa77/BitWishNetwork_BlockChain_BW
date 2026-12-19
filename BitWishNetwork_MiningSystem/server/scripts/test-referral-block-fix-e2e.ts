/**
 * [공정 3 검증] 추천 보상 1 BW 블록 주조 · BITWISH_P2P_SEALER 분리 · 개인 Referral Reward E2E 실측
 * 테스트 종료 후 생성된 테스트 데이터는 100% 원복 정리됩니다.
 */
import crypto from 'crypto';
import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import { BlockMiningService } from '../services/BlockMiningService';
import { BitWishBlockchain } from '../../../BitWishNetwork_BlockChain/src/engine/BitWishBlockchain';

Decimal.set({ precision: 50 });

async function main() {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/bitwish_mining';
    await mongoose.connect(mongoUri);
    const networkDb = mongoose.connection.useDb('bitwish_network');
    const miningDb = mongoose.connection.useDb('bitwish_mining');

    if (!(global as any).bwChainCore) {
        const bwChainCore = new BitWishBlockchain();
        await bwChainCore.initialize();
        (global as any).bwChainCore = bwChainCore;
    }

    const suffix = Date.now().toString();
    const parentWallet = 'BW' + crypto.randomBytes(20).toString('hex');
    const childWallet = 'BW' + crypto.randomBytes(20).toString('hex');
    const p2pHeights: number[] = [];
    const createdBlockHeights: number[] = [];

    // 테스트 전 DB 상태 스냅샷
    const preBlocks = await networkDb.collection('blocks').find({}).sort({ blockHeight: 1 }).toArray();
    const preTotalBlocks = preBlocks.length;
    const preIssuanceBlocks = await BlockMiningService.getIssuanceBlockCount();
    const prePoolMintCount = await networkDb.collection('blocktransactions').countDocuments({
        walletAddress: 'BitWish-Miner-Pool',
        type: 'Minting'
    });
    const preP2pSealerTxCount = await networkDb.collection('blocktransactions').countDocuments({
        walletAddress: 'BITWISH_P2P_SEALER'
    });
    const preAccounts = await networkDb.collection('accounts').find({}).toArray();

    console.log('=== [사전 로컬 DB 상태 점검] ===');
    console.log(`전체 물리 블록: ${preTotalBlocks}개 | 발행 블록(P2P 제외): ${preIssuanceBlocks}개 | 기존 BITWISH_P2P_SEALER Tx: ${preP2pSealerTxCount}건`);
    for (const b of preBlocks) {
        const h = b.blockHeight ?? b.data?.header?.blockHeight;
        const v = b.data?.header?.validator || b.header?.validator || 'unknown';
        const ts = b.timestamp ? new Date(b.timestamp).toISOString() : 'unknown';
        console.log(` - Block #${h} | validator=${v} | time=${ts}`);
    }

    try {
        // 기존 잔여 발행량/블록 불균형이 테스트 결과를 왜곡하지 않도록 사전 동기화 상태 기록
        const preSync = await BlockMiningService.auditAndSyncGlobalBlocks();
        if (preSync.createdBlocks > 0) {
            const afterPreSyncBlocks = await networkDb.collection('blocks').find({}).sort({ blockHeight: 1 }).toArray();
            for (const b of afterPreSyncBlocks) {
                const h = b.blockHeight ?? b.data?.header?.blockHeight;
                if (!preBlocks.some(pb => (pb.blockHeight ?? pb.data?.header?.blockHeight) === h)) {
                    createdBlockHeights.push(h);
                }
            }
        }

        const baseIssuance = await BlockMiningService.getIssuanceBlockCount();
        const maxHeightDoc = await networkDb.collection('blocks').findOne({}, { sort: { blockHeight: -1 } });
        let maxHeight = maxHeightDoc ? (maxHeightDoc.blockHeight ?? maxHeightDoc.data?.header?.blockHeight ?? 0) : 0;

        // 1. BITWISH_P2P_SEALER (0 BW) 블록 2개 공존 시나리오 주입
        for (let i = 1; i <= 2; i++) {
            const h = maxHeight + i;
            p2pHeights.push(h);
            await networkDb.collection('blocks').insertOne({
                blockHeight: h,
                data: {
                    header: {
                        blockHeight: h,
                        validator: 'BITWISH_P2P_SEALER',
                        timestamp: Date.now()
                    },
                    hash: `E2E_P2P_HASH_${suffix}_${i}`
                },
                timestamp: Date.now()
            });
        }

        const issuanceWithP2p = await BlockMiningService.getIssuanceBlockCount();
        if (issuanceWithP2p !== baseIssuance) {
            throw new Error(`P2P 블록 제외 실패: expected=${baseIssuance}, got=${issuanceWithP2p}`);
        }
        console.log(`✅ [검증 1] BITWISH_P2P_SEALER 2개 삽입 후에도 getIssuanceBlockCount() = ${issuanceWithP2p}개 유지`);

        // 2. 부모·자식 추천 보상(+2 BW) 생성
        await User.create({
            walletAddress: parentWallet,
            publicKey: 'E2E_PUB_P_' + suffix,
            encryptedMnemonic: 'E2E_ENC',
            secondPasswordHash: 'E2E_HASH',
            myReferralCode: 'E2EP' + suffix.slice(-6),
            ipAddress: '127.0.0.1'
        });
        await User.create({
            walletAddress: childWallet,
            publicKey: 'E2E_PUB_C_' + suffix,
            encryptedMnemonic: 'E2E_ENC',
            secondPasswordHash: 'E2E_HASH',
            myReferralCode: 'E2EC' + suffix.slice(-6),
            referrerCode: 'E2EP' + suffix.slice(-6),
            ipAddress: '127.0.0.1'
        });

        const parentState = await MiningState.create({
            walletAddress: parentWallet,
            isMining: false,
            accumulatedReward: '0',
            currentBaseRate: '0.25',
            currentTotalRate: '0.255',
            referralCount: 1
        });
        const childState = await MiningState.create({
            walletAddress: childWallet,
            isMining: false,
            accumulatedReward: '0',
            currentBaseRate: '0.25',
            currentTotalRate: '0.255',
            referralCount: 0
        });

        const parentBonus = await BonusRecord.create({
            walletAddress: parentWallet,
            referralRewardStorage: '1.00000000000000000000000000000000000000000000000000',
            referralBonusStorage: '0',
            referralList: [{ childWalletAddress: childWallet, joinedAt: new Date(), accumulatedBonus: '0', isKycVerified: false, rewardStatus: 'PENDING' }],
            attendanceHistory: []
        });
        const childBonus = await BonusRecord.create({
            walletAddress: childWallet,
            referralRewardStorage: '1.00000000000000000000000000000000000000000000000000',
            referralBonusStorage: '0',
            referralList: [],
            attendanceHistory: []
        });

        // 3. 글로벌 블록 주조 실행 (+2개 기대)
        const syncRes = await BlockMiningService.auditAndSyncGlobalBlocks();
        const afterIssuance = await BlockMiningService.getIssuanceBlockCount();
        if (syncRes.createdBlocks !== 2 || afterIssuance !== baseIssuance + 2 || (syncRes.createdHeights || []).length !== 2) {
            throw new Error(`신규 2블록 주조 실패: created=${syncRes.createdBlocks}, heights=${JSON.stringify(syncRes.createdHeights)}, before=${baseIssuance}, after=${afterIssuance}`);
        }

        const [h1, h2] = syncRes.createdHeights;
        for (const h of [h1, h2]) {
            const blkDoc = await networkDb.collection('blocks').findOne({ blockHeight: h });
            const rewardVal = blkDoc?.data?.header?.blockReward;
            if (!blkDoc || Number(rewardVal) !== 1) {
                throw new Error(`블록 #${h} 보상 1 BW 불일치: blockReward=${rewardVal}`);
            }
            if (!blkDoc.data?.header?.merkleRoot || !blkDoc.data?.header?.previousHash) {
                throw new Error(`블록 #${h} 온체인 상세 헤더 누락`);
            }
        }

        // 새로 생성된 블록 높이 추적 (cleanup용)
        const allNowBlocks = await networkDb.collection('blocks').find({}).toArray();
        for (const b of allNowBlocks) {
            const h = b.blockHeight ?? b.data?.header?.blockHeight;
            if (!preBlocks.some(pb => (pb.blockHeight ?? pb.data?.header?.blockHeight) === h) && !p2pHeights.includes(h)) {
                createdBlockHeights.push(h);
            }
        }
        console.log(`✅ [검증 2] P2P 블록 2개 공존 상태에서 추천 가입(+2 BW) 시 신규 물리 블록 2개(#${h1}, #${h2}, 각 1.00000000 BW) 정확히 주조됨`);

        // 4. 부모·자식 개인 Referral Reward 기록 실행 (각각 #h1, #h2 1:1 매칭)
        const pRec = await BlockMiningService.recordPersonalBlockProofs(parentWallet, parentState, parentBonus, { preferredHeights: [h1] });
        const cRec = await BlockMiningService.recordPersonalBlockProofs(childWallet, childState, childBonus, { preferredHeights: [h2] });
        await parentBonus.save();
        await childBonus.save();

        const pTxDoc = await networkDb.collection('blocktransactions').findOne({
            walletAddress: parentWallet,
            type: 'Referral Reward',
            amount: '1.00000000'
        });
        const cTxDoc = await networkDb.collection('blocktransactions').findOne({
            walletAddress: childWallet,
            type: 'Referral Reward',
            amount: '1.00000000'
        });
        const afterPoolMintCount = await networkDb.collection('blocktransactions').countDocuments({
            walletAddress: 'BitWish-Miner-Pool',
            type: 'Minting'
        });
        const p2pSealerTxCount = await networkDb.collection('blocktransactions').countDocuments({
            walletAddress: 'BITWISH_P2P_SEALER'
        });

        if (pRec !== 1 || cRec !== 1 || !pTxDoc || !cTxDoc || pTxDoc.blockHeight !== h1 || cTxDoc.blockHeight !== h2) {
            throw new Error(`개인 증명 높이 매칭 실패: pRec=${pRec}, cRec=${cRec}, pHeight=${pTxDoc?.blockHeight}(expected ${h1}), cHeight=${cTxDoc?.blockHeight}(expected ${h2})`);
        }
        if (afterPoolMintCount !== prePoolMintCount || p2pSealerTxCount !== preP2pSealerTxCount) {
            throw new Error(`중복/가짜 트랜잭션 발생: poolDelta=${afterPoolMintCount - prePoolMintCount}, p2pDelta=${p2pSealerTxCount - preP2pSealerTxCount}`);
        }
        console.log(`✅ [검증 3] 부모 Referral Reward=#${pTxDoc.blockHeight}, 자식 Referral Reward=#${cTxDoc.blockHeight} 1:1 매칭, 중복/가짜 Tx=0건`);

        // 5. 재기동/재실행 멱등성 검증 (중복 0건)
        const reSync = await BlockMiningService.auditAndSyncGlobalBlocks();
        const reP = await BlockMiningService.recordPersonalBlockProofs(parentWallet, parentState, parentBonus);
        const reC = await BlockMiningService.recordPersonalBlockProofs(childWallet, childState, childBonus);
        if (reSync.createdBlocks !== 0 || reP !== 0 || reC !== 0) {
            throw new Error(`멱등성 실패: reSync=${reSync.createdBlocks}, reP=${reP}, reC=${reC}`);
        }
        console.log('✅ [검증 4] 재기동/재실행 시 중복 주조 0건 · 중복 트랜잭션 0건 확인');
        console.log('🎉 [공정 3 E2E 실측 전수 PASS]');
    } finally {
        // 테스트 데이터 100% 원상 복구
        await User.deleteMany({ walletAddress: { $in: [parentWallet, childWallet] } });
        await MiningState.deleteMany({ walletAddress: { $in: [parentWallet, childWallet] } });
        await BonusRecord.deleteMany({ walletAddress: { $in: [parentWallet, childWallet] } });
        await networkDb.collection('blocktransactions').deleteMany({
            walletAddress: { $in: [parentWallet, childWallet] }
        });
        const heightsToDelete = [...p2pHeights, ...createdBlockHeights];
        if (heightsToDelete.length > 0) {
            await networkDb.collection('blocks').deleteMany({ blockHeight: { $in: heightsToDelete } });
        }
        // 시스템 계정(금고) 잔액 원복
        for (const acc of preAccounts) {
            await networkDb.collection('accounts').replaceOne({ _id: acc._id }, acc);
        }
        await networkDb.collection('transactions').deleteMany({
            blockHeight: { $in: createdBlockHeights },
            type: 'BLOCK_FEE'
        });
        await mongoose.disconnect();
    }
}

main().catch(err => {
    console.error('❌ E2E 검증 실패:', err);
    process.exit(1);
});
