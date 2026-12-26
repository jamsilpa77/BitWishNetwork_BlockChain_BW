# 🛡️ [기술 명세서 19] 폐쇄형 메인넷 ECDSA 전자서명 · 온체인 블록 합의 · API 보안 잠금 · 분산 검증 노드 및 ACID 원장 아키텍처

> **문서 번호**: `BW-SPEC-19-ENCLOSED-MAINNET-CORE` (Rev 1.3)  
> **최종 정립일**: 2026-12-26  
> **근거 공정계획서**:  
> - [20261212_a_테스트넷정합_전자서명검증_온체인블록연동_폐쇄형메인넷_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261212_a_테스트넷정합_전자서명검증_온체인블록연동_폐쇄형메인넷_초정밀_작업공정계획서.md) (`BW-PLAN-MAINNET-ONCHAIN-20261212-A1`)  
> - [20261213_a_테스트넷메인넷동일화_API보안잠금_분산검증노드_실전폐쇄형메인넷출범_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261213_a_테스트넷메인넷동일화_API보안잠금_분산검증노드_실전폐쇄형메인넷출범_초정밀_작업공정계획서.md) (`BW-PLAN-ENCLOSED-LAUNCH-20261213-A1`)  
> - [20261215_a_관리자페이지_KYC거버넌스_403권한인증연동_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261215_a_관리자페이지_KYC거버넌스_403권한인증연동_초정밀_작업공정계획서.md) (`BW-PLAN-ADMIN-RESTORE-20261215-A1`)  
> - [20261215_b_신규지갑_2차비밀번호_필수설정_24단어정합_및_UI모달_정밀수정_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261215_b_신규지갑_2차비밀번호_필수설정_24단어정합_및_UI모달_정밀수정_초정밀_작업공정계획서.md) (`BW-PLAN-WALLET-UI-SEC-20261215-B1`)  
> - [20261218_a_블록보상1BW정합_블록높이매칭_익스플로러상세모달_복구_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261218_a_블록보상1BW정합_블록높이매칭_익스플로러상세모달_복구_초정밀_작업공정계획서.md)  
> - [20261219_b_지갑JWT세션_로그아웃초기화_니모닉재로그인_및_확장프로그램연동_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261219_b_지갑JWT세션_로그아웃초기화_니모닉재로그인_및_확장프로그램연동_초정밀_작업공정계획서.md)  
> - [20261220_a_dotenv로드_JWT탈취취약점차단_TransferModal초기화_확장프로그램보강_및_18일잔여정리_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261220_a_dotenv로드_JWT탈취취약점차단_TransferModal초기화_확장프로그램보강_및_18일잔여정리_초정밀_작업공정계획서.md) (`BW-PLAN-JWT-SEC-TRANSFER-FIX-20261220-A1` Rev 1.1)  
> - [20261220_b_확장프로그램부스트종료초단위정합_동기화유저정책_및_KYC공고전역노출자동해제_초정밀_작업공정계획서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-12월_작업%20공정%20계획서%20및%20완료%20보고서%20보관함/20261220_b_확장프로그램부스트종료초단위정합_동기화유저정책_및_KYC공고전역노출자동해제_초정밀_작업공정계획서.md) (`BW-PLAN-EXT-KYC-NOTICE-20261220-B1` Rev 1.0)  
> **연계 운영 매뉴얼 (동일 보관함)**: [MongoDB_내 PC_백업 및 실전 원상복구 표준 매뉴얼.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-11-21_New%20각%20기능%20시스템별%20기술%20명세서%20보관함/MongoDB_내%20PC_백업%20및%20실전%20원상복구%20표준%20매뉴얼.md) · [MongoDB 초기화 및 리셋 표준 지침서.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-11-21_New%20각%20기능%20시스템별%20기술%20명세서%20보관함/MongoDB%20초기화%20및%20리셋%20표준%20지침서.md)  
> **기준 헌장**: `[BitWish Network] 1차 백서 (Whitepaper v1.0)` (총 발행량 `21,000,000,000 BW`, 5대 시스템 지갑, 50자리 소수점 정밀도)

---

## 1. 아키텍처 총람 및 듀얼 네트워크 100% 스펙 동일화

본 명세서는 BitWish Network가 기존 중앙 DB 단독 정산 방식에서 벗어나, **비대칭 전자서명(ECDSA `secp256k1`) · 멤풀(`PENDING`) → 물리 블록(`blockHeight`) 봉인 · 5대 독립 검증 노드 `2/3` BFT 합의 · 전 구간 JWT/RBAC/Rate-Limit 보안 잠금 · MongoDB Replica Set ACID 트랜잭션**을 통합한 **폐쇄형 메인넷(Enclosed Mainnet) 및 동일 스펙 테스트넷 리허설 아키텍처**의 최종 기술 규격을 정의합니다.

### 1-1. 전체 트랜잭션·합의·보안 파이프라인

```mermaid
flowchart LR
    C["클라이언트 지갑<br/>TransferModal + SigningService"] -->|"1. 2차 비밀번호 로컬 복호화<br/>ECDSA secp256k1 서명 + Nonce"| G["API 보안 게이트웨이<br/>Helmet + RateLimit + requireWalletAuth"]
    G -->|"2. 5중 서명·Nonce 검증<br/>+ ENCLOSED_MAINNET KYC 가드"| F["FeeDistributionEngine<br/>runWithAcidSession ACID 락"]
    F -->|"3. PENDING 원장 기록<br/>원금 + 6:4 수수료 3건 동시 적재"| Q["Mempool 대기열<br/>bwChainCore / testnet_blocks"]
    Q -->|"4. 3초 주기 실링 워커<br/>머클 루트 + PoW 블록 생성"| V["5대 독립 검증 노드<br/>validator-node.ts HTTP/HMAC"]
    V -->|"5. 2/3 정족수 이상 서명<br/>FINALIZED 확정 및 UI 공시"| DB["불변 블록 원장<br/>blocks / testnet_blocks + Transaction SUCCESS"]
```

