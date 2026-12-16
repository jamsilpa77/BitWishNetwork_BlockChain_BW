/**
 * BitWishNetwork BW 포인트 채굴 시스템
 * 현재 토큰 이코노미는 완벽한 가상 이코노미입니다.
 * 추후 KYC 시스템 구현과 블록체인 연결 지갑까지 완성하면 
 * KYC 승인 후 실제 BW 토큰이 마이그레이션 되는 방식입니다.
 * 
 * ⚠️ 중요 준수 사항: 전역 모달, 공통 변수 함수 절대 포함하지 않는다
 * ❌ 전역 변수 사용 금지
 * ❌ 공통 함수 사용 금지  
 * ❌ 공통 클래스 사용 금지
 * ❌ 전역 모달 사용 금지
 * ❌ 중복 코드 사용 금지
 * ❌ 다른 컴포넌트와 상태 공유 금지
 * ❌ 전역 상태 관리 라이브러리 사용 금지
 * 
 * ✅ 주석에 명시 추가
 * ✅ 자체 보안 검증만 사용
 * ✅ 50단위 부동소수점 정밀 계산형식으로 구현 하지만 UI 홈페이지 이미지상 소수즘 8자리만 표기한다. 
 * ✅ BitWish Network 전용 시스템만 사용
 * ✅ 모든 텍스트는 한국어, 영어, 일어, 중국어포함 언어 변경 되도록 모든 기능에 완벽하게 구현한다. 
 *        단 절대 복잡하게 파일들을 만들지 않도록한다. 
 * ✅ 마이닝 페이지는 완벽한 독립성 보장과 완벽한 데이터베이스 MongDB 하이브리드 완벽 저장소 구현한다. 
 * ✅ 유저는 1명이든 천만명이든 개인 단독 데이터베이스 MongDB 하이브리드 완벽 저장소를 구현한다.
 */

import { LANGUAGE_CONSTANTS } from '@/constants';

/**
 * 다국어 관리 클래스 - 완벽한 독립성 보장
 * 한국어, 영어, 일본어, 중국어 + 동남아권 언어 완벽 지원
 */
export class LanguageManager {
  private currentLanguage: string;
  private languageData: Map<string, any>;

  constructor() {
    // 절대 준수사항: 전역 변수 사용 금지
    this.currentLanguage = LANGUAGE_CONSTANTS.DEFAULT_LANGUAGE;
    this.languageData = new Map();
    this.initializeLanguageData();
  }

