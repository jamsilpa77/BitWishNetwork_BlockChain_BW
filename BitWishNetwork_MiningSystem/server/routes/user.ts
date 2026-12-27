import express from 'express';
import crypto from 'crypto';
import Decimal from 'decimal.js';
import { userController } from '../controllers/UserController';
import User from '../models/User'; // [추가] 추천 코드 DB 저장을 위한 모델 임포트
import { Transaction } from '../models/Transaction';
import { getSigPolicy } from '../models/SystemConfig';
import {
    COMPRESSED_PUBKEY_REGEX,
    SignatureScheme,
    SignatureDowngradeError,
    assertNoDowngrade,
    buildBindingProofPayload,
    verifyPayloadSignature
} from '../utils/signingVerifier';
import { requireWalletAuth, signWalletJwt } from '../middleware/authWallet';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const ML_DSA65_PUBLIC_KEY_BYTES = 1952;
const ML_DSA65_SIGNATURE_BYTES = 3309;
const HEX_ONLY_REGEX = /^[0-9a-fA-F]+$/;

function buildPqcUpgradePayload(walletAddress: string, timestamp: number, pqcPublicKeyHex: string): string {
    const pubKeyHash = crypto.createHash('sha256').update(Buffer.from(pqcPublicKeyHex, 'hex')).digest('hex');
    return `BITWISH_UPGRADE_PQC:${walletAddress.trim().toUpperCase()}:${timestamp}:${pubKeyHash}`;
}

function verifyMlDsa65SignatureHex(payload: string, sigHex: string, pubKeyHex: string): boolean {
    try {
        if (!HEX_ONLY_REGEX.test(sigHex) || !HEX_ONLY_REGEX.test(pubKeyHex)) return false;
        if (pubKeyHex.length !== ML_DSA65_PUBLIC_KEY_BYTES * 2) return false;
        if (sigHex.length !== ML_DSA65_SIGNATURE_BYTES * 2) return false;
        const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest();
        return Boolean(
            ml_dsa65.verify(
                new Uint8Array(Buffer.from(sigHex, 'hex')),
                new Uint8Array(msgHash),
                new Uint8Array(Buffer.from(pubKeyHex, 'hex'))
            )
        );
    } catch {
        return false;
    }
}

Decimal.set({ precision: 50 });

const router = express.Router();

// 사용자 등록 (지갑 생성)
router.post('/register', (req, res) => userController.register(req, res));

// [공정 C-1] 공개 서명 정책 조회 (신규 지갑 HYBRID 전환 여부)
router.get('/sig-policy', async (_req, res) => {
    try {
        const policy = await getSigPolicy();
        return res.status(200).json({
            success: true,
            data: {
                newWalletRequireHybrid: Boolean(policy.newWalletRequireHybrid),
                stage: policy.stage || 'STAGE1_ECDSA',
                allowLegacyUpgrade: Boolean(policy.allowLegacyUpgrade)
            }
        });
    } catch (error) {
        console.error('[Sig Policy Error]:', error);
        return res.status(200).json({
            success: true,
            data: {
                newWalletRequireHybrid: false,
                allowLegacyUpgrade: true
            }
        });
    }
});

// 로그인 (지갑 복구/인증)
router.post('/login', (req, res) => userController.login(req, res));

// [공정 1 수복] 사용자 상태 및 50자리 사용 가능 잔액(availableBalance) 조회
router.get('/status/:walletAddress', (req, res) => userController.getUserStatus(req, res));

// [공정 2-20261213] 1회성 지갑 서명 인증 챌린지 저장소 (5분 TTL)
const authChallengeStore = new Map<string, { challenge: string; expiresAt: number }>();

/**
 * [공정 2-20261213] POST /api/user/auth/challenge
 * 지갑 소유권 서명 기반 JWT 발급용 1회성 난수 챌린지 발급
 */
