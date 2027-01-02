# 22. BitWish Network 양자내성암호(`PQC HYBRID`) 실구현 · 검증 실측 · 거버넌스 스위치 · 전환율 모수 정합 기술 명세서

> **문서 번호**: `BW-SPEC-PQC-IMPL-022`  
> **작성 일시**: 2026-12-27  
> **기준 공정**: `20261226_a` — `Track A (A-1 ~ A-2 보완)` · `Track B (B-1 ~ B-4)` · `Stage 2 (C-1 ~ C-5)` 전체 구현 완료 기준  
> **연계 문서**:  
> - `BW-SPEC-SEC-AUDIT-020` (제로트러스트 JWT·공개 API 격리·Rate-Limit 감사 명세)  
> - `BW-SPEC-PQC-ARCH-021` (PQC 하이브리드 아키텍처·HKDF·전환 상태머신 설계 명세)  
> - `실서버_배포_환경변수_보안헤더_프록시_및_인프라_최종점검_표준_지침서.md` (`Rev 1.2`, `A-3` 및 `Stage 3` 발동 기준)  
> **중요 원칙**: 본 문서는 **설계안이 아니라 실제 코드에 구현되고 자동 검증·실측을 통과한 사실**만 기록합니다. 미적용/운영 대기 항목은 §8에 정직하게 분리 명시합니다.

---

## 1. 핵심 요약 (현행 배포 상태 vs 양자내성 적용 범위)

| 구분 | 현재 실제 상태 | 기존 지갑·주소(`BW...`) 영향 |
| :--- | :--- | :--- |
| **지갑 주소 체계** | 기존 **`BW` + 40자리 Hex (160비트)** 그대로 유지 | **변경 없음 (100% 보존)** |
| **마스터 키 (원본)** | **24단어 BIP-39 니모닉** 그대로 유지 (`ECDSA`·`ML-DSA-65` 모두 동일 니모닉에서 파생) | **변경 없음 (100% 보존)** |
| **2차 비밀번호** | 로컬 암호문 잠금 해제 및 본인 확인용 유지 (`AES-256-GCM` `v2:gcm:` 저장, 기존 `CBC` 읽기 호환) | **변경 없음 (재발급 시에도 `HYBRID` 유지)** |
| **기본 운영 정책 (`sig_policy`)** | **`stage: 'STAGE1_ECDSA'`, `newWalletRequireHybrid: false`** (안전 기본값) | 기존 가입·로그인·송금 **무영향** |
| **자발 전환 (`HYBRID`)** | `나의 지갑 → 설정` 탭에서 원클릭 `ECDSA + ML-DSA-65` 영구 전환 가능 | 전환 지갑만 **이중 서명 강제 + 다운그레이드 `403`** |
| **5대 검증 노드 PQC** | `ENABLE_PQC_HYBRID_VALIDATOR=true` 시 즉시 이중 합의 가동 (현재 로컬 `.env` 기본 미설정 `false`) | 플래그 `OFF` 시 기존 `ECDSA` 합의 유지 |
| **`Stage 3` (`BWQ...` / `PQC_ONLY`)** | **미구현·미착수** (장기 미래 로드맵 — 배포 지침서 §5 `Gate 3` 충족 시에만 착수) | **현재 배포 범위 외** |

---

## 2. 구현 계층 전체 아키텍처

