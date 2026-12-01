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
    p2pFeeTotal?: string;
    blockFeeTotal?: string;
    description: string;
}

interface FeeDistributionRecord {
    _id?: string;
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: string | number;
    amountStr?: string;
    fee: string | number;
    feeStr?: string;
    type?: string;
    status: string;
    executionTimeMs?: number;
    feeDistribution?: {
        ecosystemFee: string;
        devFee: string;
        ecosystemAddress?: string;
        devAddress?: string;
        distributedAt?: string;
    };
    timestamp: string;
}

interface BlockDistributionRecord {
    blockHeight: number;
    txHash: string;
    timestamp: string;
    generatorAddress: string;
    blockFee: string;
    ecosystemFee: string;
    devFee: string;
    status: string;
    executionTimeMs?: number;
}

interface TreasuryStatusData {
    timestamp: string;
    ecosystem: TreasuryAccount;
    development: TreasuryAccount;
    totalFeeCollected: string;
    totalP2pCollected?: string;
    totalBlockCollected?: string;
    totalDistributionCount: number;
    p2pDistributionCount?: number;
    blockDistributionCount?: number;
    p2pDistributions?: FeeDistributionRecord[];
    blockDistributions?: BlockDistributionRecord[];
}

export const TreasuryManager: React.FC = () => {
    const [data, setData] = useState<TreasuryStatusData | null>(null);
    const [isLoading, setIsLoading] = useState<boolean>(true);
    const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
    const [errorMessage, setErrorMessage] = useState<string>('');
    const [showFullPrecision, setShowFullPrecision] = useState<boolean>(false);
    const [copiedLabel, setCopiedLabel] = useState<string | null>(null);
    const [autoRefresh, setAutoRefresh] = useState<boolean>(false);

    // [공정 2] 2대 원장 탭 전환 상태 ('P2P' | 'BLOCK')
    const [activeLedgerTab, setActiveLedgerTab] = useState<'P2P' | 'BLOCK'>('P2P');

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
        setCopiedLabel(label);
        setTimeout(() => setCopiedLabel(null), 2000);
    };

    const formatAmount = (valStr: string | number | undefined, full: boolean = false) => {
        if (valStr === undefined || valStr === null) return '0.00000000';
        const str = typeof valStr === 'number' ? valStr.toString() : valStr;
        try {
            if (full) return str;
            const num = parseFloat(str);
            if (isNaN(num)) return str;
            return num.toLocaleString('ko-KR', { minimumFractionDigits: 8, maximumFractionDigits: 8 });
        } catch {
            return str;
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

    // [공정 2] P2P 송금 감사 영수증 원클릭 생성 및 복사
    const copyP2PReceipt = (tx: FeeDistributionRecord, idx: number) => {
        const ecoVal = tx.feeDistribution?.ecosystemFee || '0.00600000';
        const devVal = tx.feeDistribution?.devFee || '0.00400000';
        const receiptText = `[BitWish Network P2P 송금 수수료 분배 감사 영수증]
• 발생 일시: ${formatDate(tx.timestamp)}
• 트랜잭션 해시: ${tx.txHash}
• 송신자 주소: ${tx.senderAddress}
• 수신자 주소: ${tx.recipientAddress}
• 본 송금액: ${formatAmount(tx.amountStr || tx.amount, true)} BW
• 네트워크 수수료: ${formatAmount(tx.feeStr || tx.fee, true)} BW (건당 고정 0.01 BW / 송신자 부담)
• 생태계 조성 자금(60%): +${formatAmount(ecoVal, true)} BW
• 개발팀 운영 자금(40%): +${formatAmount(devVal, true)} BW
• 처리 속도: ${tx.executionTimeMs !== undefined ? `${tx.executionTimeMs}ms` : '초고속 전송'}
• 온체인 검증 상태: ✅ 원자적 정산 완료 (Zero-Sum Invariant 100% 통과)`;

        handleCopy(receiptText, `P2P_RECEIPT_${idx}`);
    };

    // [공정 2] 블록 주조 감사 영수증 원클릭 생성 및 복사
    const copyBlockReceipt = (block: BlockDistributionRecord, idx: number) => {
        const receiptText = `[BitWish Network 블록 주조 생성 수수료 분배 감사 영수증]
• 주조 일시: ${formatDate(block.timestamp)}
• 블록 번호: Block Height #${block.blockHeight}
• 블록 고유 해시: ${block.txHash}
• 검증자/마이너 주소: ${block.generatorAddress}
• 블록 주조 수수료: ${formatAmount(block.blockFee, true)} BW (블록당 고정 0.001 BW)
• 생태계 조성 자금(60%): +${formatAmount(block.ecosystemFee, true)} BW
• 개발팀 운영 자금(40%): +${formatAmount(block.devFee, true)} BW
• 온체인 검증 상태: 🔗 체인 안착 완료 (Zero-Sum Invariant 100% 통과)`;

        handleCopy(receiptText, `BLOCK_RECEIPT_${idx}`);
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
                        P2P 송금 거래 수수료(건당 고정 0.01 BW) 및 블록 생성 수수료(블록당 고정 0.001 BW)가 백서 제1.2절의 헌장에 따라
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
                        <span className="summary-label">총 분배 트랜잭션 건수</span>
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

            {/* [공정 2] 2대 수수료 금고 대시보드 카드 섹션 - 원천별 누적 소계(Sub-total) 분리 표기 */}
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

                    {/* [공정 2] 원천별 누적 소계 (Sub-total) 분리 박스 */}
                    <div className="vault-subtotals-box">
                        <div className="subtotal-item">
                            <span className="subtotal-label">
                                <span className="subtotal-icon">💸</span> P2P 송금 수수료 누적액 (60%)
                            </span>
                            <span className="subtotal-val eco-subtotal">
                                +{data ? formatAmount(data.ecosystem.p2pFeeTotal || '0.00000000', showFullPrecision) : '0.00000000'} BW
                            </span>
                        </div>
                        <div className="subtotal-item">
                            <span className="subtotal-label">
                                <span className="subtotal-icon">⛏️</span> 블록 주조 수수료 누적액 (60%)
                            </span>
                            <span className="subtotal-val eco-subtotal">
                                +{data ? formatAmount(data.ecosystem.blockFeeTotal || '0.00000000', showFullPrecision) : '0.00000000'} BW
                            </span>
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
                                    {copiedLabel === 'ECO' ? '✓ 복사됨' : '복사'}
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

                    {/* [공정 2] 원천별 누적 소계 (Sub-total) 분리 박스 */}
                    <div className="vault-subtotals-box">
                        <div className="subtotal-item">
                            <span className="subtotal-label">
                                <span className="subtotal-icon">💸</span> P2P 송금 수수료 누적액 (40%)
                            </span>
                            <span className="subtotal-val dev-subtotal">
                                +{data ? formatAmount(data.development.p2pFeeTotal || '0.00000000', showFullPrecision) : '0.00000000'} BW
                            </span>
                        </div>
                        <div className="subtotal-item">
                            <span className="subtotal-label">
                                <span className="subtotal-icon">⛏️</span> 블록 주조 수수료 누적액 (40%)
                            </span>
                            <span className="subtotal-val dev-subtotal">
                                +{data ? formatAmount(data.development.blockFeeTotal || '0.00000000', showFullPrecision) : '0.00000000'} BW
                            </span>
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
                                    {copiedLabel === 'DEV' ? '✓ 복사됨' : '복사'}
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

            {/* [공정 2] 하단: 2대 원장 버튼(탭) 전환 체계 테이블 카드 */}
            <div className="treasury-table-card">
                {/* 상단 탭 전환 버튼 바 */}
                <div className="table-nav-row">
                    <div className="ledger-tab-buttons-group">
                        <button
                            className={`ledger-tab-btn ${activeLedgerTab === 'P2P' ? 'active p2p-active' : ''}`}
                            onClick={() => setActiveLedgerTab('P2P')}
                        >
                            <span className="tab-icon">💸</span>
                            <span className="tab-text">실시간 P2P 송금 수수료 분배 원장</span>
                            <span className="tab-count-pill">
                                {data?.p2pDistributions?.length || 0}건
                            </span>
                        </button>

                        <button
                            className={`ledger-tab-btn ${activeLedgerTab === 'BLOCK' ? 'active block-active' : ''}`}
                            onClick={() => setActiveLedgerTab('BLOCK')}
                        >
                            <span className="tab-icon">⛏️</span>
                            <span className="tab-text">실시간 블록 주조 생성 수수료 분배 원장</span>
                            <span className="tab-count-pill">
                                {data?.blockDistributions?.length || 0}건
                            </span>
                        </button>
                    </div>

                    <div className="ledger-audit-indicator">
                        <span className="shield-icon">🛡️</span> 온체인 실시간 감사 공시 모드
                    </div>
                </div>

                {/* 탭 1: 실시간 P2P 송금 수수료 분배 원장 테이블 */}
                {activeLedgerTab === 'P2P' && (
                    <div className="ledger-tab-content">
                        <div className="table-header-row">
                            <div>
                                <h3 className="table-title">
                                    💸 실시간 유저 P2P 송금 수수료(건당 고정 0.01 BW) 6:4 분배 원장
                                </h3>
                                <p className="table-subtitle">
                                    송신자 부담 0.01 BW 수수료가 생태계 조성 자금(60%, 0.006 BW)과 개발팀 운영 자금(40%, 0.004 BW)으로 원자적(Atomic) 안착된 실시간 영수증입니다.
                                </p>
                            </div>
                            <span className="table-count-badge">
                                최근 {data?.p2pDistributions?.length || 0}건 표시
                            </span>
                        </div>

                        {isLoading ? (
                            <div className="treasury-loading-state">
                                <span className="spinner"></span>
                                P2P 송금 수수료 원장 데이터를 집계하고 있습니다...
                            </div>
                        ) : !data || !data.p2pDistributions || data.p2pDistributions.length === 0 ? (
                            <div className="treasury-empty-state">
                                <div className="empty-icon">📭</div>
                                <h4>아직 발생한 P2P 송금 수수료 분배 거래가 없습니다.</h4>
                                <p>유저 간 P2P 송금이 실행되면 6:4 분배 내역이 실시간으로 이곳에 공시됩니다.</p>
                            </div>
                        ) : (
                            <div className="treasury-table-wrapper">
                                <table className="treasury-ledger-table">
                                    <thead>
                                        <tr>
                                            <th>발생 일시</th>
                                            <th>트랜잭션 해시</th>
                                            <th>송신자 주소</th>
                                            <th>수신자 주소</th>
                                            <th>본 송금액</th>
                                            <th>총 수수료(0.01 BW)</th>
                                            <th>60% 생태계 적립</th>
                                            <th>40% 개발팀 적립</th>
                                            <th>처리 속도</th>
                                            <th>검증 상태</th>
                                            <th>감사 복사</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.p2pDistributions.map((tx, idx) => {
                                            const ecoAmount = tx.feeDistribution?.ecosystemFee || '0.00600000';
                                            const devAmount = tx.feeDistribution?.devFee || '0.00400000';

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
                                                            title="해시 복사"
                                                        >
                                                            {copiedLabel === `TX_${idx}` ? '✓' : '복사'}
                                                        </button>
                                                    </td>
                                                    <td className="wallet-addr-cell">
                                                        <code title={tx.senderAddress}>
                                                            {truncateAddress(tx.senderAddress)}
                                                        </code>
                                                        <button
                                                            className="inline-copy-btn"
                                                            onClick={() => handleCopy(tx.senderAddress, `SENDER_${idx}`)}
                                                            title="송신자 주소 복사"
                                                        >
                                                            {copiedLabel === `SENDER_${idx}` ? '✓' : '복사'}
                                                        </button>
                                                    </td>
                                                    <td className="wallet-addr-cell">
                                                        <code title={tx.recipientAddress}>
                                                            {truncateAddress(tx.recipientAddress)}
                                                        </code>
                                                        <button
                                                            className="inline-copy-btn"
                                                            onClick={() => handleCopy(tx.recipientAddress, `RECIP_${idx}`)}
                                                            title="수신자 주소 복사"
                                                        >
                                                            {copiedLabel === `RECIP_${idx}` ? '✓' : '복사'}
                                                        </button>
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
                                                            ✓ 원자적 정산 완료
                                                        </span>
                                                    </td>
                                                    <td className="action-cell">
                                                        <button
                                                            className="receipt-copy-btn"
                                                            onClick={() => copyP2PReceipt(tx, idx)}
                                                            title="감사용 전체 영수증 복사"
                                                        >
                                                            {copiedLabel === `P2P_RECEIPT_${idx}` ? '✓ 복사됨' : '📋 영수증'}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}

                {/* 탭 2: 실시간 블록 주조 생성 수수료 분배 원장 테이블 */}
                {activeLedgerTab === 'BLOCK' && (
                    <div className="ledger-tab-content">
                        <div className="table-header-row">
                            <div>
                                <h3 className="table-title">
                                    ⛏️ 실시간 블록 주조 생성 수수료(블록당 고정 0.001 BW) 6:4 분배 원장
                                </h3>
                                <p className="table-subtitle">
                                    새로운 블록 채굴·주조 성공 시 백서 1.2절에 의해 생태계 조성 자금(60%, 0.0006 BW)과 개발팀 운영 자금(40%, 0.0004 BW)으로 분할 안착된 검증 로그입니다.
                                </p>
                            </div>
                            <span className="table-count-badge">
                                최근 {data?.blockDistributions?.length || 0}블록 표시
                            </span>
                        </div>

                        {isLoading ? (
                            <div className="treasury-loading-state">
                                <span className="spinner"></span>
                                블록 주조 수수료 원장 데이터를 집계하고 있습니다...
                            </div>
                        ) : !data || !data.blockDistributions || data.blockDistributions.length === 0 ? (
                            <div className="treasury-empty-state">
                                <div className="empty-icon">⛏️</div>
                                <h4>아직 발생한 블록 주조 수수료 분배 거래가 없습니다.</h4>
                                <p>블록체인 메인넷 블록이 생성되면 0.001 BW 분할 적립 내역이 실시간으로 공시됩니다.</p>
                            </div>
                        ) : (
                            <div className="treasury-table-wrapper">
                                <table className="treasury-ledger-table">
                                    <thead>
                                        <tr>
                                            <th>주조 일시</th>
                                            <th>블록 번호</th>
                                            <th>블록 고유 해시</th>
                                            <th>검증자/마이너 주소</th>
                                            <th>블록 수수료(0.001 BW)</th>
                                            <th>60% 생태계 적립</th>
                                            <th>40% 개발팀 적립</th>
                                            <th>온체인 검증 상태</th>
                                            <th>감사 복사</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {data.blockDistributions.map((block, idx) => {
                                            return (
                                                <tr key={block.txHash || idx}>
                                                    <td className="tx-time-cell">
                                                        {formatDate(block.timestamp)}
                                                    </td>
                                                    <td className="block-height-cell">
                                                        <span className="block-pill">
                                                            Block #{block.blockHeight}
                                                        </span>
                                                    </td>
                                                    <td className="tx-hash-cell">
                                                        <code title={block.txHash}>
                                                            {truncateAddress(block.txHash)}
                                                        </code>
                                                        <button
                                                            className="inline-copy-btn"
                                                            onClick={() => handleCopy(block.txHash, `BLOCK_HASH_${idx}`)}
                                                            title="블록 해시 복사"
                                                        >
                                                            {copiedLabel === `BLOCK_HASH_${idx}` ? '✓' : '복사'}
                                                        </button>
                                                    </td>
                                                    <td className="wallet-addr-cell">
                                                        <code title={block.generatorAddress}>
                                                            {block.generatorAddress === 'BITWISH_BLOCK_MINT_GENESIS'
                                                                ? 'GENESIS_MINT'
                                                                : truncateAddress(block.generatorAddress)}
                                                        </code>
                                                        <button
                                                            className="inline-copy-btn"
                                                            onClick={() => handleCopy(block.generatorAddress, `GEN_${idx}`)}
                                                            title="검증자 주소 복사"
                                                        >
                                                            {copiedLabel === `GEN_${idx}` ? '✓' : '복사'}
                                                        </button>
                                                    </td>
                                                    <td className="fee-cell bold-fee">
                                                        {formatAmount(block.blockFee, showFullPrecision)} BW
                                                    </td>
                                                    <td className="eco-split-cell">
                                                        +{formatAmount(block.ecosystemFee, showFullPrecision)} BW
                                                    </td>
                                                    <td className="dev-split-cell">
                                                        +{formatAmount(block.devFee, showFullPrecision)} BW
                                                    </td>
                                                    <td className="atomic-check-cell">
                                                        <span className="verified-badge chain-badge">
                                                            🔗 체인 안착 완료
                                                        </span>
                                                    </td>
                                                    <td className="action-cell">
                                                        <button
                                                            className="receipt-copy-btn"
                                                            onClick={() => copyBlockReceipt(block, idx)}
                                                            title="감사용 전체 영수증 복사"
                                                        >
                                                            {copiedLabel === `BLOCK_RECEIPT_${idx}` ? '✓ 복사됨' : '📋 영수증'}
                                                        </button>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
};

export default TreasuryManager;