### 1-2. 테스트넷(`TESTNET`) ↔ 메인넷(`MAINNET`) 100% 스펙 동일화 기준

아직 KYC 승인을 받지 못한 유저도 메인넷과 동일한 보안·서명·합의 흐름을 사전 리허설할 수 있도록 **정책적 예외 3가지(KYC 필수, 15일 타임락, 미등록 유저 Google OTP 선택)만 테스트넷에서 면제**하고, **기술 프로토콜 전 구간은 100% 동일하게 집행**합니다.

| 검증·처리 계층 | 메인넷 (`MAINNET`) | 테스트넷 (`TESTNET`) | 격리 보장 수단 |
| :--- | :--- | :--- | :--- |
| **로컬 ECDSA 서명** | 2차 비밀번호 복호화 → `secp256k1` 서명 | **동일 적용** (2차 비밀번호 → `secp256k1` 서명) | 브라우저 메모리 내 복호화 후 즉시 파기 |
| **트랜잭션 순번(`Nonce`)** | `User.txNonce` 원자적 선점 락 | `User.testnetNonce` 원자적 선점 락 | 필드 완전 분리로 상호 간섭 0% |
| **수수료 6:4 분할 봉인** | `_FEE_ECO_60` (`0.006`), `_FEE_DEV_40` (`0.004`) | **동일 적용** (`network: 'TESTNET'` 3건 동시 생성) | `network: { $ne: 'TESTNET' }` 필터 격리 |
| **물리 블록 & 머클 루트** | `bitwish_network.blocks` (`bwChainCore`) | `bitwish_network.testnet_blocks` (`TestnetRehearsalService`) | 물리 컬렉션 완전 분리 |
| **다중 검증 노드 합의** | 5대 검증 노드 `2/3` BFT 서명(`FINALIZED`) | **동일 적용** (`2/3` BFT 서명 각인) | `/api/chain/*?network=TESTNET` 별도 조회 |
| **KYC / OTP / 15일 타임락** | 송·수신자 KYC 필수 + TOTP 필수 + 타임락 | KYC·타임락 면제, OTP 미등록 시 선택 | `targetNetwork === 'MAINNET'` 분기 제어 |

### 1-3. 테스트넷 Faucet 부족분 보충형 정책 및 원장 기록

- **대상**: [user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts), [UserController.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/controllers/UserController.ts), [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx)
- **부족분 보충형 정책 (`POST /api/user/testnet/faucet`)**:
  - 보유 `testnetAvailableBalance >= 100`인 경우: 잔액을 변경하지 않고 `400` (`TESTNET_BALANCE_SUFFICIENT`) 반환(기존 `100` 리셋 덮어쓰기·역감소 버그 원천 차단).
  - 보유 `testnetAvailableBalance < 100`인 경우: 부족분(`100 - 현재 잔액`)만 Decimal 50자리 정밀도로 계산하여 보충.
- **Faucet 원장 (`Transaction`) 표준 규격**:
  - 신규 가입(`register`), 기존 유저 자동 시딩(`calculateWalletAccounting`, `!user.isSystemWallet` 가드 적용), Faucet 충전 시 모두 `senderAddress: 'BITWISH_TESTNET_FAUCET'`, `type: 'FAUCET'`, `network: 'TESTNET'`, `status: 'SUCCESS'`, `isFeeSplit: false`로 영구 기록.
  - `MyWalletModal.tsx` 거래내역 UI에서 `🎁 Faucet 지급` 배지 및 4개국어(`ko`/`en`/`ja`/`zh`) 표출 지원.

---

## 2. 비대칭 전자서명(ECDSA `secp256k1`) 및 리플레이 방어(`Nonce`) 규격

### 2-1. 결정론적 키쌍 파생 및 하위 호환 (`BitWishWallet.ts`, `User.ts`)

- **기존 주소 체계 100% 유지**: `BW + 40자리 16진수` 지갑 주소 생성 로직(`generateAddress`)은 변경하지 않고 그대로 유지합니다.
- **코어 서명 메서드 ([BitWishWallet.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_BlockChain/src/core/BitWishWallet.ts))**:
  - `deriveSigningKeyPairFromSeed(seedHex)`: `SHA-256('BITWISH_SECP256K1_SIGNING_V1:' + seedHex)` 기반으로 `secp256k1` 키쌍 파생 (`02`/`03`으로 시작하는 66자 Hex 압축 공개키).
  - `signPayload(payload, signingPrivateKeyHex)`: ASN.1 DER 인코딩 ECDSA 서명 생성.
  - `verifyPayloadSignature(payload, signatureHex, signingPublicKeyHex)`: SEC1 공개키 SPKI DER 변환 기반 서명 검증.
- **`User` 스키마 확장 ([User.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/User.ts))**:
  - `signingPublicKey?: string` (66자 Hex 압축 공개키, 기본값 `null`)
  - `txNonce: { type: Number, default: 0 }` (메인넷 송금 순번 카운터)
  - `testnetNonce: { type: Number, default: 0 }` (테스트넷 송금 순번 카운터)