```mermaid
flowchart TB
    subgraph Client["프론트엔드 (브라우저 / WebCrypto)"]
        M["24단어 BIP-39 니모닉<br/>(서버 전송 절대 금지)"]
        KDF["WebCrypto HKDF-SHA256<br/>salt: BitWishNetwork-PQC-KDF-Salt-v1<br/>info: BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED"]
        EC["ECDSA (secp256k1)<br/>33B 압축 공개키 / ~71B DER 서명"]
        PQ["ML-DSA-65 (@noble/post-quantum@0.8.1)<br/>1,952B 공개키 / 3,309B 서명"]
        M --> EC
        M --> KDF --> PQ
    end

    subgraph API["백엔드 API (Express / TypeScript)"]
        REG["POST /api/user/register<br/>sig_policy 기반 HYBRID 검증·저장"]
        UPG["POST /api/user/upgrade-pqc-key<br/>requireWalletAuth + ECDSA·ML-DSA 이중 검증"]
        VER["POST /api/user/auth/verify<br/>assertNoDowngrade + AND 검증"]
        TRX["POST /api/transactions/transfer<br/>TESTNET & MAINNET AND 검증 + witnessDigest"]
        ADM["GET/POST /api/admin/security/sig-policy<br/>requireAdminAuth + 즉시 롤백 스위치"]
    end

    subgraph DB["MongoDB 원장"]
        U["users<br/>sigScheme / pqcPublicKey / pqcKeyBoundAt"]
        T["transactions<br/>sigScheme / witnessDigest (32B)"]
        B["blocks (bitwish_network)<br/>consensus.sigScheme / consensus.witnessDigest"]
        SC["systemconfigs<br/>key: 'sig_policy'"]
    end

    EC & PQ --> REG & UPG & VER & TRX
    REG & UPG --> U
    TRX --> T
    ADM --> SC
```

---

## 3. Track A — 선행 운영 보안 실구현 내역

| 공정 | 대상 파일 | 구현 사양 |
| :--- | :--- | :--- |
| **`A-1`** | `server/index.ts`, `.env.example` | • `MONGODB_URI \|\| MONGO_URI` 표준 키 통일 (구형 키 호환 유지)<br>• `NODE_ENV=production` 시 `app.set('trust proxy', 1)` 적용<br>• `helmet` CSP `reportOnly: true` 사전 점검 모드 적용 |
| **`A-2` + 보완** | `server/controllers/UserController.ts`<br>`server/routes/user.ts`<br>`src/services/BlockchainService/WalletService.ts`<br>`server/index.ts` | • `register()`에서 클라이언트 `req.body.ipAddress` 및 미검증 `x-forwarded-for` 무시, 서버 확인 **`req.ip`**만 저장 *(테스트용 `MAX_WALLETS_PER_IP = 10` 유지 — 오픈 전 `3` 원복)*<br>• 미사용 레거시 `POST /api/user/login` → **`410 LEGACY_LOGIN_DEPRECATED`** 폐기<br>• `/auth/verify` · `/auth/bind-legacy-key` 성공 시 `user.lastLoginAt = new Date()` 갱신<br>• 로컬 니모닉 암호화 **`AES-256-GCM`** (`v2:gcm:<salt>:<iv(12B)>:<authTag(16B)>:<cipher>`) 도입 *(기존 `AES-256-CBC` 복호화 하위 호환 100% 유지)* |

---

## 4. Track B — 표준 `HKDF` · 스키마 · 5대 노드 · 업그레이드 PoC 실구현

### 4.1 표준 KDF (`BitWishNetwork_BlockChain/src/core/pqcKdf.ts`)
* **규격**: RFC 5869 `HKDF-SHA256` Extract-then-Expand (32바이트 출력 $\xi$).
  * `salt`: `'BitWishNetwork-PQC-KDF-Salt-v1'` (UTF-8)
  * `info`: `'BITWISH|V1|' + algorithm + '|' + purpose + (accountIndex !== undefined ? '|ACCT:' + accountIndex : '')`
* **환경 분리**:
  * Node.js / 검증 노드: `deriveDomainSeed32()` (`crypto.hkdfSync`)
  * 브라우저 프론트엔드: `deriveDomainSeed32WebCrypto()` (`crypto.subtle.deriveBits('HKDF', ...)`) — `crypto-browserify@3.12.1`의 `hkdfSync` 미지원 우회
