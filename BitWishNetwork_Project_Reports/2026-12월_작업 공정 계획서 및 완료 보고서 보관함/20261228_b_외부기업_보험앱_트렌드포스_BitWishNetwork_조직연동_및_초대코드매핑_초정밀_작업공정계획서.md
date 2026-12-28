# 🤝 [초정밀 작업 공정 계획서] 외부 기업 · 보험 앱(`트렌드포스`) ↔ BitWishNetwork 조직 연동 및 초대 코드 매핑

> **문서 번호**: `BW-PLAN-PARTNER-ORG-20261228-B`  
> **작성 일시**: 2026-12-28  
> **대상 외부 앱**: `트렌드포스` 보험 앱 *(스크린샷 기준: `위촉 회원`, `팀장`, `회원`, `유저 초대 코드: 01012345678`, `조직 관리`)* 및 향후 일반 음식점/카페/기업 가맹점 공통 수용  
> **선행 권장 문서**: `20261228_a_커뮤니티65풀_파트너15풀_정산완전분리_가맹점보관함_및_명칭통일_초정밀_작업공정계획서.md` *(문제 ① 별도 분리)*  
> **현재 상태**: **공정 계획서 수립 완료 / 의사결정 및 착수 승인 대기** *(대표님 지시 전까지 실제 구동 소스코드 미수정)*

---

## 1. 문제 ② 해결 방안: 보험 앱(`트렌드포스`) ↔ BitWishNetwork 결합 구조

> **핵심 원칙**: 기존 BitWish의 **1:1 개인 추천 시스템(`referrerCode`, `+2%` 추천 보너스)**을 절대 건드리지 않고, 그 위에 **기업/가맹점 소속 층(`partnerOrgCode`)만 얇게 덧붙이는 구조**로 설계합니다.

```mermaid
flowchart TB
    subgraph Org["기업 가맹점 단위 (partnerOrgCode: 예 PART_INS_001)"]
        E["보험 앱 구매 기업 / 일반 가맹점<br/>(PartnerApplication 승인 지갑 · +30% 파트너 풀)"]
        L1["팀장 (partnerRole: TEAM_LEADER)<br/>BitWish 지갑 보유 · 개인 추천인(부모)"]
        C1["위촉 회원 (partnerRole: COMMISSIONED)<br/>BitWish 지갑 보유 · 개인 추천인(부모)"]
        M1["일반 회원 (partnerRole: MEMBER)<br/>BitWish 지갑 보유 · 피추천인(자식)"]
        M2["일반 회원 (partnerRole: MEMBER)<br/>BitWish 지갑 보유 · 피추천인(자식)"]

        E -. "소속 (partnerOrgCode)" .-> L1 & C1 & M1 & M2
        L1 == "기존 referrerCode (+2%)" ==> M1
        C1 == "기존 referrerCode (+2%)" ==> M2
    end

    ExtApp["외부 앱 (트렌드포스)<br/>전화번호 초대코드 ↔ BitWish 매핑"] <--> API["전용 연동 API<br/>(/api/partner/org/*)"]
    API <--> Org
```

### 1.1 역할 매핑표 (기존 추천 시스템 100% 무훼손)

| 보험 앱(`트렌드포스`) 개념 | BitWishNetwork 매핑 | 설명 |
| :--- | :--- | :--- |
| **보험 앱을 구매한 기업 (예: A보험사/GA)** | **가맹점 (`PartnerApplication` 승인 지갑)** | BitWish 마이닝 페이지에서 **`가맹점 등록 신청`** → 관리자 승인 시 `+30%` 및 고유 `partnerOrgCode` 발급 |
| **위촉 회원 / 팀장** | **BitWish 지갑 보유 + 기업 소속 `부모(추천인)`** | 자신의 `myReferralCode`로 하위 회원을 모집 *(기존 추천인 로직·`+2%` 보너스 그대로 작동)* |
| **일반 회원** | **BitWish 지갑 보유 + `자식(피추천인)`** | 위촉회원/팀장의 추천 코드로 가입해 BitWish 마이닝 참여 |
| **기업 소속 구분 (`어느 회사 소속인가`)** | **신규 선택 필드 `partnerOrgCode`** | 기존 `referrerCode`(누가 소개했나)와 **완전 독립 운영** |
| **조직 내 직급 구분** | **신규 선택 필드 `partnerRole`** | `'ORG_ADMIN' \| 'TEAM_LEADER' \| 'COMMISSIONED' \| 'MEMBER'` |

### 1.2 왜 기존 `referrerCode`에 섞지 말고 `partnerOrgCode`로 분리해야 하나요?
1. 기존 `referrerCode`는 **1:1 개인 추천 관계(누구 밑으로 가입해 `+2%` 추천 보너스를 주나)**를 담당합니다.
2. 여기에 *"기업(보험사)"*까지 덮어써 버리면 **위촉회원/팀장이 받아야 할 `+2%` 개인 추천 관계가 깨집니다.**
3. 반면 `partnerOrgCode`를 따로 두면:
   * **개인 추천 관계(`팀장/위촉회원 → 회원`)**는 기존 BitWish 코드 그대로 **100% 정상 작동**.
   * **기업 조직 관리(`트렌드포스`)**에서는 같은 `partnerOrgCode`를 가진 `팀장` · `위촉회원` · `회원` 목록을 한 번에 조회 가능.
   * **일반 음식점/카페/개인사업자**는 팀장/위촉회원 없이 **그냥 기업 지갑 1개 + 자기 추천코드**로 똑같이 사용 가능 *(하위 호환 100%)*.

