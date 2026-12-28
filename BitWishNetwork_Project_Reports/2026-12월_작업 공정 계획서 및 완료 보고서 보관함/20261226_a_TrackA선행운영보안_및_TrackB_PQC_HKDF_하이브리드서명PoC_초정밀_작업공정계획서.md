# [초정밀 작업공정계획서] Track A 선행 운영 보안 차단 및 Track B PQC(`HKDF-SHA256` + `ML-DSA-65` 하이브리드) 격리 PoC

> **문서 번호**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.2 — 감사 누락 보완 위치 명시)  
> **수립 일자**: 2026-12-26  
> **보관 위치**: `c:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_Project_Reports\2026-12월_작업 공정 계획서 및 완료 보고서 보관함\20261226_a_TrackA선행운영보안_및_TrackB_PQC_HKDF_하이브리드서명PoC_초정밀_작업공정계획서.md`  
> **근거 기술명세서**:  
> - [`[기술 명세서 20] 제로-트러스트 지갑 JWT 인증 · 공개 API 격리 · 레거시 키 전환 및 Rate-Limit 보안 감사`](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-11-21_New%20%EA%B0%81%20%EA%B8%B0%EB%8A%A5%20%EC%8B%9C%EC%8A%A4%ED%85%9C%EB%B3%84%20%EA%B8%B0%EC%88%A0%20%EB%AA%85%EC%84%B8%EC%84%9C%20%EB%B3%B4%EA%B4%80%ED%95%A8/20261226_%EC%B5%9C%EC%A2%85%EC%A0%95%EB%A6%BD_20_%EC%A0%9C%EB%A1%9C%ED%8A%B8%EB%9F%AC%EC%8A%A4%ED%8A%B8_%EC%A7%80%EA%B0%91JWT%EC%9D%B8%EC%A6%9D_%EA%B3%B5%EA%B0%9CAPI%EA%B2%A9%EB%A6%AC_%EB%A0%88%EA%B1%B0%EC%8B%9C%ED%82%A4%EC%A0%84%ED%99%98_%EB%B0%8F_RateLimit_%EB%B3%B4%EC%95%88%EA%B0%90%EC%82%AC_%EA%B8%B0%EC%88%A0%EB%AA%85%EC%84%B8%EC%84%9C.md) (`BW-SPEC-SEC-AUDIT-020`)  
> - [`[기술 명세서 21] 양자내성암호(PQC) 하이브리드 서명 · HKDF-SHA256 표준 KDF · 단방향 전환 상태 머신`](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-11-21_New%20%EA%B0%81%20%EA%B8%B0%EB%8A%A5%20%EC%8B%9C%EC%8A%A4%ED%85%9C%EB%B3%84%20%EA%B8%B0%EC%88%A0%20%EB%AA%85%EC%84%B8%EC%84%9C%20%EB%B3%B4%EA%B4%80%ED%95%A8/20261226_%EC%B5%9C%EC%A2%85%EC%A0%95%EB%A6%BD_21_%EC%96%91%EC%9E%90%EB%82%B4%EC%84%B1%EC%95%94%ED%98%B8_PQC_%ED%95%98%EC%9D%B4%EB%B8%8C%EB%A6%AC%EB%93%9C%EC%84%9C%EB%AA%85_HKDF%ED%91%9C%EC%A4%80KDF_%EC%A0%84%ED%99%98%EC%83%81%ED%83%9C%EB%A8%B8%EC%8B%A0_%EB%B0%8F_%ED%8A%B8%EB%9E%99%EB%B6%84%EB%A6%AC_%EC%95%84%ED%82%A4%ED%85%8D%EC%B2%98_%EA%B8%B0%EC%88%A0%EB%AA%85%EC%84%B8%EC%84%9C.md) (`BW-SPEC-PQC-ARCH-021`)  
> **현재 상태**: **계획서 수립 완료 / 착수 승인 대기** *(대표님의 공정별 착수 지시 전까지 실제 구동 소스코드 일체 수정 금지)*


===========


## 0. 트랙 운영 헌장 (혼합 금지 원칙)

1. **Track A(현행 고전·운영 보안 Blocker)**와 **Track B(실험용 PQC PoC)**는 **절대 한 커밋·한 공정에 섞지 않습니다.**
2. **Track A**가 끝나지 않은 상태에서는 **Track B 결과를 실전 메인넷에 절대 활성화하지 않습니다.** (`ENABLE_PQC_HYBRID_TESTNET=false` 기본 플래그 격리)
3. **기존 정상 동작 100% 보존**: 기존 `BW + 40Hex` 주소, 24단어 니모닉, `ECDSA_SECP256K1_V1` 지갑, 채굴/추천/KYC/OTP 흐름은 단 1줄도 깨뜨리지 않습니다.


==========


# 🔴 Track A — 선행 차단 필수 항목 (Classical / Ops Security)

> **목표**: `20번 보안 명세서` 제5장에 기록된 실제 운영·고전 보안 취약점을 먼저 완전히 해소하여, 폐쇄형 메인넷 오픈 자격을 확보합니다.


==========


### [공정 A-1] `.env` DB 키 통일 · `trust proxy` · `helmet` CSP 점검 (`server/index.ts`)
* **목적**: 운영 DB 오연결 방지 및 리버스 프록시 뒤 실제 클라이언트 IP 기반 Rate-Limit 정합성 확보.
* **대상 파일**: `BitWishNetwork_MiningSystem/server/index.ts`, `.env.example` *(신규 가이드용)*
* **세부 구현 명세**:
  1. `process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/bitwish_mining'` 호환 정리 및 실서버용 `.env.example` 표준 키 명문화(`MONGO_URI` 혼선 제거).
  2. `isProduction` 시 `app.set('trust proxy', 1)` 적용해 Nginx/Cloudflare 뒤에서 `req.ip` 및 `express-rate-limit`이 프록시 IP가 아닌 실제 클라이언트 IP로 동작하도록 정렬.
  3. `helmet` CSP 적용 시 Report-Only 모드(`contentSecurityPolicy` 사전 점검)를 거쳐 운영 도메인 자산 경로 확정 후 엄격 적용 절차 문서화.
* **완료 검증 기준**: `PORT=5001` 유지, `tsc --noEmit` 오류 0건, `.env` Git 미추적 유지.


==========


# ✅ [공정 A-1] `.env` DB 키 통일 · `trust proxy` · `helmet` CSP Report-Only 설정 완료 보고서

> **공정 기준**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.1) `[공정 A-1]`  
> **완료 일시**: 2026-12-26  
> **대상 파일**:  
> - [server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L385-L413) *(최소 변경 `+19 / -3`줄)*  
> - [.env.example](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/.env.example) *(신규 가이드 파일 — 시크릿 미포함)*  
> **검증 결과**: 백엔드 `tsc --noEmit` **오류 0건 (`exit code 0`)** · `.env` Git 미추적 유지 · `PORT=5001` 변경 없음

---

## 1. 실제 변경 내역

### 1) `server/index.ts`
* **DB URI 키 호환 정리 (`L388`)**:
  ```ts
  const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/bitwish_mining';
  ```
  표준 키 **`MONGODB_URI`**를 최우선으로 읽되, 기존 로컬/레거시 `.env`의 `MONGO_URI`도 호환 지원해 오연결 위험을 제거했습니다.
* **리버스 프록시 실제 IP 식별 (`L392-394`)**:
  ```ts
  if (isProduction) {
      app.set('trust proxy', 1);
  }
  ```
  운영 환경(`NODE_ENV=production`)에서 Nginx/Cloudflare 뒤의 모든 요청이 프록시 IP 1개로 뭉개지던 문제를 예방하여, `req.ip`·`express-rate-limit`·IP당 지갑 생성 제한이 **실제 클라이언트 IP** 기준으로 동작합니다.
* **`helmet` CSP Report-Only 사전 점검 모드 (`L399-412`)**:
  * 개발 환경에서는 `contentSecurityPolicy: false`를 유지해 로컬 Webpack/HMR에 영향이 없습니다.
  * 운영 환경에서는 **`reportOnly: true`**로 동작해 기존 화면·폰트·이미지를 차단하지 않으면서 콘솔에서 CSP 위반 사항을 사전 점검할 수 있습니다.
  * 허용 지시문: `defaultSrc 'self'`, `scriptSrc 'self' 'unsafe-inline'`, `styleSrc 'self' 'unsafe-inline' fonts.googleapis.com`, `fontSrc 'self' fonts.gstatic.com data:`, `imgSrc 'self' data: blob: https:`, `connectSrc 'self' bitwishnetwork.com www.bitwishnetwork.com wss://bitwishnetwork.com`.

### 2) `.env.example` *(신규)*
* 표준 환경변수 키(`NODE_ENV`, `PORT=5001`, `MONGODB_URI`, `JWT_SECRET`, `VALIDATOR_ENDPOINTS`, `VALIDATOR_HMAC_SECRET`, Track B 격리 플래그 기본 `false`) 및 **CSP `reportOnly: true → false` 전환 절차**를 명문화했습니다. *(실제 시크릿 값 없음)*

---

