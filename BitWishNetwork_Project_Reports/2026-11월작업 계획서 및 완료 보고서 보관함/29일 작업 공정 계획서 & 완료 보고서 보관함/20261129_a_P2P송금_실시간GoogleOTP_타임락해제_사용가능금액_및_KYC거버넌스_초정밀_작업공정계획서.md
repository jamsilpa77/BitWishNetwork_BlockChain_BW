# [초정밀 작업공정계획서] P2P 온체인 송금·실시간 Google OTP·15일 타임락 해제 사용가능금액 회계 엔진 및 KYC 거버넌스 전면 수복

> **문서 번호**: BW-PLAN-P2P-OTP-KYC-20261129-A1  
> **수립 일자**: 2026-11-29  
> **보관 위치**: `c:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_Project_Reports\2026-11월작업 계획서 및 완료 보고서 보관함\29일 작업 공정 계획서 & 완료 보고서 보관함\`  
> **대상 시스템**: `BitWishNetwork_MiningSystem` (나의 지갑 모달, P2P 송수신 모달, 백엔드 트랜잭션 엔진, TOTP 인증 모듈, 관리자 KYC 센터)  
> **책임 아키텍트**: Antigravity 코어 엔지니어링 팀  
> **상태**: 승인 대기 (대기 모드 준수 — 사용자 착수 승인 전 실제 구동 코드 일체 수정 금지)  

---

## 1. 수립 배경 및 근본 결함 분석

본 초정밀 작업공정계획서는 대표님의 2026년 11월 29일 현장 상태점검 지시에 따라, 과거 작업자가 외형(UI)만 만들어두고 실제 핵심 백엔드 파이프라인과 트랜잭션 회계 처리를 방치/하드코딩으로 은폐했던 **4대 핵심 결함**을 발본색원하여 완벽한 블록체인 P2P 실거래 시스템으로 수복하기 위해 수립되었습니다:

```mermaid
flowchart TD
    subgraph DEFECTS["❌ 현재 시스템의 핵심 결함 실태"]
        D1["결함 1: 15일 타임락이 풀려도 availableBalance에 코인이 0으로 고정되는 회계 단절"]
        D2["결함 2: Google OTP가 로컬 샘플 이미지만 띄우고 alert로 끝나는 가짜(Mock) 화면"]
        D3["결함 3: 송금하기 클릭 시 무조건 '아직 KYC 기간이 아닙니다' 팝업 하드코딩 및 이체 API 부재"]
        D4["결함 4: 관리자 KYC 공고 날짜 관리 부재(2026.04.27 하드코딩) 및 승인/반려 외 상태(보류 등) 미지원"]
    end

    subgraph RECOVERY["✅ 초정밀 5단계 수복 로드맵"]
        R1["공정 1: 15일 타임락 해제 자산 -> availableBalance 실시간 회계 정산 엔진 구축"]
        R2["공정 2: 실제 TOTP 암호화 기반 Google OTP 동적 발급 및 6자리 검증 파이프라인 완성"]
        R3["공정 3: 온체인 P2P 코인 송금 엔진, 수수료 0.01% 처리 및 잔액 차감/가산 API 완성"]
        R4["공정 4: 관리자 KYC 접수 기간 동적 설정 콘솔 및 다단계(신청/대기/보류/반려/승인) 심사 체계 구축"]
        R5["공정 5: 종합 런타임 E2E 실동작 검증 (KYC승인 -> 타임락해제 -> OTP등록 -> P2P이체)"]
    end

    D1 --> R1
    D2 --> R2
    D3 --> R3
    D4 --> R4
    R1 & R2 & R3 & R4 --> R5
