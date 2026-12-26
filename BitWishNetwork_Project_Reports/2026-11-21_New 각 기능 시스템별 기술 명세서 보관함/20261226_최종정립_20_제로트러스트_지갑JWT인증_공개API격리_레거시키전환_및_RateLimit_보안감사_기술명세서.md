# 🛡️ [기술 명세서 20] 제로-트러스트 지갑 JWT 인증 · 공개 API 격리 · 레거시 키 전환 및 Rate-Limit 보안 감사 아키텍처

> **문서 번호**: `BW-SPEC-SEC-AUDIT-020` (Rev 1.0 — 외부 보안 감사 · 거래소 심사 · 투자사 기술 실사 제출용 독립 명세서)  
> **작성 일시**: 2026-12-26  
> **대상 시스템**: `BitWishNetwork_MiningSystem` (Backend / Frontend), `BitWishNetwork_ChromeExtension` (Manifest V3), `BitWishNetwork_BlockChain` (Core)  
> **근거 공정계획서**:  
> - `BW-PLAN-ENCLOSED-LAUNCH-20261213-A1` (API 보안 잠금 · JWT/RBAC · Helmet · Rate-Limit)  
> - `BW-PLAN-WALLET-UI-SEC-20261215-B1` (2차 비밀번호 4종 혼합 강도 · 24단어 제로-트러스트 재발급)  
> - `BW-PLAN-JWT-SESSION-FIX-20261219-B1` (JWT 영속성 · 로그아웃 초기화 · 확장프로그램 JWT 연동)  
> - `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1: `dotenv` 로드 복구 · `secondPasswordHash` 노출/JWT 탈취 폐쇄 · 구형 지갑 1회 전환 · 로그아웃 5종 소거)  
> - `BW-PLAN-EXT-KYC-NOTICE-20261220-B1` (Rev 1.0: 공개 `/api/kyc/config` 전환으로 일반 방문자 `401` 제거 · `:59`초 정합)  
> **문서 성격 선언**: 본 문서는 **실제 구동 소스코드 및 로컬 실측 검증 결과**에 기반하여 작성되었으며, **이미 차단·구현 완료된 통제 항목**과 **실서버 오픈 전 잔여 보안 백로그·인프라 요구사항**을 숨김없이 구분하여 기술합니다.

---

## 1. 보안 아키텍처 요약 (Executive Summary)

BitWish Network는 비수탁(Non-Custodial) BIP-39 `24단어` 니모닉 지갑 체계 위에 **ECDSA(`secp256k1`) 소유권 서명 기반 JWT 세션 인증**, **관리자 RBAC 분리**, **공개 API 응답 화이트리스트 격리**, **하드코딩 시크릿 제거**, **민감 엔드포인트 속도 제한(`express-rate-limit`)**, **브라우저·확장프로그램 세션 완전 소거 및 만료 자동 복구**를 다층 방어(Defense-in-Depth)로 결합합니다.

```mermaid
flowchart TD
    U["사용자 브라우저 / 크롬 확장프로그램<br/>(24단어 니모닉 원문 비전송 원칙)"] -->|"1. 1회성 챌린지 요청"| CH["POST /api/user/auth/challenge<br/>(5분 TTL, authRateLimiter 30/min)"]
    CH -->|"2. 로컬 개인키 ECDSA 서명"| VF["POST /api/user/auth/verify<br/>(서명 전용, hash 단독 400 차단)"]
    VF -->|"3. JWT 발급 (24h, .env 64자 시크릿)"| TK["USER JWT<br/>{ walletAddress, role: 'USER' }"]

    OLD["구형 지갑<br/>(signingPublicKey === null)"] -->|"최초 1회: 2차 비번 + proofSignature"| LEG["POST /api/user/auth/bind-legacy-key<br/>(PBKDF2 100k/64B/SHA-512 + 불변 잠금)"]
    LEG -->|"영구 바인딩 + JWT 발급"| TK
    LEG -.->|"재호출 시도"| BLK403["403 SIGNING_KEY_IMMUTABLE"]

    TK -->|"Authorization: Bearer"| MW["requireWalletAuth<br/>(토큰-요청 주소 일치 검증)"]
    MW -->|"불일치 시"| MIS["403 WALLET_AUTH_MISMATCH"]
    MW -->|"일치 시"| API["보호 API<br/>(mining / tx / kyc / otp / partner / referral / attendance)"]

    ADM["관리자 콘솔"] -->|"role === 'ADMIN'"| AMW["requireAdminAuth<br/>(미인증 401 / 일반유저 403)"]
    AMW --> AAPI["/api/admin/* 및 /api/partner/admin/*"]
