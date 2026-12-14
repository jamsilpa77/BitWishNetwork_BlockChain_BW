/**
 * BitWishNetwork Mining System
 * [공정 4-20261213] MongoDB Replica Set 토폴로지 헬스체크 및 ACID 트랜잭션 실행 유틸
 *
 * - 기동 시 MongoDB hello/ismaster 명령으로 Replica Set(setName) 활성 여부 자동 판별
 * - 프로덕션(NODE_ENV=production)에서 Standalone DB로 잘못 기동 시 즉시 차단
 * - Replica Set 환경에서는 단일 session.withTransaction() ACID 커밋 보장,
 *   로컬 Standalone 개발 환경에서는 보상 롤백(fallback) 안전 경로 실행
 */

import mongoose from 'mongoose';

export interface DbTopologyStatus {
    isReplicaSet: boolean;
    setName: string | null;
    isWritablePrimary: boolean;
    checkedAt: number;
}

let cachedTopology: DbTopologyStatus | null = null;

export async function inspectDbTopology(forceRefresh: boolean = false): Promise<DbTopologyStatus> {
    if (cachedTopology && !forceRefresh) {
        return cachedTopology;
    }

    if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
        return { isReplicaSet: false, setName: null, isWritablePrimary: false, checkedAt: Date.now() };
    }

    try {
        const hello = await mongoose.connection.db.admin().command({ hello: 1 });
        cachedTopology = {
            isReplicaSet: Boolean(hello?.setName),
            setName: hello?.setName || null,
            isWritablePrimary: Boolean(hello?.isWritablePrimary ?? hello?.ismaster),
            checkedAt: Date.now()
        };
        return cachedTopology;
    } catch {
        return { isReplicaSet: false, setName: null, isWritablePrimary: false, checkedAt: Date.now() };
    }
}

export async function verifyDatabaseTopologyOnStartup(): Promise<DbTopologyStatus> {
    const status = await inspectDbTopology(true);
    if (status.isReplicaSet) {
        console.log(`✅ [DB Topology] MongoDB Replica Set 활성 확인 (setName=${status.setName}, ACID 트랜잭션 100% 활성화)`);
        return status;
    }

    const isProd = process.env.NODE_ENV === 'production';
    const allowStandalone = process.env.ALLOW_STANDALONE_IN_PROD === 'true';

    if (isProd && !allowStandalone) {
        throw new Error(
            'FATAL: 프로덕션 환경에서는 MongoDB Replica Set이 필수입니다. Standalone MongoDB 기동을 차단했습니다.'
        );
    }

    console.warn(
        '⚠️ [DB Topology] Standalone MongoDB 모드 감지 (개발용 보상 롤백 활성 / 실서비스 배포 전 Replica Set 전환 필수)'
    );
    return status;
}

export function isStandaloneUnsupportedError(err: any): boolean {
    const msg = String(err?.message || '');
    return (
        msg.includes('replica set') ||
        msg.includes('Transaction numbers are only allowed') ||
        err?.code === 20 ||
        err?.codeName === 'IllegalOperation'
    );
}

/**
 * Replica Set 환경이면 단일 ACID session.withTransaction()으로 실행하고,
 * Standalone 개발 환경이면 fallbackFn으로 안전하게 폴백
 */
export async function runWithAcidSession<T>(
    acidWork: (session: mongoose.ClientSession) => Promise<T>,
    standaloneFallback: () => Promise<T>
): Promise<{ result: T; usedAcidSession: boolean }> {
    const topology = await inspectDbTopology();
    if (!topology.isReplicaSet) {
        const result = await standaloneFallback();
        return { result, usedAcidSession: false };
    }

    const session = await mongoose.startSession();
    try {
        let txResult!: T;
        await session.withTransaction(async () => {
            txResult = await acidWork(session);
        });
        return { result: txResult, usedAcidSession: true };
    } catch (err: any) {
        if (isStandaloneUnsupportedError(err)) {
            cachedTopology = { isReplicaSet: false, setName: null, isWritablePrimary: false, checkedAt: Date.now() };
            const result = await standaloneFallback();
            return { result, usedAcidSession: false };
        }
        throw err;
    } finally {
        await session.endSession();
    }
}