### 2-2. 클라이언트 제로-트러스트 로컬 서명 ([SigningService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/SigningService.ts), [TransferModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx))

1. 사용자가 송금 실행 시 입력한 **2차 비밀번호**는 절대 서버로 전송되지 않으며, 브라우저 메모리 내에서만 `encryptedMnemonic`을 복호화해 `signingPrivateKey`를 파생합니다.
2. `GET /api/user/status/:walletAddress`로 최신 `txNonce`(또는 `testnetNonce`) 및 `signingPublicKey` 등록 여부를 확인합니다.
3. 기존 가입 유저(공개키 미등록)인 경우 `BITWISH_BIND_KEY:${walletAddress}` 서명 증명을 생성해 `POST /api/user/signing-key`로 **1회성 자동 바인딩**을 수행합니다. *(이미 다른 `signingPublicKey`가 등록된 계정은 `403 SIGNING_KEY_IMMUTABLE`로 덮어쓰기 차단)*
4. 아래 정규화 페이로드 문자열에 대해 `SHA-256` + ECDSA 서명을 생성하고 `{ signature, nonce, timestamp }`를 전송한 뒤, 메모리 내 `secondPassword` 변수를 즉시 `''`로 소거합니다.

```text
${cleanSender}|${cleanRecipient}|${amountFixed50}|${feeFixed50}|${network}|${nonce}|${timestamp}
```

### 2-3. 서버 5중 암호학적 검증 및 원자적 Nonce 락 ([signingVerifier.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/utils/signingVerifier.ts), [FeeDistributionEngine.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/FeeDistributionEngine.ts))

`MAINNET`과 `TESTNET` 모두 송금 실행 시 `elliptic(secp256k1)` 기반 아래 5단계 검증을 통과해야 합니다.

| 검증 단계 | 오류 코드 | HTTP | 차단 사유 |
| :---: | :--- | :---: | :--- |
| 1 | `SIGNING_KEY_REQUIRED` | `403` | 계정에 `signingPublicKey`가 바인딩되지 않은 경우 |
| 2 | `INVALID_NONCE` | `409` | 요청 `nonce`가 서버의 `txNonce`(또는 `testnetNonce`)와 불일치 |
| 3 | `SIGNATURE_REQUIRED` | `400` | 서명 문자열 또는 타임스탬프 누락 |
| 4 | `SIGNATURE_EXPIRED` | `400` | `timestamp`가 서버 현재 시각 기준 `±5분` 초과 |
| 5 | `INVALID_SIGNATURE` | `403` | `signingPublicKey`로 정규화 페이로드 ECDSA 수학 검증 실패 |

- **동시 따닥(Double-Spend) 방어**: `User.updateOne({ _id, $or: [{ txNonce: parsedNonce }, ...] }, { $set: { txNonce: parsedNonce + 1 } })` 조건부 업데이트에서 `modifiedCount !== 1`이면 즉시 `409 INVALID_NONCE`로 차단합니다.

### 2-4. 2차 비밀번호 전체 생명주기 · `24단어` 규격 정합 · 제로-트러스트 재발급

1. **지갑 생성 시 4종 혼합 2차 비밀번호 필수 설정 ([CreateWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/CreateWalletModal/CreateWalletModal.tsx), [WalletService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/BlockchainService/WalletService.ts))**:
   - 기존 `256비트` **24단어 니모닉 생성** 및 랜덤 4~6개 단어 검증(`intro → seed_display → seed_verification`)은 100% 원형 보존.
   - 검증 통과 후 4단계 **`'second_password'`** 에서 유저가 직접 **4종 혼합 고강도 비밀번호(`validateSecondPasswordStrength()`: 8자 이상 · 대문자 `A-Z` · 소문자 `a-z` · 숫자 `0-9` · 특수문자 모두 포함 · 공백 불가)**를 설정·확인해야 지갑이 생성됨. (`'TEMPPASSWORD123!'` 하드코딩 전면 제거)
2. **지갑 진입(`WalletAuthModal`) vs 송금(`TransferModal`) 역할 분리**:
   - **지갑 진입 ([WalletAuthModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/WalletAuthModal/WalletAuthModal.tsx))**: 마스터 키인 **24단어 시드 구문**만으로 지갑을 열며(`restoreWalletWithMnemonicOnly()`), `'123456'` 같은 임의 비밀번호 덮어쓰기를 금지하고 새 기기에서는 `sessionStorage` 임시 격리 키(`SESSION_EPHEMERAL`) + 서버 `secondPasswordHash`를 보존한 채 ECDSA 챌린지-응답으로 정식 `bw_auth_token` JWT 발급.
   - **송금 실행 ([TransferModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/TransferModal.tsx))**: `verifyAndDecryptMnemonicForTransfer()`가 서버 `secondPasswordHash`(`PBKDF2 SHA-512`)와 입력된 2차 비밀번호를 엄격 대조해 일치 시에만 `24단어(length === 24)` 니모닉 복호화 및 ECDSA 서명을 허용.
   - **`importWallet` 우회 차단**: `secondPasswordHash`가 등록된 계정은 비밀번호 불일치 시 즉시 예외로 차단.
