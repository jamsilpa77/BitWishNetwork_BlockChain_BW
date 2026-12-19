import MiningState from '../models/MiningState';
import User from '../models/User';
import express from 'express';
import { requireWalletAuth, signWalletJwt } from '../middleware/authWallet';
import { miningController } from '../controllers/MiningController';
import * as bip39 from 'bip39';
import * as crypto from 'crypto';

const router = express.Router();

// 마이닝 시작
router.post('/start', requireWalletAuth, (req, res) => miningController.startMining(req, res));

// 마이닝 정지
router.post('/stop', requireWalletAuth, (req, res) => miningController.stopMining(req, res));

// 마이닝 데이터 동기화 (30초 주기)
router.post('/sync', requireWalletAuth, (req, res) => miningController.syncMiningData(req, res));

// [공정 3단계] 월별 정산 이력 조회 API
router.get('/history/:walletAddress', requireWalletAuth, (req, res) => miningController.getMiningHistory(req, res));

// 사용자 상태 조회 (초기 접속 시)
// 사용자 상태 조회 (초기 접속 시) - [실시간 시간 및 KYC 날짜 무결성 보정 패치]
router.get('/status/:walletAddress', requireWalletAuth, async (req, res) => {
    const { walletAddress } = req.params;

    // 기존 Express의 res.json 전송 함수를 임시 가로챕니다.
    const originalJson = res.json.bind(res);

    (res as any).json = async function (body: any) {
        try {
            if (body && body.success && body.data) {
                // 1. DB에서 해당 지갑의 실제 마이닝 시작 시각(miningStartTime)을 가져옵니다.
                const state = await MiningState.findOne({
                    walletAddress: { $regex: new RegExp("^" + walletAddress + "$", "i") }
                });

                // 2. DB에서 해당 지갑의 실제 KYC 승인 날짜(kycVerifiedDate)를 가져옵니다.
                const userObj = await User.findOne({
                    walletAddress: { $regex: new RegExp("^" + walletAddress + "$", "i") }
                });

                // 3. 기존 컨트롤러의 가짜 기본값 대신 실제 데이터베이스 참값을 실시간 매핑합니다.
                body.data.miningStartedAt = state && state.miningStartTime ? state.miningStartTime.toISOString() : '';
                body.data.kycVerifiedDate = userObj && userObj.kycVerifiedDate ? userObj.kycVerifiedDate.toISOString() : null;
            }
        } catch (err) {
            console.error('[API Interceptor Error] 시간 무결성 보정 실패:', err);
        }
        return originalJson(body);
    };

    return miningController.getUserStatus(req, res);
});

