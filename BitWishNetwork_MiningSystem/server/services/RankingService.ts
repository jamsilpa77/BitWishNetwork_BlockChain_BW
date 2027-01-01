/**
 * BitWishNetwork Mining System
 * Ranking Service
 * 
 * ✅ 무결성 보장: 
 * 1. User 컬렉션 기준 전수 합산 (시스템 금고 지갑 isSystemWallet: true 제외)
 * 2. [공정 R-1] 기본/출석/확장(accumulatedReward) + 실시간(liveBoost) + 추천보너스(referralBonusStorage)
 *    + 가맹점 채굴 보너스(partnerMiningBonusStorage) + 월간 정산 누계(monthlysettlements.totalAmount) 전수 합산
 * 3. 동점자 선착순 정렬 기준: User.createdAt 오름차순
 */

import User from '../models/User';

export class RankingService {

    /**
     * [공정 R-1] 전역 랭킹/개인 순위 공통 집계 파이프라인 단계 생성
     * - 리스트와 개인 순위 계산식이 1비트도 어긋나지 않도록 단일 헬퍼로 통일
     */
    private static buildTotalAmountStages(now: Date) {
        return [
            {
                $lookup: {
                    from: 'miningstates',
                    localField: 'walletAddress',
                    foreignField: 'walletAddress',
                    as: 'miningState'
                }
            },
            {
                $lookup: {
                    from: 'bonusrecords',
                    localField: 'walletAddress',
                    foreignField: 'walletAddress',
                    as: 'bonusRecord'
                }
            },
            {
                $lookup: {
                    from: 'monthlysettlements',
                    localField: 'walletAddress',
                    foreignField: 'walletAddress',
                    as: 'settlements'
                }
            },
            {
                $addFields: {
                    mState: { $arrayElemAt: ['$miningState', 0] },
                    bRecord: { $arrayElemAt: ['$bonusRecord', 0] }
                }
            },
            {
                // [Phase 9-2] 실시간 보정(LiveBoost) 조건부 집계 (음수 경과시간 방어 포함)
                $addFields: {
                    liveBoostAmount: {
                        $cond: [
                            { $eq: ['$mState.isMining', true] },
                            {
                                $multiply: [
                                    {
                                        $divide: [
                                            {
                                                $max: [
                                                    0,
                                                    { $subtract: [now, { $ifNull: ['$mState.lastSyncTime', '$mState.updatedAt'] }] }
                                                ]
                                            },
                                            1000
                                        ]
                                    },
                                    {
                                        $divide: [
                                            {
                                                $convert: {
                                                    input: { $ifNull: ['$mState.currentTotalRate', '0.25'] },
                                                    to: 'decimal',
                                                    onError: 0,
                                                    onNull: 0
                                                }
                                            },
                                            3600
                                        ]
                                    }
                                ]
                            },
                            { $toDecimal: '0' }
                        ]
                    }
                }
            },
            {
                $project: {
                    walletAddress: 1,
                    createdAt: 1, // [공정 R-1] 동점자 선착순 정렬 기준 (기존 미존재 joinedDate 교정)
                    kycApplication: 1,
                    totalMiningAmount: {
                        $add: [
                            // 1. DB에 저장된 당월 커뮤니티 채굴량
                            { $convert: { input: '$mState.accumulatedReward', to: 'decimal', onError: 0, onNull: 0 } },
                            // 2. 실시간 미동기화 보정치 (LiveBoost)
                            '$liveBoostAmount',
                            // 3. [공정 R-1] 추천 보너스 보관함 (+2%)
                            { $convert: { input: '$bRecord.referralBonusStorage', to: 'decimal', onError: 0, onNull: 0 } },
                            // 4. [공정 R-1] 가맹점 채굴 보너스 보관함 (+30%)
                            { $convert: { input: '$bRecord.partnerMiningBonusStorage', to: 'decimal', onError: 0, onNull: 0 } },
                            // 5. 과거 월간 정산 확정 기록 합산
                            {
                                $sum: {
                                    $map: {
                                        input: '$settlements',
                                        as: 's',
                                        in: { $convert: { input: '$$s.totalAmount', to: 'decimal', onError: 0, onNull: 0 } }
                                    }
                                }
                            }
                        ]
                    }
                }
            }
        ];
    }

    /**
     * 전역 랭킹 상위 N명 조회
     * ✅ 결정론적 순위제: 채굴 총량 내림차순 → 가입일(createdAt) 오름차순
     */
    static async getTopRankings(limit: number = 50) {
        const now = new Date();
        return await User.aggregate([
            { $match: { isSystemWallet: { $ne: true } } },
            ...this.buildTotalAmountStages(now),
            { $sort: { totalMiningAmount: -1, createdAt: 1 } },
            { $limit: limit },
            {
                $project: {
                    walletAddress: 1,
                    totalMiningAmount: { $toString: '$totalMiningAmount' },
                    kycStatus: { $ifNull: ['$kycApplication.status', 'NOT_APPLIED'] }
                }
            }
        ]);
    }

    /**
     * 특정 유저의 순위 조회
     * ✅ [공정 R-1] 대소문자 무시 조회 + bonusrecords 전수 합산 + createdAt 동점 처리 + 전체 채굴자 수(totalMiners) 반환
     */
    static async getUserRank(walletAddress: string) {
        const now = new Date();
        const cleanAddr = String(walletAddress || '').trim();
        const escapedAddr = cleanAddr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const addrRegex = new RegExp('^' + escapedAddr + '$', 'i');

        const [totalMiners, targetResults] = await Promise.all([
            User.countDocuments({ isSystemWallet: { $ne: true } }),
            User.aggregate([
                { $match: { walletAddress: addrRegex, isSystemWallet: { $ne: true } } },
                ...this.buildTotalAmountStages(now)
            ])
        ]);

        if (!targetResults.length) {
            return { rank: 0, totalAmount: '0', totalMiners };
        }

        const targetDoc = targetResults[0];
        const targetAmount = targetDoc.totalMiningAmount;
        const targetCreatedAt = targetDoc.createdAt;

        // 결정론적 우위 그룹 카운팅 (동일 시점 now 기준 · 동일 집계 파이프라인 적용)
        const superiorCountResult = await User.aggregate([
            { $match: { isSystemWallet: { $ne: true } } },
            ...this.buildTotalAmountStages(now),
            {
                $match: {
                    $or: [
                        { totalMiningAmount: { $gt: targetAmount } },
                        {
                            $and: [
                                { totalMiningAmount: { $eq: targetAmount } },
                                { createdAt: { $lt: targetCreatedAt } }
                            ]
                        }
                    ]
                }
            },
            { $count: 'count' }
        ]);

        const finalRank = (superiorCountResult[0]?.count || 0) + 1;

        return {
            rank: finalRank,
            totalAmount: targetAmount.toString(),
            totalMiners,
            walletAddress: targetDoc.walletAddress,
            kycStatus: targetDoc.kycApplication?.status || 'NOT_APPLIED'
        };
    }
}
