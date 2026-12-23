import path from 'path';
import dotenv from 'dotenv';
import crypto from 'crypto';
import http from 'http';
import mongoose from 'mongoose';
import express from 'express';
import rateLimit from 'express-rate-limit';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { ec: EC } = require('elliptic');
import jwt from 'jsonwebtoken';

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import User from '../models/User';
import userRoutes from '../routes/user';
import miningRoutes from '../routes/mining';
import { getJwtSecret } from '../utils/jwtSecret';
import { buildBindingProofPayload } from '../utils/signingVerifier';

const secp256k1 = new EC('secp256k1');

async function reqJson(baseUrl: string, method: string, urlPath: string, body?: any, headers?: Record<string, string>) {
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers: {
            'Content-Type': 'application/json',
            ...(headers || {})
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    const json: any = await res.json().catch(() => ({}));
    return { status: res.status, json };
}

async function main() {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/bitwish_mining';
    await mongoose.connect(mongoUri);

    const app = express();
    app.use(express.json());
    const authRateLimiter = rateLimit({
        windowMs: 60 * 1000,
        max: 30,
        standardHeaders: true,
        legacyHeaders: false,
        message: { success: false, errorCode: 'RATE_LIMIT_EXCEEDED', message: 'rate limited' }
    });
    app.use('/api/user/auth', authRateLimiter);
    app.use('/api/mining/verify-mnemonic', authRateLimiter);
    app.use('/api/user', userRoutes);
    app.use('/api/mining', miningRoutes);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const addr = server.address() as any;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    const randHex = crypto.randomBytes(20).toString('hex').toUpperCase();
    const testWallet = `BW${randHex}`;
    const testPassword = 'TestPassword1!';
    const salt = crypto.randomBytes(16).toString('hex');
    const hash = crypto.pbkdf2Sync(testPassword, salt, 100000, 64, 'sha512').toString('hex');
    const keyPair = secp256k1.genKeyPair();
    const pubKeyHex = keyPair.getPublic(true, 'hex');
    const proofPayload = buildBindingProofPayload(testWallet);
    const msgHash = crypto.createHash('sha256').update(proofPayload, 'utf8').digest('hex');
    const proofSig = keyPair.sign(msgHash, { canonical: true }).toDER('hex');
    const refCode = `BWSEC${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    try {
        // 1. Insert temporary legacy wallet (signingPublicKey: null)
        await User.create({
            walletAddress: testWallet,
            publicKey: testWallet,
            encryptedMnemonic: 'dummy-enc-mnemonic',
            secondPasswordHash: `${salt}:${hash}`,
            myReferralCode: refCode,
            ipAddress: '127.0.0.1',
            signingPublicKey: null
        });

        // 2. GET /api/user/status/:address must NOT leak sensitive fields
        const s1 = await reqJson(baseUrl, 'GET', `/api/user/status/${testWallet}`);
        const u = s1.json?.user || {};
        const forbidden = ['secondPasswordHash', 'encryptedMnemonic', 'otpSecret', 'otpTempSecret', 'kycApplication', 'ipAddress'];
        const leaked = forbidden.filter((k) => Object.prototype.hasOwnProperty.call(u, k));
        console.log(`[CHECK 1] status=${s1.status} leaked=${JSON.stringify(leaked)} hasSecondPassword=${u.hasSecondPassword}`);
        if (s1.status !== 200 || leaked.length > 0 || u.hasSecondPassword !== true) {
            throw new Error('CHECK 1 FAILED');
        }

        // 3. POST /api/user/auth/verify with secondPasswordHash only -> 400 SIGNATURE_REQUIRED
        const s2 = await reqJson(baseUrl, 'POST', '/api/user/auth/verify', {
            walletAddress: testWallet,
            secondPasswordHash: `${salt}:${hash}`
        });
        console.log(`[CHECK 2] auth/verify hash-only status=${s2.status} errorCode=${s2.json?.errorCode}`);
        if (s2.status !== 400 || s2.json?.errorCode !== 'SIGNATURE_REQUIRED') {
            throw new Error('CHECK 2 FAILED');
        }

        // 4a. bind-legacy-key with wrong password -> 401
        const s3a = await reqJson(baseUrl, 'POST', '/api/user/auth/bind-legacy-key', {
            walletAddress: testWallet,
            secondPassword: 'WrongPassword1!',
            signingPublicKey: pubKeyHex,
            proofSignature: proofSig
        });
        console.log(`[CHECK 3a] bind-legacy-key wrong pw status=${s3a.status}`);
        if (s3a.status !== 401) throw new Error('CHECK 3a FAILED');

        // 4b. bind-legacy-key with right password + valid ECDSA proofSignature -> 200 + token
        const s3b = await reqJson(baseUrl, 'POST', '/api/user/auth/bind-legacy-key', {
            walletAddress: testWallet,
            secondPassword: testPassword,
            signingPublicKey: pubKeyHex,
            proofSignature: proofSig
        });
        console.log(`[CHECK 3b] bind-legacy-key ok status=${s3b.status} hasToken=${Boolean(s3b.json?.token)}`);
        if (s3b.status !== 200 || !s3b.json?.token) throw new Error('CHECK 3b FAILED');
        const issuedToken: string = s3b.json.token;

        // 4c. bind-legacy-key second call -> 403 SIGNING_KEY_IMMUTABLE
        const s3c = await reqJson(baseUrl, 'POST', '/api/user/auth/bind-legacy-key', {
            walletAddress: testWallet,
            secondPassword: testPassword,
            signingPublicKey: pubKeyHex,
            proofSignature: proofSig
        });
        console.log(`[CHECK 3c] bind-legacy-key replay status=${s3c.status} errorCode=${s3c.json?.errorCode}`);
        if (s3c.status !== 403 || s3c.json?.errorCode !== 'SIGNING_KEY_IMMUTABLE') throw new Error('CHECK 3c FAILED');

        // 5. Verify JWT persistence against .env JWT_SECRET
        const decoded: any = jwt.verify(issuedToken, getJwtSecret());
        const s4 = await reqJson(baseUrl, 'GET', `/api/mining/status/${testWallet}`, undefined, {
            Authorization: `Bearer ${issuedToken}`
        });
        console.log(`[CHECK 4] jwt verify wallet match=${decoded.walletAddress === testWallet} mining/status=${s4.status}`);
        if (decoded.walletAddress !== testWallet || s4.status !== 200) throw new Error('CHECK 4 FAILED');

        // 6. Rate-limit on POST /api/mining/verify-mnemonic (31st+ call -> 429)
        let got429 = false;
        let hitAt = -1;
        for (let i = 1; i <= 32; i++) {
            const sr = await reqJson(baseUrl, 'POST', '/api/mining/verify-mnemonic', { mnemonic: 'invalid mnemonic' });
            if (sr.status === 429 && sr.json?.errorCode === 'RATE_LIMIT_EXCEEDED') {
                got429 = true;
                hitAt = i;
                break;
            }
        }
        console.log(`[CHECK 5] verify-mnemonic rate-limit 429=${got429} hitAt=${hitAt}`);
        if (!got429) throw new Error('CHECK 5 FAILED');

        console.log('ALL_PHASE5_SECURITY_CHECKS_PASSED');
    } finally {
        await User.deleteOne({ walletAddress: testWallet });
        await new Promise<void>((resolve) => server.close(() => resolve()));
        await mongoose.disconnect();
    }
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
