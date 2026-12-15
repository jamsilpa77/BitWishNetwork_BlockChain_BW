# 🛟 BitWish Network MongoDB 백업 및 실전 원상복구 표준 매뉴얼

> **문서 용도**: 데이터 손상·실수 삭제·서버 장애 발생 시, **비개발자 및 초보자도 그대로 따라 하기만 하면 100% 안전하게 데이터를 되살릴 수 있는 보관용 비상 매뉴얼**  
> **최종 작성일**: 2026-12-15  
> **대상 데이터베이스**: `bitwish_mining` (유저·채굴·거래·KYC·설정) · `bitwish_network` (메인넷 블록·테스트넷 블록·계정)  
> **실행 폴더**: `C:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_MiningSystem`

---

## 1. 한눈에 이해하는 4가지 명령어 (비유로 쉽게 보기)

| 명령어 | 쉬운 비유 | 실제 데이터를 바꾸나요? | 언제 쓰나요? |
| :--- | :--- | :---: | :--- |
| **`npm run db:backup`** | 📸 **현재 상태 사진 찍기** | ❌ 안 바꿈 | 매일 1회, 또는 중요한 작업/업데이트 전 |
| **`npm run db:restore-rehearsal`** | 🔍 **사진이 깨졌는지 검사만 하기** | ❌ 안 바꿈 | 백업이 정상인지 가끔 점검할 때 (임시 DB에 넣어보고 바로 지움) |
| **`npm run db:restore -- --latest`** | 👀 **복구 미리보기 (연습)** | ❌ 안 바꿈 | 복구하기 직전, 몇 건이 복구될지 눈으로 확인할 때 |
| **`npm run db:restore -- --snapshot <폴더명> --confirm`** | 🚑 **진짜 원상복구 실행** | ✅ **바뀜** | 실제로 문제가 생겨서 과거 시점으로 되살릴 때 |

> 💡 **안심하세요!**  
> 진짜 원상복구(`--confirm`)를 실행할 때도 시스템이 **복원하기 직전의 현재 상태를 `backups\bw_pre_restore_날짜` 폴더에 자동으로 한 번 더 사진 찍어 둡니다.** 그래서 복구 후에도 직전 상태로 다시 되돌릴 수 있습니다.

---

## 2. 평소 백업 습관 (중요 작업 전 10초)

PowerShell을 열고 아래 2줄을 그대로 복사해 붙여넣습니다.

```powershell
cd C:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_MiningSystem
npm run db:backup
```

* 성공하면 화면에 아래와 같이 나옵니다:
  ```text
  ✅ [Backup] JSON 스냅샷 백업 완료: ...\backups\bw_backup_2026-12-15T02-50-56-794Z
  🧹 [Backup] 30일 보존 정책 점검 완료 (만료 삭제: 0건)
  ```
* `backups\` 폴더 안에 `bw_backup_날짜시간` 모양의 폴더가 생겼다면 백업 성공입니다.
* *(참고)* 30일이 지난 아주 오래된 백업은 디스크 용량을 아끼기 위해 자동으로 정리됩니다.

*(선택 점검)* 방금 찍은 백업이 안 깨졌는지 확인하고 싶을 때:
```powershell
npm run db:restore-rehearsal
```
→ `✅ [Restore Rehearsal] 전 컬렉션 SHA-256 해시 & 임시 DB 복원 문서 수 100% 일치 확인!` 이 뜨면 완벽한 정상 백업입니다.

---

## 3. 🚨 실전 장애 시 원상복구 3단계 매뉴얼 (그대로 따라 하기)

> ⚠️ **절대 규칙**: 복구하기 전에는 **반드시 실행 중인 백엔드/프론트엔드 서버(`npm run dev` 창)를 먼저 끄셔야** 합니다.

### ✅ 0단계: 저장된 백업 폴더 이름 확인하기
PowerShell을 열고 아래 명령어를 붙여넣으면, 지금까지 찍어둔 백업 날짜 목록이 **최신순**으로 나옵니다.

```powershell
cd C:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_MiningSystem
Get-ChildItem backups -Directory | Sort-Object Name -Descending | Select-Object Name
```

* 출력 예시:
  ```text
  Name
  ----
  bw_backup_2026-12-15T02-50-56-794Z
  bw_backup_2026-12-14T11-05-57-927Z
  ```
* 이 중에서 **되살리고 싶은 시점의 폴더 이름**을 메모하거나 마우스로 복사해 둡니다.

---

### ✅ 1단계: 실행 중인 서버 끄기 + 복구 미리보기 (아직 DB 안 바뀜!)
1. `npm run dev`가 돌아가고 있는 PowerShell 창을 클릭하고 **`Ctrl + C`** 를 눌러 서버를 완전히 종료합니다. *(검증 노드 창 `npm run validators:all`도 켜져 있다면 같이 종료합니다.)*
2. 아래 명령어를 실행해 **복구 미리보기(Dry-Run)**를 확인합니다. *(폴더 이름은 0단계에서 복사한 이름으로 바꾸세요.)*

```powershell
cd C:\BitWishNetwork_BlockChainMainnet\BitWishNetwork_MiningSystem
npm run db:restore -- --snapshot bw_backup_2026-12-15T02-50-56-794Z
```

*(가장 최신 백업으로 미리보기만 할 때는 `--latest`를 써도 됩니다.)*
```powershell
npm run db:restore -- --latest
```

* **반드시 확인할 문구**:
  * 모든 컬렉션 옆에 **`✅ ... (SHA-256 검증 통과)`** 가 뜨는지 확인합니다.
  * 맨 아래에 **`🛡️ [Dry-Run 완료] --confirm 옵션이 없어 DB를 일체 변경하지 않았습니다.`** 가 뜨는지 확인합니다.
  * *(만약 파일이 1글자라도 깨졌으면 `❌ SHA-256 무결성 불일치`가 뜨면서 자동으로 멈춥니다. 이 경우 다른 날짜의 백업 폴더로 1단계부터 다시 시도하세요.)*

---

### ✅ 2단계: 진짜 원상복구 실행 (`--confirm` 붙이기)
1단계 미리보기에서 문서 수와 `SHA-256 검증 통과`를 확인하셨다면, 명령어 맨 끝에 **`--confirm`** 만 붙여서 실행합니다.

```powershell
npm run db:restore -- --snapshot bw_backup_2026-12-15T02-50-56-794Z --confirm
```

* 진행 순서 (자동으로 처리됩니다):
  1. `🛟 [Safety Backup] 복원 직전 현재 DB 긴급 백업 완료: ...\backups\bw_pre_restore_...`  
     → 혹시 모를 실수에 대비해 **지금 상태의 DB를 한 번 더 자동 백업**합니다.
  2. `🔄 복원 완료: bitwish_mining.users → N건 (일치 확인)`  
     → 모든 컬렉션을 깨끗하게 비운 뒤, 백업 데이터의 **날짜(`Date`)와 고유번호(`ObjectId`)까지 원래대로 살려서** 다시 넣습니다.
  3. **`✅ [Restore 완료] 총 N개 컬렉션 / N건 원상복구 및 문서 수 100% 일치 확인!`**  
     → 이 문구가 뜨면 복구 성공입니다!

---

### ✅ 3단계: 서버 다시 켜고 내 눈으로 확인하기
복구가 끝나면 서버를 다시 실행합니다.

```powershell
npm run dev
```

브라우저에서 아래 3가지를 눈으로 확인합니다:
1. **홈페이지(`http://localhost:5000`)**: 총 발행량·지갑 수·차트가 정상 표시되는지 확인
2. **나의 지갑**: 지갑 주소·잔액·거래내역·채굴 보상 내역이 복구 시점과 일치하는지 확인
3. **BW 블록 익스플로러**: 최신 메인넷/테스트넷 블록 및 거래 내역이 정상 조회되는지 확인