  /**
   * 언어 데이터 초기화
   */
  private initializeLanguageData(): void {
    // 한국어 데이터
    this.languageData.set('ko', {
      // 네비게이션
      roadmap: {
        mainTitle: 'BW 글로벌 마일스톤 & 로드맵',
        subTitle: 'BitWish Network가 그려나가는 고정밀 금융 영구 채굴 생태계의 여정',
        hoverGuide: '💡 타이틀에 마우스를 올리면 상세 기술 명세서가 표시됩니다.',
        step1: {
          title: '1. 베타 테스트 공식 출시',
          date: '2026년 7월 1일 출시',
          desc: '2만명 회원 가입 유치 및 약 1년 동안의 메인넷 가동성 안정화를 목표로 한 시범 채굴장이 전격 가동됩니다.',
          tooltipTitle: 'BW High-Precision Perpetual Mining',
          tooltipSubtitle: '"50단위 부동소수점의 정밀함, BW 네트워크의 완벽한 보안을 구축합니다."',
          tooltipContent: 'BitWishNetwork는 기존 PoW의 한계를 넘어선 \'50단위 부동소수점 연산 기술\'을 도입했습니다. 이 고도화된 연산 체계는 단순한 해시 반복을 넘어, 매우 복잡하고 정밀한 데이터 검증을 수행함으로써 네트워크의 보안 수준을 비약적으로 높였습니다. 본 시스템은 이러한 고도의 연산 최적화를 위해 \'상시 가동(Always-On) 프로토콜\'로 운영됩니다. 정밀 연산의 흐름이 끊기지 않을 때 비로소 최고의 효율과 보안이 보장되기에, 마이닝 시작 후 중단 없는 안정적 네트워크 참여를 지원합니다. BW만의 정밀한 연산 생태계에서 진정한 가치 창출을 경험하십시오.'
        },
        step2: {
          title: '2. 폐쇄형 메인넷 시범 가동',
          date: '2027년 3~4분기 예정',
          desc: '외부 공격을 차단하고 초기 자산을 안전하게 보존하기 위한 격리형 제네시스 메인넷이 출범합니다. 이 기간 KYC 승인을 완료한 실사용자 자산의 모의 마이그레이션과 오프라인 블록 검증이 가동됩니다.'
        },
        step3: {
          title: '3. 글로벌 인프라 파트너십 모집',
          date: '2027년 3분기 개시',
          desc: '오프라인 실생활 가맹점 및 디앱(DApp) 생태계 허브를 본격 구축합니다. 가맹점 연동 시 가맹 보너스가 마이닝 엔진과 자동 연계되어 실질적 유틸리티 토큰 이코노미를 활성화합니다.'
        },
        step4: {
          title: '4. 1차 공식 기술 백서 공개',
          date: '2027년 3분기 발표 예정',
          desc: '50단위 고정밀 연산 암호 원리와 하이브리드 MongoDB의 독자적 데이터 저장 아키텍처에 대한 최종 개발 규격을 대중 및 학계에 정식으로 개시합니다.'
        },
        step5: {
          title: '5. 블록 반감기 적용 및 유통 정책 가이드',
          date: '2027년 4분기 시동',
          desc: '유통량의 급격한 팽창을 제한하고 인플레이션을 억제하기 위해 블록당 채굴 수량이 최초로 감소하는 반감 기법이 가동됩니다. 장기 가치 상승 방어선 구축 방안이 수록됩니다.'
        },
        step6: {
          title: '6. 2차 종합 백서 및 오픈 메인넷 공표',
          date: '2028년 2~3분기 예정',
          desc: '타 기종 블록체인 지갑과의 완벽한 크로스체인 전송 마이그레이션 기술 규격을 배포하여 글로벌 거래소 상장 및 탈중앙화 금융 시장으로의 완전 개방을 완성합니다.'
        }
      },
      navigation: {
        home: '홈',
        mainnet: 'BW 메인넷',
        explorer: 'BW 블록 익스플로러',
        community: 'BW 커뮤니티',
        dashboard: 'BW 랭킹 게시판',
        rankingBoard: 'BW 랭킹 게시판',
        whitepaper: 'BW 백서',
        roadmap: 'BW 로드맵',
        node: 'BW 노드',
        wallet: '지갑',
        language: '언어',
        theme: '테마'
      },
      // KYC 관련
      kyc: {
        verification_title: '본인 인증 (KYC)',
        upload_instruction: '신분증 정면 사진을 업로드하세요',
        full_name_label: '성명',
        full_name_placeholder: '실명을 입력하세요',
        country_label: '국가',
        country_placeholder: '국가를 입력하세요',
        phone_label: '연락처',
        phone_placeholder: 'ex) 010-1234-5678',
        address_label: '거주지 주소',
        city_placeholder: '도시',
        road_address_placeholder: '도로명 주소',
        detail_address_placeholder: '상세 주소',
        id_upload_label: '신분증 이미지 업로드',
        terms_verify: '블록체인 마이그레이션을 위한 정보 제공에 동의합니다.',
        cancel_btn: '취소',
        submit_btn: '승인 신청하기',
        submission_success: 'KYC 신청이 완료되었습니다. 관리자 심사 후 승인됩니다.',
        submission_failed: '신청 중 오류가 발생했습니다. 다시 시도해 주세요.',
        submitting: '처리 중...',
        required_fields_error: '모든 필드를 채우고 약관에 동의해 주세요.',
        lockdown_title: 'KYC 신청 기간이 아닙니다',
        lockdown_message: '현재 KYC신청 기간이 아닙니다. KYC신청 진행은 공지로 알려 드립니다.',
        lockdown_close_btn: '확인',
        review_list_title: 'KYC 심사 대기 리스트',
        approve_action: '승인 (APPROVE)',
        reject_action: '반려 (REJECT)',
        rejection_reason_title: '반려 사유 입력',
        rejection_placeholder: '유저에게 전달될 반려 사유를 입력하세요 (예: 사진 불분명, 정보 불일치 등)',
        process_success: '심사 처리가 완료되었습니다.',
        input_rejection_reason: '반려 사유를 입력해 주세요.',
        notice_title: '🛡️ KYC 공식 공지 및 접수 안내',
        notice_content: '빗위시 네트워크 메인넷 통합 구축을 위한 KYC 서류 접수가 진행 중입니다. 아래 양식에 맞춰 실명과 신분증 정보를 정확히 입력해 주시기 바랍니다.',
        birth_date_label: '생년월일',
        birth_date_placeholder: 'YYYY-MM-DD (예: 1990-01-01)',
        migration_master_title: 'BW 마이그레이션 글로벌 개시',
        migration_master_desc_active: '현재 전 서버 마이그레이션 및 익스플로러 노출이 활성화된 상태입니다.',
        migration_master_desc_inactive: '현재 마이그레이션이 비활성화되었습니다. 모든 카운트다운과 노출이 차단됩니다.'
      },
      // 익스플로러 관련
      explorer: {
        title: 'BW 블록 익스플로러',
        searchPlaceholder: '지갑 주소 / 트랜잭션 해시 검색',
        searchBtn: '검색',
        syncing: '현재 네트워크 데이터를 동기화 중입니다. 블록 리스트가 표시된 후 다시 검색해 주세요.',
        searchResultFound: '이(가) 현재 생성 블록 리스트에 존재합니다.',
        searchResultNotFound: '현재 네트워크 리스트에서 해당 데이터를 찾을 수 없습니다.',
        invalidQuery: '유효하지 않은 검색어입니다. 올바른 BW 주소 또는 64자리 해시를 입력해 주세요.',
        latestHeight: '최근 블록 높이',
        avgBlockTime: '평균 블록 시간',
        network: '네트워크',
        latestBlocks: '최근 생성 블록',
        height: '높이',
        hash: '해시',
        miner: '채굴자',
        timestamp: '시간',
        loading: '데이터 로딩 중...',
        unknown: '알 수 없음',
        totalCirculating: 'BW코인 총 발행량',
        foundationAllocation: '재단/운영팀 할당량',
        ecosystemAllocation: '생태계 할당 수량 (80%)',
        minerAllocation: '개인채굴자 할당량 (65%)',
        partnerAllocation: '파트너/가맹/사업자 할당량 (15%)',
        createdWallets: '지갑 생성 수',
        ecosystemFundTitle: '네트워크 생태계 누적 기금',
        txFees: '거래 수수료',
        blockFees: '블록 생성 수수료',
        totalFees: '총 누적 기금 합계',
        latestOperations: '실시간 네트워크 활동 (Operations)',
        viewAll: '전체 보기',
        opAdminFundTx: '🛡️ 어드민 다중서명을 통해 펀드 송금이 완료됨',
        opKycBotTx: '👤 무인 봇이 새로운 KYC 유저에게 코인을 입금함',
        opBurnEvent: '🔥 네트워크 생태계 방어를 위한 수수료 자동 소각',
        latestTransactions: '뱅킹 이체 내역 (Transactions)',
        txFrom: '출금',
        txTo: '입금',
        txAmount: '전송 금액',
        txFee: '수수료',
        txDetail: '상세 정보 닫기',
        txShowDetail: '상세 정보(해시) 보기',
        txCoinbase: '시스템 기반 (제네시스)',
        transfer: '전송',
        assetAllocation: '자산 배분 규정 (100%)',
        minerPayoutStatus: '개인채굴자 BW 지급 현황',
        migrationWaitingList: '최근 마이그레이션 대기자 목록',
        transferDone: '전송 완료',
        done: '완료',
        waiting: '대기',
        bankingHistory: '실시간 뱅킹 이체 내역',
        txType: '거래 유형',
        noBankingHistory: '최근 뱅킹 거래 내역이 없습니다.',
        backToMain: '메인 익스플로러로 돌아가기',
        investigationSystem: '마이그레이션 15일 대기자 전수 조사 시스템',
        investigationSubtitle: '실시간 30줄 페이징 및 지갑 주소 전수 검색 엔진 가동 중',
        searchWalletPlaceholder: '검색할 지갑 주소를 입력하세요 (BW...)',
        approvalDate: '정산 확정 일자',
        waitingTime: '전송 대기시간',
        migrationStatus: '마이그레이션 상태'
      },
      // 마이닝 관련
      mining: {
        title: '실시간 BW 채굴 상태 현황',
        startMining: '마이닝 시작',
        stopMining: '마이닝 정지',
        pauseMining: '마이닝 일시정지',
        resumeMining: '마이닝 재개',
        miningStatus: '마이닝 상태',
        totalSupply: 'BitWish 총 공급량 (210억개)',
        currentIssued: '실시간 현재 BW 발행량',
        remainingSupply: '실시간 BW잔여 발행량',
        remainingIssued: '실시간 BW 잔여 발행량',
        issuanceRate: '실시간 BW 발행률',
        issueRate: '실시간 BW 발행률',
        totalBlocks: '실시간 생성 블록',
        generatedBlocks: '생성된 블록 수',
        walletCount: '지갑 생성 수',
        networkStatus: '네트워크 연결 상태',
        connected: '연결됨',
        disconnected: '해제됨',
        lastUpdate: '마지막 업데이트',
        createWallet: '지갑 만들기',
        myWallet: '나의 지갑',
        totalIssued: '총 발행량',
        realtimeIssued: '실시간 발행량',
        description: '실시간 블록체인 상태를 확인하세요',
        realtimeData: '실시간 블록체인 데이터',
        registeredUsers: '가입된 사용자',
        refreshStatus: '상태 새로고침',
        miningBonus: '마이닝 & 보너스',
        startMiningTooltip: '이 버튼은 지갑 주소와 4~6개의 니모닉 단어만으로 즉시 마이닝장에 입장하는 "스피드 패스"입니다. 브라우저 캐시 삭제 또는 기기 변경 시에는 "나의 지갑"을 통해 최초 1회 인증을 진행해 주세요. 그 즉시 보안 지문이 재설정되어, 이후부터는 다시 이 버튼만으로 영구적인 프리패스가 가능해집니다.'
      },
      // 브랜드 관련
      brand: {
        name: 'BitWishNetwork',
        subtitle: 'BW Mining System'
      },
      // 통화 관련
      currency: {
        bw: 'BW'
      },
      // 지갑 관련 (신규 추가)
      wallet: {
        createTitle: '지갑 만들기',
        createSubtitle: 'BitWish 시드문구(24단어)',
        createDesc: '완전한 독립성을 가진 BitWish Network 지갑을 생성하세요',
        introTitle: '지갑 만들기 시작',
        referralGuideBtn: '추천인 코드 가입 안내',
        referralGuideTooltip: '추천인 코드로 가입 하시려면 "추천 코드(선택)" 입력란에 코드만 입력하시고 "지갑 만들기 시작"버튼을 클릭하시면 즉시 코드인증이 됩니다. 또한 "추천인 코드" 없이 그냥 가입 하실려면 "지갑 만들기 시작"버튼만 클릭하시면 됩니다.',
        introDesc: '24단어 시드문구를 생성하여 안전한 지갑을 만들어보세요',
        referralInputLabel: '추천 코드',
        referralInputPlaceholder: '추천 코드(선택)',
        createStartBtn: '지갑 만들기 시작',
        seedDisplayTitle: '보안 검증 단어 확인',
        seedDisplayDesc: '다음 24개 단어를 안전한 곳에 저장하세요.',
        copySeedBtn: '시드문구 복사',
        nextStepBtn: '다음 단계',
        verificationTitle: 'BitWish 시드문구 검증',
        verificationDesc: '다음 4개 단어를 순서대로 입력하여 지갑 보안을 확인하세요',
        wordLabel: '번 단어',
        wordPlaceholder: '단어를 입력하세요',
        completeBtn: '검증 완료',
        copySuccess: '시드문구가 복사되었습니다.',
        createSuccess: '지갑 생성이 완료되었습니다!',
        verifyFail: '입력한 단어가 일치하지 않습니다. 다시 확인해주세요.',
        limitExceeded: '지갑 갯 수 한도를 초가 하였습니다.',
        dashboard: {
          title: '나의 지갑',
          statusActive: '활성',
          logout: {
            title: '로그아웃',
            confirm: '로그아웃 하시겠습니까?'
          },
          copyAddress: '주소복사',
          refresh: '새로고침',
          address: '지갑 주소',
          tabs: {
            overview: '개요',
            history: '거래내역',
            miningRewards: '채굴 보상 내역',
            referralRewards: '추천 보너스 내역',
            settings: '설정'
          },
          balance: {
            title: '잔액',
            realTimeReward: '실시간 누적 보상',
            realTimeDesc: '실시간 마이닝 보상의 "실시간 누적 보상"을 나타내는 "실시간 총 보유량" 입니다.',
            available: '사용 가능 금액',
            availableDesc: '사용 가능 금액은 KYC신청 및 승인받은 후 마이그레이션 된 금액을 나타내는 금액 이며 실제 거래 가능한 금액 입니다.'
          },
          referral: {
            title: '추천 보너스',
            storage: '추천보상 보관함',
            bonusStorage: '추천보너스 보관함',
            note: '📌 추천인이 KYC통과하면 사용 가능 금액으로 15일 후 마이그레이션 됩니다.',
            myCode: '추천인 코드:'
          },
          actions: {
            receive: '송금받기',
            send: '송금하기',
            kycApplyNow: '🛡️ KYC 인증 및 마운틴 뱅킹 신청',
            otpGuide: 'OTP 설정을 마치면 송금받기 송금하기 가 활성화 됩니다. 단 KYC인증 통과되지 않으면 거래가 불가능합니다. KYC통과 후 OTP설정 하시기 바랍니다.',
            messages: {
              otpRequired: 'OTP 설정을 먼저 완료해주세요.',
              kycNotPeriod: 'KYC신청 기간이 아닙니다.',
              kycPendingForOtp: '현재 KYC 승인 전입니다. KYC 신청 및 관리자 승인 완료 후 Google OTP를 설정할 수 있습니다.',
              kycApprovedCongrats: 'KYC승인을 축하 드립니다. OTP설정으로 이동합니다.'
            },
            otpSetup: {
              title: 'OTP 설정',
              scanDesc: 'Google Authenticator 앱에서 QR 코드를 스캔하세요.',
              inputLabel: 'OTP 6자리 코드',
              confirm: '확인',
              cancel: '취소'
            },
            kycSuccess: 'KYC통과를 축하드립니다. 이제 구글 OTP설정이 가능합니다.',
            startMining: '마이닝 시작',
            resetPassword: '2차 비번 초기화'
          },
          messages: {
            miningNotConnected: '마이닝 기능이 연결되지 않았습니다.',
            otpSuccess: 'OTP가 설정되었습니다.',
            otpFailed: 'OTP 설정에 실패했습니다.'
          },
          footer: {
            close: '닫기'
          },
          referralTable: {
            title: '- 가입자 목록 -',
            header: {
              subscriber: '가입자',
              joinDate: '가입날짜',
              reward1BW: '지급 보상(1BW)',
              bonus2Percent: '지급 보너스(2%)',
              kycStatus: 'KYC 현황'
            },
            noHistory: '가입 내역이 없습니다.',
            guide: '💡 본인의 추천 코드로 가입자가 발생하면 내역에 즉시 등록됩니다.',
            statusPaid: '지급',
            statusUnpaid: '미지급',
            statusApproved: '승인',
            statusPending: '미승인'
          },
          miningTable: {
            title: '- 월별 채굴 정산 내역 -',
            header: {
              startDate: '채굴 시작 일',
              minedAmount: '채굴량',
              bonus: '보너스',
              total: '합계',
              status: '상태'
            },
            statusMining: '채굴중',
            statusLocked: '잠금',
            statusUnlocked: '잠금 해제',
            statusWaitingKyc: 'KYC 대기',
            statusCompleted: '채굴마감',
            statusWaiting: '채굴 준비중',
            noHistory: '당월 첫 채굴 진행 중이며, 매월 말일 23:59:59에 첫 정산 장부가 안전하게 등록됩니다.',
            guide: '📌 채굴 완료 보상은 투명성을 위해 즉시 장부에 안전하게 영구 기록되며, 매월 말일에 안전 마감 처리됩니다.'
          }
        },
        p2p: {
          receive: {
            title: '송금 받기',
            addressLabel: '나의 지갑 주소 (BW)',
            copyBtn: '주소 복사'
          },
          send: {
            title: '송금 하기',
            addressLabel: '받는 사람 주소',
            addressPlaceholder: '상대방의 BW 주소를 입력하세요',
            amountLabel: '송금 금액',
            amountPlaceholder: '0.00',
            otpLabel: 'Google OTP 6자리',
            otpPlaceholder: 'OTP 입력 하세요',
            feeLabel: '네트워크 수수료 (건당 고정)',
            cautionTitle: '주의사항',
            cautionText: '• 송금된 코인은 취소가 불가능합니다.\n• 주소를 반드시 다시 한번 확인해주세요.',
            confirmBtn: '송금하기',
            cancelBtn: '취소',
            messages: {
              invalidAmount: '유효하지 않은 금액입니다.',
              insufficientBalance: '사용 가능 잔액이 부족합니다. (대기 중인 자산 제외)',
              transferReady: '송금 가능 금액 확인 완료',
              transferSuccess: '송금이 완료되었습니다.',
              transferFailed: '송금에 실패했습니다.'
            }
          }
        }
      },
      walletAuth: {
        title: '나의 지갑 접근 권한',
        subtitle: '보안을 위해 시드 구문을 입력하세요',
        desc: '지갑 생성 시 백업한 24단어 시드 구문을 입력해주세요.',
        placeholder: '여기에 시드 구문을 입력하세요...',
        verify: '지갑 열기',
        error: '시드 구문이 올바르지 않습니다.',
        securityCheck: '지갑 보안 확인',
        passwordDesc: '지갑 비밀번호를 입력하여 본인 인증을 완료해주세요.',
        confirm: '확인',
        processing: '처리 중...',
        recoveryFailed: '지갑 복구에 실패했습니다. 통신 상태를 확인해주세요.'
      },
      miningAuth: {
        title: 'BitWish 지갑 인증',
        subtitle: '마이닝 페이지 접근을 위해 인증해주세요',
        inputTitle: 'BitWish 지갑 정보 입력',
        inputDesc: 'BitWish 지갑 주소와 비밀번호를 입력하세요',
        addressLabel: 'BitWish 지갑 주소',
        addressPlaceholder: 'BW + 40자리 16진수 주소를 입력하세요 (총 42자리)',
        passwordLabel: '비밀번호',
        passwordPlaceholder: '지갑 비밀번호를 입력하세요',
        setSecondPassword: '2차 비밀번호 설정',
        loginBtn: 'BitWish 지갑 인증',
        loginSuccess: '인증되었습니다.',
        loginFail: '지갑 주소 또는 비밀번호가 일치하지 않습니다.',
        noPasswordConfirm: '2차 비밀번호가 설정되지 않았습니다.\n지금 설정하시겠습니까?'
      },
      mnemonicAuth: {
        title: '니모닉 파편 보안 인증',
        subtitle: '보안 유예 시간이 만료되었습니다',
        desc: '지갑 복구 구문(24단어) 중 지정된 번호의 단어를 입력하세요.',
        verify: '본인 인증 완료',
        error: '입력한 단어가 니모닉과 일치하지 않습니다.',
        wordLabel: '{index}번 단어:',
        placeholder: '단어를 입력하세요',
        addressLabel: '지갑 주소 확인',
        addressPlaceholder: 'BW + 40자리 주소를 입력하세요',
        verifyAddress: '주소 확인',
        addressSuccess: '지갑 주소가 확인되었습니다.',
        addressError: '유효하지 않은 지갑 주소입니다.',
        backToAddress: '주소 다시 입력',
        cacheGuide: '⚠️ 브라우저 캐시 삭제 또는 기기 변경 후 첫 접속이신가요? "나의 지갑" 메뉴에서 단 한번만 지갑을 열어주세요. 그 즉시 보안 지문이 재설정되어, 이후부터는 다시 이 가벼운 인증만으로 즉시 마이닝장에 입장하실 수 있습니다.'
      },
      secondPassword: {
        title: 'BitWish 2차 비밀번호 설정',
        desc: 'BitWish 지갑 주소와 강력한 비밀번호를 설정하여 보안을 강화하세요.',
        placeholder: '비밀번호를 입력하세요',
        newPasswordPlaceholder: '새로운 비밀번호를 입력하세요',
        confirmPasswordLabel: '비밀번호 확인',
        confirmPasswordPlaceholder: '비밀번호를 다시 입력하세요',
        securityNote: '보안 안내:\n• 비밀번호는 PBKDF2 + 솔팅으로 암호화됩니다\n• 100,000회 반복 해싱으로 보안을 강화합니다\n• 비밀번호는 서버에 저장되지 않습니다',
        cancel: '취소',
        confirm: '확인',
        success: '2차 비밀번호가 설정되었습니다.',
        mismatch: '비밀번호가 일치하지 않습니다.',
        invalidAddress: '유효하지 않은 지갑 주소입니다.',
        addressNotFound: '지갑 정보를 찾을 수 없습니다. 먼저 지갑을 생성하세요.'
      },
      // 보너스 관련
      bonus: {
        title: '마이닝 페이지 & 보너스 설정',
        attendance: '출석 보너스',
        referral: '추천 보너스',
        partner: '가맹점 등록 보너스',
        profile: '프로필 설정',
        baseRate: '시간당 기본 보상률',
        dailyMaxRate: '일일 기본 최대 보상률',
        attendanceBonus: '출석 보너스',
        attendanceStatus: '출석 상태',
        referralBonus: '추천 보너스',
        referralStorage: '추천 보너스 보관함',
        referralRewardStorage: '추천 보상 보관함',
        partnerStatus: '가맹점 등록 상태',
        registered: '등록됨',
        notRegistered: '미등록',
        walletAddress: '인증된 지갑 주소:',
        walletNote: '창을 닫고 다시 열면 재인증이 필요합니다.',
        connected: '연결됨',
        disconnected: '해제됨',
        lastUpdate: '마지막 업데이트:',
        miningStatusCheck: '마이닝 상태 확인',
        myWallet: '나의 지갑',
        close: '닫기',
        description: '출석 보너스, 추천 보너스, 가맹점 등록 보너스등을 설정 추가 하시면 더 많은 보상을 받을 수 있습니다.',
        miningWaiting: '현재 마이닝 대기중'
      },
      // 실시간 마이닝
      realTimeMining: {
        title: '실시간 마이닝 보상',
        accumulatedReward: '실시간 누적 보상',
        progressTime: '진행 시간',
        currentStatus: '현재 마이닝 진행중'
      },
      // 버튼
      buttons: {
        start: '마이닝 시작',
        stop: '마이닝 정지',
        myWallet: '나의 지갑',
        close: '닫기',
        refresh: '상태 새로고침',
        createWallet: '지갑 만들기',
        miningInProgress: '채굴 진행중'
      },
      // 메시지
      messages: {
        miningStarted: '마이닝이 시작되었습니다.',
        miningStopped: '마이닝이 정지되었습니다.',
        miningPaused: '마이닝이 일시정지되었습니다.',
        miningResumed: '마이닝이 재개되었습니다.',
        walletCreated: '지갑이 생성되었습니다.',
        walletVerified: '지갑이 인증되었습니다.',
        attendanceChecked: '출석 보너스가 적용되었습니다.',
        referralBonusApplied: '추천 보너스가 적용되었습니다.',
        partnerBonusApplied: '가맹점 보너스가 적용되었습니다.',
        error: '오류가 발생했습니다.',
        success: '성공적으로 처리되었습니다.',
        miningNotConnected: '마이닝 기능이 연결되지 않았습니다.'
      },
      // 출석 보너스 관련
      attendance: {
        title: '출석 보너스',
        subtitle: '연속 출석 일수 설정',
        status: '출석 상태',
        note: '출석 가능 시간: 오전 9시 ~ 익일 오전 8시 59분 59초',
        bonusRate: '보너스 비율',
        bonusActive: '보너스 활성',
        bonusInactive: '보너스 비활성',
        weekDays: { sun: '일', mon: '월', tue: '화', wed: '수', thu: '목', fri: '금', sat: '토' },
        timeGuide: '출석 가능 시간: 오전 9시 ~ 익일 오전 8시 59분 59초',
        checkAttendance: '출석 체크',
        todayAttendance: '오늘의 출석',
        monthAttendance: '월간 출석',
        notAvailable: '출석 체크가 가능한 시간이 아닙니다.',
        alreadyChecked: '이미 출석 체크를 완료했습니다.',
        checked: '출석 체크가 완료되었습니다.',
        error: '출석 체크 중 오류가 발생했습니다.',
        reset: '출석 보너스가 리셋되었습니다.',
        resetError: '출석 보너스 리셋 중 오류가 발생했습니다.',
        noStatus: '출석 상태가 없습니다.',
        invalidBonusRate: '유효하지 않은 보너스 비율입니다.',
        invalidTotalBonus: '유효하지 않은 총 보너스입니다.',
        invalidConsecutiveDays: '유효하지 않은 연속 출석일입니다.',
        unitDays: '일'
      },
      // 추천 보너스 관련
      referral: {
        existingCode: '기존 추천인 코드가 있습니다.',
        codeGenerated: '추천인 코드가 생성되었습니다.',
        codeGenerationError: '추천인 코드 생성 중 오류가 발생했습니다.',
        invalidCode: '유효하지 않은 추천인 코드입니다.',
        cannotReferSelf: '자기 자신을 추천할 수 없습니다.',
        joinSuccess: '추천인 코드로 가입이 완료되었습니다.',
        joinError: '추천인 코드 가입 중 오류가 발생했습니다.',
        noBonusToClaim: '지급할 보너스가 없습니다.',
        bonusClaimed: '추천 보너스가 지급되었습니다.',
        bonusClaimError: '추천 보너스 지급 중 오류가 발생했습니다.',
        // 추천 보너스 모달
        modal: {
          title: '친구 초대하고 BW 받기',
          subtitle: '추천 코드를 공유하고 친구가 가입할 때마다 10% 보너스를 받으세요',
          myCode: '나의 추천 코드',
          copyCode: '코드 복사',
          copied: '복사됨!',
          issueCode: '추천 코드 발급',
          shareVia: '공유하기',
          stats: {
            invited: '초대한 친구',
            bonusRate: '보너스 비율',
            people: '명'
          },
          social: {
            kakao: '카카오톡',
            telegram: '텔레그램',
            twitter: 'X (트위터)',
            facebook: '페이스북',
            email: '이메일'
          },
          shareMessage: '나의 추천 코드 {code}로 BitWish Network에 가입하고 함께 BW를 채굴하세요!',
          close: '닫기'
        },
        noStatus: '추천 상태가 없습니다.',
        invalidBonusRate: '유효하지 않은 보너스 비율입니다.',
        invalidTotalBonus: '유효하지 않은 총 보너스입니다.',
        invalidRewardAmount: '유효하지 않은 보상 금액입니다.',
        reset: '추천 보너스가 리셋되었습니다.',
        resetError: '추천 보너스 리셋 중 오류가 발생했습니다.'
      },
      // 가맹점 보너스 관련
      partner: {
        alreadyRegistered: '이미 가맹점으로 등록되어 있습니다.',
        duplicateLicense: '중복된 사업자 등록번호입니다.',
        registrationSubmitted: '가맹점 등록 신청이 제출되었습니다.',
        registrationError: '가맹점 등록 신청 중 오류가 발생했습니다.',
        recordNotFound: '가맹점 기록을 찾을 수 없습니다.',
        approved: '가맹점이 승인되었습니다.',
        rejected: '가맹점이 거부되었습니다.',
        approvalError: '가맹점 승인 처리 중 오류가 발생했습니다.',
        noStatus: '가맹점 상태가 없습니다.',
        notApproved: '가맹점이 승인되지 않았습니다.',
        invalidBonusRate: '유효하지 않은 보너스 비율입니다.',
        invalidTotalBonus: '유효하지 않은 총 보너스입니다.',
        reset: '가맹점 보너스가 리셋되었습니다.',
        resetError: '가맹점 보너스 리셋 중 오류가 발생했습니다.',
        cannotCancel: '가맹점 등록을 취소할 수 없습니다.',
        cancelled: '가맹점 등록이 취소되었습니다.',
        cancelError: '가맹점 등록 취소 중 오류가 발생했습니다.'
      },
      // 랭킹 관련
      ranking: {
        title: 'BW 실시간 랭킹 게시판',
        subtitle: '비트위시 네트워크 전역 유저 실시간 채굴 순위',
        rank: '순위',
        address: '지갑 주소',
        amount: '총 채굴량',
        searchPlaceholder: '지갑 주소를 입력하여 순위를 검색하세요',
        myRankTitle: '나의 랭킹 정보',
        notRanked: '순위 권외',
        loading: '랭킹 데이터를 동기화 중입니다...',
        noData: '데이터가 없습니다.',
        top10Title: 'TOP 10 프리미엄 랭커',
        globalSearch: '전역 유저 등수 검색',
        kycApproved: 'KYC 승인',
        kycWaiting: 'KYC 대기',
        kycNotApplied: '미인증',
        lastSync: '마지막 동기화'
      }
    });

    // 영어 데이터
    this.languageData.set('en', {
      roadmap: {
        mainTitle: 'BW Global Milestone & Roadmap',
        subTitle: 'The Journey of BitWish Network High-Precision Perpetual Financial Ecosystem',
        hoverGuide: '💡 Hover over the title to view the detailed technical specifications.',
        step1: {
          title: '1. Official Beta Test Launch',
          date: 'Release on July 1, 2026',
          desc: 'A pilot mining camp is fully activated with the goal of securing 20,000 registered users and stabilizing mainnet operations over a one-year testing period.',
          tooltipTitle: 'BW High-Precision Perpetual Mining',
          tooltipSubtitle: '"Precision of 50-digit floating-point arithmetic establishes perfect security for the BW Network."',
          tooltipContent: 'BitWishNetwork has introduced a "50-digit floating-point operation technology" that goes beyond the limits of existing PoW. This sophisticated computing structure goes beyond simple hash repetition to perform complex and precise data verification, thereby epochally enhancing network security. To optimize high-performance computation, the system is run with an "Always-On Protocol". Since maximum efficiency and security are guaranteed only when the flow of high-precision calculations is continuous, we support uninterrupted, stable network participation after mining initiates. Experience true value creation within BW\'s own precision computing ecosystem.'
        },
        step2: {
          title: '2. Enclosed Mainnet Trial Run',
          date: 'Scheduled for Q3-Q4 2027',
          desc: 'An isolated Genesis Mainnet launches to block external vectors and securely preserve early assets. Simulated migrations for KYC-approved users and offline block consensus audits will run in parallel during this phase.'
        },
        step3: {
          title: '3. Global Infrastructure Partnerships',
          date: 'Starting Q3 2027',
          desc: 'Establishing brick-and-mortar payment merchants and DApp ecosystem hubs. Partner store transactions will link with our mining engines to unlock real-world utility and bonus distribution.'
        },
        step4: {
          title: '4. Release of Technical Whitepaper v1',
          date: 'Scheduled for Q3 2027',
          desc: 'Officially publishing technical standards on 50-digit precision arithmetic, encryption structures, and the hybrid MongoDB database storage layout for the developer community.'
        },
        step5: {
          title: '5. Reward Halving & Distribution Guide',
          date: 'Launching Q4 2027',
          desc: 'Deploying the inaugural block reward deflation mechanism to curb hyperinflation. An administrative policy statement for long-term price stability defenses will be released alongside the algorithm.'
        },
        step6: {
          title: '6. Whitepaper v2 & Open Network Transition',
          date: 'Scheduled for Q2-Q3 2028',
          desc: 'Distributing final technical specs for cross-chain multi-signature wallets to complete public integration, preparing for tier-1 exchange listings and open financial markets.'
        }
      },
      navigation: {
        home: 'Home',
        mainnet: 'BW Mainnet',
        explorer: 'BW Block Explorer',
        community: 'BW Community',
        dashboard: 'BW Ranking Board',
        rankingBoard: 'BW Ranking Board',
        whitepaper: 'BW Whitepaper',
        roadmap: 'BW Roadmap',
        node: 'BW Node',
        wallet: 'Wallet',
        language: 'Language',
        theme: 'Theme'
      },
      // KYC Related
      kyc: {
        verification_title: 'Identity Verification (KYC)',
        upload_instruction: 'Please upload a photo of the front of your ID',
        full_name_label: 'Full Name',
        full_name_placeholder: 'Enter your legal name',
        country_label: 'Country',
        country_placeholder: 'Enter your country',
        phone_label: 'Phone Number',
        phone_placeholder: 'ex) +82 10-1234-5678',
        address_label: 'Residential Address',
        city_placeholder: 'City',
        road_address_placeholder: 'Road Address',
        detail_address_placeholder: 'Detail Address',
        id_upload_label: 'ID Card Image Upload',
        terms_verify: 'I agree to provide information for blockchain migration.',
        cancel_btn: 'Cancel',
        submit_btn: 'Apply for Approval',
        submission_success: 'KYC application complete. It will be approved after review.',
        submission_failed: 'An error occurred during application. Please try again.',
        submitting: 'Processing...',
        required_fields_error: 'Please fill in all fields and agree to the terms.',
        lockdown_title: 'It is not a KYC application period',
        lockdown_message: 'Currently, it is not a KYC application period. KYC application progress will be notified through announcements.',
        lockdown_close_btn: 'Confirm',
        review_list_title: 'KYC Review Waiting List',
        approve_action: 'APPROVE',
        reject_action: 'REJECT',
        rejection_reason_title: 'Enter Rejection Reason',
        rejection_placeholder: 'Enter the reason for rejection to be sent to the user (e.g., photo unclear, info mismatch, etc.)',
        process_success: 'Review processing has been completed.',
        input_rejection_reason: 'Please enter the reason for rejection.',
        notice_title: '🛡️ Official KYC Notice & Submission Guide',
        notice_content: 'KYC document submission for BitWish Network Mainnet integration is underway. Please enter your real name and ID information accurately in the form below.',
        birth_date_label: 'Date of Birth',
        birth_date_placeholder: 'YYYY-MM-DD (e.g., 1990-01-01)',
        migration_master_title: 'Global BW Migration Launch',
        migration_master_desc_active: 'Migration and explorer exposure are currently active across all servers.',
        migration_master_desc_inactive: 'Migration is currently deactivated. All countdowns and exposures are blocked.'
      },
      // Explorer 관련
      explorer: {
        title: 'BW BLOCK EXPLORER',
        searchPlaceholder: 'Search by Address / Txn Hash',
        searchBtn: 'SEARCH',
        syncing: 'Syncing blockchain data... Please try again after data is loaded.',
        searchResultFound: 'is present in the current block list.',
        searchResultNotFound: 'Could not find the data in the current network list.',
        invalidQuery: 'Invalid search query. Please enter a valid BW Address or 64-char Hash.',
        latestHeight: 'LATEST HEIGHT',
        avgBlockTime: 'AVG BLOCK TIME',
        network: 'NETWORK',
        latestBlocks: 'Latest Blocks',
        height: 'Height',
        hash: 'Hash',
        miner: 'Miner',
        timestamp: 'Timestamp',
        loading: 'Loading dynamic data...',
        unknown: 'Unknown',
        totalCirculating: 'Total BW Supply',
        foundationAllocation: 'Foundation Allocation',
        ecosystemAllocation: 'Ecosystem Allocation (80%)',
        minerAllocation: 'Miner Allocation (65%)',
        partnerAllocation: 'Partner Allocation (15%)',
        createdWallets: 'Wallets Created',
        ecosystemFundTitle: 'Network Ecosystem Fund',
        txFees: 'Tx Fees',
        blockFees: 'Block Fees',
        totalFees: 'Total Combined Fund',
        latestOperations: 'Real-time Network Operations',
        viewAll: 'View All',
        opAdminFundTx: '🛡️ Fund transfer completed via Admin Multi-sig',
        opKycBotTx: '👤 Automated bot deposited coins to new KYC user',
        opBurnEvent: '🔥 Fee burned to maintain network ecosystem',
        latestTransactions: 'Banking Transactions',
        txFrom: 'From',
        txTo: 'To',
        txAmount: 'Amount',
        txFee: 'Fee',
        txDetail: 'Hide Details',
        txShowDetail: 'Show Details (Hash)',
        txCoinbase: 'System Base (Genesis)',
        transfer: 'Sent',
        assetAllocation: 'Asset Allocation Rules (100%)',
        minerPayoutStatus: 'Miner BW Payout Status',
        migrationWaitingList: 'Recent Migration Waiting List',
        transferDone: 'Transfer Done',
        done: 'Done',
        waiting: 'Waiting',
        bankingHistory: 'Real-time Banking Transactions',
        txType: 'TX Type',
        noBankingHistory: 'No recent banking transactions.',
        backToMain: 'Back to Main Explorer',
        investigationSystem: 'Migration 15-day Waiting List Investigation System',
        investigationSubtitle: 'Live 30-row paging and wallet address search engine active',
        searchWalletPlaceholder: 'Enter wallet address to search (BW...)',
        approvalDate: 'Approval Date',
        waitingTime: 'Waiting Time',
        migrationStatus: 'Status'
      },
      mining: {
        title: 'Real-time BW Mining Status',
        startMining: 'Start Mining',
        stopMining: 'Stop Mining',
        pauseMining: 'Pause Mining',
        resumeMining: 'Resume Mining',
        miningStatus: 'Mining Status',
        totalSupply: 'BitWish Total Supply (21B)',
        currentIssued: 'Real-time Current BW Issued',
        remainingSupply: 'Real-time BW Remaining Supply',
        issuanceRate: 'Real-time BW Issuance Rate',
        totalBlocks: 'Real-time Generated Blocks',
        walletCount: 'Wallet Creation Count',
        networkStatus: 'Network Connection Status',
        connected: 'Connected',
        disconnected: 'Disconnected',
        lastUpdate: 'Last Update',
        description: 'Check real-time blockchain status',
        realtimeData: 'Real-time blockchain data',
        registeredUsers: 'Registered users',
        refreshStatus: 'Refresh Status',
        miningBonus: 'Mining & Bonus',
        createWallet: 'Create Wallet',
        myWallet: 'My Wallet',
        startMiningTooltip: 'This "Speed Pass" allows instant entry using only 4-6 mnemonic words. If you\'ve cleared your cache or changed devices, please authenticate via "My Wallet" once. The system will automatically re-enable this instant-entry feature for permanent use.'
      },
      walletAuth: {
        title: 'My Wallet Access',
        subtitle: 'Enter seed phrase for security',
        desc: 'Please enter the 24-word seed phrase you backed up.',
        placeholder: 'Enter seed phrase here...',
        verify: 'Open Wallet',
        error: 'Invalid seed phrase.',
        processing: 'Processing...',
        recoveryFailed: 'Wallet recovery failed. Please check network connection.'
      },
      miningAuth: {
        title: 'BitWish Wallet Authentication',
        subtitle: 'Authenticate to access Mining Page',
        inputTitle: 'Enter BitWish Wallet Info',
        inputDesc: 'Enter your BitWish wallet address and password',
        addressLabel: 'BitWish Wallet Address',
        addressPlaceholder: 'Enter BW + 40-digit hex address (Total 42 chars)',
        passwordLabel: 'Password',
        passwordPlaceholder: 'Enter wallet password',
        setSecondPassword: 'Set 2nd Password',
        loginBtn: 'BitWish Wallet Auth',
        loginSuccess: 'Authenticated successfully.',
        loginFail: 'Wallet address or password does not match.',
        noPasswordConfirm: '2nd password is not set.\nWould you like to set it now?'
      },
      mnemonicAuth: {
        title: 'Mnemonic Fragment Security',
        subtitle: 'Security grace period has expired',
        desc: 'Enter the words corresponding to the indices from your 24-word seed.',
        verify: 'Verify Identity',
        error: 'The entered words do not match your mnemonic.',
        wordLabel: 'Word #{index}',
        placeholder: 'Enter word',
        addressLabel: 'Wallet Address Verification',
        addressPlaceholder: 'Enter BW + 40-digit address',
        verifyAddress: 'Verify Address',
        addressSuccess: 'Wallet address verified.',
        addressError: 'Invalid wallet address.',
        backToAddress: 'Back to Address',
        cacheGuide: '⚠️ First access after clearing cache or changing device? Please open your wallet once in the "My Wallet" menu. This will instantly reset your security fingerprint, allowing future entry via this speed pass.'
      },
      secondPassword: {
        title: 'Set BitWish 2nd Password',
        desc: 'Enhance security by setting a BitWish wallet address and a strong password.',
        newPasswordPlaceholder: 'Enter new password',
        confirmPasswordLabel: 'Confirm Password',
        confirmPasswordPlaceholder: 'Re-enter password',
        securityNote: 'Security Note:\n• Password encrypted with PBKDF2 + Salting\n• Enhanced security with 100,000 iterations\n• Password is not stored on server',
        cancel: 'Cancel',
        confirm: 'Confirm',
        success: '2nd password has been set.',
        mismatch: 'Passwords do not match.',
        invalidAddress: 'Invalid wallet address.',
        addressNotFound: 'Wallet info not found. Please create a wallet first.'
      },
      bonus: {
        title: 'Mining Page & Bonus Settings',
        attendance: 'Attendance Bonus',
        referral: 'Referral Bonus',
        partner: 'Partner Registration Bonus',
        profile: 'Profile Settings',
        baseRate: 'Hourly Base Reward Rate',
        dailyMaxRate: 'Daily Max Reward Rate',
        attendanceBonus: 'Attendance Bonus',
        attendanceStatus: 'Attendance Status',
        referralBonus: 'Referral Bonus',
        referralStorage: 'Referral Bonus Storage',
        referralRewardStorage: 'Referral Reward Storage',
        partnerStatus: 'Partner Registration Status',
        registered: 'Registered',
        notRegistered: 'Not Registered',
        walletAddress: 'Certified Wallet Address:',
        walletNote: 'Re-authentication is required when closing and reopening the window.',
        connected: 'Connected',
        disconnected: 'Disconnected',
        lastUpdate: 'Last Update:',
        miningStatusCheck: 'Mining Status Check',
        myWallet: 'My Wallet',
        close: 'Close',
        description: 'You can receive more rewards by setting up attendance bonus, referral bonus, partner registration bonus, etc.',
        miningWaiting: 'Currently Mining Waiting'
      },
      realTimeMining: {
        title: 'Real-time Mining Reward',
        accumulatedReward: 'Real-time Accumulated Reward',
        progressTime: 'Progress Time',
        currentStatus: 'Currently Mining in Progress'
      },
      buttons: {
        start: 'Start Mining',
        stop: 'Stop Mining',
        myWallet: 'My Wallet',
        close: 'Close',
        refresh: 'Refresh Status',
        createWallet: 'Create Wallet',
        miningInProgress: 'Mining in Progress'
      },
      messages: {
        miningStarted: 'Mining has started.',
        miningStopped: 'Mining has stopped.',
        miningPaused: 'Mining has been paused.',
        miningResumed: 'Mining has resumed.',
        walletCreated: 'Wallet has been created.',
        walletVerified: 'Wallet has been verified.',
        attendanceChecked: 'Attendance bonus has been applied.',
        referralBonusApplied: 'Referral bonus has been applied.',
        partnerBonusApplied: 'Partner bonus has been applied.',
        error: 'An error occurred.',
        success: 'Successfully processed.',
        miningNotConnected: 'Mining function not connected.'
      },
      wallet: {
        createTitle: 'Create Wallet',
        createSubtitle: 'BitWish Seed Phrase (24 Words)',
        createDesc: 'Create a fully independent BitWish Network wallet',
        introTitle: 'Start Wallet Creation',
        referralGuideBtn: 'Referral Code Guide',
        referralGuideTooltip: 'To join with a referral code, enter the code in the "Referral Code (Optional)" field and click "Start Wallet Creation" for instant verification. To join without a code, simply click "Start Wallet Creation".',
        introDesc: 'Generate a 24-word seed phrase to create a secure wallet',
        referralInputLabel: 'Referral Code',
        referralInputPlaceholder: 'Referral Code (Optional)',
        createStartBtn: 'Start Wallet Creation',
        seedDisplayTitle: 'Verify Security Words',
        seedDisplayDesc: 'Please save the following 24 words in a safe place.',
        copySeedBtn: 'Copy Seed Phrase',
        nextStepBtn: 'Next Step',
        verificationTitle: 'Verify BitWish Seed Phrase',
        verificationDesc: 'Enter the following 4 words in order to verify wallet security',
        wordLabel: 'Word #',
        wordPlaceholder: 'Enter word',
        completeBtn: 'Complete Verification',
        copySuccess: 'Seed phrase copied to clipboard.',
        createSuccess: 'Wallet creation completed!',
        verifyFail: 'The words you entered do not match. Please check again.',
        limitExceeded: 'Wallet creation limit exceeded.',
        dashboard: {
          title: 'My Wallet',
          statusActive: 'Active',
          logout: {
            title: 'Logout',
            confirm: 'Do you want to logout?'
          },
          copyAddress: 'Copy Address',
          refresh: 'Refresh',
          address: 'Wallet Address',
          tabs: {
            overview: 'Overview',
            history: 'History',
            miningRewards: 'Mining Rewards',
            referralRewards: 'Referral Rewards',
            settings: 'Settings'
          },
          balance: {
            title: 'Balance',
            realTimeReward: 'Real-time Accumulated Reward',
            realTimeDesc: 'This is the "Real-time Total Holdings" representing the "Real-time Accumulated Reward" of mining rewards.',
            available: 'Available Balance',
            availableDesc: 'The Available Balance represents the amount migrated after KYC application and approval, and is the actual tradable amount.'
          },
          referral: {
            title: 'Referral Bonus',
            storage: 'Referral Reward Storage',
            bonusStorage: 'Referral Bonus Storage',
            note: '📌 Migrated to Available Balance 15 days after the referred user passes KYC.',
            myCode: 'Referral Code:'
          },
          actions: {
            receive: 'Receive',
            send: 'Send',
            kycApplyNow: '🛡️ KYC & Mountain Banking',
            otpGuide: 'After setting up OTP, Deposit and Withdraw will be activated. However, transactions are not possible without KYC approval. Please set up OTP after passing KYC.',
            messages: {
              otpRequired: 'Please complete OTP setup first.',
              kycNotPeriod: 'It is not a KYC application period.',
              kycPendingForOtp: 'KYC approval is pending. You can set up Google OTP after your KYC application is approved.',
              kycApprovedCongrats: 'Congratulations on KYC approval. Moving to OTP setup.'
            },
            otpSetup: {
              title: 'OTP Setup',
              scanDesc: 'Scan the QR code in your Google Authenticator app.',
              inputLabel: '6-digit OTP Code',
              confirm: 'Confirm',
              cancel: 'Cancel'
            },
            kycSuccess: 'Congratulations on passing KYC. You can now set up Google OTP.',
            kycDisabled: 'KYC Application (Disabled)',
            startMining: 'Start Mining',
            resetPassword: 'Reset 2nd Password'
          },
          messages: {
            miningNotConnected: 'Mining function not connected.'
          },
          footer: {
            address: 'Wallet Address',
            close: 'Close'
          },
          referralTable: {
            title: '- Subscriber List -',
            header: {
              subscriber: 'Subscriber',
              joinDate: 'Join Date',
              reward1BW: 'Reward(1BW)',
              bonus2Percent: 'Bonus(2%)',
              kycStatus: 'KYC Status'
            },
            noHistory: 'No subscription history found.',
            guide: '💡 When a subscriber joins with your referral code, it will be registered instantly.',
            statusPaid: 'Paid',
            statusUnpaid: 'Unpaid',
            statusApproved: 'Approved',
            statusPending: 'Pending'
          },
          miningTable: {
            title: '- Monthly Mining Settlement history -',
            header: {
              startDate: 'Mining Start Date',
              minedAmount: 'Mined Amount',
              bonus: 'Bonus',
              total: 'Total',
              status: 'Status'
            },
            statusMining: 'Mining',
            statusLocked: 'LOCKED',
            statusUnlocked: 'Unlocked',
            statusWaitingKyc: 'WAITING KYC',
            statusCompleted: 'Mining Ended',
            statusWaiting: 'Waiting',
            noHistory: 'First mining is in progress this month. The first settlement will be safely registered at 23:59:59 on the last day of each month.',
            guide: '📌 Mining rewards are permanently and safely recorded in the ledger immediately for transparency, and are safely closed at the end of each month.'
          }
        },
        p2p: {
          receive: {
            title: 'Receive Tokens',
            addressLabel: 'My Wallet Address (BW)',
            copyBtn: 'Copy Address'
          },
          send: {
            title: 'Send Tokens',
            addressLabel: 'Recipient Address',
            addressPlaceholder: 'Enter recipient\'s BW address',
            amountLabel: 'Transfer Amount',
            amountPlaceholder: '0.00',
            otpLabel: 'Google OTP 6-digits',
            otpPlaceholder: 'Enter OTP',
            feeLabel: 'Network Fee (Fixed)',
            cautionTitle: 'Caution',
            cautionText: '• Transferred coins cannot be cancelled.\n• Please double-check the address.',
            confirmBtn: 'Send',
            cancelBtn: 'Cancel',
            messages: {
              invalidAmount: 'Invalid amount.',
              insufficientBalance: 'Insufficient available balance. (Locked assets excluded)',
              transferReady: 'Amount validated.',
              transferSuccess: 'Transfer completed successfully.',
              transferFailed: 'Transfer failed.'
            }
          }
        }
      },
      attendance: {
        title: 'Attendance Bonus',
        subtitle: 'Set Consecutive Attendance Days',
        status: 'Attendance Status',
        note: 'Attendance Time: 9:00 AM ~ Next Day 8:59:59 AM',
        bonusRate: 'Bonus Rate',
        bonusActive: 'Bonus Active',
        bonusInactive: 'Bonus Inactive',
        weekDays: { sun: 'SUN', mon: 'MON', tue: 'TUE', wed: 'WED', thu: 'THU', fri: 'FRI', sat: 'SAT' },
        timeGuide: 'Attendance Time: 9:00 AM ~ Next Day 8:59:59 AM',
        checkAttendance: 'Check Attendance',
        attendanceComplete: 'Attendance Complete',
        attendancePending: 'Attendance Pending',
        attendanceExpired: 'Attendance Expired',
        monthlyAttendance: 'Monthly Attendance',
        attendanceHistory: 'Attendance History',
        attendanceStats: 'Attendance Stats',
        attendanceRate: 'Attendance Rate',
        consecutiveDays: 'Consecutive Days',
        totalDays: 'Total Days',
        todayAttendance: 'Today Attendance',
        yesterdayAttendance: 'Yesterday Attendance',
        weekAttendance: 'Week Attendance',
        monthAttendance: 'Month Attendance',
        attendanceReward: 'Attendance Reward',
        attendanceBonus: 'Attendance Bonus',
        attendancePoint: 'Attendance Point',
        attendanceLevel: 'Attendance Level',
        attendanceRank: 'Attendance Rank',
        attendanceAchievement: 'Attendance Achievement',
        attendanceBadge: 'Attendance Badge',
        attendanceStreak: 'Attendance Streak',
        attendanceGoal: 'Attendance Goal',
        attendanceChallenge: 'Attendance Challenge',
        attendanceEvent: 'Attendance Event',
        attendanceGift: 'Attendance Gift',
        attendanceSpecial: 'Attendance Special',
        attendancePremium: 'Attendance Premium',
        attendanceVIP: 'Attendance VIP',
        attendanceMaster: 'Attendance Master',
        attendanceLegend: 'Attendance Legend',
        attendanceHero: 'Attendance Hero',
        attendanceChampion: 'Attendance Champion',
        attendanceKing: 'Attendance King',
        attendanceQueen: 'Attendance Queen',
        attendancePrince: 'Attendance Prince',
        attendancePrincess: 'Attendance Princess',
        attendanceDuke: 'Attendance Duke',
        attendanceDuchess: 'Attendance Duchess',
        attendanceEarl: 'Attendance Earl',
        attendanceCountess: 'Attendance Countess',
        attendanceBaron: 'Attendance Baron',
        attendanceBaroness: 'Attendance Baroness',
        attendanceKnight: 'Attendance Knight',
        attendanceLady: 'Attendance Lady',
        attendanceSquire: 'Attendance Squire',
        attendancePage: 'Attendance Page',
        attendanceNovice: 'Attendance Novice',
        attendanceApprentice: 'Attendance Apprentice',
        attendanceJourneyman: 'Attendance Journeyman',
        attendanceExpert: 'Attendance Expert',
        attendanceGrandmaster: 'Attendance Grandmaster',
        attendanceMyth: 'Attendance Myth',
        attendanceLegendary: 'Attendance Legendary',
        attendanceEpic: 'Attendance Epic',
        attendanceRare: 'Attendance Rare',
        attendanceCommon: 'Attendance Common',
        attendanceUncommon: 'Attendance Uncommon',
        attendanceUnique: 'Attendance Unique',
        attendanceDivine: 'Attendance Divine',
        attendanceCelestial: 'Attendance Celestial',
        attendanceEthereal: 'Attendance Ethereal',
        attendanceMystical: 'Attendance Mystical',
        attendanceMagical: 'Attendance Magical',
        attendanceEnchanted: 'Attendance Enchanted',
        attendanceBlessed: 'Attendance Blessed',
        attendanceCursed: 'Attendance Cursed',
        notAvailable: 'Attendance check is not available at this time.',
        alreadyChecked: 'Attendance has already been checked.',
        checked: 'Attendance check completed.',
        error: 'Error occurred during attendance check.',
        reset: 'Attendance bonus has been reset.',
        resetError: 'Error occurred while resetting attendance bonus.',
        noStatus: 'No attendance status found.',
        invalidBonusRate: 'Invalid bonus rate.',
        invalidTotalBonus: 'Invalid total bonus.',
        invalidConsecutiveDays: 'Invalid consecutive days.',
        unitDays: 'Days'
      },
      // 추천 보너스 관련
      referral: {
        existingCode: 'Existing referral code found.',
        codeGenerated: 'Referral code has been generated.',
        codeGenerationError: 'Error occurred while generating referral code.',
        invalidCode: 'Invalid referral code.',
        cannotReferSelf: 'Cannot refer yourself.',
        joinSuccess: 'Successfully joined with referral code.',
        joinError: 'Error occurred while joining with referral code.',
        noBonusToClaim: 'No bonus to claim.',
        bonusClaimed: 'Referral bonus has been claimed.',
        claimError: 'Error occurred while claiming referral bonus.',
        // Referral Bonus Modal
        modal: {
          title: 'Invite Friends & Earn BW',
          subtitle: 'Share your code and earn 10% bonus for every friend who joins',
          myCode: 'My Referral Code',
          copyCode: 'Copy Code',
          copied: 'Copied!',
          issueCode: 'Issue Referral Code',
          shareVia: 'Share via',
          stats: {
            invited: 'Friends Invited',
            bonusRate: 'Bonus Rate',
            people: 'People'
          },
          social: {
            kakao: 'KakaoTalk',
            telegram: 'Telegram',
            twitter: 'X (Twitter)',
            facebook: 'Facebook',
            email: 'Email'
          },
          shareMessage: 'Join BitWish Network with my referral code: {code} and start mining BW together!',
          close: 'Close'
        },
        noStatus: 'No referral status found.',
        invalidBonusRate: 'Invalid bonus rate.',
        invalidTotalBonus: 'Invalid total bonus.',
        invalidRewardAmount: 'Invalid reward amount.',
        reset: 'Referral bonus has been reset.',
        resetError: 'Error occurred while resetting referral bonus.'
      },
      // Ranking Related
      ranking: {
        title: 'BW Real-time Ranking Board',
        subtitle: 'Real-time mining rankings of users across the BitWish Network',
        rank: 'Rank',
        address: 'Wallet Address',
        amount: 'Total Amount',
        searchPlaceholder: 'Enter wallet address to search rank',
        myRankTitle: 'My Ranking Info',
        notRanked: 'Out of Rank',
        loading: 'Syncing ranking data...',
        noData: 'No data found.',
        top10Title: 'TOP 10 Premium Rankers',
        globalSearch: 'Global User Rank Search',
        kycApproved: 'KYC Approved',
        kycWaiting: 'WAITING KYC',
        kycNotApplied: 'Not Applied'
      },
      // 가맹점 보너스 관련
      partner: {
        alreadyRegistered: 'Already registered as partner.',
        duplicateLicense: 'Duplicate business license number.',
        registrationSubmitted: 'Partner registration has been submitted.',
        registrationError: 'Error occurred during partner registration.',
        recordNotFound: 'Partner record not found.',
        approved: 'Partner has been approved.',
        rejected: 'Partner has been rejected.',
        approvalError: 'Error occurred during partner approval.',
        noStatus: 'No partner status found.',
        notApproved: 'Partner not approved.',
        invalidBonusRate: 'Invalid bonus rate.',
        invalidTotalBonus: 'Invalid total bonus.',
        reset: 'Partner bonus has been reset.',
        resetError: 'Error occurred while resetting partner bonus.',
        cannotCancel: 'Cannot cancel partner registration.',
        cancelled: 'Partner registration has been cancelled.',
        cancelError: 'Error occurred while cancelling partner registration.'
      }
    });

    // 일본어 데이터
    this.languageData.set('ja', {
      roadmap: {
        mainTitle: 'BW グローバルマイルストーン＆ロードマップ',
        subTitle: 'BitWish Networkが築く高精度永久マイニングエコシステムの軌跡',
        hoverGuide: '💡 タイトルにマウスを合わせると、詳細な仕様書が表示されます。',
        step1: {
          title: '1. ベータテスト公式ローンチ',
          date: '2026年7月1日 開始',
          desc: '会員2万人突破および約1年間のメインネット動作安定化を目指した試験的なマイニング場が本格始動します。',
          tooltipTitle: 'BW High-Precision Perpetual Mining',
          tooltipSubtitle: '「50桁浮動小数点演算の精度が、BWネットワークの完全なセキュリティを構築します」',
          tooltipContent: 'BitWishNetworkは、従来のPoWの限界を超えた「50桁浮動小数点演算技術」を導入しました。この高度な演算システムは、単純なハッシュ反復処理を超え、複雑かつ精密なデータ検証を実行することで、ネットワークのセキュリティレベルを飛躍的に向上させました。本システムは、高度な演算の最適化を維持するため、「常時稼働（Always-On）プロトコル」を採用しています。精密演算のフローが途切れないことで初めて最大の効率と安全性が確保されるため、マイニング開始後の安定したネットワーク参加をサポートします。BW独自の精密演算エコシステムで、真の価値創出をご体験ください。'
        },
        step2: {
          title: '2. クローズドメインネット試験運用',
          date: '2027年 第3〜4四半期 予定',
          desc: '外部攻撃を完全に遮断し、初期資産を保護するための隔離型メインネットを稼働します。この期間中、KYC承認済みの実ユーザーによるアセットの模擬移行検証が行われます。'
        },
        step3: {
          title: '3. グローバル決済加盟店の誘致',
          date: '2027年 第3四半期 開始',
          desc: '実生活で決済可能な加盟店やDApp連携ハブを大幅に開拓します。加盟店とのデータ連携により、マイニングエンジンと連携した決済ボーナスを実装し、実質的な実用性を高めます。'
        },
        step4: {
          title: '4. 第1次公式技術白書の公開',
          date: '2027年 第3四半期 発表予定',
          desc: '50桁高精度浮動小数点演算による暗号論理と、独自のハイブリッドMongoDB格納アルゴリズムの最終技術規約を公表します。'
        },
        step5: {
          title: '5. ブロック半減期の適用と流通政策声明',
          date: '2027年 第4四半期 始动',
          desc: '流通量の過剰な膨張を防ぎインフレを抑えるため、新規採掘量が初めて自動的に減少する最初の半減期システムを適用します。'
        },
        step6: {
          title: '6. 第2次総合白書およびオープンメインネット宣言',
          date: '2028年 第2〜3四半期 予定',
          desc: '異種チェーンとのシームレスなマルチチェーン資産移行プロトコルを提供し、グローバル取引所への上場および独立した金融エコシステムの完成を導きます。'
        }
      },
      navigation: {
        home: 'ホーム',
        mainnet: 'BWメインネット',
        explorer: 'BWブロックエクスプローラー',
        community: 'BWコミュニティ',
        rankingBoard: 'BWランキング掲示板',
        whitepaper: 'BWホワイトペーパー',
        roadmap: 'BWロードマップ',
        node: 'BWノード',
        wallet: 'ウォレット',
        language: '言語',
        theme: 'テーマ'
      },
      // KYC関連
      kyc: {
        verification_title: '本人認証 (KYC)',
        upload_instruction: '身分証明書の正面写真をアップロードしてください',
        full_name_label: '氏名',
        full_name_placeholder: '実名を入力してください',
        country_label: '国',
        country_placeholder: '国を入力してください',
        phone_label: '連絡先',
        phone_placeholder: '例) 010-1234-5678',
        address_label: '居住地住所',
        city_placeholder: '都市',
        road_address_placeholder: '道路名住所',
        detail_address_placeholder: '詳細住所',
        id_upload_label: '身分증イメージアップロード',
        terms_verify: 'ブロックチェーン移行のための情報提供に同意します。',
        cancel_btn: 'キャンセル',
        submit_btn: '承認申請する',
        submission_success: 'KYC申請が完了しました。管理者審査後に承認されます。',
        submission_failed: '申請中にエラーが発生しました。もう一度お試しください。',
        submitting: '処理中...',
        required_fields_error: 'すべてのフィールドを入力し、規約に同意してください。',
        lockdown_title: 'KYC申請期間ではありません',
        lockdown_message: '現在、KYC申請期間ではありません。KYC申請の進捗は通知でお知らせします。',
        lockdown_close_btn: '確認',
        review_list_title: 'KYC審査待機リスト',
        approve_action: '承認 (APPROVE)',
        reject_action: '却下 (REJECT)',
        rejection_reason_title: '却下理由入力',
        rejection_placeholder: 'ユーザーに伝達される却下理由を入力してください',
        process_success: '審査処理が完了しました。',
        input_rejection_reason: '却下理由を入力してください。',
        notice_title: '🛡️ KYC公式告知および申請案内',
        notice_content: 'BitWish Networkメインネット統合構築のためのKYC書類受付を実施しています。以下のフォームに従って実名と身分証明書情報を正確に入力してください。'
      },
      // エクスプローラー関連
      explorer: {
        title: 'BW ブロックエクスプローラー',
        searchPlaceholder: 'ウォレットアドレス / トランザクションハッシュで検索',
        searchBtn: '検索',
        syncing: '現在ネットワークデータを同期中です。ブロックリストが表示された後、再度検索してください。',
        searchResultFound: 'が現在の生成ブロックリストに存在します。',
        searchResultNotFound: '現在のネットワークリストで該当データを見つけることができません。',
        invalidQuery: '無効な検索クエリです。正しいBWアドレスまたは64桁のハッシュを入力してください。',
        latestHeight: '最新ブロックの高さ',
        avgBlockTime: '平均ブロック時間',
        network: 'ネットワーク',
        latestBlocks: '最新生成ブロック',
        height: '高さ',
        hash: 'ハッシュ',
        miner: 'マイナー',
        timestamp: 'タイムスタンプ',
        loading: 'データ読み込み中...',
        unknown: '不明',
        totalCirculating: 'BWコイン総発行量',
        foundationAllocation: '財団/運営チーム割当量',
        ecosystemAllocation: 'エコシステム割当量 (80%)',
        minerAllocation: '個人マイナー割当量 (65%)',
        partnerAllocation: 'パートナー/加盟店/事業者割当量 (15%)',
        createdWallets: 'ウォレット作成数',
        ecosystemFundTitle: 'ネットワークエコシステム累積基金',
        txFees: '取引手数料',
        blockFees: 'ブロック生成手数料',
        totalFees: '累積基金合計',
        latestOperations: 'リアルタイムネットワーク活動 (Operations)',
        viewAll: 'すべて見る',
        opAdminFundTx: '🛡️ 管理者のマルチシグによりファンド送金が完了',
        opKycBotTx: '👤 無人ボットが新規KYCユーザーにコインを入金',
        opBurnEvent: '🔥 ネットワークエコシステム維持のための手数料自動焼却',
        latestTransactions: 'バンキング送金履歴',
        txFrom: '出金',
        txTo: '入金',
        txAmount: '送金額',
        txFee: '手数料',
        txDetail: '詳細を閉じる',
        txShowDetail: '詳細（ハッシュ）を見る',
        txCoinbase: 'システム基盤 (ジェネシス)',
        transfer: '転送',
        assetAllocation: '資産配分規定 (100%)',
        minerPayoutStatus: '個人マイナーBW支給現況',
        migrationWaitingList: '最近のマイグレーション待機リスト',
        transferDone: '転送完了',
        done: '完了',
        waiting: '待機',
        bankingHistory: 'リアルタイム銀行振込履歴',
        txType: '取引タイプ',
        noBankingHistory: '最近の銀行取引履歴はありません。',
        backToMain: 'メインエクスプローラーに戻る',
        investigationSystem: 'マイグレーション15日待機者全数調査システム',
        investigationSubtitle: 'リアルタイム30行ページングおよびウォレットアドレス全数検索エンジン稼働中',
        searchWalletPlaceholder: '検索するウォレットアドレスを入力してください (BW...)',
        approvalDate: '精算確定日',
        waitingTime: '転送待機時間',
        migrationStatus: 'マイグレーション状態'
      },
      mining: {
        title: 'リアルタイムBWマイニング状況',
        startMining: 'マイニング開始',
        stopMining: 'マイニング停止',
        pauseMining: 'マイニング一時停止',
        resumeMining: 'マイニング再開',
        miningStatus: 'マイニング状況',
        totalSupply: 'BitWish総供給量（210億個）',
        currentIssued: 'リアルタイム現在BW発行量',
        remainingSupply: 'リアルタイムBW残り発行量',
        issuanceRate: 'リアルタイムBW発行率',
        totalBlocks: 'リアルタイム生成ブロック',
        walletCount: 'ウォレット作成数',
        networkStatus: 'ネットワーク接続状況',
        connected: '接続済み',
        disconnected: '切断済み',
        lastUpdate: '最終更新',
        description: 'リアルタイムブロックチェーン状況を確認してください',
        realtimeData: 'リアルタイムブロックチェーンデータ',
        registeredUsers: '登録ユーザー',
        refreshStatus: '状況更新',
        miningBonus: 'マイニング＆ボーナス',
        createWallet: 'ウォレット作成',
        myWallet: 'マイウォレット',
        startMiningTooltip: 'この「スピードパス」は、ニーモニック4〜6単語だけで採굴場に即時入場できるシステムです。キャッシュ削除や機体変更時には、「マイウォレット」で一度認証を行ってください。自動的にセキュリティが設定され、以降は単語入力だけで永久に即時入場が可能になります。'
      },
      walletAuth: {
        title: 'マイウォレットアクセス',
        subtitle: 'セキュリティのためシードフレーズを入力してください',
        desc: 'ウォレット作成時にバックアップした24単語のシードフレーズを入力してください。',
        placeholder: 'ここにシードフレーズを入力...',
        verify: 'ウォレットを開く',
        error: 'シードフレーズが無効です。',
        processing: '処理中...',
        recoveryFailed: 'ウォレットの復元に失敗しました。通信状態を確認してください。'
      },
      miningAuth: {
        title: 'BitWishウォレット認証',
        subtitle: 'マイニングページへのアクセスのために認証してください',
        inputTitle: 'BitWishウォレット情報入力',
        inputDesc: 'BitWishウォレットアドレスとパスワードを入力してください',
        addressLabel: 'BitWishウォレットアドレス',
        addressPlaceholder: 'BW + 40桁の16進数アドレスを入力 (計42桁)',
        passwordLabel: 'パスワード',
        passwordPlaceholder: 'ウォレットパスワードを入力',
        setSecondPassword: '2次パスワード設定',
        loginBtn: 'BitWishウォレット認証',
        loginSuccess: '認証されました。',
        loginFail: 'ウォレットアドレスまたはパスワードが一致しません。'
      },
      secondPassword: {
        title: 'BitWish 2次パスワード設定',
        desc: 'BitWishウォレットアドレスと強力なパスワードを設定してセキュリティを強化しましょう。',
        newPasswordPlaceholder: '新しいパスワードを入力',
        confirmPasswordLabel: 'パスワード確認',
        confirmPasswordPlaceholder: 'パスワードを再入力',
        securityNote: 'セキュリティ案内:\n• パスワードはPBKDF2 + ソルティングで暗号化されます\n• 100,000回の反復ハッシュでセキュリティを強化\n• パスワードはサーバーに保存されません',
        cancel: 'キャンセル',
        confirm: '確認',
        success: '2次パスワードが設定されました。',
        mismatch: 'パスワードが一致しません。',
        invalidAddress: '無効なウォレットアドレスです。',
        addressNotFound: 'ウォレット情報が見つかりません。先にウォレットを作成してください。'
      },
      bonus: {
        title: 'マイニングページ＆ボーナス設定',
        attendance: '出席ボーナス',
        referral: '紹介ボーナス',
        partner: 'パートナー登録ボーナス',
        profile: 'プロフィール設定',
        baseRate: '時間当たり基本報酬率',
        dailyMaxRate: '日次最大報酬率',
        attendanceBonus: '出席ボーナス',
        attendanceStatus: '出席状況',
        referralBonus: '紹介ボーナス',
        referralStorage: '紹介ボーナス保管庫',
        referralRewardStorage: '紹介報酬保管庫',
        partnerStatus: 'パートナー登録状況',
        registered: '登録済み',
        notRegistered: '未登録',
        walletAddress: '認証済みウォレットアドレス:',
        walletNote: 'ウィンドウを閉じて再度開く場合は再認証が必要です。',
        connected: '接続済み',
        disconnected: '切断済み',
        lastUpdate: '最終更新:',
        miningStatusCheck: 'マイニング状況確認',
        myWallet: 'マイウォレット',
        close: '閉じる',
        description: '出席ボーナス、紹介ボーナス、パートナー登録ボーナスなどを設定すると、より多くの報酬を受け取ることができます。',
        miningWaiting: '現在マイニング待機中'
      },
      realTimeMining: {
        title: 'リアルタイムマイニング報酬',
        accumulatedReward: 'リアルタイム累積報酬',
        progressTime: '進行時間',
        currentStatus: '現在マイニング進行中'
      },
      buttons: {
        start: 'マイニング開始',
        stop: 'マイニング停止',
        myWallet: 'マイウォレット',
        close: '閉じる',
        refresh: '状況更新',
        createWallet: 'ウォレット作成',
        miningInProgress: 'マイニング進行中'
      },
      messages: {
        miningStarted: 'マイニングが開始されました。',
        miningStopped: 'マイニングが停止されました。',
        miningPaused: 'マイニングが一時停止されました。',
        miningResumed: 'マイニングが再開されました。',
        walletCreated: 'ウォレットが作成されました。',
        walletVerified: 'ウォレットが認証されました。',
        attendanceChecked: '出席ボーナスが適用されました。',
        referralBonusApplied: '紹介ボーナスが適用されました。',
        partnerBonusApplied: 'パートナーボーナスが適用されました。',
        error: 'エラーが発生しました。',
        success: '正常に処理されました。',
        miningNotConnected: 'マイニング機能が接続されていません。'
      },
      wallet: {
        createTitle: 'ウォレット作成',
        createSubtitle: 'BitWishシードフレーズ（24語）',
        createDesc: '完全な独立性を持つBitWish Networkウォレットを作成してください',
        introTitle: 'ウォレット作成開始',
        referralGuideBtn: '紹介コード登録案内',
        referralGuideTooltip: '紹介コードで参加するには、「紹介コード（オプション）」入力欄にコードを入力し、「ウォレット作成開始」ボタンをクリックすると即座に認証されます。コードなしで参加する場合は、そのままボタンをクリックしてください。',
        introDesc: '24語のシードフレーズを生成して安全なウォレットを作成します',
        referralInputLabel: '紹介コード',
        referralInputPlaceholder: '紹介コード（オプション）',
        createStartBtn: 'ウォレット作成開始',
        seedDisplayTitle: 'セキュリティ単語確認',
        seedDisplayDesc: '次の24語を安全な場所に保存してください。',
        copySeedBtn: 'シードフレーズをコピー',
        nextStepBtn: '次のステップ',
        verificationTitle: 'BitWishシードフレーズ検証',
        verificationDesc: '次の4つの単語を順番に入力してウォレットのセキュリティを確認してください',
        wordLabel: '番目の単語',
        wordPlaceholder: '単語を入力',
        completeBtn: '検証完了',
        copySuccess: 'シードフレーズがコピーされました。',
        createSuccess: 'ウォレット作成が完了しました！',
        verifyFail: '入力した単語が一致しません。もう一度確認してください。',
        limitExceeded: 'ウォレット作成制限を超えました。',
        dashboard: {
          title: '私のウォレット',
          statusActive: 'アクティブ',
          logout: {
            title: 'ログアウト',
            confirm: 'ログアウトしますか？'
          },
          copyAddress: 'アドレスをコピー',
          tabs: {
            overview: '概要',
            history: '取引履歴',
            miningRewards: 'マイニング報酬履歴',
            referralRewards: '紹介ボーナス履歴',
            settings: '設定'
          },
          balance: {
            title: '残高',
            realTimeReward: 'リアルタイム累積報酬',
            realTimeDesc: 'マイニング報酬の「リアルタイム累積報酬」を表す「リアルタイム総保有量」です。',
            available: '利用可能額',
            availableDesc: '利用可能額は、KYC申請および承認後に移行された金額であり、実際に取引可能な金額です。'
          },
          referral: {
            title: '紹介ボーナス',
            storage: '紹介報酬保管庫',
            bonusStorage: '紹介ボーナス報酬保管庫',
            note: '📌 紹介者がKYCを通過してから15日後に利用可能額に移行されます。',
            myCode: '紹介コード:'
          },
          actions: {
            receive: '受け取る',
            send: '送る',
            kycApplyNow: '🛡️ KYC認証とマウンテンバンキング申請',
            otpGuide: 'OTP設定を完了すると、送金受け取りと送金が有効になります。ただし、KYC認証が完了していないと取引はできません。KYC通過後にOTP設定を行ってください。',
            messages: {
              otpRequired: 'まずOTP設定を完了してください。',
              kycNotPeriod: 'KYC申請期間ではありません。',
              kycPendingForOtp: '現在KYC承認前です。KYC申請および承認完了後にGoogle OTPを設定できます。',
              kycApprovedCongrats: 'KYC承認おめでとうございます。OTP設定に移動します。'
            },
            otpSetup: {
              title: 'OTP 設定',
              scanDesc: 'Google AuthenticatorアプリでQRコードをスキャンしてください。',
              inputLabel: 'OTP 6桁のコード',
              confirm: '確認',
              cancel: 'キャンセル'
            },
            kycDisabled: 'KYC申請 (無効)',
            startMining: 'マイニング開始',
            resetPassword: '2次パスワード初期化'
          },
          footer: {
            address: 'ウォレットアドレス',
            close: '閉じる'
          },
          referralTable: {
            title: '- 加入者リスト -',
            header: {
              subscriber: '加入者',
              joinDate: '加入日',
              reward1BW: '支給報酬(1BW)',
              bonus2Percent: '支給ボーナス(2%)',
              kycStatus: 'KYC状況'
            },
            noHistory: '加入履歴がありません。',
            guide: '💡 ご自身の紹介コードで加入者が発生すると、即座に履歴に登録されます。',
            statusPaid: '支給',
            statusUnpaid: '未支給',
            statusApproved: '承認',
            statusPending: '未承認'
          },
          miningTable: {
            title: '- 月間マイニング精算履歴 -',
            header: {
              startDate: 'マイニング開始日',
              minedAmount: 'マイニング量',
              bonus: 'ボーナス',
              total: '合計',
              status: '状態'
            },
            statusMining: 'マイニング中',
            statusLocked: 'ロック',
            statusUnlocked: 'ロック解除',
            statusWaitingKyc: 'KYC待機',
            statusCompleted: 'マイニング終了',
            statusWaiting: 'マイニング準備中',
            noHistory: '今月初のマイニングが進行中です。毎月末日23:59:59に初の精算帳簿が安全に登録されます。',
            guide: '📌 マイニング報酬は透明性のため、即座に帳簿に安全に永久記録され、毎月末日に安全に締め処理されます。'
          }
        },
        p2p: {
          receive: {
            title: '送金受け取り',
            addressLabel: '私のウォレットアドレス (BW)',
            copyBtn: 'アドレスをコピー'
          },
          send: {
            title: '送金する',
            addressLabel: '受取人アドレス',
            addressPlaceholder: '相手のBWアドレスを入力してください',
            amountLabel: '送金金額',
            amountPlaceholder: '0.00',
            otpLabel: 'Google OTP 6桁',
            otpPlaceholder: 'OTPを入力してください',
            feeLabel: 'ネットワーク手数料 (固定)',
            cautionTitle: '注意事項',
            cautionText: '• 送金されたコインはキャンセルできません。\n• アドレスを必ずもう一度確認してください。',
            confirmBtn: '送金する',
            cancelBtn: 'キャンセル',
            messages: {
              invalidAmount: '無効な金額です',
              insufficientBalance: '使用可能残高が不足しています。（待機中の資産を除く）',
              transferReady: '送金可能金額の確認完了',
              transferSuccess: '送金が完了しました。',
              transferFailed: '送金に失敗しました。'
            }
          }
        }
      },
      // 출석 보너스 관련
      attendance: {
        title: '出席ボーナス',
        subtitle: '連続出席日数の設定',
        status: '出席状況',
        note: '出席可能時間: 午前9時 ~ 翌日午前8時59分59秒',
        bonusRate: 'ボーナス率',
        bonusActive: 'ボーナス有効',
        bonusInactive: 'ボーナス無効',
        weekDays: { sun: '日', mon: '月', tue: '火', wed: '水', thu: '木', fri: '金', sat: '土' },
        timeGuide: '出席可能時間: 午前9時 ~ 翌日午前8時59分59秒',
        checkAttendance: '出席チェック',
        attendanceComplete: '出席完了',
        attendancePending: '出席待機',
        attendanceExpired: '出席機会喪失',
        monthlyAttendance: '月間出席',
        attendanceHistory: '出席履歴',
        attendanceStats: '出席統計',
        attendanceRate: '出席率',
        consecutiveDays: '連続出席日',
        totalDays: '総出席日',
        todayAttendance: '今日の出席',
        yesterdayAttendance: '昨日の出席',
        weekAttendance: '週間出席',
        monthAttendance: '月間出席',
        attendanceReward: '出席報酬',
        attendanceBonus: '出席ボーナス',
        attendancePoint: '出席ポイント',
        attendanceLevel: '出席レベル',
        attendanceRank: '出席順位',
        attendanceAchievement: '出席達成',
        attendanceBadge: '出席バッジ',
        attendanceStreak: '出席ストリーク',
        attendanceGoal: '出席目標',
        attendanceChallenge: '出席チャレンジ',
        attendanceEvent: '出席イベント',
        attendanceGift: '出席ギフト',
        attendanceSpecial: '出席スペシャル',
        attendancePremium: '出席プレミアム',
        attendanceVIP: '出席VIP',
        attendanceMaster: '出席マスター',
        attendanceLegend: '出席レジェンド',
        attendanceHero: '出席ヒーロー',
        attendanceChampion: '出席チャンピオン',
        attendanceKing: '出席キング',
        attendanceQueen: '出席クイーン',
        attendancePrince: '出席プリンス',
        attendancePrincess: '出席プリンセス',
        attendanceDuke: '出席デューク',
        attendanceDuchess: '出席ダッチェス',
        attendanceEarl: '出席アール',
        attendanceCountess: '出席カウンテス',
        attendanceBaron: '出席バロン',
        attendanceBaroness: '出席バロネス',
        attendanceKnight: '出席ナイト',
        attendanceLady: '出席レディ',
        attendanceSquire: '出席スクワイア',
        attendancePage: '出席ページ',
        attendanceNovice: '出席ノービス',
        attendanceApprentice: '出席アプレンティス',
        attendanceJourneyman: '出席ジャーニーマン',
        attendanceExpert: '出席エキスパート',
        attendanceGrandmaster: '出席グランドマスター',
        attendanceMyth: '出席ミス',
        attendanceLegendary: '出席レジェンダリー',
        attendanceEpic: '出席エピック',
        attendanceRare: '出席レア',
        attendanceCommon: '出席コモン',
        attendanceUncommon: '出席アンコモン',
        attendanceUnique: '出席ユニーク',
        attendanceDivine: '出席ディバイン',
        attendanceCelestial: '出席セレスティアル',
        attendanceEthereal: '出席イーサリアル',
        attendanceMystical: '出席ミスティカル',
        attendanceMagical: '出席マジカル',
        attendanceEnchanted: '出席エンチャンテッド',
        attendanceBlessed: '出席ブレスト',
        attendanceCursed: '出席カースド',
        notAvailable: '出席チェック可能な時間ではありません。',
        alreadyChecked: 'すでに出席チェックを完了しました。',
        checked: '出席チェックが完了しました。',
        error: '出席チェック中にエラーが発生しました。',
        reset: '出席ボーナスがリセットされました。',
        resetError: '出席ボーナスリセット中にエラーが発生しました。',
        noStatus: '出席状態がありません。',
        invalidBonusRate: '無効なボーナス率です。',
        invalidTotalBonus: '無効な総ボーナスです。',
        invalidConsecutiveDays: '無効な連続出席日数です。',
        unitDays: '日'
      },
      // 추천 보너스 관련
      referral: {
        existingCode: '既存の紹介コードがあります。',
        codeGenerated: '紹介コードが生成されました。',
        codeGenerationError: '紹介コード生成中にエラーが発生しました。',
        invalidCode: '無効な紹介コードです。',
        cannotReferSelf: '自分自身を紹介することはできません。',
        joinSuccess: '紹介コードでの参加が完了しました。',
        joinError: '紹介コード参加中にエラーが発生しました。',
        noBonusToClaim: '受け取るボーナスがありません。',
        bonusClaimed: '紹介ボーナスが受け取られました。',
        claimError: '紹介ボーナス受け取り中にエラーが発生しました。',
        // Referral Bonus Modal
        modal: {
          title: '友達を招待してBWを稼ぐ',
          subtitle: '紹介コードを共有し、友達が参加するたびに10%のボーナスを獲得',
          myCode: '私の紹介コード',
          copyCode: 'コードをコピー',
          copied: 'コピー完了！',
          issueCode: '紹介コード発行',
          shareVia: '共有する',
          stats: {
            invited: '招待した友達',
            bonusRate: 'ボーナス率',
            people: '人'
          },
          social: {
            kakao: 'カカオトーク',
            telegram: 'Telegram',
            twitter: 'X (Twitter)',
            facebook: 'Facebook',
            email: '電子メール'
          },
          shareMessage: '私の紹介コード {code} でBitWish Networkに参加し、一緒にBWをマイニングしましょう！',
          close: '閉じる'
        },
        noStatus: '紹介状態がありません。',
        invalidBonusRate: '無効なボーナス率です。',
        invalidTotalBonus: '無効な総ボーナスです。',
        invalidRewardAmount: '無効な報酬金額です。',
        reset: '紹介ボーナスがリセットされました。',
        resetError: '紹介ボーナスリセット中にエラーが発生しました。'
      },
      // 랭킹 관련 (일본어)
      ranking: {
        title: 'BWリアルタイムランキング掲示板',
        subtitle: 'BitWish Network全ユーザーのリアルタイム採掘ランキング',
        rank: '順位',
        address: 'ウォレットアドレス',
        amount: '総採掘量',
        searchPlaceholder: 'ウォレットアドレスを入力して順位を検索',
        myRankTitle: 'マイランキング情報',
        notRanked: '圏外',
        loading: 'ランキングデータを同期中...',
        noData: '데이터가 없습니다.',
        top10Title: 'TOP 10 プレミアムランカー',
        globalSearch: '全ユーザー順位検索',
        kycApproved: 'KYC 承認',
        kycWaiting: 'KYC 待機',
        kycNotApplied: '未認証',
        lastSync: '最終同期'
      },
      // 가맹점 보너스 관련
      partner: {
        alreadyRegistered: '既にパートナーとして登録されています。',
        duplicateLicense: '重複した事業者登録番号です。',
        registrationSubmitted: 'パートナー登録申請が提出されました。',
        registrationError: 'パートナー登録中にエラーが発生しました。',
        recordNotFound: 'パートナー記録が見つかりません。',
        approved: 'パートナーが承認されました。',
        rejected: 'パートナーが拒否されました。',
        approvalError: 'パートナー承認処理中にエラーが発生しました。',
        noStatus: 'パートナー状態がありません。',
        notApproved: 'パートナーが承認されていません。',
        invalidBonusRate: '無効なボーナス率です。',
        invalidTotalBonus: '無効な総ボーナスです。',
        reset: 'パートナーボーナスがリセットされました。',
        resetError: 'パートナーボーナスリセット中にエラーが発生しました。',
        cannotCancel: 'パートナー登録をキャンセルできません。',
        cancelled: 'パートナー登録がキャンセルされました。',
        cancelError: 'パートナー登録キャンセル中にエラーが発生しました。'
      },
      mnemonicAuth: {
        title: 'ニーモニック・フラグメント認証',
        subtitle: 'セキュリティ猶予期限が切れました',
        desc: '24語のシードフレーズの中から、指定された番号の単語を入力してください。',
        verify: '本人確認完了',
        error: '入力された単語がニーモニックと一致しません。',
        wordLabel: '{index}番目の単語:',
        placeholder: '単語を入力してください',
        addressLabel: 'ウォレットアドレス確認',
        addressPlaceholder: 'BW + 40桁のアドレスを入力してください',
        verifyAddress: 'アドレス確認',
        addressSuccess: 'ウォレットアドレスが確認されました。',
        addressError: '無効なウォレットアドレスです。',
        backToAddress: 'アドレス再入力',
        cacheGuide: '⚠️ キャッシュ削除または機体変更後の初回アクセスですか？「マイウォレット」メニューで一度だけ認証を行ってください。自動的にセキュリティ設定が復旧され、以降は単語入力だけで即時入場が可能になります。'
      }
    });

    // 중국어 데이터
    this.languageData.set('zh', {
      roadmap: {
        mainTitle: 'BW 全球里程碑与路线图',
        subTitle: 'BitWish Network 高精度永久挖矿金融生态圈建设历程',
        hoverGuide: '💡 将鼠标悬停在标题上即可查看详细的技术说明。',
        step1: {
          title: '1. 官方测试版隆重推出',
          date: '2026年7月1日 启动',
          desc: '试运行挖矿场将全面启动，目标是吸引 2 万名注册用户并在大约一年的测试期内实现主网系统的高可用与稳定性。',
          tooltipTitle: 'BW High-Precision Perpetual Mining',
          tooltipSubtitle: '“50位浮动小数点计算的精密性，构筑了 BW 网络完美的安全屏障。”',
          tooltipContent: 'BitWishNetwork 引入了超越传统 PoW 局限性的“50位高精度浮动点数计算技术”。该先进计算架构超越了单一的哈希碰撞，通过进行极其复杂、精密的区块校验，大幅提高了底层网络的安全性。为实现高密度计算的最优性能，系统引入了“常时启动(Always-On)协议”。由于高精度计算的连续性是保障系统效率与安全的底层基石，我们将全力支持用户启动挖矿后无间断、稳定地接入网络。欢迎体验 BW 专有的精密计算生态，发现真正的财富价值。'
        },
        step2: {
          title: '2. 封闭式主网试运行',
          date: '预计 2027年 第3~4季度',
          desc: '为了拦截一切外部潜在风险并安全存储初始代币资产，我们将推出封闭式创世主网。在此阶段，通过 KYC 认证用户的测试资产迁移与离线出块审计将并行推进。'
        },
        step3: {
          title: '3. 开启全球基础设施合作招商',
          date: '2027年 第3季度 启动',
          desc: '致力于构建广泛的线下商户零售及 DApp 分布式应用网络。商户支付场景接入后，交易将深度绑定挖矿引擎，发放专属结算加倍奖励。'
        },
        step4: {
          title: '4. 首次官方技术白皮书公开',
          date: '预计 2027年 第3季度',
          desc: '正式向全球开发者社区及研究机构发布 50位高精度算法的安全计算框架、独立加密密钥生成，以及混合型 MongoDB 混合存储模型的详细标准。'
        },
        step5: {
          title: '5. 部署区块奖励半减机制及流向政策',
          date: '2027年 第4季度 启动',
          desc: '上线防范代币无序扩张与恶性通货膨胀的首期减半惩罚。同时，提供有助于长期价格支撑和稳定流通的精算模型防御政策白皮书。'
        },
        step6: {
          title: '6. 编写第二次白皮书及全面开放主网',
          date: '预计 2028年 第2~3季度',
          desc: '公布异构区块链跨链多签钱包迁移的技术标准，从而全面实现公链对外集成，为上线全球主流交易所和活跃去中心化金融业务做好全方位准备。'
        }
      },
      navigation: {
        home: '首页',
        mainnet: 'BW主网',
        explorer: 'BW区块浏览器',
        community: 'BW社区',
        dashboard: 'BW 排名榜',
        rankingBoard: 'BW 排名榜',
        whitepaper: 'BW白皮书',
        roadmap: 'BW路线图',
        node: 'BW节点',
        wallet: '钱包',
        language: '语言',
        theme: '主题'
      },
      // KYC相关
      kyc: {
        verification_title: '身份认证 (KYC)',
        upload_instruction: '请上传身份证正面照片',
        full_name_label: '姓名',
        full_name_placeholder: '请输入您的真实姓名',
        country_label: '国家',
        country_placeholder: '请输入您的国家',
        phone_label: '联系方式',
        phone_placeholder: '例) 010-1234-5678',
        address_label: '居住地址',
        city_placeholder: '城市',
        road_address_placeholder: '路名地址',
        detail_address_placeholder: '详细地址',
        id_upload_label: '身份证图片上传',
        terms_verify: '我同意为区块链迁移提供相关信息。',
        cancel_btn: '取消',
        submit_btn: '申请批准',
        submission_success: 'KYC申请已完成。管理员审核后将予以批准。',
        submission_failed: '申请过程中发生错误。请重试。',
        submitting: '处理中...',
        required_fields_error: '请填写所有字段并同意条款。',
        lockdown_title: '不是 KYC 申请期',
        lockdown_message: '目前不是 KYC 申请期。KYC 申请进展将通过公告通知。',
        lockdown_close_btn: '确认',
        review_list_title: 'KYC审查待办列表',
        approve_action: '批准 (APPROVE)',
        reject_action: '驳回 (REJECT)',
        rejection_reason_title: '输入驳回原因',
        rejection_placeholder: '请输入发送给用户的驳回原因',
        process_success: '审查处理已完成。',
        input_rejection_reason: '请输入驳回原因。',
        notice_title: '🛡️ KYC官方公告及提交指南',
        notice_content: 'BitWish Network主网整合建设的KYC文件提交正在进行中。请按照以下表格准确输入您的真实姓名和身份证信息。',
        birth_date_label: '出生日期',
        birth_date_placeholder: 'YYYY-MM-DD (例如: 1990-01-01)'
      },
      // 浏览器相关
      explorer: {
        title: 'BW 区块浏览器',
        searchPlaceholder: '通过地址 / 交易哈希搜索',
        searchBtn: '搜索',
        syncing: '当前正在同步网络数据。请在显示区块列表后重新搜索。',
        searchResultFound: '存在于当前生成的区块列表中。',
        searchResultNotFound: '在当前网络列表中找不到该数据。',
        invalidQuery: '无效的搜索查询。请输入有效的 BW 地址或 64 位哈希值。',
        latestHeight: '最新区块高度',
        avgBlockTime: '平均区块时间',
        network: '网络',
        latestBlocks: '最新生成区块',
        height: '高度',
        hash: '哈希',
        miner: '矿工',
        timestamp: '时间戳',
        loading: '数据加载中...',
        unknown: '未知',
        totalCirculating: 'BW币总发行量',
        foundationAllocation: '基金会/运营团队配额',
        ecosystemAllocation: '生态系统配额 (80%)',
        minerAllocation: '个人矿工配额 (65%)',
        partnerAllocation: '合作伙伴/加盟/商家配额 (15%)',
        createdWallets: '钱包创建数',
        ecosystemFundTitle: '网络生态系统累计基金',
        txFees: '交易手续费',
        blockFees: '区块生成手续费',
        totalFees: '累计基金总计',
        latestOperations: '实时网络活动 (Operations)',
        viewAll: '查看全部',
        opAdminFundTx: '🛡️ 管理员多重签名完成基金转账',
        opKycBotTx: '👤 无人机器向新 KYC 用户存入代币',
        opBurnEvent: '🔥 自动销毁手续费以维护网络生态系统',
        latestTransactions: '银行转账记录',
        txFrom: '转出',
        txTo: '转入',
        txAmount: '转账金额',
        txFee: '手续费',
        txDetail: '隐藏详情',
        txShowDetail: '查看详情（哈希）',
        txCoinbase: '系统基础 (创世)',
        transfer: '转账',
        assetAllocation: '资产分配规定 (100%)',
        minerPayoutStatus: '个人矿工BW发放现状',
        migrationWaitingList: '最近迁移等待列表',
        transferDone: '传输完成',
        done: '完成',
        waiting: '等待',
        bankingHistory: '实时银行转账记录',
        txType: '交易类型',
        noBankingHistory: '最近没有银行交易记录。',
        backToMain: '返回主浏览器',
        investigationSystem: '迁移15天等待人员全量调查系统',
        investigationSubtitle: '实时30行分页及钱包地址全量搜索引擎运行中',
        searchWalletPlaceholder: '请输入要搜索的钱包地址 (BW...)',
        approvalDate: '结算确定日期',
        waitingTime: '传输等待时间',
        migrationStatus: '迁移状态'
      },
      mining: {
        title: '实时BW挖矿状态',
        startMining: '开始挖矿',
        stopMining: '停止挖矿',
        pauseMining: '暂停挖矿',
        resumeMining: '恢复挖矿',
        miningStatus: '挖矿状态',
        totalSupply: 'BitWish总供应量（210亿个）',
        currentIssued: '实时当前BW发行量',
        remainingSupply: '实时BW剩余发行量',
        issuanceRate: '实时BW发行率',
        totalBlocks: '实时生成区块',
        walletCount: '钱包创建数量',
        networkStatus: '网络连接状态',
        connected: '已连接',
        disconnected: '已断开',
        lastUpdate: '最后更新',
        description: '请检查实时区块链状态',
        realtimeData: '实时区块链数据',
        registeredUsers: '注册用户',
        refreshStatus: '刷新状态',
        miningBonus: '挖矿和奖励',
        createWallet: '创建钱包',
        myWallet: '我的钱包',
        startMiningTooltip: '此“极速通行证”仅需 4-6 个助记词即可立即进入矿场。若清理了浏览器缓存或更换设备，请通过“我的钱包”验证一次。系统将自动重置安全指纹，之后即可再次使用此按钮实现永久永久的极速入场。'
      },
      walletAuth: {
        title: '我的钱包访问权限',
        subtitle: '为了安全，请输入助记词',
        desc: '请输入创建钱包时备份的24个单词助记词。',
        placeholder: '在此输入助记词...',
        verify: '打开钱包',
        error: '助记词无效。',
        processing: '处理中...',
        recoveryFailed: '钱包恢复失败，请检查网络状态。'
      },
      miningAuth: {
        title: 'BitWish钱包认证',
        subtitle: '请认证以访问挖矿页面',
        inputTitle: '输入BitWish钱包信息',
        inputDesc: '请输入BitWish钱包地址和密码',
        addressLabel: 'BitWish钱包地址',
        addressPlaceholder: '请输入BW + 40位16进制地址 (共42位)',
        passwordLabel: '密码',
        passwordPlaceholder: '请输入钱包密码',
        setSecondPassword: '设置二级密码',
        loginBtn: 'BitWish钱包认证',
        loginSuccess: '认证成功。',
        loginFail: '钱包地址或密码不匹配。'
      },
      secondPassword: {
        title: '设置BitWish二级密码',
        desc: '通过设置BitWish钱包地址和强密码来增强安全性。',
        newPasswordPlaceholder: '请输入新密码',
        confirmPasswordLabel: '确认密码',
        confirmPasswordPlaceholder: '请再次输入密码',
        securityNote: '安全提示:\n• 密码使用PBKDF2 + 加盐加密\n• 通过100,000次迭代哈希增强安全性\n• 密码不存储在服务器上',
        cancel: '取消',
        confirm: '确认',
        success: '二级密码已设置。',
        mismatch: '密码不匹配。',
        invalidAddress: '无效的钱包地址。',
        addressNotFound: '未找到钱包信息。请先创建钱包。'
      },
      bonus: {
        title: '挖矿页面和奖励设置',
        attendance: '出勤奖励',
        referral: '推荐奖励',
        partner: '合作伙伴注册奖励',
        profile: '个人资料设置',
        baseRate: '每小时基础奖励率',
        dailyMaxRate: '每日最大奖励率',
        attendanceBonus: '出勤奖励',
        attendanceStatus: '出勤状态',
        referralBonus: '推荐奖励',
        referralStorage: '推荐奖励存储',
        referralRewardStorage: '推荐奖励存储',
        partnerStatus: '合作伙伴注册状态',
        registered: '已注册',
        notRegistered: '未注册',
        walletAddress: '认证钱包地址:',
        walletNote: '关闭窗口后重新打开需要重新认证。',
        connected: '已连接',
        disconnected: '已断开',
        lastUpdate: '最后更新:',
        miningStatusCheck: '挖矿状态检查',
        myWallet: '我的钱包',
        close: '关闭',
        description: '设置出勤奖励、推荐奖励、合作伙伴注册奖励等可以获得更多奖励。',
        miningWaiting: '当前挖矿等待中'
      },
      realTimeMining: {
        title: '实时挖矿奖励',
        accumulatedReward: '实时累积奖励',
        progressTime: '进行时间',
        currentStatus: '当前挖矿进行中'
      },
      buttons: {
        start: '开始挖矿',
        stop: '停止挖矿',
        myWallet: '我的钱包',
        close: '关闭',
        refresh: '刷新状态',
        createWallet: '创建钱包',
        miningInProgress: '挖矿进行中'
      },
      messages: {
        miningStarted: '挖矿已开始。',
        miningStopped: '挖矿已停止。',
        miningPaused: '挖矿已暂停。',
        miningResumed: '挖矿已恢复。',
        walletCreated: '钱包已创建。',
        walletVerified: '钱包已验证。',
        attendanceChecked: '出勤奖励已应用。',
        referralBonusApplied: '推荐奖励已应用。',
        partnerBonusApplied: '合作伙伴奖励已应用。',
        error: '发生错误。',
        success: '处理成功。'
      },
      wallet: {
        createTitle: '创建钱包',
        createSubtitle: 'BitWish助记词（24个单词）',
        createDesc: '创建一个完全独立的BitWish Network钱包',
        introTitle: '开始创建钱包',
        referralGuideBtn: '推荐码注册指南',
        referralGuideTooltip: '如需使用推荐码注册，请在“推荐码（可选）”字段中输入代码，然后点击“开始创建钱包”按钮即可立即验证。如不使用推荐码，直接点击按钮即可。',
        introDesc: '生成24个单词的助记词以创建安全钱包',
        referralInputLabel: '推荐码',
        referralInputPlaceholder: '推荐码（可选）',
        createStartBtn: '开始创建钱包',
        seedDisplayTitle: '确认安全单词',
        seedDisplayDesc: '请将以下24个单词保存在安全的地方。',
        copySeedBtn: '复制助记词',
        nextStepBtn: '下一步',
        verificationTitle: '验证BitWish助记词',
        verificationDesc: '请按顺序输入以下4个单词以验证钱包安全性',
        wordLabel: '号单词',
        wordPlaceholder: '输入单词',
        completeBtn: '完成验证',
        copySuccess: '助记词已复制。',
        createSuccess: '钱包创建完成！',
        verifyFail: '输入的单词不匹配。请再次检查。',
        dashboard: {
          title: '我的钱包',
          statusActive: '活跃',
          logout: {
            title: '登出',
            confirm: '您要登出吗？'
          },
          copyAddress: '复制地址',
          tabs: {
            overview: '概览',
            history: '交易历史',
            miningRewards: '挖矿奖励历史',
            referralRewards: '推荐奖金历史',
            settings: '设置'
          },
          balance: {
            title: '余额',
            realTimeReward: '实时累计奖励',
            realTimeDesc: '这是代表挖矿奖励“实时累计奖励”的“实时总持有量”。',
            available: '可用金额',
            availableDesc: '可用金额是指KYC申请并批准后迁移的金额，是实际可交易的金额。'
          },
          referral: {
            title: '推荐奖金',
            storage: '推荐奖励保管箱',
            bonusStorage: '推荐奖金奖励保管箱',
            note: '📌 推荐人通过KYC后15天迁移至可用金额。',
            myCode: '推荐码:'
          },
          actions: {
            receive: '接收',
            send: '发送',
            kycApplyNow: '🛡️ KYC认证及山地银行申请',
            otpGuide: '完成OTP设置后，充值和提现功能将被激活。但是，如果KYC认证未通过，则无法进行交易。请在KYC通过后设置OTP。',
            messages: {
              otpRequired: '请先完成OTP设置。',
              kycNotPeriod: '当前不是KYC申请期。',
              kycPendingForOtp: '当前尚未通过KYC认证。请在提交KYC申请并获得批准后设置Google OTP。',
              kycApprovedCongrats: '恭喜通过KYC认证。正在前往OTP设置。'
            },
            otpSetup: {
              title: 'OTP 设置',
              scanDesc: '请使用 Google Authenticator 应用扫描二维码。',
              inputLabel: 'OTP 6位验证码',
              confirm: '确认',
              cancel: '取消'
            },
            kycSuccess: '恭喜通过KYC。现在可以进行谷歌OTP设置。',
            kycDisabled: 'KYC申请 (禁用)',
            startMining: '开始挖矿',
            resetPassword: '重置二级密码'
          },
          messages: {
            miningNotConnected: '挖掘功能未连接。'
          },
          footer: {
            address: '钱包地址',
            close: '关闭'
          },
          referralTable: {
            title: '- 用户列表 -',
            header: {
              subscriber: '用户',
              joinDate: '加入日期',
              reward1BW: '发放奖励(1BW)',
              bonus2Percent: '发放奖金(2%)',
              kycStatus: 'KYC状态'
            },
            noHistory: '没有加入历史。',
            guide: '💡 当有用户通过您的推荐码加入时，会立即注册到列表中。',
            statusPaid: '已发放',
            statusUnpaid: '未发放',
            statusApproved: '已批准',
            statusPending: '待批准'
          },
          miningTable: {
            title: '- 每月挖矿结算历史 -',
            header: {
              startDate: '开始挖矿日期',
              minedAmount: '挖矿量',
              bonus: '奖金',
              total: '合计',
              status: '状态'
            },
            statusMining: '挖矿中',
            statusLocked: '锁定',
            statusUnlocked: '解锁',
            statusWaitingKyc: 'KYC等待',
            statusCompleted: '挖矿结束',
            statusWaiting: '挖矿准备中',
            noHistory: '本月首次挖矿正在进行中。每月最后一天23:59:59将安全注册首次结算账簿。',
            guide: '📌 挖矿奖励为了透明性，会立即安全永久记录在账簿中，并在每月最后一天安全结算处理。'
          }
        },
        p2p: {
          receive: {
            title: '接收代币',
            addressLabel: '我的钱包地址 (BW)',
            copyBtn: '复制地址'
          },
          send: {
            title: '发送代币',
            addressLabel: '收款人地址',
            addressPlaceholder: '请输入接收方的 BW 地址',
            amountLabel: '转账金额',
            amountPlaceholder: '0.00',
            otpLabel: '谷歌 OTP 6位验证码',
            otpPlaceholder: '请输入 OTP',
            feeLabel: '网络手续费 (固定)',
            cautionTitle: '注意事项',
            cautionText: '• 已转出的代币无法撤回。\n• 请务必再次确认地址。',
            confirmBtn: '发送',
            cancelBtn: '取消',
            messages: {
              invalidAmount: '无效金额。',
              insufficientBalance: '可用余额不足。（不包括锁定资产）',
              transferReady: '金额验证通过',
              transferSuccess: '转账已完成。',
              transferFailed: '转账失败。'
            }
          }
        }
      },
      // 출석 보너스 관련
      attendance: {
        title: '出勤奖励',
        subtitle: '连续出勤天数设置',
        status: '出勤状态',
        bonusRate: '奖励比例',
        bonusActive: '奖励激活',
        bonusInactive: '奖励未激活',
        weekDays: { sun: '日', mon: '一', tue: '二', wed: '三', thu: '四', fri: '五', sat: '六' },
        timeGuide: '出勤检查时间: 上午9点 ~ 次日上午8点59分59秒',
        note: '出勤检查时间: 上午9点 ~ 次日上午8点59分59秒',
        checkAttendance: '出勤检查',
        todayAttendance: '今日出勤',
        monthAttendance: '本月出勤',
        notAvailable: '当前时间无法进行出勤检查。',
        alreadyChecked: '已完成出勤检查。',
        checked: '出勤检查已完成。',
        error: '出勤检查过程中发生错误。',
        reset: '出勤奖励已重置。',
        resetError: '出勤奖励重置过程中发生错误。',
        noStatus: '没有出勤状态。',
        invalidBonusRate: '无效的奖励率。',
        invalidTotalBonus: '无效的总奖励。',
        invalidConsecutiveDays: '无效的连续出勤天数。',
        unitDays: '天'
      },
      // 추천 보너스 관련
      referral: {
        existingCode: '已存在推荐代码。',
        codeGenerated: '推荐代码已生成。',
        codeGenerationError: '推荐代码生成过程中发生错误。',
        invalidCode: '无效的推荐代码。',
        cannotReferSelf: '不能推荐自己。',
        joinSuccess: '使用推荐代码加入成功。',
        joinError: '使用推荐代码加入过程中发生错误。',
        noBonusToClaim: '没有可领取的奖励。',
        bonusClaimed: '推荐奖励已领取。',
        claimError: '推荐奖励领取过程中发生错误。',
        // Referral Bonus Modal
        modal: {
          title: '邀请好友赚取BW',
          subtitle: '分享推荐代码，每邀请一位好友加入即可获得10%的奖励',
          myCode: '我的推荐代码',
          copyCode: '复制代码',
          copied: '复制成功！',
          issueCode: '发行推荐代码',
          shareVia: '分享至',
          stats: {
            invited: '邀请的好友',
            bonusRate: '奖励率',
            people: '人'
          },
          social: {
            kakao: 'KakaoTalk',
            telegram: 'Telegram',
            twitter: 'X (Twitter)',
            facebook: 'Facebook',
            email: '电子邮件'
          },
          shareMessage: '使用我的推荐代码 {code} 加入 BitWish Network，一起挖 BW 吧！',
          close: '关闭'
        },
        noStatus: '没有推荐状态。',
        invalidBonusRate: '无效的奖励率。',
        invalidTotalBonus: '无效的总奖励。',
        invalidRewardAmount: '无效的奖励金额。',
        reset: '推荐奖励已重置。',
        resetError: '推荐奖励重置过程中发生错误。'
      },
      // 가맹점 보너스 관련
      partner: {
        alreadyRegistered: '已注册为合作伙伴。',
        duplicateLicense: '重复的营业执照号码。',
        registrationSubmitted: '合作伙伴注册申请已提交。',
        registrationError: '合作伙伴注册过程中发生错误。',
        recordNotFound: '未找到合作伙伴记录。',
        approved: '合作伙伴已批准。',
        rejected: '合作伙伴已拒绝。',
        approvalError: '合作伙伴批准处理过程中发生错误。',
        noStatus: '没有合作伙伴状态。',
        notApproved: '合作伙伴未批准。',
        invalidBonusRate: '无效的奖励率。',
        invalidTotalBonus: '无效的总奖励。',
        reset: '合作伙伴奖励已重置。',
        resetError: '合作伙伴奖励重置过程中发生错误。',
        cannotCancel: '无法取消合作伙伴注册。',
        cancelled: '合作伙伴注册已取消。',
        cancelError: '合作伙伴注册取消过程中发生错误。'
      },
      // 排名相关 (中文)
      ranking: {
        title: 'BW 实时排名榜',
        subtitle: 'BitWish Network 全网用户实时挖矿排名',
        rank: '排名',
        address: '钱包地址',
        amount: '总挖矿量',
        searchPlaceholder: '输入钱包地址查询排名',
        myRankTitle: '我的排名信息',
        notRanked: '排名外',
        loading: '正在同步排名数据...',
        noData: '没有数据。',
        top10Title: 'TOP 10 精英矿工',
        globalSearch: '全网用户排名查询',
        kycApproved: 'KYC 已批准',
        kycWaiting: 'KYC 等待',
        kycNotApplied: '未认证',
        lastSync: '最后同步'
      },
      mnemonicAuth: {
        title: '助记词片段安全验证',
        subtitle: '安全宽限期已过期',
        desc: '从您的24位助记词中输入对应编号的单词。',
        verify: '完成身份验证',
        error: '输入的单词与您的助记词不匹配。',
        wordLabel: '{index}号单词:',
        placeholder: '请输入单词',
        addressLabel: '钱包地址验证',
        addressPlaceholder: '请输入 BW + 40位地址',
        verifyAddress: '验证地址',
        addressSuccess: '钱包地址已通过验证。',
        addressError: '无效的钱包地址。',
        backToAddress: '重新输入地址',
        cacheGuide: '⚠️ 清理缓存或更换设备后的首次访问？请在“我的钱包”菜单中验证一次。系统将自动重置安全指纹，之后即可再次使用此极速验证入场。'
      },

    });

    // 동남아권 언어들 추가
  }

