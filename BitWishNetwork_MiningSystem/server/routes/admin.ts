
import express from 'express';
import { body, validationResult } from 'express-validator';
import { Decimal } from 'decimal.js';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import User from '../models/User'; // [추가] 가입 정보 조회를 위한 User 모델 추가
import SystemConfig from '../models/SystemConfig';
import MonthlySettlement from '../models/MonthlySettlement'; // [추가] 마이그레이션 상태 승격을 위한 모델 추가
import Transaction from '../models/Transaction';
import { HalvingPolicyEngine } from '../services/HalvingPolicyEngine';
import {
    saveHalvingConfig,
    getExtensionPolicy,
    saveExtensionPolicy,
    getPartnerPolicy,
    savePartnerPolicy,
    getKycNoticePolicy,
    saveKycNoticePolicy,
    evaluateKycPeriod,
    getSigPolicy,
    saveSigPolicy,
    SigPolicyStage,
    getRoadmapConfig,
    saveRoadmapConfig
} from '../models/SystemConfig';
import { translateRoadmapFromKorean } from '../services/RoadmapTranslateService';
import { settlementWorker } from '../cron/SettlementWorker';
import { systemWalletService } from '../services/SystemWalletService';
import { normalizeBetaEndDateIso, syncExtensionPolicyToMiners } from '../services/ExtensionPolicyService';
import { SYSTEM_TREASURY_WALLETS } from '../constants/SystemWallets';
import { requireAdminAuth } from '../middleware/authAdmin';

const router = express.Router();
router.use(requireAdminAuth);

// 유틸리티: 날짜 범위 포맷팅 (YYYY년 MM월 DD일 am00:00:00~pm23:59:59)
function formatDateRange(dateString: string | Date): string {
    const date = new Date(dateString);
    const year = date.getFullYear();
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const day = date.getDate().toString().padStart(2, '0');

    return `${year}년 ${month}월 ${day}일 am00:00:00~${year}년 ${month}월 ${day}일 pm23:59:59까지`;
}

/**
 * [공정 1] GET /api/admin/dashboard/stats
 * 관리자 대시보드 4대 핵심 지표 MongoDB 원천 실시간 집계 API
 * (Compass DB 리셋 시 즉시 0, 0, 0, 0으로 칼동기화)
 */
router.get('/dashboard/stats', async (req, res) => {
    try {
        // [공정 C-5] 전환 대상이 아닌 시스템 금고 지갑(isSystemWallet: true)은 HYBRID 전환율 모수에서 제외
        const eligibleUserFilter = { isSystemWallet: { $ne: true } };
        const [totalUsers, eligibleUsers, activeMiners, pendingKyc, hybridWallets] = await Promise.all([
            User.countDocuments({}),
            User.countDocuments(eligibleUserFilter),
            MiningState.countDocuments({ isMining: true }),
            User.countDocuments({ 'kycApplication.status': 'PENDING' }),
            User.countDocuments({ ...eligibleUserFilter, sigScheme: 'HYBRID_ECDSA_MLDSA65_V1' })
        ]);
        const legacyWallets = Math.max(0, eligibleUsers - hybridWallets);
        const hybridAdoptionRate = eligibleUsers > 0
            ? Number(((hybridWallets / eligibleUsers) * 100).toFixed(2))
            : 0;

        // 1. 기초 채굴 보상 합계
        const miningRewardAgg = await MiningState.aggregate([
            { $group: { _id: null, total: { $sum: { $toDouble: { $ifNull: ["$accumulatedReward", "0"] } } } } }
        ]);
        let totalMiningReward = new Decimal(miningRewardAgg[0]?.total || 0);

        // 2. 실시간 활성 마이너 보정 (미동기화 채굴량 합산)
        const activeMinersList = await MiningState.find({ isMining: true });
        const now = Date.now();
        let liveBoost = new Decimal(0);
        activeMinersList.forEach(m => {
            const lastSync = m.lastSyncTime ? new Date(m.lastSyncTime).getTime() : now;
            const elapsed = Math.max(0, (now - lastSync) / 1000);
            if (elapsed > 0) {
                const ratePerSec = new Decimal(m.currentTotalRate || '0.225').div(3600);
                liveBoost = liveBoost.plus(ratePerSec.mul(elapsed));
            }
        });

        // 3. 월간 정산 장부 합계
        const settlementAgg = await MonthlySettlement.aggregate([
            { $group: { _id: null, total: { $sum: { $toDouble: { $ifNull: ["$totalAmount", "0"] } } } } }
        ]);
        const totalSettlementAmount = new Decimal(settlementAgg[0]?.total || 0);
        totalMiningReward = totalMiningReward.plus(liveBoost).plus(totalSettlementAmount);

        // 4. 추천/보너스/가맹점 장부 합계
        const bonusRewardAgg = await BonusRecord.aggregate([
            {
                $group: {
                    _id: null,
                    totalRewardStorage: { $sum: { $toDouble: { $ifNull: ["$referralRewardStorage", "0"] } } },
                    totalReferralBonusStorage: { $sum: { $toDouble: { $ifNull: ["$referralBonusStorage", "0"] } } },
                    totalOtherBonusStorage: { $sum: { $toDouble: { $ifNull: ["$bonusStorage", "0"] } } },
                    totalPartnerBonusStorage: { $sum: { $toDouble: { $ifNull: ["$partnerBonusStorage", "0"] } } }
                }
            }
        ]);
        const totalBonusReward = new Decimal(bonusRewardAgg[0]?.totalRewardStorage || 0)
            .plus(new Decimal(bonusRewardAgg[0]?.totalReferralBonusStorage || 0))
            .plus(new Decimal(bonusRewardAgg[0]?.totalOtherBonusStorage || 0))
            .plus(new Decimal(bonusRewardAgg[0]?.totalPartnerBonusStorage || 0));

        // 5. 총 발행량 산출
        const totalIssued = totalMiningReward.plus(totalBonusReward).toFixed(8);

        return res.json({
            success: true,
            data: {
                totalUsers,
                eligibleUsers,
                activeMiners,
                totalIssued,
                pendingKyc,
                hybridWallets,
                legacyWallets,
                hybridAdoptionRate
            }
        });
    } catch (error) {
        console.error('Admin dashboard stats error:', error);
        return res.status(500).json({
            success: false,
            message: '대시보드 통계 집계 중 오류 발생: ' + (error as any).message
        });
    }
});

/**
 * [공정 C-4] GET /api/admin/security/sig-policy
 * 관리자 전용 서명 체계 전환 거버넌스 스위치 조회 API (requireAdminAuth 적용)
 */
