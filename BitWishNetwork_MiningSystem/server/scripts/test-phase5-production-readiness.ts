/**
 * [공정 5-20261213] 실서버 보안(Helmet/RateLimit/JWT) · 테스트넷 동일화 · 고부하 · 5대 독립 노드 Chaos 통합 실측 검증
 * - 테스트 전용 임시 지갑 및 임시 검증 노드 포트만 사용하며, 종료 시 생성된 모든 데이터 100% 자동 롤백
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import express from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import http from 'http';
import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import speakeasy from 'speakeasy';
// @ts-ignore
import { ec as EC } from 'elliptic';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import MonthlySettlement from '../models/MonthlySettlement';
import { Transaction } from '../models/Transaction';
import userRoutes from '../routes/user';
import miningRoutes from '../routes/mining';
import kycRoutes from '../routes/kyc';
import adminRoutes from '../routes/admin';
import transactionRoutes from '../routes/transaction';
import chainRoutes from '../routes/chain';
import { BlockMiningService } from '../services/BlockMiningService';
import { testnetRehearsalService } from '../services/TestnetRehearsalService';
import { buildCanonicalTransferPayload } from '../utils/signingVerifier';
import { userController } from '../controllers/UserController';
import { startValidatorNode } from '../validator-node';
import { BitWishBlockchain } from '../../../BitWishNetwork_BlockChain/src/engine/BitWishBlockchain';

Decimal.set({ precision: 50 });
const secp256k1 = new EC('secp256k1');

function assert(cond: boolean, message: string) {
    if (!cond) throw new Error(`PHASE 5 ASSERTION FAILED: ${message}`);
}

function signCanonical(payload: string, privHex: string): string {
    const hash = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
    return secp256k1.keyFromPrivate(privHex, 'hex').sign(hash, { canonical: true }).toDER('hex');
}

async function httpReq(baseUrl: string, method: string, urlPath: string, body?: any, token?: string) {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const resp = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        body: body !== undefined ? JSON.stringify(body) : undefined
    });
    const json = await resp.json().catch(() => ({}));
    return { status: resp.status, json, headers: resp.headers };
}

async function main() {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || '';
    if (!mongoUri) throw new Error('MONGO_URI가 설정되어 있지 않습니다.');

    await mongoose.connect(mongoUri);
    const networkDb = mongoose.connection.useDb('bitwish_network');
    const preMaxMainDoc = await networkDb.collection('blocks').findOne({}, { sort: { blockHeight: -1 } });
    const preMaxMainHeight = preMaxMainDoc ? (preMaxMainDoc.blockHeight ?? 0) : 0;
    const preMaxTestDoc = await networkDb.collection('testnet_blocks').findOne({}, { sort: { blockHeight: -1 } });
    const preMaxTestHeight = preMaxTestDoc ? (preMaxTestDoc.blockHeight ?? -1) : -1;

    const bwChainCore = new BitWishBlockchain();
    (global as any).bwChainCore = bwChainCore;
    await bwChainCore.initialize();

    // 5대 독립 HTTP 검증 노드 기동
    const tmpLedgerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-phase5-ledger-'));
    const nodeSpecs = [
        { nodeId: 'Validator-Seoul-1', region: 'KR-Seoul' },
        { nodeId: 'Validator-Tokyo-2', region: 'JP-Tokyo' },
        { nodeId: 'Validator-Singapore-3', region: 'SG-Singapore' },
        { nodeId: 'Validator-Frankfurt-4', region: 'EU-Frankfurt' },
        { nodeId: 'Validator-Virginia-5', region: 'US-Virginia' }
    ];
    const startedNodes: Awaited<ReturnType<typeof startValidatorNode>>[] = [];
    for (const spec of nodeSpecs) {
        startedNodes.push(await startValidatorNode({ nodeId: spec.nodeId, region: spec.region, port: 0, ledgerDir: tmpLedgerDir }));
    }
    const prevEndpointsEnv = process.env.VALIDATOR_ENDPOINTS;
    process.env.VALIDATOR_ENDPOINTS = startedNodes.map(n => `http://127.0.0.1:${n.port}`).join(',');

    // Helmet + RateLimit 포함 Express 서버 기동
    const app = express();
    app.disable('x-powered-by');
    app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }));
    app.use(express.json());
    const testLimiter = rateLimit({
        windowMs: 60 * 1000,
        max: 5,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, errorCode: 'RATE_LIMIT_EXCEEDED' }
    });
    app.use('/api/user/auth/challenge', testLimiter);
    app.use('/api/user', userRoutes);
    app.use('/api/mining', miningRoutes);
    app.use('/api/kyc', kycRoutes);
    app.use('/api/admin', adminRoutes);
    app.use('/api/transactions', transactionRoutes);
    app.use('/api/chain', chainRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    const senderPriv = crypto.randomBytes(32).toString('hex');
    const senderPub = secp256k1.keyFromPrivate(senderPriv, 'hex').getPublic(true, 'hex');
    const attackerPriv = crypto.randomBytes(32).toString('hex');
    const senderAddress = 'BW' + crypto.createHash('sha256').update(`P5_SENDER_${Date.now()}`).digest('hex').substring(0, 40).toUpperCase();
    const recipientAddress = 'BW' + crypto.createHash('sha256').update(`P5_RECIPIENT_${Date.now()}`).digest('hex').substring(0, 40).toUpperCase();
    const senderOtpSecret = speakeasy.generateSecret({ length: 20 }).base32;
    const createdTxHashes: string[] = [];

    try {
        const reg1 = await httpReq(baseUrl, 'POST', '/api/user/register', {
            walletAddress: senderAddress, publicKey: senderPub, encryptedMnemonic: 'P5_ENC1',
            secondPasswordHash: 'P5_H1', myReferralCode: 'P5A' + crypto.randomBytes(3).toString('hex').toUpperCase(), ipAddress: '127.0.0.88'
        });
        const reg2 = await httpReq(baseUrl, 'POST', '/api/user/register', {
            walletAddress: recipientAddress, publicKey: senderPub, encryptedMnemonic: 'P5_ENC2',
            secondPasswordHash: 'P5_H2', myReferralCode: 'P5B' + crypto.randomBytes(3).toString('hex').toUpperCase(), ipAddress: '127.0.0.88'
        });
        assert(reg1.status === 201 && reg2.status === 201, '테스트 지갑 생성 실패');
        const senderToken: string = reg1.json.token;
        const recipientToken: string = reg2.json.token;

        // [검증 2] 무인증 / 타인 사칭 / Helmet / RateLimit
        assert(reg1.headers.get('x-content-type-options') === 'nosniff', 'Helmet 보안 헤더 누락');
        assert((await httpReq(baseUrl, 'POST', '/api/user/testnet/faucet', { walletAddress: senderAddress })).status === 401, 'Faucet 무인증 차단 실패');
        assert((await httpReq(baseUrl, 'GET', `/api/mining/status/${senderAddress}`)).status === 401, 'Mining 무인증 차단 실패');
        assert((await httpReq(baseUrl, 'GET', `/api/kyc/status/${senderAddress}`)).status === 401, 'KYC 무인증 차단 실패');
        assert((await httpReq(baseUrl, 'GET', '/api/admin/halving-policy')).status === 401, 'Admin 무인증 차단 실패');
        assert((await httpReq(baseUrl, 'GET', `/api/mining/status/${senderAddress}`, undefined, recipientToken)).status === 403, '타인 사칭 차단 실패');
        assert((await httpReq(baseUrl, 'GET', '/api/admin/halving-policy', undefined, senderToken)).status === 403, '일반 유저 Admin 접근 차단 실패');

        let rateLimited = false;
        for (let i = 0; i < 7; i++) {
            const rl = await httpReq(baseUrl, 'POST', '/api/user/auth/challenge', { walletAddress: senderAddress });
            if (rl.status === 429) {
                rateLimited = true;
                break;
            }
        }
        assert(rateLimited, 'Rate-Limit 429 차단 미작동');
        console.log('✅ [항목 2 통과] Helmet 헤더 · 전 구간 401/403 차단 · Rate-Limit(429) 실측 확인');

        // 공개키 바인딩
        const bindSig = signCanonical(`BITWISH_BIND_KEY:${senderAddress}`, senderPriv);
        assert((await httpReq(baseUrl, 'POST', '/api/user/signing-key', { walletAddress: senderAddress, signingPublicKey: senderPub, proofSignature: bindSig }, senderToken)).status === 200, '공개키 바인딩 실패');

        // [검증 1] 테스트넷 = 메인넷 동일화 (위변조 차단 + testnetNonce 동시 10건 + 6:4 + 5대 분산 노드 합의)
        const fee50 = new Decimal('0.01').toFixed(50);
        const tAmt = new Decimal('1').toFixed(50);
        const tTs = Date.now();
        const tPayload0 = buildCanonicalTransferPayload({ senderAddress, recipientAddress, amountFixed50: tAmt, feeFixed50: fee50, network: 'TESTNET', nonce: 0, timestamp: tTs });
        const badSig = signCanonical(tPayload0, attackerPriv);
        assert((await httpReq(baseUrl, 'POST', '/api/transactions/transfer', { senderAddress, recipientAddress, amount: tAmt, network: 'TESTNET', signature: badSig, nonce: 0, timestamp: tTs }, senderToken)).status === 403, '테스트넷 위조 서명 차단 실패');

        const validTSig0 = signCanonical(tPayload0, senderPriv);
        const tRace = await Promise.all(
            Array.from({ length: 10 }, () =>
                httpReq(baseUrl, 'POST', '/api/transactions/transfer', { senderAddress, recipientAddress, amount: tAmt, network: 'TESTNET', signature: validTSig0, nonce: 0, timestamp: tTs }, senderToken)
            )
        );
        const tOk = tRace.filter(r => r.status === 200).length;
        const tFail = tRace.filter(r => r.status === 409).length;
        assert(tOk === 1 && tFail === 9, `테스트넷 동시성 10건 실패: ok=${tOk}, fail=${tFail}`);
        const tTx0 = tRace.find(r => r.status === 200)!.json.data.txHash;
        createdTxHashes.push(tTx0, `${tTx0}_FEE_ECO_60`, `${tTx0}_FEE_DEV_40`);

        await testnetRehearsalService.sealPendingTestnetTransactions();
        const tSealed = await Transaction.findOne({ txHash: tTx0 });
        assert(tSealed?.status === 'SUCCESS' && typeof tSealed.blockHeight === 'number', '테스트넷 블록 확정 실패');
        const tChain = await httpReq(baseUrl, 'GET', `/api/chain/blocks/${tSealed!.blockHeight}?network=TESTNET`);
        assert(tChain.json.data.consensus?.finalityStatus === 'FINALIZED' && tChain.json.data.consensus?.approvedCount === 5, '테스트넷 5대 노드 합의 미달');
        console.log(`✅ [항목 1 통과] 테스트넷 서명 위변조(403) · 동시 10건(1성공/9차단) · 6:4 동일 블록 #${tSealed!.blockHeight} · 5/5 합의`);

        // [검증 3 & 4] 메인넷 KYC/OTP/정산 세팅 후 5대 노드 장애 내성(Chaos) + 재기동 동기화 + 연쇄 부하
        await User.updateMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }, { $set: { isKycVerified: true, kycVerifiedDate: new Date(Date.now() - 20 * 86400000) } });
        await User.updateOne({ walletAddress: senderAddress }, { $set: { isOTPEnabled: true, otpSecret: senderOtpSecret } });
        await MonthlySettlement.create({
            walletAddress: senderAddress, year: 2026, month: 11,
            minedAmount: new Decimal('500').toFixed(50), bonusAmount: new Decimal('0').toFixed(50), totalAmount: new Decimal('500').toFixed(50),
            migrationStatus: 'UNLOCKED', settledAt: new Date(Date.now() - 20 * 86400000)
        });

        const sendMainAndSeal = async (nonceVal: number) => {
            const otp = speakeasy.totp({ secret: senderOtpSecret, encoding: 'base32' });
            const amt = new Decimal('2').toFixed(50);
            const ts = Date.now();
            const pl = buildCanonicalTransferPayload({ senderAddress, recipientAddress, amountFixed50: amt, feeFixed50: fee50, network: 'MAINNET', nonce: nonceVal, timestamp: ts });
            const sig = signCanonical(pl, senderPriv);
            const r = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', { senderAddress, recipientAddress, amount: amt, otpCode: otp, network: 'MAINNET', signature: sig, nonce: nonceVal, timestamp: ts }, senderToken);
            assert(r.status === 200, `메인넷 송금 실패 (nonce=${nonceVal})`);
            const h = r.json.data.txHash;
            createdTxHashes.push(h, `${h}_FEE_ECO_60`, `${h}_FEE_DEV_40`);
            await BlockMiningService.sealPendingOnChainTransactions();
            return h;
        };

        // 3-1. 5/5 정상 분산 합의
        const mh0 = await sendMainAndSeal(0);
        const mDoc0 = await Transaction.findOne({ txHash: mh0 });
        assert(mDoc0?.status === 'SUCCESS' && typeof mDoc0.blockHeight === 'number', '5/5 분산 합의 블록 확정 실패');

        // 3-2. 1대 강제 종료 -> 4/5 정상 확정
        await new Promise<void>((resolve) => startedNodes[4].server.close(() => resolve()));
        const mh1 = await sendMainAndSeal(1);
        const mDoc1 = await Transaction.findOne({ txHash: mh1 });
        assert(mDoc1?.status === 'SUCCESS' && typeof mDoc1.blockHeight === 'number', '1대 다운(4/5) 시 블록 확정 실패');

        // 3-3. 2대 강제 종료 -> 3/5 정족수 미달 안전 보류(PENDING 유지)
        await new Promise<void>((resolve) => startedNodes[3].server.close(() => resolve()));
        const otp2 = speakeasy.totp({ secret: senderOtpSecret, encoding: 'base32' });
        const ts2 = Date.now();
        const amt2 = new Decimal('2').toFixed(50);
        const pl2 = buildCanonicalTransferPayload({ senderAddress, recipientAddress, amountFixed50: amt2, feeFixed50: fee50, network: 'MAINNET', nonce: 2, timestamp: ts2 });
        const sig2 = signCanonical(pl2, senderPriv);
        const r2 = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', { senderAddress, recipientAddress, amount: amt2, otpCode: otp2, network: 'MAINNET', signature: sig2, nonce: 2, timestamp: ts2 }, senderToken);
        assert(r2.status === 200, '송금 접수 실패');
        const mh2 = r2.json.data.txHash;
        createdTxHashes.push(mh2, `${mh2}_FEE_ECO_60`, `${mh2}_FEE_DEV_40`);
        await BlockMiningService.sealPendingOnChainTransactions();
        const mDoc2Pending = await Transaction.findOne({ txHash: mh2 });
        assert(mDoc2Pending?.status === 'PENDING', '2대 다운(3/5) 시 안전 보류(PENDING) 실패');

        // 3-4. 종료된 노드 재기동 -> 정족수 복구 후 보류 건 확정 + /api/chain/blocks 동기화 확인
        const restartedNode4 = await startValidatorNode({ nodeId: nodeSpecs[4].nodeId, region: nodeSpecs[4].region, port: 0, ledgerDir: tmpLedgerDir });
        startedNodes[4] = restartedNode4;
        process.env.VALIDATOR_ENDPOINTS = [startedNodes[0], startedNodes[1], startedNodes[2], startedNodes[4]].map(n => `http://127.0.0.1:${n.port}`).join(',') + ',http://127.0.0.1:1';
        await BlockMiningService.sealPendingOnChainTransactions();
        const mDoc2Confirmed = await Transaction.findOne({ txHash: mh2 });
        assert(mDoc2Confirmed?.status === 'SUCCESS' && typeof mDoc2Confirmed.blockHeight === 'number', '노드 재기동 후 보류 블록 확정 실패');

        const syncResp = await httpReq(baseUrl, 'GET', `/api/chain/blocks?from=${mDoc0!.blockHeight}&limit=20`);
        assert(syncResp.status === 200 && syncResp.json.data.length >= 3, '재기동 노드 /api/chain/blocks 동기화 조회 실패');
        console.log('✅ [항목 3 통과] 5대 노드 Chaos(1대 다운 4/5 확정 · 2대 다운 3/5 보류 · 재기동 자동 확정 & 체인 동기화)');

        // [검증 4] 추가 다발 부하 송금 5건 연속 실행 후 50자리 정밀 잔액 오차 0 검증 (총 8건 * 2.01 = 16.08 차감 -> 483.92)
        for (let n = 3; n < 8; n++) {
            await sendMainAndSeal(n);
        }
        const finalAcc = await userController.calculateWalletAccounting(senderAddress);
        assert(new Decimal(finalAcc.availableBalance).equals(new Decimal('483.92')), `고부하 후 50자리 잔액 오차: ${finalAcc.availableBalance}`);
        console.log('✅ [항목 4 통과] 연속 부하 송금 8건 + 블록 실링 완료 (50자리 잔액 483.92 BW 오차 0)');

        console.log('🎉 [공정 5 실측 검증 완료] 모든 보안 · 동일화 · Chaos · 부하 항목 100% PASS!');
    } finally {
        if (prevEndpointsEnv !== undefined) process.env.VALIDATOR_ENDPOINTS = prevEndpointsEnv;
        else delete process.env.VALIDATOR_ENDPOINTS;

        await Promise.all(startedNodes.map(n => new Promise<void>(r => n.server.listening ? n.server.close(() => r()) : r())));
        fs.rmSync(tmpLedgerDir, { recursive: true, force: true });

        await Transaction.deleteMany({ $or: [{ txHash: { $in: createdTxHashes } }, { senderAddress: { $in: [senderAddress, recipientAddress] } }, { recipientAddress: { $in: [senderAddress, recipientAddress] } }] }).catch(() => { });
        await MonthlySettlement.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await MiningState.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await BonusRecord.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await User.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await networkDb.collection('blocks').deleteMany({ blockHeight: { $gt: preMaxMainHeight } }).catch(() => { });
        if (preMaxTestHeight >= 0) await networkDb.collection('testnet_blocks').deleteMany({ blockHeight: { $gt: preMaxTestHeight } }).catch(() => { });
        else await networkDb.collection('testnet_blocks').deleteMany({}).catch(() => { });

        await new Promise<void>((resolve) => server.close(() => resolve()));
        await mongoose.disconnect();
        process.exit(0);
    }
}

main().catch((err) => {
    console.error('❌ Phase 5 검증 실패:', err);
    process.exit(1);
});
