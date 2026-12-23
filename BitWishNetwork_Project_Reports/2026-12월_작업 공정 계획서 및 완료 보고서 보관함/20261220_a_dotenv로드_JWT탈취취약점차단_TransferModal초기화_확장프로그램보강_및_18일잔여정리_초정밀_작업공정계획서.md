# [극초정밀 작업공정계획서] `dotenv` 로드 복구 · `secondPasswordHash` JWT 탈취 차단 · `TransferModal` 초기화 · 확장프로그램 보강 · `12/18` 잔여 정리

> **문서 번호**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1)  
> **수립 일자**: 2026-12-20 *(Rev 1.1 보완: 2026-12-23 — 구형 지갑 1회 공개키 바인딩 교착 해소 경로 반영)*  
> **보관 위치**: `c:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_Project_Reports\2026-12월_작업 공정 계획서 및 완료 보고서 보관함\20261220_a_dotenv로드_JWT탈취취약점차단_TransferModal초기화_확장프로그램보강_및_18일잔여정리_초정밀_작업공정계획서.md`  
> **선행 근거**:  
> - `20261218_a` 및 `20261219_b` 실코드 전수 감사 결과 (`2026-12-20`)  
> - `20261218_19_작업 일지.md` 종료 직전 미해결 제보 2건 (테스트넷 송금 실패 / 메인넷 송금 모달 입력값 잔존)  
> **범위 원칙**:  
> - 본 계획서(`20261220_a`)는 **보안 · 세션 · 송금 모달 · `20261218_a` 잔여 정리**에만 집중한다.  
> - `20261220_작업 일지.md`의 신규 요구사항 2건(① 확장프로그램 부스트 종료 시각 초 단위 `:59` 및 동기화 유저 수 `1명` 분석, ② KYC 신청기간 공고 전역 노출 및 자동 해제)은 범위 혼선 방지를 위해 **별도 후속 계획서(`20261220_b`)**로 분리한다.  
> **현재 상태**: **계획서 수립 완료 / 착수 승인 대기** *(대표님의 공정별 착수 지시 전까지 실제 구동 소스코드 일체 수정 금지)*

---

## 1. 감사 확인 결과 요약 (실코드 100% 팩트 기준)

