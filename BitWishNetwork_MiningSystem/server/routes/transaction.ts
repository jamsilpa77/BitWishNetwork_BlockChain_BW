import express from 'express';
import crypto from 'crypto';
import { Transaction } from '../models/Transaction';
import { feeDistributionEngine } from '../services/FeeDistributionEngine';
import { SYSTEM_TREASURY_WALLETS } from '../constants/SystemWallets';
import { requireWalletAuth } from '../middleware/authWallet';

const router = express.Router();

/**
 * @route POST /api/transactions/calculate-fee
 * @desc 50자리 초정밀 건당 고정 수수료(0.01 BW) 및 6:4 원자적 분할 견적 산출 API
 */
router.post('/calculate-fee', (req, res) => {
    try {
        const { amount } = req.body;
        if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
            return res.status(400).json({ success: false, message: '유효한 전송 수량을 입력해 주십시오.' });
        }

        const feeCalculation = feeDistributionEngine.calculateFeeSplit(amount);
        return res.status(200).json({
            success: true,
            data: {
                ...feeCalculation,
                ecosystemTreasuryAddress: SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress,
                devOperationAddress: SYSTEM_TREASURY_WALLETS.DEV_FEE_40.walletAddress
            }
        });
    } catch (error: any) {
        console.error('[Transaction] calculate-fee error:', error);
        return res.status(400).json({ success: false, message: error.message || '수수료 계산 중 오류 발생' });
    }
});

/**
 * @route POST /api/transactions/transfer
 * @desc [공정 1-2 & 공정 5] 보안 5단계 검증 후 초고속 P2P 송금 및 6:4 수수료 원자적 자동 분배 API
 */
router.post('/transfer', requireWalletAuth, async (req, res) => {
    const requestStartTime = Date.now();
    try {
        const { senderAddress, recipientAddress, amount, otpCode, network, signature, nonce, timestamp, pqcSignature, sigScheme } = req.body;
        const targetNetwork = network === 'TESTNET' ? 'TESTNET' : 'MAINNET';

        if (!senderAddress || !recipientAddress || amount === undefined) {
            return res.status(400).json({
                success: false,
                errorCode: 'MISSING_PARAMETERS',
                message: '필수 요청 파라미터가 누락되었습니다.'
            });
        }

        const executionResult = await feeDistributionEngine.executeP2PTransfer({
            senderAddress,
            recipientAddress,
            amount,
            otpCode,
            network: targetNetwork,
            signature,
            nonce,
            timestamp,
            pqcSignature,
            sigScheme,
            executionTimeMs: Date.now() - requestStartTime
        });

        return res.status(200).json({
            success: true,
            message: targetNetwork === 'TESTNET'
                ? '테스트넷 초고속 P2P 모의 송금이 성공적으로 완료되었습니다.'
                : '초고속 P2P 송금 및 6:4 수수료 분배가 성공적으로 완료되었습니다.',
            data: executionResult
        });
    } catch (error: any) {
        console.error('[Transaction] P2P Transfer Error:', error);
        const statusCode = typeof error?.statusCode === 'number' ? error.statusCode : 400;
        return res.status(statusCode).json({
            success: false,
            errorCode: error?.code || 'TRANSFER_FAILED',
            message: error?.message || 'P2P 송금 처리 중 서버 오류가 발생하였습니다.'
        });
    }
});

/**
 * @route POST /api/transactions/record
 * @desc 거래 내역 영구 저장 (레거시 호환성 유지)
 */