* **검증 스크립트**: `server/scripts/test-pqc-hkdf-vectors.ts` — **공식 테스트 벡터 3/3 100% 일치 PASS**:
  * `USER_SIGNING_SEED` (`ML-DSA-65`) = `7aa7cbcba2bd1f90a420821f05611d011102c05aa163f5a20d8f4b98c771c5f5`
  * `VALIDATOR_SIGNING_SEED` (`ML-DSA-65`) = `143ed643b98bf484b8f521ea25eca677ecb97040ddbfb9597e56ee8c7fe8ca8e`
  * `USER_SIGNING_SEED` (`SECP256K1`) = `a55f61c561eee9f62c57ccec2a674ee7da95dc58d063329d9a0b4edcd9c9973c`

### 4.2 Crypto-Agility 스키마 및 다운그레이드 방지 (`User.ts`, `Transaction.ts`, `signingVerifier.ts`)
* **`User.ts`**: `sigScheme` (기본 `'ECDSA_SECP256K1_V1'`), `pqcPublicKey` (기본 `null`), `pqcKeyBoundAt` (기본 `null`)
* **`Transaction.ts`**: `sigScheme?`, `witnessDigest?` (`SHA-256(ecdsaSigBytes || mlDsa65SigBytes)`, 32B)
* **`signingVerifier.ts`**:
  * `SIG_SCHEME_RANK = { ECDSA_SECP256K1_V1: 1, HYBRID_ECDSA_MLDSA65_V1: 2, MLDSA65_V1: 3 }`
  * `assertNoDowngrade(accountScheme, requestScheme)` → 낮은 서열 요청 시 `SignatureDowngradeError` (`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`)
  * `computeWitnessDigest(ecdsaSigHex, mlDsa65SigHex?)` → 32바이트 `SHA-256` Hex

### 4.3 PQC 암호 패키지 및 5대 검증 노드 실측 (`@noble/post-quantum@0.8.1`)
* `package.json`: `"@noble/post-quantum": "0.8.1"` (`--save-exact --legacy-peer-deps`로 기존 패키지 무변경; 실서버 배포 시 `npm install`/`npm ci`로 동일 버전 자동 설치).
* `ml_dsa65` 실측 크기: 공개키 **`1,952 bytes`** (`3,904` hex), 비밀키 **`4,032 bytes`**, 서명 **`3,309 bytes`** (`6,618` hex).
* **`validator-node.ts`** / **`MultiValidatorConsensusService.ts`**:
  * `ENABLE_PQC_HYBRID_VALIDATOR=true` 시 `ECDSA + ML-DSA-65` 이중 서명 및 `witnessDigest` 검증 통과 투표만 `2/3` 정족수(5대 중 4대 이상) 집계.
  * `BlockMiningService.ts`가 확정 블록의 `consensus.sigScheme` 및 블록 단위 `consensus.witnessDigest`를 `bitwish_network.blocks` 컬렉션에 분리 저장.
* **실측 성능·Chaos 검증 (`test-validator-pqc-chaos.ts`, 5/5 PASS)**:

| 시나리오 | 실측 결과 | 비고 |
| :--- | :--- | :--- |
| ① 5/5 정상 `HYBRID` 합의 | **`FINALIZED (5/5)`** | 정상 확정 |
| ② 1대 장애 (4/5 생존) | **`FINALIZED (4/5)`** | `2/3` 정족수 유지 |
| ③ 2대 장애 (3/5 생존) | **`REJECTED (3/5)`** | Split-Brain 방어 |
| ④ `ECDSA` 정상 + `ML-DSA-65` 1B 위조 (2대) | **`REJECTED (3/5)`** | 위조 2건 정족수 탈락 |
| ⑤ 지연시간·용량 (5회 평균, 로컬 HTTP) | `ECDSA_ONLY` **`14.90 ms`** (`1,743 B`) vs `HYBRID` **`18.25 ms`** (`54,941 B`, Witness **`32 B`**) | 지연 증가 `+3.35 ms` *(초기 실측 `18.43→21.19ms` 포함 동일 경향)* |

---

## 5. Stage 2 (`C-1` ~ `C-5`) 실전 연동 명세

### 5.1 API 엔드포인트 및 오류 코드 전수 매트릭스

