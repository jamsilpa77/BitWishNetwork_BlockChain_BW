import React, { useState, useRef, useEffect } from 'react';
import { LanguageManager } from '@/utils/LanguageManager/LanguageManager';
import { apiService } from '../../services/ApiService';
import './KYCFormModal.css';

interface KYCFormModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentLanguage: string;
    walletAddress: string;
}

type UserKycStatus = 'NONE' | 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

const DEFAULT_KO_TITLE = '🛡️ KYC 공식 공지 및 접수 안내';
const DEFAULT_KO_CONTENT = '빗위시 네트워크 메인넷 통합 구축을 위한 KYC 서류 접수가 진행 중입니다. 아래 양식에 맞춰 실명과 신분증 정보를 정확히 입력해 주시기 바랍니다.';

const KYCFormModal: React.FC<KYCFormModalProps> = ({ isOpen, onClose, currentLanguage, walletAddress }) => {
    const [languageManager] = useState(() => new LanguageManager());
    const t = (key: string) => languageManager.translate(key, currentLanguage);

    const kDict: Record<string, Record<string, string>> = {
        periodLabel: { ko: '접수 기간', en: 'Submission Period', ja: '受付期間', zh: '提交期限' },
        alwaysOpen: { ko: '상시', en: 'Ongoing', ja: '常時', zh: '长期开放' },
        periodClosedMsg: {
            ko: '현재 설정된 KYC 공고 접수 기간이 아니거나 접수가 마감되었습니다. 다음 공지 기간을 확인해 주세요.',
            en: 'KYC submission is currently outside the scheduled announcement period or closed.',
            ja: '現在、設定されたKYC受付期間外、または受付終了となっています。',
            zh: '当前不在管理员设置的KYC开放期限内或提交已关闭。'
        },
        statusTitlePENDING: { ko: '⏳ KYC 심사 대기 중', en: '⏳ KYC Under Review', ja: '⏳ KYC審査待ち', zh: '⏳ KYC 审核中' },
        statusDescPENDING: {
            ko: '제출하신 실명·신분증 서류를 관리자가 검토하고 있습니다. 승인 전까지 신청 철회가 가능합니다.',
            en: 'Your KYC documents are currently under review by an administrator.',
            ja: 'ご提出いただいたKYC書類を管理者が審査中です。承認前であれば撤回が可能です。',
            zh: '管理员正在审核您提交的KYC资料，审核通过前可撤回申请。'
        },
        statusTitleHOLD: { ko: '⏸️ KYC 심사 보류 (보완 필요)', en: '⏸️ KYC On Hold', ja: '⏸️ KYC審査保留', zh: '⏸️ KYC 审核暂缓' },
        statusDescHOLD: {
            ko: '관리자가 추가 확인 또는 서류 보완을 위해 심사를 보류했습니다. 아래 보류 사유를 확인해 주세요.',
            en: 'Your KYC review is on hold. Please check the hold reason below.',
            ja: '追加確認のため審査が保留されました。下記の保留理由をご確認ください。',
            zh: '审核已被暂缓，请查看下方暂缓原因并补充资料。'
        },
        statusTitleAPPROVED: { ko: '✅ KYC 본인 인증 승인 완료', en: '✅ KYC Approved', ja: '✅ KYC本人認証 承認完了', zh: '✅ KYC 实名认证已通过' },
        statusDescAPPROVED: {
            ko: '축하합니다! KYC 인증이 최종 승인되어 Google OTP 설정 및 메인넷 송금 자격을 갖추었습니다.',
            en: 'Congratulations! Your KYC verification is approved.',
            ja: 'おめでとうございます！KYC認証が最終承認されました。',
            zh: '恭喜！您的 KYC 实名认证已正式通过。'
        },
        statusTitleREJECTED: { ko: '❌ KYC 심사 반려됨', en: '❌ KYC Rejected', ja: '❌ KYC審査却下', zh: '❌ KYC 审核未通过' },
        statusDescREJECTED: {
            ko: '아래 반려 사유를 확인한 뒤 정보와 신분증 사진을 보완하여 다시 신청할 수 있습니다.',
            en: 'Please check the rejection reason below and resubmit with corrected documents.',
            ja: '下記の却下理由をご確認のうえ、書類を補完して再申請できます。',
            zh: '请查看下方拒绝原因后修正资料并重新提交申请。'
        },
        statusTitleWITHDRAWN: { ko: '↩️ KYC 신청 철회 완료', en: '↩️ KYC Application Withdrawn', ja: '↩️ KYC申請 撤回完了', zh: '↩️ KYC 申请已撤回' },
        statusDescWITHDRAWN: {
            ko: '회원님 요청으로 KYC 신청이 철회되었습니다. 접수 기간 내 언제든 다시 신청할 수 있습니다.',
            en: 'Your KYC application was withdrawn. You may reapply during open submission periods.',
            ja: 'ご自身の操作によりKYC申請が撤回されました。受付期間内であれば再申請できます。',
            zh: '您已主动撤回KYC申请，可在开放期间内随时重新提交。'
        },
        holdReasonLabel: { ko: '보류 사유', en: 'Hold Reason', ja: '保留理由', zh: '暂缓原因' },
        rejectReasonLabel: { ko: '반려 사유', en: 'Rejection Reason', ja: '却下理由', zh: '拒绝原因' },
        submittedAtLabel: { ko: '신청 일시', en: 'Submitted At', ja: '申請日時', zh: '提交时间' },
        reviewedAtLabel: { ko: '심사 일시', en: 'Reviewed At', ja: '審査日時', zh: '审核时间' },
        withdrawBtn: { ko: '신청 철회', en: 'Withdraw Application', ja: '申請を撤回', zh: '撤回申请' },
        withdrawConfirmBtn: { ko: '정말 철회하시겠습니까? (클릭 시 확정)', en: 'Confirm Withdraw', ja: '撤回を確定する', zh: '确认撤回申请' },
        reapplyBtn: { ko: '보완 재신청하기', en: 'Edit & Reapply', ja: '修正して再申請', zh: '修改并重新申请' },
        withdrawSuccess: { ko: '✅ KYC 신청이 정상적으로 철회되었습니다.', en: '✅ Application withdrawn.', ja: '✅ 申請が撤回されました。', zh: '✅ 申请已成功撤回。' },
        withdrawFail: { ko: '⚠️ 철회 처리 중 오류가 발생했습니다.', en: '⚠️ Failed to withdraw.', ja: '⚠️ 撤回に失敗しました。', zh: '⚠️ 撤回失败，请重试。' },
        closeBtn: { ko: '닫기', en: 'Close', ja: '閉じる', zh: '关闭' },
        backStatusBtn: { ko: '← 내 신청 현황 보기', en: '← Back to Status', ja: '← 申請状況に戻る', zh: '← 返回查看状态' }
    };
    const kt = (key: string) => kDict[key]?.[currentLanguage] || kDict[key]?.['en'] || key;

    const [fullName, setFullName] = useState('');
    const [birthDate, setBirthDate] = useState('');
    const [country, setCountry] = useState('');
    const [city, setCity] = useState('');
    const [roadAddress, setRoadAddress] = useState('');
    const [detailAddress, setDetailAddress] = useState('');
    const [phone, setPhone] = useState('');
    const [selectedFile, setSelectedFile] = useState<File | null>(null);
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const [isAgreed, setIsAgreed] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    // [공정 6] 공고/기간 거버넌스 + 유저 신청 현황 상태
    const [isKYCActive, setIsKYCActive] = useState<boolean>(true);
    const [isWithinPeriod, setIsWithinPeriod] = useState<boolean>(true);
    const [noticePolicy, setNoticePolicy] = useState<any>(null);
    const [isCheckingConfig, setIsCheckingConfig] = useState<boolean>(false);

    const [userKycStatus, setUserKycStatus] = useState<UserKycStatus>('NONE');
    const [userApplication, setUserApplication] = useState<any>(null);
    const [isReapplyMode, setIsReapplyMode] = useState<boolean>(false);
    const [confirmWithdrawStep, setConfirmWithdrawStep] = useState<boolean>(false);
    const [isWithdrawing, setIsWithdrawing] = useState<boolean>(false);
    const [formFeedback, setFormFeedback] = useState<{ type: 'error' | 'success'; message: string } | null>(null);

    const fileInputRef = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (!isOpen) {
            setFullName('');
            setBirthDate('');
            setCountry('');
            setCity('');
            setRoadAddress('');
            setDetailAddress('');
            setPhone('');
            setSelectedFile(null);
            setPreviewUrl(null);
            setIsAgreed(false);
            setIsReapplyMode(false);
            setConfirmWithdrawStep(false);
            setFormFeedback(null);
        } else {
            loadInitialData();
        }
    }, [isOpen, walletAddress]);

    const loadInitialData = async () => {
        setIsCheckingConfig(true);
        setFormFeedback(null);
        try {
            const [configData, statusRes] = await Promise.all([
                apiService.getKYCConfig(),
                walletAddress ? apiService.getKYCUserStatus(walletAddress).catch(() => null) : Promise.resolve(null)
            ]);

            if (configData) {
                if (typeof configData.isActive === 'boolean') setIsKYCActive(configData.isActive);
                if (typeof configData.isWithinPeriod === 'boolean') setIsWithinPeriod(configData.isWithinPeriod);
                if (configData.noticePolicy) setNoticePolicy(configData.noticePolicy);
            }

            if (statusRes?.success && statusRes.data) {
                const st = (statusRes.data.kycStatus || 'NONE') as UserKycStatus;
                setUserKycStatus(st);
                setUserApplication(statusRes.data.application || null);
                setIsReapplyMode(false);
            } else {
                setUserKycStatus('NONE');
                setUserApplication(null);
            }
        } catch (error) {
            console.error('Failed to check KYC governance/status:', error);
            setIsKYCActive(true);
            setIsWithinPeriod(true);
        } finally {
            setIsCheckingConfig(false);
        }
    };

    if (!isOpen) return null;

    const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            setSelectedFile(file);
            const url = URL.createObjectURL(file);
            setPreviewUrl(url);
        }
    };

    const handleEnterReapply = () => {
        if (userApplication) {
            setFullName(userApplication.fullName || '');
            setBirthDate(userApplication.birthDate || '');
            setCountry(userApplication.country || '');
            setPhone(userApplication.phone || '');
            setCity(userApplication.address?.city || '');
            setRoadAddress(userApplication.address?.roadAddress || '');
            setDetailAddress(userApplication.address?.detailAddress || '');
        }
        setConfirmWithdrawStep(false);
        setFormFeedback(null);
        setIsReapplyMode(true);
    };

    const handleWithdraw = async () => {
        if (!confirmWithdrawStep) {
            setConfirmWithdrawStep(true);
            return;
        }
        setIsWithdrawing(true);
        setFormFeedback(null);
        try {
            const res = await apiService.withdrawKYC(walletAddress);
            if (res?.success) {
                setUserKycStatus('WITHDRAWN');
                setConfirmWithdrawStep(false);
                setFormFeedback({ type: 'success', message: kt('withdrawSuccess') });
                window.dispatchEvent(new Event('BW_DATA_UPDATED'));
                await loadInitialData();
            } else {
                setFormFeedback({ type: 'error', message: res?.message || kt('withdrawFail') });
            }
        } catch (err: any) {
            setFormFeedback({ type: 'error', message: err?.response?.data?.message || kt('withdrawFail') });
        } finally {
            setIsWithdrawing(false);
        }
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!selectedFile || !isAgreed) {
            setFormFeedback({ type: 'error', message: t('kyc.required_fields_error') });
            return;
        }

        setIsSubmitting(true);
        setFormFeedback(null);

        try {
            const reader = new FileReader();
            const idImageBase64 = await new Promise<string>((resolve, reject) => {
                reader.onload = () => resolve(reader.result as string);
                reader.onerror = reject;
                reader.readAsDataURL(selectedFile);
            });

            const kycData = {
                walletAddress,
                fullName,
                birthDate,
                country,
                phone,
                address: {
                    city,
                    roadAddress,
                    detailAddress
                },
                idImageBase64
            };

            const response = await apiService.submitKYC(kycData);

            if (response.success) {
                window.dispatchEvent(new Event('BW_DATA_UPDATED'));
                setIsReapplyMode(false);
                await loadInitialData();
                setFormFeedback({ type: 'success', message: t('kyc.submission_success') });
            } else {
                setFormFeedback({ type: 'error', message: response?.message || t('kyc.submission_failed') });
            }
        } catch (error: any) {
            console.error('KYC submission error:', error);
            setFormFeedback({
                type: 'error',
                message: error?.response?.data?.message || t('kyc.submission_failed')
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    // [공정 6] 동적 공고 제목·내용·접수 기간 포맷 (4개국어 폴백 포함)
    const rawNoticeTitle = String(noticePolicy?.noticeTitle || '').trim();
    const rawNoticeContent = String(noticePolicy?.noticeContent || '').trim();
    const displayNoticeTitle = (currentLanguage !== 'ko' && rawNoticeTitle === DEFAULT_KO_TITLE) || !rawNoticeTitle
        ? t('kyc.notice_title')
        : rawNoticeTitle;
    const displayNoticeContent = (currentLanguage !== 'ko' && rawNoticeContent === DEFAULT_KO_CONTENT) || !rawNoticeContent
        ? t('kyc.notice_content')
        : rawNoticeContent;

    const startStr = (noticePolicy?.startDate || '2026-04-27').replace(/-/g, '.');
    const endStr = noticePolicy?.isAlwaysOpen
        ? kt('alwaysOpen')
        : ((noticePolicy?.endDate || '').replace(/-/g, '.') || kt('alwaysOpen'));

    const isSubmissionOpen = isKYCActive && isWithinPeriod;
    const showStatusPanel = userKycStatus !== 'NONE' && !isReapplyMode;

    return (
        <div className="kyc-modal-overlay" onClick={onClose}>
            <div className="kyc-modal-container" onClick={(e) => e.stopPropagation()}>
                <div className="kyc-header">
                    <h2>{t('kyc.verification_title')}</h2>
                    <p>{t('kyc.upload_instruction')}</p>
                </div>

                {/* [공정 6] 동적 공지 및 접수 기간 안내 박스 */}
                <div className="kyc-notice-area">
                    <h4 className="kyc-notice-title">{displayNoticeTitle}</h4>
                    <p className="kyc-notice-content">{displayNoticeContent}</p>
                    <div className="kyc-notice-period-tag">
                        📅 {kt('periodLabel')}: {startStr} ~ {endStr}
                    </div>
                </div>

                {formFeedback && (
                    <div className={`kyc-inline-feedback ${formFeedback.type}`}>
                        {formFeedback.message}
                    </div>
                )}

                {showStatusPanel ? (
                    <div className="kyc-status-panel">
                        <div className={`kyc-user-status-card ${userKycStatus.toLowerCase()}`}>
                            <div className="kyc-user-status-head">
                                <span className={`kyc-user-badge ${userKycStatus.toLowerCase()}`}>{userKycStatus}</span>
                                <h4>{kt(`statusTitle${userKycStatus}`)}</h4>
                            </div>
                            <p className="kyc-user-status-desc">{kt(`statusDesc${userKycStatus}`)}</p>

                            {userApplication?.holdReason && (
                                <div className="kyc-user-reason hold">
                                    <strong>{kt('holdReasonLabel')}:</strong> {userApplication.holdReason}
                                </div>
                            )}
                            {userApplication?.rejectionReason && (
                                <div className="kyc-user-reason rejected">
                                    <strong>{kt('rejectReasonLabel')}:</strong> {userApplication.rejectionReason}
                                </div>
                            )}

                            {userApplication && (
                                <div className="kyc-user-summary">
                                    <div><span>{t('kyc.full_name_label')}:</span> <strong>{userApplication.fullName || '-'}</strong></div>
                                    <div><span>{t('kyc.country_label')}:</span> <strong>{userApplication.country || '-'}</strong></div>
                                    {userApplication.submittedAt && (
                                        <div><span>{kt('submittedAtLabel')}:</span> <strong>{new Date(userApplication.submittedAt).toLocaleString()}</strong></div>
                                    )}
                                    {userApplication.reviewedAt && (
                                        <div><span>{kt('reviewedAtLabel')}:</span> <strong>{new Date(userApplication.reviewedAt).toLocaleString()}</strong></div>
                                    )}
                                </div>
                            )}
                        </div>

                        <div className="kyc-actions status-actions">
                            {(userKycStatus === 'PENDING' || userKycStatus === 'HOLD') && (
                                <button
                                    type="button"
                                    className="kyc-btn-withdraw"
                                    onClick={handleWithdraw}
                                    disabled={isWithdrawing}
                                >
                                    {confirmWithdrawStep ? kt('withdrawConfirmBtn') : kt('withdrawBtn')}
                                </button>
                            )}
                            {(userKycStatus === 'HOLD' || userKycStatus === 'REJECTED' || userKycStatus === 'WITHDRAWN') && (
                                <button
                                    type="button"
                                    className="kyc-btn-submit"
                                    onClick={handleEnterReapply}
                                    disabled={!isSubmissionOpen}
                                >
                                    {kt('reapplyBtn')}
                                </button>
                            )}
                            <button type="button" className="kyc-btn-cancel" onClick={onClose}>
                                {kt('closeBtn')}
                            </button>
                        </div>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit}>
                        {isReapplyMode && (
                            <div style={{ marginBottom: '12px' }}>
                                <button
                                    type="button"
                                    className="kyc-btn-back-status"
                                    onClick={() => setIsReapplyMode(false)}
                                >
                                    {kt('backStatusBtn')}
                                </button>
                            </div>
                        )}

                        <div className="kyc-form-group">
                            <label className="kyc-label">{t('kyc.full_name_label')}</label>
                            <input
                                type="text"
                                className="kyc-input"
                                value={fullName}
                                onChange={(e) => setFullName(e.target.value)}
                                placeholder={t('kyc.full_name_placeholder')}
                                required
                            />
                        </div>

                        <div className="kyc-form-group">
                            <label className="kyc-label">{t('kyc.birth_date_label')}</label>
                            <input
                                type="text"
                                className="kyc-input"
                                value={birthDate}
                                onChange={(e) => setBirthDate(e.target.value)}
                                placeholder={t('kyc.birth_date_placeholder')}
                                required
                            />
                        </div>

                        <div className="kyc-address-row">
                            <div className="kyc-form-group">
                                <label className="kyc-label">{t('kyc.country_label')}</label>
                                <input
                                    type="text"
                                    className="kyc-input"
                                    value={country}
                                    onChange={(e) => setCountry(e.target.value)}
                                    placeholder={t('kyc.country_placeholder')}
                                    required
                                />
                            </div>
                            <div className="kyc-form-group">
                                <label className="kyc-label">{t('kyc.phone_label')}</label>
                                <input
                                    type="tel"
                                    className="kyc-input"
                                    value={phone}
                                    onChange={(e) => setPhone(e.target.value)}
                                    placeholder={t('kyc.phone_placeholder')}
                                    required
                                />
                            </div>
                        </div>

                        <div className="kyc-form-group">
                            <label className="kyc-label">{t('kyc.address_label')}</label>
                            <div className="kyc-address-row">
                                <input
                                    type="text"
                                    className="kyc-input"
                                    value={city}
                                    onChange={(e) => setCity(e.target.value)}
                                    placeholder={t('kyc.city_placeholder')}
                                    required
                                />
                                <input
                                    type="text"
                                    className="kyc-input"
                                    value={roadAddress}
                                    onChange={(e) => setRoadAddress(e.target.value)}
                                    placeholder={t('kyc.road_address_placeholder')}
                                    required
                                />
                            </div>
                            <input
                                type="text"
                                className="kyc-input"
                                value={detailAddress}
                                onChange={(e) => setDetailAddress(e.target.value)}
                                placeholder={t('kyc.detail_address_placeholder')}
                                style={{ marginTop: '10px' }}
                            />
                        </div>

                        <div className="kyc-form-group">
                            <label className="kyc-label">{t('kyc.id_upload_label')}</label>
                            <div
                                className="kyc-upload-area"
                                onClick={() => fileInputRef.current?.click()}
                            >
                                {!previewUrl ? (
                                    <>
                                        <div className="kyc-upload-icon">📷</div>
                                        <div className="kyc-upload-text">{t('kyc.upload_instruction')}</div>
                                    </>
                                ) : (
                                    <div className="kyc-preview-container">
                                        <img src={previewUrl} alt="Preview" className="kyc-preview-image" />
                                        <button
                                            type="button"
                                            className="kyc-remove-file"
                                            onClick={(e) => {
                                                e.stopPropagation();
                                                setSelectedFile(null);
                                                setPreviewUrl(null);
                                            }}
                                        >✕</button>
                                    </div>
                                )}
                            </div>
                            <input
                                type="file"
                                ref={fileInputRef}
                                style={{ display: 'none' }}
                                accept="image/*"
                                onChange={handleFileChange}
                            />
                        </div>

                        <div className="kyc-terms" onClick={() => setIsAgreed(!isAgreed)}>
                            <input
                                type="checkbox"
                                checked={isAgreed}
                                onChange={() => {}}
                            />
                            <span className="kyc-terms-text">{t('kyc.terms_verify')}</span>
                        </div>

                        <div className="kyc-actions">
                            <button type="button" className="kyc-btn-cancel" onClick={onClose}>
                                {t('kyc.cancel_btn')}
                            </button>
                            <button
                                type="submit"
                                className="kyc-btn-submit"
                                disabled={isSubmitting || !isAgreed}
                            >
                                {isSubmitting ? t('kyc.submitting') : t('kyc.submit_btn')}
                            </button>
                        </div>
                    </form>
                )}

                {/* 프리미엄 락다운 안내 팝업 (마스터 스위치 + 공고 기간 실시간 차단) */}
                {!showStatusPanel && !isSubmissionOpen && !isCheckingConfig && (
                    <div className="kyc-lockdown-overlay">
                        <div className="kyc-lockdown-popup">
                            <div className="lockdown-icon">⚠️</div>
                            <h3 className="lockdown-title">{t('kyc.lockdown_title')}</h3>
                            <p className="lockdown-message">
                                {!isWithinPeriod ? kt('periodClosedMsg') : t('kyc.lockdown_message')}
                            </p>
                            <button className="lockdown-close-btn" onClick={onClose}>
                                {t('kyc.lockdown_close_btn')}
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

export default KYCFormModal;
