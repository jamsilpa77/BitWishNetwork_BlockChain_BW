/**
 * BitWishNetwork Mining System
 * [공정 5] 개방형 메인넷(Open Network) 전환 대비 표준 P2P 블록 동기화 · 검증 API
 *
 * - GET  /api/chain/status         : 현재 네트워크 모드(ENCLOSED_MAINNET/OPEN_MAINNET), 최신 높이, 검증 노드 클러스터 정족수
 * - GET  /api/chain/blocks         : 외부 노드 순차 동기화용 블록 배치 조회 (?from=0&limit=50)
 * - GET  /api/chain/blocks/:height : 특정 높이 블록 헤더 + 트랜잭션 + 2/3 다중 검증 노드 서명 증명 조회
 * - POST /api/chain/verify-block   : 외부/피어 노드가 제출한 블록의 해시·머클루트·2/3 다중 검증 노드 서명 독립 검증
 */

import express from 'express';
import mongoose from 'mongoose';
import { getNetworkPhasePolicy } from '../models/SystemConfig';
import { multiValidatorConsensusService } from '../services/MultiValidatorConsensusService';

const router = express.Router();

/**
 * GET /api/chain/status (?network=MAINNET|TESTNET)
 */
router.get('/status', async (req, res) => {
    try {
        const targetNetwork = ((req.query.network as string) || 'MAINNET').toUpperCase() === 'TESTNET' ? 'TESTNET' : 'MAINNET';
        const collectionName = targetNetwork === 'TESTNET' ? 'testnet_blocks' : 'blocks';
        const phasePolicy = await getNetworkPhasePolicy();
        const roster = multiValidatorConsensusService.getValidatorRoster();
        const networkDb = mongoose.connection.useDb('bitwish_network');
        const blocksCol = networkDb.collection(collectionName);

        const [totalBlocks, latestBlock] = await Promise.all([
            blocksCol.countDocuments({}),
            blocksCol.findOne({}, { sort: { blockHeight: -1 } })
        ]);

        const latestHeight = latestBlock ? (latestBlock.blockHeight ?? latestBlock.data?.header?.blockHeight ?? 0) : 0;
        const latestHash = latestBlock ? (latestBlock.hash || latestBlock.data?.hash || '') : '';

        return res.status(200).json({
            success: true,
            network: targetNetwork,
            networkMode: phasePolicy.networkMode,
            allowExternalBridge: phasePolicy.allowExternalBridge,
            requireKycForAllTransfers: phasePolicy.requireKycForAllTransfers,
            chain: {
                networkId: targetNetwork === 'TESTNET' ? 'BitWish-Testnet-Rehearsal-v1.0' : 'BitWish-Mainnet-v1.0',
                latestBlockHeight: latestHeight,
                latestBlockHash: latestHash,
                totalBlocks
            },
            consensus: roster
        });
    } catch (error) {
        console.error('[Chain API] status error:', error);
        return res.status(500).json({ success: false, message: '체인 상태 조회 중 오류가 발생했습니다.' });
    }
});

/**
 * GET /api/chain/blocks?from=0&limit=50&network=MAINNET|TESTNET
 */
router.get('/blocks', async (req, res) => {
    try {
        const targetNetwork = ((req.query.network as string) || 'MAINNET').toUpperCase() === 'TESTNET' ? 'TESTNET' : 'MAINNET';
        const collectionName = targetNetwork === 'TESTNET' ? 'testnet_blocks' : 'blocks';
        const fromHeight = Math.max(0, parseInt(req.query.from as string, 10) || 0);
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 50));

        const networkDb = mongoose.connection.useDb('bitwish_network');
        const blocks = await networkDb.collection(collectionName)
            .find({ blockHeight: { $gte: fromHeight } })
            .sort({ blockHeight: 1 })
            .limit(limit)
            .toArray();

        return res.status(200).json({
            success: true,
            network: targetNetwork,
            fromHeight,
            count: blocks.length,
            data: blocks.map((b: any) => ({
                blockHeight: b.blockHeight ?? b.data?.header?.blockHeight,
                hash: b.hash || b.data?.hash,
                header: b.data?.header || b.header,
                transactions: b.data?.transactions || b.transactions || [],
                consensus: b.consensus || null,
                timestamp: b.timestamp
            }))
        });
    } catch (error) {
        console.error('[Chain API] blocks sync error:', error);
        return res.status(500).json({ success: false, message: '블록 배치 동기화 조회에 실패했습니다.' });
    }
});

/**
 * GET /api/chain/blocks/:height?network=MAINNET|TESTNET
 */
router.get('/blocks/:height', async (req, res) => {
    try {
        const targetNetwork = ((req.query.network as string) || 'MAINNET').toUpperCase() === 'TESTNET' ? 'TESTNET' : 'MAINNET';
        const collectionName = targetNetwork === 'TESTNET' ? 'testnet_blocks' : 'blocks';
        const height = parseInt(req.params.height, 10);
        if (isNaN(height) || height < 0) {
            return res.status(400).json({ success: false, message: '유효한 블록 높이를 입력해 주십시오.' });
        }

        const networkDb = mongoose.connection.useDb('bitwish_network');
        const block = await networkDb.collection(collectionName).findOne({
            $or: [
                { blockHeight: height },
                { 'data.header.blockHeight': height }
            ]
        });

        if (!block) {
            return res.status(404).json({ success: false, message: `#${height} 블록을 찾을 수 없습니다.` });
        }

        return res.status(200).json({
            success: true,
            network: targetNetwork,
            data: {
                blockHeight: block.blockHeight ?? block.data?.header?.blockHeight ?? height,
                hash: block.hash || block.data?.hash,
                header: block.data?.header || block.header,
                transactions: block.data?.transactions || block.transactions || [],
                consensus: block.consensus || null,
                timestamp: block.timestamp
            }
        });
    } catch (error) {
        console.error('[Chain API] block by height error:', error);
        return res.status(500).json({ success: false, message: '블록 조회에 실패했습니다.' });
    }
});

/**
 * POST /api/chain/verify-block
 */
router.post('/verify-block', async (req, res) => {
    try {
        const { blockHeight, blockHash, merkleRoot, validatorAttestations } = req.body;
        if (typeof blockHeight !== 'number' || !blockHash || !merkleRoot || !Array.isArray(validatorAttestations)) {
            return res.status(400).json({
                success: false,
                message: 'blockHeight, blockHash, merkleRoot, validatorAttestations 필드가 모두 필요합니다.'
            });
        }

        const verification = multiValidatorConsensusService.verifyBlockAttestations({
            blockHeight,
            blockHash: String(blockHash),
            merkleRoot: String(merkleRoot),
            validatorAttestations
        });

        return res.status(verification.valid ? 200 : 422).json({
            success: verification.valid,
            ...verification
        });
    } catch (error) {
        console.error('[Chain API] verify-block error:', error);
        return res.status(500).json({ success: false, message: '블록 검증 중 오류가 발생했습니다.' });
    }
});

export default router;
