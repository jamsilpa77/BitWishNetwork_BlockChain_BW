/**
 * BitWishNetwork Mining System
 * [공정 2] 서버 측 ECDSA(secp256k1) 전자서명 검증 유틸리티
 *
 * - 클라이언트 SigningService와 100% 동일한 정규화 페이로드 및 SHA-256 + secp256k1 DER 서명 규격
 * - 서버 관리자조차 유저의 개인키 없이는 서명을 위조할 수 없는 암호학적 소유권 검증 수행
 */

import crypto from 'crypto';
// @ts-ignore - elliptic v6.6.1 내장 모듈 (별도 @types/elliptic 미설치 환경 호환)
import { ec as EC } from 'elliptic';

const secp256k1 = new EC('secp256k1');

export const COMPRESSED_PUBKEY_REGEX = /^(02|03)[0-9a-fA-F]{64}$/;

// [공정 B-2] 양자내성암호(PQC) 전환용 서명 알고리즘 버전 및 단방향 서열 상수
export type SignatureScheme =
    | 'ECDSA_SECP256K1_V1'
    | 'HYBRID_ECDSA_MLDSA65_V1'
    | 'MLDSA65_V1';

export const SIG_SCHEME_RANK: Record<SignatureScheme, number> = {
    ECDSA_SECP256K1_V1: 1,
    HYBRID_ECDSA_MLDSA65_V1: 2,
    MLDSA65_V1: 3
};

export class SignatureDowngradeError extends Error {
    public readonly code = 'SIG_SCHEME_DOWNGRADE_FORBIDDEN';
    public readonly statusCode = 403;

    constructor(accountScheme: SignatureScheme, requestScheme: SignatureScheme) {
        super(`서명 알고리즘 다운그레이드가 금지됩니다. (등록: ${accountScheme}, 요청: ${requestScheme})`);
        this.name = 'SignatureDowngradeError';
    }
}

/**
 * [공정 B-2] 계정 등록 서명 방식 대비 낮은 서열의 서명 요청을 영구 차단
 */
export function assertNoDowngrade(
    accountScheme: SignatureScheme = 'ECDSA_SECP256K1_V1',
    requestScheme: SignatureScheme = 'ECDSA_SECP256K1_V1'
): void {
    const accountRank = SIG_SCHEME_RANK[accountScheme];
    const requestRank = SIG_SCHEME_RANK[requestScheme];
    if (accountRank === undefined || requestRank === undefined) {
        throw new Error(`유효하지 않은 서명 알고리즘입니다. (account=${accountScheme}, request=${requestScheme})`);
    }
    if (requestRank < accountRank) {
        throw new SignatureDowngradeError(accountScheme, requestScheme);
    }
}

/**
 * [공정 B-2] 대용량 PQC 서명(3.3KB)을 블록 헤더/머클 루트에서 분리하기 위한 Witness 해시 산출
 * SHA-256(ecdsaSigBytes || mlDsa65SigBytes)
 */
export function computeWitnessDigest(ecdsaSigHex: string, mlDsa65SigHex?: string | null): string {
    const ecdsaBuf = Buffer.from(String(ecdsaSigHex || '').trim(), 'hex');
    const pqcBuf = mlDsa65SigHex ? Buffer.from(String(mlDsa65SigHex).trim(), 'hex') : Buffer.alloc(0);
    return crypto.createHash('sha256').update(Buffer.concat([ecdsaBuf, pqcBuf])).digest('hex');
}

export interface ICanonicalTransferPayload {
    senderAddress: string;
    recipientAddress: string;
    amountFixed50: string;
    feeFixed50: string;
    network: 'MAINNET' | 'TESTNET';
    nonce: number;
    timestamp: number;
}

/**
 * 송금 트랜잭션 정규화(Canonical) 서명 페이로드 조립
 */
export function buildCanonicalTransferPayload(params: ICanonicalTransferPayload): string {
    const cleanSender = String(params.senderAddress || '').trim().toUpperCase();
    const cleanRecipient = String(params.recipientAddress || '').trim().toUpperCase();
    return `${cleanSender}|${cleanRecipient}|${params.amountFixed50}|${params.feeFixed50}|${params.network}|${params.nonce}|${params.timestamp}`;
}

/**
 * 공개키 바인딩 소유권 증명 페이로드 조립 (기존 유저 1회성 마이그레이션용)
 */
export function buildBindingProofPayload(walletAddress: string): string {
    return `BITWISH_BIND_KEY:${String(walletAddress || '').trim().toUpperCase()}`;
}

/**
 * SHA-256(payload)에 대한 ECDSA secp256k1 DER 서명(Hex) 수학적 검증
 */
export function verifyPayloadSignature(
    payload: string,
    signatureHex: string,
    signingPublicKeyHex: string
): boolean {
    try {
        if (!payload || !signatureHex || !signingPublicKeyHex) return false;
        const cleanPub = signingPublicKeyHex.trim();
        const cleanSig = signatureHex.trim();
        if (!COMPRESSED_PUBKEY_REGEX.test(cleanPub)) return false;
        if (!/^[0-9a-fA-F]+$/.test(cleanSig)) return false;

        const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
        const key = secp256k1.keyFromPublic(cleanPub, 'hex');
        return Boolean(key.verify(msgHash, cleanSig));
    } catch {
        return false;
    }
}
