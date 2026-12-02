# [기술 명세서 17] 실시간 TOTP 암호화 기반 Google OTP(2FA) 동적 QR 발급·검증 및 비밀키 API 마스킹 보안 아키텍처

> **문서 번호**: BW-SPEC-OTP-017  
> **버전**: Rev 1.0 (실제 `speakeasy` RFC-6238 TOTP 암호화, API 비밀키 마스킹, 동적 `QRCodeSVG` 및 메인넷 송금 연동 완결판)  
> **최초 작성일**: 2026-12-02 (`[공정 4]`, `[공정 5]`, `[공정 7]` 완결 반영)  
> **대상 시스템**: `BitWishNetwork_MiningSystem`  
> **핵심 구현 파일**:  
> - `package.json` (`speakeasy`, `@types/speakeasy`, `qrcode.react`)  
> - `server/models/User.ts` (`otpSecret`, `otpTempSecret`, `isOTPEnabled`)  
> - `server/routes/otp.ts` (`POST /api/otp/generate`, `POST /api/otp/verify-and-enable`)  
> - `server/index.ts` (`/api/otp` 라우터 마운트)  
> - `server/controllers/UserController.ts` (`getUserStatus`, `login` 내 비밀키 마스킹)  
> - `server/controllers/MiningController.ts` (`getUserStatus` 내 비밀키 마스킹)  
> - `server/services/FeeDistributionEngine.ts` (메인넷 P2P 송금 시 실시간 TOTP 6자리 검증)  
> - `src/components/MyWalletModal/MyWalletModal.tsx` (동적 `QRCodeSVG`, 수동 키 복사, 재설정 플로우)  
> - `src/components/MyWalletModal/TransferModal.tsx` (송금 시 6자리 OTP 입력 및 잠금 가드)  

---

## 1. 아키텍처 개요 및 2단계 비밀키 생애주기

과거 로컬 샘플 이미지를 띄우고 `alert`만 표시하던 모형(Mock) OTP 뷰를 완전히 폐기하고, 국제 표준 **RFC-6238 TOTP (`speakeasy` Base32)** 기반의 동적 비밀키 발급 $\rightarrow$ 스마트폰 Google Authenticator 연동 검증 $\rightarrow$ API 비밀키 마스킹 $\rightarrow$ 메인넷 P2P 송금 실시간 서명 검증까지 단일 보안 파이프라인을 구축했습니다.

```mermaid
sequenceDiagram
    participant U as 사용자 (MyWalletModal)
    participant API as OTP API (/api/otp)
    participant DB as MongoDB (User)
    participant Status as 조회 API (User/MiningController)
    participant P2P as 송금 엔진 (FeeDistributionEngine)

    U->>API: POST /api/otp/generate (walletAddress)
    API->>DB: KYC 승인(isKycVerified) & 기활성 여부 점검
    API->>DB: 임시 비밀키 otpTempSecret(Base32) 저장 (otpSecret 미변경)
    API-->>U: otpauthUrl + 수동 입력용 secretKey 반환
    U->>U: QRCodeSVG 실시간 렌더링 & 스마트폰 Google Authenticator 스캔

    U->>API: POST /api/otp/verify-and-enable (walletAddress, 6자리 token)
    API->>API: speakeasy.totp.verify(otpTempSecret, token, window=1)
    API->>DB: otpSecret = otpTempSecret, otpTempSecret = null, isOTPEnabled = true
    API-->>U: { success: true, isOTPEnabled: true }

    Note over Status: GET /user/status, /mining/status, POST /login
    Status->>DB: User 조회
    Status->>Status: delete safeUser.otpSecret & delete safeUser.otpTempSecret
    Status-->>U: 비밀키 완전 마스킹(미노출) 상태로 isOTPEnabled만 반환

    U->>P2P: 메인넷 P2P 송금 요청 + 6자리 otpCode
    P2P->>P2P: speakeasy.totp.verify(user.otpSecret, otpCode, window=1)
```

---

## 2. 데이터 모델 및 API 응답 비밀키 마스킹 보안 규칙

### 2.1 `User` 스키마 2단계 비밀키 분리 (`server/models/User.ts`)
| 필드명 | 타입 / 기본값 | 용도 및 보안 격리 원칙 |
| :--- | :--- | :--- |
| `otpSecret` | `String \| null` (default `null`) | 6자리 인증을 통과하여 **영구 확정된 Base32 비밀키** |
| `otpTempSecret` | `String \| null` (default `null`) | QR만 발급받고 아직 6자리 확인을 마치지 않은 **임시 비밀키** (미완료 상태에서 기존 `otpSecret` 오염 방지) |
| `isOTPEnabled` | `Boolean` (default `false`) | 프론트엔드에 노출 가능한 유일한 활성화 플래그 |

