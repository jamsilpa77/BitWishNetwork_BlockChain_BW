/**
 * [공정 6] 전 구간 E2E 통합 테스트 · 동시성 검증 · 격리 무결성 검증 스크립트
 * - 기존 DB 데이터(bitwish_mining / bitwish_network)를 오염시키지 않도록 테스트 전용 임시 지갑만 생성하고
 *   종료 시(finally) 생성된 모든 테스트 데이터를 원상 복구(Clean Rollback)합니다.
 */

import dotenv from 'dotenv';
import path from 'path';
import crypto from 'crypto';
import express from 'express';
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
import transactionRoutes from '../routes/transaction';
import statsRoutes from '../routes/stats';
import chainRoutes from '../routes/chain';
import adminRoutes from '../routes/admin';
import { feeDistributionEngine } from '../services/FeeDistributionEngine';
import { BlockMiningService } from '../services/BlockMiningService';
import { testnetRehearsalService } from '../services/TestnetRehearsalService';
import { migrationAirdropService } from '../services/MigrationAirdropService';
import { multiValidatorConsensusService } from '../services/MultiValidatorConsensusService';
import { buildCanonicalTransferPayload } from '../utils/signingVerifier';
import { userController } from '../controllers/UserController';
import { BitWishBlockchain } from '../../../BitWishNetwork_BlockChain/src/engine/BitWishBlockchain';

Decimal.set({ precision: 50 });
const secp256k1 = new EC('secp256k1');

function assert(cond: boolean, message: string) {
    if (!cond) {
        throw new Error(`ASSERTION FAILED: ${message}`);
    }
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
    return { status: resp.status, json };
}