router.post('/record', async (req, res) => {
    try {
        const { senderAddress, recipientAddress, amount, fee } = req.body;

        if (!senderAddress || !recipientAddress || amount === undefined || fee === undefined) {
            return res.status(400).json({ success: false, message: 'Missing required fields' });
        }

        const txHash = '0x' + crypto.randomBytes(32).toString('hex');

        const newTx = new Transaction({
            txHash,
            senderAddress,
            recipientAddress,
            amount: parseFloat(amount),
            fee: parseFloat(fee),
            status: 'SUCCESS'
        });

        await newTx.save();

        return res.status(200).json({
            success: true,
            data: {
                txHash,
                senderAddress,
                recipientAddress,
                amount,
                fee,
                timestamp: newTx.timestamp
            }
        });
    } catch (error) {
        console.error('[Transaction Error] 거래 기록 중 오류 발생:', error);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

/**
 * @route GET /api/transactions/latest
 * @desc [공정 3-5] 익스플로러 화면용 최신 거래 내역 조회 (MAINNET vs TESTNET 완전 분리)
 */
router.get('/latest', async (req, res) => {
    try {
        const targetNetwork = ((req.query.network as string) || 'MAINNET').toUpperCase() === 'TESTNET' ? 'TESTNET' : 'MAINNET';

        const filter = targetNetwork === 'TESTNET'
            ? {
                network: 'TESTNET',
                isFeeSplit: { $ne: true },
                type: { $ne: 'FEE_SPLIT' }
            }
            : {
                network: { $ne: 'TESTNET' },
                isFeeSplit: { $ne: true },
                senderAddress: { $ne: 'BITWISH_BLOCK_MINT_GENESIS' },
                type: { $ne: 'FEE_SPLIT' }
            };

        const transactions = await Transaction.find(filter)
            .sort({ timestamp: -1 })
            .limit(50)
            .select('txHash senderAddress recipientAddress amount amountStr fee feeStr feeDistribution executionTimeMs network timestamp status type blockHeight blockHash merkleRoot nonce -_id');

        return res.status(200).json({
            success: true,
            network: targetNetwork,
            data: transactions
        });
    } catch (error) {
        console.error('[Explorer API Error] 최근 거래 조회 실패:', error);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

/**
 * @route GET /api/transactions/history/:walletAddress
 * @desc [공정 3] 개인 지갑 송금/수신 거래 내역 조회 (MAINNET vs TESTNET & ALL/SENT/RECEIVED 분리)
 */
router.get('/history/:walletAddress', requireWalletAuth, async (req, res) => {
    try {
        const walletAddress = (req.params.walletAddress || '').trim();
        if (!walletAddress) {
            return res.status(400).json({ success: false, message: 'Wallet address is required' });
        }

        const targetNetwork = ((req.query.network as string) || 'MAINNET').toUpperCase() === 'TESTNET' ? 'TESTNET' : 'MAINNET';
        const rawDir = ((req.query.direction as string) || 'ALL').toUpperCase();
        const direction = (rawDir === 'SENT' || rawDir === 'RECEIVED') ? rawDir : 'ALL';
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string) || 20));
        const skip = (page - 1) * limit;

        const escaped = walletAddress.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const addressRegex = new RegExp('^' + escaped + '$', 'i');

        const baseFilter: any = {
            isFeeSplit: { $ne: true },
            type: { $ne: 'FEE_SPLIT' },
            senderAddress: { $ne: 'BITWISH_BLOCK_MINT_GENESIS' },
            network: targetNetwork === 'TESTNET' ? 'TESTNET' : { $ne: 'TESTNET' }
        };

        if (direction === 'SENT') {
            baseFilter.senderAddress = addressRegex;
        } else if (direction === 'RECEIVED') {
            baseFilter.recipientAddress = addressRegex;
        } else {
            baseFilter.$or = [{ senderAddress: addressRegex }, { recipientAddress: addressRegex }];
        }

        const [rows, totalCount] = await Promise.all([
            Transaction.find(baseFilter)
                .sort({ timestamp: -1 })
                .skip(skip)
                .limit(limit)
                .select('txHash senderAddress recipientAddress amount amountStr fee feeStr executionTimeMs network timestamp status type blockHeight blockHash merkleRoot nonce -_id')
                .lean(),
            Transaction.countDocuments(baseFilter)
        ]);

        const walletLower = walletAddress.toLowerCase();
        const data = rows.map((tx: any) => {
            const isSent = (tx.senderAddress || '').toLowerCase() === walletLower;
            return {
                txHash: tx.txHash,
                direction: isSent ? 'SENT' : 'RECEIVED',
                senderAddress: tx.senderAddress,
                recipientAddress: tx.recipientAddress,
                counterpartyAddress: isSent ? tx.recipientAddress : tx.senderAddress,
                amount: tx.amount,
                amountStr: tx.amountStr || String(tx.amount ?? '0'),
                fee: tx.fee,
                feeStr: tx.feeStr || String(tx.fee ?? '0'),
                executionTimeMs: tx.executionTimeMs || 0,
                network: tx.network || 'MAINNET',
                status: tx.status || 'SUCCESS',
                type: tx.type || 'TRANSFER',
                blockHeight: tx.blockHeight ?? null,
                blockHash: tx.blockHash || null,
                merkleRoot: tx.merkleRoot || null,
                nonce: tx.nonce ?? null,
                timestamp: tx.timestamp
            };
        });

        return res.status(200).json({
            success: true,
            network: targetNetwork,
            direction,
            data,
            totalCount,
            totalPages: Math.max(1, Math.ceil(totalCount / limit)),
            currentPage: page
        });
    } catch (error) {
        console.error('[Transaction History API Error]:', error);
        return res.status(500).json({ success: false, message: 'Internal server error' });
    }
});

export default router;
