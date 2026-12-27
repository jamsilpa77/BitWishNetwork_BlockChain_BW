/**
 * [공정 C-1] 신규 지갑 HYBRID(ECDSA + ML-DSA-65) 생성·등록 검증 스크립트
 *
 * 검증 항목:
 *  1) GET /api/user/sig-policy 기본 응답 확인 (newWalletRequireHybrid: false)
 *  2) sig_policy.newWalletRequireHybrid = true 상태에서 PQC 미전달 register → 400 PQC_KEY_REQUIRED
 *  3) sig_policy.newWalletRequireHybrid = true 상태에서 위조 ML-DSA-65 서명 → 403 INVALID_PQC_SIGNATURE
 *  4) HKDF-SHA256(BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED) 파생 유효 HYBRID register → 200 & DB 영구 저장 확인
 *  5) sig_policy.newWalletRequireHybrid = false 상태에서 기존 ECDSA_ONLY register → 200 (하위 호환)
 */

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import * as bip39 from 'bip39';
// @ts-ignore - elliptic v6.6.1 내장 모듈
import { ec as EC } from 'elliptic';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

import User from '../models/User';
import MiningState from '../models/MiningState';
import { Transaction } from '../models/Transaction';
import SystemConfig, { SIG_POLICY_KEY, saveSigPolicy } from '../models/SystemConfig';
import userRoutes from '../routes/user';
import { buildBindingProofPayload } from '../utils/signingVerifier';
import { deriveDomainSeed32 } from '../../../BitWishNetwork_BlockChain/src/core/pqcKdf';

const secp256k1 = new EC('secp256k1');

function assert(cond: boolean, label: string, detail?: string): void {
    if (!cond) throw new Error(`❌ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    console.log(`✅ PASS: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function postJson(baseUrl: string, urlPath: string, body: any): Promise<{ status: number; json: any }> {
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
    });
    return { status: res.status, json: await res.json() };
}

