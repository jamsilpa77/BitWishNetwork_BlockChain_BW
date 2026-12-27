/**
 * BitWishNetwork Mining System
 * [공정 2] 클라이언트 전용 ECDSA(secp256k1) 비대칭 전자서명 서비스
 *
 * - 니모닉(24단어)을 브라우저 메모리 내에서만 복호화하여 개인키를 결정론적으로 파생
 * - 서버로 개인키/니모닉/2차 비밀번호는 절대 전송하지 않고, 서명(signature)과 압축 공개키(signingPublicKey)만 전송
 * - 서버 server/utils/signingVerifier.ts 와 100% 동일한 SHA-256 + secp256k1 DER 규격
 */

import * as bip39 from 'bip39';
import crypto from 'crypto';
// @ts-ignore - elliptic v6.6.1 내장 모듈 (webpack 브라우저 번들 호환)
import { ec as EC } from 'elliptic';
// @ts-ignore - @noble/post-quantum ESM 서브경로 타입 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const secp256k1 = new EC('secp256k1');

const PQC_KDF_SALT_UTF8 = 'BitWishNetwork-PQC-KDF-Salt-v1';
const PQC_KDF_INFO_USER_MLDSA65 = 'BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED';
const PQC_SEED_LENGTH_BYTES = 32;

export interface ISigningKeyPair {
    signingPrivateKey: string; // 64자 Hex (브라우저 메모리 전용, 절대 외부 전송 금지)
    signingPublicKey: string;  // 66자 압축 공개키 Hex (02/03 시작)
}

export interface IHybridSigningKeyPair extends ISigningKeyPair {
    pqcPublicKey: string;      // 3904자 Hex (ML-DSA-65 1952B 공개키)
    pqcSecretKey: Uint8Array;  // 4032B (브라우저 메모리 전용, 절대 외부 전송 금지)
    sigScheme: 'HYBRID_ECDSA_MLDSA65_V1';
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
 * RFC 5869 HKDF-SHA256 기반 32바이트 도메인 분리 시드(ξ) 파생 (브라우저 WebCrypto 호환)
 * - BitWishNetwork_BlockChain/src/core/pqcKdf.ts 와 1비트도 틀리지 않는 동일 규격
 */
async function deriveMlDsa65Seed32(bip39Seed64: Uint8Array): Promise<Uint8Array> {
    if (bip39Seed64.length !== 64) {
        throw new Error(`BIP-39 시드 길이는 반드시 64바이트여야 합니다. (현재: ${bip39Seed64.length}바이트)`);
    }
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
        throw new Error('현재 브라우저 환경에서 WebCrypto(crypto.subtle) HKDF를 사용할 수 없습니다.');
    }
    const encoder = new TextEncoder();
    const baseKey = await subtle.importKey(
        'raw',
        new Uint8Array(bip39Seed64),
        { name: 'HKDF' },
        false,
        ['deriveBits']
    );
    const bits = await subtle.deriveBits(
        {
            name: 'HKDF',
            hash: 'SHA-256',
            salt: encoder.encode(PQC_KDF_SALT_UTF8),
            info: encoder.encode(PQC_KDF_INFO_USER_MLDSA65)
        },
        baseKey,
        PQC_SEED_LENGTH_BYTES * 8
    );
    return new Uint8Array(bits);
}

class SigningService {
    /**
     * 24단어 니모닉에서 결정론적 ECDSA secp256k1 서명 키쌍 파생
     * (기존 BW + 40자리 16진수 지갑 주소 생성 방식과 완전 독립 · 하위 호환 100%)
     */
    public async deriveKeyPairFromMnemonic(mnemonicPhrase: string): Promise<ISigningKeyPair> {
        const cleanPhrase = String(mnemonicPhrase || '').trim().replace(/\s+/g, ' ');
        if (!cleanPhrase) {
            throw new Error('복호화된 니모닉 구문이 비어 있습니다.');
        }

        const seed = await bip39.mnemonicToSeed(cleanPhrase);
        const seedHex = seed.toString('hex');
        const signingPrivateKey = crypto
            .createHash('sha256')
            .update(`BITWISH_SECP256K1_SIGNING_V1:${seedHex}`)
            .digest('hex');

        const keyPair = secp256k1.keyFromPrivate(signingPrivateKey, 'hex');
        const signingPublicKey = keyPair.getPublic(true, 'hex');

        return {
            signingPrivateKey,
            signingPublicKey
        };
    }

