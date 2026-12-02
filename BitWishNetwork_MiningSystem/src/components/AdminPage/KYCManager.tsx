/**
 * BitWishNetwork KYC Governance Manager
 * [공정 2-2] 실시간 거버넌스 제어 시스템
 * 
 * ⚠️ 절대 준수 사항: 
 * 1. 전역 상태/변수/함수 사용 금지
 * 2. 독립적 데이터 라이프사이클 관리
 * 3. 4개국어 다국어 및 다크/라이트 테마 완벽 대응
 */

import React, { useState, useEffect } from 'react';
import { apiService } from '../../services/ApiService';
import { LanguageManager } from '../../utils/LanguageManager/LanguageManager';
import './KYCManager.css';

type KycStatusFilter = 'ALL' | 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';

const KYCManager: React.FC = () => {
    const [isActive, setIsActive] = useState<boolean>(true);
    const [isWithinPeriod, setIsWithinPeriod] = useState<boolean>(true);
    const [isMigrationActive, setIsMigrationActive] = useState<boolean>(false);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isUpdating, setIsUpdating] = useState<boolean>(false);
    const [isMigrationUpdating, setIsMigrationUpdating] = useState<boolean>(false);

    // [공정 6] KYC 공고 및 접수 기간 거버넌스 상태
    const [startDate, setStartDate] = useState<string>('2026-04-27');
    const [endDate, setEndDate] = useState<string>('');
    const [isAlwaysOpen, setIsAlwaysOpen] = useState<boolean>(true);
    const [noticeTitle, setNoticeTitle] = useState<string>('');
    const [noticeContent, setNoticeContent] = useState<string>('');
    const [isSavingNotice, setIsSavingNotice] = useState<boolean>(false);
    const [noticeFeedback, setNoticeFeedback] = useState<string>('');

    // [공정 6] 다단계 KYC 심사 목록 상태
    const [statusFilter, setStatusFilter] = useState<KycStatusFilter>('ALL');
    const [kycList, setKycList] = useState<any[]>([]);
    const [statusCounts, setStatusCounts] = useState<Record<string, number>>({
        ALL: 0,
        PENDING: 0,
        HOLD: 0,
        APPROVED: 0,
        REJECTED: 0,
        WITHDRAWN: 0
    });
    const [selectedUser, setSelectedUser] = useState<any | null>(null);
    const [reasonText, setReasonText] = useState<string>('');
    const [reasonModalTarget, setReasonModalTarget] = useState<'HOLD' | 'REJECTED' | null>(null);
    const [isProcessing, setIsProcessing] = useState<boolean>(false);
    const [reviewFeedback, setReviewFeedback] = useState<string>('');

    const [languageManager] = useState(() => new LanguageManager());
    const currentLang = languageManager.getCurrentLanguage();
    const t = (key: string) => languageManager.translate(key, currentLang);

    const kDict: Record<string, Record<string, string>> = {
        noticeConsoleTitle: { ko: '📢 KYC 접수 기간 및 공고 거버넌스 설정', en: '📢 KYC Submission Period & Notice Settings', ja: '📢 KYC受付期間・告知設定', zh: '📢 KYC 提交期限与公告设置' },
        alwaysOpen: { ko: '상시 접수 (마감일 없음)', en: 'Always Open (No end date)', ja: '常時受付（終了日なし）', zh: '长期开放（无截止日期）' },
        startDateLabel: { ko: '접수 시작일', en: 'Start Date', ja: '受付開始日', zh: '开始日期' },
        endDateLabel: { ko: '접수 마감일', en: 'End Date', ja: '受付終了日', zh: '截止日期' },
        noticeTitleLabel: { ko: '공고 제목', en: 'Notice Title', ja: '告知タイトル', zh: '公告标题' },
        noticeContentLabel: { ko: '공고 본문', en: 'Notice Content', ja: '告知内容', zh: '公告内容' },
        saveNoticeBtn: { ko: '💾 공고 · 기간 정책 저장', en: '💾 Save Notice & Period Policy', ja: '💾 告知・期間ポリシーを保存', zh: '💾 保存公告与期限策略' },
        saving: { ko: '저장 중...', en: 'Saving...', ja: '保存中...', zh: '保存中...' },
        saveSuccess: { ko: '✅ KYC 공고 및 접수 기간 정책이 저장되었습니다.', en: '✅ KYC notice & period policy saved.', ja: '✅ KYC告知・期間ポリシーを保存しました。', zh: '✅ KYC 公告与期限策略已保存。' },
        saveFail: { ko: '⚠️ 정책 저장에 실패했습니다.', en: '⚠️ Failed to save policy.', ja: '⚠️ 保存に失敗しました。', zh: '⚠️ 保存失败。' },
        periodOpenBadge: { ko: '🟢 서버 기준: 접수 가능 기간', en: '🟢 Server Time: Open', ja: '🟢 サーバー基準: 受付中', zh: '🟢 服务器时间: 开放接收' },
        periodClosedBadge: { ko: '🔴 서버 기준: 접수 기간 외 차단 중', en: '🔴 Server Time: Closed', ja: '🔴 サーバー基準: 期間外遮断', zh: '🔴 服务器时间: 非开放期已拦截' },
        tabALL: { ko: '전체', en: 'All', ja: '全体', zh: '全部' },
        tabPENDING: { ko: '심사대기', en: 'Pending', ja: '審査待ち', zh: '待审核' },
        tabHOLD: { ko: '보류', en: 'Hold', ja: '保留', zh: '暂缓' },
        tabAPPROVED: { ko: '승인', en: 'Approved', ja: '承認済み', zh: '已通过' },
        tabREJECTED: { ko: '반려', en: 'Rejected', ja: '却下', zh: '已拒绝' },
        tabWITHDRAWN: { ko: '철회', en: 'Withdrawn', ja: '撤回', zh: '已撤回' },
        holdBtn: { ko: '보류 (HOLD)', en: 'Hold (HOLD)', ja: '保留 (HOLD)', zh: '暂缓 (HOLD)' },
        holdModalTitle: { ko: '보류 사유 입력', en: 'Enter Hold Reason', ja: '保留理由を入力', zh: '输入暂缓原因' },
        holdPlaceholder: { ko: '보류 사유 및 추가 요청 사항을 입력하세요 (예: 신분증 일부 가려짐 등)', en: 'Enter hold reason or extra info needed', ja: '保留理由・追加案内を入力してください', zh: '请输入暂缓原因或需补充的说明' },
        inputReasonReq: { ko: '사유를 입력해 주세요.', en: 'Please enter a reason.', ja: '理由を入力してください。', zh: '请输入原因。' },
        emptyTab: { ko: '해당 상태의 KYC 신청 내역이 없습니다.', en: 'No KYC applications in this status.', ja: '該当ステータスの申請はありません。', zh: '该状态下暂无KYC申请记录。' },
        holdReasonLabel: { ko: '보류 사유', en: 'Hold Reason', ja: '保留理由', zh: '暂缓原因' },
        rejectReasonLabel: { ko: '반려 사유', en: 'Rejection Reason', ja: '却下理由', zh: '拒绝原因' },
        verifiedOn: { ko: '인증 완료(Mainnet 허용)', en: 'Verified', ja: '認証済み', zh: '已认证' },
        verifiedOff: { ko: '미인증(Mainnet 차단)', en: 'Unverified', ja: '未認証', zh: '未认证' }
    };
    const kt = (key: string) => kDict[key]?.[currentLang] || kDict[key]?.['en'] || key;

    useEffect(() => {
        fetchConfig();
    }, []);

    const fetchConfig = async () => {
        setIsLoading(true);
        try {
            const data = await apiService.getKYCConfig();
            if (data && typeof data.isActive === 'boolean') {
                setIsActive(data.isActive);
            }
            if (data && typeof data.isWithinPeriod === 'boolean') {
                setIsWithinPeriod(data.isWithinPeriod);
            }
            if (data?.noticePolicy) {
                setStartDate(data.noticePolicy.startDate || '2026-04-27');
                setEndDate(data.noticePolicy.endDate || '');
                setIsAlwaysOpen(Boolean(data.noticePolicy.isAlwaysOpen));
                setNoticeTitle(data.noticePolicy.noticeTitle || '');
                setNoticeContent(data.noticePolicy.noticeContent || '');
            }

            const migrationData = await apiService.getMigrationConfig();
            if (migrationData && typeof migrationData.isActive === 'boolean') {
                setIsMigrationActive(migrationData.isActive);
            }
        } catch (error) {
            console.error('Failed to fetch config:', error);
        } finally {
            setIsLoading(false);
        }
    };

    const handleToggle = async () => {
        if (isUpdating) return;
        const nextState = !isActive;
        setIsUpdating(true);
        try {
            const result = await apiService.updateKYCConfig(nextState);
            if (result && result.success) {
                setIsActive(nextState);
                if (typeof result.isWithinPeriod === 'boolean') {
                    setIsWithinPeriod(result.isWithinPeriod);
                }
            } else {
                setNoticeFeedback(kt('saveFail'));
            }
        } catch (error) {
            console.error('Failed to update KYC config:', error);
            setNoticeFeedback(kt('saveFail'));
        } finally {
            setIsUpdating(false);
        }
    };

    const handleSaveNoticePolicy = async (e: React.FormEvent) => {
        e.preventDefault();
        if (isSavingNotice) return;
        setIsSavingNotice(true);
        setNoticeFeedback('');

        try {
            const result = await apiService.updateKYCConfig({
                isActive,
                startDate,
                endDate: isAlwaysOpen ? '' : endDate,
                isAlwaysOpen,
                noticeTitle,
                noticeContent
            });
            if (result && result.success) {
                if (typeof result.isWithinPeriod === 'boolean') {
                    setIsWithinPeriod(result.isWithinPeriod);
                }
                setNoticeFeedback(kt('saveSuccess'));
                setTimeout(() => setNoticeFeedback(''), 3000);
            } else {
                setNoticeFeedback(kt('saveFail'));
            }
        } catch (error) {
            console.error('Failed to save notice policy:', error);
            setNoticeFeedback(kt('saveFail'));
        } finally {
            setIsSavingNotice(false);
        }
    };

    const handleMigrationToggle = async () => {
        if (isMigrationUpdating) return;
        const nextState = !isMigrationActive;
        setIsMigrationUpdating(true);
        try {
            const result = await apiService.updateMigrationConfig(nextState);
            if (result && result.success) {
                setIsMigrationActive(nextState);
            }
        } catch (error) {
            console.error('Failed to update migration config:', error);
        } finally {
            setIsMigrationUpdating(false);
        }
    };

    useEffect(() => {
        if (!isLoading) {
            loadKYCList(statusFilter);
        }
    }, [isLoading, statusFilter]);

    const loadKYCList = async (targetStatus: KycStatusFilter = statusFilter) => {
        try {
            const result = await apiService.getKYCList(targetStatus);
            if (result && result.success) {
                setKycList(result.data || []);
                if (result.counts) {
                    setStatusCounts(result.counts);
                }
                if (selectedUser) {
                    const refreshed = (result.data || []).find(
                        (u: any) => u.walletAddress?.toLowerCase() === selectedUser.walletAddress?.toLowerCase()
                    );
                    setSelectedUser(refreshed || null);
                }
            }
        } catch (error) {
            console.error('Failed to load KYC list:', error);
        }
    };

    const handleProcessKYC = async (status: 'APPROVED' | 'HOLD' | 'REJECTED') => {
        if (!selectedUser || isProcessing) return;

        if ((status === 'REJECTED' || status === 'HOLD') && !reasonText.trim()) {
            setReviewFeedback(kt('inputReasonReq'));
            return;
        }

        setIsProcessing(true);
        setReviewFeedback('');
        try {
            const result = await apiService.updateKYCStatus(selectedUser.walletAddress, status, reasonText.trim());
            if (result && result.success) {
                setReviewFeedback(`✅ ${selectedUser.walletAddress.substring(0, 10)}... → ${status}`);
                setReasonText('');
                setReasonModalTarget(null);
                await loadKYCList(statusFilter);
            }
        } catch (error) {
            console.error('Failed to process KYC:', error);
            setReviewFeedback(kt('saveFail'));
        } finally {
            setIsProcessing(false);
        }
    };

    if (isLoading) {
        return <div className="kyc-manager-loading">{t('kyc.submitting')}</div>;
    }

    const tabs: KycStatusFilter[] = ['ALL', 'PENDING', 'HOLD', 'APPROVED', 'REJECTED', 'WITHDRAWN'];

    return (
        <div className="kyc-governance-container">
            {/* [Phase 2] 최상단 글로벌 마이그레이션 마스터 스위치 */}
            <div className="governance-header migration-master-header">
                <div className="governance-info">
                    <h3 className="governance-title master-title">
                        {t('kyc.migration_master_title')}
                    </h3>
                    <p className="governance-desc">
                        {isMigrationActive
                            ? t('kyc.migration_master_desc_active')
                            : t('kyc.migration_master_desc_inactive')}
                    </p>
                </div>

                <div className="governance-control">
                    <div className={`governance-switch master-switch ${isMigrationActive ? 'active' : 'inactive'} ${isMigrationUpdating ? 'processing' : ''}`} onClick={handleMigrationToggle}>
                        <div className="switch-handle"></div>
                        <span className="switch-label">
                            {isMigrationActive ? 'OPEN' : 'CLOSED'}
                        </span>
                    </div>
                </div>
            </div>

            {/* 상단 거버넌스 스위치 */}
            <div className="governance-header">
                <div className="governance-info">
                    <h3 className="governance-title">
                        {t('kyc.verification_title')} {t('explorer.network')} {t('kyc.lockdown_title')}
                    </h3>
                    <p className="governance-desc">
                        {isActive
                            ? '현재 전 세계 유저의 KYC 신청 마스터 스위치가 켜져 있습니다.'
                            : '현재 모든 유저의 KYC 신청이 차단(락다운)된 상태입니다.'}
                    </p>
                </div>

                <div className="governance-control">
                    <div className={`governance-switch ${isActive ? 'active' : 'inactive'} ${isUpdating ? 'processing' : ''}`} onClick={handleToggle}>
                        <div className="switch-handle"></div>
                        <span className="switch-label">
                            {isActive ? 'ACTIVE' : 'LOCKED'}
                        </span>
                    </div>
                </div>
            </div>

            {/* [공정 6] KYC 공고 및 접수 기간 설정 콘솔 */}
            <form className="kyc-notice-governance-card" onSubmit={handleSaveNoticePolicy}>
                <div className="notice-card-top">
                    <h4 className="notice-card-title">{kt('noticeConsoleTitle')}</h4>
                    <span className={`period-live-pill ${isActive && isWithinPeriod ? 'open' : 'closed'}`}>
                        {isActive && isWithinPeriod ? kt('periodOpenBadge') : kt('periodClosedBadge')}
                    </span>
                </div>

                <div className="notice-period-grid">
                    <div className="notice-field">
                        <label>{kt('startDateLabel')}</label>
                        <input
                            type="date"
                            value={startDate}
                            onChange={(e) => setStartDate(e.target.value)}
                        />
                    </div>
                    <div className="notice-field">
                        <label>{kt('endDateLabel')}</label>
                        <input
                            type="date"
                            value={isAlwaysOpen ? '' : endDate}
                            disabled={isAlwaysOpen}
                            onChange={(e) => setEndDate(e.target.value)}
                        />
                    </div>
                    <label className="always-open-check">
                        <input
                            type="checkbox"
                            checked={isAlwaysOpen}
                            onChange={(e) => setIsAlwaysOpen(e.target.checked)}
                        />
                        <span>{kt('alwaysOpen')}</span>
                    </label>
                </div>

                <div className="notice-field" style={{ marginTop: '12px' }}>
                    <label>{kt('noticeTitleLabel')}</label>
                    <input
                        type="text"
                        value={noticeTitle}
                        onChange={(e) => setNoticeTitle(e.target.value)}
                        placeholder={t('kyc.notice_title')}
                    />
                </div>

                <div className="notice-field" style={{ marginTop: '10px' }}>
                    <label>{kt('noticeContentLabel')}</label>
                    <textarea
                        rows={3}
                        value={noticeContent}
                        onChange={(e) => setNoticeContent(e.target.value)}
                        placeholder={t('kyc.notice_content')}
                    />
                </div>

                <div className="notice-save-row">
                    <button type="submit" className="btn-save-notice" disabled={isSavingNotice}>
                        {isSavingNotice ? kt('saving') : kt('saveNoticeBtn')}
                    </button>
                    {noticeFeedback && <span className="notice-feedback-text">{noticeFeedback}</span>}
                </div>
            </form>

            {/* [공정 3 & 공정 6] 실시간 다단계 KYC 심사 센터 */}
            <div className="kyc-review-center">
                <div className="review-header">
                    <h3 className="review-title">{t('kyc.review_list_title')} ({kycList.length})</h3>
                    <button className="refresh-btn" onClick={() => loadKYCList(statusFilter)}>🔄</button>
                </div>

                {/* 상태별 다단계 필터 탭 */}
                <div className="kyc-status-tabs">
                    {tabs.map((tab) => (
                        <button
                            key={tab}
                            type="button"
                            className={`kyc-tab-btn ${statusFilter === tab ? 'active' : ''}`}
                            onClick={() => setStatusFilter(tab)}
                        >
                            <span>{kt(`tab${tab}`)}</span>
                            <span className="tab-count">{statusCounts[tab] ?? 0}</span>
                        </button>
                    ))}
                </div>

                {reviewFeedback && (
                    <div className="kyc-review-feedback">{reviewFeedback}</div>
                )}

                <div className="review-grid">
                    {/* 왼쪽: 신청자 리스트 */}
                    <div className="review-list-panel">
                        {kycList.length === 0 ? (
                            <div className="empty-list">{kt('emptyTab')}</div>
                        ) : (
                            kycList.map((user) => {
                                const appStatus = user.kycApplication?.status || 'NONE';
                                return (
                                    <div
                                        key={user.walletAddress}
                                        className={`review-card ${selectedUser?.walletAddress === user.walletAddress ? 'selected' : ''}`}
                                        onClick={() => {
                                            setSelectedUser(user);
                                            setReviewFeedback('');
                                        }}
                                    >
                                        <div className="user-info">
                                            <span className="user-name">{user.kycApplication?.fullName || '(이름 없음)'}</span>
                                            <span className="user-address">{user.walletAddress.substring(0, 12)}...</span>
                                        </div>
                                        <div className={`status-badge ${appStatus.toLowerCase()}`}>{appStatus}</div>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {/* 오른쪽: 상세 심사 패널 */}
                    <div className="review-detail-panel">
                        {selectedUser ? (
                            <div className="detail-content animate-fade-in">
                                <div className="detail-status-strip">
                                    <span className={`status-badge ${(selectedUser.kycApplication?.status || 'NONE').toLowerCase()}`}>
                                        {selectedUser.kycApplication?.status || 'NONE'}
                                    </span>
                                    <span className={`verify-sync-tag ${selectedUser.isKycVerified ? 'on' : 'off'}`}>
                                        {selectedUser.isKycVerified ? kt('verifiedOn') : kt('verifiedOff')}
                                    </span>
                                </div>

                                <div className="detail-section">
                                    <h4>기본 정보</h4>
                                    <div className="info-grid">
                                        <div className="info-item"><label>{t('kyc.full_name_label')}:</label> <span>{selectedUser.kycApplication?.fullName}</span></div>
                                        <div className="info-item"><label>{t('kyc.birth_date_label')}:</label> <span>{selectedUser.kycApplication?.birthDate}</span></div>
                                        <div className="info-item"><label>{t('kyc.phone_label')}:</label> <span>{selectedUser.kycApplication?.phone}</span></div>
                                        <div className="info-item"><label>{t('kyc.country_label')}:</label> <span>{selectedUser.kycApplication?.country}</span></div>
                                        <div className="info-item">
                                            <label>{t('kyc.address_label')}:</label>
                                            <span>
                                                {[
                                                    selectedUser.kycApplication?.address?.city,
                                                    selectedUser.kycApplication?.address?.roadAddress,
                                                    selectedUser.kycApplication?.address?.detailAddress
                                                ].filter(Boolean).join(' ')}
                                            </span>
                                        </div>
                                        <div className="info-item"><label>지갑:</label> <span className="addr">{selectedUser.walletAddress}</span></div>
                                    </div>
                                </div>

                                {(selectedUser.kycApplication?.holdReason || selectedUser.kycApplication?.rejectionReason) && (
                                    <div className="detail-reason-box">
                                        {selectedUser.kycApplication?.holdReason && (
                                            <div><strong>{kt('holdReasonLabel')}:</strong> {selectedUser.kycApplication.holdReason}</div>
                                        )}
                                        {selectedUser.kycApplication?.rejectionReason && (
                                            <div><strong>{kt('rejectReasonLabel')}:</strong> {selectedUser.kycApplication.rejectionReason}</div>
                                        )}
                                    </div>
                                )}

                                <div className="detail-section">
                                    <h4>{t('kyc.id_upload_label')} (High-Res)</h4>
                                    <div className="id-viewer-container">
                                        <img
                                            src={selectedUser.kycApplication?.idImageBase64 || '/assets/images/no-image.png'}
                                            alt="ID Preview"
                                            className="id-image-preview"
                                            onClick={() => window.open(selectedUser.kycApplication?.idImageBase64, '_blank')}
                                        />
                                        <p className="viewer-hint">이미지를 클릭하면 원본 고해상도 뷰어로 열립니다.</p>
                                    </div>
                                </div>

                                <div className="detail-actions multi-stage">
                                    <button
                                        className="btn-approve"
                                        onClick={() => handleProcessKYC('APPROVED')}
                                        disabled={isProcessing}
                                    >
                                        {t('kyc.approve_action')}
                                    </button>
                                    <button
                                        className="btn-hold"
                                        onClick={() => {
                                            setReasonText(selectedUser.kycApplication?.holdReason || '');
                                            setReasonModalTarget('HOLD');
                                        }}
                                        disabled={isProcessing}
                                    >
                                        {kt('holdBtn')}
                                    </button>
                                    <button
                                        className="btn-reject"
                                        onClick={() => {
                                            setReasonText(selectedUser.kycApplication?.rejectionReason || '');
                                            setReasonModalTarget('REJECTED');
                                        }}
                                        disabled={isProcessing}
                                    >
                                        {t('kyc.reject_action')}
                                    </button>
                                </div>
                            </div>
                        ) : (
                            <div className="detail-placeholder">
                                <p>심사할 유저를 리스트에서 선택해 주세요.</p>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* 보류 / 반려 사유 입력 모달 */}
            {reasonModalTarget && (
                <div className="rejection-modal-overlay">
                    <div className="rejection-modal-content">
                        <h3>{reasonModalTarget === 'HOLD' ? kt('holdModalTitle') : t('kyc.rejection_reason_title')}</h3>
                        <textarea
                            value={reasonText}
                            onChange={(e) => setReasonText(e.target.value)}
                            placeholder={reasonModalTarget === 'HOLD' ? kt('holdPlaceholder') : t('kyc.rejection_placeholder')}
                        />
                        <div className="modal-actions">
                            <button className="btn-cancel" onClick={() => setReasonModalTarget(null)}>{t('kyc.cancel_btn')}</button>
                            <button
                                className={reasonModalTarget === 'HOLD' ? 'btn-confirm-hold' : 'btn-confirm-reject'}
                                onClick={() => handleProcessKYC(reasonModalTarget)}
                            >
                                {reasonModalTarget === 'HOLD' ? kt('holdBtn') : t('kyc.reject_action')}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default KYCManager;