// [4단계 핵심] 익스플로러 전수 조사 (페이징/검색) 및 통계 API
router.get('/global-stats', async (req, res) => {
    try {
        const MonthlySettlement = require('../models/MonthlySettlement').default;
        const Decimal = require('decimal.js');
        const page = parseInt(req.query.page as string) || 1;
        const search = (req.query.search as string || '').trim();
        const limit = 30;
        const skip = (page - 1) * limit;
        const SystemConfig = require('../models/SystemConfig').default;

        // [Phase 2 & 공정 2 수복] 글로벌 마이그레이션 활성화 여부 체크
        // 실제 온체인 이관(UNLOCKED/MIGRATED 집행)은 isGlobalActive === true일 때만 실행하되,
        // 익스플로러 대기자 목록(KYC 승인 후 15일 카운팅 현황) 및 지갑 조회는 스위치 상태와 무관하게 상시 공개함.
        const migrationConfig = await SystemConfig.findOne({ key: 'global_migration_status' });
        const isGlobalActive = migrationConfig ? Boolean(migrationConfig.value) : false;

        Decimal.set({ precision: 50 });
        const now = new Date();
        const timelockDuration = 15 * 24 * 60 * 60 * 1000;
        const User = require('../models/User').default;

        // 1. [공정 2 & 공정 4-1] 단일 기준일 max(settledAt, kycVerifiedDate) + 15일 기반 자동 잠금 해제 및 1:1 마그 에어드롭
        if (isGlobalActive) {
            const { migrationAirdropService } = require('../services/MigrationAirdropService');
            const verifiedUsers = await User.find({ isKycVerified: true, kycVerifiedDate: { $exists: true }, isSystemWallet: { $ne: true } });

            for (const user of verifiedUsers) {
                const kycTime = user.kycVerifiedDate ? new Date(user.kycVerifiedDate).getTime() : 0;
                const lockedSettlements = await MonthlySettlement.find({
                    walletAddress: { $regex: new RegExp("^" + user.walletAddress.trim() + "$", "i") },
                    migrationStatus: 'LOCKED'
                });

                for (const settlement of lockedSettlements) {
                    const settledTime = settlement.settledAt
                        ? new Date(settlement.settledAt).getTime()
                        : (settlement.createdAt ? new Date(settlement.createdAt).getTime() : 0);
                    const baseTime = Math.max(settledTime, kycTime);
                    const unlockTime = new Date(baseTime + timelockDuration);

                    if (baseTime > 0 && now >= unlockTime) {
                        await migrationAirdropService.executeAirdropForSettlement(settlement);
                    }
                }
            }

            // 기존 UNLOCKED 대기 건도 소급 1:1 에어드롭 집행
            const unmigratedUnlocked = await MonthlySettlement.find({
                migrationStatus: 'UNLOCKED',
                $or: [
                    { migrationTxHash: { $exists: false } },
                    { migrationTxHash: null },
                    { migrationTxHash: '' }
                ]
            });
            for (const pending of unmigratedUnlocked) {
                await migrationAirdropService.executeAirdropForSettlement(pending);
            }
        }

        // 2. 전체 풀 통계 계산 (이건 페이징과 관계없이 전체 합산)
        const allSettled = await MonthlySettlement.find({});
        let totalPaid = new Decimal(0);
        allSettled.forEach((s: any) => {
            if (s.migrationStatus === 'UNLOCKED' || s.migrationStatus === 'MIGRATED') {
                totalPaid = totalPaid.plus(new Decimal(s.totalAmount || 0));
            }
        });

        const totalAllocation = new Decimal('13650000000');
        const remainingPool = totalAllocation.minus(totalPaid);

        // 3. [Phase 3 & 공정 2 수복] MongoDB Aggregation Pipeline (대소문자 무시 $lookup + 시스템 지갑 격리)
        const pipeline: any[] = [
            { $match: { isKycVerified: true, isSystemWallet: { $ne: true } } }, // KYC 승인 일반 회원만 대상
            {
                $lookup: {
                    from: 'monthlysettlements',
                    let: { addr: { $toLower: '$walletAddress' } },
                    pipeline: [
                        {
                            $match: {
                                $expr: { $eq: [{ $toLower: '$walletAddress' }, '$$addr'] }
                            }
                        },
                        { $sort: { settledAt: -1 } }
                    ],
                    as: 'settlements'
                }
            },
            {
                $project: {
                    walletAddress: 1,
                    kycVerifiedDate: 1,
                    settlements: {
                        $filter: {
                            input: "$settlements",
                            as: "s",
                            cond: { $in: ["$$s.migrationStatus", ['LOCKED', 'UNLOCKED', 'MIGRATED']] }
                        }
                    }
                }
            },
            {
                $project: {
                    walletAddress: 1,
                    kycVerifiedDate: 1,
                    totalAmount: {
                        $sum: {
                            $map: {
                                input: "$settlements",
                                as: "s",
                                in: { $toDouble: { $ifNull: ["$$s.totalAmount", "0"] } }
                            }
                        }
                    },
                    // 가장 최근의 마이그레이션 상태를 대표로 사용
                    migrationStatus: {
                        $cond: {
                            if: { $gt: [{ $size: "$settlements" }, 0] },
                            then: { $arrayElemAt: ["$settlements.migrationStatus", 0] },
                            else: "LOCKED" // 데이터 누락 시 기본 LOCKED로 노출하여 가시성 확보
                        }
                    },
                    settledAt: {
                        $cond: {
                            if: { $gt: [{ $size: "$settlements" }, 0] },
                            then: { $arrayElemAt: ["$settlements.settledAt", 0] },
                            else: "$kycVerifiedDate" // 데이터 누락 시 승인일을 기준점으로 사용
                        }
                    }
                }
            }
        ];

        // 검색 필터 적용 (정확한 지갑 검색 시 searchResult 반환)
        const escapedSearch = search ? search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : '';
        if (search) {
            pipeline.push({
                $match: {
                    walletAddress: { $regex: new RegExp(escapedSearch, 'i') }
                }
            });
        }

        // 전체 카운트 조회 (페이징용)
        const countPipeline = [...pipeline, { $count: "total" }];
        const countResult = await User.aggregate(countPipeline);
        const totalCount = countResult.length > 0 ? countResult[0].total : 0;
        const totalPages = Math.max(1, Math.ceil(totalCount / limit));

        // 최종 목록 조회 (정렬 및 페이징)
        pipeline.push({ $sort: { settledAt: -1, kycVerifiedDate: -1 } });
        pipeline.push({ $skip: skip });
        pipeline.push({ $limit: limit });

        const recentMigrations = await User.aggregate(pipeline);
        const searchResult = search && recentMigrations.length > 0 ? recentMigrations[0] : null;

        return res.json({
            success: true,
            isMigrationGlobalActive: isGlobalActive,
            totalPaid: totalPaid.toFixed(50),
            remainingPool: remainingPool.toFixed(50),
            recentMigrations,
            searchResult,
            totalCount,
            totalPages,
            currentPage: page
        });
    } catch (error) {
        console.error('Failed to get global stats:', error);
        return res.status(500).json({ success: false, message: '서버 오류 발생' });
    }
});

