import React, { useState, useEffect } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { LanguageManager } from '../../utils/LanguageManager/LanguageManager';
import { walletService, validateSecondPasswordStrength } from '../../services/BlockchainService/WalletService';
import { signingService } from '../../services/BlockchainService/SigningService';
import { apiService } from '../../services/ApiService';
import { Decimal } from 'decimal.js';
import { PrecisionCalculator } from '../../utils/PrecisionCalculator/PrecisionCalculator';

interface ReceiptData {
    network: 'MAINNET' | 'TESTNET';
    latencySeconds: string;
    latencyMs: number;
    serverTimeMs: number;
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: string;
    amountFull: string;
    fee: string;
    ecosystemFee: string;
    devFee: string;
    timestamp: string;
    senderNewBalance?: string;
    recipientNewBalance?: string;
}

interface TransferModalProps {
    isOpen: boolean;
    onClose: () => void;
    type: 'send' | 'receive';
    network?: 'MAINNET' | 'TESTNET';
    walletAddress: string;
    availableBalance: Decimal;
    isKycVerified?: boolean;
    isOTPEnabled?: boolean;
    currentLanguage: string;
    onSuccess?: () => void;
}

const BW_ADDRESS_REGEX = /^BW[0-9A-Fa-f]{40}$/;

const TransferModal: React.FC<TransferModalProps> = ({
    isOpen,
    onClose,
    type,
    network = 'MAINNET',
    walletAddress,
    availableBalance,
    isKycVerified,
    isOTPEnabled,
    currentLanguage,
    onSuccess
}) => {
    const isTestnet = network === 'TESTNET';
    const unitLabel = isTestnet ? 'Test-BW' : 'BW';
    const [langManager] = useState(() => new LanguageManager());
    const [precisionCalculator] = useState(() => new PrecisionCalculator());

    // 드래그 및 위치 상태 정의
    const [position, setPosition] = useState({ x: 0, y: 0 });
    const [isDragging, setIsDragging] = useState(false);
    const [dragOffset, setDragOffset] = useState({ x: 0, y: 0 });

    // 웹 브라우저 경고창(alert)을 대신할 고급 안내창의 상태값
    const [alertModal, setAlertModal] = useState({ isOpen: false, message: '' });

    // [공정 1-4 신설] 초고속 P2P 송금 완료 영수증 모달 상태
    const [receiptModal, setReceiptModal] = useState<{
        isOpen: boolean;
        data: ReceiptData | null;
    }>({ isOpen: false, data: null });
    const [copiedField, setCopiedField] = useState<string | null>(null);

    // 입력 필드 상태값
    const [recipientAddress, setRecipientAddress] = useState('');
    const [amount, setAmount] = useState('');
    const [otpCode, setOtpCode] = useState('');
    const [secondPassword, setSecondPassword] = useState('');
    const [fee, setFee] = useState<Decimal>(new Decimal('0.01'));

    // [공정 1-1-20261216] 송금 모달 내 24단어 인증 2차 비밀번호 재발급 모달 상태
    const [resetPwModalOpen, setResetPwModalOpen] = useState(false);
    const [resetMnemonic, setResetMnemonic] = useState('');
    const [resetNewPw, setResetNewPw] = useState('');
    const [resetConfirmPw, setResetConfirmPw] = useState('');
    const [resetPwError, setResetPwError] = useState('');
    const [resetPwLoading, setResetPwLoading] = useState(false);

    // [중요 수복] 누락되었던 송금 진행 상태 스위치(isProcessing) 추가 정의
    const [isProcessing, setIsProcessing] = useState(false);

    const getTranslation = (key: string) => {
        return langManager.getTranslation(key, currentLanguage);
    };

    const p2p = {
        receive: {
            title: getTranslation('wallet.p2p.receive.title'),
            addressLabel: getTranslation('wallet.p2p.receive.addressLabel'),
            copyBtn: getTranslation('wallet.p2p.receive.copyBtn')
        },
        send: {
            title: getTranslation('wallet.p2p.send.title'),
            addressLabel: getTranslation('wallet.p2p.send.addressLabel'),
            addressPlaceholder: getTranslation('wallet.p2p.send.addressPlaceholder'),
            amountLabel: getTranslation('wallet.p2p.send.amountLabel'),
            amountPlaceholder: getTranslation('wallet.p2p.send.amountPlaceholder'),
            otpLabel: getTranslation('wallet.p2p.send.otpLabel'),
            otpPlaceholder: getTranslation('wallet.p2p.send.otpPlaceholder'),
            feeLabel: getTranslation('wallet.p2p.send.feeLabel'),
            cautionTitle: getTranslation('wallet.p2p.send.cautionTitle'),
            cautionText: getTranslation('wallet.p2p.send.cautionText'),
            confirmBtn: getTranslation('wallet.p2p.send.confirmBtn'),
            cancelBtn: getTranslation('wallet.p2p.send.cancelBtn')
        }
    };

    // "나의 지갑" 모달의 상하좌우를 감지해 정중앙으로 완벽 정렬시키는 공식
    useEffect(() => {
        if (isOpen) {
            const walletEl = document.querySelector('.my-wallet-modal');
            if (walletEl) {
                const rect = walletEl.getBoundingClientRect();
                const modalWidth = 450;
                const modalHeight = type === 'receive' ? 480 : 620;

                const x = rect.left + (rect.width - Math.min(window.innerWidth * 0.9, modalWidth)) / 2;
                const y = rect.top + (rect.height - modalHeight) / 2;
                setPosition({ x, y });
            } else {
                const width = 450;
                const x = (window.innerWidth - Math.min(window.innerWidth * 0.9, width)) / 2;
                const y = 140;
                setPosition({ x, y });
            }
        }
    }, [isOpen, type]);

    // 마우스 드래그 기능 수식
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

    const handleMouseDown = (e: React.MouseEvent) => {
        if ((e.target as HTMLElement).closest('.transfer-header-handle')) {
            setIsDragging(true);
            setDragOffset({
                x: e.clientX - position.x,
                y: e.clientY - position.y
            });
        }
    };

    useEffect(() => {
        // [블록체인 메인넷 표준] Pi Network 등과 동일하게 송금액과 무관한 건당 고정 수수료 0.01 BW 부과 (송신자만 부담)
        setFee(new Decimal('0.01'));
    }, [amount]);

    // [공정 3-20261220] 모달 열림/닫힘 및 네트워크·유형 전환 시 직전 입력값 잔존 원천 차단
    // (송금 성공 직후 열린 receiptModal은 사용자가 닫기 전까지 유지)
    useEffect(() => {
        if (!isOpen || !receiptModal.isOpen) {
            setRecipientAddress('');
            setAmount('');
            setOtpCode('');
            setSecondPassword('');
            setResetPwModalOpen(false);
            setResetMnemonic('');
            setResetNewPw('');
            setResetConfirmPw('');
            setResetPwError('');
            setResetPwLoading(false);
            setIsProcessing(false);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [isOpen, network, type]);

    if (!isOpen) return null;

    const tLocal = (dict: Record<string, string>): string => dict[currentLanguage] || dict['en'] || Object.values(dict)[0] || '';

    const handleCopyAddress = () => {
        navigator.clipboard.writeText(walletAddress);
        setCopiedField('WALLET_ADDRESS');
        setTimeout(() => setCopiedField(null), 2000);
    };

    const handleCopyText = (text: string, field: string) => {
        navigator.clipboard.writeText(text);
        setCopiedField(field);
        setTimeout(() => setCopiedField(null), 2000);
    };

    const truncateMiddle = (str: string, lead = 10, tail = 8) => {
        if (!str || str.length <= lead + tail) return str;
        return `${str.substring(0, lead)}...${str.substring(str.length - tail)}`;
    };

    const copyFullReceipt = (receipt: ReceiptData) => {
        const rUnit = receipt.network === 'TESTNET' ? 'Test-BW' : 'BW';
        const headerLine = receipt.network === 'TESTNET'
            ? tLocal({
                ko: '[BitWish Testnet 모의 P2P 송금 영수증]',
                en: '[BitWish Testnet P2P Transfer Receipt]',
                ja: '[BitWish Testnet P2P送金レシート]',
                zh: '[BitWish Testnet P2P转账收据]'
            })
            : tLocal({
                ko: '[BitWish Network 초고속 P2P 송금 영수증]',
                en: '[BitWish Network P2P Transfer Receipt]',
                ja: '[BitWish Network P2P送金レシート]',
                zh: '[BitWish Network P2P转账收据]'
            });
        const speedLabel = tLocal({ ko: '처리 속도', en: 'Speed', ja: '処理速度', zh: '处理速度' });
        const secUnit = tLocal({ ko: '초', en: 's', ja: '秒', zh: '秒' });
        const doneWord = tLocal({ ko: '완료', en: 'done', ja: '完了', zh: '完成' });
        const amountLabel = tLocal({ ko: '송금 금액', en: 'Amount', ja: '送金額', zh: '转账金额' });
        const feeTitle = tLocal({ ko: '네트워크 수수료', en: 'Network Fee', ja: 'ネットワーク手数料', zh: '网络手续费' });
        const feeDesc = tLocal({ ko: '건당 고정 0.01', en: 'Fixed 0.01', ja: '固定 0.01', zh: '固定 0.01' });
        const splitTitle = tLocal({ ko: '재단 6:4 분배 기준', en: '6:4 Fee Split', ja: '6:4 分配基準', zh: '6:4 手续费分配' });
        const ecoTitle = tLocal({ ko: '생태계 조성 자금(60%)', en: 'Ecosystem Fund(60%)', ja: 'エコシステム基金(60%)', zh: '生态建设基金(60%)' });
        const devTitle = tLocal({ ko: '개발팀 운영 자금(40%)', en: 'Development Fund(40%)', ja: '開発運営資金(40%)', zh: '开发运营资金(40%)' });
        const hashTitle = tLocal({ ko: '트랜잭션 해시', en: 'Tx Hash', ja: 'TXハッシュ', zh: '交易哈希' });
        const senderTitle = tLocal({ ko: '송신자 지갑', en: 'Sender', ja: '送金者', zh: '发送方' });
        const recipientTitle = tLocal({ ko: '수신자 지갑', en: 'Recipient', ja: '受取人', zh: '接收方' });
        const timeTitle = tLocal({ ko: '체결 일시', en: 'Timestamp', ja: '締結日時', zh: '成交时间' });
        const localeCode = currentLanguage === 'en' ? 'en-US' : currentLanguage === 'ja' ? 'ja-JP' : currentLanguage === 'zh' ? 'zh-CN' : 'ko-KR';

        const text = `${headerLine}
⚡ ${speedLabel}: ${receipt.latencySeconds}${secUnit} (${receipt.latencyMs}ms ${doneWord})
💸 ${amountLabel}: ${receipt.amount} ${rUnit}
🏷️ ${feeTitle}: 0.01000000 ${rUnit} (${feeDesc} ${rUnit})
🏛️ ${splitTitle}:
  - 🌱 ${ecoTitle}: +${receipt.ecosystemFee} ${rUnit}
  - 💻 ${devTitle}: +${receipt.devFee} ${rUnit}
🔗 ${hashTitle}: ${receipt.txHash}
📤 ${senderTitle}: ${receipt.senderAddress}
📥 ${recipientTitle}: ${receipt.recipientAddress}
🕒 ${timeTitle}: ${new Date(receipt.timestamp).toLocaleString(localeCode)}`;
        navigator.clipboard.writeText(text);
        setCopiedField('FULL_RECEIPT');
        setTimeout(() => setCopiedField(null), 2000);
    };

    const translateTransferError = (errorCode?: string, fallbackMsg?: string): string => {
        const errorMap: Record<string, Record<string, string>> = {
            INVALID_ADDRESS_FORMAT: {
                ko: '유효하지 않은 BW 지갑 주소 형식입니다. (BW로 시작하는 42자리 주소 필요)',
                en: 'Invalid BW wallet address format. (42 chars starting with BW required)',
                ja: '無効なBWウォレットアドレス形式です。(BWで始まる42文字が必要)',
                zh: '无效的 BW 钱包地址格式。(需要以 BW 开头的42位地址)'
            },
            SELF_TRANSFER_FORBIDDEN: {
                ko: '본인 지갑으로는 P2P 송금을 진행할 수 없습니다.',
                en: 'Cannot transfer to your own wallet address.',
                ja: 'ご自身のウォレットにはP2P送金できません。',
                zh: '不能向自己的钱包地址进行P2P转账。'
            },
            SYSTEM_WALLET_PROTECTED: {
                ko: '시스템 금고 지갑은 P2P 송금 대상으로 사용할 수 없습니다.',
                en: 'System treasury wallets cannot be used for P2P transfers.',
                ja: 'システム金庫ウォレットにはP2P送金できません。',
                zh: '系统金库钱包不能用于P2P转账。'
            },
            SENDER_NOT_FOUND: {
                ko: '송신자 지갑 계정을 찾을 수 없습니다.',
                en: 'Sender wallet account not found.',
                ja: '送金者ウォレットアカウントが見つかりません。',
                zh: '未找到发送方钱包账户。'
            },
            RECIPIENT_NOT_FOUND: {
                ko: '수신자 지갑 계정을 찾을 수 없습니다. 주소를 다시 확인해 주십시오.',
                en: 'Recipient wallet account not found. Please check the address.',
                ja: '受取人のウォレットアカウントが見つかりません。アドレスをご確認ください。',
                zh: '未找到接收方钱包账户，请重新核对地址。'
            },
            PQC_SIGNATURE_REQUIRED: {
                ko: 'HYBRID 양자내성 지갑은 ML-DSA-65 이중 서명이 필수입니다.',
                en: 'ML-DSA-65 post-quantum signature is required for HYBRID wallets.',
                ja: 'HYBRIDウォレットにはML-DSA-65二重署名が必須です。',
                zh: 'HYBRID量子安全钱包必须提供ML-DSA-65双重签名。'
            },
            INVALID_PQC_SIGNATURE: {
                ko: 'ML-DSA-65 양자내성 서명 검증에 실패했습니다.',
                en: 'ML-DSA-65 post-quantum signature verification failed.',
                ja: 'ML-DSA-65耐量子署名の検証に失敗しました。',
                zh: 'ML-DSA-65后量子签名验证失败。'
            },
            SIG_SCHEME_DOWNGRADE_FORBIDDEN: {
                ko: 'HYBRID 지갑은 구형 ECDSA 단일 서명으로 다운그레이드할 수 없습니다.',
                en: 'Downgrading a HYBRID wallet to ECDSA-only signing is forbidden.',
                ja: 'HYBRIDウォレットのECDSA単独署名へのダウングレードは禁止されています。',
                zh: '禁止将HYBRID钱包降级为单一ECDSA签名。'
            },
            KYC_REQUIRED_SENDER: {
                ko: '송신자 KYC 인증이 완료되지 않아 메인넷 P2P 송금을 이용할 수 없습니다.',
                en: 'Sender KYC verification is required for Mainnet P2P transfers.',
                ja: '送金者のKYC承認が完了していないため、メインネットP2P送金をご利用いただけません。',
                zh: '发送方尚未完成KYC认证，无法使用主网P2P转账。'
            },
            KYC_REQUIRED_RECIPIENT: {
                ko: '수신자 지갑이 아직 KYC 인증을 완료하지 않아 메인넷 송금을 받을 수 없습니다.',
                en: 'Recipient wallet has not completed KYC verification yet.',
                ja: '受取人のウォレットがまだKYC承認を完了していないため、メインネット送金を受け取れません。',
                zh: '接收方钱包尚未完成KYC认证，无法接收主网转账。'
            },
            OTP_NOT_ENABLED: {
                ko: 'Google OTP 2단계 보안 인증을 먼저 등록해 주십시오.',
                en: 'Please enable Google OTP 2FA security first.',
                ja: '先にGoogle OTP 2段階認証を設定してください。',
                zh: '请先绑定 Google OTP 双重安全验证。'
            },
            OTP_REQUIRED: {
                ko: '메인넷 송금을 위해 Google OTP 6자리 숫자 코드를 정확히 입력해 주십시오.',
                en: 'Please enter a valid 6-digit Google OTP code for Mainnet transfer.',
                ja: 'メインネット送金のため、Google OTP 6桁の数字コードを正確に入力してください。',
                zh: '主网转账需要输入正确的6位 Google OTP 数字验证码。'
            },
            OTP_INVALID: {
                ko: 'Google OTP 6자리 인증 코드가 일치하지 않거나 만료되었습니다.',
                en: 'Google OTP 6-digit code is incorrect or expired.',
                ja: 'Google OTP 6桁の認証コードが一致しないか、有効期限が切れています。',
                zh: 'Google OTP 6位验证码不匹配或已过期。'
            },
            SIGNING_KEY_REQUIRED: {
                ko: '지갑 전자서명 공개키가 아직 등록되지 않았습니다.',
                en: 'Wallet signing public key is not registered yet.',
                ja: 'ウォレットの電子署名公開鍵が未登録です。',
                zh: '钱包电子签名公钥尚未注册。'
            },
            INVALID_NONCE: {
                ko: '트랜잭션 순번(nonce)이 일치하지 않습니다. 잠시 후 다시 시도해 주십시오.',
                en: 'Transaction nonce mismatch. Please try again.',
                ja: 'トランザクションのNonceが一致しません。再度お試しください。',
                zh: '交易序号(nonce)不匹配，请稍后重试。'
            },
            SIGNATURE_REQUIRED: {
                ko: '메인넷 송금을 위해 지갑 개인키 전자서명이 필요합니다.',
                en: 'Wallet ECDSA signature is required for Mainnet transfer.',
                ja: 'メインネット送金には電子署名が必要です。',
                zh: '主网转账需要钱包电子签名。'
            },
            SIGNATURE_EXPIRED: {
                ko: '전자서명 유효 시간(5분)이 만료되었습니다. 다시 시도해 주십시오.',
                en: 'Signature expired (5 min limit). Please try again.',
                ja: '電子署名の有効期限(5分)が切れました。再度お試しください。',
                zh: '电子签名已过期(5分钟)，请重试。'
            },
            INVALID_SIGNATURE: {
                ko: '지갑 전자서명 검증에 실패했습니다. 본인 지갑의 2차 비밀번호인지 확인해 주십시오.',
                en: 'ECDSA signature verification failed. Please check your second password.',
                ja: '電子署名の検証に失敗しました。第2パスワードをご確認ください。',
                zh: '电子签名验证失败，请确认二级密码是否正确。'
            },
            AUTH_TOKEN_REQUIRED: {
                ko: '지갑 인증 세션이 만료되었습니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오.',
                en: 'Wallet authentication session expired. Please log out and sign in again with your 24-word mnemonic.',
                ja: 'ウォレット認証セッションが切れました。ログアウト後、24単語ニーモニックで再ログインしてください。',
                zh: '钱包认证会话已过期，请退出后使用24词助记词重新登录。'
            },
            AUTH_TOKEN_EXPIRED: {
                ko: '지갑 인증 세션이 만료되었습니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오.',
                en: 'Wallet authentication session expired. Please log out and sign in again with your 24-word mnemonic.',
                ja: 'ウォレット認証セッションが切れました。ログアウト後、24単語ニーモニックで再ログインしてください。',
                zh: '钱包认证会话已过期，请退出后使用24词助记词重新登录。'
            },
            INVALID_AUTH_TOKEN: {
                ko: '유효하지 않은 지갑 인증 세션입니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오.',
                en: 'Invalid wallet authentication session. Please log out and sign in again with your 24-word mnemonic.',
                ja: '無効なウォレット認証セッションです。ログアウト後、24単語ニーモニックで再ログインしてください。',
                zh: '无效的钱包认证会话，请退出后使用24词助记词重新登录。'
            },
            WALLET_AUTH_MISMATCH: {
                ko: '현재 인증 세션과 지갑 주소가 일치하지 않습니다. 로그아웃 후 24단어 니모닉으로 다시 로그인해 주십시오.',
                en: 'Authentication session does not match this wallet address. Please log out and sign in again.',
                ja: '認証セッションとウォレットアドレスが一致しません。再ログインしてください。',
                zh: '认证会话与当前钱包地址不匹配，请退出后重新登录。'
            }
        };

        if (errorCode && errorMap[errorCode]) {
            return tLocal(errorMap[errorCode]);
        }
        return fallbackMsg || tLocal({
            ko: '송금 처리에 실패했습니다.',
            en: 'Transfer failed.',
            ja: '送金処理に失敗しました。',
            zh: '转账处理失败。'
        });
    };

    // [공정 1-4, 공정 3-4, 공정 5] 보안 5단계 검증 + 초고속 P2P 송금 실행 함수
    const handleSend = async () => {
        if (type !== 'send') return;

        // [공정 5] 메인넷 송금 시 송신자 KYC·Google OTP 사전 보안 상태 검증
        if (!isTestnet) {
            if (isKycVerified === false) {
                setAlertModal({ isOpen: true, message: translateTransferError('KYC_REQUIRED_SENDER') });
                return;
            }
            if (isOTPEnabled === false) {
                setAlertModal({ isOpen: true, message: translateTransferError('OTP_NOT_ENABLED') });
                return;
            }
        }

        const cleanRecipient = recipientAddress.trim().toUpperCase();
        if (!cleanRecipient) {
            setAlertModal({
                isOpen: true,
                message: tLocal({
                    ko: '수신자 지갑 주소를 입력해 주십시오.',
                    en: 'Please enter the recipient wallet address.',
                    ja: '受取人のウォレットアドレスを入力してください。',
                    zh: '请输入接收方钱包地址。'
                })
            });
            return;
        }

        if (!BW_ADDRESS_REGEX.test(cleanRecipient)) {
            setAlertModal({ isOpen: true, message: translateTransferError('INVALID_ADDRESS_FORMAT') });
            return;
        }

        if (cleanRecipient === walletAddress.trim().toUpperCase()) {
            setAlertModal({ isOpen: true, message: translateTransferError('SELF_TRANSFER_FORBIDDEN') });
            return;
        }

        if (!isTestnet && !/^\d{6}$/.test(otpCode.trim())) {
            setAlertModal({ isOpen: true, message: translateTransferError('OTP_REQUIRED') });
            return;
        }

        if (!secondPassword.trim()) {
            setAlertModal({
                isOpen: true,
                message: tLocal({
                    ko: '전자서명 생성을 위해 지갑 2차 비밀번호를 입력해 주십시오. (비밀번호는 서버로 전송되지 않습니다.)',
                    en: 'Please enter your wallet second password for local ECDSA signing.',
                    ja: '電子署名生成のため第2パスワードを入力してください。',
                    zh: '请输入二级密码以在本地生成电子签名。'
                })
            });
            return;
        }

        if (!amount || isNaN(parseFloat(amount)) || parseFloat(amount) <= 0) {
            setAlertModal({
                isOpen: true,
                message: tLocal({
                    ko: '유효한 송금 수량을 입력해 주십시오.',
                    en: 'Please enter a valid transfer amount.',
                    ja: '有効な送金額を入力してください。',
                    zh: '请输入有效的转账金额。'
                })
            });
            return;
        }

        const sendAmountDec = new Decimal(amount.trim());
        const fixedFeeDec = new Decimal('0.01');
        const totalRequiredDec = sendAmountDec.plus(fixedFeeDec);

        if (availableBalance.lt(totalRequiredDec)) {
            setAlertModal({
                isOpen: true,
                message: tLocal({
                    ko: `사용 가능 금액이 부족합니다.\n(필요: ${totalRequiredDec.toFixed(8)} ${unitLabel}, 보유: ${availableBalance.toFixed(8)} ${unitLabel})`,
                    en: `Insufficient available balance.\n(Required: ${totalRequiredDec.toFixed(8)} ${unitLabel}, Available: ${availableBalance.toFixed(8)} ${unitLabel})`,
                    ja: `利用可能残高が不足しています。\n(必要: ${totalRequiredDec.toFixed(8)} ${unitLabel}, 保有: ${availableBalance.toFixed(8)} ${unitLabel})`,
                    zh: `可用余额不足。\n(需要: ${totalRequiredDec.toFixed(8)} ${unitLabel}, 拥有: ${availableBalance.toFixed(8)} ${unitLabel})`
                })
            });
            return;
        }

        setIsProcessing(true);
        const startTime = performance.now();

        try {
            const cleanSender = walletAddress.trim().toUpperCase();
            const amountFixed50 = sendAmountDec.toFixed(50);
            const feeFixed50 = fixedFeeDec.toFixed(50);
            const targetNetwork: 'MAINNET' | 'TESTNET' = isTestnet ? 'TESTNET' : 'MAINNET';

            // [공정 2 & 공정 1-20261213] MAINNET · TESTNET 모두 동일하게 브라우저 로컬 ECDSA(secp256k1) 전자서명 생성 및 공개키 1회성 바인딩
            const localWallet = walletService.getWalletFromStorage();
            if (!localWallet?.encryptedMnemonic) {
                throw new Error(tLocal({
                    ko: '로컬 지갑 암호화 키를 찾을 수 없습니다. 다시 로그인해 주십시오.',
                    en: 'Encrypted wallet data not found. Please log in again.',
                    ja: '暗号化ウォレットデータが見つかりません。再ログインしてください。',
                    zh: '未找到本地加密钱包数据，请重新登录。'
                }));
            }

            let decryptedMnemonic = '';
            try {
                decryptedMnemonic = await walletService.verifyAndDecryptMnemonicForTransfer(
                    localWallet,
                    walletAddress,
                    secondPassword.trim()
                );
            } catch (pwErr: any) {
                throw new Error(pwErr?.message || tLocal({
                    ko: '2차 비밀번호가 올바르지 않아 전자서명 개인키를 복호화할 수 없습니다.',
                    en: 'Invalid second password. Unable to decrypt signing key.',
                    ja: '第2パスワードが正しくありません。',
                    zh: '二级密码错误，无法解密签名私钥。'
                }));
            }

            if (!decryptedMnemonic || decryptedMnemonic.trim().split(/\s+/).length !== 24) {
                throw new Error(tLocal({
                    ko: '2차 비밀번호가 올바르지 않거나 24단어 니모닉 복호화에 실패했습니다.',
                    en: 'Invalid second password or failed to decrypt 24-word mnemonic.',
                    ja: '第2パスワードが正しくないか、24単語の復号に失敗しました。',
                    zh: '二级密码错误或无法解密24词助记词。'
                }));
            }

            const { signingPrivateKey, signingPublicKey } = await signingService.deriveKeyPairFromMnemonic(decryptedMnemonic);

            const statusResp = await fetch(`/api/user/status/${encodeURIComponent(walletAddress.trim())}`);
            const statusJson = await statusResp.json();
            if (!statusResp.ok || !statusJson.success || !statusJson.user) {
                throw new Error(tLocal({
                    ko: '서버에서 최신 트랜잭션 순번(nonce)을 조회하지 못했습니다.',
                    en: 'Failed to fetch latest transaction nonce from server.',
                    ja: '最新Nonceの取得に失敗しました。',
                    zh: '获取最新交易序号(nonce)失败。'
                }));
            }

            const serverUser = statusJson.user;
            let resolvedNonce: number = isTestnet
                ? (typeof serverUser.testnetNonce === 'number' ? serverUser.testnetNonce : 0)
                : (typeof serverUser.txNonce === 'number' ? serverUser.txNonce : 0);

            // 기존 가입 유저 1회성 공개키 자동 안전 바인딩
            if (!serverUser.signingPublicKey) {
                const proofSignature = signingService.signBindingProof(cleanSender, signingPrivateKey);
                const bindResp = await fetch('/api/user/signing-key', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        walletAddress: cleanSender,
                        signingPublicKey,
                        proofSignature
                    })
                });
                const bindJson = await bindResp.json();
                if (!bindResp.ok || !bindJson.success) {
                    throw new Error(translateTransferError(bindJson.errorCode, bindJson.message));
                }
                if (!isTestnet && typeof bindJson.txNonce === 'number') {
                    resolvedNonce = bindJson.txNonce;
                }
            } else if (serverUser.signingPublicKey.toLowerCase() !== signingPublicKey.toLowerCase()) {
                throw new Error(translateTransferError('INVALID_SIGNATURE'));
            }

            const isHybridSender = serverUser.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1';
            const nonce = resolvedNonce;
            const timestamp = Date.now();
            const canonicalPayload = signingService.buildCanonicalTransferPayload({
                senderAddress: cleanSender,
                recipientAddress: cleanRecipient,
                amountFixed50,
                feeFixed50,
                network: targetNetwork,
                nonce,
                timestamp
            });

            let signature = '';
            let pqcSignature: string | undefined;
            let reqSigScheme: 'HYBRID_ECDSA_MLDSA65_V1' | undefined;
            if (isHybridSender) {
                const hybridPair = await signingService.deriveHybridKeyPairFromMnemonic(decryptedMnemonic);
                signature = signingService.signPayload(canonicalPayload, hybridPair.signingPrivateKey);
                pqcSignature = signingService.signPqcPayload(canonicalPayload, hybridPair.pqcSecretKey);
                reqSigScheme = 'HYBRID_ECDSA_MLDSA65_V1';
            } else {
                signature = signingService.signPayload(canonicalPayload, signingPrivateKey);
            }

            const res = await fetch('/api/transactions/transfer', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    senderAddress: walletAddress.trim(),
                    recipientAddress: cleanRecipient,
                    amount: amountFixed50,
                    otpCode: otpCode.trim(),
                    network: targetNetwork,
                    signature,
                    nonce,
                    timestamp,
                    ...(pqcSignature && reqSigScheme ? { pqcSignature, sigScheme: reqSigScheme } : {})
                })
            });

            const endTime = performance.now();
            const totalLatencyMs = Math.round(endTime - startTime);
            const executionSeconds = (totalLatencyMs / 1000).toFixed(3);

            const result = await res.json();

            if (result.success && result.data) {
                const txData = result.data;
                const receipt: ReceiptData = {
                    network: isTestnet ? 'TESTNET' : 'MAINNET',
                    latencySeconds: executionSeconds,
                    latencyMs: totalLatencyMs,
                    serverTimeMs: txData.executionTimeMs !== undefined ? txData.executionTimeMs : totalLatencyMs,
                    txHash: txData.txHash,
                    senderAddress: walletAddress.trim(),
                    recipientAddress: cleanRecipient,
                    amount: sendAmountDec.toFixed(8),
                    amountFull: sendAmountDec.toFixed(50),
                    fee: '0.01000000',
                    ecosystemFee: txData.feeDistribution?.ecosystemFee
                        ? new Decimal(txData.feeDistribution.ecosystemFee).toFixed(8)
                        : '0.00600000',
                    devFee: txData.feeDistribution?.devFee
                        ? new Decimal(txData.feeDistribution.devFee).toFixed(8)
                        : '0.00400000',
                    timestamp: new Date().toISOString(),
                    senderNewBalance: txData.senderNewBalance,
                    recipientNewBalance: txData.recipientNewBalance
                };

                setReceiptModal({ isOpen: true, data: receipt });
                setAmount('');
                setRecipientAddress('');
                setOtpCode('');
                setSecondPassword('');

                if (onSuccess) {
                    onSuccess();
                }
            } else {
                setAlertModal({
                    isOpen: true,
                    message: translateTransferError(result.errorCode, result.message)
                });
            }
        } catch (error: any) {
            console.error('P2P Transfer network error:', error);
            const fallbackMsg = tLocal({
                ko: '서버와의 통신 오류가 발생했습니다.',
                en: 'Network communication error.',
                ja: 'サーバーとの通信エラーが発生しました。',
                zh: '与服务器通信时发生错误。'
            });
            setAlertModal({
                isOpen: true,
                message: (typeof error?.message === 'string' && error.message.trim().length > 0)
                    ? error.message
                    : fallbackMsg
            });
        } finally {
            setIsProcessing(false);
        }
    };

    const styles = {
        overlay: {
            position: 'fixed' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.75)',
            zIndex: 10200,
            backdropFilter: 'blur(10px)',
            pointerEvents: 'auto' as const
        },
        modal: {
            width: '90%',
            maxWidth: '450px',
            background: 'linear-gradient(145deg, rgba(30, 30, 40, 0.95), rgba(15, 15, 20, 0.98))',
            borderRadius: '24px',
            padding: '30px',
            border: '1px solid rgba(255, 215, 0, 0.2)',
            boxShadow: '0 25px 60px rgba(0, 0, 0, 0.6), inset 0 0 20px rgba(255, 215, 0, 0.05)',
            position: 'fixed' as const,
            left: `${position.x}px`,
            top: `${position.y}px`,
            cursor: isDragging ? 'grabbing' : 'default',
            color: '#fff',
            fontFamily: "'Inter', sans-serif",
            overflow: 'hidden',
        },
        header: {
            textAlign: 'center' as const,
            marginBottom: '25px',
            paddingBottom: '10px',
            borderBottom: '1px solid rgba(255,255,255,0.05)'
        },
        title: {
            fontSize: '24px',
            fontWeight: 700,
            background: 'linear-gradient(to right, #ffd700, #ffcc00)',
            WebkitBackgroundClip: 'text',
            WebkitTextFillColor: 'transparent',
            margin: '0 0 10px 0',
        },
        content: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: '20px',
        },
        inputGroup: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: '8px',
        },
        label: {
            fontSize: '14px',
            color: 'rgba(255, 255, 255, 0.6)',
            fontWeight: 500,
        },
        input: {
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '12px 16px',
            color: '#fff',
            fontSize: '16px',
            outline: 'none',
            transition: 'border-color 0.3s ease',
        },
        qrContainer: {
            display: 'flex',
            flexDirection: 'column' as const,
            alignItems: 'center',
            gap: '20px',
            padding: '20px 0',
        },
        qrImage: {
            width: '200px',
            height: '200px',
            borderRadius: '16px',
            boxShadow: '0 0 20px rgba(255, 215, 0, 0.2)',
            backgroundColor: '#fff',
            padding: '10px',
        },
        addressBox: {
            width: '100%',
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            borderRadius: '12px',
            padding: '12px',
            fontSize: '12px',
            wordBreak: 'break-all' as const,
            textAlign: 'center' as const,
            color: 'rgba(255, 255, 255, 0.8)',
            border: '1px dashed rgba(255, 215, 0, 0.3)',
        },
        feeInfo: {
            fontSize: '13px',
            color: 'rgba(255, 255, 255, 0.5)',
            textAlign: 'right' as const,
            marginTop: '-10px',
        },
        cautionBox: {
            backgroundColor: 'rgba(255, 0, 0, 0.05)',
            border: '1px solid rgba(255, 0, 0, 0.2)',
            borderRadius: '12px',
            padding: '15px',
            fontSize: '13px',
        },
        cautionTitle: {
            color: '#ff4444',
            fontWeight: 700,
            marginBottom: '5px',
            display: 'block',
        },
        buttonGroup: {
            display: 'flex',
            gap: '12px',
            marginTop: '10px',
        },
        primaryBtn: {
            flex: 1,
            background: 'linear-gradient(135deg, #ffd700, #ffcc00)',
            border: 'none',
            borderRadius: '12px',
            padding: '15px',
            color: '#000',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '16px',
            transition: 'transform 0.2s ease, box-shadow 0.2s ease',
        },
        secondaryBtn: {
            flex: 1,
            backgroundColor: 'rgba(255, 255, 255, 0.05)',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: '12px',
            padding: '15px',
            color: '#fff',
            fontWeight: 600,
            cursor: 'pointer',
            fontSize: '16px',
        },
        copyBtn: {
            marginTop: '10px',
            background: 'transparent',
            border: '1px solid rgba(255, 215, 0, 0.5)',
            color: '#ffd700',
            padding: '8px 20px',
            borderRadius: '20px',
            fontSize: '14px',
            cursor: 'pointer',
            fontWeight: 600,
        },
        // 모달 정중앙 고급 팝업창 스타일 정의
        alertOverlay: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.85)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 10300,
            borderRadius: '24px',
            backdropFilter: 'blur(5px)',
        },
        alertBox: {
            width: '280px',
            backgroundColor: '#1E1E28',
            border: '1px solid rgba(255, 215, 0, 0.3)',
            borderRadius: '16px',
            padding: '24px',
            textAlign: 'center' as const,
            boxShadow: '0 15px 30px rgba(0,0,0,0.5)',
        },
        alertBtn: {
            width: '100%',
            padding: '12px',
            background: 'linear-gradient(135deg, #ffd700, #ffcc00)',
            color: '#000',
            border: 'none',
            borderRadius: '8px',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '14px',
        },
        // [공정 1-4] 초고속 송금 완료 영수증 스타일
        receiptOverlay: {
            position: 'absolute' as const,
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: 'rgba(0, 0, 0, 0.9)',
            display: 'flex',
            justifyContent: 'center',
            alignItems: 'center',
            zIndex: 10400,
            borderRadius: '24px',
            backdropFilter: 'blur(8px)',
            padding: '16px'
        },
        receiptBox: {
            width: '100%',
            maxWidth: '390px',
            background: 'linear-gradient(160deg, #0b132b 0%, #1c2541 60%, #0b132b 100%)',
            border: '1px solid rgba(16, 185, 129, 0.45)',
            borderRadius: '20px',
            padding: '24px 20px',
            color: '#fff',
            boxShadow: '0 20px 50px rgba(0, 0, 0, 0.7), 0 0 30px rgba(16, 185, 129, 0.25)',
            display: 'flex',
            flexDirection: 'column' as const,
            gap: '12px',
            maxHeight: '94%',
            overflowY: 'auto' as const
        },
        receiptHeader: {
            textAlign: 'center' as const,
            display: 'flex',
            flexDirection: 'column' as const,
            alignItems: 'center',
            gap: '6px'
        },
        receiptSpeedBadge: {
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: 'rgba(16, 185, 129, 0.18)',
            color: '#34d399',
            border: '1px solid rgba(16, 185, 129, 0.4)',
            padding: '5px 12px',
            borderRadius: '20px',
            fontSize: '12px',
            fontWeight: 700
        },
        livePulseDot: {
            width: '8px',
            height: '8px',
            backgroundColor: '#10b981',
            borderRadius: '50%',
            boxShadow: '0 0 8px #10b981'
        },
        receiptTitle: {
            fontSize: '18px',
            fontWeight: 800,
            color: '#f9fafb',
            margin: '4px 0 0 0'
        },
        receiptSubText: {
            fontSize: '11px',
            color: '#94a3b8',
            margin: 0
        },
        receiptAmountCard: {
            background: 'rgba(15, 23, 42, 0.85)',
            border: '1px solid rgba(255, 215, 0, 0.25)',
            borderRadius: '14px',
            padding: '14px',
            textAlign: 'center' as const
        },
        receiptAmountLabel: {
            fontSize: '11px',
            color: '#94a3b8',
            display: 'block',
            marginBottom: '4px'
        },
        receiptAmountValue: {
            fontSize: '24px',
            fontWeight: 800,
            color: '#fbbf24',
            fontFamily: 'monospace'
        },
        receiptDetailsList: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: '8px',
            background: 'rgba(0, 0, 0, 0.3)',
            borderRadius: '12px',
            padding: '12px',
            border: '1px solid rgba(255, 255, 255, 0.05)'
        },
        receiptDetailRow: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: '12px',
            paddingBottom: '6px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.04)'
        },
        receiptDetailKey: {
            color: '#94a3b8',
            fontSize: '11px'
        },
        receiptDetailVal: {
            color: '#f1f5f9',
            fontSize: '12px'
        },
        receiptMiniCopyBtn: {
            background: 'rgba(255, 255, 255, 0.08)',
            border: '1px solid rgba(255, 255, 255, 0.15)',
            color: '#cbd5e1',
            borderRadius: '4px',
            padding: '2px 6px',
            fontSize: '10px',
            cursor: 'pointer'
        },
        receiptActionGroup: {
            display: 'flex',
            flexDirection: 'column' as const,
            gap: '8px',
            marginTop: '4px'
        },
        receiptCopyAllBtn: {
            width: '100%',
            padding: '10px',
            background: 'rgba(255, 215, 0, 0.15)',
            color: '#f6d365',
            border: '1px solid rgba(255, 215, 0, 0.4)',
            borderRadius: '10px',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '13px'
        },
        receiptCloseBtn: {
            width: '100%',
            padding: '12px',
            background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
            color: '#ffffff',
            border: 'none',
            borderRadius: '10px',
            fontWeight: 700,
            cursor: 'pointer',
            fontSize: '14px',
            boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)'
        }
    };

    return (
        <div style={styles.overlay} onClick={onClose}>
            <div style={styles.modal} onClick={e => e.stopPropagation()}>
                {/* 헤더 바 부분 */}
                <div
                    style={{ ...styles.header, cursor: isDragging ? 'grabbing' : 'grab', userSelect: 'none' }}
                    className="transfer-header-handle"
                    onMouseDown={handleMouseDown}
                >
                    <h2 style={styles.title}>
                        {isTestnet
                            ? (type === 'receive'
                                ? tLocal({ ko: '🧪 Testnet 송금받기', en: '🧪 Testnet Receive', ja: '🧪 Testnet 受取', zh: '🧪 Testnet 收款' })
                                : tLocal({ ko: '🧪 Testnet P2P 송금하기', en: '🧪 Testnet P2P Transfer', ja: '🧪 Testnet P2P送金', zh: '🧪 Testnet P2P转账' }))
                            : (type === 'receive' ? p2p.receive.title : p2p.send.title)}
                    </h2>
                    {isTestnet && (
                        <div style={{
                            display: 'inline-block',
                            backgroundColor: 'rgba(168, 85, 247, 0.22)',
                            border: '1px solid rgba(192, 132, 252, 0.5)',
                            color: '#e9d5ff',
                            borderRadius: '999px',
                            padding: '3px 12px',
                            fontSize: '11px',
                            fontWeight: 700
                        }}>
                            {tLocal({
                                ko: '테스트넷 전용 (메인넷 자산 100% 분리)',
                                en: 'Testnet Only (Isolated from Mainnet)',
                                ja: 'テストネット専用 (メインネット資産と分離)',
                                zh: '仅限测试网 (与主网资产完全隔离)'
                            })}
                        </div>
                    )}
                </div>

                <div style={styles.content}>
                    {type === 'receive' ? (
                        <div style={styles.qrContainer}>
                            <QRCodeSVG
                                value={walletAddress || 'BW_WALLET_UNAVAILABLE'}
                                size={200}
                                bgColor={"#ffffff"}
                                fgColor={"#000000"}
                                level={"Q"}
                                style={styles.qrImage}
                            />
                            <div style={styles.inputGroup}>
                                <span style={styles.label}>{p2p.receive.addressLabel}</span>
                                <div style={styles.addressBox}>{walletAddress}</div>
                            </div>
                            <button style={styles.copyBtn} onClick={handleCopyAddress}>
                                {copiedField === 'WALLET_ADDRESS'
                                    ? tLocal({ ko: '✓ 주소 복사 완료', en: '✓ Address Copied', ja: '✓ コピー完了', zh: '✓ 地址已复制' })
                                    : p2p.receive.copyBtn}
                            </button>
                        </div>
                    ) : (
                        <>
                            {/* [공정 1 & 공정 3-4] 사용 가능 금액 실시간 표시 카드 */}
                            <div style={{
                                backgroundColor: isTestnet ? 'rgba(147, 51, 234, 0.16)' : 'rgba(59, 130, 246, 0.12)',
                                border: isTestnet ? '1px solid rgba(168, 85, 247, 0.45)' : '1px solid rgba(59, 130, 246, 0.35)',
                                borderRadius: '12px',
                                padding: '12px 16px',
                                marginBottom: '18px',
                                display: 'flex',
                                justifyContent: 'space-between',
                                alignItems: 'center'
                            }}>
                                <span style={{ fontSize: '13px', color: isTestnet ? '#e9d5ff' : '#93c5fd', fontWeight: 600 }}>
                                    {isTestnet
                                        ? tLocal({ ko: '테스트넷 가용 금액', en: 'Testnet Available', ja: 'テストネット残高', zh: '测试网可用余额' })
                                        : tLocal({ ko: '사용 가능 금액', en: 'Available Balance', ja: '利用可能残高', zh: '可用余额' })}
                                </span>
                                <span style={{ fontSize: '15px', color: isTestnet ? '#c084fc' : '#60a5fa', fontWeight: 800 }}>
                                    {precisionCalculator.formatForUI(availableBalance)} <span style={{ fontSize: '12px', color: isTestnet ? '#e9d5ff' : '#93c5fd' }}>{unitLabel}</span>
                                </span>
                            </div>

                            {/* [공정 5] 메인넷 보안 상태 안내 배너 (KYC 미인증 / OTP 미등록 시 즉시 안내) */}
                            {!isTestnet && (isKycVerified === false || isOTPEnabled === false) && (
                                <div style={{
                                    backgroundColor: 'rgba(239, 68, 68, 0.14)',
                                    border: '1px solid rgba(248, 113, 113, 0.45)',
                                    borderRadius: '10px',
                                    padding: '10px 12px',
                                    marginBottom: '14px',
                                    fontSize: '12px',
                                    color: '#fecaca',
                                    lineHeight: '1.5'
                                }}>
                                    🔒 {isKycVerified === false
                                        ? tLocal({
                                            ko: 'KYC 인증 승인 완료 후 메인넷 P2P 송금을 이용할 수 있습니다.',
                                            en: 'Mainnet P2P transfer unlocks after KYC approval.',
                                            ja: 'KYC承認完了後にメインネットP2P送金が利用可能になります。',
                                            zh: '通过 KYC 认证后即可使用主网 P2P 转账。'
                                        })
                                        : tLocal({
                                            ko: 'Google OTP 2단계 보안 인증 등록 후 메인넷 P2P 송금이 가능합니다.',
                                            en: 'Please enable Google OTP 2FA before sending on Mainnet.',
                                            ja: 'Google OTP 2段階認証の登録後にメインネット送金が可能です。',
                                            zh: '请先绑定 Google OTP 双重验证后再进行主网转账。'
                                        })}
                                </div>
                            )}

                            <div style={styles.inputGroup}>
                                <label style={styles.label}>{p2p.send.addressLabel}</label>
                                <input
                                    style={styles.input}
                                    placeholder={p2p.send.addressPlaceholder}
                                    value={recipientAddress}
                                    onChange={e => setRecipientAddress(e.target.value)}
                                />
                            </div>
                            <div style={styles.inputGroup}>
                                <label style={styles.label}>{p2p.send.amountLabel}</label>
                                <input
                                    style={styles.input}
                                    type="number"
                                    placeholder={p2p.send.amountPlaceholder}
                                    value={amount}
                                    onChange={e => setAmount(e.target.value)}
                                />
                                <span style={styles.feeInfo}>
                                    {p2p.send.feeLabel}: {precisionCalculator.formatForUI(fee)} {unitLabel}
                                </span>
                            </div>
                            <div style={styles.inputGroup}>
                                <label style={styles.label}>{p2p.send.otpLabel}</label>
                                <input
                                    style={styles.input}
                                    inputMode="numeric"
                                    maxLength={6}
                                    placeholder={isTestnet
                                        ? tLocal({
                                            ko: '(테스트넷 모드: OTP 입력 생략 가능)',
                                            en: '(Testnet Mode: OTP optional)',
                                            ja: '(テストネット: OTP入力省略可)',
                                            zh: '(测试网模式: 可跳过OTP输入)'
                                        })
                                        : p2p.send.otpPlaceholder}
                                    value={otpCode}
                                    onChange={e => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                />
                            </div>
                            <div style={styles.inputGroup}>
                                <label style={styles.label}>
                                    {tLocal({
                                        ko: '🔐 2차 비밀번호 (로컬 ECDSA 전자서명용)',
                                        en: '🔐 Second Password (Local ECDSA Signing)',
                                        ja: '🔐 第2パスワード (ローカル電子署名用)',
                                        zh: '🔐 二级密码 (本地ECDSA电子签名)'
                                    })}
                                </label>
                                <input
                                    style={styles.input}
                                    type="password"
                                    autoComplete="off"
                                    placeholder={tLocal({
                                        ko: '서버로 전송되지 않으며 내 기기에서만 서명합니다',
                                        en: 'Never sent to server; signed locally on device',
                                        ja: 'サーバーに送信されず端末内でのみ署名します',
                                        zh: '不会发送至服务器，仅在本机完成签名'
                                    })}
                                    value={secondPassword}
                                    onChange={e => setSecondPassword(e.target.value)}
                                />
                                <div style={{ textAlign: 'right', marginTop: '6px' }}>
                                    <span
                                        role="button"
                                        tabIndex={0}
                                        onClick={() => {
                                            setResetMnemonic('');
                                            setResetNewPw('');
                                            setResetConfirmPw('');
                                            setResetPwError('');
                                            setResetPwModalOpen(true);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                setResetMnemonic('');
                                                setResetNewPw('');
                                                setResetConfirmPw('');
                                                setResetPwError('');
                                                setResetPwModalOpen(true);
                                            }
                                        }}
                                        style={{
                                            color: '#60a5fa',
                                            fontSize: '12px',
                                            cursor: 'pointer',
                                            textDecoration: 'underline'
                                        }}
                                    >
                                        {tLocal({
                                            ko: '2차 비밀번호 재설정',
                                            en: 'Reset 2nd Password',
                                            ja: '第2パスワード再設定',
                                            zh: '重置二级密码'
                                        })}
                                    </span>
                                </div>
                            </div>
                            <div style={styles.cautionBox}>
                                <span style={styles.cautionTitle}>{p2p.send.cautionTitle}</span>
                                <p style={{ margin: 0, whiteSpace: 'pre-line', color: 'rgba(255, 255, 255, 0.7)', lineHeight: '1.4' }}>
                                    {p2p.send.cautionText}
                                </p>
                            </div>

                            <div style={{
                                fontSize: '12px',
                                color: 'rgba(255, 215, 0, 0.7)',
                                padding: '10px',
                                borderTop: '1px solid rgba(255, 215, 0, 0.1)',
                                marginTop: '10px',
                                lineHeight: '1.5'
                            }}>
                                {walletService.getSettlementGuide(currentLanguage)}
                            </div>
                        </>
                    )}

                    <div style={styles.buttonGroup}>
                        {type === 'send' && (
                            <button
                                style={{
                                    ...styles.primaryBtn,
                                    opacity: isProcessing ? 0.7 : 1,
                                    cursor: isProcessing ? 'not-allowed' : 'pointer'
                                }}
                                onClick={handleSend}
                                disabled={isProcessing}
                            >
                                {p2p.send.confirmBtn}
                            </button>
                        )}
                        <button style={styles.secondaryBtn} onClick={onClose}>
                            {type === 'send' ? p2p.send.cancelBtn : getTranslation('wallet.dashboard.footer.close')}
                        </button>
                    </div>
                </div>

                {/* 송금하기 모달 중앙에 뜨는 고급스러운 안내 모달 */}
                {alertModal.isOpen && (
                    <div style={styles.alertOverlay}>
                        <div style={styles.alertBox}>
                            <div style={{ fontSize: '40px', marginBottom: '15px' }}>⚠️</div>
                            <p style={{ fontSize: '14px', color: '#fff', fontWeight: '700', lineHeight: '1.6', marginBottom: '22px', textAlign: 'center' }}>
                                {alertModal.message}
                            </p>
                            <button
                                style={styles.alertBtn}
                                onClick={() => setAlertModal({ isOpen: false, message: '' })}
                            >
                                {tLocal({ ko: '확인', en: 'Confirm', ja: '確認', zh: '确认' })}
                            </button>
                        </div>
                    </div>
                )}

                {/* [공정 1-4 & 공정 3-4] 초고속 송금 완료 영수증 모달 */}
                {receiptModal.isOpen && receiptModal.data && (() => {
                    const r = receiptModal.data;
                    const rUnit = r.network === 'TESTNET' ? 'Test-BW' : 'BW';
                    return (
                        <div style={styles.receiptOverlay}>
                            <div style={styles.receiptBox}>
                                <div style={styles.receiptHeader}>
                                    <div style={styles.receiptSpeedBadge}>
                                        <span style={styles.livePulseDot}></span>
                                        ⚡ {r.latencySeconds}s ({r.latencyMs}ms) {tLocal({ ko: '초고속 전송 완료', en: 'Ultra-Fast Completed', ja: '超高速送金完了', zh: '超高速转账完成' })}
                                    </div>
                                    <h3 style={styles.receiptTitle}>
                                        {r.network === 'TESTNET'
                                            ? tLocal({ ko: '🧪 테스트넷 P2P 송금 완료 영수증', en: '🧪 Testnet P2P Transfer Receipt', ja: '🧪 Testnet P2P送金完了レシート', zh: '🧪 测试网 P2P转账收据' })
                                            : tLocal({ ko: '초고속 P2P 송금 완료 영수증', en: 'P2P Transfer Receipt', ja: 'P2P送金完了レシート', zh: 'P2P转账收据' })}
                                    </h3>
                                    <p style={styles.receiptSubText}>
                                        {r.network === 'TESTNET'
                                            ? tLocal({ ko: '테스트넷 원장에 등재 완료 (메인넷 실자산·금고와 100% 분리)', en: 'Recorded on Testnet ledger (100% isolated from Mainnet).', ja: 'テストネット台帳に記録完了（メインネット資産と完全分離）', zh: '已记录至测试网账本（与主网资产100%隔离）' })
                                            : tLocal({ ko: '블록체인 메인넷 원장에 즉시 등재 및 6:4 분배 완료되었습니다.', en: 'Recorded on Mainnet ledger and 6:4 fee split completed.', ja: 'メインネット台帳に記録および6:4分配が完了しました。', zh: '已记录至主网账本并完成6:4手续费分配。' })}
                                    </p>
                                </div>

                                <div style={styles.receiptAmountCard}>
                                    <span style={styles.receiptAmountLabel}>
                                        {tLocal({ ko: '전송 수량', en: 'Transferred Amount', ja: '送金数量', zh: '转账金额' })}
                                    </span>
                                    <div style={styles.receiptAmountValue}>
                                        {r.amount} <span style={{ fontSize: '15px', color: '#fbbf24' }}>{rUnit}</span>
                                    </div>
                                </div>

                                <div style={styles.receiptDetailsList}>
                                    <div style={styles.receiptDetailRow}>
                                        <span style={styles.receiptDetailKey}>
                                            {tLocal({ ko: '네트워크 수수료', en: 'Network Fee', ja: 'ネットワーク手数料', zh: '网络手续费' })}
                                        </span>
                                        <span style={{ ...styles.receiptDetailVal, color: '#fbbf24', fontWeight: 700 }}>
                                            {r.fee} {rUnit} ({tLocal({ ko: '건당 고정 / 송신자 부담', en: 'Fixed / Sender pays', ja: '固定 / 送金者負担', zh: '固定 / 发送方承担' })})
                                        </span>
                                    </div>

                                    <div style={styles.receiptDetailRow}>
                                        <span style={styles.receiptDetailKey}>
                                            {tLocal({ ko: '백서 6:4 분배 기준', en: '6:4 Fee Split', ja: '6:4 分配基準', zh: '6:4 手续费分配' })}
                                        </span>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '2px' }}>
                                            <span style={{ fontSize: '11px', color: '#60a5fa' }}>
                                                🌱 {tLocal({ ko: '생태계 조성(60%)', en: 'Ecosystem(60%)', ja: 'エコシステム(60%)', zh: '生态基金(60%)' })}: +{r.ecosystemFee} {rUnit}
                                            </span>
                                            <span style={{ fontSize: '11px', color: '#c084fc' }}>
                                                💻 {tLocal({ ko: '개발팀 운영(40%)', en: 'Development(40%)', ja: '開発運営(40%)', zh: '开发运营(40%)' })}: +{r.devFee} {rUnit}
                                            </span>
                                        </div>
                                    </div>

                                    <div style={styles.receiptDetailRow}>
                                        <span style={styles.receiptDetailKey}>
                                            {tLocal({ ko: '수신자 지갑 주소', en: 'Recipient Address', ja: '受取人アドレス', zh: '接收方地址' })}
                                        </span>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span style={{ ...styles.receiptDetailVal, fontFamily: 'monospace', color: '#38bdf8' }}>
                                                {truncateMiddle(r.recipientAddress)}
                                            </span>
                                            <button
                                                style={styles.receiptMiniCopyBtn}
                                                onClick={() => handleCopyText(r.recipientAddress, 'RECIPIENT')}
                                            >
                                                {copiedField === 'RECIPIENT' ? '✓' : tLocal({ ko: '복사', en: 'Copy', ja: 'コピー', zh: '复制' })}
                                            </button>
                                        </div>
                                    </div>

                                    <div style={styles.receiptDetailRow}>
                                        <span style={styles.receiptDetailKey}>
                                            {tLocal({ ko: '트랜잭션 해시', en: 'Transaction Hash', ja: 'トランザクションハッシュ', zh: '交易哈希' })}
                                        </span>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                            <span style={{ ...styles.receiptDetailVal, fontFamily: 'monospace', color: '#a78bfa' }}>
                                                {truncateMiddle(r.txHash)}
                                            </span>
                                            <button
                                                style={styles.receiptMiniCopyBtn}
                                                onClick={() => handleCopyText(r.txHash, 'TXHASH')}
                                            >
                                                {copiedField === 'TXHASH' ? '✓' : tLocal({ ko: '복사', en: 'Copy', ja: 'コピー', zh: '复制' })}
                                            </button>
                                        </div>
                                    </div>

                                    <div style={styles.receiptDetailRow}>
                                        <span style={styles.receiptDetailKey}>
                                            {tLocal({ ko: '처리 속도 실측', en: 'Measured Speed', ja: '処理速度実測', zh: '处理速度实测' })}
                                        </span>
                                        <span style={{ ...styles.receiptDetailVal, color: '#34d399', fontWeight: 700 }}>
                                            {r.latencyMs}ms ({tLocal({ ko: '서버', en: 'Server', ja: 'サーバー', zh: '服务器' })} {r.serverTimeMs}ms)
                                        </span>
                                    </div>
                                </div>

                                <div style={styles.receiptActionGroup}>
                                    <button
                                        style={styles.receiptCopyAllBtn}
                                        onClick={() => copyFullReceipt(r)}
                                    >
                                        {copiedField === 'FULL_RECEIPT'
                                            ? tLocal({ ko: '✓ 영수증 복사 완료!', en: '✓ Receipt Copied!', ja: '✓ レシートコピー完了！', zh: '✓ 收据已复制！' })
                                            : tLocal({ ko: '📋 영수증 전체 복사', en: '📋 Copy Full Receipt', ja: '📋 レシート全体コピー', zh: '📋 复制完整收据' })}
                                    </button>
                                    <button
                                        style={styles.receiptCloseBtn}
                                        onClick={() => {
                                            setReceiptModal({ isOpen: false, data: null });
                                            onClose();
                                        }}
                                    >
                                        {tLocal({ ko: '확인 및 닫기', en: 'Confirm & Close', ja: '確認して閉じる', zh: '确认并关闭' })}
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })()}

                {/* [공정 1-1-20261216] 송금하기 → '2차 비밀번호 재설정' 클릭 시 열리는 24단어 인증 재발급 모달 */}
                {resetPwModalOpen && (() => {
                    const strength = validateSecondPasswordStrength(resetNewPw);
                    const matches = resetNewPw.length > 0 && resetNewPw === resetConfirmPw;
                    const handleSubmitReset = async () => {
                        setResetPwError('');
                        if (!strength.valid) {
                            setResetPwError(tLocal({
                                ko: '새 2차 비밀번호는 8자 이상이며 영문 대문자·소문자·숫자·특수문자를 모두 포함해야 합니다.',
                                en: 'New password must be 8+ chars with upper/lower/number/special.',
                                ja: '新パスワードは8文字以上で大小英字・数字・記号が必須です。',
                                zh: '新密码需8位以上并包含大小写字母、数字和特殊字符。'
                            }));
                            return;
                        }
                        if (!matches) {
                            setResetPwError(tLocal({
                                ko: '새 2차 비밀번호와 확인 입력이 일치하지 않습니다.',
                                en: 'Passwords do not match.',
                                ja: 'パスワードが一致しません。',
                                zh: '两次输入的密码不一致。'
                            }));
                            return;
                        }
                        setResetPwLoading(true);
                        try {
                            const res = await walletService.resetSecondPasswordWithMnemonic(resetMnemonic, resetNewPw);
                            if (res.walletAddress.toLowerCase() !== walletAddress.trim().toLowerCase()) {
                                setResetPwError(tLocal({
                                    ko: '입력한 24단어 시드 구문이 현재 로그인된 지갑과 일치하지 않습니다.',
                                    en: 'The 24-word phrase does not match the current wallet.',
                                    ja: '入力した24単語が現在のウォレットと一致しません。',
                                    zh: '输入的24词助记词与当前钱包不匹配。'
                                }));
                                return;
                            }
                            setSecondPassword('');
                            setResetMnemonic('');
                            setResetNewPw('');
                            setResetConfirmPw('');
                            setResetPwModalOpen(false);
                            setAlertModal({
                                isOpen: true,
                                message: tLocal({
                                    ko: '✅ 2차 비밀번호가 안전하게 재발급되었습니다. 새 2차 비밀번호로 송금을 진행해 주세요.',
                                    en: '✅ Second password reset complete. Please use your new password to send.',
                                    ja: '✅ 第2パスワードが再発行されました。新しいパスワードで送金してください。',
                                    zh: '✅ 二级密码重置成功，请使用新密码进行转账。'
                                })
                            });
                        } catch (err: any) {
                            setResetPwError(err?.message || '2차 비밀번호 재발급에 실패했습니다.');
                        } finally {
                            setResetPwLoading(false);
                        }
                    };

                    return (
                        <div style={{
                            position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                            backgroundColor: 'rgba(2, 6, 23, 0.85)',
                            backdropFilter: 'blur(8px)',
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            zIndex: 10600, padding: '16px'
                        }}>
                            <div style={{
                                width: '100%', maxWidth: '420px',
                                backgroundColor: '#1e293b',
                                border: '1px solid rgba(148, 163, 184, 0.25)',
                                borderRadius: '18px', padding: '22px',
                                color: '#f8fafc', boxShadow: '0 25px 50px rgba(0,0,0,0.6)'
                            }}>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                                    <h3 style={{ margin: 0, fontSize: '18px', fontWeight: 800, color: '#38bdf8' }}>
                                        🔑 {tLocal({ ko: '2차 비밀번호 재발급 (24단어 인증)', en: 'Reset 2nd Password (24-Word Auth)', ja: '第2パスワード再発行（24単語認証）', zh: '重置二级密码（24词助记词验证）' })}
                                    </h3>
                                    <button
                                        type="button"
                                        onClick={() => setResetPwModalOpen(false)}
                                        style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '20px', cursor: 'pointer' }}
                                    >×</button>
                                </div>
                                <p style={{ fontSize: '12.5px', color: '#cbd5e1', lineHeight: 1.5, marginBottom: '10px' }}>
                                    {tLocal({
                                        ko: '24단어 비밀 복구 문구로 본인 소유를 증명한 뒤 새 2차 비밀번호를 재발급합니다. (니모닉은 서버로 전송되지 않습니다)',
                                        en: 'Verify wallet ownership with your 24-word recovery phrase to set a new second password.',
                                        ja: '24単語のフレーズで本人所有を証明し、新しい第2パスワードを再発行します。',
                                        zh: '使用24词助记词验证所有权后重新设置二级密码（助记词不会发送至服务器）。'
                                    })}
                                </p>
                                <div style={{
                                    padding: '9px 12px',
                                    borderRadius: '8px',
                                    backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                    border: '1px solid rgba(16, 185, 129, 0.35)',
                                    color: '#a7f3d0',
                                    fontSize: '11.5px',
                                    lineHeight: 1.5,
                                    marginBottom: '12px'
                                }}>
                                    🛡️ {tLocal({
                                        ko: '2차 비밀번호를 재발급하더라도 지갑 주소(BW...)·24단어 니모닉 및 이미 적용된 양자내성(HYBRID) 이중 보안 설정은 그대로 유지·보호됩니다.',
                                        en: 'Resetting your second password keeps your wallet address (BW...), 24-word recovery phrase, and any active post-quantum (HYBRID) dual-signature protection intact.',
                                        ja: '第2パスワードを再発行しても、ウォレットアドレス(BW...)・24単語リカバリーフレーズおよび適用済みの耐量子(HYBRID)二重セキュリティ設定はそのまま維持・保護されます。',
                                        zh: '重置二级密码后，您的钱包地址(BW...)、24词助记词及已启用的后量子(HYBRID)双重安全设置将保持不变并持续受保护。'
                                    })}
                                </div>
                                <textarea
                                    rows={3}
                                    value={resetMnemonic}
                                    onChange={(e) => setResetMnemonic(e.target.value)}
                                    placeholder={tLocal({
                                        ko: '여기에 24단어 시드 구문을 입력하세요...',
                                        en: 'Enter your 24-word recovery phrase...',
                                        ja: '24単語のリカバリーフレーズを入力...',
                                        zh: '请输入24词助记词...'
                                    })}
                                    style={{ ...styles.input, resize: 'none', marginBottom: '10px', fontFamily: 'inherit' }}
                                />
                                <input
                                    type="password"
                                    value={resetNewPw}
                                    onChange={(e) => setResetNewPw(e.target.value)}
                                    placeholder={tLocal({
                                        ko: '새 2차 비밀번호 (8자 이상 · 대/소문자 · 숫자 · 특수문자)',
                                        en: 'New 2nd password (8+ chars, upper/lower/number/special)',
                                        ja: '新第2パスワード（8文字以上・大小英字・数字・記号）',
                                        zh: '新二级密码（8位以上・大小写・数字・特殊字符）'
                                    })}
                                    style={{ ...styles.input, marginBottom: '8px' }}
                                />
                                <input
                                    type="password"
                                    value={resetConfirmPw}
                                    onChange={(e) => setResetConfirmPw(e.target.value)}
                                    placeholder={tLocal({
                                        ko: '새 2차 비밀번호 확인',
                                        en: 'Confirm new second password',
                                        ja: '新第2パスワード確認',
                                        zh: '确认新二级密码'
                                    })}
                                    style={{ ...styles.input, marginBottom: '10px' }}
                                />
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 10px', fontSize: '11.5px', marginBottom: '12px' }}>
                                    <span style={{ color: strength.minLength ? '#34d399' : '#94a3b8' }}>{strength.minLength ? '✅' : '○'} {tLocal({ ko: '8자 이상', en: '8+ chars', ja: '8文字以上', zh: '8位以上' })}</span>
                                    <span style={{ color: strength.hasUpper ? '#34d399' : '#94a3b8' }}>{strength.hasUpper ? '✅' : '○'} {tLocal({ ko: '대문자 포함', en: 'Uppercase', ja: '大文字', zh: '大写字母' })}</span>
                                    <span style={{ color: strength.hasLower ? '#34d399' : '#94a3b8' }}>{strength.hasLower ? '✅' : '○'} {tLocal({ ko: '소문자 포함', en: 'Lowercase', ja: '小文字', zh: '小写字母' })}</span>
                                    <span style={{ color: strength.hasNumber ? '#34d399' : '#94a3b8' }}>{strength.hasNumber ? '✅' : '○'} {tLocal({ ko: '숫자 포함', en: 'Number', ja: '数字', zh: '数字' })}</span>
                                    <span style={{ color: strength.hasSpecial ? '#34d399' : '#94a3b8' }}>{strength.hasSpecial ? '✅' : '○'} {tLocal({ ko: '특수문자 포함', en: 'Special char', ja: '記号', zh: '特殊字符' })}</span>
                                    <span style={{ color: matches ? '#34d399' : '#94a3b8' }}>{matches ? '✅' : '○'} {tLocal({ ko: '비밀번호 일치', en: 'Match', ja: '一致', zh: '一致' })}</span>
                                </div>
                                {resetPwError && (
                                    <p style={{ color: '#f87171', fontSize: '12.5px', fontWeight: 600, marginBottom: '10px' }}>⚠️ {resetPwError}</p>
                                )}
                                <div style={{ display: 'flex', gap: '10px' }}>
                                    <button
                                        type="button"
                                        onClick={() => setResetPwModalOpen(false)}
                                        style={{ flex: 1, padding: '11px', borderRadius: '10px', border: 'none', backgroundColor: '#475569', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                                    >
                                        {tLocal({ ko: '취소', en: 'Cancel', ja: 'キャンセル', zh: '取消' })}
                                    </button>
                                    <button
                                        type="button"
                                        disabled={resetPwLoading || !strength.valid || !matches}
                                        onClick={handleSubmitReset}
                                        style={{
                                            flex: 1, padding: '11px', borderRadius: '10px', border: 'none',
                                            background: (!resetPwLoading && strength.valid && matches) ? 'linear-gradient(135deg, #3b82f6, #6366f1)' : '#334155',
                                            color: '#fff', fontWeight: 700,
                                            cursor: (!resetPwLoading && strength.valid && matches) ? 'pointer' : 'not-allowed'
                                        }}
                                    >
                                        {resetPwLoading ? '...' : tLocal({ ko: '2차 비번 재발급', en: 'Reset Password', ja: '再発行', zh: '确认重置' })}
                                    </button>
                                </div>
                            </div>
                        </div>
                    );
                })()}
            </div>
        </div>
    );
};

export default TransferModal;