| 번호 | 분류 | 실제 코드 위치 | 확인된 결함 및 위험도 |
| :---: | :---: | :--- | :--- |
| **1** | **치명적 미작동**<br>(`20261219_b` 누락) | [server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L1-L40), [package.json](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/package.json#L15) | `.env`에 64자 `JWT_SECRET`이 있으나 `server/index.ts`와 `backend` 스크립트(및 `nodemon.json` 미존재) 어디에도 `dotenv.config()` 로드가 없음 → **실제 `npm run backend` 재시작마다 랜덤 시크릿 재생성 → JWT 전면 무효화 지속**. |
| **2** | **치명적 보안 취약점**<br>(12/14~16 기인, 12/19 연결) | [UserController.ts:207-247](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts#L207-L247), [user.ts:90-97](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts#L90-L97), [WalletService.ts:888-896](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts#L888-L896) | 무인증 `GET /api/user/status/:walletAddress`가 `secondPasswordHash`, `encryptedMnemonic`, `kycApplication`, `ipAddress`까지 그대로 노출하고, `POST /api/user/auth/verify`가 `secondPasswordHash` 문자열만으로 JWT를 발급함 → **지갑 주소만 아는 공격자가 무인증 API 2회 호출로 임의 지갑 JWT 탈취 가능**. |
| **3** | **세션 정리 누락** | [WalletService.ts:772-776](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts#L772-L776) | `MyWalletModal`/`MiningStatusModal` 버튼은 수정됐으나 `clearAuthSession()`(`HomePage.tsx:442, 477` 및 10분 세션 만료 시 호출)에 `bw_auth_token` · `bw_ephemeral_unlock_key` 삭제가 빠져 있음. |
| **4** | **송금 모달 결함**<br>(12/19 미해결 2건) | [TransferModal.tsx:75-78, 180, 505, 540, 600-608](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx#L75-L78) | ① `isOpen`/`network` 변경 시 입력값 4종을 비우는 `useEffect` 부재 → 테스트넷 입력값이 메인넷 모달에 잔존. ② `catch` 블록이 실제 에러 메시지를 `'서버와의 통신 오류가 발생했습니다.'`로 덮어씀. ③ 결함 1(`JWT` 무효화)로 `/api/user/signing-key`·`/api/transactions/transfer`가 `401` 차단 가능. |
| **5** | **확장프로그램 보완** | [server/index.ts:451-457](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L451-L457), [popup.js](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_ChromeExtension/popup/popup.js#L191-L567) | JWT 발급 엔드포인트로 변경된 `POST /api/mining/verify-mnemonic`이 `authRateLimiter`에서 누락됨. `popup.js`에 `401`(토큰 만료/구버전 미보유) 감지 및 재인증 유도 로직 없음. |
| **6** | **경미한 잔여 정리**<br>(`20261218_a`) | [BitWishBlock.js:191](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_BlockChain/src/core/BitWishBlock.js#L191), [BitWishConfig.ts:176-180](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_BlockChain/src/config/BitWishConfig.ts#L176-L180), [ExplorerPage.tsx:876, 1126](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/Explorer/ExplorerPage.tsx#L876) | Git 추적 중인 `src/core/BitWishBlock.js` 구형 파일(`50 BW`) 잔존, `BitWishConfig.ts` `REWARD_SCHEDULE`(`50 BW`) 불일치, `ExplorerPage.tsx` `blockReward ?` 숫자 `0` falsy 오표기 여지. |

---

## 2. 초정밀 호출부 영향 분석 (2차 버그 사전 차단)

수정 전 전체 코드베이스 검색(`Select-String`)으로 확인된 모든 영향 지점:

1. **`GET /api/user/status/:walletAddress` 호출부**:
   * `WalletService.ts:854` (`restoreWalletWithMnemonicOnly`): 공개 조회로 `signingPublicKey` 확인 용도.
   * `TransferModal.tsx:487` (`handleSend`): `signingPublicKey`, `txNonce`, `testnetNonce` 조회 용도.
   * → 따라서 **공개 응답 화이트리스트에 `walletAddress`, `signingPublicKey`, `txNonce`, `testnetNonce`, `isKycVerified`, `isOTPEnabled`, `availableBalance`, `testnetAvailableBalance`, `myReferralCode`, `createdAt`, `hasSecondPassword`를 포함**하면 기존 정상 흐름이 깨지지 않음.
2. **`WalletService.ts:962` (`verifyAndDecryptMnemonicForTransfer`)**:
   * `apiService.getUserStatus()`는 실제로 `GET /api/mining/status/:walletAddress` (`requireWalletAuth` 보호됨)를 호출함 → `GET /api/user/status/:walletAddress`에서 `secondPasswordHash`를 제거해도 영향 없음.
3. **`POST /api/user/auth/verify` 호출부**:
   * `WalletService.ts:878`: ECDSA `signature` 방식 (정상 유지).
   * `WalletService.ts:889`: `secondPasswordHash` 방식 (**취약점 — 제거 대상**).
   * `test-onchain-all-phases-e2e.ts:163`: ECDSA `signature` 방식 (영향 없음).
4. **`WalletService.ts:724` (`setAuthSession`) vs `772` (`clearAuthSession`)**:
   * `restoreWalletWithMnemonicOnly()`는 `localStorage.setItem('bw_auth_token', ...)`(L885) 실행 **직후** `this.setAuthSession(address)`(L948)를 호출함.
   * → **절대 `setAuthSession()` 안에서는 `bw_auth_token`을 지우지 말고, 오직 `clearAuthSession()`에서만 삭제해야 함.**
5. **`dotenv.config()`와 `PORT=5001` 충돌 방지**:
   * `BitWishNetwork_MiningSystem/.env`에 `PORT=5000`이 적혀 있고 `package.json`의 `backend` 스크립트는 `set PORT=5001 && ...`로 실행됨.
   * `dotenv.config({ path: path.resolve(__dirname, '../.env') })` 기본 옵션은 **`override: false`**이므로 기존 환경변수 `PORT=5001`을 덮어쓰지 않고 유지하며, 미설정 상태인 `JWT_SECRET`만 안전하게 로드됨.
   * *(참고 정직 고지: `server/index.ts:384`는 `process.env.MONGODB_URI`를 읽고 `.env`에는 `MONGO_URI`로 적혀 있어, 로컬 기본값 `mongodb://localhost:27017/bitwish_mining`으로 동작 중. 운영 배포 시 키 이름 통일 필요.)*

---

## 3. 초정밀 작업 공정 계획서 (공정 1 ~ 공정 5)

> **작업 원칙**: 대표님의 공정별 착수 지시 전까지 실제 구동 소스코드는 단 1줄도 수정하지 않습니다.


==========


### 🔑 [공정 1] `server/index.ts` `dotenv` 최상단 로드 복구 (`JWT_SECRET` 실제 활성화)
* **목적**: `.env`에 이미 저장된 64자리 `JWT_SECRET`을 백엔드 프로세스가 실제로 로드하게 하여, 서버 재시작 시에도 기존 JWT 세션이 절대 무효화되지 않도록 근본 복구함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/index.ts`
* **세부 구현 명세**:
  1. `server/index.ts` 최상단(`import express` / 라우트 import **이전**)에 `dotenv` 로드 배치:
     ```ts
     import dotenv from 'dotenv';
     import path from 'path';
     dotenv.config({ path: path.resolve(__dirname, '../.env') });
     ```
     *(하단 중복 `import path from 'path';` 제거, `override: false` 기본값 유지로 `set PORT=5001` 보존)*
  2. `.env` 내 `JWT_SECRET` 값 자체는 변경하지 않으며 Git 미추적 상태를 유지함.
* **완료 검증 기준**:
  * `npm run backend` 기동 시 **`⚠️ [JWT Security]` 경고가 출력되지 않음**.
  * 서버 재기동 시 포트가 기존과 동일하게 **`5001`**로 열리고, 재기동 전 발급된 JWT로 `/api/mining/status/:address` 호출 시 `200 OK` 유지.


===========


# ✅ [공정 1] `server/index.ts` `dotenv` 최상단 로드 복구 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 1]`  
> **완료 일시**: 2026-12-23  
> **수정 파일**: [server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L6-L15) *(최소 변경 `+4 / -1`줄)*  
> **검증 결과**: 백엔드 `tsc --noEmit` **오류 0건** + `dotenv` / `JWT_SECRET` 로드 / `PORT=5001` 보존 **실측 PASS** + `.env` 미변경·Git 미추적 유지

---

## 1. 실제 변경 내역 (`git diff`)

```diff
diff --git a/BitWishNetwork_MiningSystem/server/index.ts b/BitWishNetwork_MiningSystem/server/index.ts
+import dotenv from 'dotenv';
+import path from 'path';
+dotenv.config({ path: path.resolve(__dirname, '../.env') });
+
 import express from 'express';
 import helmet from 'helmet';
 import rateLimit from 'express-rate-limit';
 import mongoose from 'mongoose';
 import cors from 'cors';
 import bodyParser from 'body-parser';
-import path from 'path';
 import miningRoutes from './routes/mining';
```

* `import express` 및 모든 라우트·미들웨어 import **이전 최상단**에 `dotenv.config()`를 배치해, 하위 모듈 로드 전에 `.env` 환경변수가 먼저 주입되도록 수정했습니다.
* 하단에 있던 중복 `import path from 'path';` 1줄을 제거했습니다.
* `override: false`(기본값)를 유지하여 `npm run backend`의 `set PORT=5001`이 `.env`의 `PORT=5000`으로 덮어씌워지지 않고 보존됩니다.
* `.env` 파일 자체는 수정하지 않았으며, Git 미추적 상태(`git ls-files` 출력 없음)를 그대로 유지했습니다.

---

## 2. 검증 결과 (실측 팩트)

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **백엔드 TypeScript 컴파일** (`npx tsc --project server/tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **`.env`의 `JWT_SECRET` 로드 & `getJwtSecret()` 경고 미출력** | ✅ `JWT_SECRET_SET=true`, `JWT_SECRET_LEN=64`, `⚠️ [JWT Security]` 경고 **없음** |
| **`PORT=5001` 보존 확인** (`override: false`) | ✅ `PORT=5001` 유지 |
| **JWT 서명·검증 통과** (`jsonwebtoken`) | ✅ `JWT_VERIFY_OK=true` |
| **`.env` Git 추적 여부** (`git ls-files BitWishNetwork_MiningSystem/.env`) | ✅ 미추적(안전) |

> **정직한 검증 범위 고지**: 본 검증에서는 `dotenv` + `getJwtSecret()` + `PORT=5001` 로드 및 JWT 서명·검증을 `ts-node`로 직접 실행해 확인했습니다. 대표님 로컬에서 실제 `npm run backend`를 재기동하셔서 콘솔에 `⚠️ [JWT Security]` 경고가 사라지고 `5001` 포트로 정상 기동되는지 눈으로 확인하시면 됩니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* 백엔드 서버 기동 로그에서 기존에 매번 뜨던 **`⚠️ [JWT Security] .env에 JWT_SECRET이 설정되지 않아 개발용 일회성 랜덤 시크릿으로 동작합니다`** 경고가 사라져, 환경변수 설정 정상 여부가 즉시 식별됩니다.

### 2) 효율 (Efficiency)
* 서버 코드를 수정하고 `nodemon`이 백엔드를 자동 재시작할 때마다 기존 브라우저와 크롬 확장프로그램이 `401`로 풀려 매번 24단어로 다시 로그인해야 했던 반복 낭비가 해소됩니다.

### 3) 보안·세션 영속성 효과 (Effect)
* 이제 `.env`의 **64자리 고정 `JWT_SECRET`**이 실제로 활성화되므로, 서버 재시작 전후에 발급된 JWT 토큰이 동일한 서명 키로 검증되어 정상 유지됩니다.

### 4) 현재 조성된 시스템 환경 (정직한 선 긋기)
* **해결된 것**: 서버 재기동 시 JWT 일괄 무효화 근본 원인(`dotenv` 미로드) 복구 완료.
* **아직 남아 있는 것 (다음 공정 필요)**:
  1. 무인증 `GET /api/user/status/:walletAddress` 민감 필드 노출 및 `POST /api/user/auth/verify`의 `secondPasswordHash` 단독 JWT 탈취 취약점 차단 + 구형 지갑 1회 바인딩(**`[공정 2]`**).
  2. `TransferModal.tsx` 테스트넷→메인넷 입력값 잔존 및 `catch` 에러 메시지 은폐 복구(**`[공정 3]`**).
  3. `/api/mining/verify-mnemonic` Rate-Limit · 확장프로그램 `popup.js` `401` 자동 복귀 · `20261218_a` 잔여 3건 정리(**`[공정 4]`**).
  4. *(참고)* `.env`에는 `MONGO_URI`로 되어 있고 `server/index.ts`는 `process.env.MONGODB_URI`를 읽으므로, 로컬 기본값(`mongodb://localhost:27017/bitwish_mining`)으로 동작 중입니다.


=================================================================================================


### 🛡️ [공정 2] `secondPasswordHash` 노출 차단 · JWT 탈취 경로 폐쇄 · 신규 지갑 생성 시 공개키 즉시 바인딩 · `clearAuthSession` 정리
* **목적**: 공개 지갑 주소만으로 임의 지갑의 JWT를 탈취할 수 있는 치명적 취약점을 완전 폐쇄하고, 신규 지갑이 생성 시점부터 ECDSA 서명 기반 로그인을 사용하도록 구조화하며, 10분 세션 만료 시에도 토큰이 깨끗이 소거되도록 정비함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/controllers/UserController.ts`
  * `BitWishNetwork_MiningSystem/server/routes/user.ts`
  * `BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts`
  * `BitWishNetwork_MiningSystem/src/components/WalletAuthModal/WalletAuthModal.tsx`
* **세부 구현 명세**:
  1. **`GET /api/user/status/:walletAddress` 민감 필드 전면 차단 (`UserController.ts:207-247`)**:
     * `...safeUser` 스프레드 제거.
     * 공개 안전한 **화이트리스트 필드만 명시 반환**:
       * `walletAddress`, `publicKey`, `myReferralCode`, `isKycVerified`, `kycVerifiedDate`, `isOTPEnabled`, `signingPublicKey`, `txNonce`, `testnetNonce`, `isSystemWallet`, `createdAt`, `lastLoginAt`, `hasSecondPassword: Boolean(user.secondPasswordHash)`
       * 회계/추천 집계: `availableBalance`, `testnetAvailableBalance`, `totalSettledAmount`, `unlockedSettledAmount`, `totalSent`, `totalReceived`, `referralBonusStorage`, `referralRewardStorage`, `referralList`
     * **절대 미포함 필드**: `secondPasswordHash`, `encryptedMnemonic`, `otpSecret`, `otpTempSecret`, `kycApplication`(신분증 이미지 Base64·개인정보), `ipAddress`.
  2. **`POST /api/user/register` 생성 시 `signingPublicKey` 즉시 바인딩 지원 (`UserController.ts:258-302`)**:
     * 선택적 `signingPublicKey`, `proofSignature` 파라미터를 수신.
     * 둘 다 전달된 경우 `COMPRESSED_PUBKEY_REGEX.test(...)` 및 `verifyPayloadSignature(buildBindingProofPayload(walletAddress), proofSignature, signingPublicKey)` 검증 통과 시 `$setOnInsert`에 `signingPublicKey` 함께 영구 저장.
     * 미전달(기존 E2E 테스트·레거시 호출) 시에는 기존처럼 동작해 하위 호환 100% 보존.
  3. **`POST /api/user/auth/verify`의 `secondPasswordHash` 단독 JWT 발급 폐쇄 (`server/routes/user.ts:57-99`)**:
     * `if (secondPasswordHash ...)` 분기를 제거하고, **1회성 챌린지(`authChallengeStore`)에 대한 ECDSA `secp256k1` 서명 검증 통과 시에만 JWT 발급**.
     * `signature` 누락 시 `400 SIGNATURE_REQUIRED` 반환.
     * *(정직한 보안 백로그 기록: `POST /api/user/login`은 별도 레거시 경로로 `secondPasswordHash` 대조를 유지 중이며, 추후 완전한 제로-지식/HTTPS 패스워드 검증 고도화 대상으로 명문화함.)*
  4. **`WalletService.ts` · `server/routes/user.ts` · `WalletAuthModal.tsx` 생성·복원·구형 지갑 1회 바인딩·세션 만료 정합화**:
     * `createWallet()` (`L145-156`): `signingService.deriveKeyPairFromMnemonic(phrase)`로 `signingPublicKey`와 `proofSignature`를 생성해 `apiService.registerUser(...)` 페이로드에 함께 전송.
     * **`POST /api/user/auth/bind-legacy-key` 신설 (`server/routes/user.ts`, `authRateLimiter` 자동 적용)**:
       * *도입 이유*: 구형 지갑(`signingPublicKey === null`)은 `WalletAuthModal`이 24단어 전용 진입으로 변경되었고 `POST /api/user/signing-key`도 `requireWalletAuth`(JWT 필수)로 잠겨 있어, `POST /api/user/auth/verify`의 `secondPasswordHash` 발급을 폐쇄하면 JWT도 공개키 바인딩도 불가능한 닭-달걀 교착이 발생함.
       * 입력: `{ walletAddress, secondPassword, signingPublicKey, proofSignature }` *(24단어 니모닉 원문은 절대 서버로 전송하지 않음 — 제로-트러스트 유지)*.
       * 검증 순서:
         1. `user.signingPublicKey`가 이미 존재하면 즉시 **`403 SIGNING_KEY_IMMUTABLE`** 차단 (1회성 전환 전용).
         2. `user.isSystemWallet` 차단 및 `COMPRESSED_PUBKEY_REGEX` 형식 검증.
         3. `user.secondPasswordHash`(`salt:hash`)에서 서버가 `salt`를 추출해 **`crypto.pbkdf2Sync(secondPassword, salt, 100000, 64, 'sha512').toString('hex')`**로 직접 대조*(실코드 `WalletService.ts:555` 규격 일치)* — 불일치 시 **`401`**.
         4. `verifyPayloadSignature(buildBindingProofPayload(cleanAddress), proofSignature, signingPublicKey)` 검증 — 실패 시 **`403 INVALID_BINDING_SIGNATURE`**.
       * 통과 시: `user.signingPublicKey = cleanPubKey`, `txNonce` 기본값 `0` 보장 후 저장하고 `signWalletJwt(user.walletAddress, 'USER')` 반환.
     * `restoreWalletWithMnemonicOnly(mnemonicPhrase, legacySecondPassword?)` (`WalletService.ts:865-905`):
       * `serverData?.secondPasswordHash`를 되돌려 보내는 취약 코드(`L888-896`) **완전 삭제**.
       * `serverData?.signingPublicKey`가 등록된 지갑(신규/전환 완료)은 기존과 동일하게 **24단어 ECDSA 챌린지-응답만으로** 즉시 `bw_auth_token` 발급.
       * `signingPublicKey`가 없는 구형 지갑:
         * `legacySecondPassword` 미전달 시 `LEGACY_BINDING_REQUIRED` 에러를 던져 UI가 1회성 2차 비밀번호 입력칸을 표시하도록 유도.
         * `legacySecondPassword` 전달 시 로컬에서 `signingPublicKey`·`proofSignature`를 파생해 `POST /api/user/auth/bind-legacy-key` 호출 → 반환된 `token`을 `bw_auth_token`에 저장하고 정상 진입 완료.
     * `WalletAuthModal.tsx` 최소 UI 분기:
       * 평상시에는 기존과 **100% 동일한 24단어 전용 화면** 유지.
       * `LEGACY_BINDING_REQUIRED` 발생 시에만 *"최초 1회 보안 전환: 기존 2차 비밀번호를 입력해 주십시오"* 마스킹 입력칸 1개를 노출하고, 확인 시 `restoreWalletWithMnemonicOnly(normalizedMnemonic, legacyPw)`를 재호출해 바인딩+로그인을 1회에 완료.
     * `clearAuthSession()` (`L772-776`): `localStorage.removeItem('bw_auth_token')` 및 `sessionStorage.removeItem('bw_ephemeral_unlock_key')` 추가. *(`setAuthSession()`은 신규 토큰 보존을 위해 미수정)*
* **완료 검증 기준**:
  * 무인증 `GET /api/user/status/:walletAddress` 응답 JSON에 `secondPasswordHash`, `encryptedMnemonic`, `kycApplication`, `ipAddress` 키가 **0개**.
  * `POST /api/user/auth/verify`에 `secondPasswordHash`만 보낼 때 **`400` 차단**.
  * 구형 지갑(`signingPublicKey === null`)이 `POST /api/user/auth/bind-legacy-key`에 틀린 2차 비밀번호 전송 시 **`401` 차단**, 올바른 2차 비밀번호 + 유효 `proofSignature` 전송 시 **1회 바인딩 및 JWT 발급(`200 OK`)**, 이후 재호출 시 **`403 SIGNING_KEY_IMMUTABLE` 차단**.
  * 신규 지갑 생성 직후 DB `users.signingPublicKey`가 즉시 채워져 있고, 니모닉 재로그인 시 추가 입력 없이 ECDSA 챌린지로 JWT 발급 성공(`200 OK`).
  * `WalletService.clearAuthSession()` 호출 시 `bw_auth_token`과 `bw_ephemeral_unlock_key`가 함께 삭제됨.


===========


# ✅ [공정 2] `secondPasswordHash` 노출 차단 · JWT 탈취 경로 폐쇄 · 공개키 즉시 바인딩 · 구형 지갑 1회 전환 · `clearAuthSession` 정리 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 2]`  
> **완료 일시**: 2026-12-23  
> **검증 결과**: 백엔드(`server/tsconfig.json`) · 프론트엔드(`tsconfig.json`) `tsc --noEmit` **오류 0건 (`exit code 0`)**

---

## 1. 파일별 세부 수정 내역

### 1) [UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts)
* **`GET /api/user/status/:walletAddress` 민감 필드 전면 차단**:
  * 기존 `...safeUser` 스프레드를 제거하고, 공개 안전한 **화이트리스트 필드만 명시 반환**하도록 변경했습니다.
  * **반환 필드**: `walletAddress`, `publicKey`, `myReferralCode`, `isKycVerified`, `kycVerifiedDate`, `isOTPEnabled`, `signingPublicKey`, `txNonce`, `testnetNonce`, `isSystemWallet`, `createdAt`, `lastLoginAt`, `hasSecondPassword`, `availableBalance`, `testnetAvailableBalance`, `totalSettledAmount`, `unlockedSettledAmount`, `totalSent`, `totalReceived`, `referralBonusStorage`, `referralRewardStorage`, `referralList`.
  * **원천 차단 필드**: `secondPasswordHash`, `encryptedMnemonic`, `otpSecret`, `otpTempSecret`, `kycApplication`, `ipAddress`.
* **`POST /api/user/register` 생성 시 `signingPublicKey` 즉시 바인딩 지원**:
  * 선택적 `signingPublicKey`, `proofSignature` 파라미터를 수신하여 `COMPRESSED_PUBKEY_REGEX` 형식 및 `verifyPayloadSignature(buildBindingProofPayload(walletAddress), proofSignature, signingPublicKey)` 검증 통과 시 `$setOnInsert`에 `signingPublicKey`를 함께 영구 저장합니다. *(미전달 레거시/테스트 호출과 100% 하위 호환)*

### 2) [server/routes/user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts)
* **`POST /api/user/auth/verify` 취약 분기 폐쇄**:
  * `if (secondPasswordHash ...)` 단독 JWT 발급 경로를 **전면 삭제**하고, 1회성 챌린지(`authChallengeStore`)에 대한 **ECDSA(`secp256k1`) `signature` 검증 통과 시에만 JWT를 발급**합니다. (`signature` 누락 시 `400 SIGNATURE_REQUIRED`)
* **`POST /api/user/auth/bind-legacy-key` 신설** *(`authRateLimiter` 분당 30회 자동 적용)*:
  * `signingPublicKey`가 비어 있는 구형 지갑의 닭-달걀 교착을 해소하기 위한 **1회성 전환 엔드포인트**.
  * 검증 순서: ① 이미 공개키 존재 시 `403 SIGNING_KEY_IMMUTABLE` 차단 → ② `isSystemWallet` 차단 및 압축 공개키 형식 검증 → ③ 서버가 저장된 `salt`로 `crypto.pbkdf2Sync(secondPassword, salt, 100000, 64, 'sha512').toString('hex')` 직접 대조(불일치 시 `401`) → ④ ECDSA `proofSignature` 검증(실패 시 `403 INVALID_BINDING_SIGNATURE`).
  * 통과 시 `signingPublicKey` 영구 저장(`txNonce` 기본값 `0` 보장) + `USER` JWT 즉시 발급. *(24단어 니모닉 원문 미수신 — 제로-트러스트 유지)*

### 3) [WalletService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts)
* **`createWallet()`**: `signingService.deriveKeyPairFromMnemonic(phrase)`로 `signingPublicKey`·`proofSignature`를 생성해 `apiService.registerUser(...)`에 함께 전송.
* **`clearAuthSession()`**: `localStorage.removeItem('bw_auth_token')` 및 `sessionStorage.removeItem('bw_ephemeral_unlock_key')` 삭제 추가. *(`setAuthSession()`은 신규 발급 토큰 보존을 위해 그대로 유지)*
* **`restoreWalletWithMnemonicOnly(mnemonicPhrase, legacySecondPassword?)`**:
  * `serverData?.secondPasswordHash`를 되돌려 보내던 취약 코드 **완전 삭제**.
  * `signingPublicKey`가 등록된 지갑은 기존과 동일하게 24단어 ECDSA 챌린지-응답만으로 JWT 발급.
  * `signingPublicKey`가 없는 구형 지갑은 `legacySecondPassword` 미전달 시 `LEGACY_BINDING_REQUIRED` 에러를 던지고, 전달 시 `/api/user/auth/bind-legacy-key`로 1회 바인딩 후 JWT 저장.

### 4) [WalletAuthModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/WalletAuthModal/WalletAuthModal.tsx)
* 평상시에는 기존과 **100% 동일한 24단어 전용 진입 화면**을 유지.
* 구형 지갑 로그인 시 `LEGACY_BINDING_REQUIRED`가 반환된 경우에만 **"최초 1회 보안 전환: 기존 2차 비밀번호"** 마스킹 입력칸 1개를 노출하고, 확인 시 바인딩+로그인을 1회에 완료합니다.

---

## 2. 검증 결과

| 검증 항목 | 결과 |
| :--- | :---: |
| **백엔드 TypeScript 컴파일** (`npx tsc --project server/tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **프론트엔드 TypeScript 컴파일** (`npx tsc --project tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **`auth/verify` 내 `secondPasswordHash` 분기 잔존 여부** (`Select-String`) | ✅ 제거 확인 |
| **`restoreWalletWithMnemonicOnly` 내 `secondPasswordHash` 전송 잔존 여부** | ✅ 제거 확인 |

> **정직한 검증 범위 고지**: 본 단계에서는 백엔드·프론트엔드 정적 타입 검증 및 코드 경로 확인을 완료했습니다. 실제 MongoDB 연동 상태에서의 `400` / `401` / `403 SIGNING_KEY_IMMUTABLE` 차단 및 신규 지갑 `signingPublicKey` 자동 등록 실측은 `[공정 5]` 통합 E2E 검증에서 함께 확인합니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 보안 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* 공개 상태 조회 API(`/api/user/status/:walletAddress`)는 외부에 꼭 필요한 잔액·논스·공개키·인증 여부(`hasSecondPassword`)만 명시적으로 반환합니다.
* 구형 지갑 사용자가 24단어로 진입하면 실패 원인을 모르고 튕기는 대신 **"최초 1회 보안 전환: 기존 2차 비밀번호"** 입력 안내가 명확히 나타납니다.

### 2) 효율 (Efficiency)
* 신규 지갑은 가입 시점에 `signingPublicKey`가 즉시 등록되므로, 첫 송금 전 추가 바인딩 요청 없이 바로 ECDSA 챌린지 로그인과 송금이 가능합니다.
* 구형 지갑도 딱 1회만 기존 2차 비밀번호 확인을 거치면 이후 평생 24단어만으로 즉시 진입합니다.

### 3) 보안 효과 (Effect)
* **치명적 JWT 탈취 경로 완전 폐쇄**: 공격자가 피해자의 공개 지갑 주소(`BW...`)만 알아내 `GET /api/user/status` → `POST /api/user/auth/verify` 2회 호출로 JWT를 탈취하던 경로가 완전히 차단되었습니다.
* 신분증 이미지·개인정보(`kycApplication`), `encryptedMnemonic`, `secondPasswordHash`, `ipAddress`의 무인증 노출도 차단되었습니다.
* 10분 세션 만료(`clearAuthSession()`) 시에도 `bw_auth_token`과 `bw_ephemeral_unlock_key`가 남아 있지 않고 함께 소거됩니다.

### 4) 현재 조성된 시스템 환경 (정직한 선 긋기)
* **완료된 것**: `[공정 1]` `.env` `JWT_SECRET` 로드 복구 + `[공정 2]` `secondPasswordHash` 노출/JWT 탈취 차단·공개키 즉시 바인딩·구형 지갑 1회 전환·세션 정리.
* **보안 백로그(계획서 명시)**: `POST /api/user/login` 레거시 경로는 별도로 `secondPasswordHash` 대조를 유지 중이며(`GET /api/user/status` 노출이 차단되어 즉시 탈취는 불가), 추후 고도화 대상으로 남아 있습니다.
* **남은 공정**: `[공정 3]` `TransferModal.tsx` 입력값 잔존/에러 메시지 복구, `[공정 4]` `/api/mining/verify-mnemonic` Rate-Limit · 확장프로그램 `401` 복귀 · `20261218_a` 잔여 3건 정리, `[공정 5]` 전 구간 통합 실측.


=================================================================================================


### 💸 [공정 3] `TransferModal.tsx` 입력값 잔존 버그 및 에러 메시지 은폐 복구 (`12/19` 미해결 2건)
* **목적**: 테스트넷↔메인넷 전환 및 모달 재오픈 시 직전 입력값이 남아있는 보안/UX 문제를 원천 제거하고, 송금 실패 시 실제 원인이 유저 화면에 투명하게 보이도록 개선함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx`
* **세부 구현 명세**:
  1. **모달 열림/닫힘 및 네트워크 전환 시 입력 상태 초기화 `useEffect` 추가**:
     * `[isOpen, network, type]` 변경 시 `recipientAddress`, `amount`, `otpCode`, `secondPassword`, `resetPwModalOpen`, `resetMnemonic`, `resetNewPw`, `resetConfirmPw`, `resetPwError`, `isProcessing`을 즉시 빈 값/`false`로 초기화.
     * *(단, 송금 성공 직후 뜨는 `receiptModal`은 `TransferModal` 내부에서 유지되므로 사용자가 영수증을 확인하기 전까지 덮어씌워지지 않도록 `!isOpen` 또는 `network` 변경 기준으로만 초기화하고 `isOpen`이 `true`로 열릴 때 `receiptModal`이 닫혀 있는 경우 입력값 초기화 처리 — 정밀 분리)*
  2. **`translateTransferError` 인증 에러 문구 추가**:
     * `AUTH_TOKEN_REQUIRED`, `AUTH_TOKEN_EXPIRED`, `INVALID_AUTH_TOKEN`, `WALLET_AUTH_MISMATCH`에 대한 4개국어 안내 문구 추가 ("지갑 인증 세션이 만료되었습니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오.").
  3. **`catch (error: any)` 실제 에러 메시지 표출 복구 (`L600-608`)**:
     * `error?.message`가 존재하면 그대로 `setAlertModal`에 표시하고, 없을 때만 `'서버와의 통신 오류가 발생했습니다.'` 폴백 사용.
     * `signing-key` 바인딩 실패(`L505-516`) 시에도 `bindJson.errorCode`와 `bindJson.message`가 정확히 유저에게 전달되도록 확인.
* **완료 검증 기준**:
  * `TESTNET` 송금 모달에 주소·금액·2차 비번을 입력한 뒤 닫거나 `MAINNET` 탭으로 전환해 송금 모달을 열면 모든 입력칸이 **완전히 비어 있음**.
  * 세션 만료(`401`)나 서명/바인딩 실패 시 모호한 `'서버와의 통신 오류'` 대신 **실제 원인 안내 메시지**가 출력됨.


===========


# ✅ [공정 3] `TransferModal.tsx` 입력값 잔존 버그 및 에러 메시지 은폐 복구 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 3]`  
> **완료 일시**: 2026-12-23  
> **수정 파일**: [TransferModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx) *(최소 변경 `+53 / -7`줄)*  
> **검증 결과**: 프론트엔드 `tsc --noEmit` **오류 0건 (`exit code 0`)**

---

## 1. 세부 수정 내역

1. **모달 열림/닫힘 및 네트워크·유형 전환 시 입력 상태 초기화 `useEffect` 추가**:
   * `if (!isOpen) return null;` 이전에 `[isOpen, network, type]` 의존성 `useEffect`를 배치했습니다.
   * `!isOpen || !receiptModal.isOpen` 조건에서 아래 11개 상태를 즉시 초기화합니다:
     * `recipientAddress`, `amount`, `otpCode`, `secondPassword`
     * `resetPwModalOpen`, `resetMnemonic`, `resetNewPw`, `resetConfirmPw`, `resetPwError`, `resetPwLoading`
     * `isProcessing`
   * 송금 성공 직후 열린 `receiptModal`은 사용자가 직접 닫기 전까지 유지됩니다.

2. **`translateTransferError` 인증 에러 4종 (4개국어 `ko`/`en`/`ja`/`zh`) 추가**:
   * `AUTH_TOKEN_REQUIRED`
   * `AUTH_TOKEN_EXPIRED`
   * `INVALID_AUTH_TOKEN`
   * `WALLET_AUTH_MISMATCH`
   * → *"지갑 인증 세션이 만료되었습니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오."* 등으로 명확히 안내합니다.

3. **`signing-key` 바인딩 실패 및 `catch` 에러 메시지 은폐 복구**:
   * `/api/user/signing-key` 실패 시 `translateTransferError(bindJson.errorCode, bindJson.message)`를 우선 사용해 `errorCode`와 서버 메시지를 정확히 전달합니다.
   * `catch (error: any)`에서 `error?.message`가 존재하면 그대로 `setAlertModal`에 표시하고, 비어 있을 때만 `'서버와의 통신 오류가 발생했습니다.'` 폴백 문구를 사용합니다.

---

## 2. 검증 결과

| 검증 항목 | 결과 |
| :--- | :---: |
| **프론트엔드 TypeScript 컴파일** (`npx tsc --project tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **변경 범위** (`git diff --stat`) | ✅ `TransferModal.tsx` 1개 파일 (`+53 / -7`줄) |

> **정직한 검증 범위 고지**: 본 단계에서는 TypeScript 컴파일과 코드 경로 확인을 완료했습니다. 실제 브라우저에서 `TESTNET` 입력 후 `MAINNET` 전환 시 입력칸 초기화 여부 및 `401` 안내 문구 출력은 `[공정 5]`(또는 브라우저 새로고침 테스트)에서 최종 눈 확인하시면 됩니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* 송금 실패 시 무조건 뜨던 모호한 `'서버와의 통신 오류가 발생했습니다.'` 대신, **세션 만료 · 2차 비밀번호 불일치 · 서명/바인딩 실패 등 실제 원인**이 4개국어로 화면에 투명하게 노출됩니다.

### 2) 효율 (Efficiency)
* 테스트넷에서 입력했던 수신 주소·금액·OTP·2차 비밀번호를 메인넷으로 넘어와 일일이 지울 필요가 없어졌고, 실패 원인 파악을 위해 매번 개발자 도구를 열지 않아도 됩니다.

### 3) 보안·오송금 방지 효과 (Effect)
* 테스트넷에서 시험 삼아 입력한 수신 주소·금액이 메인넷 송금 모달에 남아 있어 실수로 메인넷 `BW`를 오송금할 수 있는 위험이 원천 제거되었습니다.
* 모달을 닫을 때 메모리 state에 남아 있던 `secondPassword`와 `resetMnemonic`도 함께 비워집니다.

### 4) 현재 조성된 시스템 환경 (정직한 선 긋기)
* **완료된 것**: `[공정 1]` `dotenv` `JWT_SECRET` 로드 복구 · `[공정 2]` `secondPasswordHash` 노출/JWT 탈취 차단·공개키 즉시 바인딩·구형 지갑 1회 전환·세션 정리 · `[공정 3]` `TransferModal` 입력값 잔존 및 에러 은폐 복구.
* **남은 공정**:
  * `[공정 4]`: `/api/mining/verify-mnemonic` Rate-Limit · 크롬 확장프로그램 `popup.js` `401` 자동 복귀 · `20261218_a` 경미 잔여 3건 정리.
  * `[공정 5]`: 전 구간 타입체크 · 빌드 · 보안 공격 재현 차단 · 회귀 E2E 통합 검증.


=================================================================================================


### 🧩 [공정 4] 크롬 확장프로그램 보안·만료 복구 보강 & `20261218_a` 경미 잔여 3건 정리
* **목적**: JWT 발급 엔드포인트의 무차별 대입 방어, 확장프로그램 만료 토큰 자동 복귀, 그리고 `20261218_a` 이후 남아 있던 `50 BW` 잔여 흔적·falsy 표기를 깔끔히 정리함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/index.ts`
  * `BitWishNetwork_ChromeExtension/popup/popup.js`
  * `BitWishNetwork_BlockChain/src/core/BitWishBlock.js` *(삭제)*
  * `BitWishNetwork_BlockChain/src/config/BitWishConfig.ts`
  * `BitWishNetwork_MiningSystem/src/components/Explorer/ExplorerPage.tsx`
* **세부 구현 명세**:
  1. **`server/index.ts` Rate-Limit 보강**:
     * `app.use('/api/mining/verify-mnemonic', authRateLimiter);` 추가 (분당 30회 제한).
  2. **`popup.js` `401` 토큰 만료/미보유 처리**:
     * 공통 `handleUnauthorized()` 헬퍼 신설: `fetchMiningStatus`, `syncAttendanceStatus`, `syncBonusToServer`, `btnAttendance`에서 `response.status === 401` 수신 시 `chrome.storage.local.remove(['authToken', 'mnemonicBonusActive'])` 정리, 폴링 타이머 중단, `showPreAuthUI()` 및 `mnemonicInputArea` 재노출로 사용자가 즉시 24단어 재인증을 할 수 있도록 전환. *(무한 `401` 폴링 차단)*
  3. **`20261218_a` 잔여 3건 정리**:
     * Git 추적 중인 구형 파일 `BitWishNetwork_BlockChain/src/core/BitWishBlock.js` 삭제.
     * `BitWishNetwork_BlockChain/src/config/BitWishConfig.ts` (`L176-180`)의 `REWARD_SCHEDULE`을 `1.000...`, `0.500...`, `0.250...`, `0.125...`, `0.0625...`으로 코어(`BitWishBlockchain.ts`, `BitWishBlock.ts`)와 일치시키고 `BitWishNetwork_BlockChain` `npm run build` 재실행.
     * `ExplorerPage.tsx` (`L876`, `L1126`)의 `block.header?.blockReward ? ... : '1.00000000'`를 `block.header?.blockReward !== undefined && block.header?.blockReward !== null && block.header?.blockReward !== '' ? Number(block.header.blockReward).toFixed(8) : '1.00000000'`로 교정.
* **완료 검증 기준**:
  * `/api/mining/verify-mnemonic` 연속 31회 이상 호출 시 `429 RATE_LIMIT_EXCEEDED` 반환.
  * 확장프로그램에 유효하지 않은 토큰이 저장된 상태에서 팝업을 열면 무한 오류 대신 즉시 재인증 입력창으로 안전 전환.
  * `BitWishNetwork_BlockChain` 내 `50.000000000` 잔존 문자열 `0건` + `npm run build` 통과.


===========


# ✅ [공정 4] 크롬 확장프로그램 보안·만료 복구 보강 & `20261218_a` 잔여 3건 정리 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 4]`  
> **완료 일시**: 2026-12-23  
> **검증 결과**: `BitWishNetwork_BlockChain` 빌드 **성공 (`exit code 0`)** · `50.000000000` 잔존 **0건** · 백엔드/프론트엔드 `tsc --noEmit` **오류 0건** · `popup.js` 문법 검사 **통과 (`exit code 0`)**

---

## 1. 파일별 세부 수정 내역

### 1) [server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts#L454)
* `app.use('/api/mining/verify-mnemonic', authRateLimiter);` 1줄 추가 (분당 30회 요청 제한으로 JWT 발급 엔드포인트 무차별 대입 방어).

### 2) [popup.js](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_ChromeExtension/popup/popup.js)
* 공통 `handleUnauthorized()` 헬퍼 신설:
  * `unauthorizedHandled` 플래그로 중복 실행 방지.
  * `authToken`, `mnemonicBonusActive` 메모리 및 `chrome.storage.local` 정리.
  * `statsPollingInterval`, `miningPollingInterval`, `timerInterval` 즉시 중단.
  * `showPreAuthUI()` + `syncMnemonicUI()` 호출로 재인증 입력창(`mnemonicInputArea`) 즉시 재노출.
* `fetchMiningStatus`, `syncAttendanceStatus`, `syncBonusToServer`, `btnAttendance` 클릭 핸들러 4곳에 `response.status === 401` 분기 추가 (`btnAttendance`는 세션 만료 안내 `alert` 함께 출력).
* 니모닉 재인증 성공 시 `unauthorizedHandled = false;` 리셋 추가.

### 3) `20261218_a` 잔여 3건 정리
* **`BitWishNetwork_BlockChain/src/core/BitWishBlock.js`**: 구형 파일 삭제 완료 (`Test-Path` → `False`).
* **[BitWishConfig.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_BlockChain/src/config/BitWishConfig.ts#L175-L181)**: `REWARD_SCHEDULE`을 `1.000...`, `0.500...`, `0.250...`, `0.125...`, `0.0625...`로 코어(`BitWishBlockchain.ts`, `BitWishBlock.ts`)와 일치시키고 `npm run build` 재실행 완료.
* **[ExplorerPage.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/Explorer/ExplorerPage.tsx#L876)**: L876·L1126의 `blockReward ?` falsy 체크를 `!== undefined && !== null && !== ''` 명시 체크로 교정하여 숫자 `0` 저장 시에도 `'0.00000000 BW'`로 정확히 표출되도록 개선.

---

## 2. 검증 결과

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **`BitWishNetwork_BlockChain` `npm run build`** | ✅ 성공 (`exit code 0`) |
| **`BitWishBlock.js` 삭제 여부** (`src/core/BitWishBlock.js`) | ✅ `False` (삭제 완료) |
| **`BitWishNetwork_BlockChain` `src`/`dist` 내 `50.000000000` 잔존** | ✅ `0건` |
| **백엔드 · 프론트엔드 `tsc --noEmit`** | ✅ 오류 0건 (`exit code 0`) |
| **`popup.js` 구문 검증** (`node --check`) | ✅ `exit code 0` |

> **정직한 검증 범위 고지**: `/api/mining/verify-mnemonic` 연속 31회 호출 시 `429 RATE_LIMIT_EXCEEDED` 반환 및 확장프로그램 실제 만료 토큰(`401`) 팝업 전환 동작은 이어지는 **`[공정 5]`** 통합 검증에서 실측 확인합니다.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 보안 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* 익스플로러에서 `blockReward`가 숫자 `0`(예: P2P 실링 블록)으로 들어와도 `'1.00000000 BW'`로 오표기되지 않고 `'0.00000000 BW'`로 정확히 표시됩니다.
* 확장프로그램 토큰이 만료되거나 구버전 설치로 토큰이 없을 때, 조용히 오류만 쌓이지 않고 즉시 24단어 재인증 입력창이 보입니다.

### 2) 효율 (Efficiency)
* 만료된 확장프로그램이 2초·3초마다 무한 `401` 폴링 요청을 보내며 서버 로그와 네트워크를 낭비하던 문제가 중단됩니다.

### 3) 보안·코드 정합성 효과 (Effect)
* `/api/mining/verify-mnemonic`에 분당 30회 `authRateLimiter`가 적용되어, 이제 JWT를 발급하는 모든 엔드포인트(`/login`, `/register`, `/auth/*`, `/verify-mnemonic`)가 일관되게 속도 제한으로 보호됩니다.
* 블록체인 코어(`src`/`dist`)에서 구형 `BitWishBlock.js`와 `50 BW` 스케줄 흔적이 완전히 사라져 향후 코드 분석·빌드 혼선이 없어집니다.

### 4) 현재 조성된 시스템 환경
* **`20261220_a` 코드 구현 공정(공정 1 ~ 공정 4) 모두 완료**.
* 남은 최종 공정은 **`[공정 5]` 전 구간 타입체크 · 빌드 · 보안 공격 재현 차단 · 회귀 E2E 통합 검증**입니다.


=================================================================================================


### 🧪 [공정 5] 전 구간 타입체크 · 빌드 · 공격 재현 차단 · 회귀 E2E 통합 검증
* **검증 항목 (전수 통과 필수)**:
  1. **타입체크 & 빌드**:
     * `BitWishNetwork_BlockChain`: `tsc --noEmit` 및 `npm run build` 오류 0건.
     * `BitWishNetwork_MiningSystem`: 백엔드 `tsc --project server/tsconfig.json --noEmit`, 프론트엔드 `tsc --noEmit`, `npm run build` 오류 0건.
  2. **`.env` 로드 & 재시작 세션 영속성 실측**:
     * `npm run backend` 기동 시 `⚠️ [JWT Security]` 경고 미출력 + `5001` 포트 기동 확인.
     * 서버 재시작 전 발급받은 JWT로 재시작 후 `/api/mining/status/:address` 호출 시 `200 OK` 유지 확인.
  3. **보안 공격 재현 차단 실측**:
     * 무인증 `GET /api/user/status/:address`에 `secondPasswordHash` / `encryptedMnemonic` / `kycApplication` / `ipAddress` **전부 미포함** 확인.
     * `POST /api/user/auth/verify`에 `secondPasswordHash`만 전송 시 **`400` 차단** 확인.
     * `POST /api/mining/verify-mnemonic` 과다 호출 시 **`429` 차단** 확인.
     * 기존 `test-onchain-all-phases-e2e.ts` 및 `test-referral-block-fix-e2e.ts` **전수 PASS** 확인.
  4. **브라우저·확장프로그램 직접 확인 시나리오 (대표님 최종 눈 확인)**:
     * 신규 지갑 생성 → DB `signingPublicKey` 즉시 등록 확인 → 로그아웃 → 24단어 재로그인 시 `나의 지갑`/`마이닝 창` 데이터 정상 출력.
     * `TESTNET` 송금 성공 확인 + 입력값 작성 후 `MAINNET` 전환 시 입력칸 100% 초기화 확인.
     * 확장프로그램 새로고침 → 24단어 인증 → `+30%` 부스트 / `+5%` 출석 정상 반영 확인.


===========


# ✅ [공정 5] 전 구간 타입체크 · 빌드 · 공격 재현 차단 · 회귀 E2E 통합 검증 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 5]`  
> **완료 일시**: 2026-12-23  
> **종합 판정**: **코드 · 빌드 · 보안 공격 재현 차단 · 기존 E2E 회귀 검증 전 항목 PASS** *(브라우저·확장프로그램 최종 눈 확인 항목만 아래 별도 체크리스트로 안내)*

---

## 1. 타입체크 · 프로덕션 빌드 실측 결과

| 검증 대상 | 명령 | 결과 |
| :--- | :--- | :---: |
| **`BitWishNetwork_BlockChain`** | `npx tsc --noEmit` + `npm run build` | ✅ 오류 0건 (`exit code 0`) |
| **`BitWishNetwork_MiningSystem` (백엔드)** | `npx tsc --project server/tsconfig.json --noEmit` | ✅ 오류 0건 (`exit code 0`) |
| **`BitWishNetwork_MiningSystem` (프론트엔드)** | `npx tsc --project tsconfig.json --noEmit` | ✅ 오류 0건 (`exit code 0`) |
| **`BitWishNetwork_MiningSystem` (웹팩 빌드)** | `npm run build` | ✅ 성공 (`webpack 5.102.1 compiled with 3 warnings in 10346 ms`, `exit code 0`) |

---

## 2. `.env` 로드 · 보안 공격 재현 차단 실측 결과

로컬 MongoDB 연동 임시 검증 서버에서 실제 공격 시나리오를 재현해 검증했습니다. *(검증용 임시 지갑 문서와 임시 스크립트는 종료 직후 100% 삭제 완료)*

| 검증 항목 | 기대 결과 | 실측 결과 | 판정 |
| :--- | :--- | :--- | :---: |
| **`.env` 로드 및 `⚠️ [JWT Security]` 미출력** | 경고 없음, `JWT_SECRET` 64자 로드 | 경고 없음, `JWT_VERIFY_OK=true` | ✅ PASS |
| **무인증 `GET /api/user/status/:address`** | 민감 필드 0개 노출 | `status=200`, `leaked=[]`, `hasSecondPassword=true` | ✅ PASS |
| **`POST /api/user/auth/verify` 해시 단독 요청** | `400 SIGNATURE_REQUIRED` 차단 | `status=400`, `errorCode=SIGNATURE_REQUIRED` | ✅ PASS |
| **`POST /api/user/auth/bind-legacy-key` 오답 비번** | `401` 차단 | `status=401` | ✅ PASS |
| **`POST /api/user/auth/bind-legacy-key` 정상 전환** | `200` 바인딩 + JWT 발급 | `status=200`, `hasToken=true` | ✅ PASS |
| **`POST /api/user/auth/bind-legacy-key` 재호출** | `403 SIGNING_KEY_IMMUTABLE` 차단 | `status=403`, `errorCode=SIGNING_KEY_IMMUTABLE` | ✅ PASS |
| **발급 JWT로 `/api/mining/status/:address` 호출** | `.env` `JWT_SECRET` 검증 및 `200` | `wallet match=true`, `status=200` | ✅ PASS |
| **`POST /api/mining/verify-mnemonic` 과다 호출** | `429 RATE_LIMIT_EXCEEDED` 차단 | `429=true` *(공유 `authRateLimiter` 30회 한도, 선행 4회 포함 #27에서 차단)* | ✅ PASS |

---

## 3. 기존 E2E 회귀 테스트 실측 결과

| 테스트 스크립트 | 결과 | 비고 |
| :--- | :---: | :--- |
| **`test-onchain-all-phases-e2e.ts`** (`$env:PORT='5055'`) | ✅ `exit code 0` PASS | 테스트넷 ECDSA·6:4·합의·Faucet, 메인넷 위변조 차단, 10건 동시 따닥 방어(1건 성공/9건 `409`), 50자리 잔액 오차 `0`, 메인넷-테스트넷 격리 **전수 통과** |
| **`test-referral-block-fix-e2e.ts`** | ✅ `exit code 0` PASS | `BITWISH_P2P_SEALER` 2개 공존 카운트 분리, 추천 가입(`+2 BW`) 신규 물리 블록 2개 주조(`#51`, `#52`, 각 `1.00000000 BW`), 부모/자식 `Referral Reward` 1:1 매칭, 재기동 중복 `0건` **전수 통과** |

> **정직한 테스트 참고사항**: `test-onchain-all-phases-e2e.ts`는 내부에서 `server/index.ts`를 import하므로 `PORT` 미지정 시 `.env`의 `PORT=5000`을 읽어 기존 5000 포트와 충돌(`EADDRINUSE`)할 수 있습니다. 본 검증에서는 `$env:PORT='5055'`로 격리 실행해 정상 통과시켰습니다.

---

## 4. 대표님 브라우저 · 크롬 확장프로그램 최종 눈 확인 체크리스트

*(자동화 환경에서 대신할 수 없는 실제 UI 확인 항목 3가지입니다)*

1. **백엔드 재기동 확인**: `npm run backend` 실행 시 **`⚠️ [JWT Security]` 경고가 없고 `5001` 포트로 기동**되는지 확인.
2. **신규 지갑 / 구형 지갑 / `TransferModal` 확인**:
   * 신규 지갑 생성 → DB `signingPublicKey` 즉시 등록 → 로그아웃 → 24단어 재로그인 시 `나의 지갑`/`마이닝 창` 정상 출력.
   * `TESTNET` 송금 성공 확인 + 입력값 작성 후 `MAINNET` 탭 전환 시 모든 입력칸 100% 초기화 확인.
3. **크롬 확장프로그램 확인**: 확장프로그램 새로고침 → 24단어 인증 → `+30%` 부스트 / `+5%` 출석 정상 반영 확인.


=================================================================================================


### 🔒 [공정 6] `MiningStatusModal` 로그아웃 세션 키(`bw_auth_session`, `wallet_auth_session`) 누락 복구
* **수립 일자**: 2026-12-23 *(대표님 브라우저 실전 테스트 중 발견)*
* **근본 원인**:
  * [MyWalletModal.tsx:691-695](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx#L691-L695) `Logout` 버튼은 `wallet_auth_session`, `bw_auth_session`, `bw_mining_auth`, `bw_auth_token`, `bw_ephemeral_unlock_key` 5종을 모두 삭제함.
  * 반면 [MiningStatusModal.tsx:519-525](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx#L519-L525) `Logout` 버튼은 `bw_mining_auth`, `bw_auth_token`, `bw_ephemeral_unlock_key` 3종만 삭제하고 **`bw_auth_session`과 `wallet_auth_session` 삭제가 누락**되어 있음.
  * 이로 인해 마이닝 상태창 로그아웃 후 다시 열 때 [HomePage.tsx:425-435](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/HomePage/HomePage.tsx#L425-L435)의 `walletService.getAuthSession()`이 남아 있는 `bw_auth_session`을 유효 세션으로 판단하여 **랜덤 니모닉 입력 승인 모달을 건너뛰고 마이닝 상태창이 그대로 열리며**, JWT(`bw_auth_token`)만 삭제된 상태라 API 호출이 `401 (Unauthorized)`로 실패해 `0.00000000 BW`로만 표시되는 현상이 발생함.
* **목적**: 마이닝 상태창 `Logout` 시에도 나의 지갑 `Logout`과 **100% 동일한 세션/토큰 5종 일괄 소거**를 수행하여, 재진입 시 반드시 랜덤 니모닉 승인 모달을 거치도록 보안 정합성을 복구함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx`
* **세부 구현 명세**:
  1. [MiningStatusModal.tsx:519-525](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx#L519-L525) `Logout` 버튼 `onClick` 핸들러에 누락된 세션 키 2종 삭제 추가:
     ```ts
     localStorage.removeItem('wallet_auth_session');
     localStorage.removeItem('bw_auth_session');
     localStorage.removeItem('bw_mining_auth');
     localStorage.removeItem('bw_auth_token');
     sessionStorage.removeItem('bw_ephemeral_unlock_key');
     window.location.reload();
     ```
     *(기존 `MyWalletModal.tsx` `Logout` 로직과 삭제 키 5종 100% 일치)*
* **완료 검증 기준**:
  * 프론트엔드 `npx tsc --project tsconfig.json --noEmit` 오류 **0건** 및 `npm run build` 성공.
  * **브라우저 실전 확인**:
    1. 마이닝 상태창에서 `Logout` 클릭 → `localStorage`에서 `bw_auth_session`, `wallet_auth_session`, `bw_mining_auth`, `bw_auth_token` 및 `sessionStorage`의 `bw_ephemeral_unlock_key`가 모두 삭제됨.
    2. 다시 `마이닝 시작` 클릭 시 **랜덤 니모닉 입력 승인 모달**이 정상적으로 출력됨.
    3. `401 (Unauthorized)` 콘솔 오류 없이 재인증 후 마이닝 데이터와 `나의 지갑` 데이터가 정상 출력됨.
* **현재 상태**: **공정 6 계획서 작성 완료 / 착수 승인 대기** *(대표님 지시 전까지 실제 구동 소스코드 미수정)*


==========


# ✅ [공정 6] `MiningStatusModal` 로그아웃 세션 키(`bw_auth_session`, `wallet_auth_session`) 누락 복구 완료 보고서

> **공정 기준**: `BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` (Rev 1.1) `[공정 6]`  
> **완료 일시**: 2026-12-23  
> **수정 파일**: [MiningStatusModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx#L518-L527) *(최소 변경 `+2 / -0`줄)*  
> **검증 결과**: 프론트엔드 `tsc --noEmit` **오류 0건** + Webpack 프로덕션 빌드(`dist/`) **성공 (`9340 ms`, `exit code 0`)**

---

## 1. 실제 변경 내역 (`git diff`)

```diff
diff --git a/BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx b/BitWishNetwork_MiningSystem/src/components/MiningStatusModal/MiningStatusModal.tsx
                             className="logout-header-button"
                             onClick={() => {
                                 if (window.confirm('로그아웃 하시겠습니까?')) {
+                                    localStorage.removeItem('wallet_auth_session');
+                                    localStorage.removeItem('bw_auth_session');
                                     localStorage.removeItem('bw_mining_auth');
                                     localStorage.removeItem('bw_auth_token');
                                     sessionStorage.removeItem('bw_ephemeral_unlock_key');
```

* 이제 `MiningStatusModal.tsx` `Logout` 버튼도 `MyWalletModal.tsx` `Logout` 버튼과 **100% 동일한 세션/토큰 5종**을 일괄 소거합니다:
  1. `wallet_auth_session`
  2. `bw_auth_session` *(10분 세션 판단 핵심 키)*
  3. `bw_mining_auth`
  4. `bw_auth_token` *(JWT)*
  5. `bw_ephemeral_unlock_key` *(세션 임시 복호화 키)*

---

## 2. 검증 결과

| 검증 항목 | 실측 결과 |
| :--- | :---: |
| **프론트엔드 TypeScript 컴파일** (`npx tsc --project tsconfig.json --noEmit`) | ✅ 오류 0건 (`exit code 0`) |
| **프론트엔드 프로덕션 웹팩 빌드** (`npm run build`) | ✅ 성공 (`webpack 5.102.1 compiled with 3 warnings in 9340 ms`, `exit code 0`) |
| **변경 범위** (`git diff`) | ✅ `MiningStatusModal.tsx` 1개 파일 (`+2 / -0`줄) |

> **정직한 검증 범위 고지**: 본 단계에서는 TypeScript 컴파일과 웹팩 프로덕션 빌드까지 완료했습니다. 아래 브라우저 실전 확인은 대표님께서 **`Ctrl + Shift + R` (강력 새로고침)** 후 직접 확인해 주시면 됩니다.
> 1. 마이닝 상태창에서 `Logout` 클릭 → `localStorage`/`sessionStorage` 내 5종 키 일괄 삭제 확인.
> 2. 다시 `마이닝 시작` 클릭 → **랜덤 니모닉 입력 승인 모달**이 정상적으로 출력되는지 확인.
> 3. 재인증 후 `401 (Unauthorized)` 콘솔 오류 없이 마이닝·`나의 지갑` 데이터가 정상 출력되는지 확인.

---

## 3. 이 작업으로 달라지는 가시성 · 효율 · 보안 효과 · 시스템 환경

### 1) 가시성 (Visibility)
* 마이닝 상태창 로그아웃 후 재진입할 때 JWT만 사라진 반쪽 상태(`401` 콘솔 오류 + `0.00000000 BW` 빈 화면)가 사라지고, **정상적인 랜덤 니모닉 입력 승인 모달**이 명확히 표시됩니다.

### 2) 효율 (Efficiency)
* 기존 코드에 단 2줄만 핀포인트로 보강하여 기존 채굴·보너스·가맹점·지갑 로직에 어떤 부작용도 주지 않았습니다.

### 3) 보안 효과 (Effect)
* **`나의 지갑`과 `마이닝 상태창` 로그아웃 보안 수준 100% 통일**: 어느 창에서 로그아웃하더라도 10분 세션(`bw_auth_session`), 레거시 세션(`wallet_auth_session`, `bw_mining_auth`), JWT(`bw_auth_token`), 임시 복호화 키(`bw_ephemeral_unlock_key`)가 남김없이 소거됩니다.

### 4) 현재 조성된 시스템 환경
* **`20261220_a` (Rev 1.1) 공정 1 ~ 공정 6 전 과정 완료**:
  * `[공정 1]` `dotenv` `JWT_SECRET` 로드 복구 (`5001` 포트 유지, 기동 경고 제거 확인)
  * `[공정 2]` `secondPasswordHash` 노출/JWT 탈취 경로 폐쇄, 신규 지갑 공개키 즉시 바인딩, 구형 지갑 1회 전환, `clearAuthSession` 정리
  * `[공정 3]` `TransferModal` 입력값 잔존 및 `catch` 에러 은폐 복구
  * `[공정 4]` `/api/mining/verify-mnemonic` Rate-Limit, 확장프로그램 `popup.js` `401` 자동 복귀, `20261218_a` 잔여 3건 정리
  * `[공정 5]` 전 구간 타입체크 · 빌드 · 보안 공격 재현 차단 · 회귀 E2E 통합 검증
  * `[공정 6]` `MiningStatusModal` 로그아웃 세션 키 2종 누락 복구


=================================================================================================


## 4. 별도 후속 분리 과제 (`20261220_작업 일지.md`)
본 계획서(`20261220_a`) 완료 후, 아래 2건은 **`20261220_b`** 계획서로 분리하여 정밀 분석·설계합니다:
1. 관리자 확장프로그램 부스트 종료 일시 초 단위(`:59`) 정합화 및 동기화 유저 수 `1명` 표기 원인·전체 유저 정책 정비.
2. KYC 신청기간 공고의 전역 노출(홈페이지 메인 · 흐르는 공지 · 팝업 · 나의 지갑 · 마이닝 페이지) 및 기간 종료 시 자동 해제.
