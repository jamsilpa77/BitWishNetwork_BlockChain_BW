import React, { useState, useEffect } from 'react';
import crypto from 'crypto';
import { QRCodeSVG } from 'qrcode.react';
import { walletService, validateSecondPasswordStrength } from '../../services/BlockchainService/WalletService';
import { signingService } from '../../services/BlockchainService/SigningService';
import { apiService } from '../../services/ApiService';
import { LanguageManager } from '@/utils/LanguageManager/LanguageManager';
import { Decimal } from 'decimal.js';
import { PrecisionCalculator } from '../../utils/PrecisionCalculator/PrecisionCalculator';
import KYCFormModal from './KYCFormModal';
import TransferModal from './TransferModal';
import KycNoticeBanner from '../Common/KycNoticeBanner';
import './MyWalletModal.css';

/**
 * ⚠️ 중요 준수 사항: 전역 모달, 공통 변수 함수 절대 포함하지 않는다
 * ❌ 전역 변수 사용 금지
 * ❌ 공통 함수 사용 금지  
 * ❌ 공통 클래스 사용 금지
 * ❌ 전역 모달 사용 금지
 * ❌ 중복 코드 사용 금지
 * ❌ 다른 컴포넌트와 상태 공유 금지
 * ❌ 전역 상태 관리 라이브러리 사용 금지
 * ✅ 모든 텍스트는 한국어, 영어, 일어, 중국어포함 언어 변경 되도록 모든 기능에 완벽하게 구현한다.
 */

import { RealTimeSyncService } from '@/services/MiningService/RealTimeSyncService';

interface MyWalletModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentLanguage: string;
    onOpenMining?: (address: string) => void;
    isActive?: boolean;
    onFocus?: () => void;
}