```

---

## 2. 위협 모델 및 차단 완료된 핵심 취약점 (Threat Model & Remediations)

| 위협 ID | 위협 시나리오 | 위험도 | 조치 및 코드 통제 | 상태 |
| :---: | :--- | :---: | :--- | :---: |
| **T-01** | 공개 지갑 주소(`BW...`)만으로 `GET /api/user/status`에서 `secondPasswordHash`를 탈취한 뒤 `POST /api/user/auth/verify`에 전송해 타인 JWT 발급 | **Critical** | • `GET /api/user/status/:walletAddress`: `...safeUser` 제거, 화이트리스트 필드만 반환 (`secondPasswordHash`, `encryptedMnemonic`, `otpSecret`, `otpTempSecret`, `kycApplication`, `ipAddress` 전면 차단)<br>• `POST /api/user/auth/verify`: `secondPasswordHash` 분기 삭제, ECDSA 서명 필수화(`400 SIGNATURE_REQUIRED`) | ✅ 차단 완료 |
| **T-02** | 하드코딩 JWT 시크릿 노출 또는 `.env` 미로드로 서버 재기동마다 랜덤 시크릿 생성·세션 일괄 무효화 | **High** | • `server/utils/jwtSecret.ts`: 하드코딩 fallback 전면 제거, `NODE_ENV=production`에서 16자 미만 시 기동 차단<br>• `server/index.ts` 최상단 `dotenv.config({ path: path.resolve(__dirname, '../.env') })` 배치(`override: false`, `PORT=5001` 보존) | ✅ 조치 완료 |
| **T-03** | 타인 지갑 주소 파라미터 변조를 통한 Faucet·채굴 제어·KYC 제출/철회·송금 대리 호출 | **Critical** | • `requireWalletAuth`: `Authorization: Bearer <token>` 검증 + 요청(`params`/`body`/`query`/`senderAddress`) 지갑 주소와 토큰 소유자 대소문자 무시 일치 검증 (`403 WALLET_AUTH_MISMATCH`) | ✅ 차단 완료 |
| **T-04** | 비인가 외부인 또는 일반 유저(`USER`)의 관리자 API(`/api/admin/*`) 직접 호출 | **Critical** | • `requireAdminAuth`: JWT 검증 후 `role.toUpperCase() === 'ADMIN'` 필수 검증 (미토큰 `401 ADMIN_TOKEN_REQUIRED`, 일반 유저 `403 ADMIN_ROLE_REQUIRED`) | ✅ 차단 완료 |
| **T-05** | 구형 지갑(`signingPublicKey === null`) 무인증 공개키 선점(Public Key Hijacking) 및 1회 전환 교착 | **High** | • `POST /api/user/signing-key`는 `requireWalletAuth` 유지<br>• 구형 지갑 전용 `POST /api/user/auth/bind-legacy-key` 신설: 서버 저장 `salt` 기반 `PBKDF2(100,000, 64, sha512)` 직접 대조 + ECDSA `proofSignature` 검증 통과 시 **딱 1회** 영구 바인딩, 이후 재호출 시 `403 SIGNING_KEY_IMMUTABLE` 차단 | ✅ 차단 완료 |
| **T-06** | JWT 발급·송금·KYC·관리자 API 대상 무차별 대입(Brute-Force) 및 남용 | **High** | • `authRateLimiter` (분당 30회) / `sensitiveActionLimiter` (분당 60회) 적용 (`/api/mining/verify-mnemonic` 포함) | ✅ 차단 완료 |
| **T-07** | 로그아웃 또는 10분 세션 만료 후 잔존 토큰/세션 키로 재진입 우회 또는 `401` 반쪽 상태 발생 | **Medium** | • `MyWalletModal`, `MiningStatusModal`, `WalletService.clearAuthSession()` 모두 **5종 키 일괄 소거** 통일<br>• 확장프로그램 `popup.js` `handleUnauthorized()`로 `401` 수신 시 토큰 삭제·폴링 중단·재인증 입력창 복귀 | ✅ 조치 완료 |
| **T-08** | 테스트넷 입력값이 메인넷 `TransferModal`에 잔존하여 오송금·2차 비번 노출 유발 및 실패 사유 은폐 | **Medium** | • `TransferModal.tsx` `[isOpen, network, type]` 변경 시 11개 입력·모달 상태 즉시 초기화(`receiptModal` 유지)<br>• 인증 에러 4종 4개국어 안내 및 `catch` 실제 메시지 표출 | ✅ 조치 완료 |
| **T-09** | 일반 방문자 홈페이지 전광판에서 관리자 보호 API(`/api/admin/system/config`) 호출로 `401` 노출 | **Low** | • 공개 `GET /api/kyc/config` (`shouldShowAnnouncement`, `periodLabel`) 기반으로 전환 | ✅ 조치 완료 |

---

## 3. 인증 · 인가 · 암호학 세부 규격 (Technical Specifications)

### 3.1 중앙 JWT 시크릿 관리 (`server/utils/jwtSecret.ts`)
- **시크릿 소스**: `process.env.JWT_SECRET?.trim()` (최소 **16자 이상**, 현재 로컬 `.env`는 **64자** 고정값, Git 미추적 `.gitignore` 보호).
- **프로덕션 안전 가드**: `NODE_ENV === 'production'`에서 `JWT_SECRET` 미설정 또는 16자 미만일 경우 `FATAL` 예외를 발생시켜 무방비 기동을 즉시 중단합니다.
- **개발 환경 폴백**: 미설정 시 프로세스 메모리 내 `crypto.randomBytes(32).toString('hex')` 1회 생성 및 경고 출력.
- **토큰 수명**: `signWalletJwt(walletAddress, role)` 기본 유효기간 **`24h`**.

### 3.2 `requireWalletAuth` & `requireAdminAuth` 오류 코드 계약

| 미들웨어 | HTTP | `errorCode` | 발생 조건 |
| :--- | :---: | :--- | :--- |
| `requireWalletAuth` | `401` | `AUTH_TOKEN_REQUIRED` | `Authorization: Bearer ` 헤더 누락 |
| `requireWalletAuth` | `401` | `AUTH_TOKEN_EXPIRED` | JWT `exp` 만료 (`TokenExpiredError`) |
| `requireWalletAuth` | `401` | `INVALID_AUTH_TOKEN` | 서명 불일치·손상·`walletAddress` 클레임 부재 |
| `requireWalletAuth` | `403` | `WALLET_AUTH_MISMATCH` | 토큰 `walletAddress` ≠ 요청 `params/body/query/senderAddress` (`role !== 'ADMIN'`) |
| `requireAdminAuth` | `401` | `ADMIN_TOKEN_REQUIRED` | 관리자 Bearer 헤더 누락 |
| `requireAdminAuth` | `401` | `ADMIN_TOKEN_EXPIRED` | 관리자 JWT 만료 |
| `requireAdminAuth` | `401` | `INVALID_ADMIN_TOKEN` | 유효하지 않은 관리자 JWT |
| `requireAdminAuth` | `403` | `ADMIN_ROLE_REQUIRED` | `decoded.role.toUpperCase() !== 'ADMIN'` |

### 3.3 공개 API 응답 화이트리스트 (`GET /api/user/status/:walletAddress`)
- **위치**: `server/controllers/UserController.ts`
- **허용 필드 (명시적 반환)**:
  - 식별/인증 메타: `walletAddress`, `publicKey`, `myReferralCode`, `isKycVerified`, `kycVerifiedDate`, `isOTPEnabled`, `signingPublicKey`, `txNonce`, `testnetNonce`, `isSystemWallet`, `createdAt`, `lastLoginAt`, `hasSecondPassword` (`Boolean(user.secondPasswordHash)`)
  - 회계/추천 집계: `availableBalance`, `testnetAvailableBalance`, `totalSettledAmount`, `unlockedSettledAmount`, `totalSent`, `totalReceived`, `referralBonusStorage`, `referralRewardStorage`, `referralList`
- **차단 필드 (응답 객체에 키 자체가 존재하지 않음)**:
  - `secondPasswordHash`, `encryptedMnemonic`, `otpSecret`, `otpTempSecret`, `kycApplication`(신분증 이미지 Base64 및 개인 신상), `ipAddress`.

### 3.4 ECDSA(`secp256k1`) 챌린지-응답 & 구형 지갑 1회 전환
- **신규 지갑 생성 (`WalletService.createWallet()` → `POST /api/user/register`)**:
  - `signingPublicKey`(66자 압축 Hex, `COMPRESSED_PUBKEY_REGEX`) 및 `proofSignature`(`buildBindingProofPayload(walletAddress)` 서명)를 검증 후 `$setOnInsert`에 즉시 영구 저장.
- **정상 로그인 (`POST /api/user/auth/challenge` → `POST /api/user/auth/verify`)**:
  - 챌린지 형식: `BITWISH_AUTH_CHALLENGE:${WALLET_UPPER}:${random16BytesHex}` (5분 TTL, 1회 검증 후 즉시 삭제).
  - 검증: `verifyPayloadSignature(entry.challenge, signature, user.signingPublicKey)` 통과 시에만 `USER` JWT 발급. `signature` 미전달 시 `400 SIGNATURE_REQUIRED`.
- **구형 지갑 1회 전환 (`POST /api/user/auth/bind-legacy-key`)**:
  - 입력: `{ walletAddress, secondPassword, signingPublicKey, proofSignature }` *(24단어 니모닉 원문 비전송)*.
  - 불변성 잠금: 이미 `user.signingPublicKey` 존재 시 **`403 SIGNING_KEY_IMMUTABLE`**. 시스템 금고(`isSystemWallet`) 차단.
  - 비밀번호 검증: 서버가 DB의 `salt:hash`에서 `salt`를 분리해 **`crypto.pbkdf2Sync(secondPassword, salt, 100000, 64, 'sha512').toString('hex')`**로 직접 대조 (불일치 시 `401`).
  - 소유권 증명: `verifyPayloadSignature(buildBindingProofPayload(cleanAddress), proofSignature, signingPublicKey)` (실패 시 `403 INVALID_BINDING_SIGNATURE`).
- **2차 비밀번호 재발급 (`POST /api/user/reset-second-password`)**:
  - `BITWISH_RESET_2ND_PW:${walletAddress}:${timestamp}:${newSecondPasswordHash}` ECDSA 서명 + 타임스탬프 `±5분` + 등록 `signingPublicKey` 일치 검증.

### 3.5 HTTP 보안 헤더 · CORS · 민감 파일 차단 · Rate-Limit (`server/index.ts`)
- **보안 헤더**: `app.disable('x-powered-by')`, `app.use(helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false }))`.
- **프로덕션 CORS 화이트리스트**: `https://bitwishnetwork.com`, `https://www.bitwishnetwork.com`, `/^chrome-extension:\/\/[a-z]{32}$/` (credentials 허용).
- **민감 경로 차단 미들웨어** (`/api` 외 요청): `.env`, `.git`, `.ssh`, `tsconfig`, `package.json`, `package-lock`, `webpack.config`, `node_modules`, `/server/`, `*.ts`, `*.tsx` 요청 시 `404 Not Found`.
- **속도 제한 (`express-rate-limit`)**:
  - **`authRateLimiter` (60초당 최대 30회)**: `/api/user/login`, `/api/user/register`, `/api/user/auth`(`/challenge`, `/verify`, `/bind-legacy-key`), `/api/mining/verify-mnemonic`.
  - **`sensitiveActionLimiter` (60초당 최대 60회)**: `/api/user/testnet/faucet`, `/api/transactions/transfer`, `/api/kyc`, `/api/admin`.
  - 초과 시 `429` (`{ success: false, errorCode: 'RATE_LIMIT_EXCEEDED' }`).

### 3.6 클라이언트 · 크롬 확장프로그램 세션 위생 규격
- **웹 로그아웃 / 10분 세션 만료 5종 키 일괄 소거**:
  - `MyWalletModal.tsx` `Logout`, `MiningStatusModal.tsx` `Logout`, `WalletService.clearAuthSession()` 공통:
    - `localStorage`: `wallet_auth_session`, `bw_auth_session`, `bw_mining_auth`, `bw_auth_token`
    - `sessionStorage`: `bw_ephemeral_unlock_key`
  - `WalletService.setAuthSession()`은 직전에 발급받은 `bw_auth_token`을 덮어쓰거나 삭제하지 않습니다.
- **크롬 확장프로그램 (`BitWishNetwork_ChromeExtension/popup/popup.js`)**:
  - `/api/mining/verify-mnemonic` 응답의 `token`을 `chrome.storage.local.authToken`에 저장하고 보호 API 4종에 `Authorization: Bearer` 헤더 첨부.
  - `handleUnauthorized()` 헬퍼: `401` 수신 시 중복 가드(`unauthorizedHandled`) 하에 `authToken`·`mnemonicBonusActive` 삭제, 폴링 타이머 3종 중단, 재인증 UI 즉시 복귀.

---

## 4. 실측 검증 증적 (Audit Evidence — 2026-12-23 ~ 2026-12-24)

| 검증 구분 | 검증 항목 | 실측 결과 | 판정 |
| :--- | :--- | :--- | :---: |
| **시크릿 로드** | `.env` `JWT_SECRET` (64자) 로드 및 `PORT=5001` 보존 | `JWT_SECRET_SET=true`, `JWT_SECRET_LEN=64`, `PORT=5001`, 기동 경고 없음 | ✅ PASS |
| **정보 노출 차단** | 무인증 `GET /api/user/status/:address` | `status=200`, `leaked=[]`, `hasSecondPassword=true` | ✅ PASS |
| **JWT 탈취 차단** | `POST /api/user/auth/verify` 해시 단독 요청 | `status=400`, `errorCode=SIGNATURE_REQUIRED` | ✅ PASS |
| **구형 키 전환 보안** | `bind-legacy-key` 오답 비번 / 정상 전환 / 재호출 | `401` 차단 → `200` + `hasToken=true` → `403 SIGNING_KEY_IMMUTABLE` | ✅ PASS |
| **토큰 검증** | 발급 JWT로 `/api/mining/status/:address` 호출 | `wallet match=true`, `status=200` | ✅ PASS |
| **속도 제한** | `POST /api/mining/verify-mnemonic` 연속 호출 | `429 RATE_LIMIT_EXCEEDED` (`hitAt=27`, 공유 30회 한도) | ✅ PASS |
| **온체인 회귀 E2E** | `test-onchain-all-phases-e2e.ts` (`$env:PORT='5055'`) | 5대 검증 전수 PASS (위조 서명 `403`, 동시 10건 `1성공/9차단`, 격리 오차 `0`) | ✅ PASS |
| **추천 보상 회귀 E2E** | `test-referral-block-fix-e2e.ts` | 부모 `#51`/자식 `#52` 1:1 매칭, 중복/가짜 Tx `0건` | ✅ PASS |
| **단위 검증** | `normalizeBetaEndDateIso()` · `evaluateKycPeriod()` | `11/11` 케이스 PASS | ✅ PASS |
| **컴파일 · 빌드** | `BitWishNetwork_BlockChain`, `MiningSystem` (`server`/`src`/Webpack), `popup.js` | 전 항목 `exit code 0` | ✅ PASS |

---

## 5. 잔여 보안 백로그 및 실서버 오픈 전 필수 이행 사항 (Honest Disclosure)

외부 보안 감사 및 실서비스 전환 시 반드시 확인해야 할 **미해결·운영 이행 항목**입니다.

1. **[백로그] 레거시 `POST /api/user/login` 경로**:
   - `UserController.login()`은 현재 클라이언트가 전송한 `secondPasswordHash`를 DB 값과 대조해 JWT를 발급하고 `safeUser`(`otpSecret`/`otpTempSecret`만 제거)를 반환합니다.
   - `GET /api/user/status`의 민감 필드 노출이 차단되어 외부인의 즉시 탈취 경로는 막혀 있으나, 향후 제로-트러스트 일원화를 위해 ECDSA 챌린지-응답 기반으로 통합·폐기하는 것이 권장됩니다.
2. **[백로그] `authChallengeStore` 및 `rateLimit` 인메모리 저장소**:
   - 현재 챌린지 저장소(`Map`)와 `express-rate-limit` 카운터는 단일 Node.js 프로세스 메모리 기반입니다. 멀티 인스턴스(PM2 클러스터 / 다중 서버) 수평 확장 시 **Redis 등 중앙 공유 저장소**로 이전해야 합니다.
3. **[환경설정] `.env` MongoDB 키 이름 불일치**:
   - `.env`에는 `MONGO_URI`로, `server/index.ts`에는 `process.env.MONGODB_URI`로 선언되어 있어 로컬에서는 기본값(`mongodb://localhost:27017/bitwish_mining`)으로 동작 중입니다. 실서버 배포 전 키 이름을 반드시 통일해야 합니다.
4. **[인프라] 프로덕션 필수 조건**:
   - HTTPS(TLS) 종단 및 리버스 프록시 `trust proxy` 설정 *(올바른 클라이언트 IP 기반 `rateLimit` 및 IP당 지갑 제한 동작 필수)*.
   - `NODE_ENV=production`, 고엔트로피 `JWT_SECRET`, `VALIDATOR_ENDPOINTS` + `VALIDATOR_HMAC_SECRET`, MongoDB 3노드 Replica Set 전환(ACID 트랜잭션 활성화).
5. **[보안 헤더 고도화 검토]**:
   - 현재 `helmet`에서 `contentSecurityPolicy: false`로 비활성화되어 있으며, 운영 도메인 자산 경로 확정 후 엄격한 CSP(`Content-Security-Policy`) 정책 적용을 권장합니다.
6. **[확장프로그램] `popup.js` 다국어 및 `lastUsed` 갱신**:
   - 현재 `#kycNoticeBanner` 문구는 한국어 기본이며, 글로벌 배포 시 언어별 동적 표출 보강 및 `authToken` 만료 주기(24h) 대비 사용자 UX 안내를 고도화할 수 있습니다.
