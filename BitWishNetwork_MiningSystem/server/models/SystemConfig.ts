import mongoose from 'mongoose';

/**
 * BitWishNetwork System Configuration Model
 * 거버넌스 제어 및 시스템 설정을 저장하는 하이브리드 모델
 */

export interface ISystemConfig extends mongoose.Document {
    key: string;
    value: any;
    updatedAt: Date;
}

/**
 * [공정 4 - 작업 1] 관리자 반감기 정책 데이터 규격 인터페이스
 */
export interface IHalvingPolicyConfig {
    isEnabled: boolean;           // 반감기 가동 여부 (기본값: false [대기/OFF 모드] ➡️ 관리자가 켜기 전까지 절대 자동 발동 안 됨)
    startDate: string;            // 반감기 시작 일시 (기본값: 2028-01-01T00:00:00+09:00 KST ➡️ 관리자가 임의 날짜로 변경 가능)
    monthlyReductionRate: number; // 월별 채굴 감소율 (%) (기본값: 5.0% ➡️ 관리자가 1%~10% 등 자유 변경)
    baseRate: number;             // 기본 채굴률 (기본값: 0.25 BW/h)
    description?: string;         // 정책 설명/메모
    updatedAt?: Date;             // 최종 수정 시각
    updatedBy?: string;           // 수정한 관리자 계정
}

/**
 * 백서 v1.0 §1.4 기준 정규 기본 반감기 정책 (안전 가드: 기본값 OFF)
 */
export const DEFAULT_HALVING_CONFIG: IHalvingPolicyConfig = {
    isEnabled: false, // 🛡️ [절대 안전 가드] 폐쇄형 베타/테스트 환경 보호를 위해 기본 OFF 모드로 대기
    startDate: '2028-01-01T00:00:00+09:00', // KST 기준 2028년 1월 1일 AM 00:00:00
    monthlyReductionRate: 5.0,              // 매월 5.0% 선형 감소
    baseRate: 0.25,                         // 시간당 0.25 BW 기본 채굴률
    description: '백서 v1.0 §1.4 선형 반감기 공식 정책 (관리자 승인 대기 모드)'
};

export const HALVING_CONFIG_KEY = 'halving_policy';
export const EXTENSION_POLICY_KEY = 'extension_policy';
export const TREASURY_POLICY_KEY = 'treasury_policy';
export const KYC_NOTICE_POLICY_KEY = 'kyc_notice_policy';

/**
 * [공정 6] KYC 공고 및 접수 기간 거버넌스 정책 규격
 */
export interface IKycNoticePolicyConfig {
    startDate: string;          // 접수 시작일 (YYYY-MM-DD)
    endDate: string;            // 접수 마감일 (YYYY-MM-DD, 상시일 경우 빈 문자열)
    isAlwaysOpen: boolean;      // true: 상시 접수 / false: startDate ~ endDate 기간 한정
    noticeTitle: string;        // 공고 제목
    noticeContent: string;      // 공고 본문
    updatedAt?: Date;
    updatedBy?: string;
}

export const DEFAULT_KYC_NOTICE_POLICY: IKycNoticePolicyConfig = {
    startDate: '2026-04-27',
    endDate: '',
    isAlwaysOpen: true,
    noticeTitle: '🛡️ KYC 공식 공지 및 접수 안내',
    noticeContent: '빗위시 네트워크 메인넷 통합 구축을 위한 KYC 서류 접수가 진행 중입니다. 아래 양식에 맞춰 실명과 신분증 정보를 정확히 입력해 주시기 바랍니다.',
};

/**
 * [공정 1-1] 백서 v1.0 제1.2절 & 제1.5절 2대 수수료 금고 거버넌스 정책 규격
 */
export interface ITreasuryPolicyConfig {
    ecosystemTreasuryAddress: string;  // 생태계 조성 자금 지갑 (60%)
    devOperationAddress: string;       // 개발팀 운영 자금 지갑 (40%)
    splitRatioEco: number;             // 0.60
    splitRatioDev: number;             // 0.40
    fixedTxFee: string;                // '0.01' BW (건당 고정 P2P 수수료)
    blockFeeAmount: string;            // '0.001' BW (블록당 고정 주조 수수료)
    description: string;
    updatedAt?: Date;
}

