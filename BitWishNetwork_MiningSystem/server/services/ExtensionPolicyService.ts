/**
 * BitWishNetwork 크롬 확장프로그램 부스트 거버넌스 공통 서비스
 * - betaEndDate 초 단위(:59.999+09:00 KST) 정합화
 * - 확장프로그램 활성 마이너 요율 일괄 동기화 단일 헬퍼 (admin.ts / SettlementWorker.ts 공통 사용)
 */

import Decimal from 'decimal.js';
import MiningState from '../models/MiningState';

Decimal.set({ precision: 50 });

const ZERO_EXT_RATE = '0.00000000000000000000000000000000000000000000000000';

export interface IExtensionSyncStats {
    syncedUsers: number;      // 실제 확장프로그램 활성(extensionBonusRate > 0)으로 요율 갱신된 유저 수
    totalMiners: number;      // 전체 MiningState 문서 수
    inactiveExtUsers: number; // 확장프로그램 미활성/미인증으로 제외된 채굴자 수
}

/**
 * 베타 종료 예약 일시를 KST 기준 ISO 문자열(UTC Z)로 정규화합니다.
 * - 빈 문자열 -> ''
 * - 'YYYY-MM-DD' -> 해당 날짜 '23:59:59.999+09:00'
 * - 'YYYY-MM-DDTHH:mm' (초 없음) -> ':59.999+09:00' (해당 분의 59초까지 유지 후 종료)
 * - 'YYYY-MM-DDTHH:mm:ss' (타임존 없음) -> '+09:00' (KST)
 * - 타임존 포함 ISO 문자열('Z' 또는 '±HH:mm') -> 유효성 검증 후 toISOString()
 */
export function normalizeBetaEndDateIso(raw?: string | null): string {
    if (raw === undefined || raw === null) return '';
    const trimmed = String(raw).trim();
    if (!trimmed) return '';

    let candidate = trimmed;

    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
        candidate = `${trimmed}T23:59:59.999+09:00`;
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmed)) {
        candidate = `${trimmed}:59.999+09:00`;
    } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?$/.test(trimmed)) {
        candidate = `${trimmed}+09:00`;
    }

    const parsed = new Date(candidate);
    if (isNaN(parsed.getTime())) {
        throw new Error(`유효하지 않은 종료 일시 형식입니다: ${trimmed}`);
    }
    return parsed.toISOString();
}

/**
 * 확장프로그램 부스트를 활성화한(extensionBonusRate > 0) 채굴자들에게만
 * 신규 확장프로그램 요율(0.30 또는 0.10)과 총 채굴률을 50자리 정밀도로 일괄 동기화합니다.
 * (미설치·미인증 유저에게는 강제로 부스트를 부여하지 않음)
 */
export async function syncExtensionPolicyToMiners(newTargetRate: number): Promise<IExtensionSyncStats> {
    const newTargetRateStr = new Decimal(newTargetRate).toFixed(50);

    const [totalMiners, activeStates] = await Promise.all([
        MiningState.countDocuments({}),
        MiningState.find({
            extensionBonusRate: { $exists: true, $ne: ZERO_EXT_RATE }
        })
    ]);

    let syncedUsers = 0;
    for (const state of activeStates) {
        const currentExt = parseFloat(state.extensionBonusRate || '0');
        if (currentExt > 0) {
            state.extensionBonusRate = newTargetRateStr;

            const baseRate = new Decimal(state.currentBaseRate || '0.25');
            const attendanceRate = state.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
            const referralRate = new Decimal(state.referralBonusRate || '0');
            const partnerRate = (state.partnerStatus === 'REGISTERED' || state.partnerStatus === 'APPROVED')
                ? new Decimal(state.partnerBonusRate || '0.3')
                : new Decimal(0);
            const extensionRate = new Decimal(newTargetRate);

            state.currentTotalRate = baseRate
                .mul(new Decimal(1).plus(attendanceRate))
                .mul(new Decimal(1).plus(referralRate))
                .mul(new Decimal(1).plus(partnerRate))
                .mul(new Decimal(1).plus(extensionRate))
                .toFixed(50);

            await state.save();
            syncedUsers++;
        }
    }

    return {
        syncedUsers,
        totalMiners,
        inactiveExtUsers: Math.max(0, totalMiners - syncedUsers)
    };
}
