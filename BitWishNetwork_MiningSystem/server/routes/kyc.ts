import express from 'express';
import { requireWalletAuth } from '../middleware/authWallet';
import SystemConfig, { getKycNoticePolicy, evaluateKycPeriod } from '../models/SystemConfig';
import User from '../models/User';

const router = express.Router();

function buildWalletRegex(walletAddress: string): RegExp {
    const escaped = walletAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp('^' + escaped + '$', 'i');
}

async function getGovernanceState() {
    const [activeDoc, noticePolicy] = await Promise.all([
        SystemConfig.findOne({ key: 'kyc_active_status' }),
        getKycNoticePolicy()
    ]);
    const isActive = activeDoc ? Boolean(activeDoc.value) : true;
    const { isWithinPeriod, periodReason } = evaluateKycPeriod(noticePolicy, new Date());
    return { isActive, isWithinPeriod, periodReason, noticePolicy };
}

/**
 * [공정 2-2 & 공정 6] KYC 서류 접수 (Submission)
 * - 서버 기준 접수 활성화(isActive) 및 공고 기간(isWithinPeriod) 미충족 시 제출 원천 차단
 * - 대소문자 무시(case-insensitive) 지갑 주소 조회 적용
 * POST /api/kyc/submit
 */
router.post('/submit', requireWalletAuth, async (req, res) => {
    try {
        const {
            walletAddress,
            fullName,
            birthDate,
            country,
            phone,
            address,
            idImageBase64
        } = req.body;

        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, errorCode: 'MISSING_WALLET', message: 'Wallet address is required' });
        }

        const gov = await getGovernanceState();
        if (!gov.isActive || !gov.isWithinPeriod) {
            return res.status(403).json({
                success: false,
                errorCode: 'KYC_PERIOD_CLOSED',
                message: '현재 KYC 접수 기간이 아니거나 접수가 중단된 상태입니다.',
                isActive: gov.isActive,
                isWithinPeriod: gov.isWithinPeriod,
                periodReason: gov.periodReason
            });
        }

        const existingUser = await User.findOne({ walletAddress: buildWalletRegex(walletAddress) });
        if (!existingUser) {
            return res.status(404).json({ success: false, errorCode: 'USER_NOT_FOUND', message: 'User not found' });
        }

        if (existingUser.isKycVerified || existingUser.kycApplication?.status === 'APPROVED') {
            return res.status(400).json({
                success: false,
                errorCode: 'ALREADY_APPROVED',
                message: '이미 KYC 인증 승인이 완료된 지갑입니다.'
            });
        }

        const now = new Date();
        existingUser.kycApplication = {
            fullName: String(fullName || '').trim(),
            birthDate: String(birthDate || '').trim(),
            country: String(country || '').trim(),
            phone: String(phone || '').trim(),
            address: {
                city: String(address?.city || '').trim(),
                roadAddress: String(address?.roadAddress || '').trim(),
                detailAddress: String(address?.detailAddress || '').trim()
            },
            idImageBase64: String(idImageBase64 || ''),
            status: 'PENDING',
            rejectionReason: '',
            holdReason: '',
            submittedAt: now,
            reviewedAt: null,
            withdrawnAt: null
        };
        existingUser.isKycVerified = false;

        await existingUser.save();

        console.log(`[KYC] Application submitted for: ${existingUser.walletAddress}`);

        return res.json({
            success: true,
            message: 'KYC application submitted successfully',
            data: {
                walletAddress: existingUser.walletAddress,
                status: 'PENDING',
                submittedAt: now
            }
        });
    } catch (error) {
        console.error('KYC Submission Error:', error);
        return res.status(500).json({ success: false, message: '서버 내부 오류 발생' });
    }
});

/**
 * [공정 6] 유저 본인 KYC 신청 현황 및 사유 조회
 * GET /api/kyc/status/:walletAddress
 */
