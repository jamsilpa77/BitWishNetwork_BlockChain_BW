import crypto from 'crypto';

/**
 * BitWish Network System Official Wallets Specification
 * [BitWish Network 1차 백서 (Whitepaper v1.0)] 제1.2절 & 제1.5절 공인 시스템 지갑
 */

export interface ISystemWalletDefinition {
    identifier: string;          // 고유 식별자
    name: string;                // 지갑 명칭
    walletAddress: string;       // 42자리 온체인 공식 지갑 주소 (BW + 40 Hex)
    description: string;         // 용도 및 설명
    shareRatio?: number;         // 수수료 분배 비율 (0.60, 0.40 등)
    totalAllocation?: string;    // 토큰 이코노미 풀 초기 배정액 (BW)
    isFeeTreasury: boolean;      // 수수료 수집 금고 여부
}

/**
 * [공정 4] 시스템 지갑 식별자 기반 42자리 결정론적 공식 BW 주소 생성 (BW + 40자리 16진수)
 */
export function deriveSystemWalletAddress(identifier: string): string {
    const hash = crypto.createHash('sha256').update(`BITWISH_SYSTEM_WALLET:${identifier}`).digest('hex');
    return 'BW' + hash.substring(0, 40).toUpperCase();
}

/**
 * 백서 v1.0 제1.2절 & 제1.5절 공인 2대 수수료 금고 지갑
 */
export const SYSTEM_TREASURY_WALLETS = {
    // 1. 생태계 조성 자금 60% 보관 공식 재단 지갑
    ECOSYSTEM_FEE_60: {
        identifier: 'ECOSYSTEM_FEE_60',
        name: '🏛️ BitWish 생태계 조성 자금 금고 (60%)',
        walletAddress: 'BWE92E5CA8C72E662D2A890BF22DB0A554C38E4F22',
        description: '파트너십 제휴, 글로벌 마케팅, 시장형 상점 생태계 확장 기금 보관',
        shareRatio: 0.60,
        isFeeTreasury: true
    } as ISystemWalletDefinition,

    // 2. 개발팀 운영 자금 40% 보관 공식 관리 지갑
    DEV_FEE_40: {
        identifier: 'DEV_FEE_40',
        name: '💻 BitWish 개발팀 운영 자금 금고 (40%)',
        walletAddress: 'BW59992AC20194AC395CCD90941CE2149A93AAA8D9',
        description: '메인넷 코어 노드 인프라 유지보수, 플랫폼 지속 개발비 보관',
        shareRatio: 0.40,
        isFeeTreasury: true
    } as ISystemWalletDefinition
};

/**
 * 백서 v1.0 제1.5절 토큰 분배 3대 시스템 풀 공식 지갑 (65% : 15% : 20%)
 */
export const SYSTEM_TOKEN_POOLS = {
    MINER_POOL: {
        identifier: 'BitWish-Miner-Pool',
        name: '⛏️ 마이너/커뮤니티 전용 풀 (65%)',
        walletAddress: deriveSystemWalletAddress('BitWish-Miner-Pool'),
        totalAllocation: '13650000000',
        description: '개인 채굴자 기본 및 보너스 채굴 보상 배분 자금',
        isFeeTreasury: false
    } as ISystemWalletDefinition,
    PARTNER_POOL: {
        identifier: 'BitWish-Partner-Pool',
        name: '🤝 파트너/사업자 전용 풀 (15%)',
        walletAddress: deriveSystemWalletAddress('BitWish-Partner-Pool'),
        totalAllocation: '3150000000',
        description: '가맹점 및 파트너십 상용화 생태계 확장 자금',
        isFeeTreasury: false
    } as ISystemWalletDefinition,
    FOUNDATION_POOL: {
        identifier: 'BitWish-Foundation',
        name: '🏢 재단/개발팀 운영 풀 (20%)',
        walletAddress: deriveSystemWalletAddress('BitWish-Foundation'),
        totalAllocation: '4200000000',
        description: '플랫폼 개발 및 유지보수, 긴급 상황 및 비상 운영 자금',
        isFeeTreasury: false
    } as ISystemWalletDefinition
};

/**
 * 백서 v1.0 공인 5대 시스템 지갑 통합 목록 (수수료 금고 2개 + 토큰 분배 풀 3개)
 */
export const ALL_SYSTEM_WALLETS: ISystemWalletDefinition[] = [
    SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60,
    SYSTEM_TREASURY_WALLETS.DEV_FEE_40,
    SYSTEM_TOKEN_POOLS.MINER_POOL,
    SYSTEM_TOKEN_POOLS.PARTNER_POOL,
    SYSTEM_TOKEN_POOLS.FOUNDATION_POOL
];

/**
 * 주어진 지갑 주소가 백서 5대 공식 시스템 지갑인지 판별
 */
export function isSystemWalletAddress(walletAddress: string): boolean {
    if (!walletAddress) return false;
    const normalized = walletAddress.trim().toLowerCase();
    return ALL_SYSTEM_WALLETS.some(w => w.walletAddress.toLowerCase() === normalized);
}