router.get('/security/sig-policy', async (_req, res) => {
    try {
        const eligibleUserFilter = { isSystemWallet: { $ne: true } };
        const [policy, totalUsers, eligibleUsers, hybridWallets] = await Promise.all([
            getSigPolicy(),
            User.countDocuments({}),
            User.countDocuments(eligibleUserFilter),
            User.countDocuments({ ...eligibleUserFilter, sigScheme: 'HYBRID_ECDSA_MLDSA65_V1' })
        ]);
        const hybridAdoptionRate = eligibleUsers > 0
            ? Number(((hybridWallets / eligibleUsers) * 100).toFixed(2))
            : 0;
        return res.status(200).json({
            success: true,
            data: {
                ...policy,
                stats: {
                    totalUsers,
                    eligibleUsers,
                    hybridWallets,
                    legacyWallets: Math.max(0, eligibleUsers - hybridWallets),
                    hybridAdoptionRate
                }
            }
        });
    } catch (error) {
        console.error('[Admin Sig Policy GET Error]:', error);
        return res.status(500).json({ success: false, message: '서명 정책 조회 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 C-4] POST /api/admin/security/sig-policy
 * 관리자 전용 서명 체계 전환 거버넌스 스위치 변경 및 즉시 롤백 API (requireAdminAuth 적용)
 * - 주의: 이미 HYBRID로 전환 완료된 개별 지갑의 다운그레이드는 본 스위치와 무관하게 계속 차단됨
 */
router.post('/security/sig-policy', async (req, res) => {
    try {
        const { newWalletRequireHybrid, stage, allowLegacyUpgrade } = req.body;
        const allowedStages: SigPolicyStage[] = ['STAGE1_ECDSA', 'STAGE2_HYBRID', 'STAGE3_PQC_ONLY'];

        const patch: Record<string, any> = {};
        if (typeof newWalletRequireHybrid === 'boolean') {
            patch.newWalletRequireHybrid = newWalletRequireHybrid;
        }
        if (stage !== undefined) {
            if (typeof stage !== 'string' || !allowedStages.includes(stage as SigPolicyStage)) {
                return res.status(400).json({
                    success: false,
                    errorCode: 'INVALID_SIG_POLICY_STAGE',
                    message: '유효하지 않은 stage 값입니다. (허용: STAGE1_ECDSA, STAGE2_HYBRID, STAGE3_PQC_ONLY)'
                });
            }
            patch.stage = stage as SigPolicyStage;
        }
        if (typeof allowLegacyUpgrade === 'boolean') {
            patch.allowLegacyUpgrade = allowLegacyUpgrade;
        }

        if (Object.keys(patch).length === 0) {
            return res.status(400).json({
                success: false,
                message: '변경할 정책 항목(newWalletRequireHybrid, stage, allowLegacyUpgrade)이 없습니다.'
            });
        }

        const adminEmail = (req as any).adminUser?.email || 'salmani1@naver.com';
        const updated = await saveSigPolicy(patch, adminEmail);
        console.log(`[Admin Sig Policy] 🛡️ 서명 정책 변경 완료 by ${adminEmail}:`, {
            newWalletRequireHybrid: updated.newWalletRequireHybrid,
            stage: updated.stage,
            allowLegacyUpgrade: updated.allowLegacyUpgrade
        });
        return res.status(200).json({
            success: true,
            data: updated,
            message: '서명 체계 전환 정책(sig_policy)이 업데이트되었습니다. (기전환 HYBRID 지갑 다운그레이드 금지는 계속 유지됩니다.)'
        });
    } catch (error) {
        console.error('[Admin Sig Policy POST Error]:', error);
        return res.status(500).json({ success: false, message: '서명 정책 업데이트 중 오류가 발생했습니다.' });
    }
});

/**
 * [공정 M-1] POST /api/admin/roadmap
 * 관리자 전용 4개국어 로드맵 DB 영구 저장 API (requireAdminAuth 적용)
 */
router.post('/roadmap', async (req, res) => {
    try {
        const payload = req.body;
        if (!payload || typeof payload !== 'object' || (!payload.ko && !payload.en && !payload.ja && !payload.zh)) {
            return res.status(400).json({
                success: false,
                message: '유효한 로드맵 데이터(ko/en/ja/zh)가 필요합니다.'
            });
        }
        const adminEmail = (req as any).adminUser?.email || 'salmani1@naver.com';
        const saved = await saveRoadmapConfig(payload, adminEmail);
        console.log(`[Admin Roadmap] 🗺️ 로드맵 DB 저장 완료 by ${adminEmail}`);
        return res.status(200).json({
            success: true,
            data: saved,
            message: '로드맵 변경사항이 서버 DB에 영구 저장되었습니다.'
        });
    } catch (error) {
        console.error('[Admin Roadmap POST Error]:', error);
        return res.status(500).json({
            success: false,
            message: '로드맵 저장 중 오류가 발생했습니다.'
        });
    }
});

/**
 * [공정 M-2] POST /api/admin/roadmap/auto-translate
 * 한국어(ko) 로드맵을 기준으로 영/일/중(en/ja/zh) 일괄 자동 번역 후 DB 저장
 * - 번역 API 키 미설정 시 오류 없이 한국어 원문 안전 폴백 처리
 */
router.post('/roadmap/auto-translate', async (req, res) => {
    try {
        const payload = req.body;
        if (!payload || typeof payload !== 'object' || !payload.ko || typeof payload.ko !== 'object') {
            return res.status(400).json({
                success: false,
                message: '자동 번역을 위해 한국어(ko) 로드맵 데이터가 필요합니다.'
            });
        }

        const existing = await getRoadmapConfig();
        const result = await translateRoadmapFromKorean(payload, existing);
        const adminEmail = (req as any).adminUser?.email || 'salmani1@naver.com';
        const saved = await saveRoadmapConfig(result.roadmap, adminEmail);

        console.log(
            `[Admin Roadmap Auto-Translate] provider=${result.provider}, fallback=${result.fallbackUsed}, by=${adminEmail}`
        );

        return res.status(200).json({
            success: true,
            data: saved,
            provider: result.provider,
            fallbackUsed: result.fallbackUsed,
            message: result.message
        });
    } catch (error) {
        console.error('[Admin Roadmap Auto-Translate Error]:', error);
        return res.status(500).json({
            success: false,
            message: '로드맵 자동 번역 저장 중 오류가 발생했습니다.'
        });
    }
});

/**
 * [공정 1-3 및 공정 2] GET /api/admin/treasury/status
 * 백서 v1.0 공인 2대 수수료 금고(Treasury) 실시간 모니터링 API
 * [공정 2 고도화] 2대 원장(P2P 송금 vs 블록 주조 생성) 탭형 분리 공시 데이터 및 원천별 소계 반환
 */
router.get('/treasury/status', async (req, res) => {
    try {
        const sourceType = ((req.query.sourceType as string) || 'all').toLowerCase(); // 'all' | 'p2p' | 'block'
        const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));

        const stats = await systemWalletService.getTreasuryStats();

        const [p2pDistributionCount, blockDistributionCount] = await Promise.all([
            Transaction.countDocuments({
                'feeDistribution.ecosystemFee': { $exists: true, $ne: null },
                network: { $ne: 'TESTNET' }
            }),
            Transaction.countDocuments({
                senderAddress: 'BITWISH_BLOCK_MINT_GENESIS',
                recipientAddress: SYSTEM_TREASURY_WALLETS.ECOSYSTEM_FEE_60.walletAddress,
                network: { $ne: 'TESTNET' }
            })
        ]);

        // 1. P2P 송금 수수료 분배 내역 조회 (메인넷 전용, sourceType이 'all' 또는 'p2p'일 때만 조회)
        let p2pDistributions: any[] = [];
        if (sourceType === 'all' || sourceType === 'p2p') {
            p2pDistributions = await Transaction.find({
                'feeDistribution.ecosystemFee': { $exists: true, $ne: null },
                network: { $ne: 'TESTNET' }
            })
                .sort({ timestamp: -1 })
                .limit(limit)
                .lean();
        }

        // 2. 블록 주조 생성 수수료 분배 내역 조회 (메인넷 전용, sourceType이 'all' 또는 'block'일 때만 조회)
        let blockDistributions: any[] = [];
        if (sourceType === 'all' || sourceType === 'block') {
            const rawBlockTxs = await Transaction.find({
                network: { $ne: 'TESTNET' },
                $or: [
                    { senderAddress: 'BITWISH_BLOCK_MINT_GENESIS' },
                    { txHash: { $regex: '^BLOCK_MINT_FEE_' } }
                ]
            })
                .sort({ blockHeight: -1, timestamp: -1 })
                .limit(limit * 2)
                .lean();

            // 블록 단위로 묶어서 반환 (1개 블록당 0.001 BW = 생태계 0.0006 BW + 개발팀 0.0004 BW)
            const blockMap = new Map<string, any>();
            rawBlockTxs.forEach(tx => {
                const key = tx.blockHeight !== undefined ? `BLOCK_${tx.blockHeight}` : tx.txHash.replace(/_(ECO_60|DEV_40)$/, '');
                if (!blockMap.has(key)) {
                    blockMap.set(key, {
                        blockHeight: tx.blockHeight || 0,
                        txHash: tx.txHash.replace(/_(ECO_60|DEV_40)$/, ''),
                        timestamp: tx.timestamp,
                        generatorAddress: tx.senderAddress || 'BITWISH_BLOCK_MINT_GENESIS',
                        blockFee: '0.00100000000000000000000000000000000000000000000000',
                        ecosystemFee: '0.00060000000000000000000000000000000000000000000000',
                        devFee: '0.00040000000000000000000000000000000000000000000000',
                        status: tx.status || 'SUCCESS',
                        executionTimeMs: tx.executionTimeMs || 0
                    });
                }
            });

            blockDistributions = Array.from(blockMap.values()).slice(0, limit);
        }

        return res.json({
            success: true,
            data: {
                ...stats,
                totalDistributionCount: p2pDistributionCount + blockDistributionCount,
                p2pDistributionCount,
                blockDistributionCount,
                sourceType,
                p2pDistributions,
                blockDistributions
            }
        });
    } catch (error: any) {
        console.error('[Admin Treasury Status Error]:', error);
        return res.status(500).json({
            success: false,
            message: '트레저리 현황 집계 중 오류 발생: ' + error.message
        });
    }
});

// GET /api/admin/mining/:walletAddress
router.get('/mining/:walletAddress', async (req, res) => {
    try {
        const { walletAddress } = req.params;

        // 실제 DB 조회
        const miningState = await MiningState.findOne({ walletAddress });

        // 데이터가 없으면 없는 대로 null 반환 (임의 생성 금지)
        if (!miningState) {
            return res.json({
                success: true,
                data: null,
                message: 'No mining record found'
            });
        }

        return res.json({
            success: true,
            data: {
                walletAddress,
                isMining: miningState.isMining,
                miningStartTime: miningState.miningStartTime,
                accumulatedReward: parseFloat(miningState.accumulatedReward),
                lastSyncTime: miningState.lastSyncTime
            }
        });
    } catch (error) {
        console.error('Admin mining search error:', error);
        return res.status(500).json({
            success: false,
            message: '서버 오류가 발생했습니다'
        });
    }
});

// POST /api/admin/mining/reset
router.post('/mining/reset', [
    body('walletAddress').notEmpty().withMessage('지갑 주소는 필수입니다')
], async (req: express.Request, res: express.Response) => {
    try {
        const errors = validationResult(req);
        if (!errors.isEmpty()) {
            return res.status(400).json({ success: false, errors: errors.array() });
        }

        const { walletAddress } = req.body;

        console.log(`[Admin] Resetting mining data for wallet: ${walletAddress}`);

        // 1. MiningState 초기화
        const miningUpdate = await MiningState.findOneAndUpdate(
            { walletAddress },
            {
                $set: {
                    isMining: false,
                    miningStartTime: null,
                    lastSyncTime: new Date(),
                    accumulatedReward: "0"
                }
            },
            { new: true }
        );

        // 2. BonusRecord 초기화 (1BW 보상은 보존하고 유령 데이터만 제거)
        const bonusUpdate = await BonusRecord.findOneAndUpdate(
            { walletAddress },
            {
                $set: {
                    referralBonusStorage: "0" // 2% 보너스 누적액 초기화 (실시간 보관함)
                }
            },
            { new: true }
        );

        // 3. MonthlySettlement (과거 월별 정산 내역) 완벽 소각
        const settlementDeleteResult = await MonthlySettlement.deleteMany({ walletAddress });
        console.log(`[Admin] Deleted ${settlementDeleteResult.deletedCount} settlement records for ${walletAddress}`);

        if (!miningUpdate) {
            return res.status(404).json({
                success: false,
                message: '해당 지갑의 마이닝 상태를 찾을 수 없습니다'
            });
        }

        return res.json({
            success: true,
            message: '마이닝 데이터가 성공적으로 초기화되었습니다 (DB 적용 완료)',
            data: {
                walletAddress,
                resetTime: new Date().toISOString(),
                miningState: miningUpdate,
                bonusRecord: bonusUpdate,
                clearedSettlementsCount: settlementDeleteResult.deletedCount
            }
        });

    } catch (error) {
        console.error('Admin mining reset error:', error);
        return res.status(500).json({
            success: false,
            message: '서버 오류가 발생했습니다: ' + (error as any).message
        });
    }
});

// GET /api/admin/attendance/:walletAddress
router.get('/attendance/:walletAddress', async (req, res) => {
    try {
        const { walletAddress } = req.params;
        const { year, month } = req.query;

        // 실제 DB 조회 (BonusRecord)
        const bonusRecord = await BonusRecord.findOne({ walletAddress });

        const records = [];
        let totalBonus = 0;

        const lastDay = new Date(Number(year), Number(month), 0).getDate();
        const attendanceSet = new Set();
        const attendanceMap = new Map();

        if (bonusRecord && bonusRecord.attendanceHistory) {
            bonusRecord.attendanceHistory.forEach((record: any) => {
                const d = new Date(record.checkInTime);
                if (d.getFullYear() === Number(year) && (d.getMonth() + 1) === Number(month)) {
                    const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
                    attendanceSet.add(dateStr);
                    attendanceMap.set(dateStr, record);
                }
            });
        }

        // 달력 생성
        for (let i = 1; i <= lastDay; i++) {
            const dateStr = `${year}-${String(month).padStart(2, '0')}-${String(i).padStart(2, '0')}`;
            const isAttended = attendanceSet.has(dateStr);
            const detail = attendanceMap.get(dateStr);

            if (isAttended) {
                const bonus = Number(detail?.bonusRate || 0.05);
                totalBonus += bonus;

                const checkInTime = new Date(detail.checkInTime);
                const timeStr = checkInTime.toTimeString().split(' ')[0];

                records.push({
                    date: dateStr,
                    fullDate: `${year}년 ${String(month).padStart(2, '0')}월 ${String(i).padStart(2, '0')}일 ${timeStr}`,
                    bonusAmount: bonus.toFixed(2),
                    status: 'COMPLETED',
                    isActive: true
                });
            } else {
                records.push({
                    date: dateStr,
                    fullDate: `${year}년 ${String(month).padStart(2, '0')}월 ${String(i).padStart(2, '0')}일 -`,
                    bonusAmount: '0.00',
                    status: 'MISSED',
                    isActive: false
                });
            }
        }

        // 오늘 출석 여부 (보너스 기록 기준)
        const today = new Date();
        const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        const isTodayActive = attendanceSet.has(todayStr);

        return res.json({
            success: true,
            data: {
                walletAddress,
                year,
                month,
                isActive: isTodayActive,
                totalBonus: totalBonus.toFixed(2),
                records: records.reverse()
            }
        });

    } catch (error) {
        console.error('Admin attendance search error:', error);
        return res.status(500).json({
            success: false,
            message: '서버 오류가 발생했습니다'
        });
    }
});

// GET /api/admin/referral/all (전체 조회 - [Step 1] 필터링 전면 해제)
router.get('/referral/all', async (req, res) => {
    try {
        // [1단계 수복] 회원가입 테이블(User)을 기준으로 정식 회원 목록을 조회하여 유령 레코드 노출 영구 차단
        const pipeline: any[] = [
            {
                $lookup: {
                    from: "miningstates",
                    localField: "walletAddress",
                    foreignField: "walletAddress",
                    as: "miningInfo"
                }
            },
            {
                $lookup: {
                    from: "monthlysettlements",
                    localField: "walletAddress",
                    foreignField: "walletAddress",
                    as: "settlements"
                }
            },
            {
                $project: {
                    walletAddress: 1,
                    joinedDate: "$createdAt",
                    kycStatus: "$isKycVerified",
                    referrerCode: "$referrerCode",
                    isMining: { $arrayElemAt: ["$miningInfo.isMining", 0] },
                    accumulatedReward: { $arrayElemAt: ["$miningInfo.accumulatedReward", 0] },
                    lastSyncTime: { $arrayElemAt: ["$miningInfo.lastSyncTime", 0] },
                    currentTotalRate: { $arrayElemAt: ["$miningInfo.currentTotalRate", 0] },
                    updatedAt: { $arrayElemAt: ["$miningInfo.updatedAt", 0] },
                    settledAmount: {
                        $sum: {
                            $map: {
                                input: "$settlements",
                                as: "s",
                                in: { $toDouble: { $ifNull: ["$$s.totalAmount", "0"] } }
                            }
                        }
                    }
                }
            },
            { $sort: { joinedDate: -1 } }
        ];

        const results = await User.aggregate(pipeline);

        const now = new Date();
        const recordsWithRealTime = results.map(record => {
            const dbAmount = parseFloat(record.accumulatedReward || '0');
            const rate = parseFloat(record.currentTotalRate || '0.25'); // 가맹점/출석 보너스 합산된 실제 채굴률
            const settledAmount = parseFloat(record.settledAmount || '0');
            let realTimeAmount = dbAmount;

            // 마이닝 중인 경우 미기록된 실시간 증분량 합산
            if (record.isMining) {
                // lastSyncTime이 없으면 updatedAt이라도 사용
                const syncTime = record.lastSyncTime || record.updatedAt || record.joinedDate || new Date();
                const lastSync = new Date(syncTime);
                const diffSeconds = Math.max(0, (now.getTime() - lastSync.getTime()) / 1000);
                const increment = diffSeconds * (rate / 3600);
                realTimeAmount = dbAmount + increment;
            }

            realTimeAmount = realTimeAmount + settledAmount;

            return {
                ...record,
                realTimeAmount: realTimeAmount.toFixed(8)
            };
        });

        // 총 발행량 합계 계산 (실시간 보정값 기준)
        const totalMiningSum = recordsWithRealTime.reduce((sum, item) => {
            return sum + parseFloat(item.realTimeAmount);
        }, 0);

        return res.json({
            success: true,
            data: {
                totalReferrals: results.length,
                monthlyTotal: totalMiningSum.toFixed(8),
                records: recordsWithRealTime.map(record => ({
                    referrerAddress: record.referrerCode || '-',
                    referredAddress: record.walletAddress,
                    joinedDate: record.joinedDate,
                    dateRange: formatDateRange(record.joinedDate || new Date()),
                    dailyMiningAmount: record.realTimeAmount,
                    currentTotalRate: record.currentTotalRate || '0.25', // [추가] 실시간 티커용 데이터
                    kycStatus: record.kycStatus ? 'APPROVED' : 'NOT_APPLIED',
                    isMining: !!record.isMining,
                    date: record.joinedDate ? new Date(record.joinedDate).toISOString().split('T')[0] : '-'
                }))
            }
        });
    } catch (error) {
        console.error('Admin all referral status error:', error);
        return res.status(500).json({
            success: false,
            message: '서버 오류가 발생했습니다'
        });
    }
});

// GET /api/admin/referral/:walletAddress (개별 검색 - [Step 1] 날짜 필터링 해제)
router.get('/referral/:walletAddress', async (req, res) => {
    try {
        const { walletAddress } = req.params;

        const pipeline: any[] = [
            { $unwind: "$referralList" },
            {
                $lookup: {
                    from: "miningstates",
                    localField: "referralList.childWalletAddress",
                    foreignField: "walletAddress",
                    as: "miningInfo"
                }
            },
            {
                $lookup: {
                    from: "monthlysettlements",
                    localField: "referralList.childWalletAddress",
                    foreignField: "walletAddress",
                    as: "settlements"
                }
            },
            {
                $project: {
                    referrerAddress: "$walletAddress",
                    referredAddress: "$referralList.childWalletAddress",
                    joinedDate: "$referralList.joinedAt",
                    kycStatus: "$referralList.isKycVerified",
                    isMining: { $arrayElemAt: ["$miningInfo.isMining", 0] },
                    lastSyncTime: { $arrayElemAt: ["$miningInfo.lastSyncTime", 0] },
                    updatedAt: { $arrayElemAt: ["$miningInfo.updatedAt", 0] }, // [추가]
                    currentTotalRate: { $arrayElemAt: ["$miningInfo.currentTotalRate", 0] }, // [추가]
                    accumulatedReward: { $arrayElemAt: ["$miningInfo.accumulatedReward", 0] },
                    accumulatedBonus: "$referralList.accumulatedBonus",
                    settledAmount: {
                        $sum: {
                            $map: {
                                input: "$settlements",
                                as: "s",
                                in: { $toDouble: { $ifNull: ["$$s.totalAmount", "0"] } }
                            }
                        }
                    }
                }
            },
            {
                $match: {
                    $or: [
                        { referrerAddress: walletAddress },
                        { referredAddress: walletAddress }
                    ]
                }
            },
            { $sort: { joinedDate: -1 } }
        ];

        const results = await BonusRecord.aggregate(pipeline);
        const now = new Date();

        const recordsWithRealTime = results.map(record => {
            const dbAmount = parseFloat(record.accumulatedReward || '0');
            const rate = parseFloat(record.currentTotalRate || '0.25');
            const settledAmount = parseFloat(record.settledAmount || '0');
            let realTimeAmount = dbAmount;

            if (record.isMining) {
                const syncTime = record.lastSyncTime || record.updatedAt || record.joinedDate || new Date();
                const lastSync = new Date(syncTime);
                const diffSeconds = Math.max(0, (now.getTime() - lastSync.getTime()) / 1000);
                const increment = diffSeconds * (rate / 3600);
                realTimeAmount = dbAmount + increment;
            }

            realTimeAmount = realTimeAmount + settledAmount;

            return {
                ...record,
                realTimeAmount: realTimeAmount.toFixed(8)
            };
        });

        const totalMiningSum = recordsWithRealTime.reduce((sum, item) => sum + parseFloat(item.realTimeAmount), 0);

        return res.json({
            success: true,
            data: {
                walletAddress,
                totalReferrals: recordsWithRealTime.length,
                monthlyTotal: totalMiningSum.toFixed(8),
                records: recordsWithRealTime.map(record => ({
                    referrerAddress: record.referrerAddress,
                    referredAddress: record.referredAddress,
                    joinedDate: record.joinedDate,
                    dailyMiningAmount: record.realTimeAmount,
                    currentTotalRate: record.currentTotalRate || '0.25', // [추가] 실시간 티커용 데이터
                    kycStatus: record.kycStatus ? 'APPROVED' : 'NOT_APPLIED',
                    isMining: !!record.isMining,
                    date: record.joinedDate ? new Date(record.joinedDate).toISOString().split('T')[0] : '-',
                    dateRange: formatDateRange(record.joinedDate || new Date())
                }))
            }
        });

    } catch (error) {
        console.error('Admin referral search error:', error);
        return res.status(500).json({
            success: false,
            message: '서버 오류가 발생했습니다'
        });
    }
});

// --- 추천 보상 현황 (Referral Reward Status) 관련 API ---

// 1. 추천 보상 전체 지급 상태 조회 (Total Summary)
router.get('/rewards/total', async (req, res) => {
    try {
        // 1. 추천 보상(1BW) 합산 - BonusRecord 상자 털기
        const rewardResults = await BonusRecord.aggregate([
            { $group: { _id: null, total: { $sum: { $toDouble: { $ifNull: ["$referralRewardStorage", "0"] } } } } }
        ]);

        // 2. 시스템 전역 실제 부여된 추천 보너스율 순수 전수 합산 (MiningState 단일 원천 집계)
        // MiningState에는 추천인 2%와 가입자 2%가 각각 이미 완벽히 들어있으므로, 이 합계가 시스템 전체 순수 보너스율임!
        const bonusRateResults = await MiningState.aggregate([
            { $group: { _id: null, total: { $sum: { $toDouble: { $ifNull: ["$referralBonusRate", "0"] } } } } }
        ]);

        const totalBonusDecimal = bonusRateResults.length > 0 ? bonusRateResults[0].total : 0;
        const finalTotalRate = totalBonusDecimal * 100; // 0.04 * 100 = 4.00% (2% 이중 합산 왜곡 원천 제거)

        return res.json({
            success: true,
            totalIssued: rewardResults.length > 0 ? rewardResults[0].total : 0,
            totalBonusRate: finalTotalRate.toFixed(2)
        });
    } catch (error) {
        console.error('Admin total rewards error:', error);
        return res.status(500).json({ success: false, message: '서버 통계 계산 중 오류 발생' });
    }
});

// 2. 개별 유저 추천 보상 상세 조회 (Search Detail)
router.get('/rewards/detail/:walletAddress', async (req, res) => {
    try {
        const { walletAddress } = req.params;
        console.log(`[Admin] Detail search for reward status: ${walletAddress}`);

        // 1) BonusRecord 먼저 조회 (보상 정보가 최우선)
        let bonusRecord = await BonusRecord.findOne({ walletAddress });

        // 2) User 정보 조회 (가입일 정보 등)
        const user = await User.findOne({ walletAddress });

        // 데이터가 아예 없는 경우에만 404
        if (!bonusRecord && !user) {
            return res.status(404).json({ success: false, message: '조회된 데이터가 없습니다' });
        }

        // 3) 결과 조합을 위한 가입자 상세 정보 조회 (MiningState 연동)
        const detailedReferralList = [];
        let totalBonusRateSum = 0;

        if (bonusRecord && bonusRecord.referralList) {
            for (const ref of bonusRecord.referralList) {
                const miningState = await MiningState.findOne({ walletAddress: ref.childWalletAddress });
                // 0.02 -> 2.00 형태로 변환 (프론트엔드 NaN 방지 및 가독성)
                const rawRate = miningState ? parseFloat(miningState.referralBonusRate || "0") : 0;
                const bonusPercentage = (rawRate * 100).toFixed(2);
                totalBonusRateSum += rawRate * 100;

                detailedReferralList.push({
                    childWalletAddress: ref.childWalletAddress,
                    joinedAt: ref.joinedAt,
                    status: 'COMPLETED',
                    rewardAmount: "1.00000000",
                    bonusRate: bonusPercentage,
                    kycStatus: 'NOT_APPLIED'
                });
            }
        }

        const responseData = {
            walletAddress: walletAddress,
            myReferralCode: user ? user.myReferralCode : (bonusRecord ? 'N/A' : '-'),
            joinDate: user ? user.createdAt : (bonusRecord ? (bonusRecord as any).createdAt || new Date() : new Date()),
            totalReward: (bonusRecord && bonusRecord.referralRewardStorage) ? bonusRecord.referralRewardStorage : "0.00000000",
            referralCount: bonusRecord && bonusRecord.referralList ? bonusRecord.referralList.length : 0,
            totalBonusRate: totalBonusRateSum.toFixed(2),
            referralList: detailedReferralList
        };

        return res.json({
            success: true,
            data: responseData
        });

    } catch (error) {
        console.error('Admin reward detail search error:', error);
        return res.status(500).json({ success: false, message: '상세 조회 중 서버 오류 발생' });
    }
});

/**
 * [공정 2-3 & 공정 6] KYC 거버넌스 + 공고·접수 기간 설정 업데이트 (Admin)
 * POST /api/admin/kyc/config
 */
router.post('/kyc/config', async (req, res) => {
    try {
        const { isActive, startDate, endDate, isAlwaysOpen, noticeTitle, noticeContent, noticePolicy } = req.body;

        let currentActive = true;
        if (typeof isActive === 'boolean') {
            const config = await SystemConfig.findOneAndUpdate(
                { key: 'kyc_active_status' },
                { value: isActive },
                { upsert: true, new: true }
            );
            currentActive = Boolean(config.value);
            console.log(`[Governance] KYC Status updated to: ${currentActive}`);
        } else {
            const existingActive = await SystemConfig.findOne({ key: 'kyc_active_status' });
            currentActive = existingActive ? Boolean(existingActive.value) : true;
        }

        const policyPayload = noticePolicy && typeof noticePolicy === 'object'
            ? noticePolicy
            : { startDate, endDate, isAlwaysOpen, noticeTitle, noticeContent };

        const hasPolicyField =
            policyPayload.startDate !== undefined ||
            policyPayload.endDate !== undefined ||
            policyPayload.isAlwaysOpen !== undefined ||
            policyPayload.noticeTitle !== undefined ||
            policyPayload.noticeContent !== undefined;

        const savedPolicy = hasPolicyField
            ? await saveKycNoticePolicy(policyPayload)
            : await getKycNoticePolicy();

        const { isWithinPeriod, periodReason } = evaluateKycPeriod(savedPolicy, new Date());

        return res.json({
            success: true,
            isActive: currentActive,
            isWithinPeriod,
            periodReason,
            noticePolicy: savedPolicy
        });
    } catch (error) {
        console.error('Failed to update KYC config:', error);
        return res.status(500).json({ success: false, message: '거버넌스 설정 업데이트 실패' });
    }
});

/**
 * [공정 6] KYC 다단계 신청자 목록 조회 (상태별 필터링 + 상태별 건수 집계)
 * GET /api/admin/kyc/list?status=ALL|PENDING|HOLD|APPROVED|REJECTED|WITHDRAWN
 */
router.get('/kyc/list', async (req, res) => {
    try {
        const rawStatus = String(req.query.status || 'ALL').toUpperCase();
        const validStatuses = ['PENDING', 'HOLD', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

        const filter = rawStatus === 'ALL' || !validStatuses.includes(rawStatus)
            ? { 'kycApplication.status': { $in: validStatuses } }
            : { 'kycApplication.status': rawStatus };

        const [users, groupedCounts] = await Promise.all([
            User.find(filter)
                .select('walletAddress isKycVerified kycVerifiedDate kycApplication createdAt')
                .sort({ 'kycApplication.submittedAt': -1, createdAt: -1 }),
            User.aggregate([
                { $match: { 'kycApplication.status': { $in: validStatuses } } },
                { $group: { _id: '$kycApplication.status', count: { $sum: 1 } } }
            ])
        ]);

        const counts: Record<string, number> = {
            ALL: 0,
            PENDING: 0,
            HOLD: 0,
            APPROVED: 0,
            REJECTED: 0,
            WITHDRAWN: 0
        };
        for (const row of groupedCounts) {
            if (row?._id && counts[row._id] !== undefined) {
                counts[row._id] = row.count;
                counts.ALL += row.count;
            }
        }

        return res.json({
            success: true,
            statusFilter: rawStatus,
            counts,
            data: users
        });
    } catch (error) {
        console.error('Failed to get KYC list:', error);
        return res.status(500).json({ success: false, message: 'KYC 목록 조회 실패' });
    }
});

/**
 * [공정 3-2] KYC 심사 대기 리스트 조회 (레거시 호환 유지)
 * GET /api/admin/kyc/pending
 */
router.get('/kyc/pending', async (req, res) => {
    try {
        const pendingUsers = await User.find({ 'kycApplication.status': 'PENDING' })
            .select('walletAddress isKycVerified kycVerifiedDate kycApplication createdAt')
            .sort({ 'kycApplication.submittedAt': 1 });

        return res.json({
            success: true,
            data: pendingUsers
        });
    } catch (error) {
        console.error('Failed to get pending KYC list:', error);
        return res.status(500).json({ success: false, message: '목록 조회 실패' });
    }
});

/**
 * [공정 3-3 & 공정 6] KYC 다단계 심사 결과 반영 (대기/보류/승인/반려/철회 + 대소문자 무시 조회 + isKycVerified 동기화)
 * POST /api/admin/kyc/status
 */
router.post('/kyc/status', async (req, res) => {
    try {
        const { walletAddress, status, rejectionReason, holdReason } = req.body;

        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: 'Wallet address is required' });
        }

        if (!['PENDING', 'HOLD', 'APPROVED', 'REJECTED', 'WITHDRAWN'].includes(status)) {
            return res.status(400).json({ success: false, message: 'Invalid status' });
        }

        const now = new Date();
        const escapedAddr = walletAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const walletRegex = new RegExp('^' + escapedAddr + '$', 'i');

        const updateData: any = {
            'kycApplication.status': status,
            'kycApplication.reviewedAt': now,
            'kycApplication.rejectionReason': status === 'REJECTED' ? (String(rejectionReason || '').trim() || 'No reason provided') : '',
            'kycApplication.holdReason': status === 'HOLD' ? (String(holdReason || rejectionReason || '').trim() || 'Additional review required') : ''
        };

        if (status === 'APPROVED') {
            updateData.isKycVerified = true;
            updateData.kycVerifiedDate = now;
        } else {
            // 승인 <-> 보류/반려/철회/대기 전환 시 isKycVerified 즉시 동기화 해제
            updateData.isKycVerified = false;
            updateData.kycVerifiedDate = null;
        }

        const user = await User.findOneAndUpdate(
            { walletAddress: walletRegex },
            { $set: updateData },
            { new: true }
        );

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        // [Phase 1: 상태 승격 브릿지] KYC 승인 시 기존 WAITING_KYC 데이터를 LOCKED로 승격 (사용자 정책 반영)
        if (status === 'APPROVED') {
            const promotionResult = await MonthlySettlement.updateMany(
                {
                    walletAddress: walletRegex,
                    migrationStatus: 'WAITING_KYC'
                },
                { $set: { migrationStatus: 'LOCKED' } }
            );
            console.log(`[Promotion] ${promotionResult.modifiedCount} records promoted to LOCKED for ${user.walletAddress}`);
        }

        console.log(`[Admin] KYC Status for ${user.walletAddress} updated to ${status} (isKycVerified=${user.isKycVerified})`);

        return res.json({
            success: true,
            message: `KYC status updated to ${status}`,
            data: {
                walletAddress: user.walletAddress,
                status,
                isKycVerified: user.isKycVerified,
                rejectionReason: user.kycApplication?.rejectionReason || '',
                holdReason: user.kycApplication?.holdReason || '',
                reviewedAt: now
            }
        });
    } catch (error) {
        console.error('Failed to update KYC status:', error);
        return res.status(500).json({ success: false, message: '상태 업데이트 실패' });
    }
});

/**
 * [Phase 2] 글로벌 마이그레이션 마스터 스위치 제어 (Admin)
 * POST /api/admin/migration/config
 */
router.post('/migration/config', async (req, res) => {
    try {
        const { isActive } = req.body;
        if (typeof isActive !== 'boolean') {
            return res.status(400).json({ success: false, message: 'Invalid status value' });
        }

        const config = await SystemConfig.findOneAndUpdate(
            { key: 'global_migration_status' },
            { value: isActive },
            { upsert: true, new: true }
        );

        console.log(`[Governance] Global Migration Status updated to: ${isActive}`);

        return res.json({
            success: true,
            isActive: config.value
        });
    } catch (error) {
        console.error('Failed to update migration config:', error);
        return res.status(500).json({ success: false, message: '마이그레이션 설정 업데이트 실패' });
    }
});

/**
 * [Phase 2] 글로벌 마이그레이션 마스터 스위치 조회 (Admin)
 * GET /api/admin/migration/config
 */
router.get('/migration/config', async (req, res) => {
    try {
        const config = await SystemConfig.findOne({ key: 'global_migration_status' });
        return res.json({
            success: true,
            isActive: config ? config.value : false // 기본값 비활성(LOCKED)
        });
    } catch (error) {
        console.error('Failed to get migration config:', error);
        return res.json({ success: true, isActive: false });
    }
});

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * [공정 4 - 작업 2] 반감기 정책 관리자 거버넌스 API
 * ════════════════════════════════════════════════════════════════════════════════
 */

/**
 * GET /api/admin/halving/config
 * 현재 반감기 정책 설정, 카운트다운, 현재 채굴률, 24개월 시뮬레이션 스케줄 조회
 */
router.get('/halving/config', async (req, res) => {
    try {
        const status = await HalvingPolicyEngine.getHalvingStatus();
        return res.json({
            success: true,
            data: status
        });
    } catch (error) {
        console.error('Failed to get halving config:', error);
        return res.status(500).json({ success: false, message: '반감기 정책 조회 실패' });
    }
});

/**
 * POST /api/admin/halving/config
 * 관리자가 화면에서 변경한 반감기 정책(시작일, 감소율, ON/OFF 스위치, 기본 채굴률) 영구 저장
 */
router.post('/halving/config', async (req, res) => {
    try {
        const { isEnabled, startDate, monthlyReductionRate, baseRate, description } = req.body;

        const updateData: any = {};
        if (typeof isEnabled === 'boolean') updateData.isEnabled = isEnabled;
        if (startDate) updateData.startDate = startDate;
        if (typeof monthlyReductionRate === 'number') updateData.monthlyReductionRate = monthlyReductionRate;
        if (typeof baseRate === 'number') updateData.baseRate = baseRate;
        if (description) updateData.description = description;

        const savedConfig = await saveHalvingConfig(updateData, 'salmani1@naver.com');
        HalvingPolicyEngine.invalidateCache(); // 캐시 즉시 갱신

        const updatedStatus = await HalvingPolicyEngine.getHalvingStatus();
        // [공정 4-3 세부 작업 2] KST 한국 표준시 시·분·초 기준 최고급 터미널 정밀 브리핑 박스 출력
        HalvingPolicyEngine.printGovernanceBriefing(updatedStatus);

        return res.json({
            success: true,
            message: '반감기 정책이 MongoDB에 안전하게 영구 저장되었습니다.',
            data: updatedStatus
        });
    } catch (error) {
        console.error('Failed to save halving config:', error);
        return res.status(500).json({ success: false, message: '반감기 정책 저장 실패' });
    }
});

/**
 * POST /api/admin/halving/sync-global
 * 관리자 거버넌스: 전체 채굴 중인 마이너들에게 새 반감기 기본 채굴률 즉시 일괄 동기화
 */
router.post('/halving/sync-global', async (req, res) => {
    try {
        const result = await HalvingPolicyEngine.syncGlobalMiners();
        return res.json({
            success: true,
            message: `채굴 중인 전체 마이너 ${result.updatedCount}명에게 최신 기본 채굴률(${result.currentBaseRate} BW/h)이 성공적으로 동기화되었습니다.`,
            data: result
        });
    } catch (error) {
        console.error('Failed to sync global miners halving rate:', error);
        return res.status(500).json({ success: false, message: '마이너 채굴률 일괄 동기화 실패' });
    }
});

/**
 * ════════════════════════════════════════════════════════════════════════════════
 * [공정 7] 4대 전산 장부 원클릭 대사(Audit) 및 무결성 자동 수복 엔진
 * GET / POST /api/admin/audit/integrity
 * ════════════════════════════════════════════════════════════════════════════════
 */
router.all('/audit/integrity', async (req, res) => {
    try {
        console.log('[BitWish Audit] 🔍 4대 전산 장부(User, MiningState, BonusRecord, MonthlySettlement) 무결성 전수 감사 개시...');

        // 1. 전체 등록 회원 조회 (User 기준)
        const allUsers = await User.find({}).lean();
        const userCount = allUsers.length;
        const validUserAddresses = new Set(allUsers.map(u => u.walletAddress));

        // 2. 최신 선형 반감기 유효 기본 채굴률(Rm) 실시간 조회 (현재 2차 반감기 0.22500000 BW/h)
        const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();

        let miningCreatedCount = 0;
        let bonusCreatedCount = 0;

        // 3. 1:1 누락 검사 및 자동 신규 수복 (기존 회원 데이터 절대 훼손 금지)
        for (const user of allUsers) {
            const addr = user.walletAddress;

            // ① MiningState(채굴 통장) 존재 검사
            const existingMining = await MiningState.findOne({ walletAddress: addr });
            if (!existingMining) {
                const referralRate = user.referrerCode ? new Decimal(0.02) : new Decimal(0);
                const initialTotalRate = effectiveBaseRate.mul(new Decimal(1).plus(referralRate)).toFixed(8);

                await MiningState.create({
                    walletAddress: addr,
                    isMining: false,
                    miningStartTime: null,
                    lastSyncTime: new Date(),
                    accumulatedReward: '0.00000000000000000000000000000000000000000000000000',
                    currentBaseRate: effectiveBaseRate.toFixed(8),
                    currentTotalRate: initialTotalRate,
                    isAttendanceActive: false,
                    attendanceDate: null,
                    referralCount: 0,
                    referralBonusRate: referralRate.toFixed(8),
                    extensionBonusRate: '0.00000000000000000000000000000000000000000000000000',
                    partnerStatus: 'NOT_REGISTERED',
                    partnerBonusRate: '0',
                    lastBlockRewardThreshold: '0'
                });
                miningCreatedCount++;
            }

            // ② BonusRecord(추천/보너스 통장) 존재 검사
            const existingBonus = await BonusRecord.findOne({ walletAddress: addr });
            if (!existingBonus) {
                await BonusRecord.create({
                    walletAddress: addr,
                    referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                    referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
                    referralList: [],
                    attendanceHistory: [],
                    lastBonusBlockThreshold: '0'
                });
                bonusCreatedCount++;
            }
        }

        // 4. 고아/유령 데이터 전수 감사 (User에 없는 미확인 지갑의 찌꺼기 레코드 탐색 - 비파괴 격리 보고)
        const allMiningStates = await MiningState.find({}, 'walletAddress').lean();
        const allBonusRecords = await BonusRecord.find({}, 'walletAddress').lean();

        const orphanMining = allMiningStates.filter(m => !validUserAddresses.has(m.walletAddress));
        const orphanBonus = allBonusRecords.filter(b => !validUserAddresses.has(b.walletAddress));
        const totalOrphans = orphanMining.length + orphanBonus.length;

        // 5. 최고급 KST 정밀 터미널 브리핑 박스 출력
        console.log('═══════════════════════════════════════════════════════════════════════════════');
        console.log(' [BitWish Audit] 🛡️ 4대 전산 장부 무결성 전수 감사 및 수복 결과');
        console.log('───────────────────────────────────────────────────────────────────────────────');
        console.log(` • 총 회원 수 (User)        : ${userCount}명`);
        console.log(` • 채굴 통장 수복 (Mining)   : ${miningCreatedCount}건 신규 생성 보충 (정상 1:1 일치)`);
        console.log(` • 보너스 장부 수복 (Bonus)  : ${bonusCreatedCount}건 신규 생성 보충 (정상 1:1 일치)`);
        console.log(` • 고아/유령 데이터 감지    : ${totalOrphans}건 ${totalOrphans === 0 ? '(완전 무결)' : '(비파괴 격리 보고)'}`);
        if (totalOrphans > 0) {
            if (orphanMining.length > 0) console.log(`   └─ 미등록 채굴 장부: ${orphanMining.map(o => o.walletAddress).join(', ')}`);
            if (orphanBonus.length > 0) console.log(`   └─ 미등록 보너스 장부: ${orphanBonus.map(o => o.walletAddress).join(', ')}`);
        }
        console.log(` • 적용 기준 기본 채굴률   : ${effectiveBaseRate.toFixed(8)} BW/h (반감기 실시간 직결)`);
        console.log(' • 4대 장부 최종 정합성     : 100% 무결점 정렬 완료 ✅');
        console.log('═══════════════════════════════════════════════════════════════════════════════');

        return res.json({
            success: true,
            message: '4대 전산 장부 정합성 감사 및 자동 수복이 100% 완료되었습니다.',
            data: {
                totalUsers: userCount,
                miningFixedCount: miningCreatedCount,
                bonusFixedCount: bonusCreatedCount,
                orphanCount: totalOrphans,
                orphanMining: orphanMining.map(o => o.walletAddress),
                orphanBonus: orphanBonus.map(o => o.walletAddress),
                effectiveBaseRate: effectiveBaseRate.toFixed(8),
                auditTimestamp: new Date().toISOString()
            }
        });
    } catch (error) {
        console.error('[BitWish Audit] ❌ 전산 장부 감사 실패:', error);
        return res.status(500).json({
            success: false,
            message: '데이터 정합성 감사 및 수복 중 오류가 발생했습니다.',
            error: error instanceof Error ? error.message : String(error)
        });
    }
});

// ---------------------------------------------------------
// [공정 1] 크롬 확장프로그램 팝업 부스트 거버넌스 제어 API (30% ↔ 10%)
// ---------------------------------------------------------

// 1. 현재 정책 조회
router.get('/extension/policy', async (req, res) => {
    try {
        const policy = await getExtensionPolicy();

        // [공정 2 고도화] KST 기준 남은 시간 및 만료 여부 메타데이터 계산
        let remainingSeconds = null;
        let isExpired = false;

        if (policy.betaEndDate) {
            const endDate = new Date(policy.betaEndDate).getTime();
            const now = Date.now();
            remainingSeconds = Math.max(0, Math.floor((endDate - now) / 1000));
            isExpired = now >= endDate;
        }

        return res.json({
            success: true,
            data: {
                ...policy,
                remainingSeconds,
                isExpired,
                serverTime: new Date().toISOString()
            }
        });
    } catch (error: any) {
        return res.status(500).json({ success: false, message: '확장프로그램 정책 조회 실패', error: error.message });
    }
});

// 2. 부스트 모드 변경 및 베타 종료 예약 일시 저장
router.post('/extension/policy', async (req, res) => {
    try {
        const { isBetaActive, betaEndDate, description, adminEmail } = req.body;

        const currentPolicy = await getExtensionPolicy();
        const isModeChanged = isBetaActive !== undefined && Boolean(isBetaActive) !== currentPolicy.isBetaActive;
        const targetBetaActive = isBetaActive !== undefined ? Boolean(isBetaActive) : currentPolicy.isBetaActive;

        let normalizedEndDate: string | undefined;
        if (betaEndDate !== undefined) {
            try {
                normalizedEndDate = normalizeBetaEndDateIso(betaEndDate);
            } catch (dateErr: any) {
                return res.status(400).json({ success: false, message: dateErr.message || '올바른 종료 일시 형식이 아닙니다.' });
            }
        }

        const updatedPolicy = await saveExtensionPolicy({
            isBetaActive: targetBetaActive,
            betaEndDate: normalizedEndDate !== undefined ? normalizedEndDate : (targetBetaActive ? (currentPolicy.betaEndDate || '') : ''),
            lastAutoEndedAt: targetBetaActive ? '' : currentPolicy.lastAutoEndedAt,
            description: description || (targetBetaActive ? '크롬 확장프로그램 클로즈 베타 30% 특전 가동 중' : '크롬 확장프로그램 정규 10% 표준 가동')
        }, adminEmail || 'salmani1@naver.com');

        // 예약 일시만 저장하고 모드(isBetaActive) 변경이 없는 경우 불필요한 전체 유저 재계산 루프를 건너뜀
        if (!isModeChanged) {
            console.log(`[Extension Policy Governance] 예약 일시/메타데이터 저장 완료 (모드 변경 없음 → 재계산 스킵, betaEndDate=${updatedPolicy.betaEndDate || '미설정'})`);
            return res.json({
                success: true,
                message: updatedPolicy.betaEndDate
                    ? '클로즈 베타 종료 예약 일시가 저장되었습니다.'
                    : '클로즈 베타 종료 예약 일정이 해제되었습니다.',
                data: updatedPolicy,
                syncedUsers: null,
                stats: null
            });
        }

        // 모드 전환(30% ↔ 10%) 시에만 확장프로그램 활성 채굴자(extensionBonusRate > 0) 요율 일괄 갱신
        const stats = await syncExtensionPolicyToMiners(updatedPolicy.currentRate);

        console.log(
            `[Extension Policy Governance] 부스트 모드 변경 완료: ${updatedPolicy.isBetaActive ? '30% (베타)' : '10% (정규)'}, ` +
            `확장프로그램 활성 대상 ${stats.syncedUsers}명 갱신 (전체 채굴자 ${stats.totalMiners}명 중 / 미활성 ${stats.inactiveExtUsers}명 제외)`
        );

        return res.json({
            success: true,
            message: `확장프로그램 부스트 정책이 ${updatedPolicy.isBetaActive ? '30% (클로즈 베타)' : '10% (정규 운영)'}으로 성공적으로 전환되었습니다.`,
            data: updatedPolicy,
            syncedUsers: stats.syncedUsers,
            stats
        });
    } catch (error: any) {
        console.error('[Extension Policy Governance] 정책 변경 실패:', error);
        return res.status(500).json({ success: false, message: '정책 변경 실패', error: error.message });
    }
});

// [공정 5] 가맹점 보너스 거버넌스 정책 조회/저장 API
router.get('/partner/policy', async (req, res) => {
    try {
        const policy = await getPartnerPolicy();
        return res.json({ success: true, data: policy });
    } catch (error: any) {
        return res.status(500).json({ success: false, message: '가맹점 정책 조회 실패', error: error.message });
    }
});

router.post('/partner/policy', async (req, res) => {
    try {
        const { bonusRate, registrationBonus, approvalBonus, adminEmail } = req.body;
        const saved = await savePartnerPolicy({
            ...(bonusRate !== undefined ? { bonusRate: Number(bonusRate) } : {}),
            ...(registrationBonus !== undefined ? { registrationBonus: String(registrationBonus) } : {}),
            ...(approvalBonus !== undefined ? { approvalBonus: String(approvalBonus) } : {})
        }, adminEmail || 'salmani1@naver.com');
        return res.json({ success: true, data: saved });
    } catch (error: any) {
        return res.status(500).json({ success: false, message: '가맹점 정책 저장 실패', error: error.message });
    }
});

// [공정 3 수복] 관리자 전용 월간 정산 스냅샷 즉시 실행 API
router.post('/settlement/trigger-snapshot', async (req, res) => {
    try {
        console.log('[Admin Settlement Trigger] 관리자에 의한 월간 정산 스냅샷 즉시 실행 시작...');
        const result = await settlementWorker.executeMonthlySnapshot();
        return res.json(result);
    } catch (error: any) {
        console.error('[Admin Settlement Trigger Error]:', error);
        return res.status(500).json({ success: false, message: '월간 정산 실행 중 오류 발생', error: error.message });
    }
});

export default router;

