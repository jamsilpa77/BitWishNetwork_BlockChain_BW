/**
 * BitWishNetwork Quantum-Safe (PQC) Standard KDF Module
 * [공정 B-1] RFC 5869 HKDF-SHA256 도메인 분리 시드 파생 규격
 *
 * 근거 기술명세서: BW-SPEC-PQC-ARCH-021 (제3장)
 * - 임의의 SHA-256(prefix + seed) 대신 표준 Extract-then-Expand(HKDF-SHA256) 사용
 * - NIST FIPS 204 ML-DSA-65 내부 키 생성 시드(ξ) 규격인 32바이트(256비트) 출력 보장
 * - Node.js 환경: crypto.hkdfSync 사용
 * - 브라우저 환경: WebCrypto API(crypto.subtle) 사용 (crypto-browserify hkdfSync 미지원 대비)
 *
 * 주의:
 * - 본 모듈은 Track B 격리 PoC 기반 모듈이며, 기존 ECDSA_SECP256K1_V1 주소 파생 로직은 건드리지 않습니다.
 */

import { hkdfSync } from 'crypto';

export type PqcKdfAlgorithm = 'ML-DSA-65' | 'SECP256K1';
export type PqcKdfPurpose = 'USER_SIGNING_SEED' | 'VALIDATOR_SIGNING_SEED';

export const BITWISH_PQC_KDF_SALT_UTF8 = 'BitWishNetwork-PQC-KDF-Salt-v1';
export const BITWISH_PQC_KDF_INFO_PREFIX = 'BITWISH|V1|';
export const BITWISH_PQC_SEED_LENGTH_BYTES = 32;

/**
 * 도메인 분리 info 문자열 조립
 * 형식: BITWISH|V1|<ALGORITHM>|<PURPOSE>[|ACCT:<uint32>]
 */
export function buildPqcKdfInfo(
    algorithm: PqcKdfAlgorithm,
    purpose: PqcKdfPurpose,
    accountIndex?: number
): string {
    let info = `${BITWISH_PQC_KDF_INFO_PREFIX}${algorithm}|${purpose}`;
    if (accountIndex !== undefined) {
        if (!Number.isInteger(accountIndex) || accountIndex < 0) {
            throw new Error(`유효하지 않은 accountIndex입니다: ${accountIndex}`);
        }
        info += `|ACCT:${accountIndex}`;
    }
    return info;
}

/**
 * BIP-39 64바이트 시드(Hex 문자열 또는 Uint8Array/Buffer) 정규화 검증
 */
function normalizeSeed64(bip39Seed64: string | Uint8Array | Buffer): Buffer {
    const buf = typeof bip39Seed64 === 'string'
        ? Buffer.from(bip39Seed64.trim(), 'hex')
        : Buffer.from(bip39Seed64);

    if (buf.length !== 64) {
        throw new Error(`BIP-39 시드 길이는 반드시 64바이트여야 합니다. (현재: ${buf.length}바이트)`);
    }
    return buf;
}

/**
 * [Node.js / 백엔드 / 검증 노드 전용]
 * RFC 5869 HKDF-SHA256 기반 32바이트 도메인 분리 시드(ξ) 파생
 */
export function deriveDomainSeed32(
    bip39Seed64: string | Uint8Array | Buffer,
    algorithm: PqcKdfAlgorithm,
    purpose: PqcKdfPurpose,
    accountIndex?: number
): Buffer {
    const ikm = normalizeSeed64(bip39Seed64);
    const salt = Buffer.from(BITWISH_PQC_KDF_SALT_UTF8, 'utf8');
    const info = Buffer.from(buildPqcKdfInfo(algorithm, purpose, accountIndex), 'utf8');
    const derived = hkdfSync('sha256', ikm, salt, info, BITWISH_PQC_SEED_LENGTH_BYTES);
    return Buffer.from(derived);
}

/**
 * [브라우저 / 프론트엔드 전용]
 * WebCrypto API(crypto.subtle) 기반 RFC 5869 HKDF-SHA256 32바이트 시드 파생
 * - crypto-browserify@3.12.1의 hkdfSync 미지원 환경을 우회하고 동일한 테스트 벡터 출력 보장
 */
export async function deriveDomainSeed32WebCrypto(
    bip39Seed64: string | Uint8Array | Buffer,
    algorithm: PqcKdfAlgorithm,
    purpose: PqcKdfPurpose,
    accountIndex?: number
): Promise<Uint8Array> {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) {
        throw new Error('현재 환경에서 WebCrypto(crypto.subtle)를 사용할 수 없습니다.');
    }

    const ikm = normalizeSeed64(bip39Seed64);
    const encoder = new TextEncoder();
    const salt = encoder.encode(BITWISH_PQC_KDF_SALT_UTF8);
    const info = encoder.encode(buildPqcKdfInfo(algorithm, purpose, accountIndex));

    const baseKey = await subtle.importKey(
        'raw',
        new Uint8Array(ikm),
        { name: 'HKDF' },
        false,
        ['deriveBits']
    );

    const bits = await subtle.deriveBits(
        {
            name: 'HKDF',
            hash: 'SHA-256',
            salt,
            info
        },
        baseKey,
        BITWISH_PQC_SEED_LENGTH_BYTES * 8
    );

    return new Uint8Array(bits);
}