3. **24단어 니모닉 제로-트러스트 2차 비밀번호 재발급 (`POST /api/user/reset-second-password`)**:
   - **서버 검증 ([user.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/user.ts))**: `BITWISH_RESET_2ND_PW:${walletAddress}:${timestamp}:${newSecondPasswordHash}` 메시지에 대한 ECDSA 소유권 서명, `±5분` 타임스탬프, 등록된 `signingPublicKey` 일치 검증 후 DB `secondPasswordHash` 갱신. *(24단어 원문은 절대 서버로 전송되지 않음)*
   - **유저 동선 2곳**: `TransferModal.tsx`의 2차 비밀번호 입력란 하단 **`2차 비밀번호 재설정`** 텍스트 링크(클릭 시 24단어 인증 재발급 모달 오픈) 및 `MyWalletModal.tsx` `설정` 탭 연동.

---

## 3. 온체인 물리 블록(`blockHeight`) 편입 및 6:4 수수료 동일 블록 봉인

### 3-1. `Transaction` 스키마 온체인 증명 필드 ([Transaction.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/Transaction.ts))

기존 원장 문서에 아래 6개 온체인 증명 필드를 활성화·신설했습니다.
- `nonce?: number` — 송신자 트랜잭션 순번
- `signature?: string` — ECDSA `secp256k1` DER 서명 Hex
- `signingPublicKey?: string` — 송신자 압축 공개키 Hex
- `blockHeight?: number` (`index: true`) — 실제 봉인된 물리 블록 높이
- `blockHash?: string` — 봉인 블록의 SHA-256 해시
- `merkleRoot?: string` — 해당 블록에 포함된 트랜잭션 머클 루트

### 3-2. 2단계 상태 전이 (`PENDING` → 3초 실링 → `SUCCESS`)

1. **1단계 — 접수 및 멤풀 적재 (`PENDING`)**:
   - `FeeDistributionEngine`에서 `mainTx`(원금), `ecoFeeTx`(`_FEE_ECO_60`, `0.006`), `devFeeTx`(`_FEE_DEV_40`, `0.004`) **3건 모두** `status: 'PENDING'`으로 저장하고 `bwChainCore.enqueueVerifiedTransaction()`에 동시 적재합니다.
   - `MigrationAirdropService.executeAirdropForSettlement()`의 `MIGRATION_AIRDROP` 역시 `bwChainCore` 활성 시 `status: 'PENDING'` 기록 후 코어 큐에 적재합니다.
   - `UserController.calculateWalletAccounting()`의 `status: { $in: ['SUCCESS', 'PENDING'] }` 집계 조건에 의해 **블록 확정 대기 중에도 송신자 출금 가용액은 즉시 차감 락업**되어 이중 지불이 불가능합니다.
2. **2단계 — 3초 주기 블록 실링 및 일괄 확정 (`SUCCESS`)**:
   - [SettlementWorker.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/cron/SettlementWorker.ts)의 `initializeOnChainBlockSealer()`가 3초마다 아래 2개 실링 엔진을 순차 실행합니다.
   - **메인넷 ([BlockMiningService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/BlockMiningService.ts))**:
     - DB에 `network: 'MAINNET'`, `status: 'PENDING'`으로 남은 미확정 건 크래시 복구 재적재.
     - `bwChainCore`와 DB 최고 블록 높이·직전 블록 해시(`blocks.set`) 동기화.
     - `bwChainCore.sealPendingTransactionsBlock('BITWISH_P2P_SEALER')`로 `blockReward = 0` 전용 블록 채굴·머클 루트(`sha256(tx.hash)` 리프) 계산.
     - 5대 검증 노드 `2/3` 합의 통과 시 `bitwish_network.blocks` 영구 저장 및 포함된 모든 `Transaction`을 `status: 'SUCCESS'`, `blockHeight`, `blockHash`, `merkleRoot`로 일괄 확정.
     - `Global Cap Guard`의 채굴 블록 수 집계 시 `{'data.header.validator': { $ne: 'BITWISH_P2P_SEALER' }}`를 적용해 P2P 블록이 채굴 발행량 한도를 잠식하지 않도록 분리.
   - **테스트넷 ([TestnetRehearsalService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/TestnetRehearsalService.ts))**:
     - `bitwish_network.testnet_blocks` 컬렉션에 제네시스 `#0`(`BITWISH_TESTNET_GENESIS`) 자동 초기화 후, 대기 중인 `TESTNET` 트랜잭션(원금 + 6:4 수수료 3건)을 메인넷과 동일한 머클 루트 계산 및 5대 검증 노드 `2/3` 합의를 거쳐 `#1, #2...` 블록으로 봉인·확정.

---

## 4. 독립 다중 검증 노드(Multi-Validator) 네트워크 분리 및 `2/3` BFT 합의

단일 백엔드 서버 프로세스 내부 루프에서 합의하던 구조를 폐기하고, **독립된 프로세스/서버로 분리 구동되는 검증 노드들이 HTTP + HMAC-SHA256 상호 인증으로 교차 검증**하도록 구현했습니다.

### 4-1. 독립 검증 노드 데몬 ([validator-node.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/validator-node.ts))