const MyWalletModal: React.FC<MyWalletModalProps> = ({
    isOpen,
    onClose,
    currentLanguage,
    onOpenMining,
    isActive,
    onFocus
}) => {
    const [languageManager] = useState(() => new LanguageManager());
    const [precisionCalculator] = useState(() => new PrecisionCalculator());
    const [realTimeSyncService] = useState(() => RealTimeSyncService.getInstance());
    const [activeTab, setActiveTab] = useState('overview');
    const [activeNetwork, setActiveNetwork] = useState<'MAINNET' | 'TESTNET'>('MAINNET');
    const [isFaucetLoading, setIsFaucetLoading] = useState(false);
    const [faucetMessage, setFaucetMessage] = useState<string | null>(null);
    const [walletAddress, setWalletAddress] = useState('');
    const [walletData, setWalletData] = useState<{
        balance: Decimal;
        availableBalance: Decimal;
        testnetAvailableBalance: Decimal;
        referralReward: Decimal;
        referralBonus: Decimal;
        isOTPEnabled: boolean;
        sigScheme?: string;
        isKycVerified: boolean;
        kycVerifiedDate?: string | null;
        myReferralCode?: string;
        referralList?: any[];
        miningHistory?: any[];
        miningStartedAt: string;
        isMining?: boolean;
    }>({
        balance: new Decimal(0),
        availableBalance: new Decimal(0),
        testnetAvailableBalance: new Decimal(100),
        referralReward: new Decimal(0),
        referralBonus: new Decimal(0),
        isOTPEnabled: false,
        sigScheme: 'ECDSA_SECP256K1_V1',
        isKycVerified: false,
        kycVerifiedDate: null,
        myReferralCode: '',
        referralList: [],
        miningHistory: [],
        miningStartedAt: '',
        isMining: false
    });
    const [viewMode, setViewMode] = useState<'dashboard' | 'otpSetup'>('dashboard');
    const [messageModal, setMessageModal] = useState<{
        isOpen: boolean;
        type: 'kycNotPeriod' | 'kycPendingForOtp' | 'kycCongrats' | '';
    }>({ isOpen: false, type: '' });
    const [isRotating, setIsRotating] = useState(false);
    const [isKYCModalOpen, setIsKYCModalOpen] = useState(false);
    const [transferModal, setTransferModal] = useState({ isOpen: false, type: 'send' as 'send' | 'receive' });
    const [currentTime, setCurrentTime] = useState(new Date());

    // [공정 4] Google OTP 동적 QR 발급 및 TOTP 검증 전용 상태
    const [otpAuthUrl, setOtpAuthUrl] = useState('');
    const [otpSecretKey, setOtpSecretKey] = useState('');
    const [otpToken, setOtpToken] = useState('');
    const [otpCurrentCode, setOtpCurrentCode] = useState('');
    const [otpLoading, setOtpLoading] = useState(false);

    // [공정 1-20261215B] 설정 탭 24단어 니모닉 인증 기반 2차 비밀번호 재발급 상태
    const [resetPwMnemonic, setResetPwMnemonic] = useState('');
    const [resetPwNew, setResetPwNew] = useState('');
    const [resetPwConfirm, setResetPwConfirm] = useState('');
    const [resetPwError, setResetPwError] = useState('');
    const [resetPwSuccess, setResetPwSuccess] = useState('');
    const [resetPwLoading, setResetPwLoading] = useState(false);

    // [공정 C-3] 설정 탭 기존 ECDSA_ONLY 지갑 자발 HYBRID(ECDSA + ML-DSA-65) 업그레이드 상태
    const [pqcUpgradePw, setPqcUpgradePw] = useState('');
    const [pqcUpgradeLoading, setPqcUpgradeLoading] = useState(false);
    const [pqcUpgradeError, setPqcUpgradeError] = useState('');
    const [pqcUpgradeSuccess, setPqcUpgradeSuccess] = useState('');
    const [otpError, setOtpError] = useState('');
    const [otpSuccessMsg, setOtpSuccessMsg] = useState('');
    const [otpCopied, setOtpCopied] = useState(false);
    const [otpResetFormOpen, setOtpResetFormOpen] = useState(false);

    // ═══════════════════════════════════════════════════════════════
    // [블록 트랜잭션 전용 독립 상태] - 외부 전역 간섭 완전 차단
    // ═══════════════════════════════════════════════════════════════
    const [blockTxList, setBlockTxList] = useState<any[]>([]);
    const [blockTxLoading, setBlockTxLoading] = useState(false);
    const [blockTxHasNext, setBlockTxHasNext] = useState(false);
    const [blockTxHasPrev, setBlockTxHasPrev] = useState(false);
    const [blockTxCursorStack, setBlockTxCursorStack] = useState<number[]>([]);

    // [블록 트랜잭션 4개국어 로컬 딕셔너리]
    const blockTxDict: Record<string, Record<string, string>> = {
        title: { ko: '블록 트랜잭션', en: 'Block Transactions', ja: 'ブロックトランザクション', zh: '区块交易' },
        blockHeight: { ko: '블록 높이', en: 'Block Height', ja: 'ブロック高さ', zh: '区块高度' },
        txHash: { ko: '트랜잭션 해시', en: 'Tx Hash', ja: 'TXハッシュ', zh: '交易哈希' },
        amount: { ko: '수량', en: 'Amount', ja: '数量', zh: '数量' },
        type: { ko: '유형', en: 'Type', ja: 'タイプ', zh: '类型' },
        status: { ko: '상태', en: 'Status', ja: 'ステータス', zh: '状态' },
        date: { ko: '일시', en: 'Date', ja: '日時', zh: '日期' },
        prev: { ko: '◀ 이전', en: '◀ Prev', ja: '◀ 前へ', zh: '◀ 上一页' },
        next: { ko: '다음 ▶', en: 'Next ▶', ja: '次へ ▶', zh: '下一页 ▶' },
        noData: { ko: '채굴 증명 트랜잭션이 아직 없습니다.', en: 'No mining proof transactions yet.', ja: 'マイニング証明トランザクションはまだありません。', zh: '暂无挖矿证明交易。' },
        loading: { ko: '로딩 중...', en: 'Loading...', ja: '読み込み중...', zh: '加载中...' },
        copied: { ko: '해시가 복사되었습니다!', en: 'Hash copied!', ja: 'ハッシュ가 복사되었습니다！', zh: '哈希已复制！' },
        minting: { ko: '채굴 발행', en: 'Minting', ja: 'マイニング発行', zh: '挖矿铸조' },
        referralReward: { ko: '추천 보상', en: 'Referral Reward', ja: '紹介報酬', zh: '推荐奖励' },
        confirmed: { ko: '확인됨', en: 'Confirmed', ja: '確認済み', zh: '已确认' },
        guide: { ko: '📌 1 BW 채굴 완료 시마다 채굴 증명 블록이 자동으로 기록됩니다.', en: '📌 A mining proof block is automatically recorded each time 1 BW is mined.', ja: '📌 1 BWの採掘が完了するたびにマイニング証明ブロックが自動的に記録されます。', zh: '📌 每次挖矿完成1 BW时，将自动记录挖矿证明区块。' }
    };
    const btt = (key: string) => blockTxDict[key]?.[currentLanguage] || blockTxDict[key]?.['en'] || key;

    const fetchBlockTransactions = async (cursor?: number | null, direction: string = 'next', cursorId?: string | null) => {
        if (!walletAddress) return;
        setBlockTxLoading(true);
        try {
            let url = `/api/mining/block-transactions/${walletAddress}?direction=${direction}`;
            if (cursor !== null && cursor !== undefined) url += `&cursor=${cursor}`;
            if (cursorId) url += `&cursorId=${encodeURIComponent(cursorId)}`;
            const resp = await fetch(url);
            const data = await resp.json();
            if (data.success) {
                setBlockTxList(data.transactions || []);
                setBlockTxHasNext(data.hasNext || false);
                setBlockTxHasPrev(data.hasPrev || false);
            }
        } catch (err) {
            console.error('[블록 트랜잭션 조회 실패]:', err);
        } finally {
            setBlockTxLoading(false);
        }
    };

    // ═══════════════════════════════════════════════════════════════
    // [공정 3] 개인 지갑 [거래 내역(history)] 전용 상태 및 4개국어 딕셔너리
    // ═══════════════════════════════════════════════════════════════
    const [txHistoryList, setTxHistoryList] = useState<any[]>([]);
    const [txHistoryLoading, setTxHistoryLoading] = useState(false);
    const [txHistoryDirection, setTxHistoryDirection] = useState<'ALL' | 'SENT' | 'RECEIVED'>('ALL');
    const [txHistoryPage, setTxHistoryPage] = useState(1);
    const [txHistoryTotalPages, setTxHistoryTotalPages] = useState(1);
    const [txHistoryTotalCount, setTxHistoryTotalCount] = useState(0);
    const [blockDetailModal, setBlockDetailModal] = useState<any>(null);

    const openWalletBlockDetail = async (height: number, network: 'MAINNET' | 'TESTNET') => {
        setBlockDetailModal({ blockHeight: height, network, loading: true });
        try {
            const resp = await fetch(`/api/stats/block/${height}?network=${network}`);
            const json = await resp.json();
            if (json.success && json.data) {
                setBlockDetailModal({ ...json.data, network });
            } else {
                setBlockDetailModal({ blockHeight: height, network, error: json.message || '블록 정보를 찾을 수 없습니다.' });
            }
        } catch {
            setBlockDetailModal({ blockHeight: height, network, error: '블록 정보 조회 중 오류가 발생했습니다.' });
        }
    };

    const txHistoryDict: Record<string, Record<string, string>> = {
        title: { ko: 'P2P · 테스트넷 거래 내역', en: 'P2P & Testnet History', ja: 'P2P・テストネット取引履歴', zh: 'P2P 与测试网交易记录' },
        all: { ko: '전체', en: 'All', ja: 'すべて', zh: '全部' },
        sent: { ko: '↑ 송금 (보낸 내역)', en: '↑ Sent', ja: '↑ 送金', zh: '↑ 转出' },
        received: { ko: '↓ 수신 (받은 내역)', en: '↓ Received', ja: '↓ 受取', zh: '↓ 转入' },
        date: { ko: '일시', en: 'Date', ja: '日時', zh: '日期' },
        direction: { ko: '구분', en: 'Type', ja: '区分', zh: '类型' },
        counterparty: { ko: '상대 지갑 주소', en: 'Counterparty', ja: '相手アドレス', zh: '对方地址' },
        amount: { ko: '수량', en: 'Amount', ja: '数量', zh: '数量' },
        fee: { ko: '수수료', en: 'Fee', ja: '手数料', zh: '手续费' },
        speed: { ko: '처리속도', en: 'Speed', ja: '処理速度', zh: '速度' },
        txHash: { ko: '트랜잭션 해시', en: 'Tx Hash', ja: 'TXハッシュ', zh: '交易哈希' },
        loading: { ko: '거래 내역을 불러오는 중...', en: 'Loading transaction history...', ja: '取引履歴を読み込み中...', zh: '正在加载交易记录...' },
        empty: { ko: '해당 네트워크의 송수신 거래 내역이 아직 없습니다.', en: 'No transfer history on this network yet.', ja: 'このネットワークでの送受信履歴はまだありません。', zh: '该网络暂无转账记录。' },
        copied: { ko: '복사되었습니다!', en: 'Copied!', ja: 'コピーしました！', zh: '已复制！' },
        prev: { ko: '◀ 이전', en: '◀ Prev', ja: '◀ 前へ', zh: '◀ 上一页' },
        next: { ko: '다음 ▶', en: 'Next ▶', ja: '次へ ▶', zh: '下一页 ▶' },
        sentBadge: { ko: '↑ 송금', en: '↑ SENT', ja: '↑ 送金', zh: '↑ 转出' },
        receivedBadge: { ko: '↓ 수신', en: '↓ RECEIVED', ja: '↓ 受取', zh: '↓ 转入' },
        faucetBadge: { ko: '🎁 Faucet 지급', en: '🎁 Faucet', ja: '🎁 Faucet 支給', zh: '🎁 Faucet 发放' },
        faucetSender: { ko: 'BitWish Testnet Faucet', en: 'BitWish Testnet Faucet', ja: 'BitWish Testnet Faucet', zh: 'BitWish Testnet Faucet' },
        blockProof: { ko: '블록 확정', en: 'Block Proof', ja: 'ブロック確定', zh: '区块确认' },
        pendingBlock: { ko: '⏳ 블록 대기중', en: '⏳ PENDING', ja: '⏳ 保留中', zh: '⏳ 等待出块' },
        totalUnit: { ko: '건', en: 'records', ja: '件', zh: '条' }
    };
    const htt = (key: string) => txHistoryDict[key]?.[currentLanguage] || txHistoryDict[key]?.['en'] || key;

    const fetchWalletTxHistory = async (
        targetPage: number = 1,
        targetDir: 'ALL' | 'SENT' | 'RECEIVED' = txHistoryDirection,
        targetNet: 'MAINNET' | 'TESTNET' = activeNetwork
    ) => {
        if (!walletAddress) return;
        setTxHistoryLoading(true);
        try {
            const resp = await apiService.getWalletTransactionHistory(walletAddress, targetNet, targetDir, targetPage, 15);
            if (resp.success) {
                setTxHistoryList(resp.data || []);
                setTxHistoryPage(resp.currentPage || targetPage);
                setTxHistoryTotalPages(resp.totalPages || 1);
                setTxHistoryTotalCount(resp.totalCount || 0);
                if ((resp.data || []).some((item: any) => item.status === 'PENDING')) {
                    setTimeout(() => {
                        apiService.getWalletTransactionHistory(walletAddress, targetNet, targetDir, targetPage, 15)
                            .then((refreshed) => {
                                if (refreshed.success) {
                                    setTxHistoryList(refreshed.data || []);
                                }
                            })
                            .catch(() => { });
                    }, 3500);
                }
            } else {
                setTxHistoryList([]);
            }
        } catch (e) {
            console.error('Failed to fetch wallet tx history:', e);
            setTxHistoryList([]);
        } finally {
            setTxHistoryLoading(false);
        }
    };

    const [position, setPosition] = useState(() => {
        if (typeof window !== 'undefined') {
            return { x: (window.innerWidth - 533) / 2, y: 140 };
        }
        return { x: 0, y: 140 };
    });
    const [isDragging, setIsDragging] = useState(false);
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

    useEffect(() => {
        const width = 533;
        const x = (window.innerWidth - width) / 2;
        const y = 140;
        setPosition({ x, y });
    }, [isOpen]);

    const handleMouseDown = (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest('.wallet-header')) {
            setIsDragging(true);
            setDragOffset({
                x: e.clientX - position.x,
                y: e.clientY - position.y
            });
        }
    };

    useEffect(() => {
        const handleMouseMove = (e: MouseEvent) => {
            if (isDragging) {
                const newX = e.clientX - dragOffset.x;
                const newY = e.clientY - dragOffset.y;
                setPosition({ x: newX, y: newY });
            }
        };

        const handleMouseUp = () => {
            setIsDragging(false);
        };

        if (isDragging) {
            window.addEventListener('mousemove', handleMouseMove);
            window.addEventListener('mouseup', handleMouseUp);
        }

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
    }, [isDragging, dragOffset]);

    // ═══════════════════════════════════════════════════════════════
    // [3단계] 1초 단위 타이머 및 한국 시간대(KST, UTC+9) 월 전환 실시간 감지
    // ═══════════════════════════════════════════════════════════════
    useEffect(() => {
        const getKSTYearMonth = (date: Date) => {
            // UTC 기준에 9시간 가산하여 정확한 KST 환산 연월 확보
            const kstOffset = 9 * 60 * 60 * 1000;
            const kstDate = new Date(date.getTime() + kstOffset);
            const y = kstDate.getUTCFullYear();
            const m = String(kstDate.getUTCMonth() + 1).padStart(2, '0');
            return `${y}-${m}`;
        };

        let prevKSTYM = getKSTYearMonth(new Date());

        const timer = setInterval(() => {
            const now = new Date();
            setCurrentTime(now);

            // [수복 완료] 임의의 가짜 고정 증가분(0.00000012)을 전면 제거하고, 
            // RealTimeSyncService의 50자리 초정밀 공식 증분율만 신뢰하여 데이터 왜곡을 원천 차단합니다.

            // 매초 검증을 통해 월 단위 롤오버 시점(예: 5/31 23:59:59 -> 6/1 00:00:00) 실시간 감지
            const currentKSTYM = getKSTYearMonth(now);
            if (prevKSTYM !== currentKSTYM) {
                console.log(`[Month Transition KST Detected]: ${prevKSTYM} -> ${currentKSTYM}. Auto fetching fresh wallet state...`);
                prevKSTYM = currentKSTYM;
                fetchWalletData();
            }
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    const fetchWalletData = async () => {
        const currentAddress = walletService.getCurrentWalletAddress();
        if (!currentAddress) return;

        setWalletAddress(currentAddress);

        try {
            const response = await apiService.getUserStatus(currentAddress);

            const referralResponse = await fetch(`/api/referral/stats/${currentAddress}`);
            const referralData = referralResponse.ok ? await referralResponse.json() : { success: false };

            const historyResponse = await fetch(`/api/mining/history/${currentAddress}`);
            const historyData = historyResponse.ok ? await historyResponse.json() : { success: false };

            if (response?.success) {
                const u = response.user;
                const m = response.miningState;
                const r = (referralData as any).success ? (referralData as any).data : null;

                // [새로 붙여넣을 코드]
                let startedAtStr = '';
                if (m?.miningStartTime) {
                    startedAtStr = m.miningStartTime;
                } else if (m?.startedAt) {
                    startedAtStr = m.startedAt;
                } else if (m?.createdAt) {
                    startedAtStr = m.createdAt;
                } else {
                    const now = new Date();
                    const fallbackDate = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 1);
                    startedAtStr = fallbackDate.toISOString();
                }

                setWalletData({
                    balance: new Decimal(m?.accumulatedReward || '0'),
                    availableBalance: new Decimal(u?.availableBalance || m?.availableBalance || '0'),
                    testnetAvailableBalance: new Decimal(u?.testnetAvailableBalance ?? '100'),
                    referralReward: new Decimal(r?.referralRewardStorage || u?.referralRewardStorage || '0'),
                    referralBonus: new Decimal(r?.referralBonusStorage || u?.referralBonusStorage || '0'),
                    isOTPEnabled: u?.isOTPEnabled || false,
                    sigScheme: u?.sigScheme || 'ECDSA_SECP256K1_V1',
                    isKycVerified: u?.isKycVerified || false,
                    kycVerifiedDate: u?.kycVerifiedDate || u?.approvedAt || null,
                    myReferralCode: r?.referralCode || u?.myReferralCode || '',
                    referralList: (r?.referralList || u?.referralList || []).map((item: any) => ({
                        ...item,
                        kycDetailStatus: item.kycDetailStatus || (item.isKycVerified ? '승인' : '미승인'),
                        is1BWMePaid: item.is1BWMePaid ?? (item.rewardStatus?.toUpperCase() === 'PAID' || item.rewardStatus?.toUpperCase() === 'COMPLETED'),
                        is2PercentMePaid: item.is2PercentMePaid ?? (item.rewardStatus?.toUpperCase() === 'PAID' || item.rewardStatus?.toUpperCase() === 'COMPLETED')
                    })),
                    // 백엔드가 완벽하게 정제/수복하여 보내준 전월의 기록 리스트 바인딩
                    miningHistory: (historyData as any).success ? (historyData as any).history : [],
                    isMining: m?.isMining || false,
                    miningStartedAt: startedAtStr
                } as any);
            }
        } catch (e) {
            console.error('Wallet real-time restoration error:', e);
        }
    };

    useEffect(() => {
        if (!isOpen) return;

        fetchWalletData();

        const unsubscribe = realTimeSyncService.subscribe((data) => {
            if (data && data.currentIssued >= 0) {
                console.log('[Wallet] Real-time data received:', data.currentIssued);
                setWalletData(prev => ({
                    ...prev,
                    balance: new Decimal(data.currentIssued),
                    referralBonus: new Decimal(data.referralBonusStorage)
                }));
            }
        });

        const handleUpdate = () => {
            fetchWalletData();
        };

        window.addEventListener('storage', handleUpdate);
        window.addEventListener('BW_DATA_UPDATED', handleUpdate);

        return () => {
            unsubscribe();
            window.removeEventListener('storage', handleUpdate);
            window.removeEventListener('BW_DATA_UPDATED', handleUpdate);
        };
    }, [isOpen]);

    if (!isOpen) return null;

    const getTranslation = (key: string) => {
        return languageManager.getTranslation(key, currentLanguage);
    };

    const handleCopyAddress = () => {
        navigator.clipboard.writeText(walletAddress);
        alert(getTranslation('wallet.dashboard.address') + ' ' + getTranslation('wallet.referral.modal.copied'));
    };

    const netDict: Record<string, Record<string, string>> = {
        mainnetLabel: { ko: '🌐 BitWish 메인넷', en: '🌐 BitWish Mainnet', ja: '🌐 BitWish メインネット', zh: '🌐 BitWish 主网' },
        testnetLabel: { ko: '🧪 BitWish 테스트넷', en: '🧪 BitWish Testnet', ja: '🧪 BitWish テストネット', zh: '🧪 BitWish 测试网' },
        testnetBadge: { ko: '🧪 Testnet Mode (P2P 실시간 전송 테스트 전용)', en: '🧪 Testnet Mode (P2P Transfer Test Only)', ja: '🧪 Testnet Mode (P2P送金テスト専用)', zh: '🧪 Testnet Mode (仅限P2P转账测试)' },
        testnetAvailable: { ko: '테스트넷 사용 가능 금액', en: 'Testnet Available Balance', ja: 'テストネット利用可能残高', zh: '测试网可用余额' },
        testnetDesc: { ko: '메인넷 실자산과 100% 격리되어 OTP 없이도 내 지갑 주소로 안전하게 P2P 송금·수수료·속도를 테스트할 수 있습니다.', en: '100% isolated from Mainnet assets. Safely test P2P transfers, fees, and speed without OTP.', ja: 'メインネット資産と完全に分離されており、OTPなしでP2P送金・手数料・速度を安全にテストできます。', zh: '与主网真实资产100%隔离，无需OTP即可安全测试P2P转账、手续费和速度。' },
        faucetBtn: { ko: '🔄 100 Test-BW 무료 충전 (Faucet)', en: '🔄 Refill 100 Test-BW (Faucet)', ja: '🔄 100 Test-BW 無料補充 (Faucet)', zh: '🔄 免费充值 100 Test-BW (Faucet)' },
        faucetLoading: { ko: '충전 중...', en: 'Refilling...', ja: '補充中...', zh: '充值中...' },
        faucetSuccess: { ko: '✅ 100.00000000 Test-BW가 충전되었습니다.', en: '✅ Refilled 100.00000000 Test-BW.', ja: '✅ 100.00000000 Test-BW が補充されました。', zh: '✅ 已充值 100.00000000 Test-BW。' },
        faucetFail: { ko: '충전에 실패했습니다. 다시 시도해 주세요.', en: 'Refill failed. Please try again.', ja: '補充に失敗しました。再試行してください。', zh: '充值失败，请重试。' }
    };
    const nt = (key: string) => netDict[key]?.[currentLanguage] || netDict[key]?.['en'] || key;

    // [공정 4] Google OTP 4개국어 다국어 딕셔너리
    const otpDict: Record<string, Record<string, string>> = {
        loadingQR: {
            ko: '암호화된 OTP 보안 키와 QR 코드를 생성하고 있습니다...',
            en: 'Generating encrypted OTP secret key and QR code...',
            ja: '暗号化されたOTP秘密鍵とQRコードを生成しています...',
            zh: '正在生成加密OTP密钥和二维码...'
        },
        manualKeyLabel: {
            ko: 'QR 스캔이 어려울 경우 수동 입력 키 (Base32)',
            en: 'Manual Setup Key (Base32) if QR scan fails',
            ja: 'QRスキャンが難しい場合の手動入力キー (Base32)',
            zh: '无法扫描二维码时的手动输入密钥 (Base32)'
        },
        copyKey: { ko: '복사', en: 'Copy', ja: 'コピー', zh: '复制' },
        copiedKey: { ko: '복사됨 ✓', en: 'Copied ✓', ja: 'コピー済 ✓', zh: '已复制 ✓' },
        genFail: {
            ko: 'OTP 비밀키 생성에 실패했습니다. 잠시 후 다시 시도해 주세요.',
            en: 'Failed to generate OTP secret key. Please try again.',
            ja: 'OTP秘密鍵の生成に失敗しました。しばらくして再試行してください。',
            zh: '生成OTP密钥失败，请稍后重试。'
        },
        invalidDigits: {
            ko: '6자리 숫자 인증 코드를 정확히 입력해 주세요.',
            en: 'Please enter a valid 6-digit numeric code.',
            ja: '6桁の数字認証コードを正確に入力してください。',
            zh: '请输入正确的6位数字验证码。'
        },
        verifying: { ko: '검증 중...', en: 'Verifying...', ja: '検証中...', zh: '验证中...' },
        enabledBadge: {
            ko: '✅ Google OTP 보안 보호 활성화됨',
            en: '✅ Google OTP Protection Enabled',
            ja: '✅ Google OTP セキュリティ保護 有効',
            zh: '✅ Google OTP 安全保护已启用'
        },
        enabledDesc: {
            ko: '회원님의 지갑에 실제 TOTP 기반 2단계 보안 인증이 안전하게 등록되어 있습니다.',
            en: 'Your wallet is protected with real TOTP two-factor authentication.',
            ja: 'お客様のウォレットにはTOTPベースの2段階認証が安全に登録されています。',
            zh: '您的钱包已安全启用基于真实TOTP的双重身份验证。'
        },
        resetTrigger: {
            ko: '🔄 OTP 기기 변경 / 재설정',
            en: '🔄 Reset / Change OTP Device',
            ja: '🔄 OTP端末変更 / 再設定',
            zh: '🔄 重置 / 更换OTP设备'
        },
        currentOtpLabel: {
            ko: '보안 확인: 현재 등록된 Google OTP 6자리 코드 입력',
            en: 'Security Check: Enter current 6-digit Google OTP code',
            ja: 'セキュリティ確認：現在登録済みの6桁OTPコードを入力',
            zh: '安全验证：请输入当前已绑定的6位Google OTP验证码'
        },
        issueNewQr: {
            ko: '새 QR 발급하기',
            en: 'Issue New QR',
            ja: '新しいQRを発行',
            zh: '生成新二维码'
        },
        retryGen: {
            ko: 'QR 다시 발급받기',
            en: 'Retry QR Generation',
            ja: 'QRを再発行',
            zh: '重新生成二维码'
        },
        backDashboard: {
            ko: '지갑 대시보드로 돌아가기',
            en: 'Back to Wallet Dashboard',
            ja: 'ウォレット画面に戻る',
            zh: '返回钱包主页'
        },
        activeTag: { ko: '등록완료', en: 'Active', ja: '登録済', zh: '已启用' }
    };
    const ot = (key: string) => otpDict[key]?.[currentLanguage] || otpDict[key]?.['en'] || key;

    const resetOtpTempState = () => {
        setOtpAuthUrl('');
        setOtpSecretKey('');
        setOtpToken('');
        setOtpCurrentCode('');
        setOtpError('');
        setOtpCopied(false);
        setOtpResetFormOpen(false);
    };

    const handleStartOtpGenerate = async (currentOtpCode?: string) => {
        if (!walletAddress) return;
        setOtpLoading(true);
        setOtpError('');
        setOtpSuccessMsg('');
        setOtpCopied(false);

        try {
            const res = await fetch('/api/otp/generate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    walletAddress,
                    currentOtpCode: currentOtpCode ? currentOtpCode.trim() : undefined
                })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                setOtpError(data.message || ot('genFail'));
                return;
            }
            setOtpAuthUrl(data.otpauthUrl || '');
            setOtpSecretKey(data.secretKey || '');
            setOtpToken('');
            setOtpCurrentCode('');
            setOtpResetFormOpen(false);
        } catch (err) {
            setOtpError(ot('genFail'));
        } finally {
            setOtpLoading(false);
        }
    };

    const handleVerifyAndEnableOtp = async () => {
        const cleanToken = otpToken.trim();
        if (!/^\d{6}$/.test(cleanToken)) {
            setOtpError(ot('invalidDigits'));
            return;
        }
        setOtpLoading(true);
        setOtpError('');

        try {
            const res = await fetch('/api/otp/verify-and-enable', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ walletAddress, token: cleanToken })
            });
            const data = await res.json();
            if (!res.ok || !data.success) {
                setOtpError(data.message || getTranslation('wallet.dashboard.messages.otpFailed'));
                return;
            }
            setWalletData(prev => ({ ...prev, isOTPEnabled: true }));
            setOtpAuthUrl('');
            setOtpSecretKey('');
            setOtpToken('');
            setOtpCurrentCode('');
            setOtpResetFormOpen(false);
            setOtpSuccessMsg(getTranslation('wallet.dashboard.messages.otpSuccess'));
            await fetchWalletData();
        } catch (err) {
            setOtpError(getTranslation('wallet.dashboard.messages.otpFailed'));
        } finally {
            setOtpLoading(false);
        }
    };

    const handleFaucetRefill = async () => {
        if (!walletAddress || isFaucetLoading) return;
        setIsFaucetLoading(true);
        setFaucetMessage(null);
        try {
            const resp = await fetch('/api/user/testnet/faucet', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ walletAddress })
            });
            const result = await resp.json();
            if (result.success) {
                setWalletData(prev => ({
                    ...prev,
                    testnetAvailableBalance: new Decimal(result.testnetAvailableBalance || '100')
                }));
                setFaucetMessage(result.message || nt('faucetSuccess'));
                fetchWalletTxHistory(1, txHistoryDirection, 'TESTNET');
            } else {
                if (result.testnetAvailableBalance) {
                    setWalletData(prev => ({
                        ...prev,
                        testnetAvailableBalance: new Decimal(result.testnetAvailableBalance)
                    }));
                }
                setFaucetMessage(result.message || nt('faucetFail'));
            }
        } catch {
            setFaucetMessage(nt('faucetFail'));
        } finally {
            setIsFaucetLoading(false);
            setTimeout(() => setFaucetMessage(null), 3500);
        }
    };

    const handleRefresh = () => {
        setIsRotating(true);
        fetchWalletData();
        setTimeout(() => setIsRotating(false), 1000);
    };

    const shortAddress = walletAddress ? `${walletAddress.substring(0, 6)}......${walletAddress.substring(walletAddress.length - 4)}` : '';

    return (
        <div
            className="my-wallet-modal-overlay"
            onMouseDownCapture={onFocus}
            style={{
                pointerEvents: (isKYCModalOpen || transferModal.isOpen || messageModal.isOpen) ? 'auto' : 'none',
                backgroundColor: (isKYCModalOpen || transferModal.isOpen || messageModal.isOpen) ? 'rgba(0, 0, 0, 0.65)' : 'transparent',
                backdropFilter: (isKYCModalOpen || transferModal.isOpen || messageModal.isOpen) ? 'blur(6px)' : 'none',
                zIndex: isActive ? 10100 : 10000
            }}
        >
            <div
                className="my-wallet-modal"
                onMouseDown={(e) => {
                    handleMouseDown(e);
                    if (onFocus) onFocus();
                }}
                onMouseDownCapture={onFocus}
                style={typeof window !== 'undefined' && window.innerWidth <= 768 ? {
                    pointerEvents: 'auto',
                    zIndex: isActive ? 10100 : 10002
                } : {
                    position: 'fixed',
                    left: `${position.x}px`,
                    top: `${position.y}px`,
                    pointerEvents: 'auto',
                    cursor: isDragging ? 'grabbing' : 'default',
                    zIndex: isActive ? 10100 : 10002,
                    boxShadow: isActive ? '0 20px 50px rgba(0,0,0,0.4)' : '0 10px 30px rgba(0,0,0,0.2)',
                    transition: 'box-shadow 0.2s ease',
                    margin: 0
                }}
            >
                {/* Header */}
                <div className={`wallet-header ${activeNetwork === 'TESTNET' ? 'testnet-header' : ''}`} style={{ cursor: 'grab', userSelect: 'none' }}>
                    <div className="header-top-row">
                        <div className="header-left-group">
                            <h2 className="header-title">{getTranslation('wallet.dashboard.title')}</h2>
                        </div>
                        <div className="header-right-group" style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '5px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <div className="status-badge">
                                    <div className="status-dot"></div>
                                    <span>{getTranslation('wallet.dashboard.statusActive')}</span>
                                </div>
                                <button className="logout-btn" onClick={() => {
                                    if (!window.confirm(getTranslation('wallet.dashboard.logout.confirm') || '로그아웃 하시겠습니까?')) return;

                                    localStorage.removeItem('wallet_auth_session');
                                    localStorage.removeItem('bw_auth_session');
                                    localStorage.removeItem('bw_mining_auth');
                                    localStorage.removeItem('bw_auth_token');
                                    sessionStorage.removeItem('bw_ephemeral_unlock_key');

                                    setWalletAddress('');
                                    setWalletData({
                                        balance: new Decimal(0),
                                        availableBalance: new Decimal(0),
                                        testnetAvailableBalance: new Decimal(100),
                                        referralReward: new Decimal(0),
                                        referralBonus: new Decimal(0),
                                        isOTPEnabled: false,
                                        isKycVerified: false,
                                        myReferralCode: '',
                                        miningStartedAt: ''
                                    });

                                    window.dispatchEvent(new Event('BW_WALLET_LOGOUT'));
                                    onClose();
                                }}>{getTranslation('wallet.dashboard.logout.title')}</button>

                                <button className={`refresh-btn ${isRotating ? 'rotating' : ''}`} onClick={handleRefresh}>
                                    ↻
                                </button>
                            </div>
                        </div>
                    </div>
                    <div className="header-address-row">
                        <span className="header-address-label">{getTranslation('wallet.dashboard.address')}:</span>
                        <span className="header-address-value">{shortAddress}</span>
                        <button className="header-copy-btn" onClick={handleCopyAddress}>
                            📋 {getTranslation('wallet.dashboard.copyAddress')}
                        </button>

                        <div style={{ marginLeft: 'auto', display: 'flex', gap: '10px' }}>
                            <button
                                className="mining-start-btn"
                                style={{
                                    backgroundColor: '#2563EB',
                                    color: 'white',
                                    border: 'none',
                                    padding: '10px 22px',
                                    borderRadius: '8px',
                                    fontSize: '15px',
                                    cursor: 'pointer',
                                    fontWeight: '900',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '8px',
                                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                                    transition: 'all 0.2s ease'
                                }}
                                onClick={() => {
                                    if (onOpenMining) {
                                        onClose();
                                        onOpenMining(walletAddress);
                                    } else {
                                        alert(getTranslation('wallet.dashboard.messages.miningNotConnected'));
                                    }
                                }}
                            >
                                ⛏️ {getTranslation('wallet.dashboard.actions.startMining')}
                            </button>
                        </div>
                    </div>

                    {/* [공정 3-3] Pi Network 스타일 듀얼 네트워크 스위처 (메인넷 BW vs 테스트 BW) */}
                    <div className="network-switcher-bar">
                        <button
                            type="button"
                            className={`network-pill-btn ${activeNetwork === 'MAINNET' ? 'active-mainnet' : ''}`}
                            onClick={() => {
                                setActiveNetwork('MAINNET');
                                setFaucetMessage(null);
                                if (activeTab === 'history') fetchWalletTxHistory(1, txHistoryDirection, 'MAINNET');
                            }}
                        >
                            {nt('mainnetLabel')}
                        </button>
                        <button
                            type="button"
                            className={`network-pill-btn ${activeNetwork === 'TESTNET' ? 'active-testnet' : ''}`}
                            onClick={() => {
                                setActiveNetwork('TESTNET');
                                setFaucetMessage(null);
                                if (activeTab === 'history') fetchWalletTxHistory(1, txHistoryDirection, 'TESTNET');
                            }}
                        >
                            {nt('testnetLabel')}
                        </button>
                    </div>
                </div>

                {/* Tabs */}
                <div className="wallet-tabs">
                    <button
                        className={`tab-item ${activeTab === 'overview' ? 'active' : ''}`}
                        onClick={() => setActiveTab('overview')}
                    >
                        {getTranslation('wallet.dashboard.tabs.overview')}
                    </button>
                    <button
                        className={`tab-item ${activeTab === 'history' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('history'); fetchWalletTxHistory(1, txHistoryDirection, activeNetwork); }}
                    >
                        {getTranslation('wallet.dashboard.tabs.history')}
                    </button>
                    <button
                        className={`tab-item ${activeTab === 'miningRewards' ? 'active' : ''}`}
                        onClick={() => setActiveTab('miningRewards')}
                    >
                        {getTranslation('wallet.dashboard.tabs.miningRewards')}
                    </button>
                    <button
                        className={`tab-item ${activeTab === 'referralRewards' ? 'active' : ''}`}
                        onClick={() => setActiveTab('referralRewards')}
                    >
                        {getTranslation('wallet.dashboard.tabs.referralRewards')}
                    </button>
                    <button
                        className={`tab-item ${activeTab === 'blockTx' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('blockTx'); fetchBlockTransactions(null, 'next'); setBlockTxCursorStack([]); }}
                    >
                        {btt('title')}
                    </button>
                    <button
                        className={`tab-item ${activeTab === 'settings' ? 'active' : ''}`}
                        onClick={() => setActiveTab('settings')}
                    >
                        {getTranslation('wallet.dashboard.tabs.settings')}
                    </button>
                </div>

                {/* Content */}
                <div className="wallet-content">
                    {activeTab === 'overview' && (
                        <div className="overview-container">
                            <div className="cards-grid">
                                {/* Balance Card */}
                                <div className={`info-card balance-card ${activeNetwork === 'TESTNET' ? 'testnet-balance-card' : ''}`}>
                                    {activeNetwork === 'TESTNET' ? (
                                        <>
                                            <div className="testnet-mode-badge">{nt('testnetBadge')}</div>
                                            <h3 className="card-title" style={{ display: 'block', fontSize: '1.15rem', fontWeight: 800, color: '#5B21B6', marginBottom: '16px', marginTop: 0 }}>
                                                {nt('testnetAvailable')}
                                            </h3>

                                            <div className="balance-row">
                                                <span className="balance-label">{nt('testnetAvailable')}</span>
                                                <span className="balance-value-wrapper">
                                                    <span className="balance-value purple-testnet">
                                                        {precisionCalculator.formatForUI(walletData.testnetAvailableBalance)}
                                                        <span className="unit">Test-BW</span>
                                                    </span>
                                                    <span className="balance-tooltip">{precisionCalculator.formatForUI(walletData.testnetAvailableBalance)} Test-BW</span>
                                                </span>
                                            </div>

                                            <div className="info-box purple-bg" style={{ marginTop: '12px' }}>
                                                {nt('testnetDesc')}
                                            </div>

                                            <div className="faucet-action-row">
                                                <button
                                                    type="button"
                                                    className="testnet-faucet-btn"
                                                    onClick={handleFaucetRefill}
                                                    disabled={isFaucetLoading}
                                                >
                                                    {isFaucetLoading ? nt('faucetLoading') : nt('faucetBtn')}
                                                </button>
                                            </div>
                                            {faucetMessage && (
                                                <div className="faucet-feedback-msg">{faucetMessage}</div>
                                            )}
                                        </>
                                    ) : (
                                        <>
                                            <h3 className="card-title" style={{ display: 'block', fontSize: '1.2rem', fontWeight: 800, color: '#111827', marginBottom: '20px', marginTop: 0 }}>{getTranslation('wallet.dashboard.balance.title')}</h3>

                                            <div className="balance-row">
                                                <span className="balance-label">{getTranslation('wallet.dashboard.balance.realTimeReward')}</span>
                                                <span className="balance-value-wrapper">
                                                    <span className="balance-value green">{precisionCalculator.formatForUI(walletData.balance)}<span className="unit">BW</span></span>
                                                    <span className="balance-tooltip">{precisionCalculator.formatForUI(walletData.balance)} BW</span>
                                                </span>
                                            </div>
                                            <div className="info-box purple-bg">
                                                {getTranslation('wallet.dashboard.balance.realTimeDesc')}
                                            </div>

                                            <div className="balance-row mt-20">
                                                <span className="balance-label">{getTranslation('wallet.dashboard.balance.available')}</span>
                                                <span className="balance-value-wrapper">
                                                    <span className="balance-value black">{precisionCalculator.formatForUI(walletData.availableBalance)}<span className="unit">BW</span></span>
                                                    <span className="balance-tooltip">{precisionCalculator.formatForUI(walletData.availableBalance)} BW</span>
                                                </span>
                                            </div>
                                            <div className="info-box blue-bg">
                                                {getTranslation('wallet.dashboard.balance.availableDesc')}
                                            </div>
                                        </>
                                    )}
                                </div>

                                {/* Referral Bonus Card */}
                                <div className="info-card referral-card">
                                    <h3 className="card-title purple-text" style={{ display: 'block', fontSize: '1.2rem', fontWeight: 800, color: '#7C3AED', marginBottom: '20px', marginTop: 0 }}>{getTranslation('wallet.dashboard.referral.title')}</h3>

                                    <div className="balance-row">
                                        <span className="balance-label">{getTranslation('wallet.dashboard.referral.storage')}</span>
                                        <span className="balance-value-wrapper">
                                            <span className="balance-value orange">{precisionCalculator.formatForUI(walletData.referralReward)}<span className="unit">BW</span></span>
                                        </span>
                                    </div>

                                    <div className="balance-row mt-20">
                                        <div className="balance-label-multiline">
                                            <div>{getTranslation('wallet.dashboard.referral.bonusStorage')}</div>
                                        </div>
                                        <span className="balance-value-wrapper">
                                            <span className="balance-value orange">{precisionCalculator.formatForUI(walletData.referralBonus)}<span className="unit">BW</span></span>
                                        </span>
                                    </div>

                                    <div className="referral-code-box" style={{ marginTop: '20px', marginBottom: '15px', padding: '12px', backgroundColor: '#e0f7fa', borderRadius: '8px', border: '1px solid #b2ebf2', textAlign: 'center' }}>
                                        <div style={{ fontSize: '14px', fontWeight: 'bold', color: '#006064', marginBottom: '5px' }}>
                                            {getTranslation('wallet.dashboard.referral.myCode')}
                                        </div>
                                        <div style={{ fontSize: '16px', fontWeight: 'bold', color: '#00838f', letterSpacing: '1px', wordBreak: 'break-all' }}>
                                            {walletData?.myReferralCode || '-'}
                                        </div>
                                    </div>

                                    <div className="info-box purple-bg pin-icon">
                                        📌 {getTranslation('wallet.dashboard.referral.note')}
                                    </div>
                                </div>
                            </div>

                            <KycNoticeBanner
                                variant="wallet"
                                currentLanguage={currentLanguage}
                                onOpenKyc={() => setIsKYCModalOpen(true)}
                            />

                            <div className="action-buttons-grid-2x2">
                                <button
                                    className="action-btn receive-btn"
                                    onClick={() => setTransferModal({ isOpen: true, type: 'receive' })}
                                >
                                    ↓ {getTranslation('wallet.dashboard.actions.receive')} ↓
                                </button>
                                <button
                                    className="action-btn send-btn"
                                    onClick={() => setTransferModal({ isOpen: true, type: 'send' })}
                                >
                                    ↑ {getTranslation('wallet.dashboard.actions.send')} ↑
                                </button>
                                <button
                                    className="action-btn otp-btn purple-btn"
                                    onClick={() => {
                                        if (!walletData.isKycVerified) {
                                            setMessageModal({ isOpen: true, type: 'kycPendingForOtp' });
                                        } else if (walletData.isOTPEnabled) {
                                            resetOtpTempState();
                                            setOtpSuccessMsg('');
                                            setViewMode('otpSetup');
                                        } else {
                                            setMessageModal({ isOpen: true, type: 'kycCongrats' });
                                        }
                                    }}
                                >
                                    🔑 {getTranslation('wallet.dashboard.actions.otpSetup.title')}
                                    {walletData.isOTPEnabled ? ` (${ot('activeTag')})` : ''}
                                </button>
                                <button
                                    className="action-btn kyc-btn orange-btn"
                                    onClick={() => setIsKYCModalOpen(true)}
                                >
                                    🛡️ {getTranslation('wallet.dashboard.actions.kycApplyNow')}
                                </button>
                            </div>

                            <div className="address-footer-section">
                                <div className="address-header">
                                    <span className="key-icon">🔑</span>
                                    <span className="footer-label">{getTranslation('wallet.dashboard.address')}</span>
                                </div>
                                <div className="address-box">
                                    <span className="full-address">{walletAddress}</span>
                                    <button className="footer-copy-btn" onClick={handleCopyAddress}>
                                        📋 {getTranslation('wallet.dashboard.copyAddress')}
                                    </button>
                                </div>
                            </div>
                        </div>
                    )}
                    {/* [공정 3] 개인 지갑 P2P/테스트넷 거래 내역 탭 */}
                    {activeTab === 'history' && (
                        <div style={{ padding: '10px' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '10px', marginBottom: '12px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                                    <h4 style={{ color: '#111827', margin: 0, fontSize: '16px', fontWeight: 'bold' }}>
                                        💸 {htt('title')}
                                    </h4>
                                    <span style={{
                                        fontSize: '11px',
                                        padding: '3px 9px',
                                        borderRadius: '999px',
                                        fontWeight: 700,
                                        backgroundColor: activeNetwork === 'TESTNET' ? '#EDE9FE' : '#DBEAFE',
                                        color: activeNetwork === 'TESTNET' ? '#6D28D9' : '#1D4ED8'
                                    }}>
                                        {activeNetwork === 'TESTNET' ? '🧪 TESTNET (Test-BW)' : '🌐 MAINNET (BW)'}
                                    </span>
                                    <span style={{ fontSize: '12px', color: '#6B7280', fontWeight: 600 }}>
                                        ({txHistoryTotalCount} {htt('totalUnit')})
                                    </span>
                                </div>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    {(['ALL', 'SENT', 'RECEIVED'] as const).map((dir) => (
                                        <button
                                            key={dir}
                                            type="button"
                                            onClick={() => {
                                                setTxHistoryDirection(dir);
                                                fetchWalletTxHistory(1, dir, activeNetwork);
                                            }}
                                            style={{
                                                padding: '6px 12px',
                                                borderRadius: '8px',
                                                border: txHistoryDirection === dir ? '1.5px solid #2563EB' : '1px solid #D1D5DB',
                                                backgroundColor: txHistoryDirection === dir ? '#EFF6FF' : '#FFFFFF',
                                                color: txHistoryDirection === dir ? '#1D4ED8' : '#4B5563',
                                                fontSize: '12px',
                                                fontWeight: 700,
                                                cursor: 'pointer'
                                            }}
                                        >
                                            {dir === 'ALL' ? htt('all') : dir === 'SENT' ? htt('sent') : htt('received')}
                                        </button>
                                    ))}
                                </div>
                            </div>

                            <div style={{ overflowX: 'auto', backgroundColor: '#FFFFFF', borderRadius: '10px', boxShadow: '0 2px 10px rgba(0,0,0,0.06)', border: '1px solid #E5E7EB' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '12px' }}>
                                    <thead style={{ backgroundColor: '#F8FAFC', borderBottom: '2px solid #E2E8F0' }}>
                                        <tr>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('date')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('direction')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('counterparty')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap', textAlign: 'right' }}>{htt('amount')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap', textAlign: 'right' }}>{htt('fee')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('speed')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('blockProof')}</th>
                                            <th style={{ padding: '11px 8px', color: '#334155', whiteSpace: 'nowrap' }}>{htt('txHash')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {txHistoryLoading ? (
                                            <tr><td colSpan={8} style={{ padding: '36px', color: '#64748B' }}>{htt('loading')}</td></tr>
                                        ) : txHistoryList.length > 0 ? (
                                            txHistoryList.map((tx: any, idx: number) => {
                                                const isFaucet = tx.type === 'FAUCET' || tx.senderAddress === 'BITWISH_TESTNET_FAUCET';
                                                const isSent = !isFaucet && tx.direction === 'SENT';
                                                const unit = activeNetwork === 'TESTNET' ? 'Test-BW' : 'BW';
                                                const cp = tx.counterpartyAddress || '-';
                                                const shortCp = isFaucet
                                                    ? htt('faucetSender')
                                                    : (cp.length > 14 ? `${cp.substring(0, 6)}...${cp.substring(cp.length - 6)}` : cp);
                                                const shortHash = tx.txHash ? `${tx.txHash.substring(0, 8)}...${tx.txHash.substring(tx.txHash.length - 6)}` : '-';
                                                const amtFormatted = Number(tx.amountStr || tx.amount || 0).toFixed(4);
                                                const feeFormatted = Number(tx.feeStr || tx.fee || 0).toFixed(4);
                                                return (
                                                    <tr key={tx.txHash || idx} style={{ borderBottom: '1px solid #F1F5F9' }}>
                                                        <td style={{ padding: '10px 8px', color: '#475569', whiteSpace: 'nowrap', fontSize: '11px' }}>
                                                            {tx.timestamp ? new Date(tx.timestamp).toLocaleString(currentLanguage === 'ko' ? 'ko-KR' : currentLanguage === 'ja' ? 'ja-JP' : currentLanguage === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '-'}
                                                        </td>
                                                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                                                            <span style={{
                                                                fontSize: '11px',
                                                                padding: '3px 7px',
                                                                borderRadius: '6px',
                                                                fontWeight: 700,
                                                                backgroundColor: isFaucet ? '#F3E8FF' : (isSent ? '#FEE2E2' : '#DCFCE7'),
                                                                color: isFaucet ? '#7E22CE' : (isSent ? '#B91C1C' : '#15803D')
                                                            }}>
                                                                {isFaucet ? htt('faucetBadge') : (isSent ? htt('sentBadge') : htt('receivedBadge'))}
                                                            </span>
                                                        </td>
                                                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', fontFamily: isFaucet ? 'inherit' : 'monospace', color: isFaucet ? '#6D28D9' : '#1E293B', fontWeight: isFaucet ? 600 : 400 }}>
                                                            <span>{shortCp}</span>
                                                            {!isFaucet && cp !== '-' && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => { navigator.clipboard.writeText(cp); alert(htt('copied')); }}
                                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', marginLeft: '4px', fontSize: '11px' }}
                                                                    title="Copy Address"
                                                                >📋</button>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '10px 8px', textAlign: 'right', fontWeight: 700, color: isSent ? '#DC2626' : '#059669', whiteSpace: 'nowrap' }}>
                                                            {isSent ? '-' : '+'}{amtFormatted} {unit}
                                                        </td>
                                                        <td style={{ padding: '10px 8px', textAlign: 'right', color: '#64748B', whiteSpace: 'nowrap' }}>
                                                            {isSent ? `${feeFormatted} ${unit}` : '-'}
                                                        </td>
                                                        <td style={{ padding: '10px 8px', color: '#0284C7', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                                            ⚡ {tx.executionTimeMs || 0}ms
                                                        </td>
                                                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                                                            {tx.status === 'PENDING' ? (
                                                                <span style={{ fontSize: '11px', padding: '3px 7px', borderRadius: '6px', fontWeight: 700, backgroundColor: '#FEF3C7', color: '#B45309' }}>
                                                                    {htt('pendingBlock')}
                                                                </span>
                                                            ) : (tx.blockHeight !== null && tx.blockHeight !== undefined) ? (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openWalletBlockDetail(tx.blockHeight, activeNetwork)}
                                                                    style={{
                                                                        fontSize: '11px',
                                                                        padding: '3px 8px',
                                                                        borderRadius: '6px',
                                                                        fontWeight: 700,
                                                                        backgroundColor: activeNetwork === 'TESTNET' ? '#EDE9FE' : '#DCFCE7',
                                                                        color: activeNetwork === 'TESTNET' ? '#6D28D9' : '#15803D',
                                                                        border: `1px solid ${activeNetwork === 'TESTNET' ? '#C4B5FD' : '#86EFAC'}`,
                                                                        cursor: 'pointer'
                                                                    }}
                                                                    title="블록 상세 증명 조회"
                                                                >
                                                                    ⛓️ #{tx.blockHeight}
                                                                </button>
                                                            ) : (
                                                                <span style={{ fontSize: '11px', color: '#16A34A', fontWeight: 600 }}>✅ SUCCESS</span>
                                                            )}
                                                        </td>
                                                        <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', fontFamily: 'monospace', color: '#64748B' }}>
                                                            <span>{shortHash}</span>
                                                            {tx.txHash && (
                                                                <button
                                                                    type="button"
                                                                    onClick={() => { navigator.clipboard.writeText(tx.txHash); alert(htt('copied')); }}
                                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', marginLeft: '4px', fontSize: '11px' }}
                                                                    title="Copy Hash"
                                                                >📋</button>
                                                            )}
                                                        </td>
                                                    </tr>
                                                );
                                            })
                                        ) : (
                                            <tr><td colSpan={8} style={{ padding: '36px', color: '#94A3B8' }}>{htt('empty')}</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {txHistoryTotalPages > 1 && (
                                <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '14px', marginTop: '14px' }}>
                                    <button
                                        type="button"
                                        disabled={txHistoryPage <= 1}
                                        onClick={() => fetchWalletTxHistory(txHistoryPage - 1, txHistoryDirection, activeNetwork)}
                                        style={{
                                            padding: '6px 14px', borderRadius: '6px', border: '1px solid #CBD5E1',
                                            backgroundColor: txHistoryPage <= 1 ? '#F1F5F9' : '#FFFFFF',
                                            color: txHistoryPage <= 1 ? '#94A3B8' : '#1E293B',
                                            fontWeight: 700, fontSize: '12px', cursor: txHistoryPage <= 1 ? 'not-allowed' : 'pointer'
                                        }}
                                    >{htt('prev')}</button>
                                    <span style={{ fontSize: '12px', fontWeight: 700, color: '#334155' }}>
                                        {txHistoryPage} / {txHistoryTotalPages}
                                    </span>
                                    <button
                                        type="button"
                                        disabled={txHistoryPage >= txHistoryTotalPages}
                                        onClick={() => fetchWalletTxHistory(txHistoryPage + 1, txHistoryDirection, activeNetwork)}
                                        style={{
                                            padding: '6px 14px', borderRadius: '6px', border: '1px solid #CBD5E1',
                                            backgroundColor: txHistoryPage >= txHistoryTotalPages ? '#F1F5F9' : '#FFFFFF',
                                            color: txHistoryPage >= txHistoryTotalPages ? '#94A3B8' : '#1E293B',
                                            fontWeight: 700, fontSize: '12px', cursor: txHistoryPage >= txHistoryTotalPages ? 'not-allowed' : 'pointer'
                                        }}
                                    >{htt('next')}</button>
                                </div>
                            )}
                        </div>
                    )}
                    {activeTab === 'referralRewards' && (
                        <div className="referral-list-container" style={{ padding: '10px' }}>
                            <h4 style={{ color: '#111827', marginBottom: '15px', fontSize: '16px', fontWeight: 'bold' }}>{getTranslation('wallet.dashboard.referralTable.title')}</h4>
                            <div className="referral-history-table-wrapper" style={{ overflowX: 'auto', backgroundColor: 'white', borderRadius: '10px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '12px' }}>
                                    <thead style={{ backgroundColor: '#F9FAFB', borderBottom: '2px solid #E5E7EB' }}>
                                        <tr>
                                            <th style={{ padding: '12px 5px', color: '#374151' }}>{getTranslation('wallet.dashboard.referralTable.header.subscriber')}</th>
                                            <th style={{ padding: '12px 5px', color: '#374151' }}>{getTranslation('wallet.dashboard.referralTable.header.joinDate')}</th>
                                            <th style={{ padding: '12px 5px', color: '#374151' }}>{getTranslation('wallet.dashboard.referralTable.header.reward1BW')}</th>
                                            <th style={{ padding: '12px 5px', color: '#374151' }}>{getTranslation('wallet.dashboard.referralTable.header.bonus2Percent')}</th>
                                            <th style={{ padding: '12px 5px', color: '#374151' }}>{getTranslation('wallet.dashboard.referralTable.header.kycStatus')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {((walletData as any)?.referralList || []).length > 0 ? (
                                            ((walletData as any).referralList).map((ref: any, idx: number) => (
                                                <tr key={idx} style={{ borderBottom: '1px solid #F3F4F6' }}>
                                                    <td style={{ padding: '10px 5px', fontWeight: 'bold', color: ref.isParentRow ? '#DC2626' : '#2563EB' }}>
                                                        {ref.isParentRow
                                                            ? (ref.childWalletAddress || ref.walletAddress || '-')
                                                            : ((ref.childWalletAddress || ref.walletAddress) ? `BW${String(ref.childWalletAddress || ref.walletAddress).substring(2, 8)}...` : '-')}
                                                    </td>
                                                    <td style={{ padding: '10px 5px', color: '#6B7280' }}>
                                                        {new Date(ref.joinedAt).toLocaleString(currentLanguage === 'ko' ? 'ko-KR' : currentLanguage === 'ja' ? 'ja-JP' : currentLanguage === 'zh' ? 'zh-CN' : 'en-US', {
                                                            year: 'numeric', month: '2-digit', day: '2-digit',
                                                            hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
                                                        }).replace(/\//g, '.')}
                                                    </td>
                                                    <td style={{ padding: '10px 5px', fontWeight: 'bold', color: ref.is1BWMePaid ? '#2563EB' : '#DC2626' }}>
                                                        {ref.is1BWMePaid ? getTranslation('wallet.dashboard.referralTable.statusPaid') : getTranslation('wallet.dashboard.referralTable.statusUnpaid')}
                                                    </td>
                                                    <td style={{ padding: '10px 5px', fontWeight: 'bold', color: ref.is2PercentMePaid ? '#2563EB' : '#DC2626' }}>
                                                        {ref.is2PercentMePaid ? getTranslation('wallet.dashboard.referralTable.statusPaid') : getTranslation('wallet.dashboard.referralTable.statusUnpaid')}
                                                    </td>
                                                    <td style={{ padding: '10px 5px', fontWeight: 'bold', color: ref.kycDetailStatus === '승인' ? '#2563EB' : '#DC2626' }}>
                                                        {ref.kycDetailStatus === '승인' ? getTranslation('wallet.dashboard.referralTable.statusApproved') : getTranslation('wallet.dashboard.referralTable.statusPending')}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr>
                                                <td colSpan={5} style={{ padding: '40px', color: '#9CA3AF' }}>{getTranslation('wallet.dashboard.referralTable.noHistory')}</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            <div style={{ marginTop: '15px', padding: '10px', backgroundColor: '#F3F4F6', borderRadius: '5px', fontSize: '11px', color: '#4B5563' }}>
                                {getTranslation('wallet.dashboard.referralTable.guide')}
                            </div>
                        </div>
                    )}
                    {/* [최종복구] 채굴 보상 내역 탭 - 정산 이력 목록 화면 */}
                    {activeTab === 'miningRewards' && (
                        <div className="referral-list-container" style={{ padding: '10px' }}>
                            <h4 style={{ color: '#111827', marginBottom: '15px', fontSize: '16px', fontWeight: 'bold' }}>{getTranslation('wallet.dashboard.miningTable.title')}</h4>
                            <div className="referral-history-table-wrapper" style={{ overflowX: 'auto', backgroundColor: 'white', borderRadius: '10px', boxShadow: '0 2px 10px rgba(0,0,0,0.05)' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '13px' }}>
                                    <thead style={{ backgroundColor: '#F0F9FF', borderBottom: '2px solid #BAE6FD' }}>
                                        <tr>
                                            <th style={{ width: '24%', padding: '12px 10px', color: '#0369A1', textAlign: 'left', whiteSpace: 'nowrap' }}>{getTranslation('wallet.dashboard.miningTable.header.startDate')}</th>
                                            <th style={{ width: '20%', padding: '12px 10px', color: '#0369A1', textAlign: 'right', whiteSpace: 'nowrap' }}>{getTranslation('wallet.dashboard.miningTable.header.minedAmount')}</th>
                                            <th style={{ width: '20%', padding: '12px 10px', color: '#0369A1', textAlign: 'right', whiteSpace: 'nowrap' }}>{getTranslation('wallet.dashboard.miningTable.header.bonus')}</th>
                                            <th style={{ width: '21%', padding: '12px 10px', color: '#0369A1', textAlign: 'right', whiteSpace: 'nowrap' }}>{getTranslation('wallet.dashboard.miningTable.header.total')}</th>
                                            <th style={{ width: '15%', padding: '12px 10px', color: '#0369A1', whiteSpace: 'nowrap' }}>{getTranslation('wallet.dashboard.miningTable.header.status')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {/* 과거 데이터 수복분을 서버가 안전하게 가공한 상태 그대로 출력만 수행 (임의 인덱스 수정 차단) */}
                                        {((walletData as any)?.miningHistory || []).length > 0 ? (
                                            (walletData as any).miningHistory.map((item: any, idx: number) => (
                                                <tr key={idx} style={{ borderBottom: '1px solid #F3F4F6', color: '#111827' }}>
                                                    <td style={{ padding: '12px 10px', textAlign: 'left', fontWeight: '500', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        {/* DB의 item.year와 item.month를 참조하여 KST 기준 시차 왜곡 없는 정순 포맷 표출 */}
                                                        {item.year && item.month
                                                            ? `${item.year}.${String(item.month).padStart(2, '0')}.${String(new Date(Number(item.year), Number(item.month), 0).getDate()).padStart(2, '0')}`
                                                            : (() => {
                                                                try {
                                                                    const d = item.settledAt ? new Date(item.settledAt) : new Date();
                                                                    if (isNaN(d.getTime())) return '2026.11.30';
                                                                    const y = d.getFullYear();
                                                                    const m = String(d.getMonth() + 1).padStart(2, '0');
                                                                    const day = String(d.getDate()).padStart(2, '0');
                                                                    return `${y}.${m}.${day}`;
                                                                } catch {
                                                                    return '2026.11.30';
                                                                }
                                                            })()}
                                                    </td>
                                                    <td style={{ padding: '12px 10px', textAlign: 'right', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>{precisionCalculator.formatForUI(item.minedAmount)} BW</td>
                                                    <td style={{ padding: '12px 10px', textAlign: 'right', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>{precisionCalculator.formatForUI(item.bonusAmount)} BW</td>
                                                    <td style={{ padding: '12px 10px', textAlign: 'right', fontWeight: 'bold', color: '#059669', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        <div>{precisionCalculator.formatForUI(item.totalAmount)} BW</div>
                                                        {(item.communityAmount !== undefined || item.partnerAmount !== undefined) && (
                                                            <div style={{ fontSize: '10px', fontWeight: 500, color: '#64748B', marginTop: '2px', lineHeight: 1.3 }}>
                                                                <div>
                                                                    {currentLanguage === 'en' ? '65% Pool' : currentLanguage === 'ja' ? '65% 枠' : currentLanguage === 'zh' ? '65% 池' : '65% 풀'}: {precisionCalculator.formatForUI(item.communityAmount || '0')} BW
                                                                </div>
                                                                <div>
                                                                    {currentLanguage === 'en' ? '15% Partner' : currentLanguage === 'ja' ? '15% 加盟店' : currentLanguage === 'zh' ? '15% 商户' : '15% 가맹점'}: {precisionCalculator.formatForUI(item.partnerAmount || '0')} BW
                                                                </div>
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td style={{ padding: '12px 10px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        {(() => {
                                                            const settledDate = new Date(item.settledAt);

                                                            // 1. KYC 미승인 회원 또는 WAITING_KYC 레코드 -> 'KYC 대기' 배지 표출
                                                            if (!walletData.isKycVerified || item.migrationStatus === 'WAITING_KYC') {
                                                                return (
                                                                    <span style={{ fontSize: '11px', backgroundColor: '#FEF3C7', color: '#92400E', padding: '3px 6px', borderRadius: '4px', fontWeight: 'bold', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                                        {getTranslation('wallet.dashboard.miningTable.statusWaitingKyc') || 'KYC 대기'}
                                                                    </span>
                                                                );
                                                            }

                                                            // 2. KYC 승인 회원의 15일 타임락 D-day 카운트다운 타이머 계산 ([단일 기준일]: max(settledAt, kycVerifiedDate))
                                                            const kycDate = (walletData as any).kycVerifiedDate ? new Date((walletData as any).kycVerifiedDate) : null;
                                                            const settledMs = isNaN(settledDate.getTime()) ? 0 : settledDate.getTime();
                                                            const kycMs = (kycDate && !isNaN(kycDate.getTime())) ? kycDate.getTime() : 0;
                                                            const baseMs = Math.max(settledMs, kycMs) || Date.now();
                                                            const unlockDate = new Date(baseMs + (15 * 24 * 60 * 60 * 1000));
                                                            const now = currentTime;
                                                            const diff = unlockDate.getTime() - now.getTime();

                                                            // 3. 15일 경과 또는 UNLOCKED/MIGRATED 상태 -> 초록색 '잠금 해제' 배지 표출
                                                            if (diff <= 0 || item.migrationStatus === 'UNLOCKED' || item.migrationStatus === 'MIGRATED') {
                                                                return (
                                                                    <span style={{ fontSize: '11px', backgroundColor: '#DCFCE7', color: '#166534', padding: '3px 6px', borderRadius: '4px', fontWeight: 'bold', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                                        {getTranslation('wallet.dashboard.miningTable.statusUnlocked') || '잠금 해제'}
                                                                    </span>
                                                                );
                                                            }

                                                            const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                                                            const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                                                            const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
                                                            const secs = Math.floor((diff % (1000 * 60)) / 1000);

                                                            return (
                                                                <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', alignItems: 'center' }}>
                                                                    <span style={{ fontSize: '10px', color: '#EF4444', fontWeight: 'bold', whiteSpace: 'nowrap' }}>
                                                                        D-{days} {hours.toString().padStart(2, '0')}:{mins.toString().padStart(2, '0')}:{secs.toString().padStart(2, '0')}
                                                                    </span>
                                                                    <span style={{ fontSize: '9px', backgroundColor: '#FEF2F2', color: '#B91C1C', padding: '1px 4px', borderRadius: '3px', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                                        {getTranslation('wallet.dashboard.miningTable.statusLocked') || 'LOCKED'}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })()}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            /* [공정 1 수복] 신규 유저 또는 전월 이전 정산 장부 대기 시 정규 상태 명시 안내 행 표출 */
                                            <tr style={{ borderBottom: '1px solid #F3F4F6' }}>
                                                <td colSpan={5} style={{ padding: '18px 10px', textAlign: 'center', fontSize: '12px', color: '#6B7280', backgroundColor: '#F9FAFB' }}>
                                                    📅 {(() => { const t = getTranslation('wallet.dashboard.miningTable.noHistory'); return (t && t !== 'wallet.dashboard.miningTable.noHistory') ? t : '당월 첫 채굴 진행 중이며, 매월 말일 23:59:59에 첫 정산 장부가 안전하게 등록됩니다.'; })()}
                                                </td>
                                            </tr>
                                        )}

                                        {/* [최종복구] 당월 실시간 채굴 현황 행 - RealTimeSyncService 연동을 통해 매끄러운 수치 가동 보장 */}
                                        <tr style={{ backgroundColor: '#F0FDF4', color: '#111827', borderBottom: '2px solid #DCFCE7' }}>
                                            <td style={{ padding: '12px 10px', textAlign: 'left', fontWeight: 'bold', fontSize: '11.5px', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                {/* [실시간 누적 타이머 작동] 달이 바뀔 때 자동 리셋 및 실시간 [X일] HH:MM:SS 가산 연산 */}
                                                {(() => {
                                                    const now = currentTime; // 1초 단위로 갱신되는 화면 시계
                                                    const year = now.getFullYear();
                                                    const month = String(now.getMonth() + 1).padStart(2, '0');

                                                    // 서버에서 받아온 채굴 시작 시간 정보
                                                    const startedAtStr = walletData.miningStartedAt;
                                                    const startedAt = startedAtStr ? new Date(startedAtStr) : null;

                                                    let elapsedDays = 0;
                                                    let elapsedHours = 0;
                                                    let elapsedMinutes = 0;
                                                    let elapsedSeconds = 0;

                                                    if (startedAt) {
                                                        // 시작일의 연도와 월이 현재(당월) 시간과 일치하는지 대조 (달이 바뀌면 0일 리셋)
                                                        const isSameMonth = startedAt.getFullYear() === now.getFullYear() && startedAt.getMonth() === now.getMonth();

                                                        if (isSameMonth) {
                                                            const diffMs = now.getTime() - startedAt.getTime();

                                                            if (diffMs > 0) {
                                                                elapsedDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
                                                                elapsedHours = Math.floor((diffMs % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                                                                elapsedMinutes = Math.floor((diffMs % (1000 * 60 * 60)) / (1000 * 60));
                                                                elapsedSeconds = Math.floor((diffMs % (1000 * 60)) / 1000);
                                                            }
                                                        } else {
                                                            // 이월 감지 시 강제 리셋
                                                            elapsedDays = 0;
                                                            elapsedHours = 0;
                                                            elapsedMinutes = 0;
                                                            elapsedSeconds = 0;
                                                        }
                                                    }

                                                    // 시, 분, 초 자릿수 맞춤 정렬
                                                    const formattedTime = `${String(elapsedHours).padStart(2, '0')}:${String(elapsedMinutes).padStart(2, '0')}:${String(elapsedSeconds).padStart(2, '0')}`;

                                                    // 최종 출력 형태: "2026.06.01 0일 00:00:05" (달이 바뀌면 0일 00:00:00 리셋)
                                                    return `${year}.${month}.01 ${elapsedDays}일 ${formattedTime}`;
                                                })()}
                                            </td>

                                            <td className="mining-amount-cell" style={{ padding: '12px 10px', textAlign: 'right', fontWeight: '600', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }} title={`${precisionCalculator.formatForUI(walletData.balance)} BW`}>
                                                <span style={{ whiteSpace: 'nowrap' }}>{precisionCalculator.formatForUI(walletData.balance)} BW</span>
                                            </td>
                                            <td style={{ padding: '12px 10px', textAlign: 'right', fontWeight: '600', color: '#111827', whiteSpace: 'nowrap', verticalAlign: 'middle' }} title={`${precisionCalculator.formatForUI(walletData.referralBonus)} BW`}>
                                                <span style={{ whiteSpace: 'nowrap' }}>{precisionCalculator.formatForUI(walletData.referralBonus)} BW</span>
                                            </td>
                                            <td style={{ padding: '12px 10px', textAlign: 'right', fontWeight: '800', color: '#059669', whiteSpace: 'nowrap', verticalAlign: 'middle' }} title={`${precisionCalculator.formatForUI(walletData.balance.plus(walletData.referralBonus))} BW`}>
                                                <span style={{ whiteSpace: 'nowrap' }}>{precisionCalculator.formatForUI(walletData.balance.plus(walletData.referralBonus))} BW</span>
                                            </td>
                                            <td style={{ padding: '12px 10px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                {/* [공정 1-2 수복] isMining 상태값에 따른 완벽한 동적 상태 배지 표출 */}
                                                {walletData.isMining ? (
                                                    <span style={{ fontSize: '11px', backgroundColor: '#DCFCE7', color: '#166534', padding: '3px 8px', borderRadius: '4px', fontWeight: 'bold', animation: 'pulse 2s infinite', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                        ⛏️ {(() => { const t = getTranslation('wallet.dashboard.miningTable.statusMining'); return (t && t !== 'wallet.dashboard.miningTable.statusMining') ? t : '채굴중'; })()}
                                                    </span>
                                                ) : (
                                                    <span style={{ fontSize: '11px', backgroundColor: '#FEF3C7', color: '#92400E', padding: '3px 8px', borderRadius: '4px', fontWeight: 'bold', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                        ⏳ {(() => { const t = getTranslation('wallet.dashboard.miningTable.statusWaiting'); return (t && t !== 'wallet.dashboard.miningTable.statusWaiting') ? t : '채굴 준비중'; })()}
                                                    </span>
                                                )}
                                            </td>
                                        </tr>
                                    </tbody>
                                </table>
                            </div>
                            <p style={{ marginTop: '10px', fontSize: '11px', color: '#666' }}>{(() => { const t = getTranslation('wallet.dashboard.miningTable.guide'); return (t && t !== 'wallet.dashboard.miningTable.guide') ? t : '📌 채굴 완료 보상은 투명성을 위해 즉시 장부에 안전하게 영구 기록되며, 매월 말일에 안전 마감 처리됩니다.'; })()}</p>
                        </div>
                    )}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {/* [블록 트랜잭션 탭] 다크 네이비 & 시안 하이테크 UI (완전 독립) */}
                    {/* ═══════════════════════════════════════════════════════════════ */}
                    {activeTab === 'blockTx' && (
                        <div style={{ padding: '10px' }}>
                            <h4 style={{ color: '#0EA5E9', marginBottom: '15px', fontSize: '16px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '8px' }}>
                                ⛓️ {btt('title')}
                            </h4>
                            <div style={{ overflowX: 'auto', backgroundColor: '#0F172A', borderRadius: '12px', boxShadow: '0 4px 20px rgba(0,0,0,0.3)', border: '1px solid #1E3A5F' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'center', fontSize: '12px', color: '#E2E8F0' }}>
                                    <thead style={{ backgroundColor: '#1E293B', borderBottom: '2px solid #0EA5E9' }}>
                                        <tr>
                                            <th style={{ width: '12%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('blockHeight')}</th>
                                            <th style={{ width: '24%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('txHash')}</th>
                                            <th style={{ width: '16%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('amount')}</th>
                                            <th style={{ width: '14%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('type')}</th>
                                            <th style={{ width: '14%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('status')}</th>
                                            <th style={{ width: '20%', padding: '12px 8px', color: '#0EA5E9', fontWeight: 'bold', fontSize: '11px', whiteSpace: 'nowrap' }}>{btt('date')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {blockTxLoading ? (
                                            <tr><td colSpan={6} style={{ padding: '40px', color: '#64748B' }}>{btt('loading')}</td></tr>
                                        ) : blockTxList.length > 0 ? (
                                            blockTxList.map((tx: any, idx: number) => (
                                                <tr key={idx} style={{ borderBottom: '1px solid #1E3A5F', transition: 'background-color 0.15s' }} onMouseEnter={e => (e.currentTarget.style.backgroundColor = '#1E293B')} onMouseLeave={e => (e.currentTarget.style.backgroundColor = 'transparent')}>
                                                    <td style={{ padding: '10px 8px', fontWeight: 'bold', color: '#38BDF8', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>#{tx.blockHeight}</td>
                                                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '4px', whiteSpace: 'nowrap' }}>
                                                            <span style={{ fontFamily: 'monospace', fontSize: '11px', color: '#94A3B8', whiteSpace: 'nowrap' }}>
                                                                {tx.txId ? `${tx.txId.substring(0, 6)}...${tx.txId.substring(tx.txId.length - 6)}` : '-'}
                                                            </span>
                                                            <button
                                                                onClick={() => { navigator.clipboard.writeText(tx.txId || ''); alert(btt('copied')); }}
                                                                style={{ background: 'none', border: 'none', cursor: 'pointer', fontSize: '11px', color: '#64748B', padding: '2px', lineHeight: 1 }}
                                                                title="Copy"
                                                            >📋</button>
                                                        </div>
                                                    </td>
                                                    <td style={{ padding: '10px 8px', fontWeight: '600', color: '#34D399', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>{tx.amount} BW</td>
                                                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        <span style={{ fontSize: '10px', backgroundColor: tx.type === 'Referral Reward' ? '#7C2D12' : '#312E81', color: tx.type === 'Referral Reward' ? '#FDBA74' : '#A78BFA', padding: '2px 6px', borderRadius: '4px', fontWeight: 'bold', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                            {tx.type === 'Referral Reward' ? btt('referralReward') : btt('minting')}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '10px 8px', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        <span style={{ fontSize: '10px', backgroundColor: '#064E3B', color: '#6EE7B7', padding: '3px 8px', borderRadius: '4px', fontWeight: 'bold', whiteSpace: 'nowrap', display: 'inline-block' }}>
                                                            ✅ {btt('confirmed')}
                                                        </span>
                                                    </td>
                                                    <td style={{ padding: '10px 8px', fontSize: '10px', color: '#64748B', whiteSpace: 'nowrap', verticalAlign: 'middle' }}>
                                                        {tx.createdAt ? new Date(tx.createdAt).toLocaleString(currentLanguage === 'ko' ? 'ko-KR' : currentLanguage === 'ja' ? 'ja-JP' : currentLanguage === 'zh' ? 'zh-CN' : 'en-US', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }) : '-'}
                                                    </td>
                                                </tr>
                                            ))
                                        ) : (
                                            <tr><td colSpan={6} style={{ padding: '40px', color: '#475569' }}>{btt('noData')}</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>

                            {/* 커서 기반 페이징 버튼 */}
                            <div style={{ display: 'flex', justifyContent: 'center', gap: '16px', marginTop: '15px' }}>
                                <button
                                    disabled={!blockTxHasPrev}
                                    onClick={() => {
                                        if (blockTxList.length > 0) {
                                            const newest = blockTxList[0];
                                            setBlockTxCursorStack(prev => [...prev, newest.blockHeight]);
                                            fetchBlockTransactions(newest.blockHeight, 'prev', newest._id);
                                        }
                                    }}
                                    style={{
                                        padding: '8px 20px', borderRadius: '6px', border: '1px solid #1E3A5F',
                                        backgroundColor: blockTxHasPrev ? '#1E293B' : '#0F172A',
                                        color: blockTxHasPrev ? '#38BDF8' : '#334155',
                                        fontWeight: 'bold', fontSize: '12px', cursor: blockTxHasPrev ? 'pointer' : 'not-allowed',
                                        transition: 'all 0.2s'
                                    }}
                                >{btt('prev')}</button>
                                <button
                                    disabled={!blockTxHasNext}
                                    onClick={() => {
                                        if (blockTxList.length > 0) {
                                            const oldest = blockTxList[blockTxList.length - 1];
                                            setBlockTxCursorStack(prev => [...prev, oldest.blockHeight]);
                                            fetchBlockTransactions(oldest.blockHeight, 'next', oldest._id);
                                        }
                                    }}
                                    style={{
                                        padding: '8px 20px', borderRadius: '6px', border: '1px solid #1E3A5F',
                                        backgroundColor: blockTxHasNext ? '#1E293B' : '#0F172A',
                                        color: blockTxHasNext ? '#38BDF8' : '#334155',
                                        fontWeight: 'bold', fontSize: '12px', cursor: blockTxHasNext ? 'pointer' : 'not-allowed',
                                        transition: 'all 0.2s'
                                    }}
                                >{btt('next')}</button>
                            </div>

                            <p style={{ marginTop: '12px', fontSize: '11px', color: '#64748B', textAlign: 'center' }}>{btt('guide')}</p>
                        </div>
                    )}

                    {activeTab === 'settings' && (
                        <div style={{ padding: '18px', backgroundColor: '#0F172A', borderRadius: '14px', border: '1px solid #1E293B', color: '#E2E8F0' }}>
                            <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 700, color: '#F8FAFC' }}>
                                🔑 {currentLanguage === 'en' ? 'Reset Second Password (24-Word Recovery)' : currentLanguage === 'ja' ? '第2パスワード再発行（24単語認証）' : currentLanguage === 'zh' ? '重置二级密码（24词助记词验证）' : '2차 비밀번호 재설정 (24단어 니모닉 인증)'}
                            </h3>
                            <p style={{ margin: '0 0 14px 0', fontSize: '12.5px', color: '#94A3B8', lineHeight: 1.5 }}>
                                {currentLanguage === 'en'
                                    ? 'Verify wallet ownership with your 24-word phrase to set a new second password (8+ chars, upper/lower/number/special). Your phrase never leaves this browser.'
                                    : currentLanguage === 'ja'
                                        ? '24単語のリカバリーフレーズで所有権を証明し、新しい第2パスワードを再設定します（フレーズは外部送信されません）。'
                                        : currentLanguage === 'zh'
                                            ? '通过24词助记词验证所有权并重置二级密码（助记词不会离开本浏览器）。'
                                            : '24단어 비밀 복구 문구로 본인 소유를 증명한 뒤 새 2차 비밀번호(8자 이상 · 대/소문자 · 숫자 · 특수문자)를 재발급합니다. 니모닉은 서버로 전송되지 않습니다.'}
                            </p>

                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                <textarea
                                    rows={3}
                                    value={resetPwMnemonic}
                                    onChange={(e) => setResetPwMnemonic(e.target.value)}
                                    placeholder={currentLanguage === 'en' ? 'Enter your 24-word recovery phrase...' : currentLanguage === 'ja' ? '24単語のリカバリーフレーズを入力...' : currentLanguage === 'zh' ? '请输入24词助记词...' : '24단어 비밀 복구 문구를 공백으로 구분해 입력하세요...'}
                                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', backgroundColor: '#1E293B', color: '#F8FAFC', fontSize: '13px', boxSizing: 'border-box' }}
                                />
                                <input
                                    type="password"
                                    value={resetPwNew}
                                    onChange={(e) => setResetPwNew(e.target.value)}
                                    placeholder={currentLanguage === 'en' ? 'New 2nd password (8+ chars, upper/lower/number/special)' : currentLanguage === 'ja' ? '新第2パスワード（8文字以上・大小英字・数字・記号）' : currentLanguage === 'zh' ? '新二级密码（8位以上・大小写・数字・特殊字符）' : '새 2차 비밀번호 (8자 이상 · 대/소문자 · 숫자 · 특수문자)'}
                                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', backgroundColor: '#1E293B', color: '#F8FAFC', fontSize: '13px', boxSizing: 'border-box' }}
                                />
                                <input
                                    type="password"
                                    value={resetPwConfirm}
                                    onChange={(e) => setResetPwConfirm(e.target.value)}
                                    placeholder={currentLanguage === 'en' ? 'Confirm new 2nd password' : currentLanguage === 'ja' ? '新第2パスワード確認' : currentLanguage === 'zh' ? '确认新二级密码' : '새 2차 비밀번호 확인'}
                                    style={{ width: '100%', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', backgroundColor: '#1E293B', color: '#F8FAFC', fontSize: '13px', boxSizing: 'border-box' }}
                                />

                                {(() => {
                                    const s = validateSecondPasswordStrength(resetPwNew);
                                    const m = resetPwNew.length > 0 && resetPwNew === resetPwConfirm;
                                    return (
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 10px', fontSize: '11.5px', padding: '8px 10px', borderRadius: '8px', backgroundColor: '#111827' }}>
                                            <span style={{ color: s.minLength ? '#34D399' : '#94A3B8' }}>{s.minLength ? '✅' : '○'} 8+</span>
                                            <span style={{ color: s.hasUpper ? '#34D399' : '#94A3B8' }}>{s.hasUpper ? '✅' : '○'} A-Z</span>
                                            <span style={{ color: s.hasLower ? '#34D399' : '#94A3B8' }}>{s.hasLower ? '✅' : '○'} a-z</span>
                                            <span style={{ color: s.hasNumber ? '#34D399' : '#94A3B8' }}>{s.hasNumber ? '✅' : '○'} 0-9</span>
                                            <span style={{ color: s.hasSpecial ? '#34D399' : '#94A3B8' }}>{s.hasSpecial ? '✅' : '○'} !@#$</span>
                                            <span style={{ color: m ? '#34D399' : '#94A3B8' }}>{m ? '✅' : '○'} Match</span>
                                        </div>
                                    );
                                })()}

                                {resetPwError && <div style={{ color: '#F87171', fontSize: '12.5px', fontWeight: 600 }}>⚠️ {resetPwError}</div>}
                                {resetPwSuccess && <div style={{ color: '#34D399', fontSize: '12.5px', fontWeight: 600 }}>✅ {resetPwSuccess}</div>}

                                <button
                                    type="button"
                                    disabled={resetPwLoading}
                                    onClick={async () => {
                                        setResetPwError('');
                                        setResetPwSuccess('');
                                        if (resetPwNew !== resetPwConfirm) {
                                            setResetPwError(currentLanguage === 'en' ? 'Passwords do not match.' : '새 2차 비밀번호와 확인 입력이 일치하지 않습니다.');
                                            return;
                                        }
                                        setResetPwLoading(true);
                                        try {
                                            const res = await walletService.resetSecondPasswordWithMnemonic(resetPwMnemonic, resetPwNew);
                                            if (res.walletAddress.toLowerCase() !== walletAddress.trim().toLowerCase()) {
                                                setResetPwError('입력한 24단어는 현재 로그인된 지갑과 일치하지 않습니다.');
                                                return;
                                            }
                                            setResetPwSuccess(currentLanguage === 'en' ? 'Second password has been reset successfully.' : '2차 비밀번호가 안전하게 재발급되었습니다.');
                                            setResetPwMnemonic('');
                                            setResetPwNew('');
                                            setResetPwConfirm('');
                                        } catch (err: any) {
                                            setResetPwError(err?.message || '2차 비밀번호 재발급에 실패했습니다.');
                                        } finally {
                                            setResetPwLoading(false);
                                        }
                                    }}
                                    style={{ padding: '11px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#2563EB', color: '#FFFFFF', fontWeight: 700, fontSize: '13px', cursor: resetPwLoading ? 'not-allowed' : 'pointer' }}
                                >
                                    {resetPwLoading ? '...' : (currentLanguage === 'en' ? 'Reset Second Password' : currentLanguage === 'ja' ? '第2パスワード再発行' : currentLanguage === 'zh' ? '重置二级密码' : '2차 비밀번호 재발급')}
                                </button>
                            </div>

                            {/* [공정 C-3] 기존 ECDSA_ONLY 지갑 자발 HYBRID(ECDSA + ML-DSA-65) 업그레이드 */}
                            <div style={{ marginTop: '18px', paddingTop: '18px', borderTop: '1px solid #1E293B' }}>
                                <h3 style={{ margin: '0 0 8px 0', fontSize: '16px', fontWeight: 700, color: '#F8FAFC' }}>
                                    🛡️ {currentLanguage === 'en' ? 'Quantum-Safe (HYBRID) Security Upgrade' : currentLanguage === 'ja' ? '耐量子(HYBRID)セキュリティアップグレード' : currentLanguage === 'zh' ? '后量子(HYBRID)安全升级' : '양자내성(HYBRID) 보안 업그레이드'}
                                </h3>
                                <p style={{ margin: '0 0 12px 0', fontSize: '12px', color: '#94A3B8', lineHeight: 1.6 }}>
                                    {walletData.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1'
                                        ? (currentLanguage === 'en'
                                            ? 'Dual-signature protection (ECDSA + ML-DSA-65) is permanently enabled on this wallet.'
                                            : currentLanguage === 'ja'
                                                ? 'このウォレットはECDSA + ML-DSA-65二重署名(HYBRID)で永久保護されています。'
                                                : currentLanguage === 'zh'
                                                    ? '此钱包已永久启用 ECDSA + ML-DSA-65 双重签名(HYBRID)保护。'
                                                    : '이 지갑은 기존 서명(ECDSA) + 양자내성 서명(ML-DSA-65) 이중 보안이 영구 적용되어 있습니다.')
                                        : (currentLanguage === 'en'
                                            ? 'Your second password is only used to verify ownership. After upgrading, your existing second password, 24-word mnemonic, and BW address remain unchanged. Signing upgrades from single (ECDSA) to dual (ECDSA + ML-DSA-65) and cannot be downgraded.'
                                            : currentLanguage === 'ja'
                                                ? '第2パスワードは本人確認のみに使用され、アップグレード後も既存の第2パスワード・24単語リカバリーフレーズ・BWアドレスはそのまま維持されます。従来の単独署名(ECDSA)から二重署名(ECDSA + ML-DSA-65)へ強化されます（元の形式には戻せません）。'
                                                : currentLanguage === 'zh'
                                                    ? '二级密码仅用于身份验证，升级后原有的二级密码、24词助记词及 BW 地址保持不变。签名将从单一(ECDSA)升级为双重(ECDSA + ML-DSA-65)，升级后不可降级。'
                                                    : '2차 비밀번호는 본인 확인용으로만 사용되며, 업그레이드 후에도 기존 2차 비밀번호 · 24단어 니모닉 · 지갑 주소(BW...)는 그대로 유지됩니다. 기존 단일 서명(ECDSA)에서 기존 서명 + 양자내성 서명(ML-DSA-65) 이중 보안으로 강화됩니다. (전환 후 구형으로 되돌릴 수 없음)')}
                                </p>

                                {walletData.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1' || pqcUpgradeSuccess ? (
                                    <div style={{ padding: '12px 14px', borderRadius: '8px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', color: '#A7F3D0', fontSize: '12.5px', lineHeight: 1.65 }}>
                                        <div style={{ fontWeight: 700, color: '#34D399', marginBottom: '6px', fontSize: '13px' }}>
                                            ✅ {currentLanguage === 'en'
                                                ? 'Quantum-Safe Dual Security Active (HYBRID)'
                                                : currentLanguage === 'ja'
                                                    ? '耐量子二重セキュリティ適用完了 (HYBRID)'
                                                    : currentLanguage === 'zh'
                                                        ? '后量子双重安全已启用 (HYBRID)'
                                                        : '양자내성 이중 보안 적용 완료 (HYBRID)'}
                                        </div>
                                        <div>
                                            {currentLanguage === 'en'
                                                ? '• Your existing second password, 24-word mnemonic, and BW wallet address remain unchanged.'
                                                : currentLanguage === 'ja'
                                                    ? '• 既存の第2パスワード・24単語リカバリーフレーズ・BWアドレスはそのまま維持されます。'
                                                    : currentLanguage === 'zh'
                                                        ? '• 原有二级密码、24词助记词及 BW 钱包地址保持不变。'
                                                        : '• 기존 2차 비밀번호 · 24단어 니모닉 · 지갑 주소(BW...)는 그대로 유지됩니다.'}
                                        </div>
                                        <div>
                                            {currentLanguage === 'en'
                                                ? '• Login and transfers automatically verify both ECDSA and ML-DSA-65 signatures.'
                                                : currentLanguage === 'ja'
                                                    ? '• ログインおよび送金時に、既存署名 + 耐量子署名(ML-DSA-65)の2重確認が自動で作動します。'
                                                    : currentLanguage === 'zh'
                                                        ? '• 登录和转账时将自动执行原有签名 + 后量子签名(ML-DSA-65)双重验证。'
                                                        : '• 로그인 및 송금 시 자동으로 기존 서명 + 양자내성 서명(ML-DSA-65) 2중 확인이 작동합니다.'}
                                        </div>
                                        <div>
                                            {currentLanguage === 'en'
                                                ? '• Your 24-word mnemonic remains the master key. Please keep it safe as before.'
                                                : currentLanguage === 'ja'
                                                    ? '• 24単語リカバリーフレーズが引き続きマスターキーです。これまで通り安全に保管してください。'
                                                    : currentLanguage === 'zh'
                                                        ? '• 24词助记词仍是您的原始主密钥，请继续妥善保管。'
                                                        : '• 24단어 니모닉이 여전히 원본 마스터 키이므로 기존처럼 안전하게 보관해 주십시오.'}
                                        </div>
                                    </div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        <input
                                            type="password"
                                            value={pqcUpgradePw}
                                            onChange={(e) => setPqcUpgradePw(e.target.value)}
                                            placeholder={currentLanguage === 'en' ? 'Enter second password to authorize upgrade' : '업그레이드 승인용 2차 비밀번호 입력'}
                                            style={{ width: '100%', padding: '10px', borderRadius: '8px', border: '1px solid #334155', backgroundColor: '#1E293B', color: '#F8FAFC', fontSize: '13px', boxSizing: 'border-box' }}
                                        />
                                        {pqcUpgradeError && (
                                            <div style={{ fontSize: '12px', color: '#FCA5A5', backgroundColor: 'rgba(239,68,68,0.15)', padding: '8px 10px', borderRadius: '6px' }}>
                                                ⚠️ {pqcUpgradeError}
                                            </div>
                                        )}
                                        <button
                                            type="button"
                                            disabled={pqcUpgradeLoading}
                                            onClick={async () => {
                                                setPqcUpgradeError('');
                                                setPqcUpgradeSuccess('');
                                                if (!pqcUpgradePw.trim()) {
                                                    setPqcUpgradeError(currentLanguage === 'en' ? 'Please enter your second password.' : '2차 비밀번호를 입력해 주십시오.');
                                                    return;
                                                }
                                                const localWallet = walletService.getWalletFromStorage();
                                                if (!localWallet?.encryptedMnemonic) {
                                                    setPqcUpgradeError('로컬 지갑 암호화 키를 찾을 수 없습니다. 다시 로그인해 주십시오.');
                                                    return;
                                                }
                                                setPqcUpgradeLoading(true);
                                                try {
                                                    const decryptedMnemonic = await walletService.verifyAndDecryptMnemonicForTransfer(
                                                        localWallet,
                                                        walletAddress,
                                                        pqcUpgradePw.trim()
                                                    );
                                                    const cleanAddr = walletAddress.trim().toUpperCase();
                                                    const hybridPair = await signingService.deriveHybridKeyPairFromMnemonic(decryptedMnemonic);
                                                    const timestamp = Date.now();
                                                    const pubKeyHash = crypto
                                                        .createHash('sha256')
                                                        .update(Buffer.from(hybridPair.pqcPublicKey, 'hex'))
                                                        .digest('hex');
                                                    const upgradePayload = `BITWISH_UPGRADE_PQC:${cleanAddr}:${timestamp}:${pubKeyHash}`;
                                                    const signature = signingService.signPayload(upgradePayload, hybridPair.signingPrivateKey);
                                                    const pqcProofSignature = signingService.signPqcPayload(upgradePayload, hybridPair.pqcSecretKey);
                                                    const token = typeof window !== 'undefined' ? localStorage.getItem('bw_auth_token') : null;

                                                    const resp = await fetch('/api/user/upgrade-pqc-key', {
                                                        method: 'POST',
                                                        headers: {
                                                            'Content-Type': 'application/json',
                                                            ...(token ? { Authorization: `Bearer ${token}` } : {})
                                                        },
                                                        body: JSON.stringify({
                                                            walletAddress: cleanAddr,
                                                            signature,
                                                            pqcPublicKey: hybridPair.pqcPublicKey,
                                                            pqcProofSignature,
                                                            timestamp
                                                        })
                                                    });
                                                    const json = await resp.json();
                                                    if (!resp.ok || !json.success) {
                                                        throw new Error(json.message || 'HYBRID 보안 업그레이드에 실패했습니다.');
                                                    }
                                                    setWalletData(prev => ({ ...prev, sigScheme: 'HYBRID_ECDSA_MLDSA65_V1' }));
                                                    setPqcUpgradeSuccess('양자내성(HYBRID_ECDSA_MLDSA65_V1) 보안 업그레이드가 영구 완료되었습니다.');
                                                    setPqcUpgradePw('');
                                                } catch (err: any) {
                                                    setPqcUpgradeError(err?.message || '양자내성 보안 업그레이드 중 오류가 발생했습니다.');
                                                } finally {
                                                    setPqcUpgradeLoading(false);
                                                }
                                            }}
                                            style={{ padding: '11px 16px', borderRadius: '8px', border: 'none', backgroundColor: '#059669', color: '#FFFFFF', fontWeight: 700, fontSize: '13px', cursor: pqcUpgradeLoading ? 'not-allowed' : 'pointer' }}
                                        >
                                            {pqcUpgradeLoading ? '...' : (currentLanguage === 'en' ? 'Quantum-Safe (HYBRID) Security Upgrade' : currentLanguage === 'ja' ? '耐量子(HYBRID)セキュリティアップグレード' : currentLanguage === 'zh' ? '后量子(HYBRID)安全升级' : '양자내성(HYBRID) 보안 업그레이드')}
                                        </button>
                                    </div>
                                )}
                            </div>
                        </div>
                    )}

                    {/* [공정 4] 실제 TOTP 암호화 기반 Google OTP 동적 QR 발급 및 6자리 검증 뷰 */}
                    {viewMode === 'otpSetup' && (
                        <div className="otp-setup-container" style={{ padding: '20px', color: 'white', backgroundColor: '#111827', borderRadius: '15px', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px' }}>
                            <h3 style={{ fontSize: '20px', fontWeight: 'bold', margin: 0 }}>{getTranslation('wallet.dashboard.actions.otpSetup.title')}</h3>

                            {otpSuccessMsg && (
                                <div style={{ width: '100%', padding: '12px', backgroundColor: 'rgba(16, 185, 129, 0.15)', border: '1px solid #10B981', borderRadius: '8px', color: '#34D399', fontSize: '13px', fontWeight: '600', textAlign: 'center' }}>
                                    ✅ {otpSuccessMsg}
                                </div>
                            )}

                            {walletData.isOTPEnabled && !otpAuthUrl && !otpLoading ? (
                                <div style={{ width: '100%', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '14px' }}>
                                    <div style={{ width: '100%', padding: '14px', backgroundColor: '#1F2937', border: '1px solid #10B981', borderRadius: '10px', textAlign: 'center' }}>
                                        <div style={{ fontSize: '15px', fontWeight: 'bold', color: '#34D399', marginBottom: '6px' }}>{ot('enabledBadge')}</div>
                                        <p style={{ fontSize: '13px', color: '#D1D5DB', margin: 0, lineHeight: 1.5 }}>{ot('enabledDesc')}</p>
                                    </div>

                                    {otpError && (
                                        <div style={{ width: '100%', padding: '10px 12px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid #EF4444', borderRadius: '8px', color: '#FCA5A5', fontSize: '13px', textAlign: 'center' }}>
                                            ⚠️ {otpError}
                                        </div>
                                    )}

                                    {!otpResetFormOpen ? (
                                        <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                                            <button
                                                type="button"
                                                style={{ flex: 1, padding: '12px', backgroundColor: '#7C3AED', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '13px' }}
                                                onClick={() => {
                                                    setOtpError('');
                                                    setOtpCurrentCode('');
                                                    setOtpResetFormOpen(true);
                                                }}
                                            >
                                                {ot('resetTrigger')}
                                            </button>
                                            <button
                                                type="button"
                                                className="otp-cancel-btn"
                                                style={{ flex: 1, padding: '12px', backgroundColor: '#374151', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer', fontSize: '13px' }}
                                                onClick={() => {
                                                    resetOtpTempState();
                                                    setOtpSuccessMsg('');
                                                    setViewMode('dashboard');
                                                }}
                                            >
                                                {ot('backDashboard')}
                                            </button>
                                        </div>
                                    ) : (
                                        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                            <label style={{ fontSize: '12px', color: '#9CA3AF' }}>{ot('currentOtpLabel')}</label>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                placeholder="000000"
                                                value={otpCurrentCode}
                                                onChange={(e) => setOtpCurrentCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                                style={{
                                                    width: '100%',
                                                    padding: '12px',
                                                    backgroundColor: '#1F2937',
                                                    border: '1px solid #4B5563',
                                                    borderRadius: '8px',
                                                    color: 'white',
                                                    fontSize: '18px',
                                                    textAlign: 'center',
                                                    letterSpacing: '5px'
                                                }}
                                            />
                                            <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                                                <button
                                                    type="button"
                                                    disabled={otpCurrentCode.length !== 6 || otpLoading}
                                                    style={{
                                                        flex: 1,
                                                        padding: '12px',
                                                        backgroundColor: otpCurrentCode.length === 6 ? '#7C3AED' : '#4B5563',
                                                        color: 'white',
                                                        border: 'none',
                                                        borderRadius: '8px',
                                                        fontWeight: 'bold',
                                                        cursor: otpCurrentCode.length === 6 ? 'pointer' : 'not-allowed'
                                                    }}
                                                    onClick={() => handleStartOtpGenerate(otpCurrentCode)}
                                                >
                                                    {ot('issueNewQr')}
                                                </button>
                                                <button
                                                    type="button"
                                                    style={{ flex: 1, padding: '12px', backgroundColor: '#374151', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
                                                    onClick={() => {
                                                        setOtpResetFormOpen(false);
                                                        setOtpCurrentCode('');
                                                        setOtpError('');
                                                    }}
                                                >
                                                    {getTranslation('wallet.dashboard.actions.otpSetup.cancel')}
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            ) : (
                                <>
                                    <p style={{ fontSize: '14px', color: '#9CA3AF', textAlign: 'center', margin: 0 }}>{getTranslation('wallet.dashboard.actions.otpSetup.scanDesc')}</p>

                                    {otpLoading && !otpAuthUrl ? (
                                        <div style={{ padding: '40px 20px', color: '#A78BFA', fontSize: '14px', textAlign: 'center' }}>
                                            🔐 {ot('loadingQR')}
                                        </div>
                                    ) : otpAuthUrl ? (
                                        <>
                                            <div className="qr-code-wrapper" style={{ padding: '15px', backgroundColor: 'white', borderRadius: '12px' }}>
                                                <QRCodeSVG value={otpAuthUrl} size={180} level="M" includeMargin={false} />
                                            </div>

                                            <div style={{ width: '100%', padding: '10px 12px', backgroundColor: '#1F2937', border: '1px solid #374151', borderRadius: '8px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                                <span style={{ fontSize: '11px', color: '#9CA3AF' }}>{ot('manualKeyLabel')}</span>
                                                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                                    <code style={{ fontSize: '12px', color: '#FBBF24', wordBreak: 'break-all', fontFamily: 'monospace', letterSpacing: '1px' }}>{otpSecretKey}</code>
                                                    <button
                                                        type="button"
                                                        onClick={() => {
                                                            if (!otpSecretKey) return;
                                                            navigator.clipboard.writeText(otpSecretKey);
                                                            setOtpCopied(true);
                                                            setTimeout(() => setOtpCopied(false), 2000);
                                                        }}
                                                        style={{ padding: '6px 10px', backgroundColor: otpCopied ? '#059669' : '#374151', color: 'white', border: 'none', borderRadius: '6px', fontSize: '11px', fontWeight: 'bold', cursor: 'pointer', flexShrink: 0 }}
                                                    >
                                                        {otpCopied ? ot('copiedKey') : ot('copyKey')}
                                                    </button>
                                                </div>
                                            </div>
                                        </>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => handleStartOtpGenerate()}
                                            style={{ padding: '12px 18px', backgroundColor: '#7C3AED', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
                                        >
                                            {ot('retryGen')}
                                        </button>
                                    )}

                                    {otpError && (
                                        <div style={{ width: '100%', padding: '10px 12px', backgroundColor: 'rgba(239, 68, 68, 0.15)', border: '1px solid #EF4444', borderRadius: '8px', color: '#FCA5A5', fontSize: '13px', textAlign: 'center' }}>
                                            ⚠️ {otpError}
                                        </div>
                                    )}

                                    {otpAuthUrl && (
                                        <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                            <label style={{ fontSize: '12px', color: '#9CA3AF' }}>{getTranslation('wallet.dashboard.actions.otpSetup.inputLabel')}</label>
                                            <input
                                                type="text"
                                                inputMode="numeric"
                                                maxLength={6}
                                                placeholder="000000"
                                                value={otpToken}
                                                onChange={(e) => {
                                                    setOtpToken(e.target.value.replace(/\D/g, '').slice(0, 6));
                                                    if (otpError) setOtpError('');
                                                }}
                                                style={{
                                                    width: '100%',
                                                    padding: '12px',
                                                    backgroundColor: '#1F2937',
                                                    border: '1px solid #374151',
                                                    borderRadius: '8px',
                                                    color: 'white',
                                                    fontSize: '18px',
                                                    textAlign: 'center',
                                                    letterSpacing: '5px'
                                                }}
                                            />
                                        </div>
                                    )}

                                    <div style={{ display: 'flex', gap: '10px', width: '100%' }}>
                                        {otpAuthUrl && (
                                            <button
                                                type="button"
                                                className="otp-confirm-btn"
                                                disabled={otpLoading || otpToken.length !== 6}
                                                style={{
                                                    flex: 1,
                                                    padding: '12px',
                                                    backgroundColor: !otpLoading && otpToken.length === 6 ? '#7C3AED' : '#4B5563',
                                                    color: 'white',
                                                    border: 'none',
                                                    borderRadius: '8px',
                                                    fontWeight: 'bold',
                                                    cursor: !otpLoading && otpToken.length === 6 ? 'pointer' : 'not-allowed'
                                                }}
                                                onClick={handleVerifyAndEnableOtp}
                                            >
                                                {otpLoading ? ot('verifying') : getTranslation('wallet.dashboard.actions.otpSetup.confirm')}
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="otp-cancel-btn"
                                            style={{ flex: 1, padding: '12px', backgroundColor: '#374151', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
                                            onClick={() => {
                                                resetOtpTempState();
                                                setViewMode('dashboard');
                                            }}
                                        >
                                            {getTranslation('wallet.dashboard.actions.otpSetup.cancel')}
                                        </button>
                                    </div>
                                </>
                            )}
                        </div>
                    )}
                </div>

                {/* Footer */}
                <div className="wallet-footer" style={{ position: 'sticky', bottom: 0, background: 'rgba(255, 255, 255, 0.95)', padding: '12px', borderTop: '1px solid #e5e7eb', zIndex: 50, display: 'flex', justifyContent: 'center', gap: '10px' }}>
                    <button className="close-modal-btn" style={{ width: '100%', maxWidth: '300px', padding: '12px 24px', background: '#ef4444', color: 'white', border: 'none', borderRadius: '10px', fontSize: '1rem', fontWeight: 'bold', cursor: 'pointer' }} onClick={onClose}>
                        ✕ {getTranslation('wallet.dashboard.footer.close') || '지갑 닫기'}
                    </button>
                </div>
            </div>

            {/* [Phase 1] 작고 고급스러운 메시지 창 (Small Premium Message) */}
            {
                messageModal.isOpen && (
                    <div className="premium-message-overlay" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10250, pointerEvents: 'auto' }}>
                        <div className="premium-message-box" style={{ width: '320px', backgroundColor: 'white', borderRadius: '16px', padding: '24px', textAlign: 'center', boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.1)' }}>
                            <div style={{ fontSize: '40px', marginBottom: '15px' }}>
                                {messageModal.type === 'kycNotPeriod' || messageModal.type === 'kycPendingForOtp' ? '⚠️' : '🎉'}
                            </div>
                            <p style={{ fontSize: '15px', color: '#1F2937', fontWeight: '600', lineHeight: '1.5', marginBottom: '20px' }}>
                                {messageModal.type === 'kycPendingForOtp'
                                    ? getTranslation('wallet.dashboard.actions.messages.kycPendingForOtp')
                                    : messageModal.type === 'kycNotPeriod'
                                        ? getTranslation('wallet.dashboard.actions.messages.kycNotPeriod')
                                        : getTranslation('wallet.dashboard.actions.messages.kycApprovedCongrats')}
                            </p>
                            <button
                                style={{ width: '100%', padding: '12px', backgroundColor: '#111827', color: 'white', border: 'none', borderRadius: '8px', fontWeight: 'bold', cursor: 'pointer' }}
                                onClick={() => {
                                    const wasKycCongrats = messageModal.type === 'kycCongrats';
                                    setMessageModal({ isOpen: false, type: '' });
                                    if (wasKycCongrats) {
                                        resetOtpTempState();
                                        setOtpSuccessMsg('');
                                        setViewMode('otpSetup');
                                        handleStartOtpGenerate();
                                    }
                                }}
                            >
                                {getTranslation('wallet.dashboard.actions.otpSetup.confirm')}
                            </button>
                        </div>
                    </div>
                )
            }

            {/* KYC 신청 엔진 (Step 2 독립 모듈) */}
            <KYCFormModal
                isOpen={isKYCModalOpen}
                onClose={() => setIsKYCModalOpen(false)}
                currentLanguage={currentLanguage}
                walletAddress={walletAddress}
            />

            {/* [Phase 2 & 공정 3-4] P2P 송금/받기 통합 모달 (메인넷/테스트넷 네트워크 분리 연동) */}
            <TransferModal
                isOpen={transferModal.isOpen}
                onClose={() => setTransferModal({ ...transferModal, isOpen: false })}
                type={transferModal.type}
                network={activeNetwork}
                walletAddress={walletAddress}
                availableBalance={activeNetwork === 'TESTNET' ? walletData.testnetAvailableBalance : walletData.availableBalance}
                isKycVerified={walletData.isKycVerified}
                isOTPEnabled={walletData.isOTPEnabled}
                currentLanguage={currentLanguage}
                onSuccess={() => {
                    fetchWalletData();
                    fetchWalletTxHistory(1, txHistoryDirection, activeNetwork);
                }}
            />

            {/* [공정 4] 지갑 내 블록 온체인 증명 상세 팝업 */}
            {blockDetailModal && (
                <div
                    onClick={() => setBlockDetailModal(null)}
                    style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(15, 23, 42, 0.72)', zIndex: 12000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '16px' }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{ backgroundColor: '#FFFFFF', borderRadius: '14px', maxWidth: '560px', width: '100%', maxHeight: '80vh', overflowY: 'auto', padding: '20px', boxShadow: '0 20px 50px rgba(0,0,0,0.28)', color: '#1E293B' }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #E2E8F0', paddingBottom: '10px', marginBottom: '14px' }}>
                            <strong style={{ fontSize: '15px', color: '#0F172A' }}>
                                ⛓️ {blockDetailModal.network === 'TESTNET' ? 'TESTNET ' : 'MAINNET '}블록 #{blockDetailModal.blockHeight} 온체인 증명
                            </strong>
                            <button type="button" onClick={() => setBlockDetailModal(null)} style={{ background: 'none', border: 'none', fontSize: '16px', cursor: 'pointer', color: '#64748B' }}>✕</button>
                        </div>
                        {blockDetailModal.loading ? (
                            <div style={{ padding: '24px', textAlign: 'center', color: '#64748B' }}>블록 데이터를 조회하는 중...</div>
                        ) : blockDetailModal.error ? (
                            <div style={{ padding: '20px', textAlign: 'center', color: '#DC2626' }}>{blockDetailModal.error}</div>
                        ) : (
                            <div style={{ fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                <div style={{ backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', borderRadius: '8px', padding: '10px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                                    <div><strong>Block Hash:</strong> {blockDetailModal.hash}</div>
                                    <div style={{ marginTop: '4px' }}><strong>Previous Hash:</strong> {blockDetailModal.previousHash}</div>
                                    <div style={{ marginTop: '4px' }}><strong>Merkle Root:</strong> {blockDetailModal.merkleRoot}</div>
                                    <div style={{ marginTop: '4px' }}><strong>Validator:</strong> {blockDetailModal.validator} | <strong>Nonce:</strong> {blockDetailModal.nonce}</div>
                                    <div style={{ marginTop: '4px' }}><strong>포함 트랜잭션:</strong> {(blockDetailModal.transactions || []).length}건</div>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div >
    );
};

export default MyWalletModal;