  /**
   * 동남아권 언어 초기화
   */

  /**
   * 현재 언어 설정
   * @param language 언어 코드
   */
  public setLanguage(language: string): void {
    if (this.languageData.has(language)) {
      this.currentLanguage = language;
    }
  }

  /**
   * 현재 언어 조회
   * @returns 현재 언어 코드
   */
  public getCurrentLanguage(): string {
    return this.currentLanguage;
  }

  /**
   * 지원되는 언어 목록 조회
   * @returns 지원되는 언어 목록
   */
  public getSupportedLanguages(): string[] {
    return Array.from(this.languageData.keys());
  }

  /**
   * 텍스트 번역
   * @param key 번역 키
   * @param language 언어 코드 (선택사항)
   * @returns 번역된 텍스트
   */
  public translate(key: string, language?: string): string {
    const lang = language || this.currentLanguage;
    const data = this.languageData.get(lang);

    if (!data) {
      return key; // 번역이 없으면 키 반환
    }

    const keys = key.split('.');
    let result: any = data;

    for (const k of keys) {
      if (result && typeof result === 'object' && k in result) {
        result = result[k];
      } else {
        return key; // 키가 없으면 원본 키 반환
      }
    }

    return typeof result === 'string' ? result : key;
  }

  /**
   * 언어별 텍스트 조회
   * @param key 번역 키
   * @returns 모든 언어별 텍스트
   */
  public getAllLanguageTexts(key: string): Map<string, string> {
    const result = new Map<string, string>();

    for (const [lang, data] of this.languageData.entries()) {
      const text = this.translate(key, lang);
      result.set(lang, text);
    }

    return result;
  }

  /**
   * 언어 데이터 검증
   * @param language 언어 코드
   * @returns 검증 결과
   */
  public validateLanguage(language: string): boolean {
    return this.languageData.has(language);
  }

  /**
   * 언어별 통계 조회
   * @returns 언어별 통계
   */
  public getLanguageStats(): {
    totalLanguages: number;
    supportedLanguages: string[];
    currentLanguage: string;
    defaultLanguage: string;
  } {
    return {
      totalLanguages: this.languageData.size,
      supportedLanguages: Array.from(this.languageData.keys()),
      currentLanguage: this.currentLanguage,
      defaultLanguage: LANGUAGE_CONSTANTS.DEFAULT_LANGUAGE
    };
  }

  /**
   * 번역 텍스트 조회 (getTranslation 별칭)
   * @param key 번역 키
   * @param language 언어 코드 (선택사항)
   * @returns 번역된 텍스트
   */
  public getTranslation(key: string, language?: string): string {
    return this.translate(key, language);
  }
}
