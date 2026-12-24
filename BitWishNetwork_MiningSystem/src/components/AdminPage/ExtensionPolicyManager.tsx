import React, { useState, useEffect } from 'react';

interface IExtensionPolicy {
    isBetaActive: boolean;
    currentRate: number;
    betaEndDate?: string;
    lastAutoEndedAt?: string;
    description?: string;
    updatedAt?: string;
    updatedBy?: string;
    remainingSeconds?: number | null;
    isExpired?: boolean;
    serverTime?: string;
}

const ExtensionPolicyManager: React.FC = () => {
    const [policy, setPolicy] = useState<IExtensionPolicy | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isSaving, setIsSaving] = useState<boolean>(false);
    const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

    // [공정 3 신설] 날짜 지정 예약 상태 변수
    const [inputEndDate, setInputEndDate] = useState<string>('');
    const [countdownText, setCountdownText] = useState<string>('');
    const [serverOffsetMs, setServerOffsetMs] = useState<number>(0);

    // 정책 조회
    const fetchPolicy = async () => {
        setIsLoading(true);
        try {
            const res = await fetch('/api/admin/extension/policy');
            const data = await res.json();
            if (data.success && data.data) {
                setPolicy(data.data);
                if (data.data.serverTime) {
                    const sTime = new Date(data.data.serverTime).getTime();
                    if (!isNaN(sTime)) {
                        setServerOffsetMs(sTime - Date.now());
                    }
                }
                if (data.data.betaEndDate) {
                    // datetime-local(step="1") input용 포맷 (YYYY-MM-DDTHH:mm:ss)으로 초 단위까지 보존
                    try {
                        const d = new Date(data.data.betaEndDate);
                        if (!isNaN(d.getTime())) {
                            const y = d.getFullYear();
                            const m = String(d.getMonth() + 1).padStart(2, '0');
                            const day = String(d.getDate()).padStart(2, '0');
                            const hours = String(d.getHours()).padStart(2, '0');
                            const mins = String(d.getMinutes()).padStart(2, '0');
                            const secs = String(d.getSeconds()).padStart(2, '0');
                            setInputEndDate(`${y}-${m}-${day}T${hours}:${mins}:${secs}`);
                        }
                    } catch (e) {
                        setInputEndDate(data.data.betaEndDate);
                    }
                } else {
                    setInputEndDate('');
                }
            }
        } catch (err: any) {
            setMessage({ type: 'error', text: '정책을 불러오는데 실패했습니다: ' + err.message });
        } finally {
            setIsLoading(false);
        }
    };

    useEffect(() => {
        fetchPolicy();
    }, []);

    // 실시간 D-day 카운트다운 타이머 연동 (1초 주기)
    useEffect(() => {
        const updateCountdown = () => {
            if (!policy || !policy.betaEndDate || !policy.isBetaActive) {
                setCountdownText('');
                return;
            }

            const targetTime = new Date(policy.betaEndDate).getTime();
            const now = Date.now() + serverOffsetMs;
            const diff = targetTime - now;

            if (diff <= 0) {
                setCountdownText('⌛ 지정된 종료 시각이 도래하여 정규 10% 자동 전환 대기 중입니다.');
            } else {
                const days = Math.floor(diff / (1000 * 60 * 60 * 24));
                const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
                const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
                const secs = Math.floor((diff % (1000 * 60)) / 1000);
                setCountdownText(`⏳ 베타 종료까지 남은 시간: D-${days} ${hours.toString().padStart(2, '0')}시간 ${mins.toString().padStart(2, '0')}분 ${secs.toString().padStart(2, '0')}초`);
            }
        };

        updateCountdown();
        const interval = setInterval(updateCountdown, 1000);
        return () => clearInterval(interval);
    }, [policy, serverOffsetMs]);

    // [공정 3 신설 & 공정 1-20261220B 정합화] 예약 날짜 저장 핸들러 (초 단위 :59 보정 지원)
    const handleSaveSchedule = async () => {
        if (!inputEndDate) {
            alert('종료 예약 일시를 선택해 주세요.');
            return;
        }

        // 초가 미입력이거나 :00으로 선택된 경우 :59초까지 유지 후 종료되도록 KST 기준 정규화
        const trimmedInput = inputEndDate.trim();
        let payloadEndDate = trimmedInput;
        let autoRoundedTo59 = false;
        if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(trimmedInput)) {
            payloadEndDate = `${trimmedInput}:59.999+09:00`;
            autoRoundedTo59 = true;
        } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:00$/.test(trimmedInput)) {
            payloadEndDate = `${trimmedInput.slice(0, 16)}:59.999+09:00`;
            autoRoundedTo59 = true;
        } else if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(trimmedInput)) {
            payloadEndDate = `${trimmedInput}+09:00`;
        }

        const scheduledDate = new Date(payloadEndDate);
        if (isNaN(scheduledDate.getTime())) {
            alert('올바른 날짜 형식이 아닙니다.');
            return;
        }

        const serverNowMs = Date.now() + serverOffsetMs;
        const kstFormatter = new Intl.DateTimeFormat('ko-KR', {
            timeZone: 'Asia/Seoul',
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
            hour12: false
        });
        const scheduledKst = kstFormatter.format(scheduledDate);
        const serverNowKst = kstFormatter.format(new Date(serverNowMs));
        const roundingNote = autoRoundedTo59 ? '\n(* 초 미지정/00초 입력으로 해당 분의 :59초까지 유지 후 종료됩니다.)' : '';

        if (scheduledDate.getTime() <= serverNowMs) {
            if (!window.confirm(`⚠️ 선택하신 종료 일시(KST: ${scheduledKst})가 현재 서버 시각(KST: ${serverNowKst})보다 과거이거나 이미 경과했습니다.${roundingNote}\n\n이대로 저장하면 백엔드 무인 순찰대가 1분 이내에 즉시 10% 정규 모드로 자동 종료합니다.\n그래도 예약 저장하시겠습니까?`)) {
                return;
            }
        } else if (!window.confirm(`📅 클로즈 베타 자동 종료 일시를 [KST ${scheduledKst}] 로 예약하시겠습니까?${roundingNote}\n해당 시각이 되면 백엔드 크론 순찰대가 10% 정규 모드로 무인 자동 전환합니다.`)) {
            return;
        }

        setIsSaving(true);
        setMessage(null);

        try {
            const res = await fetch('/api/admin/extension/policy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    betaEndDate: payloadEndDate,
                    adminEmail: 'salmani1@naver.com'
                })
            });

            const data = await res.json();
            if (data.success) {
                setPolicy(data.data);
                const savedKst = data.data?.betaEndDate
                    ? kstFormatter.format(new Date(data.data.betaEndDate))
                    : scheduledKst;
                if (data.data?.betaEndDate) {
                    const sd = new Date(data.data.betaEndDate);
                    if (!isNaN(sd.getTime())) {
                        const y = sd.getFullYear();
                        const m = String(sd.getMonth() + 1).padStart(2, '0');
                        const day = String(sd.getDate()).padStart(2, '0');
                        const hours = String(sd.getHours()).padStart(2, '0');
                        const mins = String(sd.getMinutes()).padStart(2, '0');
                        const secs = String(sd.getSeconds()).padStart(2, '0');
                        setInputEndDate(`${y}-${m}-${day}T${hours}:${mins}:${secs}`);
                    }
                }
                setMessage({
                    type: 'success',
                    text: `✅ 클로즈 베타 종료 일시가 [KST ${savedKst}] 로 안전하게 예약 저장되었습니다.`
                });
            } else {
                setMessage({ type: 'error', text: data.message || '예약 저장에 실패했습니다.' });
            }
        } catch (err: any) {
            setMessage({ type: 'error', text: '서버 통신 오류: ' + err.message });
        } finally {
            setIsSaving(false);
        }
    };

    // [공정 3 신설] 예약 일정 해제 핸들러
    const handleClearSchedule = async () => {
        if (!window.confirm('예약된 베타 종료 일정을 해제하시겠습니까?\n해제 시 관리자가 수동으로 버튼을 누르기 전까지 30% 베타 모드가 계속 유지됩니다.')) {
            return;
        }

        setIsSaving(true);
        setMessage(null);

        try {
            const res = await fetch('/api/admin/extension/policy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    betaEndDate: '',
                    adminEmail: 'salmani1@naver.com'
                })
            });

            const data = await res.json();
            if (data.success) {
                setPolicy(data.data);
                setInputEndDate('');
                setMessage({
                    type: 'success',
                    text: '✅ 베타 종료 예약 일정이 해제되었습니다. (수동 제어 모드)'
                });
            } else {
                setMessage({ type: 'error', text: data.message || '예약 해제에 실패했습니다.' });
            }
        } catch (err: any) {
            setMessage({ type: 'error', text: '서버 통신 오류: ' + err.message });
        } finally {
            setIsSaving(false);
        }
    };

    // 모드 전환 핸들러 (30% ↔ 10%)
    const handleToggleMode = async (targetBetaState: boolean) => {
        const confirmMsg = targetBetaState
            ? '🚀 크롬 확장프로그램을 [클로즈 베타 +30% 특전] 모드로 전환하시겠습니까?\n모든 활성 사용자에게 30% 부스트가 적용됩니다.'
            : '🛡️ 크롬 확장프로그램 클로즈 베타를 공식 종료하고 [정규 운영 +10% 표준] 모드로 전환하시겠습니까?\n전체 활성 사용자의 확장 보너스가 즉시 10%로 일괄 조정됩니다.';

        if (!window.confirm(confirmMsg)) return;

        setIsSaving(true);
        setMessage(null);

        try {
            const res = await fetch('/api/admin/extension/policy', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    isBetaActive: targetBetaState,
                    adminEmail: 'salmani1@naver.com'
                })
            });

            const data = await res.json();
            if (data.success) {
                setPolicy(data.data);
                const stats = data.stats;
                const statsText = stats
                    ? `확장프로그램 활성 대상 ${stats.syncedUsers}명 갱신 (전체 채굴자 ${stats.totalMiners}명 중 / 미활성 ${stats.inactiveExtUsers}명 제외)`
                    : (data.syncedUsers !== null && data.syncedUsers !== undefined
                        ? `확장프로그램 활성 대상 ${data.syncedUsers}명 갱신`
                        : '모드 변경 없음');
                setMessage({
                    type: 'success',
                    text: `✅ ${data.message} (${statsText})`
                });
            } else {
                setMessage({ type: 'error', text: data.message || '정책 변경에 실패했습니다.' });
            }
        } catch (err: any) {
            setMessage({ type: 'error', text: '서버 통신 오류: ' + err.message });
        } finally {
            setIsSaving(false);
        }
    };

    if (isLoading) {
        return <div style={{ padding: '20px', color: '#64748b' }}>확장프로그램 정책 데이터를 불러오는 중...</div>;
    }

    const isBeta = policy?.isBetaActive ?? true;
    const currentRatePercent = policy ? (policy.currentRate * 100).toFixed(0) : '30';

    return (
        <div className="extension-policy-manager" style={{
            background: '#ffffff',
            borderRadius: '16px',
            padding: '24px',
            border: '1px solid #e2e8f0',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)'
        }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', borderBottom: '1px solid #f1f5f9', paddingBottom: '16px' }}>
                <div>
                    <h2 style={{ margin: '0 0 6px 0', fontSize: '20px', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '8px' }}>
                        🚀 크롬 확장프로그램 부스트 거버넌스 제어 콘솔
                    </h2>
                    <p style={{ margin: 0, fontSize: '13px', color: '#64748b' }}>
                        클로즈 베타 종료 시 소스 코드 수정 없이 원클릭으로 30% 부스트를 정규 10% 요율로 즉시 전환하고 전 시스템을 안전하게 동기화합니다.
                    </p>
                </div>
                <button
                    onClick={fetchPolicy}
                    disabled={isSaving}
                    style={{
                        padding: '8px 14px',
                        fontSize: '12px',
                        background: '#f8fafc',
                        border: '1px solid #cbd5e1',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        fontWeight: 600,
                        color: '#475569'
                    }}
                >
                    🔄 상태 새로고침
                </button>
            </div>

            {message && (
                <div style={{
                    padding: '12px 16px',
                    borderRadius: '8px',
                    marginBottom: '20px',
                    fontSize: '14px',
                    fontWeight: 600,
                    backgroundColor: message.type === 'success' ? '#ecfdf5' : '#fef2f2',
                    color: message.type === 'success' ? '#065f46' : '#991b1b',
                    border: `1px solid ${message.type === 'success' ? '#a7f3d0' : '#fecaca'}`
                }}>
                    {message.text}
                </div>
            )}

            {/* 현재 부스트 상태 카드 */}
            <div style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
                gap: '16px',
                marginBottom: '24px'
            }}>
                <div style={{
                    padding: '20px',
                    borderRadius: '12px',
                    background: isBeta ? 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)' : '#f8fafc',
                    border: `1.5px solid ${isBeta ? '#3b82f6' : '#e2e8f0'}`
                }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#64748b', marginBottom: '8px' }}>현재 가동 상태</div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{
                            padding: '4px 10px',
                            borderRadius: '20px',
                            fontSize: '12px',
                            fontWeight: 700,
                            backgroundColor: isBeta ? '#2563eb' : '#64748b',
                            color: '#ffffff'
                        }}>
                            {isBeta ? '🔥 클로즈 베타 가동 중' : '🛡️ 정규 운영 표준'}
                        </span>
                        <span style={{ fontSize: '26px', fontWeight: 800, color: isBeta ? '#1d4ed8' : '#334155' }}>
                            +{currentRatePercent}% 부스트
                        </span>
                    </div>
                </div>

                <div style={{
                    padding: '20px',
                    borderRadius: '12px',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0'
                }}>
                    <div style={{ fontSize: '13px', fontWeight: 600, color: '#64748b', marginBottom: '8px' }}>거버넌스 메타데이터</div>
                    <div style={{ fontSize: '13px', color: '#334155', lineHeight: '1.6' }}>
                        <div><strong>최종 수정:</strong> {policy?.updatedAt ? new Date(policy.updatedAt).toLocaleString('ko-KR') : '-'}</div>
                        <div><strong>정책 설명:</strong> {policy?.description || '-'}</div>
                        <div>
                            <strong>예약된 종료 일시:</strong>{' '}
                            {policy?.betaEndDate
                                ? <span style={{ color: '#2563eb', fontWeight: 700 }}>{new Date(policy.betaEndDate).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} (KST)</span>
                                : <span style={{ color: '#94a3b8' }}>미설정 (수동 관리)</span>
                            }
                        </div>
                        <div>
                            <strong>서버 기준 시각(KST):</strong>{' '}
                            <span style={{ color: '#475569', fontWeight: 600 }}>
                                {new Date(Date.now() + serverOffsetMs).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })}
                            </span>
                        </div>
                        {policy?.lastAutoEndedAt && !isBeta && (
                            <div style={{ marginTop: '6px' }}>
                                <span style={{
                                    display: 'inline-block',
                                    padding: '4px 10px',
                                    borderRadius: '6px',
                                    backgroundColor: '#dcfce7',
                                    color: '#166534',
                                    fontSize: '12px',
                                    fontWeight: 700,
                                    border: '1px solid #86efac'
                                }}>
                                    ✅ 예약 일시에 의해 10% 정규 모드로 자동 종료됨 ({new Date(policy.lastAutoEndedAt).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' })} KST)
                                </span>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {/* [공정 3 신설] 클로즈 베타 종료 일시 무인 자동화 예약 패널 */}
            <div style={{
                background: 'linear-gradient(135deg, rgba(240, 249, 255, 0.8) 0%, rgba(224, 242, 254, 0.5) 100%)',
                border: '1.5px solid #bae6fd',
                borderRadius: '12px',
                padding: '20px',
                marginBottom: '20px',
                boxShadow: '0 2px 10px rgba(14, 165, 233, 0.08)'
            }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '10px' }}>
                    <div>
                        <h3 style={{ margin: 0, fontSize: '16px', color: '#0369a1', display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
                            📅 클로즈 베타 자동 종료 일시 예약 설정 (무인 크론 감시)
                        </h3>
                        <p style={{ margin: '4px 0 0 0', fontSize: '13px', color: '#0284c7' }}>
                            종료 일시를 지정하면 해당 시각이 도달했을 때 백엔드 무인 순찰대가 10% 정규 모드로 자동 전환하고 전 사용자 채굴률을 안전하게 강등 조정합니다.
                        </p>
                    </div>

                    {countdownText && (
                        <div style={{
                            padding: '6px 12px',
                            borderRadius: '8px',
                            background: '#0369a1',
                            color: '#ffffff',
                            fontSize: '12.5px',
                            fontWeight: 700,
                            letterSpacing: '0.3px',
                            boxShadow: '0 2px 6px rgba(3, 105, 161, 0.3)'
                        }}>
                            {countdownText}
                        </div>
                    )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginTop: '14px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <label style={{ fontSize: '13px', fontWeight: 700, color: '#334155' }}>종료 예정 일시:</label>
                        <input
                            type="datetime-local"
                            step="1"
                            value={inputEndDate}
                            onChange={(e) => setInputEndDate(e.target.value)}
                            disabled={isSaving}
                            style={{
                                padding: '9px 12px',
                                borderRadius: '8px',
                                border: '1px solid #94a3b8',
                                fontSize: '13px',
                                outline: 'none',
                                background: '#ffffff',
                                color: '#1e293b',
                                fontWeight: 600
                            }}
                        />
                    </div>

                    <button
                        onClick={handleSaveSchedule}
                        disabled={isSaving}
                        style={{
                            padding: '9px 18px',
                            borderRadius: '8px',
                            border: 'none',
                            background: '#0284c7',
                            color: '#ffffff',
                            fontSize: '13px',
                            fontWeight: 700,
                            cursor: isSaving ? 'not-allowed' : 'pointer',
                            boxShadow: '0 2px 6px rgba(2, 132, 199, 0.3)',
                            transition: 'background 0.2s'
                        }}
                    >
                        {isSaving ? '저장 중...' : '💾 베타 종료 예약 저장'}
                    </button>

                    {policy?.betaEndDate && (
                        <button
                            onClick={handleClearSchedule}
                            disabled={isSaving}
                            style={{
                                padding: '9px 14px',
                                borderRadius: '8px',
                                border: '1px solid #cbd5e1',
                                background: '#ffffff',
                                color: '#64748b',
                                fontSize: '13px',
                                fontWeight: 600,
                                cursor: isSaving ? 'not-allowed' : 'pointer'
                            }}
                        >
                            ✕ 예약 일정 해제
                        </button>
                    )}
                </div>
            </div>

            {/* 원클릭 전환 제어 패널 */}
            <div style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                padding: '20px'
            }}>
                <h3 style={{ margin: '0 0 12px 0', fontSize: '15px', color: '#1e293b' }}>
                    ⚙️ 부스트 모드 원클릭 전환 스위치
                </h3>
                <p style={{ margin: '0 0 16px 0', fontSize: '13px', color: '#64748b' }}>
                    아래 버튼을 클릭하여 전체 크롬 확장프로그램 팝업 및 백엔드 채굴 엔진의 보너스 상한을 즉각 변경할 수 있습니다.
                </p>

                <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap' }}>
                    <button
                        onClick={() => handleToggleMode(true)}
                        disabled={isSaving || isBeta}
                        style={{
                            padding: '12px 20px',
                            borderRadius: '10px',
                            border: 'none',
                            fontSize: '14px',
                            fontWeight: 700,
                            cursor: isBeta ? 'not-allowed' : 'pointer',
                            backgroundColor: isBeta ? '#94a3b8' : '#2563eb',
                            color: '#ffffff',
                            boxShadow: isBeta ? 'none' : '0 2px 4px rgba(37, 99, 235, 0.3)',
                            transition: 'all 0.2s ease'
                        }}
                    >
                        {isBeta ? '✓ 현재 30% 베타 모드 가동 중' : '🚀 30% 클로즈 베타 모드로 전환'}
                    </button>

                    <button
                        onClick={() => handleToggleMode(false)}
                        disabled={isSaving || !isBeta}
                        style={{
                            padding: '12px 20px',
                            borderRadius: '10px',
                            border: 'none',
                            fontSize: '14px',
                            fontWeight: 700,
                            cursor: !isBeta ? 'not-allowed' : 'pointer',
                            backgroundColor: !isBeta ? '#94a3b8' : '#dc2626',
                            color: '#ffffff',
                            boxShadow: !isBeta ? 'none' : '0 2px 4px rgba(220, 38, 38, 0.3)',
                            transition: 'all 0.2s ease'
                        }}
                    >
                        {!isBeta ? '✓ 현재 10% 정규 모드 가동 중' : '🛡️ 베타 종료 ➡️ 10% 정규 운영으로 전환'}
                    </button>
                </div>
            </div>
        </div>
    );
};

export default ExtensionPolicyManager;