/**
 * [블록 트랜잭션 조회 API] 커서 기반 초고속 페이징
 * GET /api/mining/block-transactions/:walletAddress
 * Query: cursor (blockHeight 경계값), direction ('next' | 'prev')
 * 10개씩 끊어서 반환, hasNext/hasPrev 상태 포함
 */
router.get('/block-transactions/:walletAddress', async (req, res) => {
    try {
        const { walletAddress } = req.params;
        const cursor = req.query.cursor !== undefined && req.query.cursor !== '' ? parseInt(req.query.cursor as string) : null;
        const cursorId = (req.query.cursorId as string) || '';
        const direction = (req.query.direction as string) || 'next';
        const limit = 10;
        const mongoose = require('mongoose');
        const db = mongoose.connection.useDb('bitwish_network');

        let BlockTxModel: any;
        try {
            BlockTxModel = db.model('BlockTransaction');
        } catch {
            const BlockTxSchema = new mongoose.Schema({
                txId: { type: String, required: true, unique: true },
                walletAddress: { type: String, required: true, index: true },
                blockHeight: { type: Number, required: true },
                amount: { type: String, default: '1.00000000' },
                type: { type: String, default: 'Minting' },
                status: { type: String, default: 'Confirmed' }
            }, { timestamps: { createdAt: true, updatedAt: false } });
            BlockTxSchema.index({ walletAddress: 1, blockHeight: -1 });
            BlockTxModel = db.model('BlockTransaction', BlockTxSchema);
        }

        // [공정 3 수복] 동일 blockHeight 내 복수 레코드 누락 방지를 위한 (blockHeight, _id) 복합 커서 쿼리
        const escapedAddr = walletAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const walletFilter = { walletAddress: { $regex: new RegExp("^" + escapedAddr + "$", "i") } };
        const query: any = { ...walletFilter };
        const hasValidCursorId = Boolean(cursorId && mongoose.Types.ObjectId.isValid(cursorId));

        if (cursor !== null && !isNaN(cursor)) {
            if (hasValidCursorId) {
                const oid = new mongoose.Types.ObjectId(cursorId);
                if (direction === 'prev') {
                    query.$or = [
                        { blockHeight: { $gt: cursor } },
                        { blockHeight: cursor, _id: { $gt: oid } }
                    ];
                } else {
                    query.$or = [
                        { blockHeight: { $lt: cursor } },
                        { blockHeight: cursor, _id: { $lt: oid } }
                    ];
                }
            } else {
                query.blockHeight = direction === 'prev' ? { $gt: cursor } : { $lt: cursor };
            }
        }

        // 정렬 방향: prev일 경우 오름차순으로 가져온 뒤 역순 정렬
        const sortOrder = direction === 'prev' ? 1 : -1;
        const rows = await BlockTxModel.find(query)
            .sort({ blockHeight: sortOrder, _id: sortOrder })
            .limit(limit + 1) // 1개 더 가져와서 hasNext/hasPrev 판별
            .lean();

        const hasMore = rows.length > limit;
        if (hasMore) rows.pop(); // 초과분 제거

        // prev 방향이면 역순으로 다시 정렬 (최신순 유지)
        if (direction === 'prev') rows.reverse();

        // hasNext/hasPrev 결정
        let hasNext = false;
        let hasPrev = false;

        if (rows.length > 0) {
            const oldestRow = rows[rows.length - 1];
            const newestRow = rows[0];

            if (direction === 'prev') {
                hasPrev = hasMore;
                const nextCheck = await BlockTxModel.countDocuments({
                    ...walletFilter,
                    $or: [
                        { blockHeight: { $lt: oldestRow.blockHeight } },
                        { blockHeight: oldestRow.blockHeight, _id: { $lt: oldestRow._id } }
                    ]
                });
                hasNext = nextCheck > 0;
            } else {
                hasNext = hasMore;
                const prevCheck = await BlockTxModel.countDocuments({
                    ...walletFilter,
                    $or: [
                        { blockHeight: { $gt: newestRow.blockHeight } },
                        { blockHeight: newestRow.blockHeight, _id: { $gt: newestRow._id } }
                    ]
                });
                hasPrev = prevCheck > 0;
            }
        }

        return res.json({
            success: true,
            transactions: rows.map((r: any) => ({
                _id: String(r._id),
                txId: r.txId,
                blockHeight: r.blockHeight,
                amount: r.amount,
                type: r.type,
                status: r.status,
                createdAt: r.createdAt
            })),
            hasNext,
            hasPrev
        });
    } catch (error) {
        console.error('[블록 트랜잭션 조회 에러]:', error);
        return res.status(500).json({ success: false, message: '서버 오류 발생' });
    }
});