    /**
     * [공정 C-1] 24단어 니모닉에서 ECDSA + ML-DSA-65(HKDF-SHA256) 하이브리드 키쌍 동시 파생
     * - info: BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED
     */
    public async deriveHybridKeyPairFromMnemonic(mnemonicPhrase: string): Promise<IHybridSigningKeyPair> {
        const cleanPhrase = String(mnemonicPhrase || '').trim().replace(/\s+/g, ' ');
        if (!cleanPhrase) {
            throw new Error('복호화된 니모닉 구문이 비어 있습니다.');
        }

        const seed = await bip39.mnemonicToSeed(cleanPhrase);
        const seedHex = seed.toString('hex');

        // 1) 기존 ECDSA(secp256k1) 키쌍 파생
        const signingPrivateKey = crypto
            .createHash('sha256')
            .update(`BITWISH_SECP256K1_SIGNING_V1:${seedHex}`)
            .digest('hex');
        const ecdsaPair = secp256k1.keyFromPrivate(signingPrivateKey, 'hex');
        const signingPublicKey = ecdsaPair.getPublic(true, 'hex');

        // 2) 표준 HKDF-SHA256으로 32B 시드 파생 후 ML-DSA-65 키쌍 생성
        const pqcSeed32 = await deriveMlDsa65Seed32(new Uint8Array(seed));
        const pqcPair = ml_dsa65.keygen(pqcSeed32);
        const pqcPublicKey = Buffer.from(pqcPair.publicKey).toString('hex');

        return {
            signingPrivateKey,
            signingPublicKey,
            pqcPublicKey,
            pqcSecretKey: pqcPair.secretKey,
            sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'
        };
    }

    /**
     * 서버 검증기와 100% 동일한 송금 정규화 페이로드 생성
     */
    public buildCanonicalTransferPayload(params: ICanonicalTransferPayload): string {
        const cleanSender = String(params.senderAddress || '').trim().toUpperCase();
        const cleanRecipient = String(params.recipientAddress || '').trim().toUpperCase();
        return `${cleanSender}|${cleanRecipient}|${params.amountFixed50}|${params.feeFixed50}|${params.network}|${params.nonce}|${params.timestamp}`;
    }

    /**
     * 기존 가입 유저 1회성 공개키 바인딩 소유권 증명 페이로드 생성
     */
    public buildBindingProofPayload(walletAddress: string): string {
        return `BITWISH_BIND_KEY:${String(walletAddress || '').trim().toUpperCase()}`;
    }

    /**
     * SHA-256(payload)에 대한 ECDSA secp256k1 DER 서명(Hex) 생성
     */
    public signPayload(payload: string, signingPrivateKeyHex: string): string {
        const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');
        const keyPair = secp256k1.keyFromPrivate(signingPrivateKeyHex, 'hex');
        const signature = keyPair.sign(msgHash, { canonical: true });
        return signature.toDER('hex');
    }

    /**
     * [공정 C-1] SHA-256(payload)에 대한 ML-DSA-65 양자내성 서명(Hex) 생성
     */
    public signPqcPayload(payload: string, pqcSecretKey: Uint8Array): string {
        const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest();
        const signature = ml_dsa65.sign(new Uint8Array(msgHash), pqcSecretKey);
        return Buffer.from(signature).toString('hex');
    }

    /**
     * 공개키 바인딩용 ECDSA 소유권 증명 서명 생성
     */
    public signBindingProof(walletAddress: string, signingPrivateKeyHex: string): string {
        return this.signPayload(this.buildBindingProofPayload(walletAddress), signingPrivateKeyHex);
    }

    /**
     * [공정 C-1] 공개키 바인딩용 ML-DSA-65 소유권 증명 서명 생성
     */
    public signPqcBindingProof(walletAddress: string, pqcSecretKey: Uint8Array): string {
        return this.signPqcPayload(this.buildBindingProofPayload(walletAddress), pqcSecretKey);
    }
}

export const signingService = new SigningService();
