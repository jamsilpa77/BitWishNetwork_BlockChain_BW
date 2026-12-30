/**
 * BitWishNetwork Mining System
 * Partner (가맹점) Registration API Routes
 *
 * ⚠️ 중요 준수 사항:
 * 1. 마스킹 처리된 신분증 이미지만 서버에 저장 (원본 절대 저장 금지)
 * 2. 신청 즉시 1BW 보상은 registrationBonusPaid 플래그로 중복 지급 원천 차단
 * 3. 승인 완료 3BW 보상은 approvalBonusPaid 플래그로 중복 지급 원천 차단
 * 4. 가맹점 승인 시 partnerBonusRate = '0.3' (기본 채굴률의 30% 가산 — +0.3 가산 방식)
 * 5. 파일 업로드 저장 경로: /uploads/partner/{walletAddress}/
 */

import express from 'express';
import { requireWalletAuth } from '../middleware/authWallet';
import { requireAdminAuth } from '../middleware/authAdmin';
import path from 'path';
import fs from 'fs';
import mongoose from 'mongoose';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import MonthlySettlement from '../models/MonthlySettlement';
import PartnerApplication from '../models/PartnerApplication';
import { getPartnerPolicy } from '../models/SystemConfig';
import { SYSTEM_TOKEN_POOLS } from '../constants/SystemWallets';
import Decimal from 'decimal.js';

Decimal.set({ precision: 50 });

const router = express.Router();

/**
 * [공정 5] 15% 파트너 풀(3,150,000,000 BW) 독립 보너스 지급 및 BitWish-Partner-Pool 잔액 차감 헬퍼
 */
