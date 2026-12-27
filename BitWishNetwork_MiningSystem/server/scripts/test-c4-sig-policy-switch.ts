/**
 * [공정 C-4] 관리자 거버넌스 스위치(sig_policy) 및 롤백 안전망 검증 스크립트
 */

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import jwt from 'jsonwebtoken';
// @ts-ignore - elliptic v6.6.1 내장 모듈
import { ec as EC } from 'elliptic';

import User from '../models/User';
import MiningState from '../models/MiningState';
import { Transaction } from '../models/Transaction';
import SystemConfig, { SIG_POLICY_KEY } from '../models/SystemConfig';
import adminRoutes from '../routes/admin';
import userRoutes from '../routes/user';
import { getJwtSecret } from '../utils/jwtSecret';
import { buildBindingProofPayload } from '../utils/signingVerifier';

const secp256k1 = new EC('secp256k1');

function assert(cond: boolean, label: string, detail?: string): void {
    if (!cond) throw new Error(`❌ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    console.log(`✅ PASS: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function reqJson(baseUrl: string, method: string, urlPath: string, body?: any, token?: string): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, json: await res.json() };
}

async function run(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bitwish_mining';
    await mongoose.connect(mongoUri);

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    app.use('/api/admin', adminRoutes);
    app.use('/api/user', userRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    const adminToken = jwt.sign({ email: 'test-admin@bitwish.local', role: 'ADMIN' }, getJwtSecret(), { expiresIn: '5m' });
    const prevDoc = await SystemConfig.findOne({ key: SIG_POLICY_KEY }).lean();
    const createdAddresses: string[] = [];

    try {
        console.log('\n🧪 [공정 C-4] 관리자 거버넌스 스위치(sig_policy) 및 롤백 안전망 검증 시작');

        // 1) 무인증 관리자 API 차단
        const r1 = await reqJson(baseUrl, 'GET', '/api/admin/security/sig-policy');
        assert(r1.status === 401, '1. 무인증 GET /api/admin/security/sig-policy 차단', `status=${r1.status}`);

        // 2) 잘못된 stage 거부
        const r2 = await reqJson(baseUrl, 'POST', '/api/admin/security/sig-policy', { stage: 'INVALID_STAGE' }, adminToken);
        assert(r2.status === 400 && r2.json?.errorCode === 'INVALID_SIG_POLICY_STAGE', '2. 유효하지 않은 stage 거부', `status=${r2.status}, code=${r2.json?.errorCode}`);

        // 3) 스위치 ON (STAGE2_HYBRID)
        const r3 = await reqJson(baseUrl, 'POST', '/api/admin/security/sig-policy', {
            newWalletRequireHybrid: true,
            stage: 'STAGE2_HYBRID'
        }, adminToken);
        assert(
            r3.status === 200 && r3.json?.data?.newWalletRequireHybrid === true && r3.json?.data?.stage === 'STAGE2_HYBRID',
            '3. 관리자 스위치 ON (STAGE2_HYBRID)',
            `status=${r3.status}, stage=${r3.json?.data?.stage}`
        );

        // 3-1) 공개 GET /api/user/sig-policy 반영 확인
        const r3pub = await reqJson(baseUrl, 'GET', '/api/user/sig-policy');
        assert(
            r3pub.status === 200 && r3pub.json?.data?.newWalletRequireHybrid === true && r3pub.json?.data?.stage === 'STAGE2_HYBRID',
            '3-1. 공개 GET /api/user/sig-policy 동기화 확인',
            `stage=${r3pub.json?.data?.stage}`
        );

        // 4) 스위치 ON 상태에서 PQC 미제출 신규 가입 → 400 PQC_KEY_REQUIRED
        const ecdsaKey = secp256k1.genKeyPair();
        const ecdsaPub = ecdsaKey.getPublic(true, 'hex');
        const addrOn = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addrOn);
        const bindPayloadOn = buildBindingProofPayload(addrOn);
        const bindSigOn = ecdsaKey.sign(crypto.createHash('sha256').update(bindPayloadOn, 'utf8').digest('hex'), { canonical: true }).toDER('hex');
        const r4 = await reqJson(baseUrl, 'POST', '/api/user/register', {
            walletAddress: addrOn,
            publicKey: addrOn,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `C${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey: ecdsaPub,
            proofSignature: bindSigOn
        });
        assert(r4.status === 400 && r4.json?.errorCode === 'PQC_KEY_REQUIRED', '4. 스위치 ON 시 PQC 누락 신규 가입 차단', `status=${r4.status}, code=${r4.json?.errorCode}`);

        // 5) 스위치 OFF 롤백 (STAGE1_ECDSA)
        const r5 = await reqJson(baseUrl, 'POST', '/api/admin/security/sig-policy', {
            newWalletRequireHybrid: false,
            stage: 'STAGE1_ECDSA'
        }, adminToken);
        assert(
            r5.status === 200 && r5.json?.data?.newWalletRequireHybrid === false && r5.json?.data?.stage === 'STAGE1_ECDSA',
            '5. 관리자 스위치 OFF 롤백 (STAGE1_ECDSA)',
            `status=${r5.status}, stage=${r5.json?.data?.stage}`
        );

        // 6) 스위치 OFF 롤백 상태에서 기존 ECDSA_ONLY 신규 가입 허용 → 201
        const addrOff = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(addrOff);
        const bindPayloadOff = buildBindingProofPayload(addrOff);
        const bindSigOff = ecdsaKey.sign(crypto.createHash('sha256').update(bindPayloadOff, 'utf8').digest('hex'), { canonical: true }).toDER('hex');
        const r6 = await reqJson(baseUrl, 'POST', '/api/user/register', {
            walletAddress: addrOff,
            publicKey: addrOff,
            encryptedMnemonic: 'v2:gcm:test',
            secondPasswordHash: 'salt:hash',
            myReferralCode: `D${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            signingPublicKey: ecdsaPub,
            proofSignature: bindSigOff
        });
        assert(r6.status === 201, '6. 스위치 OFF 롤백 시 ECDSA_ONLY 신규 가입 허용', `status=${r6.status}`);

        // 7) 스위치 OFF(STAGE1_ECDSA) 상태에서도 기전환 HYBRID 지갑 다운그레이드 차단 유지
        const hybridAddr = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
        createdAddresses.push(hybridAddr);
        await User.create({
            walletAddress: hybridAddr,
            publicKey: ecdsaPub,
            signingPublicKey: ecdsaPub,
            encryptedMnemonic: 'test_c4_hybrid',
            secondPasswordHash: 'salt:hash',
            ipAddress: '127.0.0.1',
            myReferralCode: `H${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1',
            pqcPublicKey: 'aa'.repeat(1952),
            pqcKeyBoundAt: new Date()
        });
        const ch = await reqJson(baseUrl, 'POST', '/api/user/auth/challenge', { walletAddress: hybridAddr });
        const loginSig = ecdsaKey.sign(crypto.createHash('sha256').update(ch.json.challenge, 'utf8').digest('hex'), { canonical: true }).toDER('hex');
        const r7 = await reqJson(baseUrl, 'POST', '/api/user/auth/verify', {
            walletAddress: hybridAddr,
            signature: loginSig
        });
        assert(
            r7.status === 403 && r7.json?.errorCode === 'SIG_SCHEME_DOWNGRADE_FORBIDDEN',
            '7. 롤백(STAGE1_ECDSA) 중에도 기전환 HYBRID 지갑 다운그레이드 차단 유지',
            `status=${r7.status}, code=${r7.json?.errorCode}`
        );

        // 8) 관리자 GET 전환율 stats 정합 확인
        const r8 = await reqJson(baseUrl, 'GET', '/api/admin/security/sig-policy', undefined, adminToken);
        assert(
            r8.status === 200 &&
            typeof r8.json?.data?.stats?.totalUsers === 'number' &&
            r8.json?.data?.stats?.hybridWallets >= 1,
            '8. 관리자 GET 전환율 stats 반환 확인',
            `hybrid=${r8.json?.data?.stats?.hybridWallets}/${r8.json?.data?.stats?.totalUsers} (${r8.json?.data?.stats?.hybridAdoptionRate}%)`
        );

        console.log('\n🎉 [공정 C-4] 모든 검증 시나리오 PASS!\n');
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
        if (prevDoc) {
            await SystemConfig.findOneAndUpdate(
                { key: SIG_POLICY_KEY },
                { value: prevDoc.value, updatedAt: prevDoc.updatedAt },
                { upsert: true }
            );
        } else {
            await SystemConfig.deleteOne({ key: SIG_POLICY_KEY });
        }
        server.close();
        await mongoose.disconnect();
    }
    process.exit(0);
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