// 크롬 확장프로그램 정책 공개 조회 API (팝업 및 프론트엔드 동적 연동용)
router.get('/extension-policy', async (req, res) => {
    try {
        const { getExtensionPolicy } = require('../models/SystemConfig');
        const policy = await getExtensionPolicy();
        return res.json({
            success: true,
            data: policy
        });
    } catch (error: any) {
        return res.status(500).json({ success: false, message: '확장프로그램 정책 조회 실패', error: error.message });
    }
});

// [공정 2 어뷰징 방어 가드] 크롬 확장프로그램 보너스 업데이트 API (PC 1대 상한 고정 & 멱등성 보장)
router.post('/extension-bonus', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress, bonusRate, isActive } = req.body;
        if (!walletAddress) {
            return res.status(400).json({ success: false, message: '지갑 주소가 필요합니다.' });
        }

        const Decimal = require('decimal.js');
        Decimal.set({ precision: 50 });

        const state = await MiningState.findOne({
            walletAddress: { $regex: new RegExp("^" + walletAddress + "$", "i") }
        });

        if (!state) {
            return res.status(404).json({ success: false, message: '마이닝 상태를 찾을 수 없습니다.' });
        }

        // [공정 1 거버넌스 연동] 관리자가 설정한 현재 거버넌스 정책 요율(0.30 or 0.10) 조회
        const { getExtensionPolicy } = require('../models/SystemConfig');
        const policy = await getExtensionPolicy();
        const maxAllowedRate = policy.currentRate; // 0.30 (클로즈 베타) 또는 0.10 (정규 운영)

        // 🛡️ [공정 2 어뷰징 차단 핵심 가드]
        // 클라이언트가 보낸 bonusRate 수치와 무관하게, 활성화(isActive !== false && bonusRate > 0) 요청인 경우
        // 오직 관리자 거버넌스 상한선(maxAllowedRate: 0.30 또는 0.10)만 부여합니다.
        // 다중 PC나 가상머신에서 동일 니모닉으로 여러 번 인증을 시도하더라도,
        // 이미 해당 요율이 설정되어 있으면 중복 누적되지 않고 정확히 1회분만 유지(Idempotency)됩니다.
        const requested = parseFloat(bonusRate || '0');
        const isRequestActive = isActive !== undefined ? Boolean(isActive) : (requested > 0);
        const enforcedRate = isRequestActive ? maxAllowedRate : 0;
        const newExtensionBonusRate = new Decimal(enforcedRate).toFixed(50);

        // 현재 상태와 동일한 경우 불필요한 재계산 없이 안전하게 반환
        if (state.extensionBonusRate === newExtensionBonusRate) {
            return res.json({
                success: true,
                message: '이미 최적의 부스트가 적용되어 있습니다. (중복 가산 차단됨)',
                extensionBonusRate: state.extensionBonusRate,
                currentTotalRate: state.currentTotalRate,
                policy: {
                    isBetaActive: policy.isBetaActive,
                    currentRate: policy.currentRate
                }
            });
        }

        state.extensionBonusRate = newExtensionBonusRate;

        // 채굴률 즉시 업데이트 (출석 5% * 추천 * 가맹점 * 확장 부스트)
        const baseRate = new Decimal(state.currentBaseRate || '0.25');
        const attendanceRate = state.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
        const referralRate = new Decimal(state.referralBonusRate || '0');
        const partnerRate = (state.partnerStatus === 'REGISTERED' || state.partnerStatus === 'APPROVED')
            ? new Decimal(state.partnerBonusRate || '0.3')
            : new Decimal(0);
        const extensionRate = new Decimal(state.extensionBonusRate);

        state.currentTotalRate = baseRate
            .mul(new Decimal(1).plus(attendanceRate))
            .mul(new Decimal(1).plus(referralRate))
            .mul(new Decimal(1).plus(partnerRate))
            .mul(new Decimal(1).plus(extensionRate))
            .toFixed(50);

        await state.save();

        console.log(`[Extension Bonus - Anti-Abuse] Guard Enforced for ${walletAddress}: policyCap=${maxAllowedRate}, finalRate=${state.extensionBonusRate}, totalRate=${state.currentTotalRate}`);

        return res.json({
            success: true,
            message: '확장프로그램 부스트가 정상 적용되었습니다.',
            extensionBonusRate: state.extensionBonusRate,
            currentTotalRate: state.currentTotalRate,
            policy: {
                isBetaActive: policy.isBetaActive,
                currentRate: policy.currentRate
            }
        });
    } catch (error: any) {
        console.error('Extension bonus update error:', error);
        return res.status(500).json({ success: false, message: '서버 오류: ' + error.message });
    }
});

