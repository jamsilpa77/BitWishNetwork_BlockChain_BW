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

const secp256k1 = new EC('secp256k1');

export interface ISigningKeyPair {
    signingPrivateKey: string; // 64자 Hex (브라우저 메모리 전용, 절대 외부 전송 금지)
    signingPublicKey: string;  // 66자 압축 공개키 Hex (02/03 시작)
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
     * 공개키 바인딩용 소유권 증명 서명 생성
     */
    public signBindingProof(walletAddress: string, signingPrivateKeyHex: string): string {
        return this.signPayload(this.buildBindingProofPayload(walletAddress), signingPrivateKeyHex);
    }
}

export const signingService = new SigningService();