router.get('/status/:walletAddress', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress } = req.params;
        if (!walletAddress) {
            return res.status(400).json({ success: false, message: 'Wallet address is required' });
        }

        const user = await User.findOne({ walletAddress: buildWalletRegex(walletAddress) })
            .select('walletAddress isKycVerified kycVerifiedDate kycApplication');

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const app = user.kycApplication;
        const kycStatus = app?.status || (user.isKycVerified ? 'APPROVED' : 'NONE');

        return res.json({
            success: true,
            data: {
                walletAddress: user.walletAddress,
                kycStatus,
                isKycVerified: Boolean(user.isKycVerified),
                kycVerifiedDate: user.kycVerifiedDate || null,
                application: {
                    fullName: app?.fullName || '',
                    birthDate: app?.birthDate || '',
                    country: app?.country || '',
                    phone: app?.phone || '',
                    address: app?.address || { city: '', roadAddress: '', detailAddress: '' },
                    status: kycStatus,
                    rejectionReason: app?.rejectionReason || '',
                    holdReason: app?.holdReason || '',
                    submittedAt: app?.submittedAt || null,
                    reviewedAt: app?.reviewedAt || null,
                    withdrawnAt: app?.withdrawnAt || null,
                    hasIdImage: Boolean(app?.idImageBase64)
                }
            }
        });
    } catch (error) {
        console.error('Failed to get user KYC status:', error);
        return res.status(500).json({ success: false, message: 'KYC 신청 현황 조회 실패' });
    }
});

/**
 * [공정 6] 유저 본인 KYC 신청 철회 (PENDING / HOLD 상태에서만 철회 허용)
 * POST /api/kyc/withdraw
 */
router.post('/withdraw', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: 'Wallet address is required' });
        }

        const user = await User.findOne({ walletAddress: buildWalletRegex(walletAddress) });
        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const currentStatus = user.kycApplication?.status || 'NONE';
        if (currentStatus !== 'PENDING' && currentStatus !== 'HOLD') {
            return res.status(400).json({
                success: false,
                errorCode: 'CANNOT_WITHDRAW',
                message: '심사 대기(PENDING) 또는 보류(HOLD) 상태의 신청만 철회할 수 있습니다.'
            });
        }

        const now = new Date();
        await User.updateOne(
            { _id: user._id },
            {
                $set: {
                    isKycVerified: false,
                    'kycApplication.status': 'WITHDRAWN',
                    'kycApplication.withdrawnAt': now
                }
            }
        );

        console.log(`[KYC] Application withdrawn by user: ${user.walletAddress}`);

        return res.json({
            success: true,
            message: 'KYC application withdrawn successfully',
            data: {
                walletAddress: user.walletAddress,
                status: 'WITHDRAWN',
                withdrawnAt: now
            }
        });
    } catch (error) {
        console.error('Failed to withdraw KYC:', error);
        return res.status(500).json({ success: false, message: 'KYC 신청 철회 실패' });
    }
});

function buildKycPeriodLabel(policy: { startDate?: string; endDate?: string; isAlwaysOpen?: boolean } | null | undefined): string {
    if (!policy) return '상시';
    const start = (policy.startDate || '').trim();
    const end = (policy.endDate || '').trim();
    if (policy.isAlwaysOpen || !end) {
        return start ? `${start} ~ 상시` : '상시';
    }
    return start ? `${start} ~ ${end}` : `~ ${end}`;
}

/**
 * [공정 2-3 & 공정 6 & 공정 2-20261220B] KYC 거버넌스 + 공고·접수 기간 설정 조회 (Public)
 * GET /api/kyc/config
 */
router.get('/config', async (req, res) => {
    try {
        const gov = await getGovernanceState();
        const shouldShowAnnouncement = Boolean(gov.isActive && gov.isWithinPeriod);
        const periodLabel = buildKycPeriodLabel(gov.noticePolicy);
        return res.json({
            success: true,
            isActive: gov.isActive,
            isWithinPeriod: gov.isWithinPeriod,
            periodReason: gov.periodReason,
            shouldShowAnnouncement,
            periodLabel,
            serverTime: new Date().toISOString(),
            noticePolicy: gov.noticePolicy
        });
    } catch (error) {
        console.error('Failed to get KYC config:', error);
        return res.json({
            success: true,
            isActive: true,
            isWithinPeriod: true,
            periodReason: 'OPEN',
            shouldShowAnnouncement: true,
            periodLabel: '상시',
            serverTime: new Date().toISOString()
        });
    }
});

export default router;