| 메서드 · 경로 | 인증 / 제한 | 핵심 역할 | 주요 오류 코드 |
| :--- | :--- | :--- | :--- |
| `GET /api/user/sig-policy` | 공개 | `newWalletRequireHybrid`, `stage`, `allowLegacyUpgrade` 조회 | 실패 시 안전 기본값(`false`, `'STAGE1_ECDSA'`) 폴백 |
| `POST /api/user/register` | `authRateLimiter` | `sig_policy.newWalletRequireHybrid === true` 시 `ECDSA + ML-DSA-65` 소유권 서명 검증 및 즉시 영구 바인딩 | `400 PQC_KEY_REQUIRED`, `400 INVALID_PQC_PUBLIC_KEY`, `403 INVALID_PQC_SIGNATURE` |
| `POST /api/user/upgrade-pqc-key` | `requireWalletAuth` + `authRateLimiter` | 기존 `ECDSA_ONLY` 지갑의 1회성 `HYBRID` 전환 (`ECDSA` **AND** `ML-DSA-65` 동시 검증) | `403 PQC_KEY_IMMUTABLE`, `403 INVALID_SIGNATURE`, `403 INVALID_PQC_SIGNATURE`, `400 SIGNATURE_EXPIRED` |
| `POST /api/user/auth/verify` | `authRateLimiter` | `HYBRID` 지갑 챌린지 로그인 시 이중 서명 `AND` 검증 및 다운그레이드 영구 차단 | `400 PQC_SIGNATURE_REQUIRED`, `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`, `403 INVALID_SIGNATURE`, `403 INVALID_PQC_SIGNATURE` |
| `POST /api/transactions/transfer` | `requireWalletAuth` + `sensitiveActionLimiter` | **`TESTNET` + `MAINNET` 양쪽 모두** `HYBRID` 이중 서명 `AND` 검증 및 `witnessDigest` 기록 | `400 PQC_SIGNATURE_REQUIRED`, `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`, `403 INVALID_SIGNATURE`, `403 INVALID_PQC_SIGNATURE` |
| `GET /api/admin/security/sig-policy` | `requireAdminAuth` | 현재 `sig_policy` 및 **시스템 금고 제외** 일반 사용자 전환율 `stats` 조회 | `401 ADMIN_TOKEN_REQUIRED`, `403 ADMIN_ROLE_REQUIRED` |
| `POST /api/admin/security/sig-policy` | `requireAdminAuth` | 무재배포 `newWalletRequireHybrid` · `stage` · `allowLegacyUpgrade` 즉시 변경/롤백 *(기전환 `HYBRID` 지갑 다운그레이드 금지는 불변 유지)* | `400 INVALID_SIG_POLICY_STAGE`, `401`/`403` |

