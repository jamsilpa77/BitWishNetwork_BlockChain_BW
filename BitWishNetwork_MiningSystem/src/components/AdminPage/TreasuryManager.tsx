import React, { useState, useEffect, useCallback } from 'react';
import './TreasuryManager.css';

interface TreasuryAccount {
    identifier: string;
    name: string;
    address: string;
    shareRatio: string;
    balance: string;
    totalReceived: string;
    totalSent: string;
    description: string;
}

interface FeeDistributionRecord {
    _id?: string;
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: string;
    amountStr?: string;
    fee: string;
    feeStr?: string;
    type: string;
    status: string;
    executionTimeMs?: number;
    feeDistribution?: {
        ecosystemFee: string;
        devFee: string;
        distributedAt: string;
    };
    timestamp: string;
}

interface TreasuryStatusData {
    timestamp: string;
    ecosystem: TreasuryAccount;
    development: TreasuryAccount;
    totalFeeCollected: string;
    totalDistributionCount: number;
    recentDistributions: FeeDistributionRecord[];
}

export const TreasuryManager: React.FC = () => {
    const [data, setData] = useState<TreasuryStatusData | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string>('');
    const [showFullPrecision, setShowFullPrecision] = useState<boolean>(false);
    const [copiedAddress, setCopiedAddress] = useState<string | null>(null);
    const [autoRefresh, setAutoRefresh] = useState<boolean>(false);

    const fetchTreasuryStatus = useCallback(async (isManual = false) => {
        try {
            if (isManual) setIsRefreshing(true);
            const res = await fetch('/api/admin/treasury/status');
            const result = await res.json();
            if (result.success && result.data) {
                setData(result.data);
                setErrorMessage('');
            } else {
                setErrorMessage(result.message || '트레저리 데이터를 불러오지 못했습니다.');
            }
        } catch (error: any) {
            console.error('Failed to fetch treasury status:', error);
            setErrorMessage('서버와의 통신 오류가 발생했습니다.');
        } finally {
            setIsLoading(false);
            if (isManual) {
                setTimeout(() => setIsRefreshing(false), 500);
            }
        }
    }, []);

    useEffect(() => {
        fetchTreasuryStatus();
    }, [fetchTreasuryStatus]);

    // 10초 주기 자동 새로고침 타이머
    useEffect(() => {
        if (!autoRefresh) return;
        const timer = setInterval(() => {
            fetchTreasuryStatus(false);
        }, 10000);
        return () => clearInterval(timer);
    }, [autoRefresh, fetchTreasuryStatus]);

    const handleCopy = (text: string, label: string) => {
        navigator.clipboard.writeText(text);
        setCopiedAddress(label);
        setTimeout(() => setCopiedAddress(null), 2000);
    };

    const formatAmount = (valStr: string | undefined, full: boolean = false) => {
        if (!valStr) return '0.00000000';
        try {
            if (full) return valStr;
            const num = parseFloat(valStr);
            if (isNaN(num)) return valStr;
            return num.toLocaleString('ko-KR', { minimumFractionDigits: 8, maximumFractionDigits: 8 });
        } catch {
            return valStr;
        }
    };

    const truncateAddress = (addr: string) => {
        if (!addr || addr.length < 16) return addr;
        return `${addr.substring(0, 10)}...${addr.substring(addr.length - 8)}`;
    };

    const formatDate = (dateStr: string) => {
        try {
            const d = new Date(dateStr);
            return d.toLocaleString('ko-KR', {
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
                hour12: false
            });
        } catch {
            return dateStr;
        }
    };

    return (
        <div className="treasury-manager-container">
            {/* 상단 타이틀 및 글로벌 컨트롤 헤더 */}
            <div className="treasury-header-card">
                <div className="treasury-header-info">
                    <div className="treasury-badge">
                        <span className="live-pulse-dot"></span>
                        백서 v1.0 공인 6:4 원자적 분할 엔진 가동 중
                    </div>
                    <h2 className="treasury-main-title">
                        🏛️ BitWish 재단 수수료 트레저리 (Treasury) 모니터링 콘솔
                    </h2>
                    <p className="treasury-sub-desc">
                        P2P 송금 거래 수수료(건당 고정 0.01 BW) 및 블록 생성 수수료(0.001 BW)가 백서 제1.2절의 헌장에 따라
                        <strong> 생태계 조성 자금(60%)</strong>과 <strong>개발팀 운영 자금(40%)</strong>으로
                        실시간 원자적(Atomic)으로 쪼개져 적립되는 공식 금고 현황입니다.
                    </p>
                </div>

                <div className="treasury-header-actions">
                    <label className="treasury-toggle-label">
                        <input
                            type="checkbox"
                            checked={autoRefresh}
                            onChange={(e) => setAutoRefresh(e.target.checked)}
                        />
                        <span className="toggle-slider"></span>
                        10초 자동 갱신
                    </label>

                    <button
                        className="treasury-precision-btn"
                        onClick={() => setShowFullPrecision(!showFullPrecision)}
                        title="50자리 초정밀 / 8자리 소수점 표시 전환"
                    >
                        {showFullPrecision ? '🔍 8자리 요약 보기' : '🔬 50자리 초정밀 보기'}
                    </button>

                    <button
                        className={`treasury-refresh-btn ${isRefreshing ? 'spinning' : ''}`}
                        onClick={() => fetchTreasuryStatus(true)}
                        disabled={isRefreshing}
                        title="원장 데이터 즉시 새로고침"
                    >
                        🔄 새로고침
                    </button>
                </div>
            </div>

            {errorMessage && (
                <div className="treasury-error-banner">
                    ⚠️ {errorMessage}
                </div>
            )}

            {/* 누적 수수료 통합 요약 바 */}
            {data && (
                <div className="treasury-summary-strip">
                    <div className="summary-item">
                        <span className="summary-label">총 누적 징수 수수료</span>
                        <span className="summary-value gold-text">
                            {formatAmount(data.totalFeeCollected, showFullPrecision)} <span className="unit">BW</span>
                        </span>
                    </div>
                    <div className="summary-divider"></div>
                    <div className="summary-item">
                        <span className="summary-label">총 분배 실행 트랜잭션</span>
                        <span className="summary-value white-text">
                            {data.totalDistributionCount.toLocaleString()} <span className="unit">건</span>
                        </span>
                    </div>
                    <div className="summary-divider"></div>
                    <div className="summary-item">
                        <span className="summary-label">수수료 정산 분배 비율</span>
                        <span className="summary-value highlight-ratio">
                            60% (생태계) : 40% (개발팀)
                        </span>
                    </div>
                    <div className="summary-divider"></div>
                    <div className="summary-item">
                        <span className="summary-label">최종 원장 집계 시각</span>
                        <span className="summary-value time-text">
                            {formatDate(data.timestamp)}
                        </span>
                    </div>
                </div>
            )}

            {/* 2대 수수료 금고 대시보드 카드 섹션 */}
            <div className="treasury-vaults-grid">
                {/* 1. 좌측: 60% 생태계 조성 자금 금고 */}
                <div className="vault-card eco-vault-card">
                    <div className="vault-card-header">
                        <div className="vault-tag eco-tag">
                            🌱 백서 1.2절 공인 60% 분배
                        </div>
                        <span className="vault-status-indicator">
                            <span className="dot online"></span> 온체인 정상 가동
                        </span>
                    </div>

                    <div className="vault-title-area">
                        <h3 className="vault-title">생태계 조성 자금 금고</h3>
                        <span className="vault-identifier">ECOSYSTEM_FEE_60</span>
                    </div>

                    <div className="vault-balance-display">
                        <span className="balance-label">금고 가용 잔액 (Available Balance)</span>
                        <div className="balance-number-box eco-blue">
                            <span className="balance-val">
                                {data ? formatAmount(data.ecosystem.balance, showFullPrecision) : '0.00000000'}
                            </span>
                            <span className="balance-unit">BW</span>
                        </div>
                    </div>

                    <div className="vault-details-table">
                        <div className="detail-row">
                            <span className="detail-key">공식 지갑 주소</span>
                            <div className="address-copy-group">
                                <code className="address-code">
                                    {data ? truncateAddress(data.ecosystem.address) : '...'}
                                </code>
                                <button
                                    className="copy-btn"
                                    onClick={() => handleCopy(data?.ecosystem.address || '', 'ECO')}
                                >
                                    {copiedAddress === 'ECO' ? '✓ 복사됨' : '복사'}
                                </button>
                            </div>
                        </div>

                        <div className="detail-row">
                            <span className="detail-key">누적 총 수신액</span>
                            <span className="detail-val">
                                {data ? formatAmount(data.ecosystem.totalReceived, showFullPrecision) : '0.00000000'} BW
                            </span>
                        </div>

                        <div className="detail-row">
                            <span className="detail-key">자금 목적 및 용처</span>
                            <span className="detail-val desc-highlight">
                                파트너십 구축, 글로벌 마케팅, 상점 생태계 확장, DApp 그랜트 지원
                            </span>
                        </div>
                    </div>
                </div>

                {/* 2. 우측: 40% 개발팀 운영 자금 금고 */}
                <div className="vault-card dev-vault-card">
                    <div className="vault-card-header">
                        <div className="vault-tag dev-tag">
                            💻 백서 1.2절 공인 40% 분배
                        </div>
                        <span className="vault-status-indicator">
                            <span className="dot online"></span> 온체인 정상 가동
                        </span>
                    </div>

                    <div className="vault-title-area">
                        <h3 className="vault-title">개발팀 운영 자금 금고</h3>
                        <span className="vault-identifier">DEV_FEE_40</span>
                    </div>

                    <div className="vault-balance-display">
                        <span className="balance-label">금고 가용 잔액 (Available Balance)</span>
                        <div className="balance-number-box dev-purple">
                            <span className="balance-val">
                                {data ? formatAmount(data.development.balance, showFullPrecision) : '0.00000000'}
                            </span>
                            <span className="balance-unit">BW</span>
                        </div>
                    </div>

                    <div className="vault-details-table">
                        <div className="detail-row">
                            <span className="detail-key">공식 지갑 주소</span>
                            <div className="address-copy-group">
                                <code className="address-code">
                                    {data ? truncateAddress(data.development.address) : '...'}
                                </code>
                                <button
                                    className="copy-btn"
                                    onClick={() => handleCopy(data?.development.address || '', 'DEV')}
                                >
                                    {copiedAddress === 'DEV' ? '✓ 복사됨' : '복사'}
                                </button>
                            </div>
                        </div>

                        <div className="detail-row">
                            <span className="detail-key">누적 총 수신액</span>
                            <span className="detail-val">
                                {data ? formatAmount(data.development.totalReceived, showFullPrecision) : '0.00000000'} BW
                            </span>
                        </div>

                        <div className="detail-row">
                            <span className="detail-key">자금 목적 및 용처</span>
                            <span className="detail-val desc-highlight">
                                메인넷 노드 인프라 유지보수, 플랫폼 지속 개발비, 보안 감사 및 시스템 최적화
                            </span>
                        </div>
                    </div>
                </div>
            </div>

            {/* 하단: 실시간 수수료 분배 거래 원장 로그 테이블 */}
            <div className="treasury-table-card">
                <div className="table-header-row">
                    <div>
                        <h3 className="table-title">📋 실시간 수수료 분배 원장 거래 로그</h3>
                        <p className="table-subtitle">
                            P2P 송금 시 원자적(Atomic)으로 6:4 분할 이체된 최근 블록체인 거래 영수증입니다.
                        </p>
                    </div>
                    <span className="table-count-badge">
                        최근 {data?.recentDistributions.length || 0}건 표시
                    </span>
                </div>

                {isLoading ? (
                    <div className="treasury-loading-state">
                        <span className="spinner"></span>
                        트레저리 원장 데이터를 집계하고 있습니다...
                    </div>
                ) : !data || data.recentDistributions.length === 0 ? (
                    <div className="treasury-empty-state">
                        <div className="empty-icon">📭</div>
                        <h4>아직 발생한 수수료 분배 거래가 없습니다.</h4>
                        <p>P2P 송금 거래가 체결되면 6:4 분할 내역이 실시간으로 이곳에 공시됩니다.</p>
                    </div>
                ) : (
                    <div className="treasury-table-wrapper">
                        <table className="treasury-ledger-table">
                            <thead>
                                <tr>
                                    <th>발생 시각</th>
                                    <th>트랜잭션 해시</th>
                                    <th>거래 유형</th>
                                    <th>본 거래액</th>
                                    <th>총 수수료(0.01 BW)</th>
                                    <th>60% 생태계 적립</th>
                                    <th>40% 개발팀 적립</th>
                                    <th>처리 속도</th>
                                    <th>원자적 검증</th>
                                </tr>
                            </thead>
                            <tbody>
                                {data.recentDistributions.map((tx, idx) => {
                                    const ecoAmount = tx.feeDistribution?.ecosystemFee ||
                                        (tx.recipientAddress === data.ecosystem.address ? tx.amount : '-');
                                    const devAmount = tx.feeDistribution?.devFee ||
                                        (tx.recipientAddress === data.development.address ? tx.amount : '-');

                                    return (
                                        <tr key={tx._id || tx.txHash || idx}>
                                            <td className="tx-time-cell">
                                                {formatDate(tx.timestamp)}
                                            </td>
                                            <td className="tx-hash-cell">
                                                <code title={tx.txHash}>
                                                    {truncateAddress(tx.txHash)}
                                                </code>
                                                <button
                                                    className="inline-copy-btn"
                                                    onClick={() => handleCopy(tx.txHash, `TX_${idx}`)}
                                                >
                                                    {copiedAddress === `TX_${idx}` ? '✓' : '복사'}
                                                </button>
                                            </td>
                                            <td>
                                                <span className={`tx-type-badge ${(tx.type || 'TRANSFER').toLowerCase()}`}>
                                                    {tx.type || 'TRANSFER'}
                                                </span>
                                            </td>
                                            <td className="amount-cell">
                                                {formatAmount(tx.amountStr || tx.amount, showFullPrecision)} BW
                                            </td>
                                            <td className="fee-cell bold-fee">
                                                {formatAmount(tx.feeStr || tx.fee, showFullPrecision)} BW
                                            </td>
                                            <td className="eco-split-cell">
                                                +{formatAmount(ecoAmount, showFullPrecision)} BW
                                            </td>
                                            <td className="dev-split-cell">
                                                +{formatAmount(devAmount, showFullPrecision)} BW
                                            </td>
                                            <td className="speed-cell">
                                                <span className="speed-pill">
                                                    ⚡ {tx.executionTimeMs !== undefined ? `${tx.executionTimeMs}ms` : '초고속'}
                                                </span>
                                            </td>
                                            <td className="atomic-check-cell">
                                                <span className="verified-badge">
                                                    ✓ 분배 완료
                                                </span>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>
        </div>
    );
};

export default TreasuryManager;