---

## 4. 🔁 복구해 봤더니 다른 시점이 맞을 때 (되돌리기 방법)

2단계(`--confirm`)를 실행하면 자동으로 **`bw_pre_restore_날짜시간`** 폴더가 생깁니다.  
만약 *"아, 방금 복구하기 직전 상태가 더 나았다!"* 싶다면 똑같은 방법으로 그 폴더 이름을 넣어서 되돌리면 됩니다.

```powershell
# 1. 직전 자동 백업 폴더 이름 확인
Get-ChildItem backups -Directory -Filter "bw_pre_restore_*" | Sort-Object Name -Descending | Select-Object Name

# 2. 해당 폴더 이름으로 다시 복구 실행 (미리보기 후 --confirm)
npm run db:restore -- --snapshot bw_pre_restore_여기에_폴더명_입력 --confirm
```

---

## 5. ❓ 초보자가 자주 묻는 질문 (FAQ)

* **Q1. `SHA-256 검증 통과`가 무슨 뜻인가요?**
  * 백업 파일마다 고유한 **"디지털 지문"**(`manifest.json`)을 기록해 둡니다. 복구하기 전에 파일이 중간에 깨지거나 누군가 건드렸는지 지문으로 대조해서, **100% 원본 그대로일 때만 복구**한다는 뜻입니다.
* **Q2. `--confirm`을 빼고 치면 데이터가 지워지나요?**
  * **절대 지워지지 않습니다.** `--confirm`이 없으면 **미리보기(Dry-Run)**로만 동작해서 어떤 파일이 몇 건 있는지 보여주고 안전하게 끝납니다.
* **Q3. `backups\` 폴더 안의 파일을 하나 열어서 수정하거나 `manifest.json`을 지워도 되나요?**
  * **절대 안 됩니다.** 폴더 안의 파일 내용을 단 한 글자(공백 포함)라도 바꾸거나 지우면 디지털 지문(`SHA-256`)이 깨져서 복구가 거부됩니다.
* **Q4. `bw_backup_...` 폴더를 컴퓨터 말고 다른 곳에도 보관해야 하나요?**
  * **강력 권장합니다!** 컴퓨터 고장이나 실서버 장애에 대비해, 중요한 시점의 `bw_backup_...` 폴더는 외장하드나 클라우드 드라이브(구글 드라이브 등)에도 가끔 복사해 두시면 더욱 안전합니다.

---

## 6. 🚫 비상 시 절대 금지 사항 체크리스트

- [ ] 서버(`npm run dev`)를 **켜둔 채로** `--confirm` 복원을 실행하지 않기
- [ ] `backups\bw_backup_...` 내부의 `.json` 파일이나 `manifest.json`을 메모장으로 열어 **저장하거나 수정하지 않기**
- [ ] 1단계 미리보기(`Dry-Run`)를 건너뛰고 바로 `--confirm`을 치지 않기
- [ ] 복구 완료 후 **홈페이지 · 지갑 · 익스플로러 3곳**을 확인하기 전까지 작업 완료로 판단하지 않기