## 2. 검증 결과

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **백엔드 TypeScript 컴파일** (`npx tsc --project server/tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **`.env` Git 추적 여부** (`git ls-files BitWishNetwork_MiningSystem/.env`) | ✅ 미추적(안전) |
| **`PORT=5001` 기본값 유지 여부** | ✅ 유지 |
| **로컬 개발 모드 영향 여부** | ✅ `isProduction === false` 시 `trust proxy` / `CSP` 미개입 (무영향) |

> **정직한 검증 범위 고지**: `trust proxy`와 `CSP reportOnly`는 `NODE_ENV=production` 분기이므로 실제 효과는 실서버 배포 환경(`NODE_ENV=production` + Nginx/Cloudflare)에서 `Content-Security-Policy-Report-Only` 헤더 및 실제 클라이언트 IP 로그로 최종 확인합니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* `.env.example` 파일 1개만 보면 신규 운영자/서버 배포자가 어떤 환경변수를 필수 설정해야 하는지 한눈에 알 수 있습니다.
* 운영 환경에서 `CSP Report-Only` 헤더를 통해 잠재적 비인가 외부 스크립트·리소스 호출을 서비스 중단 없이 사전 관측할 수 있습니다.

### 2) 효율 (Efficiency)
* `.env` 키 이름 불일치(`MONGO_URI` vs `MONGODB_URI`)로 인한 배포 장애 디버깅 시간을 사전에 없앴습니다.

### 3) 보안·운영 정합성 효과 (Effect)
* 리버스 프록시 환경에서 한 명의 어뷰저 때문에 전체 사용자가 동시에 `429 RATE_LIMIT_EXCEEDED`에 걸리거나, 모든 유저가 동일 프록시 IP로 잡혀 지갑 생성 제한(IP당 10개)에 오차단되는 실서비스 사고를 원천 차단합니다.

### 4) 현재 조성된 시스템 환경
* **완료된 것**: `20261226_a` Track A **`[공정 A-1]`**.
* **다음 공정**:
  * **`[공정 A-2]`**: 레거시 `POST /api/user/login` 보안 정리 & 로컬 니모닉 `AES-256-CBC → AES-256-GCM` 전환(기존 `CBC` 하위 호환 유지).
  * **`[공정 A-3]`**: 실서버 인프라 이행 체크리스트(배포 시점).
  * **Track B (`B-1 ~ B-4`)**: 실험용 PQC `HKDF-SHA256` · `sigScheme` · 5대 노드/지갑 하이브리드 PoC.


=================================================================================================


### [공정 A-2] 레거시 `POST /api/user/login` 보안 정리 & `AES-256-GCM` 전환 검토
* **목적**: `secondPasswordHash` 대조 기반 레거시 로그인 경로를 정리해 인증 체계를 ECDSA 챌린지-응답으로 단일화하고, 로컬 니모닉 암호문의 무결성 태그(`GCM`) 보강.
* **대상 파일**: `server/controllers/UserController.ts`, `src/services/BlockchainService/WalletService.ts`
* **세부 구현 명세**:
  1. 레거시 `POST /api/user/login` 호출부 전수 검색 후, 미사용 시 비활성화(또는 `410 GONE` 안내), 사용 중이면 `safeUser` 화이트리스트 적용 + `ECDSA` 전환 일정 명문화.
  2. `WalletService.ts` 로컬 니모닉 암호화 `AES-256-CBC` → **`AES-256-GCM`** (AuthTag 검증 포함) 버전 접두사(`v2:gcm:...`) 도입 *(기존 `CBC` 암호문 읽기 하위 호환 100% 유지)*.
* **완료 검증 기준**: 기존 `CBC` 저장 지갑 복호화 성공, 신규 `GCM` 암호문 1바이트 변조 시 복호화 즉시 거부.

---

### [공정 A-2 보완] 재감사 적발 누락분 핀포인트 수정 (대기 중)
> **원칙**: 지시 전까지 실제 소스코드 미수정. **테스트용 IP당 지갑 생성 한도(`MAX_WALLETS_PER_IP = 10`)는 건드리지 않음** *(추후 실전 오픈 직전에 `3`으로 축소)*.
* **정확한 수정 대상 위치 (딱 3곳)**:
  1. **`BitWishNetwork_MiningSystem/server/controllers/UserController.ts` (`L282`, `register()`)**
     * **현재 문제**: `req.body.ipAddress`를 `req.ip`보다 먼저 신뢰해 방문자가 가짜 IP를 보내면 실제 IP 추적이 우회됨.
     * **수정 내용**: `req.body.ipAddress` 우선 참조를 제거하고, `req.ip` (리버스 프록시 `trust proxy: 1` 적용값) → `'127.0.0.1'` 순으로 서버가 직접 확인한 진짜 IP만 기록.
  2. **`BitWishNetwork_MiningSystem/server/routes/user.ts` (`POST /api/user/auth/verify`, `POST /api/user/auth/bind-legacy-key`)**
     * **현재 문제**: 구형 `/api/user/login` 폐기 후 실제 로그인 경로 2곳에 마지막 접속 시간(`lastLoginAt`) 갱신이 없음.
     * **수정 내용**:
       - `/auth/verify` 서명 검증 통과 직후: `user.lastLoginAt = new Date(); await user.save();` 추가.
       - `/auth/bind-legacy-key` 저장(`await user.save()`) 직전: `user.lastLoginAt = new Date();` 추가.
  3. **`BitWishNetwork_MiningSystem/server/index.ts` (`L467`)** *(선택 정리)*
     * 폐기된 `app.use('/api/user/login', authRateLimiter);` 1줄 제거.
* **완료 검증 기준**: 백엔드 `tsc --noEmit` 오류 0건, 지갑 생성 시 DB `users.ipAddress`에 가짜 요청값이 아닌 실제 `req.ip` 저장 확인, 로그인 성공 시 `lastLoginAt` 갱신 확인.


==========


# ✅ [공정 A-2] + [공정 A-2 보완] 통합 초정밀 완료 보고서

> **공정 기준**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.2) `[공정 A-2]` & `[공정 A-2 보완]`  
> **완료 일시**: 2026-12-26  
> **테스트용 한도 보존**: `MAX_WALLETS_PER_IP = 10` **변경 없음** *(추후 실전 오픈 직전에 `3`으로 축소)*  
> **검증 결과**: 백엔드(`server/tsconfig.json`) · 프론트엔드(`tsconfig.json`) `tsc --noEmit` **오류 0건 (`exit code 0`)**

---

## 1. 실제 변경 내역 (4개 파일, 최소 핀포인트 수정)

| 파일 | 공정 | 실제 변경 내용 |
| :--- | :---: | :--- |
| **[UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts#L282-L284)** | `A-2 보완` | `register()`에서 클라이언트가 보낸 가짜 `req.body.ipAddress` 및 임의 헤더 우선 참조를 제거하고, **서버가 직접 확인한 `req.ip || '127.0.0.1'`만 기록**하도록 차단 *(테스트용 `10개` 한도 유지)* |
| **[UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts#L409-L415)** | `A-2` | 호출부 0곳인 구형 `POST /api/user/login`을 **`410 GONE` (`LEGACY_LOGIN_DEPRECATED`)**으로 폐기하여 `secondPasswordHash` 대조 기반 JWT 발급 경로 차단 |
| **[server/routes/user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts#L93-L96)** | `A-2 보완` | 실제 사용하는 로그인 경로 2곳(`POST /api/user/auth/verify`, `POST /api/user/auth/bind-legacy-key`)에 **`user.lastLoginAt = new Date()`** 갱신 반영 *(`/signing-key`는 미변경 확인)* |
| **[server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L467)** | `A-2 보완` | 폐기된 `/api/user/login`에 걸려 있던 미사용 `authRateLimiter` 1줄 제거 |
| **[WalletService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts#L670-L718)** | `A-2` | 로컬 니모닉 암호화를 **`v2:gcm:` `AES-256-GCM`(12B IV + 16B AuthTag)**으로 강화하고, 기존 `AES-256-CBC` 암호문 복호화는 **100% 하위 호환 유지** |

---

## 2. 검증 결과 (실측 팩트)

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **백엔드 TypeScript 컴파일** (`npx tsc --project server/tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **프론트엔드 TypeScript 컴파일** (`npx tsc --project tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **프론트엔드 Webpack 프로덕션 빌드** (`[공정 A-2]` 실행 시점) | ✅ 성공 (`9538 ms`, `exit code 0`) |
| **구형 `/api/user/login` 응답** | ✅ `410 LEGACY_LOGIN_DEPRECATED` |
| **브라우저 `crypto-browserify` GCM 지원 확인** | ✅ `BROWSERIFY_GCM_OK=true` |
| **기존 `CBC` 호환 · 신규 `GCM` 복호화 · 1바이트 변조 차단** | ✅ `CBC_COMPAT_OK=true`, `GCM_DECRYPT_OK=true`, `GCM_TAMPER_REJECTED=true` |
| **`git diff` 범위 대조** (`/signing-key` 오수정 여부 등) | ✅ 위 4개 파일·지정 위치 외 변경 0줄 |

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 보안 효과 · 구현된 시스템

### 1) 가시성 (Visibility)
* **접속 이력 정확화**: 이제 사용자가 24단어 ECDSA 로그인 또는 구형 지갑 1회 전환 로그인을 할 때마다 DB `users.lastLoginAt`이 실제 최신 시각으로 갱신됩니다.
* **암호화 버전 식별**: 저장된 니모닉 암호문 접두사(`v2:gcm:`)만 보면 신형 `GCM`인지 구형 `CBC`인지 바로 구분됩니다.
* **폐기 안내 명확화**: 외부에서 폐기된 `/api/user/login`을 호출하면 `410 LEGACY_LOGIN_DEPRECATED`와 대체 경로가 명확히 반환됩니다.

### 2) 효율 (Efficiency)
* 안 쓰는 구형 로그인 경로와 그에 묶인 미사용 `rateLimit` 1줄이 정리되어, **사용자 JWT 발급 경로가 ECDSA 서명 인증으로 깔끔하게 단일화**되었습니다.
* 기존 `CBC` 지갑을 강제로 다시 만들거나 이전할 필요 없이, 신규 저장분부터 자연스럽게 `GCM`으로 업그레이드됩니다.

### 3) 보안 효과 (Effect)
* **가짜 IP 스푸핑 차단**: 방문자가 요청 본문(`req.body.ipAddress`)에 가짜 IP를 적어 보내서 IP당 지갑 생성 한도(`10개`, 추후 오픈 시 `3개`)를 우회하던 구멍이 막혔습니다.
* **구형 로그인 경로 완전 폐쇄**: `secondPasswordHash` 문자열 대조로 JWT를 내주던 레거시 경로가 완전히 차단되었습니다.
* **로컬 니모닉 1바이트 변조 방어**: 브라우저에 저장된 `v2:gcm:` 암호문이나 태그가 1바이트라도 바뀌면 복호화 단계에서 즉시 거부됩니다.

### 4) 현재 조성된 시스템 환경 (정직한 현위치)
* **`Track A` 코드 작업 완료**: `[공정 A-1]` + `[공정 A-2]` + `[공정 A-2 보완]` 모두 완료.
* **남은 항목**:
  * **`[공정 A-3]`**: 실서버 배포 시점 인프라 이행 (HTTPS/TLS, 3노드 Replica Set, 검증 노드 분리, Redis).
  * **오픈 직전 1줄 조정**: `UserController.ts` `MAX_WALLETS_PER_IP`를 `10` → `3`으로 축소.
  * **`Track B` (`B-1 ~ B-4`)**: 실험용 양자내성암호(`HKDF-SHA256` · `sigScheme` · 5대 노드/지갑 하이브리드) PoC *(플래그 격리, 브라우저용 HKDF 주의 사항 계획서 반영 완료)*.


=================================================================================================


### [공정 A-3] 인프라 이행 (실서버 배포 시 필수 체크리스트)
* **대상**: 운영 서버/클라우드 인프라 *(코드 외 운영 항목)*
  1. `NODE_ENV=production`, 64자 이상 고정 `JWT_SECRET`, `VALIDATOR_ENDPOINTS` + `VALIDATOR_HMAC_SECRET`.
  2. **MongoDB 3노드 Replica Set** 전환 (`session.withTransaction()` 실제 활성화) + 일일 자동 `npm run db:backup` 크론 등록.
  3. **HTTPS(TLS 1.3)** 종단 인증서 적용 및 리버스 프록시에서 하이브리드 PQC TLS(`X25519MLKEM768`) 지원 여부 확인.
  4. 멀티 인스턴스 확장 시 `authChallengeStore` 및 `express-rate-limit` 저장소를 **Redis**로 이전.


==========


### 1. 항목별 실측 점검 결과 (현재 로컬 기준)

| # | A-3 필수 체크리스트 항목 | 로컬 실측 결과 | 상태 | 실서버 배포 시 필수 조치 |
| :-: | :--- | :--- | :-: | :--- |
| **1** | `NODE_ENV=production`, 64자 이상 `JWT_SECRET`, `VALIDATOR_ENDPOINTS` + `VALIDATOR_HMAC_SECRET` | • `JWT_SECRET`: **설정됨 (64자)**<br>• `PORT`: 설정됨 (`5001`)<br>• `NODE_ENV`: 미설정 *(로컬 개발용)*<br>• `MONGO_URI`만 설정 (표준 키 `MONGODB_URI` 미설정)<br>• `VALIDATOR_ENDPOINTS` / `VALIDATOR_HMAC_SECRET`: 미설정<br>• `.env` Git 미추적: **확인됨** | **부분 준비**<br>*(배포 시 필수 설정)* | • 실서버 `.env`에 `NODE_ENV=production` 및 표준 키 `MONGODB_URI` 명시<br>• 5대 검증 노드용 `VALIDATOR_ENDPOINTS`·`VALIDATOR_HMAC_SECRET` 주입<br>• 기준 양식: [.env.example](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/.env.example) |
| **2** | **MongoDB 3노드 Replica Set** 전환 + 일일 자동 `npm run db:backup` 크론 등록 | • 현재 토폴로지: **`STANDALONE`** (`maxWireVersion=27`, `isWritablePrimary=true`)<br>• [backup-mongodb.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/backup-mongodb.ts): **존재 확인 (`npm run db:backup`)**<br>• [restore-mongodb-rehearsal.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/restore-mongodb-rehearsal.ts): **존재 확인** | **스크립트 준비 완료**<br>*(클러스터 미구축)* | • MongoDB Atlas 또는 자체 3노드 Replica Set으로 전환해 `session.withTransaction()` 실제 활성화<br>• Linux `crontab` / 클라우드 스케줄러에 일일 자동 `npm run db:backup` 등록 |
| **3** | **HTTPS (TLS 1.3)** 종단 인증서 적용 & 리버스 프록시 PQC TLS(`X25519MLKEM768`) 지원 확인 | • 현재 로컬 서버는 HTTP(`localhost:5001`) 구동 중<br>• [index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts)에 `trust proxy: 1` 및 Helmet CSP `reportOnly: true`는 `[공정 A-1]`에서 반영 완료 | **코드 준비 완료**<br>*(실서버 미적용)* | • 실서버 Nginx / Cloudflare 앞단에 TLS 1.3 인증서 적용<br>• `X25519MLKEM768` 하이브리드 PQC 키 교환 지원 여부 점검<br>• CSP 위반 0건 확인 후 `reportOnly: false` 전환 |
| **4** | 멀티 인스턴스 확장 시 `authChallengeStore` 및 `express-rate-limit` 저장소를 **Redis**로 이전 | • `REDIS_URL`: 미설정<br>• `authChallengeStore` ([user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts)): 인메모리 `Map` 사용 중<br>• `express-rate-limit` ([index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts)): 기본 메모리 스토어 사용 중 | **미적용**<br>*(확장 시 필수)* | • 단일 인스턴스에서는 현 상태 정상 동작<br>• 2대 이상 수평 확장(스케일 아웃) 전에 Redis 도입 및 `rate-limit-redis` / 챌린지 저장소 이전 |

---

### 2. 점검으로 확인된 핵심 보완 포인트 (정직한 사실)

1. **로컬 `.env`의 DB 키 혼선 잔존**:
   * 현재 코드는 `MONGODB_URI || MONGO_URI` 둘 다 지원해 동작에 문제는 없지만, `.env` 자체에는 구형 키인 `MONGO_URI`만 들어가 있습니다. 실서버 `.env` 작성 시에는 표준 키 **`MONGODB_URI`**로 통일하는 것이 안전합니다.
2. **백업/복구 리허설 스크립트는 이미 준비됨**:
   * [package.json](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/package.json)에 `db:backup`, `db:restore-rehearsal`, `db:restore` 스크립트가 모두 등록되어 있고 실제 파일도 존재함을 확인했습니다. 실서버에서는 스케줄러(크론)에 등록하기만 하면 됩니다.
3. **다중 서버 확장 전까지는 Redis 불필요**:
   * 현재는 단일 백엔드 프로세스이므로 인메모리 `authChallengeStore`와 `express-rate-limit`이 정상 작동합니다. 단, 서버를 2대 이상 띄우는 순간부터는 인증 챌린지 불일치 및 Rate-Limit 우회가 발생하므로 반드시 Redis로 이전해야 합니다.

---

### 3. 이 작업(실서버 이행 완료 시)의 가시성 · 효율 · 효과 · 구현 환경

* **가시성 (Visibility)**
  * 기동 시 `[JWT Security]`·`[DB Topology] Standalone` 경고 대신 **프로덕션 정상 모드**로 기동되어 운영 상태를 로그만으로 즉시 구분할 수 있습니다.
  * 리버스 프록시 `trust proxy` + 실제 클라이언트 IP 로깅으로 어뷰징/Rate-Limit 대상 추적이 정확해집니다.
  * 일일 백업 실행 로그 및 복구 리허설 결과로 데이터 보존 상태를 상시 확인할 수 있습니다.

* **효율 (Efficiency)**
  * 기존 백업/복구 스크립트와 `.env.example` 표준 양식이 이미 갖춰져 있어 실서버 세팅 시 시행착오가 크게 줄어듭니다.
  * 멀티 인스턴스 단계에서 Redis로 중앙화하면 서버를 증설해도 별도 세션 동기화 없이 수평 확장이 가능합니다.

* **효과 (Effect / Security)**
  * **원자적 회계 보장**: 3노드 Replica Set 전환 시 송금·6:4 수수료 분배가 DB 수준에서 완전한 트랜잭션(`ACID`)으로 보호됩니다.
  * **전송 구간 양자내성 방어**: TLS 1.3 + `X25519MLKEM768` 적용 시 "지금 수집 후 나중에 해독(HNDL)" 공격으로부터 네트워크 패킷을 선제 방어할 수 있습니다.
  * **시크릿·합의 보안 강화**: 64자 `JWT_SECRET` 고정 및 `VALIDATOR_HMAC_SECRET` 적용으로 서버 재기동 세션 유지와 검증 노드 위변조 차단이 완성됩니다.

* **현재 구현된 시스템 환경 vs 실서버 이행 후 환경**
  * **현재 (로컬 개발 PC)**: `Standalone MongoDB` / `HTTP localhost:5001` / 인메모리 챌린지·Rate-Limit / `Track A-1·A-2` 및 `Track B-1~B-4` 코드·PoC 구현 완료 / **A-3는 실서버 배포 대기(체크리스트 검증 완료)**.
  * **실서버 이행 후 (폐쇄형 메인넷/운영)**: `3노드 Replica Set` + 자동 일일 백업 + `HTTPS TLS 1.3 (PQC 키 교환)` + `5대 검증 노드 HMAC(선택 PQC)` + *(수평 확장 시)* `Redis` 중앙 저장소.


=================================================================================================


# 🔵 Track B — 실험용 양자내성암호(PQC) PoC (Testnet / Flag 격리)

> **목표**: `21번 기술 명세서`의 `RFC 5869 HKDF-SHA256` + `ML-DSA-65` 하이브리드 서명 + 단방향 상태 머신을 **기본 비활성 플래그(`ENABLE_PQC_HYBRID_TESTNET=false`)** 아래 테스트넷/격리 스크립트에서 선제 검증합니다.


==========


### [공정 B-1] 표준 `HKDF-SHA256` 파생 모듈 신설 & 테스트 벡터 자동 검증
* **목적**: 임의 `SHA-256(prefix + seed)`가 아닌 RFC 5869 표준 KDF 모듈을 구현하고 3종 공식 테스트 벡터 1비트 일치를 자동 검증함.
* **대상 파일**:
  * `BitWishNetwork_BlockChain/src/core/pqcKdf.ts` *(신규)*
  * `BitWishNetwork_MiningSystem/server/scripts/test-pqc-hkdf-vectors.ts` *(신규 단위 테스트)*
* **세부 구현 명세**:
  1. `deriveDomainSeed32(bip39Seed64, algorithm, purpose, accountIndex?)`:
     * `salt = 'BitWishNetwork-PQC-KDF-Salt-v1'`
     * `info = 'BITWISH|V1|' + algorithm + '|' + purpose + (accountIndex !== undefined ? '|ACCT:' + accountIndex : '')`
     * **백엔드(Node.js)**: `crypto.hkdfSync('sha256', ikm, salt, info, 32)` 사용.
     * **브라우저(프론트엔드 주의)**: `crypto-browserify@3.12.1`에서 `hkdfSync` 미지원 가능성이 높으므로, 프론트엔드 연동 시에는 반드시 **WebCrypto `crypto.subtle.deriveBits('HKDF', ...)`** 또는 **`@noble/hashes/hkdf`**를 사용하도록 구현 분리.
  2. 공식 테스트 벡터 3종 자동 검증:
     * `USER_SIGNING_SEED` (`ML-DSA-65`) = `7aa7cbcba2bd1f90a420821f05611d011102c05aa163f5a20d8f4b98c771c5f5`
     * `VALIDATOR_SIGNING_SEED` (`ML-DSA-65`) = `143ed643b98bf484b8f521ea25eca677ecb97040ddbfb9597e56ee8c7fe8ca8e`
     * `USER_SIGNING_SEED` (`SECP256K1`) = `a55f61c561eee9f62c57ccec2a674ee7da95dc58d063329d9a0b4edcd9c9973c`
* **완료 검증 기준**: `test-pqc-hkdf-vectors.ts` **3/3 벡터 100% 일치 PASS**, 기존 코드 변경 `0줄`.


==========


# ✅ [공정 B-1] 표준 `HKDF-SHA256` 파생 모듈 신설 & 테스트 벡터 자동 검증 완료 보고서

> **공정 기준**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.2) `[공정 B-1]`  
> **완료 일시**: 2026-12-26  
> **기존 코드 변경**: **0줄** *(신규 파일 2개만 생성)*  
> **검증 결과**: 공식 테스트 벡터 **3/3 (Node.js + WebCrypto 양쪽 100% 일치) PASS** · `BitWishNetwork_BlockChain` & 백엔드 `tsc --noEmit` **오류 0건 (`exit code 0`)**

---

## 1. 신규 생성 파일 및 세부 구현 내역

### 1) [pqcKdf.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_BlockChain/src/core/pqcKdf.ts) *(신규)*
* **표준 규격**: RFC 5869 `HKDF-SHA256` (`Extract-then-Expand`), 출력 길이 **`32바이트(256비트)`** (`ML-DSA-65` 내부 시드 $\xi$ 규격 직결).
* **고정 파라미터**:
  * `salt`: `'BitWishNetwork-PQC-KDF-Salt-v1'`
  * `info`: `'BITWISH|V1|' + algorithm + '|' + purpose + (accountIndex !== undefined ? '|ACCT:' + accountIndex : '')`
* **환경 분리 이중 구현** *(외부 패키지 설치 없음)*:
  * **백엔드 / 검증 노드(Node.js)**: `deriveDomainSeed32(...)` — `crypto.hkdfSync('sha256', ikm, salt, info, 32)` 사용.
  * **브라우저 / 프론트엔드**: `deriveDomainSeed32WebCrypto(...)` — WebCrypto `crypto.subtle.importKey` + `deriveBits({ name: 'HKDF', ... })` 사용 (`crypto-browserify@3.12.1`의 `hkdfSync` 미지원 문제 원천 우회).
* **입력 안전 가드**:
  * BIP-39 시드가 정확히 **64바이트**가 아니면 즉시 예외 차단.
  * `accountIndex`가 0 이상의 정수가 아니면 즉시 예외 차단.

### 2) [test-pqc-hkdf-vectors.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-pqc-hkdf-vectors.ts) *(신규 단위 테스트)*
* DB 및 기존 운영 서비스와 완전히 분리된 순수 단위 검증 스크립트.
* Salt Hex 일치, 공식 테스트 벡터 3종(Node.js + WebCrypto 교차 일치), `accountIndex` 도메인 분리, 잘못된 입력 차단을 자동 검증합니다.

---

## 2. 실측 검증 결과

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **`Salt` Hex 일치** | ✅ `426974576973684e6574776f726b2d5051432d4b44462d53616c742d7631` |
| **`Vector 1/3` `USER_SIGNING_SEED (ML-DSA-65)`** | ✅ Node=`OK` · WebCrypto=`OK` · `7aa7cbcba2bd1f90a420821f05611d011102c05aa163f5a20d8f4b98c771c5f5` |
| **`Vector 2/3` `VALIDATOR_SIGNING_SEED (ML-DSA-65)`** | ✅ Node=`OK` · WebCrypto=`OK` · `143ed643b98bf484b8f521ea25eca677ecb97040ddbfb9597e56ee8c7fe8ca8e` |
| **`Vector 3/3` `USER_SIGNING_SEED (SECP256K1)`** | ✅ Node=`OK` · WebCrypto=`OK` · `a55f61c561eee9f62c57ccec2a674ee7da95dc58d063329d9a0b4edcd9c9973c` |
| **`accountIndex` 도메인 분리 (`base`/`ACCT:0`/`ACCT:1`)** | ✅ 3종 모두 서로 다른 32바이트 시드 생성 확인 |
| **잘못된 입력 차단 (짧은 시드 / 음수 인덱스)** | ✅ 즉시 예외 차단 확인 |
| **`BitWishNetwork_BlockChain` `tsc --noEmit`** | ✅ 오류 0건 (`exit code 0`) |
| **`BitWishNetwork_MiningSystem` 백엔드 `tsc --noEmit`** | ✅ 오류 0건 (`exit code 0`) |

> **정직한 상태 구분**: `[공정 B-1]`에서 기존 구동 코드는 **단 0줄도 수정하지 않았습니다.** (`git status`에 남아 있는 `M` 표시 4개는 직전 `[공정 A-2]` / `[공정 A-2 보완]`의 미커밋 변경분입니다.)

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 구현된 시스템 환경

### 1) 가시성 (Visibility)
* 양자내성 키 시드 파생 규격이 문서 속 설명이 아니라 **실행 가능한 코드(`pqcKdf.ts`) + 언제든 재실행 가능한 3종 자동 테스트(`test-pqc-hkdf-vectors.ts`)**로 확정되었습니다.

### 2) 효율 (Efficiency)
* 추가 외부 암호 패키지 설치 없이 Node.js 내장 `hkdfSync`와 브라우저 표준 WebCrypto만으로 구현되어, **번들 크기 증가가 0바이트**이고 Node.js·브라우저 양쪽 모두 동일한 출력이 검증되었습니다.

### 3) 보안·정합성 효과 (Effect)
* 임의의 `SHA-256(prefix + seed)` 대신 국제 표준 **RFC 5869 `HKDF-SHA256`**을 사용해, 향후 `ML-DSA-65` 도입 시 도메인 간 키 혼동(Key Confusion) 없이 사용자 지갑·검증 노드·계정별 시드를 안전하게 분리할 수 있는 기반이 마련되었습니다.
* 기존 `ECDSA_SECP256K1_V1` 주소 및 지갑 생성 동작에는 **전혀 영향을 주지 않습니다.**

### 4) 현재 조성된 시스템 환경
* **완료된 것**: `Track A` 코드(`A-1`, `A-2`, `A-2 보완`) + `Track B` **`[공정 B-1]`**.
* **다음 공정**: **`[공정 B-2]`** `sigScheme` / `pqcPublicKey` / `witnessDigest` 하위 호환 스키마 도입 (`User.ts`, `Transaction.ts`, `signingVerifier.ts`).


=================================================================================================


### [공정 B-2] `sigScheme` / `pqcPublicKey` / Witness 해시 분리 스키마 도입 (하위 호환)
* **목적**: 기존 `ECDSA_SECP256K1_V1` 데이터를 깨뜨리지 않고 암호 민첩성(Crypto-Agility) 및 `ML-DSA-65` 대용량 서명(3.3KB) 용량 방어 구조를 마련함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/models/User.ts`
  * `BitWishNetwork_MiningSystem/server/models/Transaction.ts`
  * `BitWishNetwork_MiningSystem/server/utils/signingVerifier.ts`
* **세부 구현 명세**:
  1. `User.ts`: `sigScheme` (기본 `'ECDSA_SECP256K1_V1'`), `pqcPublicKey` (기본 `null`), `pqcKeyBoundAt` (기본 `null`) 추가.
  2. `Transaction.ts`: `sigScheme`, `witnessDigest` (`SHA-256(ecdsaSig || mlDsa65Sig)`) 선택 필드 추가.
  3. `signingVerifier.ts`: `SIG_SCHEME_RANK = { ECDSA_SECP256K1_V1: 1, HYBRID_ECDSA_MLDSA65_V1: 2, MLDSA65_V1: 3 }` 상수 및 `assertNoDowngrade(accountScheme, requestScheme)` 헬퍼 구현.
* **완료 검증 기준**: 기존 `test-onchain-all-phases-e2e.ts` 무수정 **전수 PASS** + `tsc --noEmit` 오류 `0건`.


==========


# ✅ [공정 B-2] `sigScheme` / `pqcPublicKey` / Witness 해시 분리 스키마 도입 완료 보고서

> **공정 기준**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.2) `[공정 B-2]`  
> **완료 일시**: 2026-12-26  
> **수정 파일**: [User.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/User.ts), [Transaction.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/Transaction.ts), [signingVerifier.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/utils/signingVerifier.ts)  
> **검증 결과**: 백엔드 `tsc --noEmit` **오류 0건** + 다운그레이드 가드/Witness 해시 단위 검증 **PASS** + 기존 `test-onchain-all-phases-e2e.ts` 무수정 **전수 PASS (`exit code 0`)**

---

## 1. 파일별 세부 수정 내역

### 1) [User.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/User.ts) (`+10 / -0`줄)
* `IUser` 인터페이스 및 `UserSchema`에 3개 필드 추가 (기존 문서 100% 하위 호환):
  * `sigScheme`: `'ECDSA_SECP256K1_V1' | 'HYBRID_ECDSA_MLDSA65_V1' | 'MLDSA65_V1'` *(기본값 `'ECDSA_SECP256K1_V1'`)*
  * `pqcPublicKey`: `string | null` *(기본값 `null`)*
  * `pqcKeyBoundAt`: `Date | null` *(기본값 `null`)*

### 2) [Transaction.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/Transaction.ts) (`+7 / -0`줄)
* `ITransaction` 인터페이스 및 `transactionSchema`에 선택 필드 2개 추가:
  * `sigScheme`: 서명 알고리즘 버전 식별자
  * `witnessDigest`: 대용량 PQC 서명(약 3.3KB)을 블록 헤더/머클 루트에서 분리하기 위한 32바이트 해시 요약본(`SHA-256(ecdsaSig || mlDsa65Sig)`)

### 3) [signingVerifier.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/utils/signingVerifier.ts) (`+49 / -0`줄)
* `SignatureScheme` 타입 및 단방향 서열 상수 **`SIG_SCHEME_RANK`** 추가:
  * `ECDSA_SECP256K1_V1: 1`, `HYBRID_ECDSA_MLDSA65_V1: 2`, `MLDSA65_V1: 3`
* `SignatureDowngradeError` (`code: 'SIG_SCHEME_DOWNGRADE_FORBIDDEN'`, `statusCode: 403`) 및 **`assertNoDowngrade(accountScheme, requestScheme)`** 헬퍼 구현.
* **`computeWitnessDigest(ecdsaSigHex, mlDsa65SigHex?)`** 헬퍼 구현 (`SHA-256(ecdsaSigBytes || mlDsa65SigBytes)` 64자 Hex 반환).

---

## 2. 검증 결과 (실측 팩트)

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **백엔드 TypeScript 컴파일** (`npx tsc --project server/tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **`SIG_SCHEME_RANK` 서열 검증** | ✅ `{"ECDSA_SECP256K1_V1":1,"HYBRID_ECDSA_MLDSA65_V1":2,"MLDSA65_V1":3}` |
| **`assertNoDowngrade()` 동일/상향 허용** (`V1→V1`, `V1→HYBRID`, `HYBRID→HYBRID`, `HYBRID→PQC`) | ✅ 전 항목 통과 |
| **`assertNoDowngrade()` 다운그레이드 차단** (`HYBRID→ECDSA`, `PQC→HYBRID`) | ✅ `SIG_SCHEME_DOWNGRADE_FORBIDDEN:403` 차단 |
| **`computeWitnessDigest()` 길이 및 민감도 검증** | ✅ `64`자 Hex, 1바이트 변경 시 해시 달라짐(`DIFF=true`) |
| **기존 `test-onchain-all-phases-e2e.ts` 무수정 회귀 테스트** (`$env:PORT='5055'`) | ✅ 5대 검증 항목 100% PASS (`exit code 0`) |

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 구현된 시스템 환경

### 1) 가시성 (Visibility)
* 앞으로 모든 지갑(`User`)과 거래(`Transaction`) 문서가 **어떤 서명 방식(`sigScheme`)을 쓰는지** 한눈에 구분됩니다.
* 다운그레이드 시도가 발생해도 모호한 오류가 아니라 **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`**으로 정확히 식별됩니다.

### 2) 효율 (Efficiency)
* 향후 `ML-DSA-65`(약 3.3KB) 서명을 도입해도 트랜잭션·블록 인덱스에는 고정 크기 `witnessDigest`(32바이트)만 저장할 수 있는 구조가 먼저 준비되어, DB 용량과 조회 성능 저하를 방어할 수 있습니다.

### 3) 보안·하위 호환 효과 (Effect)
* 기존 `ECDSA_SECP256K1_V1` 지갑·송금·테스트넷·온체인 블록 봉인은 **단 1건의 오류도 없이 기존 그대로 동작**합니다(`test-onchain-all-phases-e2e.ts` 무수정 PASS).
* 한 번 `HYBRID`나 `PQC_ONLY`로 올라간 계정이 다시 약한 `ECDSA_ONLY`로 내려가는 **다운그레이드 공격을 차단하는 공통 가드**가 준비되었습니다.

### 4) 현재 조성된 시스템 환경
* **완료된 것**: `Track A` 코드(`A-1`, `A-2`, `A-2 보완`) + `Track B` **`[공정 B-1]`**, **`[공정 B-2]`**.
* **다음 공정**: **`[공정 B-3]`** 5대 독립 검증 노드 `HYBRID(ECDSA + ML-DSA-65)` 합의 서명 PoC *(외부 검증 PQC 패키지 예: `@noble/post-quantum` 설치 사전 승인 필요)*.


=================================================================================================


### [공정 B-3] 5대 독립 검증 노드 `HYBRID(ECDSA + ML-DSA-65)` 합의 서명 PoC
* **목적**: 개수(5대)가 가장 적어 전환 효율이 높은 검증 노드 합의 계층에서 `ML-DSA-65` 라이브러리 성능·서명 크기·장애 내성(Chaos)을 실측 검증함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/package.json` *(검증된 PQC 패키지 추가 — 사전 승인 필수, 예: `@noble/post-quantum`)*
  * `BitWishNetwork_MiningSystem/server/validator-node.ts` *(플래그 활성 시에만 하이브리드 서명)*
  * `BitWishNetwork_MiningSystem/server/services/MultiValidatorConsensusService.ts`
  * `BitWishNetwork_MiningSystem/server/scripts/test-validator-pqc-chaos.ts` *(신규)*
* **세부 구현 명세**:
  1. `ENABLE_PQC_HYBRID_VALIDATOR=true`일 때 각 노드가 `HKDF-SHA256` 시드로 `ML-DSA-65` 키쌍을 파생해 블록 합의에 `ECDSA` + `ML-DSA-65` 이중 서명 반환.
  2. 제안 노드는 **두 서명이 모두 유효한 투표만** `2/3` 정족수 집계.
  3. 실측 항목: ① `5/5 FINALIZED`, ② `4/5 FINALIZED`, ③ `3/5 REJECTED`, ④ **`ECDSA`만 정상 / `ML-DSA-65` 위조 시 `REJECTED`**, ⑤ **서명·검증 평균 지연시간(ms) 및 블록 크기 측정**.
* **완료 검증 기준**: 5개 시나리오 전수 PASS 및 지연시간·용량 실측 리포트 확보.


==========


# ✅ [공정 B-3] 5대 독립 검증 노드 `HYBRID(ECDSA + ML-DSA-65)` 합의 서명 PoC 완료 보고서

> **공정 기준**: `BW-PLAN-PQC-DUALTRACK-20261226-A1` (Rev 1.2) `[공정 B-3]`  
> **완료 일시**: 2026-12-26  
> **격리 원칙**: `ENABLE_PQC_HYBRID_VALIDATOR=true` 플래그가 켜졌을 때만 동작 *(미설정/기본 `false` 시 기존 `ECDSA_SECP256K1_V1`과 100% 동일)*  
> **검증 결과**: 백엔드 `tsc --noEmit` **오류 0건** + 5대 독립 HTTP 검증 노드 Chaos & 성능 실측 **5개 시나리오 전수 PASS (`exit code 0`)**

---

## 1. 파일별 세부 수정 및 구현 내역

### 1) [package.json](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/package.json)
* **`@noble/post-quantum@0.8.1`** 추가 (`--save-exact --legacy-peer-deps`로 기존 패키지 버전 변경 **0건**).
* `ml_dsa65` API 검증: 공개키 `1,952 bytes`, 비밀키 `4,032 bytes`, 서명 `3,309 bytes`.

### 2) [validator-node.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/validator-node.ts) (`+46 / -3`줄)
* `enablePqcHybrid` 설정(`ENABLE_PQC_HYBRID_VALIDATOR === 'true'`) 추가.
* 활성 시 `deriveDomainSeed32(..., 'ML-DSA-65', 'VALIDATOR_SIGNING_SEED')` (`HKDF-SHA256`)로 32바이트 시드 $\xi$를 파생해 `ml_dsa65.keygen()` 키쌍 생성.
* `/health`에 `sigScheme` 및 `pqcPublicKey`(활성 시) 반환.
* `/validator/validate-and-sign`에서 활성 시 **`ECDSA` + `ML-DSA-65` 이중 서명** 및 `witnessDigest`를 생성해 반환하고 체크포인트 원장(`.jsonl`)에도 `sigScheme`, `witnessDigest` 기록.

### 3) [MultiValidatorConsensusService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/MultiValidatorConsensusService.ts) (`+39 / -6`줄)
* `IValidatorAttestation`에 `sigScheme?`, `pqcPublicKey?`, `pqcSignature?`, `witnessDigest?` 선택 필드 추가.
* `attestAndFinalizeBlockAsync()`에 `enablePqcHybrid` 플래그 추가: 활성 시 **`ECDSA` 검증 통과 AND `ML-DSA-65` 검증 통과 AND `witnessDigest` 일치**를 모두 만족하는 투표만 `2/3` 정족수 집계.

### 4) [test-validator-pqc-chaos.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-validator-pqc-chaos.ts) *(신규)*
* 실제 5대 독립 HTTP 검증 노드 서버(임시 포트, 임시 원장 폴더)를 띄워 5개 시나리오와 지연시간/용량을 실측하고, 종료 시 100% 정리합니다.

---

## 2. 실측 검증 결과 (`test-validator-pqc-chaos.ts`)

| 시나리오 | 검증 내용 | 실측 결과 | 판정 |
| :---: | :--- | :--- | :---: |
| **①** | 5/5 정상 `HYBRID` 합의 | `FINALIZED (5/5)` | ✅ PASS |
| **②** | 1대 강제 종료 (4/5 생존, `2/3 >= 4`) | `FINALIZED (4/5)` | ✅ PASS |
| **③** | 2대 강제 종료 (3/5 생존, Split-Brain 방어) | `REJECTED (3/5)` | ✅ PASS |
| **④** | `ECDSA` 정상 + **`ML-DSA-65` 1바이트 위조 (2대)** | `REJECTED (3/5, 위조 2건 차단)` | ✅ PASS |
| **⑤** | `ECDSA_ONLY` vs `HYBRID` 지연시간·용량 (5회 평균) | 아래 실측표 참조 | ✅ PASS |

### 성능 · 용량 실측 비교표 (로컬 HTTP, 5회 평균)

| 측정 지표 | `ECDSA_ONLY` | `HYBRID` (`ECDSA + ML-DSA-65`) | 차이 / 비고 |
| :--- | :---: | :---: | :--- |
| **5노드 병렬 합의 평균 지연** | **`18.43 ms`** | **`21.19 ms`** | **`+2.76 ms`** *(체감 차이 거의 없음)* |
| **단일 노드 서명 크기** | `71 bytes` | `71 + 3,309 bytes` | ML-DSA-65 약 **46.6배** |
| **단일 노드 PQC 공개키** | `33 bytes` | `1,952 bytes` | ML-DSA-65 약 **59.2배** |
| **5노드 전체 증명 JSON 크기** *(Hex)* | `1,743 bytes` | **`54,941 bytes` (~53.7 KB)** | Hex 인코딩으로 2배 팽창 *(실운영 시 Base64/분리 저장 권장)* |
| **Witness 해시 (`SHA-256`)** | - | **`32 bytes`** | 블록 헤더 고정 크기 유지 |

> **정직한 실측 인사이트**: 지연시간은 **`+2.76 ms`**로 매우 가벼워 속도 부담은 거의 없습니다. 반면 Hex JSON으로 5노드 공개키+서명을 통째로 넣으면 **`54.9 KB`**가 되므로, 향후 실운영(`Stage 2`) 전환 시에는 **공개키를 노드 로스터에 1회만 보관하고 응답에는 `Base64` 서명 + `32B witnessDigest`만 싣는 최적화**가 유리합니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 구현된 시스템 환경

### 1) 가시성 (Visibility)
* 감이 아니라 **실제 5대 독립 HTTP 노드에서 측정한 지연시간(`+2.76 ms`)과 증명 크기(`54.9 KB`)** 수치를 확보했습니다.
* `/health` 및 체크포인트 `.jsonl`에서 노드별 `sigScheme`과 `witnessDigest`가 명확히 구분됩니다.

### 2) 효율 (Efficiency)
* 기존 `ECDSA` 운영 모드는 플래그 기본값(`false`)으로 **0% 영향**을 받으면서, 언제든 환경변수 1개(`ENABLE_PQC_HYBRID_VALIDATOR=true`)로 5대 검증 노드 하이브리드 모드를 켜고 끌 수 있습니다.

### 3) 보안·장애 내성 효과 (Effect)
* 공격자가 `ECDSA` 서명을 완전히 통과하더라도 **`ML-DSA-65` 서명을 1바이트만 위조하면 정족수에서 즉시 탈락(`REJECTED`)**되는 이중 방어가 실제 네트워크에서 입증되었습니다.
* 1대 장애 시 정상 확정(`4/5`), 2대 장애 시 Split-Brain 방어(`3/5 REJECTED`) 모두 정상 동작합니다.

### 4) 현재 조성된 시스템 환경
* **완료된 것**: `Track A` 코드(`A-1`, `A-2`, `A-2 보완`) + `Track B` **`[공정 B-1]`**, **`[공정 B-2]`**, **`[공정 B-3]`**.
* **다음 공정**: **`[공정 B-4]`** 사용자 지갑 `HYBRID` 전환(`/api/user/upgrade-pqc-key`) & 다운그레이드 차단(`403`) PoC *(테스트넷/격리 스크립트 검증)*.


=================================================================================================


### [공정 B-4] 사용자 지갑 `HYBRID` 전환(`/upgrade-pqc-key`) & 다운그레이드 차단 PoC (테스트넷 전용)
* **목적**: 기존 `ECDSA_ONLY` 지갑의 무중단 `HYBRID` 업그레이드 및 다운그레이드 영구 차단(`403`)을 테스트넷에서 검증함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/routes/user.ts`
  * `BitWishNetwork_MiningSystem/server/scripts/test-pqc-upgrade-downgrade.ts` *(신규)*
* **세부 구현 명세**:
  1. `POST /api/user/upgrade-pqc-key` 신설 (`requireWalletAuth` + `authRateLimiter`): 기존 `ECDSA` 서명 **AND** 신규 `ML-DSA-65` 소유권 서명 동시 검증 통과 시 `pqcPublicKey` 영구 바인딩 + `sigScheme = 'HYBRID_ECDSA_MLDSA65_V1'`.
  2. 이미 `pqcPublicKey` 등록 시 **`403 PQC_KEY_IMMUTABLE`** 차단.
  3. `HYBRID`로 전환된 지갑이 `ECDSA_ONLY` 서명으로 송금/챌린지 시도 시 **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`** 차단.
* **완료 검증 기준**: 업그레이드 `200`, 덮어쓰기 `403 PQC_KEY_IMMUTABLE`, 다운그레이드 `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`, `ECDSA`만 위조 시 `403 INVALID_SIGNATURE`, `ML-DSA`만 위조 시 `403 INVALID_PQC_SIGNATURE`.


==========


**[공정 B-4] 사용자 지갑 `HYBRID` 전환(`/upgrade-pqc-key`) 및 다운그레이드 차단 PoC (테스트넷 전용)** 작업과 통합 검증을 완료했습니다.

---

### 1. 수정 · 신설 파일

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts) | `POST /api/user/upgrade-pqc-key` 신설 (`requireWalletAuth` 필수, `ECDSA` + `ML-DSA-65` 이중 소유권 검증 통과 시 1회성 영구 바인딩, 재호출 `403 PQC_KEY_IMMUTABLE` 차단). `POST /api/user/auth/verify`에 `assertNoDowngrade()` 및 `ML-DSA-65` 검증 연동 |
| 수정 | [index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts) | `app.use('/api/user/upgrade-pqc-key', authRateLimiter);` 1줄 추가 (분당 30회 제한) |
| 수정 | [transaction.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/transaction.ts) | 요청 본문의 선택 파라미터 `pqcSignature`, `sigScheme`을 `feeDistributionEngine.executeP2PTransfer()`로 전달 |
| 수정 | [FeeDistributionEngine.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/FeeDistributionEngine.ts) | `TESTNET` 송금 분기에 `HYBRID` 지갑 다운그레이드 차단(`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`), `ML-DSA-65` 위조 차단(`403 INVALID_PQC_SIGNATURE`), `sigScheme` 및 `witnessDigest` 저장 추가 *(기존 `ECDSA_ONLY` 지갑 및 `MAINNET` 분기 동작 무변경)* |
| 신설 | [test-pqc-upgrade-downgrade.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-pqc-upgrade-downgrade.ts) | 11개 시나리오 자동 검증 스크립트 (`finally` 블록에서 테스트 지갑·트랜잭션 자동 정리) |

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **통합 PoC 검증** (`npx ts-node --project server/tsconfig.json server/scripts/test-pqc-upgrade-downgrade.ts`): **11/11 PASS (`exit 0`)**

| # | 검증 시나리오 | 기대 결과 | 실측 결과 |
| :-: | :--- | :--- | :--- |
| 1 | `upgrade-pqc-key`: 유효 `ECDSA` + 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** (`403 INVALID_PQC_SIGNATURE`) |
| 2 | `upgrade-pqc-key`: 위조 `ECDSA` + 유효 `ML-DSA-65` | `403 INVALID_SIGNATURE` | **PASS** (`403 INVALID_SIGNATURE`) |
| 3 | `upgrade-pqc-key`: 유효 `ECDSA` + 유효 `ML-DSA-65` | `200` / `HYBRID_ECDSA_MLDSA65_V1` | **PASS** (`200`, `sigScheme=HYBRID_ECDSA_MLDSA65_V1`) |
| 4 | `upgrade-pqc-key`: 이미 바인딩된 지갑 덮어쓰기 재호출 | `403 PQC_KEY_IMMUTABLE` | **PASS** (`403 PQC_KEY_IMMUTABLE`) |
| 5 | `/api/user/auth/verify`: `HYBRID` 지갑 `ECDSA_ONLY` 로그인 | `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN` | **PASS** (`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`) |
| 6 | `/api/user/auth/verify`: `HYBRID` 지갑 + 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** (`403 INVALID_PQC_SIGNATURE`) |
| 7 | `/api/user/auth/verify`: `HYBRID` 지갑 + 유효 이중 서명 | `200` (JWT 발급) | **PASS** (`200`, `sigScheme=HYBRID_ECDSA_MLDSA65_V1`) |
| 8 | `TESTNET` 송금: `HYBRID` 지갑 `ECDSA_ONLY` 시도 | `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN` | **PASS** (`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`) |
| 9 | `TESTNET` 송금: `HYBRID` 지갑 + 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** (`403 INVALID_PQC_SIGNATURE`) |
| 10 | `TESTNET` 송금: `HYBRID` 지갑 + 유효 이중 서명 | `200` | **PASS** (`200`, `txHash=0x3f5729e6...`) |
| 11 | `Transaction` 문서 `sigScheme` 및 `witnessDigest` 저장 | `HYBRID` + 32B 해시 일치 | **PASS** (`digest=5f948e94e2c38079...`) |

> ※ 참고: 로컬 MongoDB 접속이 필요한 검증 스크립트는 표준 샌드박스에서 차단되어 승인 실행(`BypassSandbox`)으로 수행했습니다.

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 시스템 환경)

* **가시성 (Visibility)**
  * 업그레이드 시 `[PQC Upgrade]` 서버 로그와 DB `users.sigScheme`, `users.pqcPublicKey`, `users.pqcKeyBoundAt` 필드로 전환 여부를 즉시 확인할 수 있습니다.
  * `TESTNET` 트랜잭션에는 `sigScheme`과 `witnessDigest`(`SHA-256(ecdsaSig || mlDsa65Sig)`)가 기록되어, 어떤 서명 체계로 처리된 거래인지 원장에서 명확히 구분됩니다.
  * 거부 사유가 `INVALID_SIGNATURE`, `INVALID_PQC_SIGNATURE`, `PQC_KEY_IMMUTABLE`, `SIG_SCHEME_DOWNGRADE_FORBIDDEN` 4종 오류 코드로 분리되어 원인 추적이 단순합니다.

* **효율 (Efficiency)**
  * 기존 `ECDSA_SECP256K1_V1` 지갑은 `ML-DSA-65` 검증 분기를 전혀 타지 않으므로 연산 오버헤드 증가가 없습니다.
  * `ML-DSA-65` 공개키(`1952B` = `3904` hex)와 서명(`3309B` = `6618` hex)의 형식·길이 검증을 암호 검증 이전에 먼저 수행해 잘못된 요청을 빠르게 차단합니다.
  * 대용량 서명 원문을 머클 루트/인덱스 키에 넣지 않고 `witnessDigest`(32바이트)로 분리 저장해 기존 해시 구조를 유지했습니다.

* **효과 (Effect / Security)**
  * **1회성 불변 전환**: 기존 `ECDSA` 개인키와 신규 `ML-DSA-65` 개인키를 **동시에** 증명해야만 전환되며, 등록 후에는 덮어쓰기가 `403 PQC_KEY_IMMUTABLE`로 영구 차단됩니다.
  * **다운그레이드 원천 차단**: 한 번 `HYBRID`로 전환된 지갑은 구형 `ECDSA_ONLY` 서명만으로 로그인하거나 `TESTNET` 송금을 시도해도 `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`으로 즉시 거부됩니다.
  * **이중 서명 무결성**: `ECDSA`와 `ML-DSA-65` 중 어느 하나만 위조되어도 전환·로그인·`TESTNET` 송금이 모두 거부됩니다.

* **현재 구현된 시스템 환경 (정직한 범위 명시)**
  * Track A(`A-1`, `A-2`, `A-2 보완`)와 Track B(`B-1`~`B-4`) 백엔드·검증 노드·테스트넷 PoC 기반이 모두 갖춰졌습니다.
  * **아직 미적용인 범위**:
    * 사용자 화면(프론트엔드 지갑 UI)에서 `ML-DSA-65` 키 파생·업그레이드·이중 서명 전송을 수행하는 연동은 다음 단계(Stage 2) 범위입니다.
    * `MAINNET` 송금 분기는 이번 B-4(테스트넷 전용 PoC) 범위에서 제외되어 기존 `ECDSA` 동작을 그대로 유지하고 있습니다.
    * `A-3`(실서버 TLS/Nginx/Replica Set/운영 `.env`)는 배포 시점 체크리스트 항목으로 대기 중입니다.


=================================================================================================


## 검증 및 승인 게이트 요약

```mermaid
flowchart LR
    A["Track A (공정 A-1 ~ A-3)<br/>현행 고전·운영 보안 Blocker 해소"] --> G1{"Gate 1:<br/>폐쇄형 메인넷 보안 승인"}
    B1["Track B-1: HKDF 벡터"] --> B2["Track B-2: sigScheme 스키마"]
    B2 --> B3["Track B-3: 5대 노드 Hybrid PoC"]
    B3 --> B4["Track B-4: 지갑 전환·다운그레이드 차단 PoC"]
    G1 --> G2{"Gate 2:<br/>Stage 2 HYBRID 실전 도입 승인"}
    B4 --> G2
```

* **원칙**: `Track B`는 `Track A`를 기다리지 않고 **격리된 PoC**로 병행 검증할 수 있으나, **실전 메인넷 활성화(`Stage 2`)는 반드시 `Gate 1`과 `Gate 2`를 모두 통과한 뒤**에만 집행합니다.


==========


# 🟢 Stage 2 — `HYBRID` (`ECDSA + ML-DSA-65`) 실전 도입 공정 (`Gate 1` + `Gate 2` 통과 후 착수)

> **목표**: 실제 웹 지갑 · 백엔드 · 5대 검증 노드에서 `ECDSA + ML-DSA-65` 이중 서명을 정식 운영으로 전환합니다. *(기존 `24단어` 니모닉, `BW...` 주소, PoW 채굴, 추천/KYC/수수료 규칙은 100% 유지)*


==========


### [공정 C-1] 프론트엔드 지갑(`CreateWalletModal`, `WalletService`, `SigningService`) 하이브리드 연동
* **목적**: 신규 지갑 생성 시 기존 24단어 시드에서 `HKDF-SHA256`으로 `ML-DSA-65` 키쌍을 함께 파생해 공개키를 즉시 영구 등록.
* **대상 파일**: `SigningService.ts`, `WalletService.ts`, `CreateWalletModal.tsx`, `server/controllers/UserController.ts`
* **세부 구현 명세**:
  1. `SigningService`에 `deriveHybridKeyPairFromMnemonic(phrase)` 추가 (`HKDF-SHA256`, `BITWISH|V1|ML-DSA-65|USER_SIGNING_SEED`).
  2. `sig_policy.newWalletRequireHybrid === true`일 때 `register` 페이로드에 `signingPublicKey`, `proofSignature`, `pqcPublicKey`, `pqcProofSignature`, `sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'`를 함께 전송.
* **완료 검증 기준**: 신규 지갑 생성 직후 DB `users.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1'` 및 `pqcPublicKey` 영구 저장 확인.


==========


**[공정 C-1] 프론트엔드 지갑(`SigningService`, `WalletService`, `ApiService`) 및 백엔드(`SystemConfig`, `UserController`, `user.ts`) 하이브리드 연동** 초정밀 작업 완료 보고서를 보고드립니다.

---

### 1. 수정 · 신설 파일

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [SystemConfig.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/SystemConfig.ts) | `ISigPolicyConfig`, `SIG_POLICY_KEY` (`sig_policy`), `DEFAULT_SIG_POLICY` (`newWalletRequireHybrid: false`, `allowLegacyUpgrade: true`), `getSigPolicy()`, `saveSigPolicy()` 추가 |
| 수정 | [user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts) | 공개 정책 조회 API **`GET /api/user/sig-policy`** 신설 (`newWalletRequireHybrid`, `allowLegacyUpgrade` 반환) |
| 수정 | [UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts) | `register()`에서 `pqcPublicKey`, `pqcProofSignature`, `sigScheme` 수신 및 검증: 형식(`1952B`/`3309B` Hex) 및 `ML-DSA-65` 소유권 서명 검증 통과 시 `$setOnInsert`에 `sigScheme: 'HYBRID_ECDSA_MLDSA65_V1'`, `pqcPublicKey`, `pqcKeyBoundAt` 영구 저장. `sig_policy.newWalletRequireHybrid === true`일 때 PQC 키 누락 시 **`400 PQC_KEY_REQUIRED`**, 서명 위조 시 **`403 INVALID_PQC_SIGNATURE`** 차단 *(정책 `false`일 때는 기존 `ECDSA_ONLY` 하위 호환 100% 보존)* |
| 수정 | [SigningService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/SigningService.ts) | 브라우저 WebCrypto API(`crypto.subtle` `HKDF-SHA256`, `salt='BitWishNetwork-PQC-KDF-Salt-v1'`, `info='BITWISH\|V1\|ML-DSA-65\|USER_SIGNING_SEED'`) 기반 `deriveHybridKeyPairFromMnemonic(phrase)`, `signPqcPayload()`, `signPqcBindingProof()` 추가 *(기존 `deriveKeyPairFromMnemonic()` 무변경)* |
| 수정 | [ApiService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/ApiService.ts) | `getSigPolicy()` 추가 (조회 실패 시 안전 기본값 `newWalletRequireHybrid: false` 폴백) |
| 수정 | [WalletService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts) | `createWallet()`에서 `apiService.getSigPolicy()` 조회 후, `newWalletRequireHybrid === true`이면 `deriveHybridKeyPairFromMnemonic()`으로 `ECDSA` + `ML-DSA-65` 키쌍 및 소유권 증명 서명을 함께 생성해 `/api/user/register`로 전송 *(정책 `true` 상태에서 등록 실패 시 예외 전파, `false`면 기존과 동일하게 동작)* |
| 신설 | [test-c1-hybrid-register.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-c1-hybrid-register.ts) | 6개 시나리오 자동 검증 스크립트 (`finally`에서 생성한 테스트 지갑·`MiningState`·`Transaction` 및 `sig_policy` 원상 복구) |

> **※ `CreateWalletModal.tsx` 미수정 사유 (정직한 사실)**: `CreateWalletModal.tsx`는 이미 `walletService.createWallet(seedPhrase, chosenPassword, referralCode)`만 호출하고 오류(`err.message`)를 화면에 그대로 표시하는 구조입니다. 따라서 별도 UI 수정 없이도 `WalletService.ts` 연동만으로 정책 전환 및 에러 표출이 그대로 동작합니다.

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **프론트엔드 타입체크** (`npx tsc --project tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
3. **웹팩 프로덕션 빌드** (`npm run build`): **컴파일 성공 (`exit 0`, `@noble/post-quantum` + WebCrypto HKDF 브라우저 번들링 통과)**
   *(기존 이미지/번들 크기 경고 3건은 이전부터 있던 사항이며 신규 오류 0건)*
4. **신규 지갑 HYBRID 등록 통합 검증** (`test-c1-hybrid-register.ts`): **6/6 PASS (`exit 0`)**

| # | 검증 시나리오 | 기대 결과 | 실측 결과 |
| :-: | :--- | :--- | :--- |
| 1 | `GET /api/user/sig-policy` 안전 기본값 조회 | `200` / `newWalletRequireHybrid: false` | **PASS** (`200`, `false`) |
| 2 | 정책 `ON` 상태에서 PQC 키 누락 `register` | `400 PQC_KEY_REQUIRED` | **PASS** (`400 PQC_KEY_REQUIRED`) |
| 3 | 정책 `ON` 상태에서 위조 `ML-DSA-65` 소유권 서명 | `403 INVALID_PQC_SIGNATURE` | **PASS** (`403 INVALID_PQC_SIGNATURE`) |
| 4 | 정책 `ON` 상태에서 유효 `HYBRID` 신규 지갑 등록 | `201 Created` | **PASS** (`201`) |
| 5 | DB `users.sigScheme` / `pqcPublicKey` / `pqcKeyBoundAt` 영구 저장 | `HYBRID_ECDSA_MLDSA65_V1` / `3904`자 Hex / 날짜 기록 | **PASS** (`sigScheme=HYBRID_ECDSA_MLDSA65_V1`, `pubLen=3904`) |
| 6 | 정책 `OFF` 복귀 후 기존 `ECDSA_ONLY` 신규 등록 | `201` / `ECDSA_SECP256K1_V1` | **PASS** (`201`, `sigScheme=ECDSA_SECP256K1_V1`) |

> ※ 참고: 로컬 MongoDB 접속이 필요한 검증 스크립트는 승인 실행(`BypassSandbox`)으로 수행했습니다.

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 구현된 시스템 환경)

* **가시성 (Visibility)**
  * DB `systemconfigs` 컬렉션의 `sig_policy` 문서와 공개 API `GET /api/user/sig-policy`로 **신규 지갑 `HYBRID` 강제 적용 여부**를 언제든 한눈에 확인할 수 있습니다.
  * 신규 지갑 등록 직후 DB `users` 문서에 `sigScheme`, `pqcPublicKey`(`3904`자 Hex), `pqcKeyBoundAt`이 명확히 기록되어 구형 지갑과 즉시 구분됩니다.
  * 실패 사유가 `PQC_KEY_REQUIRED`(키 누락), `INVALID_PQC_SIGNATURE`(서명 위조), `INVALID_PQC_PUBLIC_KEY`(형식 불일치)로 분리됩니다.

* **효율 (Efficiency)**
  * 기존 `24단어` 니모닉과 `BW...` 주소 생성 체계를 바꾸지 않고, 브라우저 표준 WebCrypto `HKDF-SHA256`으로 `ML-DSA-65` 키쌍을 결정론적으로 파생합니다. *(서버로 니모닉이나 개인키가 전송되지 않음)*
  * `DEFAULT_SIG_POLICY.newWalletRequireHybrid` 기본값이 `false`이므로, 다음 공정(`[공정 C-2]` 이중 서명 로그인/송금 UI 연동)이 끝나기 전까지 **현재 사이트에서 지갑 생성·열기·송금에 아무런 오류가 나지 않습니다.**

* **효과 (Effect / Security)**
  * **생성 시점부터 양자내성 공개키 바인딩**: `sig_policy.newWalletRequireHybrid = true` 전환 즉시 모든 신규 지갑이 생성 시점부터 `ECDSA` + `ML-DSA-65` 공개키를 동시에 영구 등록합니다.
  * **위조 차단**: `ML-DSA-65` 소유권 증명 서명을 1바이트라도 위조하면 DB에 아예 저장되지 않고 `403 INVALID_PQC_SIGNATURE`로 거부됩니다.
  * **동일 키 복원 보장**: `pqcKdf.ts`(백엔드 Node.js `crypto.hkdfSync`)와 `SigningService.ts`(프론트엔드 브라우저 `crypto.subtle`)가 동일한 `salt`/`info` 규격을 사용하므로, 나중에 24단어로 복원해도 똑같은 양자 키쌍이 재파생됩니다.

* **현재 구현된 시스템 환경 (정직한 범위 명시)**
  * 완료: `Track A (A-1, A-2, A-2 보완)` + `Track B (B-1~B-4)` + **`Stage 2 [공정 C-1]`**.
  * 현재 `sig_policy.newWalletRequireHybrid`는 **`false` (안전 대기)** 상태입니다.
    *(이유: 바로 `true`로 켜면 아직 로그인/송금 화면이 이중 서명을 안 보내는 `[공정 C-2]` 완료 전까지 신규 지갑이 로그인·송금을 못 하게 되기 때문입니다.)*
  * 다음 차례: **`[공정 C-2]`** (`WalletAuthModal`, `TransferModal` 및 백엔드 로그인/송금 이중 서명 `AND` 검증 연동) → **`[공정 C-3]`** (기존 지갑 자발 업그레이드 버튼 + 5대 검증 노드 활성화). 다음 지시 대기하겠습니다.


=================================================================================================


### [공정 C-2] 송금 · 챌린지 로그인 이중 서명(`AND` 검증) 및 다운그레이드 차단 적용
* **목적**: `HYBRID` 지갑은 `ECDSA`와 `ML-DSA-65` 두 서명이 **모두 유효할 때만** 송금·로그인이 통과되도록 실전 적용.
* **대상 파일**: `TransferModal.tsx`, `WalletAuthModal.tsx`, `server/routes/user.ts`, `server/services/FeeDistributionEngine.ts`
* **세부 구현 명세**:
  1. `POST /api/user/auth/verify` 및 `POST /api/transactions/transfer`에서 `user.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1'`이면 `pqcSignature` 필수(`400 PQC_SIGNATURE_REQUIRED`).
  2. `ECDSA` 서명 검증 **AND** `ML-DSA-65` 서명 검증 모두 통과 시에만 승인, 한쪽이라도 실패 시 `403` 즉시 거부.
  3. `HYBRID` 계정이 `ECDSA_ONLY`로 요청 시 **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`** 영구 차단.
* **완료 검증 기준**: 정상 이중 서명 `200`, 한쪽 위조 `403`, 다운그레이드 시도 `403` 실측 PASS.


==========


**[공정 C-2] 송금 · 챌린지 로그인 이중 서명(`AND` 검증) 및 다운그레이드 차단 적용** 작업과 통합 검증을 완료했습니다.

---

### 1. 수정 파일 및 핵심 변경 내용

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts) | `GET /api/user/status/:walletAddress` 화이트리스트 응답에 `sigScheme` 추가 *(클라이언트가 해당 지갑이 `HYBRID`인지 정확히 식별)* |
| 수정 | [user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts) | `POST /api/user/auth/verify` 보강:<br>• `HYBRID` 명시 요청 + `pqcSignature` 누락 → **`400 PQC_SIGNATURE_REQUIRED`**<br>• `ECDSA_ONLY` 또는 `sigScheme` 생략(다운그레이드 시도) → **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`**<br>• `HYBRID` 지갑에서 `ECDSA` 위조 → **`403 INVALID_SIGNATURE`**<br>• `HYBRID` 지갑에서 `ML-DSA-65` 위조 → **`403 INVALID_PQC_SIGNATURE`**<br>• 두 서명 모두 유효 시에만 JWT 발급(`200`) |
| 수정 | [FeeDistributionEngine.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/FeeDistributionEngine.ts) | **`TESTNET` + `MAINNET` 양쪽 모두**에 동일 규칙 적용:<br>• `HYBRID` 명시 요청 + `pqcSignature` 누락 → **`400 PQC_SIGNATURE_REQUIRED`**<br>• `ECDSA_ONLY` 다운그레이드 시도 → **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`**<br>• `ECDSA` 위조 → **`403 INVALID_SIGNATURE`**, `ML-DSA-65` 위조 → **`403 INVALID_PQC_SIGNATURE`**<br>• `MAINNET` `Transaction` 문서에도 `sigScheme` 및 `witnessDigest` 저장 |
| 수정 | [WalletService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts) | `restoreWalletWithMnemonicOnly()`에서 `serverData?.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1'`일 때 `deriveHybridKeyPairFromMnemonic()`으로 `ECDSA` + `ML-DSA-65` **이중 서명**을 생성해 `/api/user/auth/verify`에 전송 |
| 수정 | [TransferModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx) | 송금 시 `serverUser.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1'`이면 `ECDSA` + `ML-DSA-65` **이중 서명**을 생성해 `/api/transactions/transfer`에 전송 + `PQC_SIGNATURE_REQUIRED`, `INVALID_PQC_SIGNATURE`, `SIG_SCHEME_DOWNGRADE_FORBIDDEN` 4개국어 에러 안내 추가 |
| 보강 | [test-pqc-upgrade-downgrade.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-pqc-upgrade-downgrade.ts) | `5-1`(로그인 `pqcSignature` 누락 `400`), `5-2`(로그인 `ECDSA` 위조 `403`), `8-1`(`TESTNET` 송금 `pqcSignature` 누락 `400`) 검증 3건 추가 |

> **※ `WalletAuthModal.tsx` 미수정 사유 (정직한 사실)**: `WalletAuthModal.tsx`는 로그인 시 `walletService.restoreWalletWithMnemonicOnly()`를 호출하고 오류 메시지를 그대로 표출하는 구조입니다. 따라서 실제 서명·검증 호출이 있는 `WalletService.ts`를 수정함으로써 모달 UI 변경 없이 이중 서명 로그인이 그대로 작동합니다.

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **프론트엔드 타입체크** (`npx tsc --project tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
3. **웹팩 프로덕션 빌드** (`npm run build`): **컴파일 성공 (`exit 0`)** *(기존 이미지/번들 크기 경고 3건 외 신규 오류 0건)*
4. **이중 서명 및 다운그레이드 차단 통합 검증** (`test-pqc-upgrade-downgrade.ts`): **14/14 PASS (`exit 0`)**

| # | 검증 시나리오 | 기대 결과 | 실측 결과 |
| :-: | :--- | :--- | :--- |
| 1 | `upgrade-pqc-key`: 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** |
| 2 | `upgrade-pqc-key`: 위조 `ECDSA` | `403 INVALID_SIGNATURE` | **PASS** |
| 3 | `upgrade-pqc-key`: 유효 이중 서명 | `200` / `HYBRID_ECDSA_MLDSA65_V1` | **PASS** |
| 4 | `upgrade-pqc-key`: 덮어쓰기 재호출 | `403 PQC_KEY_IMMUTABLE` | **PASS** |
| 5 | 로그인: `HYBRID` 지갑 `ECDSA_ONLY` 다운그레이드 | `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN` | **PASS** |
| 5-1 | 로그인: `HYBRID` 명시 + `pqcSignature` 누락 | `400 PQC_SIGNATURE_REQUIRED` | **PASS** |
| 5-2 | 로그인: `HYBRID` + 위조 `ECDSA` | `403 INVALID_SIGNATURE` | **PASS** |
| 6 | 로그인: `HYBRID` + 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** |
| 7 | 로그인: `HYBRID` + 유효 이중 서명 | `200` (JWT 발급) | **PASS** |
| 8 | `TESTNET` 송금: `ECDSA_ONLY` 다운그레이드 | `403 SIG_SCHEME_DOWNGRADE_FORBIDDEN` | **PASS** |
| 8-1 | `TESTNET` 송금: `HYBRID` 명시 + `pqcSignature` 누락 | `400 PQC_SIGNATURE_REQUIRED` | **PASS** |
| 9 | `TESTNET` 송금: 위조 `ML-DSA-65` | `403 INVALID_PQC_SIGNATURE` | **PASS** |
| 10 | `TESTNET` 송금: 유효 이중 서명 | `200` (`txHash` 생성) | **PASS** |
| 11 | `Transaction` 문서 `sigScheme`·`witnessDigest` 저장 | `HYBRID` + 32B 해시 일치 | **PASS** |

> ※ 참고: 로컬 MongoDB 접속이 필요한 검증 스크립트는 승인 실행(`BypassSandbox`)으로 수행했습니다. `MAINNET` 송금 분기는 코드 수준으로 동일 적용·타입체크 완료했으며, 실전 `MAINNET` 잔액 송금 E2E는 테스트 데이터 보호를 위해 별도 모의 스크립트로 실행하지 않았습니다.

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 구현된 시스템 환경)

* **가시성 (Visibility)**
  * `GET /api/user/status/:walletAddress`에서 `sigScheme`이 반환되어 프론트엔드와 운영 점검 시 어떤 지갑이 `HYBRID`인지 즉시 구분됩니다.
  * `TransferModal.tsx`에서 `PQC_SIGNATURE_REQUIRED`, `INVALID_PQC_SIGNATURE`, `SIG_SCHEME_DOWNGRADE_FORBIDDEN` 3종 오류를 **한·영·일·중 4개국어**로 명확하게 안내합니다.
  * `TESTNET`과 `MAINNET` 트랜잭션 문서 모두에 `sigScheme`과 `witnessDigest`(32바이트)가 기록됩니다.

* **효율 (Efficiency)**
  * 기존 `ECDSA_SECP256K1_V1` 지갑은 `ML-DSA-65` 키 파생이나 검증을 전혀 수행하지 않으므로 **기존 지갑의 속도·동작에 변화가 없습니다.**
  * `HYBRID` 지갑만 로그인·송금 시 브라우저에서 `deriveHybridKeyPairFromMnemonic()`으로 이중 서명을 생성해 전송합니다.

* **효과 (Effect / Security)**
  * **`AND` 이중 서명 강제**: `HYBRID` 지갑은 `ECDSA`와 `ML-DSA-65` 두 서명이 **모두 유효**해야만 로그인과 송금(`TESTNET`·`MAINNET`)이 통과됩니다. 어느 한쪽이라도 위조되면 즉시 **`403`** 거부됩니다.
  * **누락·다운그레이드 분리 차단**: `HYBRID` 요청에서 양자 서명을 빼면 **`400 PQC_SIGNATURE_REQUIRED`**, 구형 `ECDSA_ONLY` 방식으로 내려보내면 **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`**으로 영구 차단됩니다.

* **현재 구현된 시스템 환경**
  * 완료: `Track A (A-1, A-2, A-2 보완)` + `Track B (B-1~B-4)` + **`Stage 2 [공정 C-1]`** + **`Stage 2 [공정 C-2]`**.
  * 이제 **신규 지갑 `HYBRID` 등록(`C-1`) + `HYBRID` 로그인/송금 이중 서명(`C-2`)** 양쪽이 모두 프론트엔드와 백엔드에 연결되었습니다.


=================================================================================================


### [공정 C-3] 기존 지갑 자발 전환 UI 및 5대 검증 노드 실전 활성화
* **목적**: 기존 `ECDSA_ONLY` 지갑 사용자가 원클릭으로 `HYBRID`로 전환하고, 5대 검증 노드가 실운영에서 이중 합의 서명을 집행.
* **대상 파일**: `MyWalletModal.tsx` (설정 탭), `validator-node.ts`, `MultiValidatorConsensusService.ts`, 실서버 `.env`
* **세부 구현 명세**:
  1. `MyWalletModal.tsx` 설정 탭에 **`양자내성(HYBRID) 보안 업그레이드`** 버튼 추가 → `/api/user/upgrade-pqc-key` 호출.
  2. 5대 검증 노드에 `ENABLE_PQC_HYBRID_VALIDATOR=true` 적용 및 블록 문서 내 `witnessDigest` 분리 저장 실운영 반영.
  3. 관리자 대시보드에 전체 활성 지갑 대비 `HYBRID` 전환율(%) 모니터링 지표 추가.
* **완료 검증 기준**: 기존 `ECDSA_ONLY` 지갑 1회 전환 후 재로그인/송금 정상, 검증 노드 `5/5` 및 `4/5` `FINALIZED` 실측.


==========


**[공정 C-3] 기존 지갑 자발 전환 UI · 블록 `witnessDigest` 저장 · 5대 검증 노드 하이브리드 합의 · 관리자 전환율 모니터링** 작업과 검증을 완료했습니다.

---

### 1. 수정 파일 및 핵심 변경 내용

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx) | • `walletData` 상태에 `sigScheme` 추가 (`GET /api/user/status` 연동)<br>• **설정 탭**에 **`양자내성(HYBRID) 보안 업그레이드`** 섹션 및 원클릭 버튼 신설<br>• 2차 비밀번호로 브라우저 메모리에서만 니모닉 복호화 → `deriveHybridKeyPairFromMnemonic()`으로 `ECDSA` + `ML-DSA-65` 이중 소유권 서명 생성 → `POST /api/user/upgrade-pqc-key` (`Authorization: Bearer <token>`) 호출<br>• 이미 전환된 지갑은 버튼 대신 `HYBRID_ECDSA_MLDSA65_V1 양자내성 보안 적용 완료` 초록 배지 표시 |
| 수정 | [MultiValidatorConsensusService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/MultiValidatorConsensusService.ts) | • `IConsensusResult`에 `sigScheme?`, `witnessDigest?` 필드 추가<br>• 각 검증 노드 합의 결과를 정렬·해시해 블록 단위 `witnessDigest`(`SHA-256`) 산출 후 반환 |
| 수정 | [BlockMiningService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/BlockMiningService.ts) | • `blocks` 컬렉션 저장 시 `consensus.sigScheme` 및 `consensus.witnessDigest` 분리 저장 반영 |
| 수정 | [admin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/admin.ts) | • `GET /api/admin/dashboard/stats`에 `hybridWallets`, `legacyWallets`, `hybridAdoptionRate`(%) 집계 추가 |
| 수정 | [AdminPage.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/AdminPage/AdminPage.tsx) | • 관리자 대시보드에 **`HYBRID 양자보안 전환율 (전환 수 / 전체)`** 모니터링 카드 추가 |

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **프론트엔드 타입체크** (`npx tsc --project tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
3. **웹팩 프로덕션 빌드** (`npm run build`): **컴파일 성공 (`exit 0`)** *(기존 이미지/번들 크기 경고 3건 외 신규 오류 0건)*
4. **5대 독립 검증 노드 `HYBRID` 합의 실측** (`test-validator-pqc-chaos.ts`): **5/5 시나리오 PASS (`exit 0`)**

| 시나리오 | 검증 내용 | 실측 결과 | 판정 |
| :-: | :--- | :--- | :---: |
| 1 | 5/5 정상 `HYBRID` 합의 | `FINALIZED (5/5)` | **PASS** |
| 2 | 1대 장애 (4/5 생존) | `FINALIZED (4/5)` | **PASS** |
| 3 | 2대 장애 (3/5 생존, Split-Brain 방어) | `REJECTED (3/5)` | **PASS** |
| 4 | `ECDSA` 정상 + `ML-DSA-65` 위조 (2대) | `REJECTED (3/5, 위조 2건 차단)` | **PASS** |
| 5 | 평균 지연시간 · 용량 실측 (5회 평균) | `ECDSA_ONLY` **`14.90 ms`** (`1,743 B`) vs `HYBRID` **`18.25 ms`** (`54,941 B`, Witness **`32 B`**) | **PASS** |

> **※ `.env` 변경 여부 정직 보고**: 로컬 `.env` 파일의 비밀값 보호 및 기존 개발 환경 안전을 위해 제가 `.env`를 임의로 수정하지 않았습니다. 실제 5대 검증 노드 하이브리드 모드를 켜실 때에는 `.env` *(또는 실서버 환경변수)*에 아래 1줄을 추가하고 검증 노드를 재시작하시면 됩니다.
> ```env
> ENABLE_PQC_HYBRID_VALIDATOR=true
> ```

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 구현된 시스템 환경)

* **가시성 (Visibility)**
  * **사용자**: `나의 지갑 → 설정` 탭에서 내 지갑이 구형(`ECDSA_ONLY`)인지 양자내성(`HYBRID`)으로 보호 중인지 배지로 즉시 확인할 수 있습니다.
  * **관리자**: `관리자 페이지 → 대시보드`에서 전체 지갑 중 몇 명(`%`)이 `HYBRID`로 전환했는지 실시간으로 볼 수 있습니다.
  * **블록 원장**: 확정 블록의 `consensus` 영역에 `sigScheme`과 `witnessDigest`(32바이트)가 기록되어 합의 체계를 추적할 수 있습니다.

* **효율 (Efficiency)**
  * 기존 `ECDSA_ONLY` 사용자는 별도 새 지갑을 만들거나 코인을 옮길 필요 없이 **기존 지갑 설정 탭에서 2차 비밀번호 입력 1회만으로** `HYBRID` 전환이 끝납니다.
  * 5대 검증 노드 `HYBRID` 합의 평균 지연 증가는 약 **`+3.35 ms`**(`14.90 ms → 18.25 ms`)로 체감 속도에 거의 영향이 없습니다.

* **효과 (Effect / Security)**
  * **전체 생명주기 완성**: **지갑 생성(`C-1`) → 로그인/송금 이중 서명 및 다운그레이드 차단(`C-2`) → 기존 지갑 자발 업그레이드 UI · 5대 노드 이중 합의 · 관리자 전환율 관제(`C-3`)**까지 `Stage 2` 전 구간이 연결되었습니다.
  * **1회성 불변 업그레이드**: `MyWalletModal`에서 업그레이드된 지갑은 즉시 DB `sigScheme = 'HYBRID_ECDSA_MLDSA65_V1'`로 고정되며, 이후 구형 `ECDSA_ONLY`로 내려가는 시도는 `403`으로 영구 차단됩니다.

* **현재 구현된 시스템 환경 & 대표님 눈 확인 순서**
  * **구현 완료**: `Track A (A-1, A-2, A-2 보완)` + `Track B (B-1~B-4)` + **`Stage 2 (C-1, C-2, C-3)`** 코드·빌드·자동 검증 전체 완료.
  * **브라우저 직접 확인 순서** *(원하실 때 테스트)*:
    1. 기존 지갑 로그인 → `나의 지갑 → 설정` 탭 하단의 **`양자내성(HYBRID) 보안 업그레이드`** 섹션에서 2차 비밀번호 입력 후 버튼 클릭 → 초록색 완료 배지 확인.
    2. 로그아웃 → 24단어 재로그인 → 정상 진입 확인 *(내부적으로 `ECDSA + ML-DSA-65` 이중 서명 인증 작동)*.
    3. `TESTNET` 송금 → 정상 체결 확인.
    4. 관리자 페이지 대시보드 → **`HYBRID 양자보안 전환율`** 카드 수치 증가 확인.


=================================================================================================


### [공정 C-4] 관리자 거버넌스 스위치 (`sig_policy`) 및 롤백 안전망
* **목적**: 코드 재배포 없이 신규 지갑 `HYBRID` 의무화 여부를 제어하고, 라이브러리/성능 이상 시 즉각 안전 완화 가능.
* **대상 파일**: `server/models/SystemConfig.ts`, `server/routes/admin.ts`
* **세부 구현 명세**:
  1. `SystemConfig`에 `sig_policy` (`{ newWalletRequireHybrid: boolean, stage: 'STAGE1_ECDSA' | 'STAGE2_HYBRID' | 'STAGE3_PQC_ONLY' }`) 추가.
  2. 관리자 전용(`requireAdminAuth`) `GET/POST /api/admin/security/sig-policy` 제공.
  3. *(단, 이미 `HYBRID`로 전환 완료된 개별 지갑의 다운그레이드는 스위치와 무관하게 계속 금지)*
* **완료 검증 기준**: 스위치 ON/OFF 시 신규 가입 동작 전환 확인, 기전환 `HYBRID` 지갑 다운그레이드 차단 유지.


==========


**[공정 C-4] 관리자 거버넌스 스위치(`sig_policy`) 및 롤백 안전망** 작업과 통합 검증을 완료했습니다.

---

### 1. 수정 · 신설 파일

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [SystemConfig.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/SystemConfig.ts) | `SigPolicyStage` 타입(`'STAGE1_ECDSA' \| 'STAGE2_HYBRID' \| 'STAGE3_PQC_ONLY'`) 및 `ISigPolicyConfig.stage` 추가 *(기본값 `'STAGE1_ECDSA'`, `newWalletRequireHybrid: false`)* |
| 수정 | [admin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/admin.ts) | `requireAdminAuth` 보호 하에 **`GET /api/admin/security/sig-policy`**(정책 + 전환율 `stats` 반환) 및 **`POST /api/admin/security/sig-policy`**(유효성 검사·변경 이력 로깅·즉시 롤백) 신설 |
| 수정 | [user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts) | 공개 `GET /api/user/sig-policy` 응답에 `stage` 필드 포함 |
| 신설 | [test-c4-sig-policy-switch.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-c4-sig-policy-switch.ts) | 9개 시나리오 자동 검증 스크립트 (`finally`에서 테스트 지갑·정책 원상 복구) |

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **거버넌스 스위치 & 롤백 안전망 통합 검증** (`test-c4-sig-policy-switch.ts`): **9/9 PASS (`exit 0`)**

| # | 검증 시나리오 | 기대 결과 | 실측 결과 |
| :-: | :--- | :--- | :--- |
| 1 | 무인증 `GET /api/admin/security/sig-policy` | `401` (`requireAdminAuth` 차단) | **PASS** (`401`) |
| 2 | 유효하지 않은 `stage` 값 전송 | `400 INVALID_SIG_POLICY_STAGE` | **PASS** (`400`) |
| 3 | 관리자 스위치 `ON` (`STAGE2_HYBRID`, `true`) | `200` 반영 | **PASS** (`200`, `STAGE2_HYBRID`) |
| 3-1 | 공개 `GET /api/user/sig-policy` 동기화 확인 | `true` / `STAGE2_HYBRID` | **PASS** |
| 4 | 스위치 `ON` 중 PQC 누락 신규 가입 | `400 PQC_KEY_REQUIRED` | **PASS** (`400`) |
| 5 | 관리자 스위치 `OFF` 롤백 (`STAGE1_ECDSA`, `false`) | `200` 반영 | **PASS** (`200`, `STAGE1_ECDSA`) |
| 6 | 스위치 `OFF` 중 `ECDSA_ONLY` 신규 가입 | `201` 허용 | **PASS** (`201`) |
| 7 | **롤백(`STAGE1_ECDSA`) 중 기전환 `HYBRID` 지갑 `ECDSA_ONLY` 로그인** | **`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`** | **PASS** (`403`) |
| 8 | 관리자 `GET` 전환율 `stats` 반환 | `totalUsers`, `hybridWallets`, `hybridAdoptionRate` | **PASS** |

> ※ 참고: 로컬 MongoDB 접속이 필요한 검증 스크립트는 승인 실행(`BypassSandbox`, `$env:PORT='5056'`)으로 수행했습니다.

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 구현된 시스템 환경)

* **가시성 (Visibility)**
  * 관리자는 `GET /api/admin/security/sig-policy` 호출 한 번으로 현재 전환 단계(`stage`), 신규 `HYBRID` 의무화 여부(`newWalletRequireHybrid`), 전체 지갑 대비 전환율(`stats`)을 동시에 확인합니다.
  * 정책 변경 시 서버 콘솔에 `[Admin Sig Policy]` 로그로 변경자 이메일과 변경 값이 즉시 기록됩니다.

* **효율 (Efficiency)**
  * **코드 재배포·서버 재시작 없이** API 호출 한 번으로 신규 지갑의 `HYBRID` 의무화 `ON/OFF` 및 롤백을 즉시 제어할 수 있습니다.
  * 라이브러리 오류나 예상치 못한 성능 이슈 발생 시 `STAGE1_ECDSA`로 즉시 완화해 **신규 가입 장애를 차단**할 수 있습니다.

* **효과 (Effect / Security)**
  * **관리자 권한 격리**: `requireAdminAuth`로 보호되어 비인가 외부인의 정책 변경은 **`401`/`403`**으로 차단됩니다.
  * **롤백 시에도 보안 불변성 유지**: 스위치를 `STAGE1_ECDSA`로 되돌려 신규 가입만 완화하더라도, **이미 `HYBRID`로 전환 완료된 개별 지갑은 다운그레이드가 계속 금지(`403 SIG_SCHEME_DOWNGRADE_FORBIDDEN`)**됩니다.

* **현재 구현된 시스템 환경 (`Stage 2` 완료)**
  * `Track A` (`A-1`, `A-2`, `A-2 보완`, `A-3 점검표/지침서 Rev 1.1`)
  * `Track B` (`B-1`, `B-2`, `B-3`, `B-4`)
  * **`Stage 2` (`C-1`, `C-2`, `C-3`, `C-4`) 전체 완료**
  * 기본 정책 상태는 안전하게 `stage: 'STAGE1_ECDSA'`, `newWalletRequireHybrid: false`로 유지되어 있습니다. 실전 전환 시점에 관리자가 `POST /api/admin/security/sig-policy`로 `newWalletRequireHybrid: true`, `stage: 'STAGE2_HYBRID'`를 켜면 즉시 전 신규 지갑에 적용됩니다.


=================================================================================================


### [공정 C-5] `MyWalletModal` 양자내성(`HYBRID`) 업그레이드 UX 안내 문구 개선 (4개국어) 및 관리자 전환율 모수 정합화(시스템 금고 제외)
* **수립 일자**: 2026-12-27 *(대표님 실전 화면 확인 중 발견 2건 통합)*
* **근본 원인**:
  1. [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx) 설정 탭의 **`양자내성(HYBRID) 보안 업그레이드`** 완료 배지가 전문 용어(`HYBRID_ECDSA_MLDSA65_V1`)만 단문으로 표시하여, 일반 사용자가 *"내 2차 비밀번호는 사라진 건가? 24단어 니모닉보다 양자 설정이 위인가? 실제로 뭐가 바뀐 건가?"*라고 오해할 수 있는 UX 공백이 존재함.
  2. [admin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/admin.ts) (`GET /api/admin/dashboard/stats`, `GET /api/admin/security/sig-policy`)가 `HYBRID` 전환율 분모로 `User.countDocuments({})`(시스템 금고 지갑 `5개` 포함, 총 `8개`)를 사용하여, 실제 일반 사용자 전환율(`1 / 3 = 33.33%`)이 아닌 **`1 / 8 (12.50%)`**로 왜곡 표시됨.
* **목적**:
  * 일반 사용자와 비개발자도 한눈에 이해할 수 있도록 **4개국어(한국어·영어·일본어·중국어)** 안내 문구와 전환 전/후 핵심 정보를 명확히 표출함.
  * 관리자 `HYBRID` 전환율 집계에서 **전환 대상이 아닌 시스템 금고 지갑(`isSystemWallet: true`)을 제외**해 정확한 일반 사용자 전환율을 제공함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx` *(설정 탭 PQC 업그레이드 섹션 UI 텍스트만 수정)*
  * `BitWishNetwork_MiningSystem/server/routes/admin.ts` *(`GET /dashboard/stats`, `GET /security/sig-policy` 집계 쿼리만 수정)*
  * `BitWishNetwork_MiningSystem/src/components/AdminPage/AdminPage.tsx` *(전환율 카드 분모 필드 연결 및 가독성 색상 정리)*
* **세부 구현 명세**:
  1. **`MyWalletModal.tsx` 업그레이드 전(입력창 상단) 안내 문구 보강 (4개국어)**:
     * *"2차 비밀번호는 본인 확인용으로만 사용되며, 업그레이드 후에도 **기존 2차 비밀번호 · 24단어 니모닉 · 지갑 주소(`BW...`)는 그대로 유지**됩니다."*
     * *"기존 단일 서명(`ECDSA`)에서 **기존 서명 + 양자내성 서명(`ML-DSA-65`) 이중 보안**으로 강화됩니다. (전환 후 구형으로 되돌릴 수 없음)"*
  2. **`MyWalletModal.tsx` 업그레이드 완료 후 녹색 배지 문구 개편 (4개국어)**:
     * 제목: **`✅ 양자내성 이중 보안 적용 완료 (HYBRID)`**
     * 항목 3줄 명확 표기:
       1. `• 기존 2차 비밀번호 · 24단어 니모닉 · 지갑 주소(BW...)는 그대로 유지됩니다.`
       2. `• 로그인 및 송금 시 자동으로 기존 서명 + 양자내성 서명(ML-DSA-65) 2중 확인이 작동합니다.`
       3. `• 24단어 니모닉이 여전히 원본 마스터 키이므로 기존처럼 안전하게 보관해 주십시오.`
  3. **`server/routes/admin.ts` 시스템 금고 지갑 제외 집계**:
     * `eligibleUserFilter = { isSystemWallet: { $ne: true } }` 조건으로 일반 사용자 수(`eligibleUsers`) 및 전환 완료 수(`hybridWallets`)를 산출.
     * `hybridAdoptionRate = eligibleUsers > 0 ? Number(((hybridWallets / eligibleUsers) * 100).toFixed(2)) : 0`
     * 기존 `totalUsers` 필드는 그대로 유지하고, 응답에 `eligibleUsers` 및 `legacyWallets`(`eligibleUsers - hybridWallets`)를 정합 반환.
  4. **`AdminPage.tsx` 전환율 카드 표기 정리**:
     * 분모를 `dashboardStats.totalUsers` 대신 **`dashboardStats.eligibleUsers`**(시스템 금고 제외 일반 사용자 수)로 표출하고, 카드 숫자 대비(가독성)를 보라색 배경에 잘 보이도록 정리.
  5. **로직 보존 원칙**:
     * `/api/user/upgrade-pqc-key` 호출 로직, 2차 비밀번호 검증, 서명 생성 코드, DB 스키마는 **일절 수정하지 않음**.
* **완료 검증 기준**:
  * 백엔드 `npx tsc --project server/tsconfig.json --noEmit` 및 프론트엔드 `npx tsc --project tsconfig.json --noEmit` 오류 **0건**, `npm run build` 성공.
  * **브라우저 눈 확인**:
    1. `나의 지갑 → 설정` 탭에서 업그레이드 전/후 안내가 한·영·일·중 4개국어로 명확히 표출됨.
    2. 관리자 대시보드 `HYBRID 양자보안 전환율`이 시스템 금고 5개를 제외한 **`33.33% (1 / 3)`**로 정확히 표출됨.
* **현재 상태**: **공정 C-5 계획서 작성 완료 / 착수 승인 대기** *(대표님 지시 전까지 실제 구동 소스코드 미수정)*


==========


**[공정 C-5] `MyWalletModal` 양자내성(`HYBRID`) 업그레이드 UX 안내 문구 개선 (4개국어) 및 관리자 전환율 모수 정합화(시스템 금고 제외)** 작업과 검증을 완료했습니다.

---

### 1. 수정 파일 및 핵심 변경 내용

| 구분 | 파일 | 핵심 변경 내용 |
| :--- | :--- | :--- |
| 수정 | [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx) | 설정 탭 `양자내성(HYBRID) 보안 업그레이드` 섹션의 **업그레이드 전 안내문**과 **완료 배지(3줄 요약)**를 한·영·일·중 **4개국어**로 개편 *(2차 비밀번호·24단어 니모닉·`BW...` 주소 유지 및 이중 서명 작동 사실 명확 표출, 로직·API·암호·DB 변경 `0줄`)* |
| 수정 | [admin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/admin.ts) | `GET /api/admin/dashboard/stats` 및 `GET /api/admin/security/sig-policy`에 `eligibleUserFilter = { isSystemWallet: { $ne: true } }` 적용 → 시스템 금고 지갑(5개)을 분모에서 제외하고 `eligibleUsers`, `legacyWallets`, `hybridAdoptionRate` 정합 반환 *(기존 `totalUsers` 필드는 그대로 유지)* |
| 수정 | [AdminPage.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/AdminPage/AdminPage.tsx) | 대시보드 `HYBRID 양자보안 전환율` 카드 분모를 `eligibleUsers`로 변경 + 보라색 배경 위 가독성을 높이도록 숫자(`#A7F3D0` + 그림자)·라벨(`#F8FAFC`) 대비 정리 |

---

### 2. 검증 결과

1. **백엔드 타입체크** (`npx tsc --project server/tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
2. **프론트엔드 타입체크** (`npx tsc --project tsconfig.json --noEmit`): **오류 0건 (`exit 0`)**
3. **웹팩 프로덕션 빌드** (`npm run build`): **컴파일 성공 (`exit 0`)** *(기존 이미지/번들 크기 경고 3건 외 신규 오류 0건)*
4. **MongoDB 실측 집계 검증** (`isSystemWallet: { $ne: true }`): **`exit 0`**
   ```json
   {
     "totalUsers": 8,
     "eligibleUsers": 3,
     "hybridWallets": 1,
     "legacyWallets": 2,
     "hybridAdoptionRate": 33.33
   }
   ```
   → 관리자 대시보드에 기존 `12.50% (1 / 8)` 대신 **`33.33% (1 / 3)`**으로 정확히 표시됩니다.

---

### 3. 작업 결과 분석 (가시성 · 효율 · 효과 · 구현된 시스템 환경)

* **가시성 (Visibility)**
  * **사용자**: 전문 용어(`HYBRID_ECDSA_MLDSA65_V1`) 대신 *"기존 2차 비밀번호 · 24단어 니모닉 · BW 주소 유지"*, *"자동 2중 서명 작동"*, *"24단어가 여전히 원본 마스터 키"* 3줄이 **한·영·일·중 4개국어**로 한눈에 들어옵니다.
  * **관리자**: 전환 대상이 아닌 시스템 금고 5개가 빠져 **실제 일반 사용자 전환율(`33.33%, 1 / 3`)**이 왜곡 없이 보이며, 카드 숫자 대비도 또렷해졌습니다.

* **효율 (Efficiency)**
  * 로직·암호·API·DB 스키마를 **전혀 건드리지 않고** 안내 문구와 집계 쿼리·카드 표기만 정밀 교정해 회귀 위험이 사실상 없습니다.
  * 사용자가 *"2차 비밀번호가 사라졌나?"*, *"다시 설정해야 하나?"*라고 문의하는 운영 혼선을 원천 제거했습니다.

* **효과 (Effect / UX · 운영 신뢰)**
  * 비개발자·일반 사용자가 안심하고 `HYBRID` 보안 업그레이드를 이해·사용할 수 있는 안내 체계를 갖췄습니다.
  * 향후 `Stage 3` 발동 기준 등을 판단할 때도 시스템 지갑이 섞이지 않은 정확한 일반 사용자 전환율을 근거로 삼을 수 있습니다.

* **현재 구현된 시스템 환경**
  * `Track A` (`A-1`, `A-2`, `A-2 보완`, `A-3 점검표/지침서 Rev 1.1`)
  * `Track B` (`B-1` ~ `B-4`)
  * **`Stage 2` (`C-1` ~ `C-5`) 전체 완료**
  * *(브라우저에서 새로고침 후 ① `나의 지갑 → 설정` 탭 안내 문구, ② `관리자 대시보드` `33.33% (1 / 3)` 표기를 눈으로 확인하시면 됩니다.)*


=================================================================================================


- 아래 Stage 3는 추 후 양자내성 암호가 더욱 필요성이 커질때 작업 할 것으로 뒤로 미뤄둔다.


=================================================================================================


# 🟣 Stage 3 — `PQC_ONLY` (기존 `ECDSA` 폐기 및 순수 양자내성 전환) 공정 (`Gate 3` 충족 후 착수)

> **발동 조건 (`Gate 3`)**: ① 활성 지갑 `HYBRID` 전환율 목표(예: 90%+) 달성, ② 최소 6개월 이상 공지 유예 기간 경과, ③ NIST/KISA `ECDSA` 폐기 권고 또는 CRQC 위협 임계 도달 + 거버넌스 최종 승인.


==========


### [공정 D-1] `BWQ...` 256비트 PQC 전용 주소 체계 도입
* **목적**: Grover 충돌 강도를 `2^80`(160비트) → **`2^128`(256비트)**로 상향.
* **대상 파일**: `BitWishNetwork_BlockChain/src/core/BitWishWallet.ts`, `FeeDistributionEngine.ts`, `ExplorerPage.tsx`, `TransferModal.tsx`
* **세부 구현 명세**: `BWQ` + `SHA-256(mlDsa65PublicKey)` 64자리 Hex 주소 규격 및 기존 `BW...` → `BWQ...` 1:1 매핑·송금 지원.
* **완료 검증 기준**: `BWQ` 주소 생성·송금·익스플로러 검색 정상, 기존 `BW` 자산 1:1 이전 테스트 PASS.


==========





=================================================================================================


### [공정 D-2] `ECDSA_ONLY` 일반 송금·로그인 폐기 (`403 LEGACY_ECDSA_DEPRECATED`)
* **목적**: 양자 공격자가 노출된 `ECDSA` 공개키로 자산을 탈취하는 경로를 영구 차단.
* **대상 파일**: `server/routes/user.ts`, `server/services/FeeDistributionEngine.ts`
* **세부 구현 명세**: `sig_policy.stage === 'STAGE3_PQC_ONLY'` 발효 시 `ECDSA_ONLY` 일반 송금·로그인 차단. 단, 휴면/미전환 유저 자산 유실 방지를 위해 **24단어 니모닉 기반 `PQC_ONLY` 마이그레이션 전용 창구**는 계속 유지.
* **완료 검증 기준**: `ECDSA_ONLY` 송금/로그인 `403 LEGACY_ECDSA_DEPRECATED`, 마이그레이션 전용 창구로 정상 이전 확인.


==========





=================================================================================================


### [공정 D-3] 5대 검증 노드 `ML-DSA-65` 단독 합의 전환
* **목적**: 블록 최종성(Finality) 서명에서 `ECDSA` 의존성 완전 제거.
* **대상 파일**: `validator-node.ts`, `MultiValidatorConsensusService.ts`
* **세부 구현 명세**: 합의 서명 및 `2/3` 정족수 검증을 `ML-DSA-65` 단독 모드로 전환하고, 과거 블록(`ECDSA`/`HYBRID`) 조회 검증은 하위 호환 유지.
* **완료 검증 기준**: 신규 블록 `MLDSA65_V1` `FINALIZED`, 과거 블록 해시/증명 조회 100% 호환 유지.


==========





=================================================================================================

