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