export const DEFAULT_TREASURY_POLICY: ITreasuryPolicyConfig = {
    ecosystemTreasuryAddress: 'BWE92E5CA8C72E662D2A890BF22DB0A554C38E4F22',
    devOperationAddress: 'BW59992AC20194AC395CCD90941CE2149A93AAA8D9',
    splitRatioEco: 0.60,
    splitRatioDev: 0.40,
    fixedTxFee: '0.01',
    blockFeeAmount: '0.001',
    description: '백서 v1.0 제1.2절 공인 건당 고정 0.01 BW / 블록당 0.001 BW 6:4 원자적 분배 거버넌스 정책'
};

/**
 * [공정 1] 크롬 확장프로그램 팝업 부스트 거버넌스 정책 규격
 */
export interface IExtensionPolicyConfig {
    isBetaActive: boolean;       // true: 30% (클로즈 베타 가동), false: 10% (정규 운영)
    currentRate: number;         // 0.30 또는 0.10
    betaEndDate?: string;        // 베타 종료 예정일시 (선택)
    lastAutoEndedAt?: string;    // [공정 1] 무인 크론 자동 종료 완료 일시 이력
    description?: string;        // 정책 메모
    updatedAt?: Date;            // 최종 수정 시각
    updatedBy?: string;          // 수정한 관리자
}

/**
 * 크롬 확장프로그램 기본 정책 (현재 클로즈 베타 30% 기본 활성)
 */
export const DEFAULT_EXTENSION_POLICY: IExtensionPolicyConfig = {
    isBetaActive: true,
    currentRate: 0.30,
    description: '크롬 확장프로그램 클로즈 베타 30% 특전 가동 중'
};

const SystemConfigSchema = new mongoose.Schema({
    key: { type: String, required: true, unique: true },
    value: { type: mongoose.Schema.Types.Mixed, required: true },
    updatedAt: { type: Date, default: Date.now }
});

// 업데이트 시 자동으로 updatedAt 갱신
SystemConfigSchema.pre('save', function (next) {
    this.updatedAt = new Date();
    next();
});

const SystemConfig = mongoose.model<ISystemConfig>('SystemConfig', SystemConfigSchema);

/**
 * 반감기 정책 DB 조회 헬퍼 함수
 * DB에 레코드가 없으면 DEFAULT_HALVING_CONFIG를 안전하게 반환합니다.
 */
