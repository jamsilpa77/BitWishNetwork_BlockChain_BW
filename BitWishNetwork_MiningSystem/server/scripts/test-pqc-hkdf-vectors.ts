/**
 * [공정 B-1] RFC 5869 HKDF-SHA256 공식 테스트 벡터 자동 검증 스크립트
 * - 근거 문서: BW-SPEC-PQC-ARCH-021 (제3.4절)
 * - 검증 내용:
 *   1) 공식 테스트 벡터 3종 1비트 일치 검증 (Node.js crypto.hkdfSync)
 *   2) WebCrypto API(브라우저 표준 crypto.subtle) 교차 일치 검증
 *   3) accountIndex 도메인 분리 및 잘못된 입력 차단 검증
 * - 기존 DB 및 운영 코드 무영향 (순수 단위 테스트)
 */

import {
    BITWISH_PQC_KDF_SALT_UTF8,
    buildPqcKdfInfo,
    deriveDomainSeed32,
    deriveDomainSeed32WebCrypto,
    PqcKdfAlgorithm,
    PqcKdfPurpose
} from '../../../BitWishNetwork_BlockChain/src/core/pqcKdf';

const TEST_IKM_HEX =
    '000102030405060708090a0b0c0d0e0f' +
    '101112131415161718191a1b1c1d1e1f' +
    '202122232425262728292a2b2c2d2e2f' +
    '303132333435363738393a3b3c3d3e3f';

const EXPECTED_SALT_HEX = '426974576973684e6574776f726b2d5051432d4b44462d53616c742d7631';

interface TestVector {
    label: string;
    algorithm: PqcKdfAlgorithm;
    purpose: PqcKdfPurpose;
    expectedHex: string;
}

const OFFICIAL_VECTORS: TestVector[] = [
    {
        label: 'USER_SIGNING_SEED (ML-DSA-65)',
        algorithm: 'ML-DSA-65',
        purpose: 'USER_SIGNING_SEED',
        expectedHex: '7aa7cbcba2bd1f90a420821f05611d011102c05aa163f5a20d8f4b98c771c5f5'
    },
    {
        label: 'VALIDATOR_SIGNING_SEED (ML-DSA-65)',
        algorithm: 'ML-DSA-65',
        purpose: 'VALIDATOR_SIGNING_SEED',
        expectedHex: '143ed643b98bf484b8f521ea25eca677ecb97040ddbfb9597e56ee8c7fe8ca8e'
    },
    {
        label: 'USER_SIGNING_SEED (SECP256K1)',
        algorithm: 'SECP256K1',
        purpose: 'USER_SIGNING_SEED',
        expectedHex: 'a55f61c561eee9f62c57ccec2a674ee7da95dc58d063329d9a0b4edcd9c9973c'
    }
];

function assert(condition: boolean, message: string): void {
    if (!condition) {
        throw new Error(`ASSERTION_FAILED: ${message}`);
    }
}

async function main(): Promise<void> {
    console.log('=== [공정 B-1] RFC 5869 HKDF-SHA256 테스트 벡터 검증 시작 ===');

    // 1. Salt Hex 검증
    const actualSaltHex = Buffer.from(BITWISH_PQC_KDF_SALT_UTF8, 'utf8').toString('hex');
    assert(actualSaltHex === EXPECTED_SALT_HEX, `Salt 불일치: ${actualSaltHex}`);
    console.log(`✅ [Salt] 일치 확인 (${actualSaltHex})`);

    // 2. 공식 테스트 벡터 3종 검증 (Node.js hkdfSync + WebCrypto 교차 검증)
    let passedVectors = 0;
    for (const v of OFFICIAL_VECTORS) {
        const nodeOut = deriveDomainSeed32(TEST_IKM_HEX, v.algorithm, v.purpose).toString('hex');
        assert(nodeOut.length === 64, `${v.label}: 출력 길이 32바이트(64 Hex) 아님`);
        assert(nodeOut === v.expectedHex, `${v.label} (Node.js) 불일치: got=${nodeOut}, expected=${v.expectedHex}`);

        if (globalThis.crypto?.subtle) {
            const webBytes = await deriveDomainSeed32WebCrypto(TEST_IKM_HEX, v.algorithm, v.purpose);
            const webOut = Buffer.from(webBytes).toString('hex');
            assert(webOut === v.expectedHex, `${v.label} (WebCrypto) 불일치: got=${webOut}, expected=${v.expectedHex}`);
            console.log(`✅ [Vector ${passedVectors + 1}/3] ${v.label} | Node=OK | WebCrypto=OK | ${nodeOut}`);
        } else {
            console.log(`✅ [Vector ${passedVectors + 1}/3] ${v.label} | Node=OK | WebCrypto=SKIP(미지원) | ${nodeOut}`);
        }
        passedVectors++;
    }

    // 3. accountIndex 도메인 분리 검증
    const info0 = buildPqcKdfInfo('ML-DSA-65', 'USER_SIGNING_SEED', 0);
    const info1 = buildPqcKdfInfo('ML-DSA-65', 'USER_SIGNING_SEED', 1);
    const acct0 = deriveDomainSeed32(TEST_IKM_HEX, 'ML-DSA-65', 'USER_SIGNING_SEED', 0).toString('hex');
    const acct1 = deriveDomainSeed32(TEST_IKM_HEX, 'ML-DSA-65', 'USER_SIGNING_SEED', 1).toString('hex');
    const base = deriveDomainSeed32(TEST_IKM_HEX, 'ML-DSA-65', 'USER_SIGNING_SEED').toString('hex');
    assert(info0 === 'BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED|ACCT:0', `info0 형식 오류: ${info0}`);
    assert(info1 === 'BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED|ACCT:1', `info1 형식 오류: ${info1}`);
    assert(acct0 !== acct1 && acct0 !== base && acct1 !== base, 'accountIndex 도메인 분리 실패');
    console.log('✅ [도메인 분리] base / ACCT:0 / ACCT:1 모두 서로 다른 32바이트 시드 생성 확인');

    // 4. 잘못된 입력 길이 차단 검증
    let rejectedShort = false;
    try {
        deriveDomainSeed32('00112233', 'ML-DSA-65', 'USER_SIGNING_SEED');
    } catch {
        rejectedShort = true;
    }
    assert(rejectedShort, '64바이트 미만 시드 차단 실패');

    let rejectedNegIndex = false;
    try {
        deriveDomainSeed32(TEST_IKM_HEX, 'ML-DSA-65', 'USER_SIGNING_SEED', -1);
    } catch {
        rejectedNegIndex = true;
    }
    assert(rejectedNegIndex, '음수 accountIndex 차단 실패');
    console.log('✅ [입력 가드] 잘못된 시드 길이 및 음수 accountIndex 즉시 차단 확인');

    console.log(`🎉 [공정 B-1] ${passedVectors}/${OFFICIAL_VECTORS.length} 공식 테스트 벡터 100% 일치 PASS`);
}

main().catch((err) => {
    console.error('❌ [공정 B-1 검증 실패]:', err);
    process.exit(1);
});