### 2.2 조회·로그인 API 비밀키 완전 마스킹 (`UserController.ts`, `MiningController.ts`)
* `UserController.getUserStatus()`, `UserController.login()`, `MiningController.getUserStatus()`는 모두 `user.toObject()` 직렬화 직후 아래 마스킹을 강제 집행하여 네트워크 패킷이나 개발자 도구를 통한 비밀키 탈취를 100% 차단합니다:
```typescript
const safeUser = user.toObject();
delete (safeUser as any).otpSecret;
delete (safeUser as any).otpTempSecret;
```

---

## 3. 백엔드 OTP 발급·검증·재설정 API (`server/routes/otp.ts`)

### 3.1 `POST /api/otp/generate` (동적 QR 및 임시 비밀키 발급)
1. **계정 및 권한 검증**: 지갑 존재 여부(대소문자 무시 `RegExp`), 시스템 금고 차단(`403`), **KYC 승인 여부(`user.isKycVerified === true`)** 확인(`403`).
2. **기활성 계정 무단 덮어쓰기 차단 (보안 가드)**:
   * 이미 `isOTPEnabled && otpSecret`가 존재하는 경우, 유효한 **기존 6자리 `currentOtpCode`** (`speakeasy.totp.verify`, `window: 1`) 또는 `secondPasswordHash`가 검증되지 않으면 **`403 Forbidden`** 으로 재발급을 차단합니다.
3. **고유 시크릿 생성**:
   * `speakeasy.generateSecret({ length: 20, name: 'BitWish Network (' + addressShort + ')', issuer: 'BitWish Network' })`
   * 생성된 Base32 키를 `user.otpTempSecret`에 임시 저장 후, `{ otpauthUrl, secretKey, isReset }`를 반환합니다.

### 3.2 `POST /api/otp/verify-and-enable` (6자리 수학적 검증 및 영구 활성화)
1. **형식 검증**: `/^\d{6}$/` 6자리 숫자 코드 확인 (`400`).
2. **임시 키 검증**: `user.otpTempSecret` 존재 확인 (`400`).
3. **TOTP 시간 오차 허용 검증**: `speakeasy.totp.verify({ secret: user.otpTempSecret, encoding: 'base32', token, window: 1 })` (앞뒤 ±30초 스텝 오차 허용).
4. **영구 승격**: 일치 시 `user.otpSecret = user.otpTempSecret`, `user.otpTempSecret = null`, `user.isOTPEnabled = true`로 저장합니다.

---

## 4. 프론트엔드 동적 QR UI 및 메인넷 송금 연동

### 4.1 `MyWalletModal.tsx` OTP 설정·관리 UI (`ko, en, ja, zh` 4개국어 완결)
* **미등록 KYC 승인자**: `kycCongrats` 축하 안내 확인 즉시 `POST /api/otp/generate`를 호출하고 `otpSetup` 화면으로 진입합니다.
* **동적 렌더링 및 편의 기능**: `qrcode.react`의 `<QRCodeSVG value={otpAuthUrl} size={180} level="M" />`로 회원별 실시간 QR을 그리며, 카메라 스캔이 어려운 환경을 위해 **수동 입력 Base32 비밀키와 원클릭 `[복사]` 버튼**을 제공합니다.
* **기등록자 보호 및 안전 재설정**: 대시보드 버튼에 `(등록완료)` 배지를 표시하며, 이미 등록된 회원이 클릭 시 `✅ Google OTP 보안 보호 활성화됨` 상태 카드와 **`[🔄 OTP 기기 변경 / 재설정]`**(기존 6자리 코드 입력 검증 필수) 화면을 제공합니다.

### 4.2 메인넷 P2P 송금 실시간 검증 연계 (`FeeDistributionEngine.ts`, `TransferModal.tsx`)
* `MAINNET` 송금 시 `TransferModal`은 `!isOTPEnabled` 차단 배너 및 6자리 숫자 사전 검증을 수행하며, 백엔드 `executeP2PTransfer`는 `user.otpSecret`으로 실시간 TOTP를 최종 검증(`OTP_NOT_ENABLED`, `OTP_REQUIRED`, `OTP_INVALID`)합니다.

---

## 5. 종합 E2E 검증 결과 (`[공정 4]` & `[공정 7]` 트랙 B)
* KYC 미승인 차단(`403`) $\rightarrow$ 승인 후 `otpauth://totp/...` 동적 발급(`200`) $\rightarrow$ 오입력 차단(`400`) $\rightarrow$ 실시간 TOTP 6자리 검증·활성화(`isOTPEnabled: true`) 검증 통과.
* 활성화 전후 `UserController.getUserStatus()` 및 `MiningController.getUserStatus()` API 응답 내 `otpSecret`·`otpTempSecret` **완전 미노출** 확인.
* 인증 없는 재발급 차단(`403`) 및 기존 6자리 코드 인증 후 새 비밀키 재발급(`200`, `isReset: true`), 메인넷 P2P 송금(`OTP_INVALID` 차단 $\to$ 정상 OTP 통과)까지 실측 검증 완료.