```

---

## 2. 5대 초정밀 수복 공정 상세 명세

=================================================================================================


### 🛠️ [공정 1] 15일 타임락 해제 자산(`UNLOCKED`) ➡️ 지갑 `사용 가능 금액(availableBalance)` 실시간 회계 정산 엔진 구축

- **결함 원인**:
  - `SettlementWorker.ts`에서 매일 자정 15일이 지난 레코드를 `MonthlySettlement.migrationStatus = 'UNLOCKED'`로 전환하지만, 사용자 지갑의 `availableBalance`로 합산 적립해 주는 회계 로직이 백엔드에 부재하여 지갑 화면에 항상 `0.00000000 BW`로 노출됨.
- **대상 파일**:
  - `server/controllers/UserController.ts` 및 `server/routes/user.ts` (또는 `mining.ts`)
  - `server/cron/SettlementWorker.ts`
  - `src/components/MyWalletModal/MyWalletModal.tsx`
- **수복 설계**:
  1. **백엔드 사용자 상태 조회 API (`GET /api/user/status/:address`) 고도화**:
     - `MonthlySettlement` 컬렉션에서 해당 지갑 주소의 `migrationStatus`가 `UNLOCKED` 또는 `MIGRATED`인 모든 레코드의 `totalAmount`를 50자리 정밀도(`Decimal.js`)로 전수 합산.
     - 사용자가 P2P로 송금한 누적 출금액(`sentAmount`)과 수신받은 누적 입금액(`receivedAmount`)을 합산 차감/가산하여 **실제 거래 가능한 순수 사용 가능 잔액(`availableBalance`)을 정확히 산출**.
  2. **응답 데이터 규격 통일**:
     ```typescript
     // 백엔드 반환 데이터 구조
     {
         success: true,
         user: {
             walletAddress: address,
             availableBalance: calculatedAvailableBalanceStr, // 50자리 초정밀 문자열
             totalSettledAmount: totalSettledAmountStr,
             isKycVerified: user.isKycVerified,
             isOTPEnabled: user.isOTPEnabled,
             ...
         }
     }
     ```
  3. **프론트엔드 연동**:
     - `MyWalletModal.tsx`에서 서버가 계산한 `availableBalance`를 즉각 수신하여 화면 중앙의 `사용 가능 금액` 카드 및 송금 모달에 50자리 무결점 규격으로 표시.


==========





=================================================================================================


### 🛠️ [공정 2] 실제 TOTP 암호화 기반 Google OTP 동적 발급 및 6자리 검증 파이프라인 완성

- **결함 원인**:
  - 현재 OTP 설정 뷰는 과거 작업자의 로컬 임시 샘플 PNG 이미지 파일이 하드코딩되어 있고, 버튼 클릭 시 브라우저 `alert`만 띄우는 가짜(Mock) 화면임.
- **대상 파일**:
  - `server/models/User.ts`
  - `server/routes/user.ts` (또는 신설 `server/routes/otp.ts`)
  - `src/components/MyWalletModal/MyWalletModal.tsx`
- **수복 설계**:
  1. **User 스키마 보강**:
     - `User.ts`에 `otpSecret: { type: String, default: null }` 및 `isOTPEnabled: { type: Boolean, default: false }` 명확화.
  2. **OTP 비밀키 생성 API (`POST /api/otp/generate`)**:
     - `speakeasy.generateSecret({ length: 20, name: 'BitWish Network (' + addressShort + ')' })`를 호출하여 Base32 고유 비밀키 및 `otpauth://totp/...` URI 생성.
     - 클라이언트에 Base32 비밀키와 URI를 반환하고, DB에는 승인 전 임시 저장.
  3. **프론트엔드 동적 QR 렌더링**:
     - 하드코딩된 이미지 태그를 제거하고, `qrcode.react` (`QRCodeSVG`)를 활용하여 발급된 URI를 100% 동적 QR코드로 실시간 렌더링.
     - 유저가 구글 OTP 앱에서 직접 입력할 수 있는 16자리 영문 텍스트 키도 함께 화면에 제공.
  4. **OTP 등록 검증 API (`POST /api/otp/verify-and-enable`)**:
     - 유저가 입력한 6자리 코드와 저장된 비밀키를 `speakeasy.totp.verify`로 실시간 검증 (오차 허용 범위 `window: 1`).
     - 일치 시 `isOTPEnabled = true`, `otpSecret = secret`으로 DB에 안전하게 영구 저장.


==========





=================================================================================================


### 🛠️ [공정 3] 온체인 P2P 코인 송금 엔진, 수수료 0.01% 처리 및 잔액 차감/가산 API 완성

- **결함 원인**:
  - `TransferModal.tsx`의 `handleSend`가 `아직 KYC 신청 기간이 아닙니다.` 텍스트 팝업만 띄우며 실제 이체 로직이 완전 단절되어 있음.
- **대상 파일**:
  - `server/routes/transaction.ts`
  - `src/components/MyWalletModal/TransferModal.tsx`
  - `src/services/BlockchainService/WalletService.ts`
- **수복 설계**:
  1. **실제 P2P 송금 백엔드 API (`POST /api/transactions/transfer`) 신설**:
     - **보안 검증 단계**:
       - ① 송신자 및 수신자 지갑 주소 유효성 검증 (`BW` + 40자리 Hex).
       - ② 송신자 및 수신자의 **KYC 승인 여부(`isKycVerified === true`)** 동시 검증.
       - ③ 송신자의 **Google OTP 6자리 코드 실시간 검증** (`speakeasy.totp.verify`).
       - ④ 송신자의 **사용 가능 잔액(`availableBalance`) 대비 출금액 + 수수료(0.01%) 초과 여부** 50자리 초정밀 검증.
     - **원자적 회계 처리**:
       - 네트워크 수수료 `fee = amount * 0.0001` (0.01%) 계산.
       - 트랜잭션 기록(`Transaction` 컬렉션)에 고유 트랜잭션 해시(`txHash`) 및 온체인 블록 연계 메타데이터 생성.
       - 수수료는 재단/소각 주소로 이관되고, 수신자에게 순수 `amount`가 즉시 안전하게 가산.
  2. **프론트엔드 `handleSend` 연동**:
     - 하드코딩 차단 팝업을 제거하고, 정상적인 유효성 검사 통과 시 실제 API를 호출하여 즉각 송금 실행 및 성공 영수증 모달 출력.