- **환경변수 기반 독립 구동**: `VALIDATOR_NODE_ID`, `VALIDATOR_REGION`, `VALIDATOR_PORT`, `VALIDATOR_PRIVATE_KEY`, `VALIDATOR_HMAC_SECRET`, `VALIDATOR_DATA_DIR`
- **실행 스크립트 ([package.json](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/package.json))**: `npm run validator:1` ~ `npm run validator:5` (포트 `6001`~`6005`) 및 `npm run validators:all`
- **엔드포인트 규격**:
  - `GET /health`: 노드 ID, 리전, 압축 공개키, 마지막 검증 블록 높이 반환.
  - `POST /validator/validate-and-sign`:
    1. `x-validator-hmac` + `x-validator-timestamp`(±30초) **HMAC-SHA256 상호 인증** 검증(위조 시 `403`).
    2. 블록 높이·해시, 이전 블록 해시 연속성, 트랜잭션 기반 **머클 루트(`sha256(tx.hash)` 리프) 독립 재계산 일치**, 트랜잭션 ECDSA 서명 재검증.
    3. 검증 통과 시 `BITWISH_BLOCK_ATTESTATION:${blockHeight}:${blockHash}:${merkleRoot}`에 노드 개인키로 ECDSA(`secp256k1`) 서명을 생성해 반환하고, 자체 체크포인트 원장(`.validator-ledger/<nodeId>.jsonl`)에 기록.

### 4-2. 네트워크 기반 `2/3` BFT 합의 수집 ([MultiValidatorConsensusService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/services/MultiValidatorConsensusService.ts))

- **클러스터 로스터**: `Validator-Seoul-1`, `Validator-Tokyo-2`, `Validator-Singapore-3`, `Validator-Frankfurt-4`, `Validator-Virginia-5`
- **`attestAndFinalizeBlockAsync()` 동작**:
  - `VALIDATOR_ENDPOINTS` 설정 시 각 독립 노드에 **2초 타임아웃(`AbortSignal.timeout(2000)`) + HMAC 인증 헤더**로 병렬 HTTP(`Promise.all`) 요청 전송 → `consensusMode: 'DISTRIBUTED_HTTP'`.
  - 반환된 각 노드 서명에 대해 제안 노드 측에서도 ECDSA 2차 진위 검증 수행.
  - **`approvedCount >= Math.ceil(totalValidators * 2 / 3)` (5개 중 4개 이상)** 충족 시에만 `finalityStatus: 'FINALIZED'` 확정.
  - **장애 내성 및 Split-Brain 방어**: 1대 장애 시 `4/5` 정족수 유지로 정상 확정, **2대 이상 장애 시(`3/5`) 정족수 미달로 `REJECTED` 처리하여 블록 확정을 안전 보류(`PENDING` 유지)**하며, 노드 복구 시 재실링 및 동기화 수행.
  - *(개발 환경 폴백)* `VALIDATOR_ENDPOINTS` 미설정 시 `IN_PROCESS_DEV` 모드로 동작.

---

## 5. 전 구간 JWT 인증 · 관리자 RBAC · API 보안 잠금 (`helmet` + `rateLimit`)

### 5-1. 중앙 JWT 시크릿 및 인증·RBAC 미들웨어 3종

- **[jwtSecret.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/utils/jwtSecret.ts)**:
  - `bw_community_api.ts`, `community.ts` 등에 흩어져 있던 **하드코딩 JWT 시크릿 fallback을 전면 제거**하고 `getJwtSecret()` 단일 모듈로 통합.
  - `NODE_ENV === 'production'`에서 16자 이상의 `JWT_SECRET` 미설정 시 즉시 예외를 발생시켜 무방비 서버 기동을 원천 차단.
- **[authWallet.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/middleware/authWallet.ts)** (`requireWalletAuth`):
  - `Authorization: Bearer <token>` 검증(`401 AUTH_TOKEN_REQUIRED`) 후, 요청(`params`/`body`/`query`)의 지갑 주소와 토큰 내부 `walletAddress`가 대소문자 무시하고 일치하지 않으면 **`403 WALLET_AUTH_MISMATCH` 즉시 차단**.
- **[authAdmin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/middleware/authAdmin.ts)** (`requireAdminAuth`):
  - 관리자 JWT 검증(`401 ADMIN_TOKEN_REQUIRED`) 및 `role === 'ADMIN'` 검증(`403 ADMIN_ROLE_REQUIRED`).

### 5-2. 지갑 챌린지-응답 인증 및 라우트 잠금 현황

- **JWT 발급 경로**:
  - `POST /api/user/auth/challenge`: 지갑별 1회성 난수(`BITWISH_AUTH_CHALLENGE:...`, 5분 TTL) 발급.
  - `POST /api/user/auth/verify`: ECDSA 서명 또는 2차 비밀번호 해시 검증 후 `signWalletJwt(walletAddress, 'USER')` (24시간 TTL) 발급.
  - `UserController.register` / `login` 응답에도 `token` 자동 포함.
- **프론트엔드 자동 연동 ([ApiService.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/services/ApiService.ts), [AdminPage.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/AdminPage/AdminPage.tsx))**:
  - `installGlobalFetchAuthInterceptor()` 및 **Axios 요청 인터셉터**가 모두 `/admin`·`/partner/admin` 경로에 `bw_community_access_token`(`ADMIN` JWT)을 최우선 첨부하고, 일반 유저 API에는 `bw_auth_token`을 첨부하도록 단일 규격으로 통일. (`KYCManager.tsx`, `HalvingManager.tsx` `403 Forbidden` 원천 해소)
  - **Axios 응답 인터셉터**: `/admin` API 호출 중 `401`/`403` 수신 시 `bw:admin-auth-expired` 이벤트를 전파.
  - **`AdminPage.tsx` JWT 유효성 게이트**: `hasValidAdminToken()`으로 `bw_community_access_token`의 `role === 'ADMIN'` 및 만료 시각(`exp`)을 직접 검증하고, `bw:admin-auth-expired` 수신 시 저장 토큰·세션을 정리하고 재로그인 화면으로 자동 전환.