// 크롬 확장프로그램 니모닉 검증 API (24단어 니모닉 자체가 소유권 증명이므로 검증 통과 시 JWT 토큰 자동 발급)
router.post('/verify-mnemonic', async (req, res) => {
    try {
        const { walletAddress, mnemonic } = req.body;
        if (!mnemonic) {
            return res.status(400).json({ success: false, message: '니모닉 코드가 필요합니다.' });
        }

        const phrase = mnemonic.trim().split(/\s+/).join(' ');

        // 1. 니모닉 유효성 검사
        if (!bip39.validateMnemonic(phrase)) {
            return res.status(400).json({ success: false, message: '유효하지 않은 니모닉 코드입니다.' });
        }

        // 2. 시드 및 주소 파생 (WalletService.ts 규칙)
        const seed = await bip39.mnemonicToSeed(phrase);
        const hash = crypto.createHash('sha256').update(seed).digest('hex');
        const addressBody = hash.substring(0, 40).toUpperCase();
        const derivedAddress = `BW${addressBody}`;

        // 3. 지갑 주소 대조 (요청에 지갑 주소가 제공된 경우에만 검증)
        if (walletAddress && derivedAddress.toLowerCase() !== walletAddress.toLowerCase()) {
            return res.status(400).json({ success: false, message: '입력된 니모닉이 현재 지갑 주소와 일치하지 않습니다.' });
        }

        // 4. 지갑 주소가 실제 등록된 유저인지 검증
        const state = await MiningState.findOne({ walletAddress: new RegExp('^' + derivedAddress + '$', 'i') });
        if (!state) {
            return res.status(400).json({ success: false, message: '존재하지 않는 지갑입니다. 먼저 홈페이지에서 지갑을 생성해 주세요.' });
        }

        const token = signWalletJwt(derivedAddress, 'USER');

        return res.json({
            success: true,
            message: '니모닉 인증에 성공하였습니다.',
            walletAddress: derivedAddress,
            token
        });
    } catch (error: any) {
        console.error('[Mnemonic Verify Error]:', error);
        return res.status(500).json({ success: false, message: '서버 오류: ' + error.message });
    }
});

export default router;