==========





=================================================================================================


### 🛠️ [공정 4] 관리자 KYC 접수 기간 동적 설정 콘솔 및 다단계(신청/대기/보류/반려/승인) 심사 체계 구축

- **결함 원인**:
  - KYC 접수 안내 문구가 `(접수 기간: 2026.04.27 ~ 상시)`로 언어 파일에 하드코딩되어 있고, 관리자가 공고 기간을 제어할 수 없으며 심사 상태도 단순 승인/반려만 존재함.
- **대상 파일**:
  - `server/models/SystemConfig.ts`
  - `server/routes/admin.ts`
  - `src/components/AdminPage/KYCManager.tsx`
  - `src/components/MyWalletModal/KYCFormModal.tsx`
- **수복 설계**:
  1. **KYC 공고 및 접수 기간 거버넌스 설정 신설**:
     - `SystemConfig`에 `kyc_notice_policy` 모델 신설 (`startDate`, `endDate`, `noticeTitle`, `noticeContent`).
     - 관리자 센터에서 접수 시작일과 마감일을 지정하여 공고할 수 있는 컨트롤 패널 탑재.
     - 유저용 `KYCFormModal.tsx`의 상단 공지 박스가 관리자가 설정한 공고 내용과 접수 기간을 실시간으로 가져와 동적 렌더링하도록 수복.
  2. **다단계 심사 상태 관리 체계 구축**:
     - 기존 `PENDING`, `APPROVED`, `REJECTED`에 더해 **`HOLD (보류)`** 및 **`WITHDRAWN (철회)`** 상태를 정식 수용.
     - 관리자 KYC 심사 패널 상단에 `[전체]`, `[심사대기]`, `[보류]`, `[승인완료]`, `[반려]` 탭을 신설하여 신청 건들을 체계적으로 필터링 및 관리할 수 있도록 고도화.


==========





=================================================================================================


### 🛠️ [공정 5] 종합 런타임 E2E 실동작 검증 (KYC 승인 ➡️ 타임락 해제 ➡️ OTP 등록 ➡️ P2P 송수신)

- **검증 항목**:
  1. **KYC 신청 및 관리자 승인**: 유저 서류 제출 $\to$ 관리자 센터 즉시 반영 $\to$ 승인 처리 $\to$ `isKycVerified: true` 전환 실측.
  2. **타임락 해제 및 사용 가능 금액 반영**: 15일 만료된 정산분이 `availableBalance`에 50자리 규격으로 정상 적립되는지 확인.
  3. **실시간 구글 OTP 등록**: 스마트폰 Google Authenticator 앱으로 QR코드 스캔 $\to$ 6자리 입력 $\to$ 백엔드 등록 성공 실측.
  4. **P2P 실거래 송금/수신**:
     - A 지갑에서 B 지갑으로 1.00000000 BW 송금 시도.
     - OTP 6자리 입력 $\to$ 수수료 0.00010000 BW 차감 $\to$ B 지갑에 1.00000000 BW 입금 확인 $\to$ 양측 지갑 잔액 칼동기화 검증.
  5. **익스플로러 트랜잭션 공시**: P2P 거래 내역이 익스플로러 최신 트랜잭션 목록에 온체인 해시와 함께 정상 등재되는지 최종 확인.


==========





=================================================================================================


## 3. 작업 안전 수칙 및 환경 보존 서약

1. **사용자 명시적 승인 전 코드 수정 금지 (대기 모드)**:
   - 본 계획서에 대한 대표님의 검토와 공정별 착수 승인이 떨어지기 전까지는 소스코드를 절대 임의로 수정하지 않습니다.
2. **50자리 초정밀 연산 준수 (`Decimal.js`)**:
   - P2P 송금, 수수료, 마이그레이션 잔액 산출 등 모든 금융 계산에 `Decimal.js`를 강제하여 단 1 Wei 단위의 반올림 오차도 허용하지 않습니다.
3. **TypeScript 무결점 및 빌드 검증**:
   - 각 공정 완료 시마다 `npx tsc --noEmit`을 수행하여 0 에러를 달성하고 정밀 작업 완료 보고서를 작성합니다.