- **전 구간 라우트 잠금 및 보안 헤더/속도 제한 ([server/index.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/index.ts))**:
  - `helmet({ contentSecurityPolicy: false, crossOriginEmbedderPolicy: false })` 활성화.
  - `authRateLimiter` (분당 30회: `/api/user/login`, `/api/user/register`, `/api/user/auth`) & `sensitiveActionLimiter` (분당 60회: `/api/user/testnet/faucet`, `/api/transactions/transfer`, `/api/kyc`, `/api/admin`).
  - 인증 미들웨어 적용 라우트: `admin.ts`(전체 `requireAdminAuth`), `partner.ts`(유저 `requireWalletAuth` / 관리자 `requireAdminAuth`), `user.ts`(`/testnet/faucet`, `/signing-key`, `/code`), `mining.ts`, `kyc.ts`, `otp.ts`, `referral.ts`, `attendance.ts`, `transaction.ts`(`/transfer`, `/history/:walletAddress`).

---

## 6. MongoDB Replica Set ACID · 자동 백업 · 폐쇄형 방화벽 & 개방형 API

### 6-1. ACID 트랜잭션 통합 및 DB 토폴로지 가드 ([dbHealthCheck.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/utils/dbHealthCheck.ts))

- **기동 시 토폴로지 검증**: `server/index.ts`에서 DB 연결 직후 `verifyDatabaseTopologyOnStartup()`을 호출해 `hello: 1` 명령으로 Replica Set(`setName`) 여부를 판별하며, **`NODE_ENV === 'production'`에서 Standalone DB 연결 시 즉시 기동을 차단**합니다. (`ALLOW_STANDALONE_IN_PROD=true` 시 예외)
- **단일 ACID 세션 (`runWithAcidSession`)**: `FeeDistributionEngine.ts`의 `MAINNET`·`TESTNET` 분기 모두에서 `User.txNonce`/`testnetNonce` 선점(및 테스트넷 잔액 변경) + `[mainTx, ecoFeeTx, devFeeTx]` 3건 저장을 **하나의 `session.withTransaction()` ACID 블록 내부**로 통합했습니다. *(로컬 Standalone 개발 환경에서는 자동 보상 롤백 경로로 폴백)*

### 6-2. 자동 백업(30일 보존) · 무결성 리허설 · 실전 원상복구(`db:restore`) 파이프라인

- **[backup-mongodb.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/backup-mongodb.ts)** (`npm run db:backup`): `mongodump` 또는 드라이버 JSON 스냅샷(`bitwish_mining` + `bitwish_network`)과 컬렉션별 문서 수·**SHA-256 해시**가 담긴 `manifest.json` 생성, **30일 초과 백업 자동 정리**.
- **[restore-mongodb-rehearsal.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/restore-mongodb-rehearsal.ts)** (`npm run db:restore-rehearsal`): 최신 백업의 전 파일 SHA-256 해시 검증 후 임시 DB(`bitwish_restore_rehearsal`)에 실제 복원·문서 수 대조 검증 및 정리.
- **[restore-mongodb.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/restore-mongodb.ts)** (`npm run db:restore`):
  - `--snapshot <폴더명>` / `--latest` 선택, 복원 전 **전 파일 `SHA-256` 해시·문서 수 선검증**(1바이트 불일치 시 즉시 `exit code 1` 중단).
  - **2중 안전 가드**: `--confirm` 미지정 시 **Dry-Run 미리보기**만 출력하고 운영 DB 무변경.
  - **복원 직전 긴급 안전 백업**: `--confirm` 실행 직전 현재 DB를 `backups/bw_pre_restore_<timestamp>`로 자동 1회 백업(`--skip-pre-backup` 생략 가능).
  - **정밀 타입 복원 & `mongorestore` 연동**: `driver_json_snapshot` 방식은 `_id`(`ObjectId`) 및 `createdAt`/`updatedAt`/`timestamp` 등 ISO 날짜(`Date`) 타입을 정밀 복원 후 `countDocuments()` 100% 대조 검증; `mongodump` 방식은 `mongorestore --drop` 자동 실행. (`--db-prefix` 격리 테스트 지원)
- **[mongo-rs-init.js](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/mongo-rs-init.js)**: `mongosh`용 Replica Set(`rs0`) 표준 초기화 스크립트.
- **운영자 비상 매뉴얼**: [MongoDB_내 PC_백업 및 실전 원상복구 표준 매뉴얼.md](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_Project_Reports/2026-11-21_New%20각%20기능%20시스템별%20기술%20명세서%20보관함/MongoDB_내%20PC_백업%20및%20실전%20원상복구%20표준%20매뉴얼.md)

### 6-3. 폐쇄형 방화벽 · 비상 정지 스위치 · 개방형 전환 API & UI 증명