---

## 2. 단계별 권장 구현 로드맵 (`[공정 O-1]` ~ `[공정 O-4]`)

> **안전 원칙**: 선행 문서 `20261228_a` (`65%/15%` 풀 분리)를 먼저 끝내거나 병행하되, 기존 지갑·송금·양자보안(`Stage 2`)을 건드리지 않는 **독립 확장형**으로 진행합니다.

### [공정 O-1] `PartnerApplication` · `User` 조직 스키마 확장 (하위 호환)
* **목적**: 기존 추천인(`referrerCode`)과 충돌 없는 기업 소속(`partnerOrgCode`) · 직급(`partnerRole`) 저장 구조 구축.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/models/PartnerApplication.ts`
  * `BitWishNetwork_MiningSystem/server/models/User.ts`
  * `BitWishNetwork_MiningSystem/server/models/PartnerInviteMapping.ts` *(신규 — 외부 초대코드 매핑 테이블)*
* **세부 구현 명세**:
  1. `PartnerApplication.ts`: 승인 시 자동 발급되는 고유 `partnerOrgCode` (예: `PART_` + 8자리 대문자/숫자, `unique`, `sparse`), `orgType` (`'GENERAL' | 'INSURANCE' | 'ENTERPRISE'`, 기본 `'GENERAL'`) 추가.
  2. `User.ts`: 선택 필드 `partnerOrgCode?: string | null` (인덱스 부여, 기본 `null`), `partnerRole?: 'ORG_ADMIN' | 'TEAM_LEADER' | 'COMMISSIONED' | 'MEMBER' | null` (기본 `null`) 추가. *(기존 `referrerCode` 무변경)*
  3. `PartnerInviteMapping.ts` *(신규)*: 외부 앱 초대코드(예: `01012345678` — **원문 대신 SHA-256 해시 저장 권장** + 마스킹 표시) ↔ `walletAddress` ↔ `myReferralCode` ↔ `partnerOrgCode` ↔ `partnerRole` 1:1 매핑.
* **완료 검증 기준**: 기존 유저/가맹점 문서 조회 무오류, 백엔드 `tsc --noEmit` 오류 `0건`.

---

### [공정 O-2] 가맹점 승인 시 `partnerOrgCode` 자동 발급 및 관리자 직급 관리 API
* **목적**: 관리자가 보험사/기업 가맹점을 승인하면 즉시 고유 조직 코드가 생성되고, 해당 기업 소속 팀장/위촉회원을 지정할 수 있게 함.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/routes/partner.ts`
* **세부 구현 명세**:
  1. 기존 가맹점 승인 라우트(`POST /api/partner/admin/approve/:applicationId`)에서 `partnerOrgCode`가 없으면 자동 생성 후 `PartnerApplication`과 신청 기업 `User`(`partnerOrgCode`, `partnerRole: 'ORG_ADMIN'`)에 함께 기록.
  2. `GET /api/partner/org/members` (`requireWalletAuth` 또는 기업 관리자 검증): 같은 `partnerOrgCode` 소속 `팀장` / `위촉 회원` / `회원` 목록 및 직급별 인원 수, 각 멤버의 하위 추천 인원 수·채굴 활성 여부 반환 *(민감 개인정보/니모닉/해시 절대 미포함)*.
  3. `POST /api/partner/org/member-role` (`ORG_ADMIN` 전용 또는 관리자 전용): 소속 지갑의 `partnerRole`을 `TEAM_LEADER` / `COMMISSIONED` / `MEMBER`로 지정·변경.
* **완료 검증 기준**: 승인 직후 `partnerOrgCode` 발급 확인, 비소속 지갑의 타 기업 멤버 목록 조회 `403` 차단.

---