async function creditPartnerPoolBonus(walletAddress: string, amountStr: string): Promise<void> {
    const cleanAddr = walletAddress.trim();
    const addrRegex = new RegExp('^' + cleanAddr.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i');
    const amtDec = new Decimal(amountStr);

    let bonusRecord = await BonusRecord.findOne({ walletAddress: addrRegex });
    if (!bonusRecord) {
        bonusRecord = new BonusRecord({
            walletAddress: cleanAddr,
            referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
            referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
            partnerBonusStorage: '0.00000000000000000000000000000000000000000000000000',
            referralList: [],
            attendanceHistory: []
        });
    }
    const prevPartner = new Decimal(bonusRecord.partnerBonusStorage || '0');
    bonusRecord.partnerBonusStorage = prevPartner.plus(amtDec).toFixed(50);
    await bonusRecord.save();

    try {
        const networkDb = mongoose.connection.useDb('bitwish_network');
        const accountsCol = networkDb.collection('accounts');
        const partnerPool = SYSTEM_TOKEN_POOLS.PARTNER_POOL;
        const poolAcc = await accountsCol.findOne({ address: partnerPool.identifier });
        const curBal = new Decimal(poolAcc?.balance || partnerPool.totalAllocation || '3150000000');
        const nextBal = Decimal.max(0, curBal.minus(amtDec));
        await accountsCol.updateOne(
            { address: partnerPool.identifier },
            {
                $set: {
                    balance: nextBal.toString(),
                    walletAddress: partnerPool.walletAddress,
                    systemWalletIdentifier: partnerPool.identifier,
                    isSystemWallet: true
                }
            },
            { upsert: true }
        );
    } catch (poolErr) {
        console.warn('⚠️ [Partner Pool] accounts 차감 동기화 경고:', poolErr);
    }
}

/**
 * [공정 5] 확장프로그램과 동일한 4대 곱연산 채굴률 재계산 헬퍼
 */
function recalcPartnerTotalRate(miningState: any, partnerRateDec: Decimal): string {
    const baseRate = new Decimal(miningState.currentBaseRate || '0.25');
    const attendanceRate = miningState.isAttendanceActive ? new Decimal('0.05') : new Decimal('0');
    const referralRate = new Decimal(miningState.referralBonusRate || '0');
    const extensionRate = new Decimal(miningState.extensionBonusRate || '0');
    return baseRate
        .mul(new Decimal(1).plus(attendanceRate))
        .mul(new Decimal(1).plus(referralRate))
        .mul(new Decimal(1).plus(partnerRateDec))
        .mul(new Decimal(1).plus(extensionRate))
        .toFixed(50);
}

let multer: any = null;
try {
    multer = require('multer');
} catch (e) {
    console.warn('[Partner Route] multer module not found. File upload middleware disabled until npm install.');
}

let upload: any;
if (multer) {
    const storage = multer.diskStorage({
        destination: (req: any, file: any, cb: any) => {
            const walletAddress = (req.body?.walletAddress || req.query?.walletAddress || 'unknown') as string;
            const safeWallet = walletAddress.replace(/[^a-zA-Z0-9]/g, '_');
            const uploadDir = path.join(__dirname, '../../uploads/partner', safeWallet);

            if (!fs.existsSync(uploadDir)) {
                fs.mkdirSync(uploadDir, { recursive: true });
            }
            cb(null, uploadDir);
        },
        filename: (req: any, file: any, cb: any) => {
            const uniqueSuffix = Date.now() + '_' + Math.round(Math.random() * 1e9);
            const ext = path.extname(file.originalname || '').toLowerCase();
            cb(null, uniqueSuffix + ext);
        }
    });

    const fileFilter = (req: any, file: any, cb: any) => {
        const allowedMimes = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
        if (allowedMimes.includes(file.mimetype)) {
            cb(null, true);
        } else {
            cb(new Error('허용되지 않는 파일 형식입니다. JPG, PNG, WEBP만 업로드 가능합니다.'));
        }
    };

    upload = multer({
        storage,
        fileFilter,
        limits: {
            fileSize: 10 * 1024 * 1024,
        }
    });
} else {
    upload = {
        single: () => (req: any, res: any, next: any) => next()
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// [3-A] POST /api/partner/upload — 단일 이미지 파일 업로드
// 반환: { success: true, fileUrl: string }
// ─────────────────────────────────────────────────────────────────────────────
router.post('/upload', requireWalletAuth, upload.single('file'), async (req: any, res: any) => {
    try {
        const uploadedFile = req.file;
        if (!uploadedFile) {
            return res.status(400).json({ success: false, message: '업로드된 파일이 없습니다.' });
        }

        const walletAddress = (req.body?.walletAddress || req.query?.walletAddress || 'unknown') as string;
        const safeWallet = walletAddress.replace(/[^a-zA-Z0-9]/g, '_');
        const actualFolder = uploadedFile.destination ? path.basename(uploadedFile.destination) : safeWallet;

        // 실제 저장된 디스크 폴더 기준으로 접근 가능한 URL 경로 생성 (unknown 불일치 원천 차단)
        const fileUrl = `/uploads/partner/${actualFolder}/${uploadedFile.filename}`;

        console.log(`[Partner Upload] 파일 업로드 완료: ${walletAddress} → ${fileUrl}`);

        return res.json({
            success: true,
            fileUrl,
            originalName: uploadedFile.originalname,
            size: uploadedFile.size
        });
    } catch (error: any) {
        console.error('[Partner Upload Error]:', error);
        return res.status(500).json({ success: false, message: '파일 업로드 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-B] POST /api/partner/apply — 가맹점 등록 신청
// Auth: walletAddress 필수 (로그인된 사용자만)
// 처리 로직:
//   1. 중복 신청 확인 (PENDING/APPROVED 상태이면 재신청 불가)
//   2. PartnerApplication 생성 (status: PENDING)
//   3. 신청 즉시 1BW 보너스 지급 (1회만) → MiningState.accumulatedReward += 1BW
//   4. registrationBonusPaid = true 설정
// ─────────────────────────────────────────────────────────────────────────────
router.post('/apply', requireWalletAuth, async (req: any, res: any) => {
    try {
        const {
            walletAddress,
            businessRegNumber,
            businessRegImage,
            photoEntrance,
            photoCounter,
            photoHall,
            photoKitchen,
            photoExtra,
            idCardMasked,
            idCardType
        } = req.body;

        // ─── 필수 입력값 검증 ───────────────────────────────
        if (!walletAddress) {
            return res.status(400).json({ success: false, message: '지갑 주소가 필요합니다.' });
        }
        if (!businessRegNumber || businessRegNumber.trim() === '') {
            return res.status(400).json({ success: false, message: '사업자등록번호는 필수 입력 항목입니다.' });
        }
        if (!photoEntrance || !photoCounter || !photoHall || !photoKitchen) {
            return res.status(400).json({ success: false, message: '매장 현장 사진 4장(입구, 카운터, 홀, 주방)은 필수 업로드 항목입니다.' });
        }
        if (!idCardMasked) {
            return res.status(400).json({ success: false, message: '마스킹 처리된 신분증 이미지가 필요합니다.' });
        }
        if (!['resident', 'driver'].includes(idCardType)) {
            return res.status(400).json({ success: false, message: '신분증 종류가 올바르지 않습니다. (resident | driver)' });
        }

        // ─── MiningState 존재 여부 확인 (미가입자 차단) ─────
        const miningState = await MiningState.findOne({
            walletAddress: { $regex: new RegExp('^' + walletAddress + '$', 'i') }
        });
        if (!miningState) {
            return res.status(404).json({ success: false, message: '존재하지 않는 지갑 주소입니다.' });
        }

        const escapedAddr = walletAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const walletRegex = new RegExp('^' + escapedAddr + '$', 'i');

        // ─── 중복 신청 방지 (PENDING 또는 APPROVED 상태만 차단, HOLD/REJECTED는 보완 재신청 허용) ──
        const existingApplication = await PartnerApplication.findOne({
            walletAddress: walletRegex,
            status: { $in: ['PENDING', 'APPROVED'] }
        });
        if (existingApplication) {
            const statusMap: Record<string, string> = {
                PENDING: '심사 대기 중',
                APPROVED: '이미 승인 완료'
            };
            return res.status(409).json({
                success: false,
                message: `재신청 불가 — 현재 상태: ${statusMap[existingApplication.status]}`,
                currentStatus: existingApplication.status
            });
        }

        // 이전 이력에서 이미 신청 보너스를 지급받았는지 확인 (재신청 시 중복 지급 원천 차단)
        const priorPaidReg = await PartnerApplication.exists({
            walletAddress: walletRegex,
            registrationBonusPaid: true
        });
        const policy = await getPartnerPolicy();
        const regBonusAmt = policy.registrationBonus !== undefined && policy.registrationBonus !== null
            ? String(policy.registrationBonus)
            : '0';
        const approvalBonusNotice = policy.approvalBonus !== undefined && policy.approvalBonus !== null
            ? String(policy.approvalBonus)
            : '2';
        const shouldPayRegBonus = !priorPaidReg && new Decimal(regBonusAmt || '0').gt(0);

        // ─── PartnerApplication 신규 생성 ──────────────────
        const newApplication = new PartnerApplication({
            walletAddress: walletAddress.trim(),
            businessRegNumber: businessRegNumber.trim(),
            businessRegImage: businessRegImage || '',
            photoEntrance: photoEntrance || '',
            photoCounter: photoCounter || '',
            photoHall: photoHall || '',
            photoKitchen: photoKitchen || '',
            photoExtra: photoExtra || '',
            idCardMasked: idCardMasked || '',
            idCardType: idCardType || 'resident',
            status: 'PENDING',
            registrationBonusPaid: Boolean(priorPaidReg),
            approvalBonusPaid: false,
        });

        await newApplication.save();
        console.log(`[Partner Apply] 신청 완료: ${walletAddress} → applicationId: ${newApplication._id}`);

        // MiningState 가맹점 상태를 PENDING으로 업데이트
        miningState.partnerStatus = 'PENDING';
        await miningState.save();

        // ─── [공정 P-2] 신청 보너스: 정책 금액이 0보다 클 때만 지급 (기본 0 BW → 어뷰징 차단, 승인 시 2 BW) ───
        let paidRegBonus = '0';
        if (shouldPayRegBonus) {
            await creditPartnerPoolBonus(walletAddress, regBonusAmt);
            newApplication.registrationBonusPaid = true;
            await newApplication.save();
            paidRegBonus = regBonusAmt;
            console.log(`[Partner Bonus] 15% 파트너 풀 신청 즉시 ${regBonusAmt}BW 지급 완료: ${walletAddress}`);
        }

        return res.json({
            success: true,
            message: shouldPayRegBonus
                ? `가맹점 등록 신청이 완료되었습니다. 15% 파트너 풀에서 ${regBonusAmt}BW가 적립되었습니다.`
                : `가맹점 등록 신청이 접수되었습니다. 관리자 승인 시 ${approvalBonusNotice}BW가 1회 지급되고 +30% 부스트가 적용됩니다.`,
            applicationId: newApplication._id,
            registrationBonus: paidRegBonus,
            status: 'PENDING'
        });

    } catch (error: any) {
        console.error('[Partner Apply Error]:', error);
        return res.status(500).json({ success: false, message: '가맹점 등록 신청 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-E] GET /api/partner/status?walletAddress=xxx — 현재 사용자 신청 현황 조회
// 반환: 현재 사용자의 PartnerApplication 최신 1건
// ─────────────────────────────────────────────────────────────────────────────
router.get('/status', requireWalletAuth, async (req: any, res: any) => {
    try {
        const { walletAddress } = req.query as { walletAddress: string };

        if (!walletAddress) {
            return res.status(400).json({ success: false, message: '지갑 주소가 필요합니다.' });
        }

        // 최신 신청 1건 조회 (createdAt 내림차순)
        const application = await PartnerApplication.findOne({
            walletAddress: { $regex: new RegExp('^' + walletAddress + '$', 'i') }
        }).sort({ createdAt: -1 });

        if (!application) {
            return res.json({
                success: true,
                hasApplication: false,
                message: '신청 내역이 없습니다.'
            });
        }

        return res.json({
            success: true,
            hasApplication: true,
            data: {
                applicationId: application._id,
                status: application.status,
                businessRegNumber: application.businessRegNumber,
                registrationBonusPaid: application.registrationBonusPaid,
                approvalBonusPaid: application.approvalBonusPaid,
                adminNote: application.adminNote || '',
                createdAt: application.createdAt,
                reviewedAt: application.reviewedAt
            }
        });

    } catch (error: any) {
        console.error('[Partner Status Error]:', error);
        return res.status(500).json({ success: false, message: '현황 조회 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-E] GET /api/partner/admin/list — 관리자: 신청 목록 조회 (페이지네이션)
// Query: status=PENDING|APPROVED|REJECTED|ALL, page=1, limit=20
// ─────────────────────────────────────────────────────────────────────────────
router.get('/admin/list', requireAdminAuth, async (req: any, res: any) => {
    try {
        const { status, page = '1', limit = '20' } = req.query as {
            status?: string;
            page?: string;
            limit?: string;
        };

        const pageNum = Math.max(1, parseInt(page));
        const limitNum = Math.min(100, Math.max(1, parseInt(limit)));
        const skip = (pageNum - 1) * limitNum;

        // 필터 조건 구성 (4단계 심사: PENDING | HOLD | APPROVED | REJECTED)
        const filter: any = {};
        if (status && status !== 'ALL') {
            if (!['PENDING', 'HOLD', 'APPROVED', 'REJECTED'].includes(status)) {
                return res.status(400).json({ success: false, message: '올바르지 않은 상태값입니다.' });
            }
            filter.status = status;
        }

        const [applications, totalCount, groupedCounts] = await Promise.all([
            PartnerApplication.find(filter)
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limitNum)
                .select('-idCardMasked'), // 신분증 이미지 URL은 목록에서 제외 (상세 조회 시만 노출)
            PartnerApplication.countDocuments(filter),
            PartnerApplication.aggregate([
                { $group: { _id: '$status', count: { $sum: 1 } } }
            ])
        ]);

        const counts: Record<string, number> = { ALL: 0, PENDING: 0, HOLD: 0, APPROVED: 0, REJECTED: 0 };
        for (const g of groupedCounts) {
            if (g?._id && counts[g._id] !== undefined) {
                counts[g._id] = g.count;
                counts.ALL += g.count;
            }
        }

        return res.json({
            success: true,
            data: {
                applications,
                counts,
                pagination: {
                    total: totalCount,
                    page: pageNum,
                    limit: limitNum,
                    totalPages: Math.ceil(totalCount / limitNum)
                }
            }
        });

    } catch (error: any) {
        console.error('[Partner Admin List Error]:', error);
        return res.status(500).json({ success: false, message: '목록 조회 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-E] GET /api/partner/admin/detail/:applicationId — 관리자: 신청 상세 조회
// ─────────────────────────────────────────────────────────────────────────────
router.get('/admin/detail/:applicationId', requireAdminAuth, async (req: any, res: any) => {
    try {
        const { applicationId } = req.params;

        const application = await PartnerApplication.findById(applicationId);
        if (!application) {
            return res.status(404).json({ success: false, message: '신청 내역을 찾을 수 없습니다.' });
        }

        return res.json({
            success: true,
            data: application
        });

    } catch (error: any) {
        console.error('[Partner Admin Detail Error]:', error);
        return res.status(500).json({ success: false, message: '상세 조회 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-C] POST /api/partner/admin/approve/:applicationId — 관리자: 가맹점 승인
// 처리 로직:
//   1. PartnerApplication status → APPROVED 변경
//   2. MiningState.partnerStatus = 'REGISTERED'
//   3. MiningState.partnerBonusRate = '0.3' (+30% 가산 방식)
//   4. MiningState.currentTotalRate 즉시 재계산
//   5. 승인 완료 3BW 즉시 지급 (1회만) → accumulatedReward += 3
//   6. approvalBonusPaid = true 설정
// ─────────────────────────────────────────────────────────────────────────────
router.post('/admin/approve/:applicationId', requireAdminAuth, async (req: any, res: any) => {
    try {
        const { applicationId } = req.params;
        const { adminWalletAddress } = req.body; // 처리한 관리자 지갑 주소

        // ─── 신청 레코드 조회 ────────────────────────────────
        const application = await PartnerApplication.findById(applicationId);
        if (!application) {
            return res.status(404).json({ success: false, message: '신청 내역을 찾을 수 없습니다.' });
        }
        if (application.status === 'APPROVED') {
            return res.status(409).json({ success: false, message: '이미 승인 처리된 신청입니다.' });
        }

        const targetWallet = application.walletAddress;

        // ─── MiningState 조회 ────────────────────────────────
        const miningState = await MiningState.findOne({
            walletAddress: { $regex: new RegExp('^' + targetWallet + '$', 'i') }
        });
        if (!miningState) {
            return res.status(404).json({ success: false, message: '해당 지갑의 채굴 상태를 찾을 수 없습니다.' });
        }

        const policy = await getPartnerPolicy();
        const targetBonusRate = new Decimal(policy.bonusRate || 0.30);
        const approvalBonusAmt = policy.approvalBonus !== undefined && policy.approvalBonus !== null
            ? String(policy.approvalBonus)
            : '2';

        // ─── 1. PartnerApplication 상태 → APPROVED ──────────
        application.status = 'APPROVED';
        application.adminNote = '';
        application.reviewedBy = adminWalletAddress || 'admin';
        application.reviewedAt = new Date();

        // ─── 2. MiningState 가맹점 상태 업데이트 ────────────
        miningState.partnerStatus = 'REGISTERED';
        miningState.partnerBonusRate = targetBonusRate.toString();

        // ─── 3. 채굴률 즉시 재계산 (확장프로그램과 동일한 곱연산 단일화) ─────────
        miningState.currentTotalRate = recalcPartnerTotalRate(miningState, targetBonusRate);

        // ─── 4. 승인 완료 3BW 즉시 지급 (1회만, 15% 파트너 풀 독립 원장) ─────────────
        const escapedTarget = targetWallet.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const priorPaidApproval = await PartnerApplication.exists({
            walletAddress: new RegExp('^' + escapedTarget + '$', 'i'),
            approvalBonusPaid: true
        });
        let paidApprovalBonus = '0';
        if (!application.approvalBonusPaid && !priorPaidApproval) {
            await creditPartnerPoolBonus(targetWallet, approvalBonusAmt);
            application.approvalBonusPaid = true;
            paidApprovalBonus = approvalBonusAmt;
            console.log(`[Partner Approve Bonus] 15% 파트너 풀 승인 ${approvalBonusAmt}BW 지급 완료: ${targetWallet}`);
        } else if (priorPaidApproval) {
            application.approvalBonusPaid = true;
        }

        // ─── 저장 ────────────────────────────────────────────
        await miningState.save();
        await application.save();

        console.log(`[Partner Approve] 승인 완료: ${targetWallet} | 새 채굴률: ${miningState.currentTotalRate} BW/h`);

        return res.json({
            success: true,
            message: paidApprovalBonus !== '0'
                ? `가맹점 승인이 완료되었습니다. 15% 파트너 풀에서 ${paidApprovalBonus}BW가 지급되었습니다.`
                : '가맹점 승인이 완료되었습니다.',
            data: {
                walletAddress: targetWallet,
                applicationId: application._id,
                status: 'APPROVED',
                approvalBonus: paidApprovalBonus,
                newTotalRate: miningState.currentTotalRate,
                partnerBonusRate: targetBonusRate.toString(),
                approvedAt: application.reviewedAt
            }
        });

    } catch (error: any) {
        console.error('[Partner Approve Error]:', error);
        return res.status(500).json({ success: false, message: '승인 처리 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [공정 5] POST /api/partner/admin/hold/:applicationId — 관리자: 가맹점 보류(HOLD)
// ─────────────────────────────────────────────────────────────────────────────
router.post('/admin/hold/:applicationId', requireAdminAuth, async (req: any, res: any) => {
    try {
        const { applicationId } = req.params;
        const { adminNote, adminWalletAddress } = req.body;

        if (!adminNote || !String(adminNote).trim()) {
            return res.status(400).json({ success: false, message: '보류 사유를 입력해 주세요.' });
        }

        const application = await PartnerApplication.findById(applicationId);
        if (!application) {
            return res.status(404).json({ success: false, message: '신청 내역을 찾을 수 없습니다.' });
        }

        const targetWallet = application.walletAddress;
        application.status = 'HOLD';
        application.adminNote = String(adminNote).trim();
        application.reviewedBy = adminWalletAddress || 'admin';
        application.reviewedAt = new Date();

        const miningState = await MiningState.findOne({
            walletAddress: { $regex: new RegExp('^' + targetWallet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }
        });
        if (miningState) {
            miningState.partnerStatus = 'HOLD';
            miningState.partnerBonusRate = '0';
            miningState.currentTotalRate = recalcPartnerTotalRate(miningState, new Decimal(0));
            await miningState.save();
        }

        await application.save();
        console.log(`[Partner Hold] 보류 처리: ${targetWallet} | 사유: ${application.adminNote}`);

        return res.json({
            success: true,
            message: '가맹점 신청이 보류(HOLD) 처리되었습니다.',
            data: {
                walletAddress: targetWallet,
                applicationId: application._id,
                status: 'HOLD',
                adminNote: application.adminNote,
                heldAt: application.reviewedAt
            }
        });
    } catch (error: any) {
        console.error('[Partner Hold Error]:', error);
        return res.status(500).json({ success: false, message: '보류 처리 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [3-D & 공정 5] POST /api/partner/admin/reject/:applicationId — 관리자: 가맹점 반려
// ─────────────────────────────────────────────────────────────────────────────
router.post('/admin/reject/:applicationId', requireAdminAuth, async (req: any, res: any) => {
    try {
        const { applicationId } = req.params;
        const { adminNote, adminWalletAddress } = req.body;

        const application = await PartnerApplication.findById(applicationId);
        if (!application) {
            return res.status(404).json({ success: false, message: '신청 내역을 찾을 수 없습니다.' });
        }
        if (application.status === 'REJECTED') {
            return res.status(409).json({ success: false, message: '이미 반려 처리된 신청입니다.' });
        }

        const targetWallet = application.walletAddress;

        application.status = 'REJECTED';
        application.adminNote = adminNote || '반려 사유가 입력되지 않았습니다.';
        application.reviewedBy = adminWalletAddress || 'admin';
        application.reviewedAt = new Date();

        const miningState = await MiningState.findOne({
            walletAddress: { $regex: new RegExp('^' + targetWallet.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '$', 'i') }
        });
        if (miningState) {
            miningState.partnerStatus = 'REJECTED';
            miningState.partnerBonusRate = '0';
            miningState.currentTotalRate = recalcPartnerTotalRate(miningState, new Decimal(0));
            await miningState.save();
        }

        await application.save();

        console.log(`[Partner Reject] 반려 완료: ${targetWallet} | 사유: ${application.adminNote}`);

        return res.json({
            success: true,
            message: '가맹점 신청이 반려 처리되었습니다.',
            data: {
                walletAddress: targetWallet,
                applicationId: application._id,
                status: 'REJECTED',
                adminNote: application.adminNote,
                rejectedAt: application.reviewedAt
            }
        });

    } catch (error: any) {
        console.error('[Partner Reject Error]:', error);
        return res.status(500).json({ success: false, message: '반려 처리 중 오류 발생: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// [공정 5 & 공정 P-4] GET /api/partner/pool-stats — 15% (3,150,000,000 BW) 파트너 풀 집행 현황 조회
// - 일회성 승인 보너스(partnerBonusStorage) + 당월 실시간 채굴분(partnerMiningBonusStorage) + 월간 정산 누계(MonthlySettlement.partnerAmount) 분리·합산 공시
// ─────────────────────────────────────────────────────────────────────────────
router.get('/pool-stats', async (req: any, res: any) => {
    try {
        const policy = await getPartnerPolicy();
        const totalAllocation = new Decimal(policy.partnerPoolAllocation || '3150000000');

        const [bonusAgg, settlementAgg] = await Promise.all([
            BonusRecord.aggregate([
                {
                    $group: {
                        _id: null,
                        totalOneTimeBonus: { $sum: { $toDouble: { $ifNull: ['$partnerBonusStorage', '0'] } } },
                        totalMiningBonus: { $sum: { $toDouble: { $ifNull: ['$partnerMiningBonusStorage', '0'] } } }
                    }
                }
            ]),
            MonthlySettlement.aggregate([
                {
                    $group: {
                        _id: null,
                        totalSettledPartner: { $sum: { $toDouble: { $ifNull: ['$partnerAmount', '0'] } } }
                    }
                }
            ])
        ]);

        const oneTimeDistributed = new Decimal(bonusAgg[0]?.totalOneTimeBonus || 0);
        const currentMiningBonus = new Decimal(bonusAgg[0]?.totalMiningBonus || 0);
        const settledPartnerAmount = new Decimal(settlementAgg[0]?.totalSettledPartner || 0);
        const distributedAmount = oneTimeDistributed.plus(currentMiningBonus).plus(settledPartnerAmount);
        const remainingPool = Decimal.max(0, totalAllocation.minus(distributedAmount));
        const usedPercent = totalAllocation.gt(0)
            ? distributedAmount.div(totalAllocation).mul(100).toNumber()
            : 0;

        return res.json({
            success: true,
            data: {
                partnerPoolAddress: SYSTEM_TOKEN_POOLS.PARTNER_POOL.walletAddress,
                totalAllocation: totalAllocation.toFixed(8),
                oneTimeBonusDistributed: oneTimeDistributed.toFixed(8),
                miningBonusAccumulated: currentMiningBonus.toFixed(8),
                settledPartnerAmount: settledPartnerAmount.toFixed(8),
                distributedAmount: distributedAmount.toFixed(8),
                remainingPool: remainingPool.toFixed(8),
                usedPercent: Number(usedPercent.toFixed(6)),
                bonusRatePercent: Number((policy.bonusRate * 100).toFixed(2))
            }
        });
    } catch (error: any) {
        console.error('[Partner Pool Stats Error]:', error);
        return res.status(500).json({ success: false, message: '파트너 풀 통계 조회 실패: ' + error.message });
    }
});

// ─────────────────────────────────────────────────────────────────────────────
// Multer 에러 핸들러 미들웨어
// ─────────────────────────────────────────────────────────────────────────────
router.use((error: any, req: any, res: any, next: any) => {
    if (error && (error.name === 'MulterError' || error.code === 'LIMIT_FILE_SIZE')) {
        if (error.code === 'LIMIT_FILE_SIZE') {
            return res.status(400).json({
                success: false,
                message: '파일 크기가 10MB를 초과합니다. 10MB 이하 파일만 업로드 가능합니다.'
            });
        }
        return res.status(400).json({ success: false, message: '파일 업로드 오류: ' + error.message });
    }
    if (error) {
        return res.status(400).json({ success: false, message: error.message });
    }
    next();
});

export default router;
