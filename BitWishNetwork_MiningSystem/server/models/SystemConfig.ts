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
SystemConfigSchema.pre('save', function(next) {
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

export default SystemConfig;