async function run(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bitwish_mining';
    await mongoose.connect(mongoUri);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/user', userRoutes);
    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    const prevSigPolicyDoc = await SystemConfig.findOne({ key: SIG_POLICY_KEY }).lean();
    const createdAddresses: string[] = [];

    try {
        console.log('\n🧪 [공정 C-1] 신규 지갑 HYBRID(ECDSA + ML-DSA-65) 등록 검증 시작');

        // 1) sig-policy 기본 조회
        await SystemConfig.deleteOne({ key: SIG_POLICY_KEY });
        const pRes = await fetch(`${baseUrl}/api/user/sig-policy`);
        const pJson = await pRes.json();
        assert(
            pRes.status === 200 && pJson?.data?.newWalletRequireHybrid === false,
            '1. GET /api/user/sig-policy 안전 기본값 false 확인',
            `status=${pRes.status}, newWalletRequireHybrid=${pJson?.data?.newWalletRequireHybrid}`
        );

        // 테스트용 니모닉 및 키 파생
        const mnemonic = bip39.generateMnemonic(256);
        const seed = await bip39.mnemonicToSeed(mnemonic);
        const seedHex = seed.toString('hex');
        const ecdsaPrivHex = crypto.createHash('sha256').update(`BITWISH_SECP256K1_SIGNING_V1:${seedHex}`).digest('hex');
        const ecdsaPair = secp256k1.keyFromPrivate(ecdsaPrivHex, 'hex');
        const signingPublicKey = ecdsaPair.getPublic(true, 'hex');

        const pqcSeed32 = deriveDomainSeed32(seed, 'ML-DSA-65', 'USER_SIGNING_SEED');
        const pqcPair = ml_dsa65.keygen(new Uint8Array(pqcSeed32));
        const pqcPublicKey = Buffer.from(pqcPair.publicKey).toString('hex');

        // 정책 ON 설정
        await saveSigPolicy({ newWalletRequireHybrid: true, allowLegacyUpgrade: true }, 'test-c1');

        // 2) PQC 미전달 register → 400 PQC_KEY_REQUIRED
        const addr2 = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addr2);
        const payload2 = buildBindingProofPayload(addr2);
        const sig2 = ecdsaPair.sign(crypto.createHash('sha256').update(payload2, 'utf8').digest('hex'), { canonical: true }).toDER('hex');
        const r2 = await postJson(baseUrl, '/api/user/register', {
            walletAddress: addr2,
            publicKey: addr2,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `R${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey,
            proofSignature: sig2
        });
        assert(r2.status === 400 && r2.json?.errorCode === 'PQC_KEY_REQUIRED', '2. 정책 ON 시 PQC 누락 차단', `status=${r2.status}, code=${r2.json?.errorCode}`);

        // 3) 위조 ML-DSA-65 소유권 서명 → 403 INVALID_PQC_SIGNATURE
        const addr3 = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addr3);
        const payload3 = buildBindingProofPayload(addr3);
        const msgHash3 = crypto.createHash('sha256').update(payload3, 'utf8').digest();
        const sig3 = ecdsaPair.sign(msgHash3.toString('hex'), { canonical: true }).toDER('hex');
        const validPqc3 = Buffer.from(ml_dsa65.sign(new Uint8Array(msgHash3), pqcPair.secretKey));
        validPqc3[0] ^= 0xff;
        const r3 = await postJson(baseUrl, '/api/user/register', {
            walletAddress: addr3,
            publicKey: addr3,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `R${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey,
            proofSignature: sig3,
            pqcPublicKey,
            pqcProofSignature: validPqc3.toString('hex'),
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        });
        assert(r3.status === 403 && r3.json?.errorCode === 'INVALID_PQC_SIGNATURE', '3. 위조 ML-DSA-65 소유권 서명 차단', `status=${r3.status}, code=${r3.json?.errorCode}`);

        // 4) 유효 HYBRID register → 200 & DB 영구 저장 확인
        const addr4 = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addr4);
        const payload4 = buildBindingProofPayload(addr4);
        const msgHash4 = crypto.createHash('sha256').update(payload4, 'utf8').digest();
        const sig4 = ecdsaPair.sign(msgHash4.toString('hex'), { canonical: true }).toDER('hex');
        const pqcSig4 = Buffer.from(ml_dsa65.sign(new Uint8Array(msgHash4), pqcPair.secretKey)).toString('hex');
        const r4 = await postJson(baseUrl, '/api/user/register', {
            walletAddress: addr4,
            publicKey: addr4,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `R${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey,
            proofSignature: sig4,
            pqcPublicKey,
            pqcProofSignature: pqcSig4,
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        });
        assert((r4.status === 200 || r4.status === 201) && r4.json?.success === true, '4. 유효 HYBRID 신규 지갑 등록 성공', `status=${r4.status}`);

        const savedHybridUser = await User.findOne({ walletAddress: addr4 }).lean();
        assert(
            savedHybridUser?.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1' &&
            savedHybridUser?.pqcPublicKey === pqcPublicKey.toLowerCase() &&
            Boolean(savedHybridUser?.pqcKeyBoundAt),
            '5. DB users.sigScheme / pqcPublicKey / pqcKeyBoundAt 영구 저장 확인',
            `sigScheme=${savedHybridUser?.sigScheme}, pubLen=${savedHybridUser?.pqcPublicKey?.length}`
        );

        // 5) 정책 OFF 복귀 후 기존 ECDSA_ONLY register → 200 (하위 호환)
        await saveSigPolicy({ newWalletRequireHybrid: false, allowLegacyUpgrade: true }, 'test-c1');
        const addr5 = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addr5);
        const payload5 = buildBindingProofPayload(addr5);
        const sig5 = ecdsaPair.sign(crypto.createHash('sha256').update(payload5, 'utf8').digest('hex'), { canonical: true }).toDER('hex');
        const r5 = await postJson(baseUrl, '/api/user/register', {
            walletAddress: addr5,
            publicKey: addr5,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `R${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey,
            proofSignature: sig5
        });
        const savedLegacyUser = await User.findOne({ walletAddress: addr5 }).lean();
        assert(
            (r5.status === 200 || r5.status === 201) && savedLegacyUser?.sigScheme === 'ECDSA_SECP256K1_V1',
            '6. 정책 OFF 시 기존 ECDSA_ONLY 신규 등록 하위 호환 확인',
            `status=${r5.status}, sigScheme=${savedLegacyUser?.sigScheme}`
        );

        console.log('\n🎉 [공정 C-1] 모든 검증 시나리오 PASS!\n');
    } finally {
        if (createdAddresses.length) {
            await User.deleteMany({ walletAddress: { $in: createdAddresses } });
            await MiningState.deleteMany({ walletAddress: { $in: createdAddresses } });
            await Transaction.deleteMany({
                $or: [
                    { senderAddress: { $in: createdAddresses } },
                    { recipientAddress: { $in: createdAddresses } }
                ]
            });
        }
        if (prevSigPolicyDoc) {
            await SystemConfig.findOneAndUpdate(
                { key: SIG_POLICY_KEY },
                { value: prevSigPolicyDoc.value, updatedAt: prevSigPolicyDoc.updatedAt },
                { upsert: true }
            );
        } else {
            await SystemConfig.deleteOne({ key: SIG_POLICY_KEY });
        }
        server.close();
        await mongoose.disconnect();
    }
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
