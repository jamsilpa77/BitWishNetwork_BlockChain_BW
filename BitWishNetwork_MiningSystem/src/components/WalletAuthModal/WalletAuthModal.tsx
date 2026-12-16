import React, { useState } from 'react';
import { walletService } from '../../services/BlockchainService/WalletService';
import { LanguageManager } from '../../utils/LanguageManager/LanguageManager';
import './WalletAuthModal.css';

interface WalletAuthModalProps {
    isOpen: boolean;
    onClose: () => void;
    onSuccess: () => void;
    currentLanguage?: string;
}

const WalletAuthModal: React.FC<WalletAuthModalProps> = ({ isOpen, onClose, onSuccess, currentLanguage = 'ko' }) => {
    const [mnemonic, setMnemonic] = useState('');
    const [error, setError] = useState('');
    const [isProcessing, setIsProcessing] = useState(false);
    const [languageManager] = useState(() => new LanguageManager());

    if (!isOpen) return null;

    const t = (key: string) => languageManager.getTranslation(key, currentLanguage);

    const handleLogin = async () => {
        setError('');
        if (!mnemonic.trim()) {
            setError(t('walletAuth.error'));
            return;
        }

        const normalizedMnemonic = mnemonic.trim().split(/\s+/).join(' ');
        if (normalizedMnemonic.split(' ').length !== 24 || !walletService.verifyWalletAccess(normalizedMnemonic)) {
            setError(t('walletAuth.error'));
            return;
        }

        setIsProcessing(true);
        try {
            const restored = await walletService.restoreWalletWithMnemonicOnly(normalizedMnemonic);
            if (restored) {
                setMnemonic('');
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

    return (
        <div className="wallet-auth-modal-overlay">
            <div className="wallet-auth-modal-content">
                <div className="wallet-auth-modal-header">
                    <h2>{t('walletAuth.title')}</h2>
                    <button className="close-button" onClick={onClose}>&times;</button>
                </div>

                <div className="wallet-auth-modal-body">
                    <p className="auth-description">{t('walletAuth.desc')}</p>
                    <div className="input-group">
                        <textarea
                            className="auth-textarea"
                            placeholder={t('walletAuth.placeholder')}
                            value={mnemonic}
                            onChange={(e) => setMnemonic(e.target.value)}
                            rows={4}
                        />
                    </div>

                    {error && <p className="error-message">{error}</p>}

                    <div className="button-group">
                        <button className="cancel-button" onClick={onClose}>
                            {t('wallet.dashboard.footer.close')}
                        </button>

                        <button className="confirm-button" onClick={handleLogin} disabled={isProcessing}>
                            {isProcessing ? t('walletAuth.processing') : t('walletAuth.verify')}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default WalletAuthModal;
