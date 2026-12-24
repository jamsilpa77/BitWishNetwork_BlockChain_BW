import React, { useState, useEffect, useCallback } from 'react';

interface IKycNoticePolicy {
    startDate?: string;
    endDate?: string;
    isAlwaysOpen?: boolean;
    noticeTitle?: string;
    noticeContent?: string;
}

interface IKycConfigResponse {
    success: boolean;
    isActive: boolean;
    isWithinPeriod: boolean;
    periodReason?: 'OPEN' | 'BEFORE_START' | 'AFTER_END' | 'INVALID_RANGE';
    shouldShowAnnouncement: boolean;
    periodLabel?: string;
    noticePolicy?: IKycNoticePolicy;
}

export interface KycNoticeBannerProps {
    variant: 'home' | 'wallet' | 'mining';
    currentLanguage: string;
    onOpenKyc?: () => void;
}

const LABELS: Record<string, Record<string, string>> = {
    badge: {
        ko: 'KYC 접수 진행 중',
        en: 'KYC Open',
        ja: 'KYC受付中',
        zh: 'KYC 开放中'
    },
    periodPrefix: {
        ko: '접수 기간',
        en: 'Period',
        ja: '受付期間',
        zh: '提交期限'
    },
    alwaysOpen: {
        ko: '상시',
        en: 'Ongoing',
        ja: '常時',
        zh: '长期开放'
    },
    defaultTitle: {
        ko: '🛡️ KYC 공식 공지 및 접수 안내',
        en: '🛡️ Official KYC Notice & Submission',
        ja: '🛡️ KYC公式お知らせ・受付案内',
        zh: '🛡️ KYC 官方公告与提交说明'
    },
    defaultContent: {
        ko: '빗위시 네트워크 메인넷 통합을 위한 KYC 본인 인증 서류 접수가 진행 중입니다.',
        en: 'KYC identity verification is currently open for BitWish Network Mainnet.',
        ja: 'BitWish Networkメインネット向けのKYC本人認証を受け付けています。',
        zh: 'BitWish Network 主网 KYC 实名认证现正开放提交。'
    },
    applyBtn: {
        ko: 'KYC 신청하기',
        en: 'Apply KYC',
        ja: 'KYC申請へ',
        zh: '立即申请 KYC'
    }
};

const REFRESH_INTERVAL_MS = 5 * 60 * 1000;

const KycNoticeBanner: React.FC<KycNoticeBannerProps> = ({ variant, currentLanguage, onOpenKyc }) => {
    const [config, setConfig] = useState<IKycConfigResponse | null>(null);

    const langKey = ['ko', 'en', 'ja', 'zh'].includes(currentLanguage) ? currentLanguage : 'en';
    const lt = (key: string) => LABELS[key]?.[langKey] || LABELS[key]?.['en'] || key;

    const fetchKycConfig = useCallback(async () => {
        try {
            const res = await fetch('/api/kyc/config');
            if (!res.ok) return;
            const data: IKycConfigResponse = await res.json();
            if (data && data.success) {
                setConfig(data);
            }
        } catch {
            // 일시적인 네트워크 오류 시 기존 상태 유지 (다음 주기/포커스 시 자동 재시도)
        }
    }, []);

    useEffect(() => {
        fetchKycConfig();
        const timer = window.setInterval(fetchKycConfig, REFRESH_INTERVAL_MS);
        const onFocus = () => fetchKycConfig();
        window.addEventListener('focus', onFocus);

        return () => {
            window.clearInterval(timer);
            window.removeEventListener('focus', onFocus);
        };
    }, [fetchKycConfig]);

    // 기간 종료/비활성 시 자동 숨김 (별도 수동 조작 불필요)
    if (!config || config.shouldShowAnnouncement !== true) {
        return null;
    }

    const policy = config.noticePolicy;
    const rawPeriod = config.periodLabel || (
        policy?.isAlwaysOpen || !policy?.endDate
            ? (policy?.startDate ? `${policy.startDate} ~ ${lt('alwaysOpen')}` : lt('alwaysOpen'))
            : (policy?.startDate ? `${policy.startDate} ~ ${policy.endDate}` : `~ ${policy.endDate}`)
    );
    const localizedPeriod = rawPeriod.replace('상시', lt('alwaysOpen'));

    const title = langKey === 'ko'
        ? (policy?.noticeTitle?.trim() || lt('defaultTitle'))
        : lt('defaultTitle');
    const content = langKey === 'ko'
        ? (policy?.noticeContent?.trim() || lt('defaultContent'))
        : lt('defaultContent');

    const containerStyle: React.CSSProperties =
        variant === 'home'
            ? {
                margin: '12px auto 16px',
                maxWidth: '1120px',
                padding: '12px 18px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, rgba(254, 243, 199, 0.96) 0%, rgba(253, 230, 138, 0.92) 100%)',
                border: '1px solid rgba(217, 119, 6, 0.45)',
                color: '#78350f',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
                flexWrap: 'wrap',
                boxShadow: '0 4px 12px rgba(217, 119, 6, 0.14)'
            }
            : variant === 'wallet'
                ? {
                    margin: '0 0 12px 0',
                    padding: '10px 14px',
                    borderRadius: '10px',
                    background: 'linear-gradient(135deg, rgba(254, 249, 195, 0.95) 0%, rgba(254, 240, 138, 0.85) 100%)',
                    border: '1px solid rgba(202, 138, 4, 0.4)',
                    color: '#713f12',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                    fontSize: '12.5px'
                }
                : {
                    margin: '8px 0 10px 0',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    background: 'linear-gradient(135deg, rgba(254, 243, 199, 0.95) 0%, rgba(253, 230, 138, 0.88) 100%)',
                    border: '1px solid rgba(217, 119, 6, 0.35)',
                    color: '#78350f',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                    flexWrap: 'wrap',
                    fontSize: '12px'
                };

    return (
        <div role="status" aria-live="polite" style={containerStyle}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', flex: 1, minWidth: '220px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <span style={{
                        padding: '2px 8px',
                        borderRadius: '999px',
                        background: '#d97706',
                        color: '#ffffff',
                        fontSize: '11px',
                        fontWeight: 700
                    }}>
                        {lt('badge')}
                    </span>
                    <strong style={{ fontSize: variant === 'home' ? '14px' : '12.5px' }}>{title}</strong>
                    <span style={{
                        fontSize: '11.5px',
                        fontWeight: 700,
                        color: '#92400e',
                        background: 'rgba(255, 255, 255, 0.65)',
                        padding: '2px 8px',
                        borderRadius: '6px'
                    }}>
                        {lt('periodPrefix')}: {localizedPeriod}
                    </span>
                </div>
                <div style={{ fontSize: variant === 'home' ? '12.5px' : '11.5px', lineHeight: 1.45, color: '#78350f' }}>
                    {content}
                </div>
            </div>

            {onOpenKyc && (
                <button
                    type="button"
                    onClick={onOpenKyc}
                    style={{
                        padding: variant === 'home' ? '8px 14px' : '6px 12px',
                        borderRadius: '8px',
                        border: 'none',
                        background: '#b45309',
                        color: '#ffffff',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap'
                    }}
                >
                    {lt('applyBtn')}
                </button>
            )}
        </div>
    );
};

export default KycNoticeBanner;
