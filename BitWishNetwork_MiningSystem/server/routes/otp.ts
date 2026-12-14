import express from 'express';
import { requireWalletAuth } from '../middleware/authWallet';
import speakeasy from 'speakeasy';
import User from '../models/User';

const router = express.Router();

/**
 * [공정 4] POST /api/otp/generate
 * Google OTP 고유 비밀키(Base32) 및 otpauth:// URI 동적 발급 API
 */
router.post('/generate', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress, currentOtpCode, secondPasswordHash } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '지갑 주소가 필요합니다.' });
        }

        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }

        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 지갑에는 OTP를 설정할 수 없습니다.' });
        }

        if (!user.isKycVerified) {
            return res.status(403).json({ success: false, message: 'KYC 승인 완료 회원만 Google OTP를 설정할 수 있습니다.' });
        }

        // 이미 OTP가 활성화된 계정은 무단 덮어쓰기 차단 (기존 6자리 OTP 또는 2차 비밀번호 검증 필수)
        if (user.isOTPEnabled && user.otpSecret) {
            const hasValidCurrentOtp = Boolean(
                currentOtpCode &&
                /^\d{6}$/.test(String(currentOtpCode).trim()) &&
                speakeasy.totp.verify({
                    secret: user.otpSecret,
                    encoding: 'base32',
                    token: String(currentOtpCode).trim(),
                    window: 1
                })
            );
            const hasValidSecondPw = Boolean(
                secondPasswordHash && secondPasswordHash === user.secondPasswordHash
            );

            if (!hasValidCurrentOtp && !hasValidSecondPw) {
                return res.status(403).json({
                    success: false,
                    message: '이미 Google OTP가 활성화되어 있습니다. 재설정하려면 기존 6자리 OTP 코드를 먼저 인증해 주십시오.'
                });
            }
        }

        const addressShort = cleanAddress.length >= 12
            ? `${cleanAddress.substring(0, 6)}...${cleanAddress.substring(cleanAddress.length - 4)}`
            : cleanAddress;

        const secret = speakeasy.generateSecret({
            length: 20,
            name: `BitWish Network (${addressShort})`,
            issuer: 'BitWish Network'
        });

        user.otpTempSecret = secret.base32;
        await user.save();

        console.log(`[OTP] 🔐 ${cleanAddress} Google OTP 임시 비밀키 동적 발급 완료`);

        return res.status(200).json({
            success: true,
            otpauthUrl: secret.otpauth_url,
            secretKey: secret.base32,
            isReset: Boolean(user.isOTPEnabled)
        });
    } catch (error: any) {
        console.error('[OTP Generate Error]:', error);
        return res.status(500).json({ success: false, message: 'Google OTP 비밀키 발급 중 서버 오류가 발생했습니다.' });
    }
});

/**
 * [공정 4] POST /api/otp/verify-and-enable
 * 스마트폰 Google Authenticator 6자리 코드 TOTP 수학적 검증 및 영구 활성화 API
 */
router.post('/verify-and-enable', requireWalletAuth, async (req, res) => {
    try {
        const { walletAddress, token } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '지갑 주소가 필요합니다.' });
        }

        const cleanToken = String(token || '').trim();
        if (!/^\d{6}$/.test(cleanToken)) {
            return res.status(400).json({ success: false, message: '6자리 숫자 OTP 인증 코드를 정확히 입력해 주십시오.' });
        }

        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }

        if (!user.otpTempSecret) {
            return res.status(400).json({ success: false, message: '발급된 OTP 임시 비밀키가 없습니다. QR코드를 먼저 생성해 주십시오.' });
        }

        const isValid = speakeasy.totp.verify({
            secret: user.otpTempSecret,
            encoding: 'base32',
            token: cleanToken,
            window: 1
        });

        if (!isValid) {
            return res.status(400).json({
                success: false,
                message: 'Google OTP 6자리 인증 코드가 일치하지 않거나 만료되었습니다.'
            });
        }

        user.otpSecret = user.otpTempSecret;
        user.otpTempSecret = null;
        user.isOTPEnabled = true;
        await user.save();

        console.log(`[OTP] ✅ ${cleanAddress} Google OTP 6자리 검증 통과 및 영구 활성화 완료`);

        return res.status(200).json({
            success: true,
            isOTPEnabled: true,
            message: 'Google OTP가 성공적으로 등록 및 활성화되었습니다.'
        });
    } catch (error: any) {
        console.error('[OTP Verify Error]:', error);
        return res.status(500).json({ success: false, message: 'Google OTP 검증 중 서버 오류가 발생했습니다.' });
    }
});

export default router;