> **정확한 분기 규칙 (`PQC_SIGNATURE_REQUIRED` vs `SIG_SCHEME_DOWNGRADE_FORBIDDEN`)**:  
> • `HYBRID` 지갑에 `sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'` 명시 + `pqcSignature` 누락 → **`400 PQC_SIGNATURE_REQUIRED`**  
> • `HYBRID` 지갑에 `sigScheme: 'ECDSA_SECP256K1_V1'` 명시 또는 `sigScheme` 생략 + `pqcSignature` 누락 → **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`**

### 5.2 관리자 전환율 모수 정합화 (`[공정 C-5]`)
* **원칙**: 시스템 금고 지갑(`isSystemWallet: true`, 5개)은 개인 전환 대상이 아니므로 전환율 분모에서 반드시 제외합니다.
* **적용 API**: `GET /api/admin/dashboard/stats`, `GET /api/admin/security/sig-policy`
* **동적 쿼리** (`server/routes/admin.ts`, 하드코딩 없음 — 매 조회 시 MongoDB 실시간 집계):
  * `eligibleUserFilter = { isSystemWallet: { $ne: true } }`
  * `hybridAdoptionRate = eligibleUsers > 0 ? Number(((hybridWallets / eligibleUsers) * 100).toFixed(2)) : 0`
* **실측 스냅샷 (2026-12-27 로컬 DB 기준)**:
  * `totalUsers: 8` (시스템 금고 `5` + 일반 사용자 `3`), `eligibleUsers: 3`, `hybridWallets: 1`, `legacyWallets: 2`, **`hybridAdoptionRate: 33.33%`**.

### 5.3 프론트엔드 사용자 경험(UX) 정합화 (`[공정 C-3]`, `[공정 C-5]`)
* **`MyWalletModal.tsx` (설정 탭)**:
  * 2차 비밀번호 입력 → 브라우저 메모리에서만 니모닉 복호화 → `BITWISH_UPGRADE_PQC:<ADDR>:<TS>:<SHA256(pqcPub)>` 이중 서명 → `/api/user/upgrade-pqc-key` 호출.
  * **업그레이드 전/후 4개국어(한·영·일·중) 명확 안내**:
    1. 기존 2차 비밀번호 · 24단어 니모닉 · `BW...` 지갑 주소는 그대로 유지됨.
    2. 로그인 및 송금 시 자동으로 `ECDSA + ML-DSA-65` 2중 확인 작동.
    3. 24단어 니모닉이 여전히 원본 마스터 키임 *(2차 비밀번호를 재발급해도 `HYBRID` 상태는 그대로 유지되며 재설정 불필요)*.
* **`AdminPage.tsx` (대시보드)**:
  * `HYBRID 양자보안 전환율` 카드 분모를 `eligibleUsers`로 표시하고, 보라색 배경 위 숫자 대비(`#A7F3D0` + 그림자)·라벨(`#F8FAFC`) 가독성 보강.
* **`TransferModal.tsx`**:
  * `PQC_SIGNATURE_REQUIRED`, `INVALID_PQC_SIGNATURE`, `SIG_SCHEME_DOWNGRADE_FORBIDDEN` 4개국어 오류 안내 추가.

---

## 6. `sig_policy` 전환 상태 머신 및 롤백 안전망

* **정책 스키마 (`SystemConfig.key = 'sig_policy'`)**:
  ```ts
  {
    newWalletRequireHybrid: boolean, // 기본: false
    stage: 'STAGE1_ECDSA' | 'STAGE2_HYBRID' | 'STAGE3_PQC_ONLY', // 기본: 'STAGE1_ECDSA'
    allowLegacyUpgrade: boolean // 기본: true
  }
  ```
* **단방향 불변성 보장**: 관리자가 장애/성능 대응을 위해 `sig_policy`를 `STAGE1_ECDSA` / `newWalletRequireHybrid: false`로 **롤백**하더라도, **이미 `HYBRID`로 전환된 개별 지갑의 `ECDSA_ONLY` 다운그레이드는 계속 `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`으로 차단**됩니다.

---

## 7. 자동 검증 통과 내역 (전수 `exit code 0`)

| 검증 항목 | 명령 / 스크립트 | 결과 |
| :--- | :--- | :---: |
| 백엔드 타입체크 | `npx tsc --project server/tsconfig.json --noEmit` | **오류 0건** |
| 프론트엔드 타입체크 | `npx tsc --project tsconfig.json --noEmit` | **오류 0건** |
| 웹팩 프로덕션 빌드 | `npm run build` | **성공** *(기존 번들 크기 경고 3건 외 신규 오류 0건)* |
| HKDF 공식 벡터 | `server/scripts/test-pqc-hkdf-vectors.ts` | **3/3 PASS** |
| 5대 검증 노드 Chaos·성능 | `server/scripts/test-validator-pqc-chaos.ts` | **5/5 PASS** |
| 업그레이드·이중서명·다운그레이드 차단 | `server/scripts/test-pqc-upgrade-downgrade.ts` | **14/14 PASS** |
| 신규 지갑 `HYBRID` 등록 | `server/scripts/test-c1-hybrid-register.ts` | **6/6 PASS** |
| 관리자 `sig_policy` 스위치·롤백 | `server/scripts/test-c4-sig-policy-switch.ts` | **9/9 PASS** |
| 시스템 금고 제외 전환율 집계 | MongoDB 실측 (`isSystemWallet: { $ne: true }`) | **PASS (`1 / 3 = 33.33%`)** |