### [공정 O-3] 외부 앱(`트렌드포스`) 연동 전용 API 및 초대 코드 매핑 (`/api/partner/org/link-code`)
* **목적**: 보험 앱에서 사용하는 초대 코드(전화번호 기반 등)를 BitWish 추천 코드(`myReferralCode`)와 안전하게 연결해, 보험 앱 회원이 클릭 한 번으로 BitWish 마이닝에 가입·채굴하도록 연동.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/routes/partner.ts`
  * `BitWishNetwork_MiningSystem/server/index.ts` *(Rate-Limit 적용)*
* **세부 구현 명세**:
  1. **`POST /api/partner/org/link-code`** (`requireWalletAuth` + `sensitiveActionLimiter`):
     * 위촉회원/팀장이 자신의 외부 앱 초대 코드(`externalInviteCode`)를 자기 BitWish 지갑(`myReferralCode`) 및 `partnerOrgCode`와 1회 연결 등록.
     * 전화번호 개인정보 보호를 위해 **서버에는 `externalInviteCodeHash` (`SHA-256(salt + normalizedCode)`)**를 저장하고 조회 시에는 마스킹(`010-****-5678`)만 노출.
  2. **`GET /api/partner/org/resolve-code/:code`** (`authRateLimiter` — 공개 조회):
     * 외부 앱에서 전달된 초대 코드를 조회해 가입 화면에 넣을 **`myReferralCode`**, **`partnerOrgCode`**, 직급 라벨만 반환 *(지갑 잔액·비밀번호·개인정보 미포함)*.
  3. **신규 가입 시 연동 (`POST /api/user/register` 선택 파라미터)**:
     * URL 쿼리 `?ref=<myReferralCode>&org=<partnerOrgCode>` 등으로 진입 시, `User` 생성 `$setOnInsert`에 `partnerOrgCode`와 `partnerRole: 'MEMBER'`를 함께 저장 *(기존 `referrerCode` 흐름과 100% 병존)*.
* **완료 검증 기준**: `팀장 → 회원` 초대 코드 연결 가입 시 ① `referrerCode`로 팀장 `+2%` 보너스 정상 적립, ② `partnerOrgCode`로 기업 조직 목록에 즉시 노출.

---

### [공정 O-4] 보안 · 개인정보 보호 점검 & 통합 E2E 검증 (`트렌드포스` 연동 시뮬레이션)
* **목적**: 외부 앱 연동 시 발생할 수 있는 개인정보(전화번호) 유출·타 기업 조직 열람·중복 초대코드 충돌을 원천 차단하고 전체 흐름을 실측 검증.
* **대상 파일**:
  * `BitWishNetwork_MiningSystem/server/scripts/test-partner-org-e2e.ts` *(신규)*
* **검증 시나리오**:
  1. 기업 가맹점 승인 → `partnerOrgCode` 자동 발급 + `ORG_ADMIN` 부여 확인.
  2. `ORG_ADMIN`이 A지갑을 `TEAM_LEADER`, B지갑을 `COMMISSIONED`로 지정.
  3. 팀장이 외부 초대 코드(`01012345678`)를 자기 지갑에 매핑 → DB에 원문 미저장(해시 저장) 확인.
  4. 일반 회원 C가 매핑 코드로 가입 → `referrerCode`는 팀장(`+2%` 보너스 정상), `partnerOrgCode`는 기업 코드, `partnerRole`은 `'MEMBER'`.
  5. 기업 조직 조회 API에 `ORG_ADMIN`(1) / `TEAM_LEADER`(1) / `COMMISSIONED`(1) / `MEMBER`(1) 정확 표출.
  6. **타 기업 지갑·무인증 외부인**의 조직 조회/직급 변경 시도 → `401`/`403` 차단.
  7. 일반 가맹점(음식점 등)은 `partnerOrgCode` 없이도 기존처럼 정상 작동.

---

## 3. 정직한 요약 & 착수 전 대표님 의사결정 포인트

### 정직한 평가
* **구현 난이도**: 중간 *(기존 `referrerCode`를 뜯어고치지 않고 `partnerOrgCode` + `PartnerInviteMapping`을 옆에 덧붙이는 방식이라 안전하고 깔끔합니다.)*
* **기존 시스템 영향**: **`User` 모델 선택 필드 추가 + 신규 API 추가** 수준이라 기존 지갑 생성·송금·양자보안(`Stage 2`)·일반 가맹점 흐름을 깨뜨리지 않습니다.
* **중요한 개인정보 주의**: 스크린샷처럼 초대 코드가 **휴대폰 번호(`01012345678`)**인 경우, DB나 공개 URL에 원문 전화번호를 그대로 저장/노출하면 개인정보 보호 이슈가 생깁니다. **서버에는 해시(`SHA-256`)로만 매핑하고 화면에는 마스킹(`010-****-5678`)**하거나, 보험 앱에서 **별도 난수 초대코드**를 발급해 쓰는 방식을 강력히 권장합니다.

### 착수 전 확정해 주실 의사결정 3가지
1. **외부 앱 초대 코드 방식**:
   * **A안 (권장)**: `트렌드포스`의 기존 초대코드(전화번호 등)를 해시(`SHA-256`)로 안전 매핑해 BitWish `myReferralCode`와 연결
   * **B안**: 보험 앱에서도 BitWish `myReferralCode`(`REF...`)를 그대로 초대 코드로 사용
2. **기업 소속(`partnerOrgCode`) 가입 후 변경 허용 여부**:
   * **A안 (권장)**: 최초 가입 시 1회 고정 (조직 이탈/분쟁 방지, 변경은 최고 관리자만 가능)
   * **B안**: 사용자/기업 관리자 요청으로 자유 변경 허용
3. **착수 순서**:
   * **권장**: **`20261228_a` (`65%/15%` 풀 정산 분리 & `"가맹점 등록 신청"` 명칭 통일)**를 먼저 완료한 뒤, 본 계획서(`20261228_b`)의 `[공정 O-1]` ~ `[공정 O-4]`로 진입.