- **폐쇄형 방화벽 ([SystemConfig.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/models/SystemConfig.ts#L425-L445))**:
  - `INetworkPhasePolicy` 기본값: `networkMode: 'ENCLOSED_MAINNET'`, `allowExternalBridge: false`, `requireKycForAllTransfers: true`.
  - 외부 비인가 브릿지 및 미KYC 계정의 메인넷 송·수신과 5대 시스템 지갑 직접 P2P(`SYSTEM_WALLET_PROTECTED`)를 원천 차단.
- **비상 정지 마스터 스위치 (`global_migration_status`)**:
  - [admin.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/admin.ts#L921-L949) & [SettlementWorker.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/cron/SettlementWorker.ts#L249-L250)에서 기본값 `false(LOCKED)`로 제어되어 긴급 상황 시 1:1 마그 에어드롭을 즉시 차단 가능.
- **개방형 메인넷 전환 표준 P2P API ([chain.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/chain.ts))**:
  - `GET /api/chain/status`, `GET /api/chain/blocks?from=0&limit=50&network=MAINNET|TESTNET`, `GET /api/chain/blocks/:height`, `POST /api/chain/verify-block` (외부 노드의 다중 서명 `2/3` 수학적 검증 지원).
- **익스플로러·지갑 UI 온체인 증명 ([ExplorerPage.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/Explorer/ExplorerPage.tsx), [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx), [stats.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/routes/stats.ts))**:
  - `⏳ PENDING (블록 대기중)` → 3.5초 자동 재조회 → `⛓️ 블록 #N 확정` 배지 전환 및 클릭 시 `GET /api/stats/block/:height` 기반 블록 해시·이전 해시·머클 루트·`consensus` 다중 서명 상세 모달 제공.

### 6-4. UI/UX 레이어 · KYC 버튼 · OTP 승인 대기 안내 정합

- **가맹점 등록 신청 모달 최상위 레이어 ([PartnerRegisterModal.css](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/PartnerRegisterModal/PartnerRegisterModal.css))**: `MiningStatusModal.css` 모바일 규칙(`z-index: 99999 !important`) 뒤로 가려지지 않도록 `.partner-modal-overlay`를 `100000 !important`, `.preview-modal-sub-overlay`를 `100001 !important`로 상향.
- **KYC 제출 버튼 가시성 ([KYCFormModal.css](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/KYCFormModal.css))**: 미정의 CSS 변수를 제거하고 `.kyc-btn-submit`(활성 블루 그라디언트 + `#ffffff`) 및 `:disabled`(`#334155` + `#cbd5e1`) 명시 색상 적용.
- **OTP 설정 미승인 안내 ([LanguageManager.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/utils/LanguageManager/LanguageManager.ts), [MyWalletModal.tsx](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/src/components/MyWalletModal/MyWalletModal.tsx))**: `!isKycVerified` 상태에서 `OTP 설정` 클릭 시 `kycNotPeriod` 대신 4개국어 `kycPendingForOtp`(*"현재 KYC 승인 전입니다..."*) 안내 표출, 승인 후에는 `kycCongrats` 확인 → `otpSetup` QR 발급·6자리 TOTP 활성화로 연결.

### 6-5. [Rev 1.3 현행화] `20261218_a ~ 20261220_b` 핵심 보안·정합·거버넌스 보강

- **`dotenv` 로드 & JWT 영속성 (`server/index.ts`)**: 최상단 `dotenv.config({ path: path.resolve(__dirname, '../.env') })` (`override: false`, `PORT=5001` 보존)로 `.env` 고정 64자리 `JWT_SECRET` 실제 활성화.
- **JWT 탈취 취약점 폐쇄 & 구형 지갑 1회 전환 (`UserController.ts`, `user.ts`, `WalletService.ts`, `WalletAuthModal.tsx`)**:
  - `GET /api/user/status/:walletAddress`: 화이트리스트 필드만 반환 (`secondPasswordHash`, `encryptedMnemonic`, `otpSecret`, `otpTempSecret`, `kycApplication`, `ipAddress` 차단).
  - `POST /api/user/auth/verify`: `secondPasswordHash` 단독 발급 폐쇄, ECDSA 서명 전용(`400 SIGNATURE_REQUIRED`).
  - `POST /api/user/register`: 생성 시 `signingPublicKey` + `proofSignature` 즉시 영구 바인딩 지원.
  - `POST /api/user/auth/bind-legacy-key`: 구형 지갑(`signingPublicKey === null`) 1회성 전환(`PBKDF2 100,000 / 64바이트 / sha512` + `proofSignature`, 재호출 시 `403 SIGNING_KEY_IMMUTABLE`).
  - 로그아웃 5종 키 일괄 소거(`MyWalletModal`, `MiningStatusModal`, `WalletService.clearAuthSession()`).
- **Rate-Limit & 확장프로그램 만료 복구 (`server/index.ts`, `popup.js`)**: `/api/mining/verify-mnemonic`에 `authRateLimiter`(분당 30회) 적용, `popup.js` `handleUnauthorized()` `401` 복구.
- **`TransferModal.tsx` 정합**: `[isOpen, network, type]` 변경 시 11개 입력·모달 상태 초기화(`receiptModal` 유지), 인증 에러 4종 4개국어 안내, `catch` 실제 에러 메시지 표출.
- **코어 보상 `1 BW` & 익스플로러 정합 (`20261218_a`, `20261220_a`)**: `BitWishConfig.ts` `REWARD_SCHEDULE` `1 BW` 기준 통일, 구형 `src/core/BitWishBlock.js` 삭제, `ExplorerPage.tsx` `blockReward` 숫자 `0` falsy 오표기 수정.
- **확장프로그램 `:59`초 정합 & KYC 공고 5대 전역 노출 (`20261220_b`)**: `ExtensionPolicyService.ts`(`normalizeBetaEndDateIso`, `syncExtensionPolicyToMiners`), `GET /api/kyc/config`(`shouldShowAnnouncement`, `periodLabel`), `KycNoticeBanner.tsx`, `HomePage` 전광판 `401` 해소.

---

## 7. 실측 검증 기록 및 실서버 출범 필수 체크리스트

### 7-1. 로컬 통합 검증 실측 결과 (전수 통과)

| 검증 항목 | 검증 대상 / 스크립트 | 실측 결과 |
| :--- | :--- | :---: |
| **TypeScript 컴파일 3종** | `server`, `src`, `BitWishNetwork_BlockChain` (`tsc --noEmit`) | ✅ 오류 0건 |
| **프로덕션 Webpack 빌드** | `npm run build` (`dist/`) | ✅ `exit code 0` (`9788 ms`, `3 warnings`) |
| **JWT 탈취 차단 & 구형 지갑 1회 전환** | `20261220_a` 공정 5 공격 재현 검증 (`status`, `auth/verify`, `bind-legacy-key`, `verify-mnemonic`) | ✅ `leaked=[]`, `400 SIGNATURE_REQUIRED`, `401`/`200`/`403 SIGNING_KEY_IMMUTABLE`, `429 RATE_LIMIT_EXCEEDED` |
| **온체인·동시성·격리 회귀 E2E** | `test-onchain-all-phases-e2e.ts` (`$env:PORT='5055'`) | ✅ `exit code 0` (5대 검증 전수 PASS) |
| **추천 보상 2블록 주조 회귀 E2E** | `test-referral-block-fix-e2e.ts` | ✅ `exit code 0` (부모 `#51`/자식 `#52` 1:1 매칭, 중복 `0건`) |
| **확장 `:59`초 & KYC 기간 판별 단위** | `normalizeBetaEndDateIso()`, `evaluateKycPeriod()` | ✅ `11/11` 케이스 PASS |
| **2차 비번 · 24단어 · 재발급 · OTP E2E** | `verify-20261215b-phase3.ts` (`register` · `challenge/verify` · `reset-second-password` · `otp`) | ✅ 4종 강도 검증 · 24단어 전용 로그인 · 위조서명 `403` 차단 · 재발급 `200 OK` · 미KYC `403` / 승인후 OTP `200 OK` |
| **DB 백업 & 복구 리허설** | `npm run db:backup` & `npm run db:restore-rehearsal` | ✅ SHA-256 · 문서 수 100% 일치 |
| **실전 DB 원상복구 & 변조 차단** | `npm run db:restore` (`Dry-Run` · `--db-prefix` · 1바이트 변조) | ✅ 17개 컬렉션 SHA-256 통과 · `ObjectId`/`Date` 복원 일치 · 변조 시 `exit 1` 즉시 차단 |
| **관리자 페이지(`KYC`) 인증 연동** | 무토큰/유저/ADMIN 검증 (`ApiService` · `AdminPage`) | ✅ 무토큰 `401` · 유저 `403` 차단 유지 · `ADMIN` 전 경로 `200 OK` |
| **테스트넷 = 메인넷 동일화 E2E** | [test-phase5-production-readiness.ts](file:///c:/BitWishNetwork_BlockChainMainnet/BitWishNetwork_MiningSystem/server/scripts/test-phase5-production-readiness.ts) | ✅ 위조 서명 `403`, 동시 10건 `1성공/9차단(409)`, 6:4 동일 블록 `#1`, `5/5` 합의 |
| **API 보안 잠금 실측** | 동일 스크립트 (Helmet · JWT · Rate-Limit) | ✅ 무인증 `401`, 사칭/권한위반 `403`, 연속호출 `429` |
| **5대 노드 장애 내성(Chaos)** | 동일 스크립트 / `test-validator-chaos.ts` | ✅ `5/5 FINALIZED`, `4/5 FINALIZED`, `3/5 REJECTED(PENDING)`, 재기동 동기화 |
| **50자리 정밀도 부하 송금** | 동일 스크립트 (메인넷 연속 8건 송금) | ✅ 잔액 `483.92 BW` (오차 `0 Wei`) |

### 7-2. 실전 폐쇄형 메인넷 오픈 전 인프라·운영 필수 이행 사항

코드와 로컬 검증은 완료되었으나, 실서버 정식 오픈을 위해서는 아래 운영/인프라 조건 및 보안 백로그가 반드시 정리되어야 합니다.
1. **실서버 `.env` 필수 설정 및 키 통일**: `NODE_ENV=production`, 16자 이상의 고정 `JWT_SECRET`, `VALIDATOR_ENDPOINTS` (3~5개 분리된 검증 노드 URL 및 `VALIDATOR_HMAC_SECRET`), **`.env`의 `MONGO_URI` ↔ 코드의 `MONGODB_URI` 키 이름 통일**.
2. **레거시 보안 백로그**: `POST /api/user/login` 경로는 현재 `secondPasswordHash` 대조를 유지 중(`GET /api/user/status` 노출 차단으로 즉시 탈취는 불가) — 추후 제로-지식/ECDSA 기반 통합 검토 대상.
3. **MongoDB Replica Set 운영 전환**: 프로덕션 DB를 3노드 Replica Set(또는 MongoDB Atlas M10+)으로 연결해 `session.withTransaction()` 실제 활성화 및 일일 자동 백업 크론 등록.
4. **실서버 HTTPS(SSL) & 실시간 모니터링**: 도메인 SSL 인증서 적용, 리버스 프록시 `trust proxy` 확인, 서버 예외·합의 실패 시 외부 실시간 경보(Telegram/Slack/Sentry 등) 연동.
5. **베타테스트 무사고 리허설 완료**: 실제 참여자 대상 테스트넷 P2P · KYC · 15일 타임락 · 1:1 마그 전 주기 리허설 완료 후 `global_migration_status` 활성화.
