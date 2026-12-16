import React, { useState } from 'react';
import { walletService, validateSecondPasswordStrength } from '../../services/BlockchainService/WalletService';
import { LanguageManager } from '../../utils/LanguageManager/LanguageManager';
import './WalletAuthModal.css';

interface WalletAuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    currentLanguage?: string;
}

const WalletAuthModal: React.FC<WalletAuthModalProps> = ({ isOpen, onClose, onSuccess, currentLanguage = 'ko' }) => {
    const [mode, setMode] = useState<'login' | 'reset'>('login');
    const [mnemonic, setMnemonic] = useState('');
    const [secondPassword, setSecondPassword] = useState('');
    const [newSecondPassword, setNewSecondPassword] = useState('');
    const [confirmNewPassword, setConfirmNewPassword] = useState('');
    const [error, setError] = useState('');
    const [successMsg, setSuccessMsg] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);
    const [languageManager] = useState(() => new LanguageManager());

    if (!isOpen) return null;

    const t = (key: string) => languageManager.getTranslation(key, currentLanguage);
    const langKey = (['ko', 'en', 'ja', 'zh'].includes(currentLanguage) ? currentLanguage : 'ko') as 'ko' | 'en' | 'ja' | 'zh';
    const wt = (map: Record<'ko' | 'en' | 'ja' | 'zh', string>) => map[langKey];
    const resetStrength = validateSecondPasswordStrength(newSecondPassword);
    const resetMatches = newSecondPassword.length > 0 && newSecondPassword === confirmNewPassword;

    const handleLogin = async () => {
        setError('');
        setSuccessMsg('');
        if (!mnemonic.trim()) {
            setError(t('walletAuth.error'));
            return;
        }

        const normalizedMnemonic = mnemonic.trim().split(/\s+/).join(' ');
        if (normalizedMnemonic.split(' ').length !== 24 || !walletService.verifyWalletAccess(normalizedMnemonic)) {
            setError(t('walletAuth.error'));
            return;
        }

        if (!secondPassword.trim()) {
            setError(wt({
                ko: '2차 비밀번호를 입력해 주세요.',
                en: 'Please enter your second password.',
                ja: '第2パスワードを入力してください。',
                zh: '请输入二级密码。'
            }));
            return;
        }

        setIsProcessing(true);
        try {
            const restored = await walletService.restoreWallet(normalizedMnemonic, secondPassword);
            if (restored) {
                setMnemonic('');
                setSecondPassword('');
                onSuccess();
            } else {
                setError(t('walletAuth.recoveryFailed'));
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setIsProcessing(false);
        }
    };

    const handleResetSecondPassword = async () => {
        setError('');
        setSuccessMsg('');
        const normalizedMnemonic = mnemonic.trim().split(/\s+/).join(' ');
        if (normalizedMnemonic.split(' ').length !== 24 || !walletService.verifyWalletAccess(normalizedMnemonic)) {
            setError(wt({
                ko: '유효한 24단어 비밀 복구 문구를 정확히 입력해 주세요.',
                en: 'Please enter a valid 24-word recovery phrase.',
                ja: '有効な24単語のリカバリーフレーズを正確に入力してください。',
                zh: '请准确输入有效的24词助记词。'
            }));
            return;
        }
        if (!resetStrength.valid) {
            setError(wt({
                ko: '새 2차 비밀번호는 8자 이상이며 영문 대문자·소문자·숫자·특수문자를 모두 포함해야 합니다.',
                en: 'New password must be 8+ chars with uppercase, lowercase, number, and special char.',
                ja: '新パスワードは8文字以上で、大小英字・数字・記号を含める必要があります。',
                zh: '新二级密码需8位以上并包含大小写字母、数字和特殊字符。'
            }));
            return;
        }
        if (!resetMatches) {
            setError(wt({
                ko: '새 2차 비밀번호와 확인 입력이 일치하지 않습니다.',
                en: 'New passwords do not match.',
                ja: '新第2パスワードが一致しません。',
                zh: '两次输入的新二级密码不一致。'
            }));
            return;
        }

        setIsProcessing(true);
        try {
            const result = await walletService.resetSecondPasswordWithMnemonic(normalizedMnemonic, newSecondPassword);
            if (result.restored) {
                setSuccessMsg(wt({
                    ko: '✅ 2차 비밀번호가 안전하게 재발급되었으며 지갑 인증이 완료되었습니다.',
                    en: '✅ Second password has been reset and wallet authenticated.',
                    ja: '✅ 第2パスワードが再発行され、認証が完了しました。',
                    zh: '✅ 二级密码已重新设置并完成钱包认证。'
                }));
                setMnemonic('');
                setNewSecondPassword('');
                setConfirmNewPassword('');
                onSuccess();
            }
        } catch (e) {
            setError(e instanceof Error ? e.message : String(e));
        } finally {
            setIsProcessing(false);
        }
    };

    return (
        <div className="wallet-auth-modal-overlay">
            <div className="wallet-auth-modal-content">
                <div className="wallet-auth-modal-header">
                    <h2>
                        {mode === 'login'
                            ? t('walletAuth.title')
                            : wt({
                                ko: '🔑 2차 비밀번호 재발급 (24단어 인증)',
                                en: '🔑 Reset Second Password (24-Word Auth)',
                                ja: '🔑 第2パスワード再発行（24単語認証）',
                                zh: '🔑 重置二级密码（24词助记词验证）'
                            })}
                    </h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                <div className="wallet-auth-modal-body">
                    <p className="auth-description">
                        {mode === 'login'
                            ? t('walletAuth.desc')
                            : wt({
                                ko: '24단어 비밀 복구 문구로 본인 소유를 증명한 뒤 새 2차 비밀번호를 재발급합니다. (니모닉은 서버로 전송되지 않습니다)',
                                en: 'Verify ownership with your 24-word recovery phrase to set a new second password.',
                                ja: '24単語のフレーズで本人所有を証明し、新しい第2パスワードを再発行します。',
                                zh: '使用24词助记词验证所有权后即可重置二级密码（助记词不会发送至服务器）。'
                            })}
                    </p>

                    <div className="input-group">
                        <textarea
                            className="auth-textarea"
                            placeholder={t('walletAuth.placeholder')}
                            value={mnemonic}
                            onChange={(e) => setMnemonic(e.target.value)}
                            rows={3}
                        />
                    </div>

                    {mode === 'login' ? (
                        <>
                            <div className="input-group" style={{ marginTop: '10px' }}>
                                <input
                                    type="password"
                                    className="auth-textarea"
                                    style={{ minHeight: '44px', height: '44px', padding: '10px 14px', resize: 'none' }}
                                    placeholder={wt({
                                        ko: '2차 비밀번호를 입력하세요',
                                        en: 'Enter your second password',
                                        ja: '第2パスワードを入力してください',
                                        zh: '请输入二级密码'
                                    })}
                                    value={secondPassword}
                                    onChange={(e) => setSecondPassword(e.target.value)}
                                />
                            </div>
                            <div style={{ textAlign: 'right', marginTop: '6px' }}>
                                <button
                                    type="button"
                                    onClick={() => {
                                        setError('');
                                        setSuccessMsg('');
                                        setMode('reset');
                                    }}
                                    style={{
                                        background: 'none',
                                        border: 'none',
                                        color: '#60A5FA',
                                        fontSize: '12.5px',
                                        cursor: 'pointer',
                                        textDecoration: 'underline',
                                        padding: 0
                                    }}
                                >
                                    {wt({
                                        ko: '🔑 2차 비밀번호 분실 / 24단어로 재설정',
                                        en: '🔑 Forgot second password? Reset with 24-word phrase',
                                        ja: '🔑 第2パスワード紛失・24単語で再設定',
                                        zh: '🔑 忘记二级密码？使用24词助记词重置'
                                    })}
                                </button>
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="input-group" style={{ marginTop: '10px' }}>
                                <input
                                    type="password"
                                    className="auth-textarea"
                                    style={{ minHeight: '42px', height: '42px', padding: '10px 14px', resize: 'none' }}
                                    placeholder={wt({
                                        ko: '새 2차 비밀번호 (8자 이상 · 대/소문자 · 숫자 · 특수문자)',
                                        en: 'New 2nd password (8+ chars, upper/lower/number/special)',
                                        ja: '新第2パスワード（8文字以上・大小英字・数字・記号）',
                                        zh: '新二级密码（8位以上・大小写・数字・特殊字符）'
                                    })}
                                    value={newSecondPassword}
                                    onChange={(e) => setNewSecondPassword(e.target.value)}
                                />
                            </div>
                            <div className="input-group" style={{ marginTop: '8px' }}>
                                <input
                                    type="password"
                                    className="auth-textarea"
                                    style={{ minHeight: '42px', height: '42px', padding: '10px 14px', resize: 'none' }}
                                    placeholder={wt({
                                        ko: '새 2차 비밀번호 확인',
                                        en: 'Confirm new second password',
                                        ja: '新第2パスワード確認',
                                        zh: '确认新二级密码'
                                    })}
                                    value={confirmNewPassword}
                                    onChange={(e) => setConfirmNewPassword(e.target.value)}
                                />
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 10px', fontSize: '11.5px', marginTop: '8px', color: '#94A3B8' }}>
                                <span style={{ color: resetStrength.minLength ? '#34D399' : '#94A3B8' }}>{resetStrength.minLength ? '✅' : '○'} {wt({ ko: '8자 이상', en: '8+ chars', ja: '8文字以上', zh: '8位以上' })}</span>
                                <span style={{ color: resetStrength.hasUpper ? '#34D399' : '#94A3B8' }}>{resetStrength.hasUpper ? '✅' : '○'} {wt({ ko: '대문자 포함', en: 'Uppercase', ja: '大文字', zh: '大写字母' })}</span>
                                <span style={{ color: resetStrength.hasLower ? '#34D399' : '#94A3B8' }}>{resetStrength.hasLower ? '✅' : '○'} {wt({ ko: '소문자 포함', en: 'Lowercase', ja: '小文字', zh: '小写字母' })}</span>
                                <span style={{ color: resetStrength.hasNumber ? '#34D399' : '#94A3B8' }}>{resetStrength.hasNumber ? '✅' : '○'} {wt({ ko: '숫자 포함', en: 'Number', ja: '数字', zh: '数字' })}</span>
                                <span style={{ color: resetStrength.hasSpecial ? '#34D399' : '#94A3B8' }}>{resetStrength.hasSpecial ? '✅' : '○'} {wt({ ko: '특수문자 포함', en: 'Special char', ja: '記号', zh: '特殊字符' })}</span>
                                <span style={{ color: resetMatches ? '#34D399' : '#94A3B8' }}>{resetMatches ? '✅' : '○'} {wt({ ko: '비밀번호 일치', en: 'Match', ja: '一致', zh: '一致' })}</span>
                            </div>
                        </>
                    )}

                    {error && <p className="error-message">{error}</p>}
                    {successMsg && <p style={{ color: '#34D399', fontSize: '13px', fontWeight: 600, marginTop: '8px' }}>{successMsg}</p>}

                    <div className="button-group">
                        <button
                            className="cancel-button"
                            onClick={() => {
                                if (mode === 'reset') {
                                    setError('');
                                    setSuccessMsg('');
                                    setMode('login');
                                } else {
                                    onClose();
                                }
                            }}
                        >
                            {mode === 'reset'
                                ? wt({ ko: '← 로그인으로 돌아가기', en: '← Back to Login', ja: '← ログインに戻る', zh: '← 返回登录' })
                                : t('wallet.dashboard.footer.close')}
                        </button>

                        {mode === 'login' ? (
                            <button className="confirm-button" onClick={handleLogin} disabled={isProcessing}>
                                {isProcessing ? t('walletAuth.processing') : t('walletAuth.verify')}
                            </button>
                        ) : (
                            <button
                                className="confirm-button"
                                onClick={handleResetSecondPassword}
                                disabled={isProcessing || !resetStrength.valid || !resetMatches}
                            >
                                {isProcessing ? t('walletAuth.processing') : wt({ ko: '2차 비번 재발급', en: 'Reset Password', ja: '再発行する', zh: '确认重置' })}
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default WalletAuthModal;
