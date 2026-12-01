import express from 'express';
import { userController } from '../controllers/UserController';
import User from '../models/User'; // [추가] 추천 코드 DB 저장을 위한 모델 임포트

const router = express.Router();

// 사용자 등록 (지갑 생성)
router.post('/register', (req, res) => userController.register(req, res));

// 로그인 (지갑 복구/인증)
router.post('/login', (req, res) => userController.login(req, res));

// [공정 1 수복] 사용자 상태 및 50자리 사용 가능 잔액(availableBalance) 조회
router.get('/status/:walletAddress', (req, res) => userController.getUserStatus(req, res));

/**
 * [공정 3-2] POST /api/user/testnet/faucet
 * 테스트넷 전용 100 Test-BW 무료 리필 Faucet API (메인넷 실자산과 100% 격리)
 */
router.post('/testnet/faucet', async (req, res) => {
    try {
        const { walletAddress } = req.body;
        if (!walletAddress || typeof walletAddress !== 'string') {
            return res.status(400).json({ success: false, message: '유효한 지갑 주소를 입력해 주십시오.' });
        }

        const cleanAddress = walletAddress.trim();
        const user = await User.findOne({ walletAddress: new RegExp('^' + cleanAddress + '$', 'i') });
        if (!user) {
            return res.status(404).json({ success: false, message: '등록된 지갑을 찾을 수 없습니다.' });
        }
        if (user.isSystemWallet) {
            return res.status(403).json({ success: false, message: '시스템 금고 지갑에는 Faucet을 사용할 수 없습니다.' });
        }

        const DEFAULT_TESTNET_BALANCE = '100.00000000000000000000000000000000000000000000000000';
        user.testnetAvailableBalance = DEFAULT_TESTNET_BALANCE;
        await user.save();

        console.log(`[Testnet Faucet] 🧪 ${cleanAddress} 테스트넷 잔액 100.00000000 Test-BW 리셋 충전 완료`);

        return res.status(200).json({
            success: true,
            message: '테스트넷 잔액이 100.00000000 Test-BW로 충전되었습니다.',
            testnetAvailableBalance: DEFAULT_TESTNET_BALANCE
        });
    } catch (error: any) {
        console.error('[Testnet Faucet Error]:', error);
        return res.status(500).json({ success: false, message: '테스트넷 Faucet 충전 중 오류가 발생했습니다.' });
    }
});

/**
 * POST /api/user/code
 * 추천인 코드를 서버 DB(User 컬렉션)에 영구 저장 (Step 2 작업)
 */
router.post('/code', async (req, res) => {
    const { walletAddress, myReferralCode } = req.body;
    try {
        console.log(`[User] Syncing referral code for ${walletAddress}: ${myReferralCode}`);

        const updateResult = await User.findOneAndUpdate(
            { walletAddress: walletAddress },
            { $set: { myReferralCode: myReferralCode } },
            { new: true }
        );

        if (!updateResult) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        return res.json({ success: true, message: 'Referral code synced to server' });
    } catch (error) {
        console.error('[User] Code sync failure:', error);
        return res.status(500).json({ success: false, message: 'Server sync error' });
    }
});

// 추천인 코드 검증
router.get('/referral/:code', (req, res) => userController.checkReferralCode(req, res));

export default router;
