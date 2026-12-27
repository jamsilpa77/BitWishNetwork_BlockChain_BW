/**
 * [공정 B-4] 사용자 지갑 HYBRID 전환(/upgrade-pqc-key) & 다운그레이드 차단 PoC 통합 검증 스크립트
 *
 * 검증 항목:
 *  1) upgrade-pqc-key: 유효 ECDSA + 위조 ML-DSA-65 → 403 INVALID_PQC_SIGNATURE
 *  2) upgrade-pqc-key: 위조 ECDSA + 유효 ML-DSA-65 → 403 INVALID_SIGNATURE
 *  3) upgrade-pqc-key: 유효 ECDSA + 유효 ML-DSA-65 → 200 (HYBRID_ECDSA_MLDSA65_V1 영구 전환)
 *  4) upgrade-pqc-key: 이미 바인딩된 상태에서 재호출 → 403 PQC_KEY_IMMUTABLE
 *  5) /api/user/auth/verify: HYBRID 지갑의 ECDSA_ONLY 로그인 → 403 SIG_SCHEME_DOWNGRADE_FORBIDDEN
 *  6) /api/user/auth/verify: HYBRID 지갑 + 위조 ML-DSA-65 → 403 INVALID_PQC_SIGNATURE
 *  7) /api/user/auth/verify: HYBRID 지갑 + 유효 이중 서명 → 200
 *  8) /api/transactions/transfer (TESTNET): HYBRID 지갑의 ECDSA_ONLY 송금 → 403 SIG_SCHEME_DOWNGRADE_FORBIDDEN
 *  9) /api/transactions/transfer (TESTNET): HYBRID 지갑 + 위조 ML-DSA-65 → 403 INVALID_PQC_SIGNATURE
 * 10) /api/transactions/transfer (TESTNET): HYBRID 지갑 + 유효 이중 서명 → 200 + witnessDigest 저장 확인
 */

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import Decimal from 'decimal.js';
// @ts-ignore - elliptic v6.6.1 내장 모듈
import { ec as EC } from 'elliptic';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

import User from '../models/User';
import { Transaction } from '../models/Transaction';
import userRoutes from '../routes/user';
import transactionRoutes from '../routes/transaction';
import { signWalletJwt } from '../middleware/authWallet';
import { buildCanonicalTransferPayload, computeWitnessDigest } from '../utils/signingVerifier';
import { feeDistributionEngine } from '../services/FeeDistributionEngine';

Decimal.set({ precision: 50 });

const secp256k1 = new EC('secp256k1');

function signEcdsaHex(payload: string, keyPair: any): string {
    const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
    return keyPair.sign(msgHash, { canonical: true }).toDER('hex');
}

function signMlDsa65Hex(payload: string, secretKey: Uint8Array): string {
    const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest();
    const sig = ml_dsa65.sign(new Uint8Array(msgHash), secretKey);
    return Buffer.from(sig).toString('hex');
}

function buildPqcUpgradePayload(walletAddress: string, timestamp: number, pqcPublicKeyHex: string): string {
    const pubKeyHash = crypto.createHash('sha256').update(Buffer.from(pqcPublicKeyHex, 'hex')).digest('hex');
    return `BITWISH_UPGRADE_PQC:${walletAddress.trim().toUpperCase()}:${timestamp}:${pubKeyHash}`;
}

function flipFirstByteHex(hex: string): string {
    const buf = Buffer.from(hex, 'hex');
    buf[0] ^= 0xff;
    return buf.toString('hex');
}

async function postJson(baseUrl: string, urlPath: string, body: any, token?: string): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body)
    });
    const json = await res.json();
    return { status: res.status, json };
}