router.post('/auth/challenge', async (req, res) => {
    try {
        const { walletAddress } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }

        const nonceHex = crypto.randomBytes(16).toString('hex');
        const challenge = `BITWISH_AUTH_CHALLENGE:${cleanAddress.toUpperCase()}:${nonceHex}`;
        authChallengeStore.set(cleanAddress.toLowerCase(), {
            challenge,
            expiresAt: Date.now() + 5 * 60 * 1000
        });

        return res.status(200).json({ success: true, challenge, expiresInSeconds: 300 });
    } catch (error) {
        console.error('[Auth Challenge Error]:', error);
        return res.status(500).json({ success: false, message: '인증 챌린지 생성 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 2-20261220] POST /api/user/auth/verify
 * 1회성 챌린지에 대한 ECDSA(secp256k1) 서명(signature) 검증 통과 시에만 JWT 세션 토큰 발급
 * (secondPasswordHash 단독 JWT 발급 취약 경로 전면 폐쇄)
 */
router.post('/auth/verify', async (req, res) => {
    try {
        const { walletAddress, signature, pqcSignature, sigScheme } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        if (!signature || typeof signature !== 'string') {
            return res.status(400).json({
                success: false,
                errorCode: 'SIGNATURE_REQUIRED',
                message: '지갑 ECDSA 서명(signature)이 필요합니다.'
            });
        }

        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }

        const entry = authChallengeStore.get(cleanAddress.toLowerCase());
        if (!entry || Date.now() > entry.expiresAt) {
            authChallengeStore.delete(cleanAddress.toLowerCase());
            return res.status(401).json({ success: false, errorCode: 'CHALLENGE_EXPIRED', message: '인증 챌린지가 만료되었거나 존재하지 않습니다.' });
        }
        if (!user.signingPublicKey) {
            return res.status(403).json({ success: false, errorCode: 'SIGNING_KEY_REQUIRED', message: '서명 공개키가 등록되지 않은 지갑입니다.' });
        }

        // [공정 B-4 & C-2] HYBRID/PQC 전환 지갑 이중 서명(AND) 및 다운그레이드 영구 차단
        const accountScheme: SignatureScheme = (user.sigScheme || 'ECDSA_SECP256K1_V1') as SignatureScheme;
        const hasPqcSig = typeof pqcSignature === 'string' && pqcSignature.trim().length > 0;
        const explicitScheme = (
            sigScheme === 'HYBRID_ECDSA_MLDSA65_V1' || sigScheme === 'MLDSA65_V1' || sigScheme === 'ECDSA_SECP256K1_V1'
                ? sigScheme
                : undefined
        ) as SignatureScheme | undefined;

        if (accountScheme === 'HYBRID_ECDSA_MLDSA65_V1' && !hasPqcSig && explicitScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
            return res.status(400).json({
                success: false,
                errorCode: 'PQC_SIGNATURE_REQUIRED',
                message: 'HYBRID 지갑 인증에는 ML-DSA-65 양자내성 서명(pqcSignature)이 필수입니다.'
            });
        }

        const requestedScheme: SignatureScheme = explicitScheme
            ? explicitScheme
            : (hasPqcSig ? 'HYBRID_ECDSA_MLDSA65_V1' : 'ECDSA_SECP256K1_V1');

        try {
            assertNoDowngrade(accountScheme, requestedScheme);
        } catch (err) {
            if (err instanceof SignatureDowngradeError) {
                return res.status(403).json({
                    success: false,
                    errorCode: 'SIG_SCHEME_DOWNGRADE_FORBIDDEN',
                    message: err.message
                });
            }
            throw err;
        }

        const isValid = verifyPayloadSignature(entry.challenge, signature.trim(), user.signingPublicKey);
        if (!isValid) {
            return res.status(accountScheme === 'HYBRID_ECDSA_MLDSA65_V1' ? 403 : 401).json({
                success: false,
                errorCode: 'INVALID_SIGNATURE',
                message: '지갑 ECDSA 서명 검증에 실패했습니다.'
            });
        }

        if (accountScheme === 'HYBRID_ECDSA_MLDSA65_V1') {
            if (!hasPqcSig) {
                return res.status(403).json({
                    success: false,
                    errorCode: 'SIG_SCHEME_DOWNGRADE_FORBIDDEN',
                    message: 'HYBRID 지갑은 ECDSA와 ML-DSA-65 이중 서명이 모두 필요합니다.'
                });
            }
            if (!user.pqcPublicKey || !verifyMlDsa65SignatureHex(entry.challenge, pqcSignature.trim(), user.pqcPublicKey)) {
                return res.status(403).json({
                    success: false,
                    errorCode: 'INVALID_PQC_SIGNATURE',
                    message: 'ML-DSA-65 양자내성 서명 검증에 실패했습니다.'
                });
            }
        }

        authChallengeStore.delete(cleanAddress.toLowerCase());
        user.lastLoginAt = new Date();
        await user.save();
        const token = signWalletJwt(user.walletAddress, 'USER');
        return res.status(200).json({ success: true, token, walletAddress: user.walletAddress, sigScheme: accountScheme });
    } catch (error) {
        console.error('[Auth Verify Error]:', error);
        return res.status(500).json({ success: false, message: '인증 검증 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 2-20261220 Rev 1.1] POST /api/user/auth/bind-legacy-key
 * signingPublicKey가 없는 구형 지갑의 1회성 공개키 영구 바인딩 및 JWT 발급
 * - 24단어 니모닉 원문은 절대 수신하지 않음 (제로-트러스트 유지)
 * - 서버가 저장된 salt로 PBKDF2(100,000, 64, sha512) 직접 대조 + ECDSA proofSignature 검증
 * - 이미 signingPublicKey가 등록된 지갑은 403 SIGNING_KEY_IMMUTABLE 차단
 */
router.post('/auth/bind-legacy-key', async (req, res) => {
    try {
        const { walletAddress, secondPassword, signingPublicKey, proofSignature } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        if (!secondPassword || typeof secondPassword !== 'string') {
            return res.status(400).json({ success: false, message: '기존 2차 비밀번호를 입력해 주십시오.' });
        }
        if (!signingPublicKey || typeof signingPublicKey !== 'string' || !COMPRESSED_PUBKEY_REGEX.test(signingPublicKey.trim())) {
            return res.status(400).json({ success: false, message: '유효한 ECDSA(secp256k1) 압축 공개키 형식이 아닙니다.' });
        }
        if (!proofSignature || typeof proofSignature !== 'string') {
            return res.status(400).json({ success: false, message: '공개키 소유권 증명 서명(proofSignature)이 필요합니다.' });
        }

        const cleanAddress = walletAddress.trim();
        const cleanPubKey = signingPublicKey.trim();
        const cleanSig = proofSignature.trim();

        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 금고 지갑에는 서명 공개키를 바인딩할 수 없습니다.' });
        }
        if (user.signingPublicKey && user.signingPublicKey.trim() !== '') {
            return res.status(403).json({
                success: false,
                errorCode: 'SIGNING_KEY_IMMUTABLE',
                message: '이미 서명 공개키가 영구 바인딩된 지갑입니다.'
            });
        }

        if (!user.secondPasswordHash || !user.secondPasswordHash.includes(':')) {
            return res.status(401).json({ success: false, message: '기존 2차 비밀번호 정보가 등록되어 있지 않습니다.' });
        }
        const [salt, storedHash] = user.secondPasswordHash.split(':');
        if (!salt || !storedHash) {
            return res.status(401).json({ success: false, message: '기존 2차 비밀번호 형식이 올바르지 않습니다.' });
        }
        const computedHash = crypto.pbkdf2Sync(secondPassword, salt, 100000, 64, 'sha512').toString('hex');
        if (computedHash !== storedHash) {
            return res.status(401).json({ success: false, message: '2차 비밀번호가 일치하지 않습니다.' });
        }

        const proofPayload = buildBindingProofPayload(cleanAddress);
        const isValidProof = verifyPayloadSignature(proofPayload, cleanSig, cleanPubKey);
        if (!isValidProof) {
            return res.status(403).json({
                success: false,
                errorCode: 'INVALID_BINDING_SIGNATURE',
                message: '공개키 소유권 증명 서명 검증에 실패했습니다.'
            });
        }

        user.signingPublicKey = cleanPubKey;
        if (typeof user.txNonce !== 'number') user.txNonce = 0;
        user.lastLoginAt = new Date();
        await user.save();

        const token = signWalletJwt(user.walletAddress, 'USER');
        console.log(`[Legacy Key Bind] 🔐 ${cleanAddress} 구형 지갑 ECDSA 서명 공개키 1회 바인딩 및 JWT 발급 완료`);
        return res.status(200).json({
            success: true,
            token,
            walletAddress: user.walletAddress,
            signingPublicKey: cleanPubKey,
            txNonce: user.txNonce ?? 0
        });
    } catch (error) {
        console.error('[Legacy Key Bind Error]:', error);
        return res.status(500).json({ success: false, message: '구형 지갑 공개키 바인딩 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 3-2 & 공정 1 정합] POST /api/user/testnet/faucet
 * 테스트넷 전용 100 Test-BW 부족분 보충형 Faucet API (메인넷 실자산과 100% 격리)
 * - 현재 잔액이 100 미만일 때만 부족분을 보충하여 100.00000000 Test-BW로 채움
 * - 이미 100 이상 보유 시 역감소/덮어쓰기 차단 및 안내 반환
 * - 보충 내역을 Transaction 컬렉션(type: 'FAUCET', network: 'TESTNET')에 영구 기록
 */
router.post('/testnet/faucet', requireWalletAuth, async (req, res) => {
    const startTime = Date.now();
    try {
        const { walletAddress } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }

        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 금고 지갑에는 Faucet을 사용할 수 없습니다.' });
        }

        const TARGET_TESTNET_DEC = new Decimal('100');
        const TARGET_TESTNET_BALANCE = TARGET_TESTNET_DEC.toFixed(50);
        const currentTestnetDec = new Decimal(user.testnetAvailableBalance || '0');

        // 방식 A (부족분 보충형): 이미 100 Test-BW 이상 보유 시 역감소/덮어쓰기 원천 차단
        if (currentTestnetDec.gte(TARGET_TESTNET_DEC)) {
            return res.status(400).json({
                success: false,
                errorCode: 'TESTNET_BALANCE_SUFFICIENT',
                message: `이미 테스트넷 가용 금액이 100 Test-BW 이상입니다. (현재 보유: ${currentTestnetDec.toFixed(8)} Test-BW)`,
                testnetAvailableBalance: currentTestnetDec.toFixed(50)
            });
        }

        const refillDec = TARGET_TESTNET_DEC.minus(currentTestnetDec);
        const refillStr = refillDec.toFixed(50);
        const zeroFeeStr = '0.00000000000000000000000000000000000000000000000000';
        const txHash = '0x' + crypto.randomBytes(32).toString('hex');
        const now = new Date();
        const executionTimeMs = Math.max(1, Date.now() - startTime);

        user.testnetAvailableBalance = TARGET_TESTNET_BALANCE;
        await user.save();

        await Transaction.create({
            txHash,
            senderAddress: 'BITWISH_TESTNET_FAUCET',
            recipientAddress: user.walletAddress.trim(),
            amount: parseFloat(refillDec.toFixed(8)),
            amountStr: refillStr,
            fee: 0,
            feeStr: zeroFeeStr,
            executionTimeMs,
            type: 'FAUCET',
            network: 'TESTNET',
            status: 'SUCCESS',
            isFeeSplit: false,
            timestamp: now
        });

        console.log(`[Testnet Faucet] 🧪 ${cleanAddress} 부족분 +${refillDec.toFixed(8)} Test-BW 보충 완료 (잔액: 100.00000000 Test-BW, txHash=${txHash})`);

        return res.status(200).json({
            success: true,
            message: `✅ ${refillDec.toFixed(8)} Test-BW가 보충되었습니다. (현재 잔액: 100.00000000 Test-BW)`,
            refilledAmount: refillStr,
            txHash,
            testnetAvailableBalance: TARGET_TESTNET_BALANCE
        });
    } catch (error: any) {
        console.error('[Testnet Faucet Error]:', error);
        return res.status(500).json({ success: false, message: '테스트넷 Faucet 충전 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 2] POST /api/user/signing-key
 * 기존/신규 지갑의 ECDSA(secp256k1) 압축 공개키(signingPublicKey) 1회성 안전 바인딩 API
 * - proofSignature 소유권 증명 검증 필수
 * - 이미 다른 signingPublicKey가 등록된 지갑은 덮어쓰기 403 차단
 */
router.post('/signing-key', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress, signingPublicKey, proofSignature } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        if (!signingPublicKey || typeof signingPublicKey !== 'string' || !COMPRESSED_PUBKEY_REGEX.test(signingPublicKey.trim())) {
            return res.status(400).json({ success: false, message: '유효한 ECDSA(secp256k1) 압축 공개키 형식이 아닙니다.' });
        }
        if (!proofSignature || typeof proofSignature !== 'string') {
            return res.status(400).json({ success: false, message: '공개키 소유권 증명 서명(proofSignature)이 필요합니다.' });
        }

        const cleanAddress = walletAddress.trim();
        const cleanPubKey = signingPublicKey.trim();
        const cleanSig = proofSignature.trim();

        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 금고 지갑에는 서명 공개키를 바인딩할 수 없습니다.' });
        }

        const proofPayload = buildBindingProofPayload(cleanAddress);
        const isValidProof = verifyPayloadSignature(proofPayload, cleanSig, cleanPubKey);
        if (!isValidProof) {
            return res.status(403).json({
                success: false,
                errorCode: 'INVALID_BINDING_SIGNATURE',
                message: '공개키 소유권 증명 서명 검증에 실패했습니다.'
            });
        }

        if (user.signingPublicKey && user.signingPublicKey.trim() !== '') {
            if (user.signingPublicKey.toLowerCase() === cleanPubKey.toLowerCase()) {
                return res.status(200).json({
                    success: true,
                    alreadyBound: true,
                    signingPublicKey: user.signingPublicKey,
                    txNonce: user.txNonce ?? 0,
                    message: '이미 동일한 서명 공개키가 등록되어 있습니다.'
                });
            }
            return res.status(403).json({
                success: false,
                errorCode: 'SIGNING_KEY_IMMUTABLE',
                message: '이미 다른 서명 공개키가 영구 바인딩되어 있어 변경할 수 없습니다.'
            });
        }

        user.signingPublicKey = cleanPubKey;
        if (typeof user.txNonce !== 'number') user.txNonce = 0;
        await user.save();

        console.log(`[Signing Key] 🔐 ${cleanAddress} ECDSA(secp256k1) 서명 공개키 바인딩 완료`);
        return res.status(200).json({
            success: true,
            signingPublicKey: cleanPubKey,
            txNonce: user.txNonce ?? 0,
            message: '지갑 ECDSA(secp256k1) 서명 공개키가 안전하게 바인딩되었습니다.'
        });
    } catch (error: any) {
        console.error('[Signing Key Bind Error]:', error);
        return res.status(500).json({ success: false, message: '서명 공개키 바인딩 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 B-4] POST /api/user/upgrade-pqc-key
 * 기존 ECDSA_ONLY 지갑의 무중단 HYBRID(ECDSA + ML-DSA-65) 1회성 업그레이드 API (테스트넷 PoC)
 * - 기존 ECDSA 서명 AND 신규 ML-DSA-65 소유권 서명 동시 검증 통과 시에만 영구 바인딩
 * - 이미 pqcPublicKey가 등록된 지갑은 덮어쓰기 403 PQC_KEY_IMMUTABLE 차단
 */
router.post('/upgrade-pqc-key', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress, signature, pqcPublicKey, pqcProofSignature, timestamp } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        if (!signature || typeof signature !== 'string') {
            return res.status(400).json({ success: false, errorCode: 'SIGNATURE_REQUIRED', message: '기존 ECDSA 서명(signature)이 필요합니다.' });
        }
        if (!pqcPublicKey || typeof pqcPublicKey !== 'string' || !HEX_ONLY_REGEX.test(pqcPublicKey.trim()) || pqcPublicKey.trim().length !== ML_DSA65_PUBLIC_KEY_BYTES * 2) {
            return res.status(400).json({ success: false, errorCode: 'INVALID_PQC_PUBLIC_KEY', message: '유효한 ML-DSA-65 공개키(1952B Hex) 형식이 아닙니다.' });
        }
        if (!pqcProofSignature || typeof pqcProofSignature !== 'string' || !HEX_ONLY_REGEX.test(pqcProofSignature.trim()) || pqcProofSignature.trim().length !== ML_DSA65_SIGNATURE_BYTES * 2) {
            return res.status(400).json({ success: false, errorCode: 'INVALID_PQC_SIGNATURE_FORMAT', message: '유효한 ML-DSA-65 소유권 서명(3309B Hex) 형식이 아닙니다.' });
        }
        const parsedTs = Number(timestamp);
        if (!Number.isFinite(parsedTs) || Math.abs(Date.now() - parsedTs) > 5 * 60 * 1000) {
            return res.status(400).json({ success: false, errorCode: 'SIGNATURE_EXPIRED', message: '업그레이드 서명 유효 시간(5분)이 만료되었습니다.' });
        }

        const cleanAddress = walletAddress.trim();
        const cleanEcdsaSig = signature.trim();
        const cleanPqcPubKey = pqcPublicKey.trim().toLowerCase();
        const cleanPqcSig = pqcProofSignature.trim().toLowerCase();

        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 금고 지갑은 PQC 업그레이드 대상이 아닙니다.' });
        }
        if (user.pqcPublicKey && user.pqcPublicKey.trim() !== '') {
            return res.status(403).json({
                success: false,
                errorCode: 'PQC_KEY_IMMUTABLE',
                message: '이미 ML-DSA-65 공개키가 영구 바인딩되어 있어 덮어쓸 수 없습니다.'
            });
        }
        if (!user.signingPublicKey || user.signingPublicKey.trim() === '') {
            return res.status(403).json({
                success: false,
                errorCode: 'SIGNING_KEY_REQUIRED',
                message: '기존 ECDSA 서명 공개키가 등록되지 않은 지갑입니다.'
            });
        }

        const upgradePayload = buildPqcUpgradePayload(cleanAddress, parsedTs, cleanPqcPubKey);

        // 1) 기존 ECDSA(secp256k1) 서명 검증
        const isEcdsaValid = verifyPayloadSignature(upgradePayload, cleanEcdsaSig, user.signingPublicKey);
        if (!isEcdsaValid) {
            return res.status(403).json({
                success: false,
                errorCode: 'INVALID_SIGNATURE',
                message: '기존 ECDSA 서명 검증에 실패했습니다.'
            });
        }

        // 2) 신규 ML-DSA-65 소유권 서명 검증
        const isPqcValid = verifyMlDsa65SignatureHex(upgradePayload, cleanPqcSig, cleanPqcPubKey);
        if (!isPqcValid) {
            return res.status(403).json({
                success: false,
                errorCode: 'INVALID_PQC_SIGNATURE',
                message: 'ML-DSA-65 소유권 서명 검증에 실패했습니다.'
            });
        }

        user.pqcPublicKey = cleanPqcPubKey;
        user.sigScheme = 'HYBRID_ECDSA_MLDSA65_V1';
        user.pqcKeyBoundAt = new Date();
        await user.save();

        console.log(`[PQC Upgrade] 🛡️ ${cleanAddress} → HYBRID_ECDSA_MLDSA65_V1 영구 전환 완료`);
        return res.status(200).json({
            success: true,
            walletAddress: user.walletAddress,
            sigScheme: user.sigScheme,
            pqcPublicKey: user.pqcPublicKey,
            pqcKeyBoundAt: user.pqcKeyBoundAt,
            message: '지갑이 HYBRID(ECDSA + ML-DSA-65) 양자내성 서명 체계로 안전하게 전환되었습니다.'
        });
    } catch (error) {
        console.error('[PQC Upgrade Error]:', error);
        return res.status(500).json({ success: false, message: 'PQC 키 업그레이드 중 오류가 발생했습니다.' });
    }
});

/**
 * POST /api/user/code
 * 추천인 코드를 서버 DB(User 컬렉션)에 영구 저장 (Step 2 작업)
 */
router.post('/code', requireWalletAuth, async (req, res) => {
    const { walletAddress, myReferralCode } = req.body;
    try {
        console.log(`[User] Syncing referral code for ${walletAddress}: ${myReferralCode}`);

        const updateResult = await User.findOneAndUpdate(
            { walletAddress: walletAddress },
            { $set: { myReferralCode: myReferralCode } },
            { new: true }
        );

        if (!updateResult) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        return res.json({ success: true, message: 'Referral code synced to server' });
    } catch (error) {
        console.error('[User] Code sync failure:', error);
        return res.status(500).json({ success: false, message: 'Server sync error' });
    }
});

// 추천인 코드 검증
router.get('/referral/:code', (req, res) => userController.checkReferralCode(req, res));

/**
 * [공정 1-20261215B] POST /api/user/reset-second-password
 * 24단어 니모닉 제로-트러스트 ECDSA(secp256k1) 소유권 서명 검증 후 2차 비밀번호 안전 재발급
 * - 니모닉 원문은 절대 서버로 전송되지 않음
 */
router.post('/reset-second-password', async (req, res) => {
    try {
        const { walletAddress, newSecondPasswordHash, signature, signingPublicKey, timestamp } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }
        if (!newSecondPasswordHash || typeof newSecondPasswordHash !== 'string' || !newSecondPasswordHash.includes(':')) {
            return res.status(400).json({ success: false, message: '유효한 새 2차 비밀번호 해시 형식이 아닙니다.' });
        }
        if (!signature || typeof signature !== 'string') {
            return res.status(400).json({ success: false, message: '24단어 니모닉 기반 전자서명이 필요합니다.' });
        }
        const parsedTs = Number(timestamp);
        if (!Number.isFinite(parsedTs) || Math.abs(Date.now() - parsedTs) > 5 * 60 * 1000) {
            return res.status(400).json({ success: false, message: '서명 요청 시각이 만료되었습니다. 다시 시도해 주십시오.' });
        }

        const cleanAddress = walletAddress.trim();
        const cleanHash = newSecondPasswordHash.trim();
        const cleanSig = signature.trim();

        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 지갑은 재설정할 수 없습니다.' });
        }

        let verifyPubKey = user.signingPublicKey || '';
        if (verifyPubKey) {
            if (signingPublicKey && typeof signingPublicKey === 'string' && signingPublicKey.trim().toLowerCase() !== verifyPubKey.toLowerCase()) {
                return res.status(403).json({ success: false, message: '지갑에 등록된 서명 공개키와 일치하지 않습니다.' });
            }
        } else {
            if (!signingPublicKey || typeof signingPublicKey !== 'string' || !COMPRESSED_PUBKEY_REGEX.test(signingPublicKey.trim())) {
                return res.status(400).json({ success: false, message: '유효한 ECDSA(secp256k1) 서명 공개키가 필요합니다.' });
            }
            verifyPubKey = signingPublicKey.trim();
        }

        const payload = `BITWISH_RESET_2ND_PW:${cleanAddress.toUpperCase()}:${parsedTs}:${cleanHash}`;
        if (!verifyPayloadSignature(payload, cleanSig, verifyPubKey)) {
            return res.status(403).json({ success: false, message: '24단어 니모닉 전자서명 검증에 실패했습니다.' });
        }

        user.secondPasswordHash = cleanHash;
        if (!user.signingPublicKey) {
            user.signingPublicKey = verifyPubKey;
        }
        await user.save();

        const token = signWalletJwt(user.walletAddress, 'USER');
        console.log(`[User] 🔑 ${user.walletAddress} 24단어 ECDSA 검증 통과 및 2차 비밀번호 재발급 완료`);

        return res.status(200).json({
            success: true,
            token,
            message: '2차 비밀번호가 안전하게 재발급되었습니다.'
        });
    } catch (error: any) {
        console.error('[Reset Second Password Error]:', error);
        return res.status(500).json({ success: false, message: '2차 비밀번호 재발급 중 오류가 발생했습니다.' });
    }
});

export default router;
