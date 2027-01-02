import React, { useState, useEffect } from 'react';
import './CreateWalletModal.css';
import { walletService, validateSecondPasswordStrength } from '../../services/BlockchainService/WalletService';
import { LanguageManager } from '@/utils/LanguageManager/LanguageManager';

interface CreateWalletModalProps {
    isOpen: boolean;
    onClose: () => void;
    onComplete?: (address?: string) => void;
    currentLanguage?: string;
}

const CreateWalletModal: React.FC<CreateWalletModalProps> = ({ isOpen, onClose, onComplete, currentLanguage = 'ko' }) => {
    const languageManager = new LanguageManager();
    const [referralCode, setReferralCode] = useState('');
    const [isGuideVisible, setIsGuideVisible] = useState(false);
    const [step, setStep] = useState<'intro' | 'seed_display' | 'seed_verification' | 'second_password'>('intro');
    const [verificationInputs, setVerificationInputs] = useState<{ [key: number]: string }>({});
    const [targetIndices, setTargetIndices] = useState<number[]>([]);
    const [seedPhrase, setSeedPhrase] = useState<string[]>([]);
    const [secondPassword, setSecondPassword] = useState('');
    const [confirmSecondPassword, setConfirmSecondPassword] = useState('');
    const [secondPwError, setSecondPwError] = useState('');
    const [isLoading, setIsLoading] = useState(false);

    const langKey = (['ko', 'en', 'ja', 'zh'].includes(currentLanguage) ? currentLanguage : 'ko') as 'ko' | 'en' | 'ja' | 'zh';
    const pwText = (map: Record<'ko' | 'en' | 'ja' | 'zh', string>) => map[langKey];
    const pwStrength = validateSecondPasswordStrength(secondPassword);
    const passwordsMatch = secondPassword.length > 0 && secondPassword === confirmSecondPassword;

    useEffect(() => {
        if (currentLanguage) {
            languageManager.setLanguage(currentLanguage);
        }
    }, [currentLanguage]);

    const t = (key: string) => languageManager.getTranslation(key, currentLanguage);

    if (!isOpen) return null;

    const handleMouseEnter = () => setIsGuideVisible(true);
    const handleMouseLeave = () => setIsGuideVisible(false);

    const handleStartCreation = () => {
        // 24단어 랜덤 생성
        const newMnemonic = walletService.generateMnemonic();
        setSeedPhrase(newMnemonic);

        // 검증용 인덱스 4개 생성
        const indices = walletService.generateVerificationIndices();
        setTargetIndices(indices);

        const initialInputs: { [key: number]: string } = {};
        indices.forEach((idx: number) => {
            initialInputs[idx] = '';
        });
        setVerificationInputs(initialInputs);
        setStep('seed_display');
    };

    const handleCopySeed = () => {
        const text = seedPhrase.join(' ');
        navigator.clipboard.writeText(text).then(() => {
            alert(t('wallet.copySuccess'));
        });
    };

    const handleNextStep = () => {
        setStep('seed_verification');
    };

    const handleVerificationInputChange = (index: number, value: string) => {
        setVerificationInputs(prev => ({
            ...prev,
            [index]: value
        }));
    };

    const handleCompleteVerification = () => {
        if (isLoading) return;

        const isCorrect = targetIndices.every(index => {
            const inputWord = verificationInputs[index]?.trim().toLowerCase() || '';
            const targetWord = seedPhrase[index - 1]?.toLowerCase() || '';
            return inputWord === targetWord && targetWord !== '';
        });

        if (isCorrect) {
            setSecondPassword('');
            setConfirmSecondPassword('');
            setSecondPwError('');
            setStep('second_password');
        } else {
            alert(t('wallet.verifyFail'));
        }
    };

    const handleCreateWithSecondPassword = () => {
        if (isLoading) return;
        setSecondPwError('');
        if (!pwStrength.valid) {
            setSecondPwError(pwText({
                ko: '8자 이상, 영문 대문자·소문자·숫자·특수문자를 모두 포함해야 합니다. (공백 불가)',
                en: 'Must be at least 8 characters with uppercase, lowercase, number, and special character (no spaces).',
                ja: '8文字以上で、英大文字・小文字・数字・特殊文字をすべて含めてください（空白不可）。',
                zh: '需不少于8位，并包含大写字母、小写字母、数字和特殊字符（不可含空格）。'
            }));
            return;
        }
        if (!passwordsMatch) {
            setSecondPwError(pwText({
                ko: '2차 비밀번호와 확인 입력이 일치하지 않습니다.',
                en: 'Second passwords do not match.',
                ja: '第2パスワードが一致しません。',
                zh: '两次输入的二级密码不一致。'
            }));
            return;
        }

        setIsLoading(true);
        const chosenPassword = secondPassword;
        walletService.createWallet(seedPhrase, chosenPassword, referralCode)
            .then((walletData) => {
                alert(t('wallet.createSuccess'));
                if (onComplete) onComplete(walletData.address);
            })
            .catch((err: any) => {
                console.error('Wallet creation failed:', err);
                setSecondPwError(err?.message || 'Wallet creation failed.');
            })
            .finally(() => {
                setSecondPassword('');
                setConfirmSecondPassword('');
                setIsLoading(false);
            });
    };

    return (
        <div className="create-wallet-modal-overlay">
            <div className={`create-wallet-modal ${step !== 'intro' ? 'wide' : ''}`}>
                <div className="modal-header">
                    <div className="header-title-group">
                        {step === 'intro' ? (
                            <>
                                <span className="money-bag-icon">💰</span>
                                <h2 className="modal-title">{t('wallet.createTitle')}</h2>
                            </>
                        ) : (
                            <>
                                <span className="blue-wallet-icon">👛</span>
                                <div className="header-text-group">
                                    <h2 className="modal-title">
                                        {step === 'seed_display'
                                            ? t('wallet.createSubtitle')
                                            : step === 'seed_verification'
                                                ? t('wallet.verificationTitle')
                                                : pwText({
                                                    ko: '2차 비밀번호 필수 설정',
                                                    en: 'Set Second Password',
                                                    ja: '第2パスワード必須設定',
                                                    zh: '设置二级密码'
                                                })}
                                    </h2>
                                    <span className="header-subtitle">{t('wallet.createDesc')}</span>
                                </div>
                            </>
                        )}
                    </div>
                    <button className="close-button" onClick={onClose}>×</button>
                </div>

                <div className="modal-body">
                    {step === 'intro' ? (
                        <>
                            <h3 className="body-title">{t('wallet.introTitle')}</h3>
                            <div className="referral-guide-container">
                                <button className="referral-guide-btn" onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
                                    {t('wallet.referralGuideBtn')}
                                </button>
                                {isGuideVisible && (
                                    <div className="referral-guide-tooltip">
                                        <p>{t('wallet.referralGuideTooltip')}</p>
                                    </div>
                                )}
                            </div>
                            <p className="body-description">{t('wallet.introDesc')}</p>
                            <div className="input-section">
                                <label className="input-label">{t('wallet.referralInputLabel')}</label>
                                <input
                                    type="text"
                                    className="referral-input"
                                    placeholder={t('wallet.referralInputPlaceholder')}
                                    value={referralCode}
                                    onChange={(e) => setReferralCode(e.target.value)}
                                />
                            </div>
                            <button className="create-start-btn" onClick={handleStartCreation}>
                                <span className="btn-icon">💰</span>
                                {t('wallet.createStartBtn')}
                            </button>
                        </>
                    ) : step === 'seed_display' ? (
                        <div className="seed-display-container">
                            <div className="green-key-icon">🗝️</div>
                            <h3 className="body-title">{t('wallet.seedDisplayTitle')}</h3>
                            <p className="body-description small">{t('wallet.seedDisplayDesc')}</p>
                            <div className="seed-grid">
                                {seedPhrase.map((word, idx) => (
                                    <div key={idx} className="seed-item">
                                        <span className="seed-number">{idx + 1}</span>
                                        <span className="seed-word">{word}</span>
                                    </div>
                                ))}
                            </div>
                            <div className="seed-actions">
                                <button className="copy-btn" onClick={handleCopySeed}>{t('wallet.copySeedBtn')}</button>
                                <button className="next-step-btn" onClick={handleNextStep}>{t('wallet.nextStepBtn')}</button>
                            </div>
                        </div>
                    ) : step === 'seed_verification' ? (
                        <div className="seed-display-container">
                            <div className="green-key-icon">🗝️</div>
                            <h3 className="body-title">{t('wallet.verificationTitle')}</h3>
                            <p className="body-description small">{t('wallet.verificationDesc')}</p>
                            <div className="verification-container">
                                {targetIndices.map((index) => (
                                    <div key={index} className="verification-input-group">
                                        <label className="verification-label">{index}{t('wallet.wordLabel')}</label>
                                        <input
                                            type="text"
                                            className="verification-input"
                                            value={verificationInputs[index]}
                                            onChange={(e) => handleVerificationInputChange(index, e.target.value)}
                                        />
                                    </div>
                                ))}
                            </div>
                            <div className="seed-actions">
                                <button className="complete-btn" onClick={handleCompleteVerification} disabled={isLoading}>
                                    {pwText({ ko: '다음 (2차 비밀번호 설정) →', en: 'Next (Set Second Password) →', ja: '次へ（第2パスワード設定）→', zh: '下一步（设置二级密码）→' })}
                                </button>
                            </div>
                        </div>
                    ) : (
                        <div className="seed-display-container" style={{ maxWidth: '520px', margin: '0 auto', textAlign: 'left' }}>
                            <div style={{
                                padding: '12px 14px',
                                borderRadius: '10px',
                                backgroundColor: 'rgba(245, 158, 11, 0.14)',
                                border: '1px solid rgba(245, 158, 11, 0.45)',
                                color: '#FDE68A',
                                fontSize: '12.5px',
                                lineHeight: 1.5,
                                marginBottom: '16px'
                            }}>
                                ⚠️ {pwText({
                                    ko: '2차 비밀번호는 메인넷·테스트넷 송금 전자서명 및 지갑 로그인 시 필수 사용됩니다. 분실 시 24단어 비밀 복구 문구 인증을 통해서만 재발급 가능하므로 24단어를 반드시 안전 보관하세요.',
                                    en: 'Your second password is required for wallet login and transaction signing. If forgotten, it can ONLY be reset by verifying your 24-word recovery phrase.',
                                    ja: '第2パスワードは送金署名とログインに必須です。紛失時は24単語のリカバリーフレーズ認証でのみ再発行できます。',
                                    zh: '二级密码用于钱包登录与交易签名。如遗忘，仅可通过验证24词助记词重新设置，请妥善保管助记词。'
                                })}
                            </div>

                            <div style={{
                                padding: '10px 14px',
                                borderRadius: '10px',
                                backgroundColor: 'rgba(16, 185, 129, 0.12)',
                                border: '1px solid rgba(16, 185, 129, 0.4)',
                                color: '#A7F3D0',
                                fontSize: '12px',
                                lineHeight: 1.5,
                                marginBottom: '16px'
                            }}>
                                🛡️ {pwText({
                                    ko: "BitWishNetwork의 신규 HYBRID 지갑은 기존 서명(ECDSA) + 양자내성 서명(ML-DSA-65) 이중 보안으로 보호됩니다. (기존 구형 지갑은 '나의 지갑 → 설정' 탭에서 언제든 업그레이드 가능)",
                                    en: "New HYBRID wallets on BitWishNetwork are protected by dual signatures: classic ECDSA + post-quantum ML-DSA-65. (Legacy wallets can upgrade anytime in 'My Wallet → Settings'.)",
                                    ja: "BitWishNetworkの新規HYBRIDウォレットは、従来署名(ECDSA) + 耐量子署名(ML-DSA-65)の二重セキュリティで保護されます。（旧型ウォレットは「マイウォレット → 設定」タブからいつでもアップグレード可能）",
                                    zh: "BitWishNetwork的新建HYBRID钱包受传统签名(ECDSA) + 后量子签名(ML-DSA-65)双重安全保护。（旧版钱包可随时在“我的钱包 → 设置”选项卡中升级）"
                                })}
                            </div>

                            <div style={{ marginBottom: '12px' }}>
                                <label className="input-label" style={{ display: 'block', marginBottom: '6px' }}>
                                    {pwText({ ko: '2차 비밀번호 (8자 이상 · 대/소문자 · 숫자 · 특수문자 혼합)', en: 'Second Password (8+ chars, upper/lower/number/special)', ja: '第2パスワード（8文字以上・大/小文字・数字・記号）', zh: '二级密码（8位以上・大小写・数字・特殊字符）' })}
                                </label>
                                <input
                                    type="password"
                                    className="referral-input"
                                    autoComplete="new-password"
                                    value={secondPassword}
                                    onChange={(e) => setSecondPassword(e.target.value)}
                                    placeholder="••••••••"
                                />
                            </div>

                            <div style={{ marginBottom: '12px' }}>
                                <label className="input-label" style={{ display: 'block', marginBottom: '6px' }}>
                                    {pwText({ ko: '2차 비밀번호 확인', en: 'Confirm Second Password', ja: '第2パスワード確認', zh: '确认二级密码' })}
                                </label>
                                <input
                                    type="password"
                                    className="referral-input"
                                    autoComplete="new-password"
                                    value={confirmSecondPassword}
                                    onChange={(e) => setConfirmSecondPassword(e.target.value)}
                                    placeholder="••••••••"
                                />
                            </div>

                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px 12px', fontSize: '12px', marginBottom: '14px', padding: '10px 12px', borderRadius: '8px', background: 'rgba(15, 23, 42, 0.65)' }}>
                                <span style={{ color: pwStrength.minLength ? '#34D399' : '#94A3B8' }}>{pwStrength.minLength ? '✅' : '○'} {pwText({ ko: '8자 이상', en: '8+ characters', ja: '8文字以上', zh: '8位以上' })}</span>
                                <span style={{ color: pwStrength.hasUpper ? '#34D399' : '#94A3B8' }}>{pwStrength.hasUpper ? '✅' : '○'} {pwText({ ko: '영문 대문자 포함', en: 'Uppercase (A-Z)', ja: '英大文字含む', zh: '包含大写字母' })}</span>
                                <span style={{ color: pwStrength.hasLower ? '#34D399' : '#94A3B8' }}>{pwStrength.hasLower ? '✅' : '○'} {pwText({ ko: '영문 소문자 포함', en: 'Lowercase (a-z)', ja: '英小文字含む', zh: '包含小写字母' })}</span>
                                <span style={{ color: pwStrength.hasNumber ? '#34D399' : '#94A3B8' }}>{pwStrength.hasNumber ? '✅' : '○'} {pwText({ ko: '숫자 포함', en: 'Number (0-9)', ja: '数字含む', zh: '包含数字' })}</span>
                                <span style={{ color: pwStrength.hasSpecial ? '#34D399' : '#94A3B8' }}>{pwStrength.hasSpecial ? '✅' : '○'} {pwText({ ko: '특수문자 포함', en: 'Special char', ja: '特殊文字含む', zh: '包含特殊字符' })}</span>
                                <span style={{ color: passwordsMatch ? '#34D399' : '#94A3B8' }}>{passwordsMatch ? '✅' : '○'} {pwText({ ko: '비밀번호 일치', en: 'Passwords match', ja: 'パスワード一致', zh: '两次输入一致' })}</span>
                            </div>

                            {secondPwError && (
                                <p style={{ color: '#F87171', fontSize: '12.5px', marginBottom: '10px', fontWeight: 600 }}>⚠️ {secondPwError}</p>
                            )}

                            <div className="seed-actions">
                                <button
                                    className="complete-btn"
                                    onClick={handleCreateWithSecondPassword}
                                    disabled={isLoading || !pwStrength.valid || !passwordsMatch}
                                >
                                    {isLoading ? 'Processing...' : t('wallet.completeBtn')}
                                </button>
                            </div>
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
};

export default CreateWalletModal;