export async function getHalvingConfig(): Promise<IHalvingPolicyConfig> {
    try {
        const configDoc = await SystemConfig.findOne({ key: HALVING_CONFIG_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_HALVING_CONFIG };
        }
        return {
            ...DEFAULT_HALVING_CONFIG,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 반감기 정책 조회 실패 (기본값 사용):', err);
        return { ...DEFAULT_HALVING_CONFIG };
    }
}

/**
 * 반감기 정책 DB 저장/수정 헬퍼 함수
 * 관리자가 화면에서 변경한 시작일, 감소율, ON/OFF 스위치를 MongoDB에 영구 저장합니다.
 */
export async function saveHalvingConfig(
    config: Partial<IHalvingPolicyConfig>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<IHalvingPolicyConfig> {
    const current = await getHalvingConfig();
    const updatedValue: IHalvingPolicyConfig = {
        ...current,
        ...config,
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: HALVING_CONFIG_KEY },
        {
            key: HALVING_CONFIG_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 1] 크롬 확장프로그램 정책 DB 조회 헬퍼
 */
export async function getExtensionPolicy(): Promise<IExtensionPolicyConfig> {
    try {
        const configDoc = await SystemConfig.findOne({ key: EXTENSION_POLICY_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_EXTENSION_POLICY };
        }
        return {
            ...DEFAULT_EXTENSION_POLICY,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 확장프로그램 정책 조회 실패 (기본값 사용):', err);
        return { ...DEFAULT_EXTENSION_POLICY };
    }
}

/**
 * [공정 1] 크롬 확장프로그램 정책 DB 저장/수정 헬퍼
 */
export async function saveExtensionPolicy(
    config: Partial<IExtensionPolicyConfig>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<IExtensionPolicyConfig> {
    const current = await getExtensionPolicy();
    const updatedValue: IExtensionPolicyConfig = {
        ...current,
        ...config,
        betaEndDate: config.betaEndDate !== undefined ? config.betaEndDate : current.betaEndDate,
        lastAutoEndedAt: config.lastAutoEndedAt !== undefined ? config.lastAutoEndedAt : current.lastAutoEndedAt,
        currentRate: config.isBetaActive !== undefined ? (config.isBetaActive ? 0.30 : 0.10) : (config.currentRate !== undefined ? config.currentRate : current.currentRate),
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: EXTENSION_POLICY_KEY },
        {
            key: EXTENSION_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 1-1] 2대 수수료 금고 거버넌스 정책 조회 헬퍼
 */
export async function getTreasuryPolicy(): Promise<ITreasuryPolicyConfig> {
    const config = await SystemConfig.findOne({ key: TREASURY_POLICY_KEY });
    if (!config || !config.value) {
        return { ...DEFAULT_TREASURY_POLICY };
    }
    const val = config.value;
    const rawFixedFee = val.fixedTxFee !== undefined && val.fixedTxFee !== null ? String(val.fixedTxFee).trim() : '';
    const isValidFixedFee = rawFixedFee !== '' && !isNaN(Number(rawFixedFee)) && Number(rawFixedFee) >= 0.01;
    return {
        ...DEFAULT_TREASURY_POLICY,
        ...val,
        fixedTxFee: isValidFixedFee ? rawFixedFee : DEFAULT_TREASURY_POLICY.fixedTxFee,
        blockFeeAmount: val.blockFeeAmount || DEFAULT_TREASURY_POLICY.blockFeeAmount,
        updatedAt: config.updatedAt
    };
}

/**
 * [공정 1-1] 2대 수수료 금고 거버넌스 정책 저장/수정 헬퍼
 */
export async function saveTreasuryPolicy(
    config: Partial<ITreasuryPolicyConfig>
): Promise<ITreasuryPolicyConfig> {
    const current = await getTreasuryPolicy();
    const updatedValue: ITreasuryPolicyConfig = {
        ...current,
        ...config
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: TREASURY_POLICY_KEY },
        {
            key: TREASURY_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 6] KYC 공고 및 접수 기간 정책 조회·기간 평가·저장 헬퍼
 */
export async function getKycNoticePolicy(): Promise<IKycNoticePolicyConfig> {
    try {
        const configDoc = await SystemConfig.findOne({ key: KYC_NOTICE_POLICY_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_KYC_NOTICE_POLICY };
        }
        return {
            ...DEFAULT_KYC_NOTICE_POLICY,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] KYC 공고 정책 조회 실패 (기본값 사용):', err);
        return { ...DEFAULT_KYC_NOTICE_POLICY };
    }
}

export async function saveKycNoticePolicy(
    config: Partial<IKycNoticePolicyConfig>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<IKycNoticePolicyConfig> {
    const current = await getKycNoticePolicy();
    const isAlwaysOpen = config.isAlwaysOpen !== undefined ? Boolean(config.isAlwaysOpen) : current.isAlwaysOpen;
    const updatedValue: IKycNoticePolicyConfig = {
        ...current,
        ...config,
        isAlwaysOpen,
        endDate: isAlwaysOpen ? '' : (config.endDate !== undefined ? String(config.endDate).trim() : current.endDate),
        startDate: config.startDate !== undefined ? String(config.startDate).trim() : current.startDate,
        noticeTitle: config.noticeTitle !== undefined ? String(config.noticeTitle) : current.noticeTitle,
        noticeContent: config.noticeContent !== undefined ? String(config.noticeContent) : current.noticeContent,
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: KYC_NOTICE_POLICY_KEY },
        {
            key: KYC_NOTICE_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

export function evaluateKycPeriod(
    policy: IKycNoticePolicyConfig,
    now: Date = new Date()
): { isWithinPeriod: boolean; periodReason: 'OPEN' | 'BEFORE_START' | 'AFTER_END' | 'INVALID_RANGE' } {
    const nowMs = now.getTime();

    if (policy.startDate && policy.startDate.trim() !== '') {
        const rawStart = policy.startDate.trim();
        const startIso = /^\d{4}-\d{2}-\d{2}$/.test(rawStart) ? `${rawStart}T00:00:00+09:00` : rawStart;
        const startMs = new Date(startIso).getTime();
        if (!isNaN(startMs) && nowMs < startMs) {
            return { isWithinPeriod: false, periodReason: 'BEFORE_START' };
        }
    }

    if (!policy.isAlwaysOpen && policy.endDate && policy.endDate.trim() !== '') {
        const rawEnd = policy.endDate.trim();
        const endIso = /^\d{4}-\d{2}-\d{2}$/.test(rawEnd) ? `${rawEnd}T23:59:59.999+09:00` : rawEnd;
        const endMs = new Date(endIso).getTime();
        if (!isNaN(endMs) && nowMs > endMs) {
            return { isWithinPeriod: false, periodReason: 'AFTER_END' };
        }
    }

    return { isWithinPeriod: true, periodReason: 'OPEN' };
}

// ─────────────────────────────────────────────────────────────────────────────
// [공정 5] 가맹점 보너스 거버넌스 정책 (확장프로그램과 동일한 거버넌스 구조)
// ─────────────────────────────────────────────────────────────────────────────
export const PARTNER_POLICY_KEY = 'partner_policy';

export interface IPartnerPolicyConfig {
    bonusRate: number;               // 기본 0.30 (+30%)
    registrationBonus: string;       // [공정 P-2] 신청 시 0 BW (허위 신청 어뷰징 원천 차단)
    approvalBonus: string;           // [공정 P-2] 승인 완료 시 1회 2 BW
    partnerPoolAllocation: string;   // 15% 파트너 풀 총 배정액 (3,150,000,000 BW)
    updatedAt?: Date;
    updatedBy?: string;
}

export const DEFAULT_PARTNER_POLICY: IPartnerPolicyConfig = {
    bonusRate: 0.30,
    registrationBonus: '0',
    approvalBonus: '2',
    partnerPoolAllocation: '3150000000'
};

export async function getPartnerPolicy(): Promise<IPartnerPolicyConfig> {
    try {
        const configDoc = await SystemConfig.findOne({ key: PARTNER_POLICY_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_PARTNER_POLICY };
        }
        return {
            ...DEFAULT_PARTNER_POLICY,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 가맹점 정책 조회 실패 (기본값 사용):', err);
        return { ...DEFAULT_PARTNER_POLICY };
    }
}

export async function savePartnerPolicy(
    config: Partial<IPartnerPolicyConfig>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<IPartnerPolicyConfig> {
    const current = await getPartnerPolicy();
    const updatedValue: IPartnerPolicyConfig = {
        ...current,
        ...config,
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: PARTNER_POLICY_KEY },
        {
            key: PARTNER_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 5] 폐쇄형 메인넷 / 개방형 메인넷 네트워크 위상 및 방화벽 정책
 */
export interface INetworkPhasePolicy {
    networkMode: 'ENCLOSED_MAINNET' | 'OPEN_MAINNET';
    allowExternalBridge: boolean;      // false: 외부 거래소·비인가 브릿지 출금 전면 차단
    requireKycForAllTransfers: boolean;
    updatedAt?: Date;
    updatedBy?: string;
}

const NETWORK_PHASE_POLICY_KEY = 'network_phase_policy';

export const DEFAULT_NETWORK_PHASE_POLICY: INetworkPhasePolicy = {
    networkMode: 'ENCLOSED_MAINNET',
    allowExternalBridge: false,
    requireKycForAllTransfers: true
};

export async function getNetworkPhasePolicy(): Promise<INetworkPhasePolicy> {
    try {
        const configDoc = await SystemConfig.findOne({ key: NETWORK_PHASE_POLICY_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_NETWORK_PHASE_POLICY };
        }
        return {
            ...DEFAULT_NETWORK_PHASE_POLICY,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 네트워크 위상 정책 조회 실패 (폐쇄형 기본값 적용):', err);
        return { ...DEFAULT_NETWORK_PHASE_POLICY };
    }
}

export async function saveNetworkPhasePolicy(
    config: Partial<INetworkPhasePolicy>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<INetworkPhasePolicy> {
    const current = await getNetworkPhasePolicy();
    const updatedValue: INetworkPhasePolicy = {
        ...current,
        ...config,
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: NETWORK_PHASE_POLICY_KEY },
        {
            key: NETWORK_PHASE_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 C-1 & 공정 C-4] 지갑 서명 체계 전환 정책 (sig_policy)
 * - newWalletRequireHybrid: 신규 지갑 생성 시 HYBRID(ECDSA + ML-DSA-65) 공개키 즉시 등록 필수 여부
 * - stage: 전체 전환 단계 ('STAGE1_ECDSA' | 'STAGE2_HYBRID' | 'STAGE3_PQC_ONLY')
 * - 이미 HYBRID로 전환된 개별 지갑의 다운그레이드는 본 정책과 무관하게 항상 금지됨
 */
export type SigPolicyStage = 'STAGE1_ECDSA' | 'STAGE2_HYBRID' | 'STAGE3_PQC_ONLY';

export interface ISigPolicyConfig {
    newWalletRequireHybrid: boolean;
    stage: SigPolicyStage;
    allowLegacyUpgrade: boolean;
    updatedAt?: Date;
    updatedBy?: string;
}

export const SIG_POLICY_KEY = 'sig_policy';

export const DEFAULT_SIG_POLICY: ISigPolicyConfig = {
    newWalletRequireHybrid: false,
    stage: 'STAGE1_ECDSA',
    allowLegacyUpgrade: true
};

export async function getSigPolicy(): Promise<ISigPolicyConfig> {
    try {
        const configDoc = await SystemConfig.findOne({ key: SIG_POLICY_KEY });
        if (!configDoc || !configDoc.value) {
            return { ...DEFAULT_SIG_POLICY };
        }
        return {
            ...DEFAULT_SIG_POLICY,
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 서명 정책(sig_policy) 조회 실패 (안전 기본값 적용):', err);
        return { ...DEFAULT_SIG_POLICY };
    }
}

export async function saveSigPolicy(
    config: Partial<ISigPolicyConfig>,
    adminEmail: string = 'salmani1@naver.com'
): Promise<ISigPolicyConfig> {
    const current = await getSigPolicy();
    const updatedValue: ISigPolicyConfig = {
        ...current,
        ...config,
        updatedBy: adminEmail
    };

    const doc = await SystemConfig.findOneAndUpdate(
        { key: SIG_POLICY_KEY },
        {
            key: SIG_POLICY_KEY,
            value: updatedValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...updatedValue,
        updatedAt: doc.updatedAt
    };
}

/**
 * [공정 M-1] 글로벌 다국어 로드맵 설정 (roadmap_config)
 * - 기존 브라우저 localStorage('BW_CUSTOM_ROADMAP')를 서버 DB로 이전하여 전 세계 모든 방문자에게 동일 노출
 */
export interface IRoadmapStepConfig {
    title?: string;
    date?: string;
    desc?: string;
    tooltipTitle?: string;
    tooltipSubtitle?: string;
    tooltipContent?: string;
}

export interface IRoadmapConfig {
    ko?: Record<string, IRoadmapStepConfig>;
    en?: Record<string, IRoadmapStepConfig>;
    ja?: Record<string, IRoadmapStepConfig>;
    zh?: Record<string, IRoadmapStepConfig>;
    updatedAt?: Date;
    updatedBy?: string;
}

export const ROADMAP_CONFIG_KEY = 'roadmap_config';

export async function getRoadmapConfig(): Promise<IRoadmapConfig | null> {
    try {
        const configDoc = await SystemConfig.findOne({ key: ROADMAP_CONFIG_KEY });
        if (!configDoc || !configDoc.value) {
            return null;
        }
        return {
            ...configDoc.value,
            updatedAt: configDoc.updatedAt
        };
    } catch (err) {
        console.error('[SystemConfig] 로드맵 설정(roadmap_config) 조회 실패:', err);
        return null;
    }
}

export async function saveRoadmapConfig(
    roadmapData: IRoadmapConfig,
    adminEmail: string = 'salmani1@naver.com'
): Promise<IRoadmapConfig> {
    const cleanValue: Record<string, any> = {};
    for (const lang of ['ko', 'en', 'ja', 'zh'] as const) {
        if (roadmapData[lang] && typeof roadmapData[lang] === 'object') {
            cleanValue[lang] = roadmapData[lang];
        }
    }
    cleanValue.updatedBy = adminEmail;

    const doc = await SystemConfig.findOneAndUpdate(
        { key: ROADMAP_CONFIG_KEY },
        {
            key: ROADMAP_CONFIG_KEY,
            value: cleanValue,
            updatedAt: new Date()
        },
        { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    return {
        ...cleanValue,
        updatedAt: doc.updatedAt
    };
}

export default SystemConfig;