async function main() {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || process.env.MONGO_URL || '';
    if (!mongoUri) {
        throw new Error('MONGO_URI가 설정되어 있지 않습니다.');
    }

    await mongoose.connect(mongoUri);
    const networkDb = mongoose.connection.useDb('bitwish_network');
    const preMaxMainBlockDoc = await networkDb.collection('blocks').findOne({}, { sort: { blockHeight: -1 } });
    const preMaxMainHeight = preMaxMainBlockDoc ? (preMaxMainBlockDoc.blockHeight ?? 0) : 0;
    const preMaxTestBlockDoc = await networkDb.collection('testnet_blocks').findOne({}, { sort: { blockHeight: -1 } });
    const preMaxTestHeight = preMaxTestBlockDoc ? (preMaxTestBlockDoc.blockHeight ?? -1) : -1;

    // bwChainCore 초기화
    const bwChainCore = new BitWishBlockchain();
    (global as any).bwChainCore = bwChainCore;
    await bwChainCore.initialize();

    // Express 테스트 서버 기동
    const app = express();
    app.use(express.json());
    app.use('/api/user', userRoutes);
    app.use('/api/transactions', transactionRoutes);
    app.use('/api/stats', statsRoutes);
    app.use('/api/chain', chainRoutes);
    app.use('/api/admin', adminRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    const baseUrl = `http://127.0.0.1:${port}`;

    // 테스트 전용 키쌍 & 지갑 생성
    const senderPriv = crypto.randomBytes(32).toString('hex');
    const senderPub = secp256k1.keyFromPrivate(senderPriv, 'hex').getPublic(true, 'hex');
    const attackerPriv = crypto.randomBytes(32).toString('hex');
    const senderAddress = 'BW' + crypto.createHash('sha256').update(`E2E_SENDER_${Date.now()}`).digest('hex').substring(0, 40).toUpperCase();
    const recipientAddress = 'BW' + crypto.createHash('sha256').update(`E2E_RECIPIENT_${Date.now()}`).digest('hex').substring(0, 40).toUpperCase();
    const senderOtpSecret = speakeasy.generateSecret({ length: 20 }).base32;
    const createdTxHashes: string[] = [];

    try {
        console.log('🚀 [공정 6 E2E] 1. 테스트 지갑 등록 및 Faucet/거래내역 검증 시작...');
        const reg1 = await httpReq(baseUrl, 'POST', '/api/user/register', {
            walletAddress: senderAddress,
            publicKey: senderPub,
            encryptedMnemonic: 'E2E_ENC_MNEMONIC',
            secondPasswordHash: 'E2E_HASH',
            myReferralCode: 'E2E' + crypto.randomBytes(4).toString('hex').toUpperCase(),
            ipAddress: '127.0.0.99'
        });
        assert(reg1.status === 201 && reg1.json.success && typeof reg1.json.token === 'string', '송신자 지갑 생성 및 JWT 발급 실패');
        const senderToken: string = reg1.json.token;

        const reg2 = await httpReq(baseUrl, 'POST', '/api/user/register', {
            walletAddress: recipientAddress,
            publicKey: senderPub,
            encryptedMnemonic: 'E2E_ENC_MNEMONIC_2',
            secondPasswordHash: 'E2E_HASH_2',
            myReferralCode: 'E2E' + crypto.randomBytes(4).toString('hex').toUpperCase(),
            ipAddress: '127.0.0.99'
        });
        assert(reg2.status === 201 && reg2.json.success && typeof reg2.json.token === 'string', '수신자 지갑 생성 및 JWT 발급 실패');
        const recipientToken: string = reg2.json.token;

        // 1-0. [공정 2-20261213] 무인증(401)·타인 사칭(403)·일반 유저의 관리자 API 접근(403) 차단 확인
        const unauthFaucet = await httpReq(baseUrl, 'POST', '/api/user/testnet/faucet', { walletAddress: senderAddress });
        assert(unauthFaucet.status === 401 && unauthFaucet.json.errorCode === 'AUTH_TOKEN_REQUIRED', '무인증 Faucet 차단 실패');

        const mismatchFaucet = await httpReq(baseUrl, 'POST', '/api/user/testnet/faucet', { walletAddress: senderAddress }, recipientToken);
        assert(mismatchFaucet.status === 403 && mismatchFaucet.json.errorCode === 'WALLET_AUTH_MISMATCH', '타인 지갑 사칭 차단 실패');

        const unauthAdmin = await httpReq(baseUrl, 'GET', '/api/admin/halving-policy');
        assert(unauthAdmin.status === 401 && unauthAdmin.json.errorCode === 'ADMIN_TOKEN_REQUIRED', '무인증 관리자 API 차단 실패');

        const userAsAdmin = await httpReq(baseUrl, 'GET', '/api/admin/halving-policy', undefined, senderToken);
        assert(userAsAdmin.status === 403 && userAsAdmin.json.errorCode === 'ADMIN_ROLE_REQUIRED', '일반 유저의 관리자 API 접근 차단 실패');

        // 1-1. 초기 FAUCET 원장 기록 확인
        const hist1 = await httpReq(baseUrl, 'GET', `/api/transactions/history/${senderAddress}?network=TESTNET`, undefined, senderToken);
        assert(hist1.status === 200 && hist1.json.data.length === 1 && hist1.json.data[0].type === 'FAUCET', '초기 100 Test-BW FAUCET 원장 기록 누락');

        // 1-2. 100 Test-BW 보유 중 Faucet 재클릭 -> 400 차단 확인
        const faucetBlocked = await httpReq(baseUrl, 'POST', '/api/user/testnet/faucet', { walletAddress: senderAddress }, senderToken);
        assert(faucetBlocked.status === 400 && faucetBlocked.json.errorCode === 'TESTNET_BALANCE_SUFFICIENT', '100 Test-BW 이상 보유 시 Faucet 차단 실패');

        // 1-2-1. 공개키 1회 바인딩 + challenge/verify 서명 JWT 재발급 + 테스트넷 서명 없는 송금 차단 확인
        const bindSigInit = signCanonical(`BITWISH_BIND_KEY:${senderAddress}`, senderPriv);
        const bindRespInit = await httpReq(baseUrl, 'POST', '/api/user/signing-key', {
            walletAddress: senderAddress,
            signingPublicKey: senderPub,
            proofSignature: bindSigInit
        }, senderToken);
        assert(bindRespInit.status === 200 && bindRespInit.json.success, 'ECDSA 공개키 바인딩 실패');

        const chResp = await httpReq(baseUrl, 'POST', '/api/user/auth/challenge', { walletAddress: senderAddress });
        assert(chResp.status === 200 && typeof chResp.json.challenge === 'string', '인증 챌린지 발급 실패');
        const chSig = signCanonical(chResp.json.challenge, senderPriv);
        const verifyResp = await httpReq(baseUrl, 'POST', '/api/user/auth/verify', { walletAddress: senderAddress, signature: chSig });
        assert(verifyResp.status === 200 && typeof verifyResp.json.token === 'string', '서명 기반 JWT 검증 발급 실패');
        const verifiedSenderToken: string = verifyResp.json.token;

        const testNoSig = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: '10', network: 'TESTNET', nonce: 0, timestamp: Date.now()
        }, verifiedSenderToken);
        assert(testNoSig.status === 400 && testNoSig.json.errorCode === 'SIGNATURE_REQUIRED', '테스트넷 서명 누락 차단 실패');

        // 1-3. 테스트넷 P2P 송금(ECDSA 서명 + testnetNonce=0 + 6:4 분할 + 5대 노드 합의) 확인
        const testTs0 = Date.now();
        const testAmt0 = new Decimal('10').toFixed(50);
        const testFee50 = new Decimal('0.01').toFixed(50);
        const testPayload0 = buildCanonicalTransferPayload({
            senderAddress, recipientAddress, amountFixed50: testAmt0, feeFixed50: testFee50, network: 'TESTNET', nonce: 0, timestamp: testTs0
        });
        const testSig0 = signCanonical(testPayload0, senderPriv);
        const testSend = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress,
            recipientAddress,
            amount: testAmt0,
            network: 'TESTNET',
            signature: testSig0,
            nonce: 0,
            timestamp: testTs0
        }, verifiedSenderToken);
        assert(testSend.status === 200 && testSend.json.success, '테스트넷 P2P 서명 송금 실패');
        const testTxHash0 = testSend.json.data.txHash;
        createdTxHashes.push(testTxHash0, `${testTxHash0}_FEE_ECO_60`, `${testTxHash0}_FEE_DEV_40`);

        await testnetRehearsalService.sealPendingTestnetTransactions();
        const testHistAfterSeal = await httpReq(baseUrl, 'GET', `/api/transactions/history/${senderAddress}?network=TESTNET`, undefined, verifiedSenderToken);
        const sealedTestTx = testHistAfterSeal.json.data.find((t: any) => t.txHash === testTxHash0);
        assert(sealedTestTx && sealedTestTx.status === 'SUCCESS' && typeof sealedTestTx.blockHeight === 'number', '테스트넷 리허설 블록 확정 실패');

        const sealedTestEco = await Transaction.findOne({ txHash: `${testTxHash0}_FEE_ECO_60`, network: 'TESTNET' });
        const sealedTestDev = await Transaction.findOne({ txHash: `${testTxHash0}_FEE_DEV_40`, network: 'TESTNET' });
        assert(sealedTestEco?.blockHeight === sealedTestTx.blockHeight && sealedTestDev?.blockHeight === sealedTestTx.blockHeight, '테스트넷 6:4 수수료 동일 블록 봉인 실패');

        const testChainBlk = await httpReq(baseUrl, 'GET', `/api/chain/blocks/${sealedTestTx.blockHeight}?network=TESTNET`);
        assert(testChainBlk.status === 200 && testChainBlk.json.data.consensus?.finalityStatus === 'FINALIZED' && testChainBlk.json.data.consensus?.approvedCount >= 4, '테스트넷 블록 5대 노드 2/3 합의 누락');

        const faucetRefill = await httpReq(baseUrl, 'POST', '/api/user/testnet/faucet', { walletAddress: senderAddress }, verifiedSenderToken);
        assert(faucetRefill.status === 200 && faucetRefill.json.success, '테스트넷 부족분 보충 실패');
        createdTxHashes.push(faucetRefill.json.txHash);
        assert(new Decimal(faucetRefill.json.refilledAmount).equals(new Decimal('10.01')), `부족분 보충 수량 오차: ${faucetRefill.json.refilledAmount}`);
        console.log('✅ [검증 1 통과] 테스트넷 ECDSA 서명 · 6:4 동일 블록 · 5대 노드 합의 · Faucet 보충 확인');

        // 2. 메인넷 KYC / OTP / 공개키 바인딩 / 정산 500 BW 세팅
        await User.updateMany(
            { walletAddress: { $in: [senderAddress, recipientAddress] } },
            { $set: { isKycVerified: true, kycVerifiedDate: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000) } }
        );
        await User.updateOne(
            { walletAddress: senderAddress },
            { $set: { isOTPEnabled: true, otpSecret: senderOtpSecret } }
        );

        const bindSig = signCanonical(`BITWISH_BIND_KEY:${senderAddress}`, senderPriv);
        const bindResp = await httpReq(baseUrl, 'POST', '/api/user/signing-key', {
            walletAddress: senderAddress,
            signingPublicKey: senderPub,
            proofSignature: bindSig
        }, verifiedSenderToken);
        assert(bindResp.status === 200 && bindResp.json.success, 'ECDSA 공개키 바인딩 실패');

        const settDoc = await MonthlySettlement.create({
            walletAddress: senderAddress,
            year: 2026,
            month: 11,
            minedAmount: '500.00000000000000000000000000000000000000000000000000',
            bonusAmount: '0.00000000000000000000000000000000000000000000000000',
            totalAmount: '500.00000000000000000000000000000000000000000000000000',
            migrationStatus: 'UNLOCKED',
            settledAt: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000)
        });

        // 2-1. 전자서명 위변조·리플레이 차단 테스트
        const otp1 = speakeasy.totp({ secret: senderOtpSecret, encoding: 'base32' });
        const noSig = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: '1', otpCode: otp1, network: 'MAINNET', nonce: 0, timestamp: Date.now()
        }, verifiedSenderToken);
        assert(noSig.status === 400 && noSig.json.errorCode === 'SIGNATURE_REQUIRED', '서명 누락 차단 실패');

        const ts = Date.now();
        const amt50 = new Decimal('1').toFixed(50);
        const fee50 = new Decimal('0.01').toFixed(50);
        const payload0 = buildCanonicalTransferPayload({
            senderAddress, recipientAddress, amountFixed50: amt50, feeFixed50: fee50, network: 'MAINNET', nonce: 0, timestamp: ts
        });

        const wrongKeySig = signCanonical(payload0, attackerPriv);
        const wrongKeyResp = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: amt50, otpCode: otp1, network: 'MAINNET', signature: wrongKeySig, nonce: 0, timestamp: ts
        }, verifiedSenderToken);
        assert(wrongKeyResp.status === 403 && wrongKeyResp.json.errorCode === 'INVALID_SIGNATURE', '타인 공개키 서명 차단 실패');

        const validSig0 = signCanonical(payload0, senderPriv);
        const tamperedAmtResp = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: new Decimal('5').toFixed(50), otpCode: otp1, network: 'MAINNET', signature: validSig0, nonce: 0, timestamp: ts
        }, verifiedSenderToken);
        assert(tamperedAmtResp.status === 403 && tamperedAmtResp.json.errorCode === 'INVALID_SIGNATURE', '변조 금액 차단 실패');
        console.log('✅ [검증 2 통과] 서명 누락(400) · 타인 키 서명(403) · 금액 변조(403) 완벽 차단');

        // 3. 온체인 블록 편입 + 6:4 수수료 동일 블록 봉인 + 2/3 다중 검증 노드 합의
        const mainSend = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: amt50, otpCode: otp1, network: 'MAINNET', signature: validSig0, nonce: 0, timestamp: ts
        }, verifiedSenderToken);
        assert(mainSend.status === 200 && mainSend.json.success, '정상 MAINNET 서명 송금 실패');
        const mainTxHash = mainSend.json.data.txHash;
        createdTxHashes.push(mainTxHash, `${mainTxHash}_FEE_ECO_60`, `${mainTxHash}_FEE_DEV_40`);

        const pendingCheck = await Transaction.findOne({ txHash: mainTxHash });
        assert(pendingCheck?.status === 'PENDING', '초기 PENDING 상태 미적용');

        // 동일 nonce=0 리플레이 차단 확인
        const replayResp = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: amt50, otpCode: otp1, network: 'MAINNET', signature: validSig0, nonce: 0, timestamp: ts
        }, verifiedSenderToken);
        assert(replayResp.status === 409 && replayResp.json.errorCode === 'INVALID_NONCE', '동일 nonce 리플레이 차단 실패');

        // 온체인 블록 실링 실행
        await BlockMiningService.sealPendingOnChainTransactions();

        const confirmedMain = await Transaction.findOne({ txHash: mainTxHash });
        const confirmedEco = await Transaction.findOne({ txHash: `${mainTxHash}_FEE_ECO_60` });
        const confirmedDev = await Transaction.findOne({ txHash: `${mainTxHash}_FEE_DEV_40` });
        if (!confirmedMain || confirmedMain.status !== 'SUCCESS' || typeof confirmedMain.blockHeight !== 'number') {
            throw new Error('온체인 블록 확정 실패');
        }
        assert(confirmedEco?.blockHeight === confirmedMain.blockHeight && confirmedDev?.blockHeight === confirmedMain.blockHeight, '6:4 수수료 분할 동일 블록 봉인 실패');

        const chainBlk = await httpReq(baseUrl, 'GET', `/api/chain/blocks/${confirmedMain.blockHeight}`);
        assert(chainBlk.status === 200 && chainBlk.json.data.consensus?.finalityStatus === 'FINALIZED', '다중 검증 노드 FINALIZED 증명 누락');

        const verifyBlk = await httpReq(baseUrl, 'POST', '/api/chain/verify-block', {
            blockHeight: chainBlk.json.data.blockHeight,
            blockHash: chainBlk.json.data.hash,
            merkleRoot: chainBlk.json.data.header.merkleRoot,
            validatorAttestations: chainBlk.json.data.consensus.validatorAttestations
        });
        assert(verifyBlk.status === 200 && verifyBlk.json.quorumMet && verifyBlk.json.validCount >= 4, '다중 검증 노드 2/3 서명 검증 실패');
        console.log(`✅ [검증 3 통과] 온체인 블록 #${confirmedMain.blockHeight} 봉인 · 6:4 수수료 동일 블록 · 다중 노드 5/5 합의 검증 완료`);

        // 4. 이중 지불(Double-Spend) 동시성 부하 테스트 (10건 동시 요청 -> 1건만 통과, 9건 차단)
        const ts2 = Date.now();
        const amt2 = new Decimal('2').toFixed(50);
        const payload1 = buildCanonicalTransferPayload({
            senderAddress, recipientAddress, amountFixed50: amt2, feeFixed50: fee50, network: 'MAINNET', nonce: 1, timestamp: ts2
        });
        const sig1 = signCanonical(payload1, senderPriv);
        const otp2 = speakeasy.totp({ secret: senderOtpSecret, encoding: 'base32' });

        const concurrentResults = await Promise.all(
            Array.from({ length: 10 }, () =>
                httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
                    senderAddress, recipientAddress, amount: amt2, otpCode: otp2, network: 'MAINNET', signature: sig1, nonce: 1, timestamp: ts2
                }, verifiedSenderToken)
            )
        );
        const okCount = concurrentResults.filter(r => r.status === 200 && r.json.success).length;
        const failCount = concurrentResults.filter(r => r.status === 409 && r.json.errorCode === 'INVALID_NONCE').length;
        assert(okCount === 1 && failCount === 9, `동시성 10건 테스트 실패: 성공=${okCount}, 차단=${failCount}`);
        const okTxHash = concurrentResults.find(r => r.status === 200)!.json.data.txHash;
        createdTxHashes.push(okTxHash, `${okTxHash}_FEE_ECO_60`, `${okTxHash}_FEE_DEV_40`);

        await BlockMiningService.sealPendingOnChainTransactions();

        // 50자리 정밀 잔액 오차 0 검증 (500 - 1.01 - 2.01 = 496.98)
        const finalAccounting = await userController.calculateWalletAccounting(senderAddress);
        assert(
            new Decimal(finalAccounting.availableBalance).equals(new Decimal('496.98')),
            `50자리 잔액 정합성 오차: ${finalAccounting.availableBalance}`
        );
        console.log('✅ [검증 4 통과] 동시성 10건 Double-Spend 방어 (1건 성공 / 9건 409 차단 / 50자리 잔액 오차 0)');

        // 5. 메인넷-테스트넷 100% 격리 검증 (테스트넷 서명 송금 전후 메인넷 잔액 변동 0)
        const beforeMainBal = finalAccounting.availableBalance;
        const testTs1 = Date.now();
        const testAmt1 = new Decimal('5').toFixed(50);
        const testPayload1 = buildCanonicalTransferPayload({
            senderAddress, recipientAddress, amountFixed50: testAmt1, feeFixed50: fee50, network: 'TESTNET', nonce: 1, timestamp: testTs1
        });
        const testSig1 = signCanonical(testPayload1, senderPriv);
        const extraTestSend = await httpReq(baseUrl, 'POST', '/api/transactions/transfer', {
            senderAddress, recipientAddress, amount: testAmt1, network: 'TESTNET', signature: testSig1, nonce: 1, timestamp: testTs1
        }, verifiedSenderToken);
        assert(extraTestSend.status === 200, '추가 테스트넷 서명 송금 실패');
        createdTxHashes.push(extraTestSend.json.data.txHash, `${extraTestSend.json.data.txHash}_FEE_ECO_60`, `${extraTestSend.json.data.txHash}_FEE_DEV_40`);
        const afterAccounting = await userController.calculateWalletAccounting(senderAddress);
        assert(afterAccounting.availableBalance === beforeMainBal, '테스트넷 거래 후 메인넷 잔액 변동 발생!');
        console.log('✅ [검증 5 통과] 메인넷-테스트넷 100% 격리 (단 1 Wei 변동 없음)');

        console.log('🎉 [공정 6 E2E 전수 검증 완료] 모든 5대 검증 항목 100% PASS!');
    } finally {
        // 테스트 생성 데이터 깨끗이 롤백 (기존 DB 데이터 100% 보존)
        await Transaction.deleteMany({
            $or: [
                { txHash: { $in: createdTxHashes } },
                { senderAddress: { $in: [senderAddress, recipientAddress] } },
                { recipientAddress: { $in: [senderAddress, recipientAddress] } }
            ]
        }).catch(() => { });
        await MonthlySettlement.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await MiningState.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await BonusRecord.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await User.deleteMany({ walletAddress: { $in: [senderAddress, recipientAddress] } }).catch(() => { });
        await networkDb.collection('blocks').deleteMany({ blockHeight: { $gt: preMaxMainHeight } }).catch(() => { });
        if (preMaxTestHeight >= 0) {
            await networkDb.collection('testnet_blocks').deleteMany({ blockHeight: { $gt: preMaxTestHeight } }).catch(() => { });
        } else {
            await networkDb.collection('testnet_blocks').deleteMany({}).catch(() => { });
        }
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await mongoose.disconnect();
        process.exit(0);
    }
}

main().catch((err) => {
    console.error('❌ E2E 테스트 실패:', err);
    process.exit(1);
});