function assert(cond: boolean, label: string, detail?: string): void {
    if (!cond) {
        throw new Error(`❌ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    }
    console.log(`✅ PASS: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function run(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bitwish_mining';
    await mongoose.connect(mongoUri);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/user', userRoutes);
    app.use('/api/transactions', transactionRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const senderAddr = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
    const recipientAddr = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
    const createdTxHashes: string[] = [];

    const ecdsaKey = secp256k1.genKeyPair();
    const ecdsaPubHex = ecdsaKey.getPublic(true, 'hex');
    const otherEcdsaKey = secp256k1.genKeyPair();

    const pqcSeed = crypto.randomBytes(32);
    const pqcKeyPair = ml_dsa65.keygen(new Uint8Array(pqcSeed));
    const pqcPubHex = Buffer.from(pqcKeyPair.publicKey).toString('hex');

    const otherPqcSeed = crypto.randomBytes(32);
    const otherPqcKeyPair = ml_dsa65.keygen(new Uint8Array(otherPqcSeed));
    const otherPqcPubHex = Buffer.from(otherPqcKeyPair.publicKey).toString('hex');

    try {
        console.log('\n🧪 [공정 B-4] 사용자 지갑 HYBRID 전환 & 다운그레이드 차단 PoC 검증 시작');
        console.log(`   테스트 송신 지갑: ${senderAddr}`);

        const initBal = new Decimal('100').toFixed(50);
        await User.create({
            walletAddress: senderAddr,
            publicKey: ecdsaPubHex,
            signingPublicKey: ecdsaPubHex,
            encryptedMnemonic: 'test_encrypted_mnemonic_b4',
            secondPasswordHash: 'dummy:hash',
            ipAddress: '127.0.0.1',
            myReferralCode: `T${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            sigScheme: 'ECDSA_SECP256K1_V1',
            pqcPublicKey: null,
            pqcKeyBoundAt: null,
            txNonce: 0,
            testnetNonce: 0,
            testnetAvailableBalance: initBal,
            availableBalance: '0'
        });
        await User.create({
            walletAddress: recipientAddr,
            publicKey: otherEcdsaKey.getPublic(true, 'hex'),
            signingPublicKey: otherEcdsaKey.getPublic(true, 'hex'),
            encryptedMnemonic: 'test_encrypted_mnemonic_b4',
            secondPasswordHash: 'dummy:hash',
            ipAddress: '127.0.0.1',
            myReferralCode: `R${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            sigScheme: 'ECDSA_SECP256K1_V1',
            pqcPublicKey: null,
            txNonce: 0,
            testnetNonce: 0,
            testnetAvailableBalance: initBal,
            availableBalance: '0'
        });

        const token = signWalletJwt(senderAddr, 'USER');

        // 1) 유효 ECDSA + 위조 ML-DSA-65 → 403 INVALID_PQC_SIGNATURE
        const ts1 = Date.now();
        const payload1 = buildPqcUpgradePayload(senderAddr, ts1, pqcPubHex);
        const validEcdsa1 = signEcdsaHex(payload1, ecdsaKey);
        const forgedPqc1 = flipFirstByteHex(signMlDsa65Hex(payload1, pqcKeyPair.secretKey));
        const r1 = await postJson(baseUrl, '/api/user/upgrade-pqc-key', {
            walletAddress: senderAddr,
            signature: validEcdsa1,
            pqcPublicKey: pqcPubHex,
            pqcProofSignature: forgedPqc1,
            timestamp: ts1
        }, token);
        assert(r1.status === 403 && r1.json?.errorCode === 'INVALID_PQC_SIGNATURE', '1. 위조 ML-DSA-65 업그레이드 차단', `status=${r1.status}, code=${r1.json?.errorCode}`);

        // 2) 위조 ECDSA + 유효 ML-DSA-65 → 403 INVALID_SIGNATURE
        const ts2 = Date.now();
        const payload2 = buildPqcUpgradePayload(senderAddr, ts2, pqcPubHex);
        const forgedEcdsa2 = signEcdsaHex(payload2, otherEcdsaKey);
        const validPqc2 = signMlDsa65Hex(payload2, pqcKeyPair.secretKey);
        const r2 = await postJson(baseUrl, '/api/user/upgrade-pqc-key', {
            walletAddress: senderAddr,
            signature: forgedEcdsa2,
            pqcPublicKey: pqcPubHex,
            pqcProofSignature: validPqc2,
            timestamp: ts2
        }, token);
        assert(r2.status === 403 && r2.json?.errorCode === 'INVALID_SIGNATURE', '2. 위조 ECDSA 업그레이드 차단', `status=${r2.status}, code=${r2.json?.errorCode}`);

        // 3) 유효 ECDSA + 유효 ML-DSA-65 → 200 HYBRID 영구 전환
        const ts3 = Date.now();
        const payload3 = buildPqcUpgradePayload(senderAddr, ts3, pqcPubHex);
        const validEcdsa3 = signEcdsaHex(payload3, ecdsaKey);
        const validPqc3 = signMlDsa65Hex(payload3, pqcKeyPair.secretKey);
        const r3 = await postJson(baseUrl, '/api/user/upgrade-pqc-key', {
            walletAddress: senderAddr,
            signature: validEcdsa3,
            pqcPublicKey: pqcPubHex,
            pqcProofSignature: validPqc3,
            timestamp: ts3
        }, token);
        assert(r3.status === 200 && r3.json?.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1', '3. HYBRID 업그레이드 성공', `status=${r3.status}, sigScheme=${r3.json?.sigScheme}`);

        // 4) 덮어쓰기 시도 → 403 PQC_KEY_IMMUTABLE
        const ts4 = Date.now();
        const payload4 = buildPqcUpgradePayload(senderAddr, ts4, otherPqcPubHex);
        const r4 = await postJson(baseUrl, '/api/user/upgrade-pqc-key', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(payload4, ecdsaKey),
            pqcPublicKey: otherPqcPubHex,
            pqcProofSignature: signMlDsa65Hex(payload4, otherPqcKeyPair.secretKey),
            timestamp: ts4
        }, token);
        assert(r4.status === 403 && r4.json?.errorCode === 'PQC_KEY_IMMUTABLE', '4. PQC 공개키 덮어쓰기 차단', `status=${r4.status}, code=${r4.json?.errorCode}`);

        // 5) HYBRID 지갑의 ECDSA_ONLY 로그인 시도 → 403 SIG_SCHEME_DOWNGRADE_FORBIDDEN
        const ch1 = await postJson(baseUrl, '/api/user/auth/challenge', { walletAddress: senderAddr });
        assert(ch1.status === 200 && typeof ch1.json?.challenge === 'string', '챌린지 발급 (다운그레이드 테스트)');
        const r5 = await postJson(baseUrl, '/api/user/auth/verify', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(ch1.json.challenge, ecdsaKey)
        });
        assert(r5.status === 403 && r5.json?.errorCode === 'SIG_SCHEME_DOWNGRADE_FORBIDDEN', '5. 로그인 ECDSA_ONLY 다운그레이드 차단', `status=${r5.status}, code=${r5.json?.errorCode}`);

        // 5-1) HYBRID 지갑 명시 요청 + pqcSignature 누락 → 400 PQC_SIGNATURE_REQUIRED
        const r5b = await postJson(baseUrl, '/api/user/auth/verify', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(ch1.json.challenge, ecdsaKey),
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        });
        assert(r5b.status === 400 && r5b.json?.errorCode === 'PQC_SIGNATURE_REQUIRED', '5-1. 로그인 pqcSignature 누락 차단', `status=${r5b.status}, code=${r5b.json?.errorCode}`);

        // 5-2) HYBRID 지갑 + 위조 ECDSA + 유효 ML-DSA-65 로그인 → 403 INVALID_SIGNATURE
        const r5c = await postJson(baseUrl, '/api/user/auth/verify', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(ch1.json.challenge, otherEcdsaKey),
            pqcSignature: signMlDsa65Hex(ch1.json.challenge, pqcKeyPair.secretKey),
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        });
        assert(r5c.status === 403 && r5c.json?.errorCode === 'INVALID_SIGNATURE', '5-2. 로그인 위조 ECDSA 차단', `status=${r5c.status}, code=${r5c.json?.errorCode}`);

        // 6) HYBRID 지갑 + 위조 ML-DSA-65 로그인 → 403 INVALID_PQC_SIGNATURE
        const r6 = await postJson(baseUrl, '/api/user/auth/verify', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(ch1.json.challenge, ecdsaKey),
            pqcSignature: flipFirstByteHex(signMlDsa65Hex(ch1.json.challenge, pqcKeyPair.secretKey))
        });
        assert(r6.status === 403 && r6.json?.errorCode === 'INVALID_PQC_SIGNATURE', '6. 로그인 위조 ML-DSA-65 차단', `status=${r6.status}, code=${r6.json?.errorCode}`);

        // 7) HYBRID 지갑 + 유효 이중 서명 로그인 → 200
        const r7 = await postJson(baseUrl, '/api/user/auth/verify', {
            walletAddress: senderAddr,
            signature: signEcdsaHex(ch1.json.challenge, ecdsaKey),
            pqcSignature: signMlDsa65Hex(ch1.json.challenge, pqcKeyPair.secretKey)
        });
        assert(r7.status === 200 && Boolean(r7.json?.token) && r7.json?.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1', '7. HYBRID 이중 서명 로그인 성공', `status=${r7.status}, sigScheme=${r7.json?.sigScheme}`);

        // 8) TESTNET 송금: HYBRID 지갑 ECDSA_ONLY 시도 → 403 SIG_SCHEME_DOWNGRADE_FORBIDDEN
        const feeCalc = feeDistributionEngine.calculateFeeSplit('1.5');
        const txTs = Date.now();
        const txPayload = buildCanonicalTransferPayload({
            senderAddress: senderAddr,
            recipientAddress: recipientAddr,
            amountFixed50: feeCalc.amount,
            feeFixed50: feeCalc.totalFee,
            network: 'TESTNET',
            nonce: 0,
            timestamp: txTs
        });
        const txEcdsaSig = signEcdsaHex(txPayload, ecdsaKey);
        const txPqcSig = signMlDsa65Hex(txPayload, pqcKeyPair.secretKey);

        const r8 = await postJson(baseUrl, '/api/transactions/transfer', {
            senderAddress: senderAddr,
            recipientAddress: recipientAddr,
            amount: '1.5',
            network: 'TESTNET',
            nonce: 0,
            timestamp: txTs,
            signature: txEcdsaSig
        }, token);
        assert(r8.status === 403 && r8.json?.errorCode === 'SIG_SCHEME_DOWNGRADE_FORBIDDEN', '8. TESTNET 송금 ECDSA_ONLY 다운그레이드 차단', `status=${r8.status}, code=${r8.json?.errorCode}`);

        // 8-1) TESTNET 송금: HYBRID 명시 요청 + pqcSignature 누락 → 400 PQC_SIGNATURE_REQUIRED
        const r8b = await postJson(baseUrl, '/api/transactions/transfer', {
            senderAddress: senderAddr,
            recipientAddress: recipientAddr,
            amount: '1.5',
            network: 'TESTNET',
            nonce: 0,
            timestamp: txTs,
            signature: txEcdsaSig,
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        }, token);
        assert(r8b.status === 400 && r8b.json?.errorCode === 'PQC_SIGNATURE_REQUIRED', '8-1. TESTNET 송금 pqcSignature 누락 차단', `status=${r8b.status}, code=${r8b.json?.errorCode}`);

        // 9) TESTNET 송금: 위조 ML-DSA-65 → 403 INVALID_PQC_SIGNATURE
        const r9 = await postJson(baseUrl, '/api/transactions/transfer', {
            senderAddress: senderAddr,
            recipientAddress: recipientAddr,
            amount: '1.5',
            network: 'TESTNET',
            nonce: 0,
            timestamp: txTs,
            signature: txEcdsaSig,
            pqcSignature: flipFirstByteHex(txPqcSig)
        }, token);
        assert(r9.status === 403 && r9.json?.errorCode === 'INVALID_PQC_SIGNATURE', '9. TESTNET 송금 위조 ML-DSA-65 차단', `status=${r9.status}, code=${r9.json?.errorCode}`);

        // 10) TESTNET 송금: 유효 이중 서명 → 200 + witnessDigest 저장 확인
        const r10 = await postJson(baseUrl, '/api/transactions/transfer', {
            senderAddress: senderAddr,
            recipientAddress: recipientAddr,
            amount: '1.5',
            network: 'TESTNET',
            nonce: 0,
            timestamp: txTs,
            signature: txEcdsaSig,
            pqcSignature: txPqcSig
        }, token);
        assert(r10.status === 200 && Boolean(r10.json?.data?.txHash), '10. TESTNET HYBRID 이중 서명 송금 성공', `status=${r10.status}, txHash=${r10.json?.data?.txHash}`);

        const savedTxHash = r10.json.data.txHash;
        createdTxHashes.push(savedTxHash);
        const savedTx = await Transaction.findOne({ txHash: savedTxHash }).lean();
        const expectedDigest = computeWitnessDigest(txEcdsaSig, txPqcSig);
        assert(
            savedTx?.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1' && savedTx?.witnessDigest === expectedDigest,
            '11. Transaction sigScheme 및 witnessDigest 정합성 확인',
            `digest=${savedTx?.witnessDigest?.slice(0, 16)}...`
        );

        console.log('\n🎉 [공정 B-4] 모든 검증 시나리오 PASS!\n');
    } finally {
        await Transaction.deleteMany({
            $or: [
                { senderAddress: senderAddr },
                { recipientAddress: senderAddr },
                { senderAddress: recipientAddr },
                { recipientAddress: recipientAddr },
                ...(createdTxHashes.length ? [{ txHash: { $in: createdTxHashes } }] : [])
            ]
        });
        await User.deleteMany({ walletAddress: { $in: [senderAddr, recipientAddr] } });
        server.close();
        await mongoose.disconnect();
    }
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