---

## 8. 정직한 범위 경계 (현재 미적용 · 배포/미래 단계 항목)

1. **`MAINNET` 잔액 송금 E2E**: `FeeDistributionEngine.ts`의 `MAINNET` 분기에 `TESTNET`과 동일한 이중 서명·`witnessDigest`·다운그레이드 차단 로직을 반영하고 타입체크를 통과했으나, 기존 테스트 자산 보호를 위해 실전 `MAINNET` 잔액 차감 E2E는 별도 실행하지 않았습니다.
2. **로컬 `.env` 플래그**: 로컬 개발 환경 보호를 위해 `ENABLE_PQC_HYBRID_VALIDATOR=true`는 임의로 `.env`에 강제 기입하지 않았습니다. 검증 노드 하이브리드 가동 시 `.env`에 추가 후 노드를 재시작하면 즉시 적용됩니다.
3. **`sig_policy` 기본값**: 현재 `STAGE1_ECDSA` / `newWalletRequireHybrid: false`로 대기 중이며, 운영 전환 시점에 관리자가 `POST /api/admin/security/sig-policy`로 활성화합니다.
4. **인프라 이행 (`A-3`)**: `NODE_ENV=production`, `MONGODB_URI`, 3노드 Replica Set, HTTPS TLS 1.3(`X25519MLKEM768`), `MAX_WALLETS_PER_IP` 10→3 원복, Redis 이전(수평 확장 시)은 실서버 배포 시점에 `실서버_배포_환경변수_보안헤더_프록시_및_인프라_최종점검_표준_지침서.md`에 따라 이행합니다.
5. **증명 JSON 용량 최적화(향후 권장)**: 5노드 Hex JSON 전체 전송 시 `54,941 bytes`가 발생하므로, 장기 확장 시 공개키를 노드 로스터에 1회만 보관하고 응답에는 `Base64` 서명 + `32B witnessDigest`만 싣는 경량화를 권장합니다.

---

## 🔄 [2027-01-02 개정 · 공정 `S-2`] 지갑 만들기 · 송금하기(`2차 비밀번호 재발급`) 양자내성 `HYBRID` 안내 4개국어 보강 (`20270102_b`)

> **비개발자 한 줄 요약**: 지갑을 새로 만들 때와 2차 비밀번호를 재발급받을 때 *"내 지갑이 양자내성 이중 보안으로 보호되는지"*, *"비밀번호를 바꿔도 보안이 풀리지 않는지"*를 **한국어·영어·일본어·중국어 4개국어**로 정확하게 안내합니다. *(서명·복호화·재발급 로직 변경 `0줄`)*

| 수정 파일 | 화면 위치 | 핵심 안내 내용 *(사실 기반, 과장 표현 배제)* |
|---|---|---|
| [CreateWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/CreateWalletModal/CreateWalletModal.tsx#L264-L280) | `지갑 만들기 → 2차 비밀번호 필수 설정` | 신규 `HYBRID` 지갑은 기존 서명(`ECDSA`) + 양자내성 서명(`ML-DSA-65`) 이중 보안으로 보호됨. 기존 구형 지갑은 **`나의 지갑 → 설정`** 탭에서 언제든 업그레이드 가능 |
| [TransferModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx#L1510-L1526) | `송금하기 → 2차 비밀번호 재발급 (24단어 인증)` | 2차 비밀번호를 재발급하더라도 지갑 주소(`BW...`)·24단어 니모닉 및 이미 적용된 양자내성(`HYBRID`) 이중 보안 설정은 그대로 유지·보호됨 |

* **검증**: 프론트엔드 `npx tsc --project tsconfig.json --noEmit` 오류 **`0건`**, 기존 암호화/서명 로직 변경 **`0줄`**.
