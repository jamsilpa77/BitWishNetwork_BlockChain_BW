/**
 * BitWishNetwork BW 블록 익스플로러
 * 
 * ⚠️ 중요 준수 사항: 전역 모달, 공통 변수 함수 절대 포함하지 않는다
 * ✅ 모든 파일 첫 줄부터 주석에 절대 준수사항 명시 추가
 * ✅ 50단위 부동소수점 정밀 계산형식으로 구현 하지만 UI 홈페이지 이미지상 소수즘 8자리만 표기한다.
 */

import React, { useState, useEffect } from 'react';
import axios from 'axios';
import './ExplorerPage.css';
import { LanguageManager } from '../../utils/LanguageManager/LanguageManager';
import { apiService } from '../../services/ApiService';

interface TransactionRecord {
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: number;
    amountStr?: string;
    fee: number;
    feeStr?: string;
    network?: 'MAINNET' | 'TESTNET';
    executionTimeMs?: number;
    timestamp: Date;
    status: string;
    type?: string;
    blockHeight?: number | null;
    blockHash?: string | null;
    merkleRoot?: string | null;
    nonce?: number | null;
}

interface Block {
    header: {
        blockHeight: number;
        timestamp: number;
        previousHash: string;
        merkleRoot: string;
        miner?: string;
        validator?: string;
        blockReward?: number | string;
        nonce?: number;
    };
    hash: string;
}

const ExplorerPage: React.FC = () => {
    const [blocks, setBlocks] = useState<Block[]>([]);
    const [p2pTransactions, setP2pTransactions] = useState<TransactionRecord[]>([]);
    const [loading, setLoading] = useState(true);
    const [darkMode, setDarkMode] = useState(localStorage.getItem('bw-theme') === 'dark');

    const [languageManager] = useState(() => new LanguageManager());
    const [currentLang, setCurrentLang] = useState(localStorage.getItem('bw_lang') || 'ko');
    const [expandedTx, setExpandedTx] = useState<string | null>(null);
    const [globalStats, setGlobalStats] = useState({ totalUsers: 0 });
    const [activeExplorerTab, setActiveExplorerTab] = useState<'MAINNET' | 'TESTNET'>('MAINNET');
    const [viewMode, setViewMode] = useState<'main' | 'all'>('main'); // [4단계] 뷰 모드 추가
    const [searchQuery, setSearchQuery] = useState(''); // [4단계] 검색어 상태
    const [currentPage, setCurrentPage] = useState(1); // [4단계] 현재 페이지
    const [totalPages, setTotalPages] = useState(1); // [4단계] 전체 페이지
    const [searchResult, setSearchResult] = useState<any>(null); // [4단계] 검색 결과
    const [mainSearchResult, setMainSearchResult] = useState<any>(null); // [공정 2] 메인 검색창 대기자 검색 결과
    const [isMigrationGlobalActive, setIsMigrationGlobalActive] = useState<boolean>(false); // [공정 2] 재단 이관 게이트 상태
    const [showAuditModal, setShowAuditModal] = useState<boolean>(false); // [공정 2] 기금 지갑 투명성 감사 모달
    const [showBlocksModal, setShowBlocksModal] = useState<boolean>(false); // [공정 2] 최근 생성 블록 전체보기 모달
    const [allBlocks, setAllBlocks] = useState<Block[]>([]);
    const [blocksPage, setBlocksPage] = useState<number>(1);
    const [blocksTotalPages, setBlocksTotalPages] = useState<number>(1);
    const [blocksLoading, setBlocksLoading] = useState<boolean>(false);
    const [selectedBlockDetail, setSelectedBlockDetail] = useState<any>(null);
    const [blockDetailLoading, setBlockDetailLoading] = useState<boolean>(false);

    const openBlockDetailModal = async (height: number, network: 'MAINNET' | 'TESTNET' = 'MAINNET') => {
        setBlockDetailLoading(true);
        setSelectedBlockDetail({ blockHeight: height, network, loading: true });
        try {
            const apiBase = (typeof window !== 'undefined' && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
                ? ''
                : ((process.env as any).REACT_APP_API_URL || 'https://bitwishnetworkblockchainbw-production.up.railway.app');
            const resp = await axios.get(`${apiBase}/api/stats/block/${height}?network=${network}`);
            if (resp.data?.success && resp.data?.data) {
                setSelectedBlockDetail({ ...resp.data.data, network });
            } else {
                setSelectedBlockDetail({ blockHeight: height, network, error: '블록 상세 정보를 찾을 수 없습니다.' });
            }
        } catch (err: any) {
            setSelectedBlockDetail({
                blockHeight: height,
                network,
                error: err?.response?.data?.message || '블록 상세 정보를 불러오지 못했습니다.'
            });
        } finally {
            setBlockDetailLoading(false);
        }
    };
    const [currentTime, setCurrentTime] = useState(new Date()); // [3단계] 실시간 타이머 기준 시간
    const [migrationStats, setMigrationStats] = useState({
        totalPaid: '0',
        remainingPool: '13650000000',
        recentMigrations: [] as any[]
    });
    const [fundStats, setFundStats] = useState({
        p2pTransactionFees: '0',
        blockCreationFee: '0',
        totalAccumulatedFees: '0',
        ecosystemFund: '0',
        foundationFund: '0'
    });
    const [partnerPoolStats, setPartnerPoolStats] = useState({
        totalAllocation: '3150000000',
        distributedAmount: '0',
        remainingPool: '3150000000',
        usedPercent: 0
    });

    // [3단계] 1초 단위 리얼타임 타이머 엔진 가동
    useEffect(() => {
        const timer = setInterval(() => {
            setCurrentTime(new Date());
        }, 1000);
        return () => clearInterval(timer);
    }, []);

    // 실시간 P2P 거래 내역 가져오기 [Phase 5 & 공정 3-5]
    const fetchP2pTransactions = async (targetTab: 'MAINNET' | 'TESTNET' = activeExplorerTab) => {
        try {
            const response = await apiService.getLatestTransactions(targetTab);
            if (response.success && Array.isArray(response.data)) {
                setP2pTransactions(response.data);
            } else {
                setP2pTransactions([]);
            }
        } catch (error) {
            console.error('Failed to fetch P2P transactions:', error);
        }
    };

    // 실시간 블록 데이터 가져오기 (유령 /api/testnet/* 404 호출 정리)
    const fetchBlocks = async (page: number = 1, search: string = '', targetTab: 'MAINNET' | 'TESTNET' = activeExplorerTab) => {
        try {
            const blocksUrl = '/api/stats/blocks';
            const statsUrl = '/api/stats/realtime';

            // [4단계] 페이징 및 검색 파라미터 적용
            const migrationStatsUrl = `/api/mining/global-stats?page=${page}&search=${encodeURIComponent(search)}`;

            const response = await axios.get(blocksUrl);
            if (response.data.success && Array.isArray(response.data.data)) {
                setBlocks(response.data.data);
            } else {
                setBlocks([]);
            }

            // [실시간 동기화] 홈페이지 지갑 생성 수 및 2대 공식 금고 누적 기금 연동
            const statsResponse = await axios.get(statsUrl);
            if (statsResponse.data.success) {
                setGlobalStats(statsResponse.data.data);
                const d = statsResponse.data.data;
                setFundStats({
                    p2pTransactionFees: d.p2pTransactionFees ?? '0',
                    blockCreationFee: d.blockCreationFee ?? '0',
                    totalAccumulatedFees: d.totalAccumulatedFees ?? d.blockCreationFee ?? '0',
                    ecosystemFund: d.ecosystemFund ?? '0',
                    foundationFund: d.foundationFund ?? '0'
                });
            }

            // [공정 6] 15% (3,150,000,000 BW) 파트너 풀 집행 현황 연동
            try {
                const partnerPoolRes = await axios.get('/api/partner/pool-stats');
                if (partnerPoolRes.data?.success && partnerPoolRes.data?.data) {
                    setPartnerPoolStats({
                        totalAllocation: partnerPoolRes.data.data.totalAllocation || '3150000000',
                        distributedAmount: partnerPoolRes.data.data.distributedAmount || '0',
                        remainingPool: partnerPoolRes.data.data.remainingPool || '3150000000',
                        usedPercent: Number(partnerPoolRes.data.data.usedPercent || 0)
                    });
                }
            } catch {
                // ignore if partner pool stats unavailable
            }

            // [4단계] 마이너 풀 차감 및 페이징 통계 연동
            const mStatsResponse = await axios.get(migrationStatsUrl);
            if (mStatsResponse.data.success) {
                setMigrationStats({
                    totalPaid: mStatsResponse.data.totalPaid,
                    remainingPool: mStatsResponse.data.remainingPool,
                    recentMigrations: mStatsResponse.data.recentMigrations || []
                });
                setSearchResult(mStatsResponse.data.searchResult || null);
                setTotalPages(mStatsResponse.data.totalPages || 1);
                setCurrentPage(mStatsResponse.data.currentPage || page);
                setIsMigrationGlobalActive(Boolean(mStatsResponse.data.isMigrationGlobalActive));
            }

            // [Phase 5 & 공정 3-5] P2P 거래 내역 동시 동기화 (선택된 탭 기준)
            await fetchP2pTransactions(targetTab);
        } catch (error) {
            console.error('Failed to fetch blockchain data:', error);
            setBlocks([]);
        } finally {
            setLoading(false);
        }
    };

    // [공정 2] 전체 블록 모달 페이징 조회
    const fetchAllBlocks = async (page: number = 1) => {
        setBlocksLoading(true);
        try {
            const res = await axios.get(`/api/stats/blocks?page=${page}&limit=20`);
            if (res.data.success && Array.isArray(res.data.data)) {
                setAllBlocks(res.data.data);
                setBlocksPage(res.data.currentPage || page);
                setBlocksTotalPages(res.data.totalPages || 1);
            }
        } catch (error) {
            console.error('Failed to fetch paginated blocks:', error);
        } finally {
            setBlocksLoading(false);
        }
    };

    // [공정 2] 단일 기준일 max(settledAt, kycVerifiedDate) + 15일 타임락 계산 공통 헬퍼
    const computeTimelockInfo = (item: any) => {
        const kycDate = item?.kycVerifiedDate ? new Date(item.kycVerifiedDate) : null;
        const settledDate = item?.settledAt ? new Date(item.settledAt) : null;
        const kycMs = (kycDate && !isNaN(kycDate.getTime())) ? kycDate.getTime() : 0;
        const settledMs = (settledDate && !isNaN(settledDate.getTime())) ? settledDate.getTime() : 0;
        const baseMs = Math.max(kycMs, settledMs) || Date.now();
        const unlockDate = new Date(baseMs + (15 * 24 * 60 * 60 * 1000));
        const diff = unlockDate.getTime() - currentTime.getTime();
        const isUnlocked = diff <= 0 || item?.migrationStatus === 'UNLOCKED' || item?.migrationStatus === 'MIGRATED';
        const days = Math.floor(Math.max(0, diff) / (1000 * 60 * 60 * 24));
        const hours = Math.floor((Math.max(0, diff) % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
        const mins = Math.floor((Math.max(0, diff) % (1000 * 60 * 60)) / (1000 * 60));
        const secs = Math.floor((Math.max(0, diff) % (1000 * 60)) / 1000);
        return { isUnlocked, days, hours, mins, secs };
    };

    // [4단계 & 공정 2 수복] 통합 검색 실행 엔진 (메인 검색창 대기자 + 블록 + 0x 66자 P2P 해시 통합 검색)
    const handleSearch = async (e: React.FormEvent) => {
        e.preventDefault();
        const query = searchQuery.trim();
        if (!query) {
            setMainSearchResult(null);
            return;
        }

        // A. 마이그레이션 전수 조사 모드일 경우: API 연동 검색
        if (viewMode === 'all') {
            setCurrentPage(1);
            fetchBlocks(1, query);
            return;
        }

        // B. 메인 모드일 경우: 지갑 주소는 대기자 목록 + 블록 동시 검색, 해시는 블록 + P2P 0x 66자 해시 동시 검색
        const isWalletAddress = /^BW[0-9a-fA-F]{40}$/.test(query);
        const isTxHash = /^(0x)?[0-9a-fA-F]{64}$/.test(query);

        if (isWalletAddress) {
            let foundAny = false;
            try {
                const mRes = await axios.get(`/api/mining/global-stats?page=1&search=${encodeURIComponent(query)}`);
                const matched = mRes.data?.searchResult || mRes.data?.recentMigrations?.[0] || null;
                if (matched) {
                    setMainSearchResult(matched);
                    foundAny = true;
                } else {
                    setMainSearchResult(null);
                }
            } catch {
                setMainSearchResult(null);
            }

            const qLower = query.toLowerCase();
            const foundBlock = blocks.find(b =>
                (b.header?.miner || '').toLowerCase() === qLower ||
                (b.header?.validator || '').toLowerCase() === qLower
            );
            if (foundBlock) {
                foundAny = true;
                const element = document.getElementById(`block-${foundBlock.hash}`);
                element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setExpandedTx(foundBlock.hash);
            }

            if (!foundAny) {
                alert(`${t('mining.myWallet')} ${query}\n${t('explorer.searchResultNotFound')}`);
            }
        } else if (isTxHash) {
            setMainSearchResult(null);
            const qLower = query.toLowerCase();
            const foundBlock = blocks.find(b => (b.hash || '').toLowerCase() === qLower);
            if (foundBlock) {
                const element = document.getElementById(`block-${foundBlock.hash}`);
                element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setExpandedTx(foundBlock.hash);
                return;
            }

            const foundP2p = p2pTransactions.find(tx => (tx.txHash || '').toLowerCase() === qLower);
            if (foundP2p) {
                const element = document.getElementById(`tx-${foundP2p.txHash}`);
                element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                setExpandedTx(foundP2p.txHash);
                return;
            }

            // 현재 탭에 없을 경우 메인넷/테스트넷 최신 목록에서 추가 탐색
            for (const net of ['MAINNET', 'TESTNET'] as const) {
                try {
                    const txRes = await apiService.getLatestTransactions(net);
                    if (txRes.success && Array.isArray(txRes.data)) {
                        const hit = txRes.data.find((tx: TransactionRecord) => (tx.txHash || '').toLowerCase() === qLower);
                        if (hit) {
                            setActiveExplorerTab(net);
                            setP2pTransactions(txRes.data);
                            setExpandedTx(hit.txHash);
                            setTimeout(() => {
                                document.getElementById(`tx-${hit.txHash}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                            }, 100);
                            return;
                        }
                    }
                } catch {
                    // ignore and continue
                }
            }

            alert(`Hash: ${query}\n${t('explorer.searchResultNotFound')}`);
        } else {
            alert(t('explorer.invalidQuery'));
        }
    };

    // [4단계] 페이지 변경 함수
    const handlePageChange = (newPage: number) => {
        if (newPage < 1 || newPage > totalPages) return;
        setLoading(true);
        setCurrentPage(newPage);
        fetchBlocks(newPage, searchQuery);
    };

    useEffect(() => {
        // 모드 전환 시 로딩 상태 강제 발동 (데이터 초기화 보증)
        setLoading(true);

        // [최종 보강] Mount 시점 전역 설정 강제 동기화 (Key 정격화)
        const savedTheme = localStorage.getItem('bw-theme');
        const savedLang = localStorage.getItem('bw_lang') || 'ko';

        // 테마 강제 주입
        if (savedTheme === 'dark') {
            document.body.classList.add('dark-mode');
            setDarkMode(true);
        } else {
            document.body.classList.remove('dark-mode');
            setDarkMode(false);
        }

        // 언어 인스턴스 초기화
        languageManager.setLanguage(savedLang);
        setCurrentLang(savedLang);

        fetchBlocks(1, '', activeExplorerTab);
        const interval = setInterval(() => fetchBlocks(currentPage, searchQuery, activeExplorerTab), 10000);

        // [보강 2] 전역 설정 변화 실시간 트래킹 (Global Storage Listener)
        const handleStorageChange = (e: StorageEvent) => {
            if (e.key === 'bw-theme') {
                const isDark = e.newValue === 'dark';
                setDarkMode(isDark);
                document.body.classList.toggle('dark-mode', isDark);
            }
            if (e.key === 'bw_lang') {
                const lang = e.newValue || 'ko';
                setCurrentLang(lang);
                languageManager.setLanguage(lang);
            }
        };
        window.addEventListener('storage', handleStorageChange);

        // 테마 및 언어 실시간 감지 (MutationObserver - 내부 전환용)
        const observer = new MutationObserver(() => {
            const isDark = document.body.classList.contains('dark-mode');
            setDarkMode(isDark);
        });

        observer.observe(document.body, { attributes: true, attributeFilter: ['class'] });

        return () => {
            clearInterval(interval);
            observer.disconnect();
            window.removeEventListener('storage', handleStorageChange);
        };
    }, [currentLang, languageManager, activeExplorerTab]);

    const formatTimestamp = (ts: number) => {
        return new Date(ts).toLocaleString();
    };

    const shortenHash = (hash: string) => {
        if (!hash) return '---';
        return `${hash.substring(0, 10)}...${hash.substring(hash.length - 8)}`;
    };

    const formatAddress = (addr: string) => {
        if (!addr || addr.length < 12) return addr || t('explorer.unknown');
        return `${addr.substring(0, 6)}...${addr.substring(addr.length - 6)}`;
    };

    const toggleTxDetail = (hash: string) => {
        setExpandedTx(expandedTx === hash ? null : hash);
    };



    // 번역 헬퍼
    const t = (key: string) => languageManager.getTranslation(key);

    return (
        <div className={`explorer-container ${darkMode ? 'dark-mode' : ''}`}>
            <header className="explorer-header">
                <div className="header-inner">
                    <button className="back-button mobile-only" onClick={() => window.location.href = '/'}>
                        🏠 HOME
                    </button>
                    <h1 className="explorer-title-text">{t('explorer.title')}</h1>
                    <div className="header-stats">
                        <button
                            className={`mode-toggle-btn ${activeExplorerTab === 'TESTNET' ? 'testnet' : 'mainnet'}`}
                            onClick={() => {
                                const nextTab = activeExplorerTab === 'MAINNET' ? 'TESTNET' : 'MAINNET';
                                setActiveExplorerTab(nextTab);
                                fetchP2pTransactions(nextTab);
                            }}
                            title={currentLang === 'ko' ? '메인넷 / 테스트넷 이체 원장 전환' : 'Switch Mainnet / Testnet Ledger'}
                        >
                            {activeExplorerTab === 'TESTNET' ? '🧪 TESTNET' : '🌐 MAINNET'}
                        </button>
                        <span className="network-status">NETWORK ONLINE</span>
                    </div>
                </div>
            </header>

            <main className="explorer-main">
                {/* [4단계] viewMode에 따른 전체 화면 스왑 로직 */}
                {viewMode === 'main' ? (
                    <>
                        <section className="search-section">
                            <form onSubmit={handleSearch} className="search-form">
                                <input
                                    type="text"
                                    className="search-input"
                                    placeholder={t('explorer.searchPlaceholder')}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                />
                                <button type="submit" className="search-button">{t('explorer.searchBtn')}</button>
                            </form>
                            {mainSearchResult && (() => {
                                const info = computeTimelockInfo(mainSearchResult);
                                return (
                                    <div style={{
                                        marginTop: '12px',
                                        padding: '14px 18px',
                                        borderRadius: '12px',
                                        background: 'rgba(15, 23, 42, 0.85)',
                                        border: '1px solid #38bdf8',
                                        color: '#f8fafc',
                                        display: 'flex',
                                        justifyContent: 'space-between',
                                        alignItems: 'center',
                                        flexWrap: 'wrap',
                                        gap: '10px'
                                    }}>
                                        <div style={{ fontSize: '13px', lineHeight: '1.6' }}>
                                            <div style={{ fontWeight: 700, color: '#38bdf8', marginBottom: '4px' }}>
                                                🔍 {currentLang === 'ko' ? '마이그레이션 대기자 조회 결과' : 'Migration Waiting List Result'}
                                            </div>
                                            <div><strong>{t('explorer.address')}:</strong> {mainSearchResult.walletAddress}</div>
                                            <div>
                                                <strong>{t('explorer.approvalDate')}:</strong>{' '}
                                                {new Date(mainSearchResult.kycVerifiedDate || mainSearchResult.settledAt).toLocaleString()}
                                                {' · '}
                                                <strong>{t('explorer.waitingTime')}:</strong>{' '}
                                                {info.isUnlocked
                                                    ? <span style={{ color: '#4ade80', fontWeight: 700 }}>{t('explorer.transferDone')}</span>
                                                    : <span style={{ color: '#fbbf24', fontWeight: 700 }}>{info.days}{t('attendance.unitDays')} {info.hours.toString().padStart(2, '0')}:{info.mins.toString().padStart(2, '0')}:{info.secs.toString().padStart(2, '0')}</span>}
                                                {' · '}
                                                <span style={{ color: info.isUnlocked ? '#4ade80' : '#f87171', fontWeight: 700 }}>
                                                    {info.isUnlocked ? t('explorer.done') : t('explorer.waiting')}
                                                </span>
                                            </div>
                                        </div>
                                        <button
                                            type="button"
                                            onClick={() => setMainSearchResult(null)}
                                            style={{
                                                padding: '6px 12px',
                                                borderRadius: '8px',
                                                border: '1px solid #475569',
                                                background: '#1e293b',
                                                color: '#cbd5e1',
                                                cursor: 'pointer',
                                                fontSize: '12px',
                                                fontWeight: 600
                                            }}
                                        >
                                            ✕ {currentLang === 'ko' ? '닫기' : 'Close'}
                                        </button>
                                    </div>
                                );
                            })()}
                        </section>

                        <section className="unified-economic-center premium-glass-panel">
                                <div className="center-header">
                                    <div className="dashboard-title">
                                        <span className="neon-icon">💎</span>
                                        <h2 className="keep-all-text">{currentLang === 'ko' ? '빗위시 통합 경제 센터' : 'BitWish Unified Economic Center'}</h2>
                                    </div>
                                    <div className="global-supply-capsule">
                                        <label>{t('explorer.totalCirculating')}</label>
                                        <span>21,000,000,000 <small>BW</small></span>
                                    </div>
                                </div>

                                <div className="economic-hybrid-grid">
                                    <div className="supply-side-box">
                                        <div className="side-label">
                                            <span className="dot blue"></span> {t('explorer.assetAllocation')}
                                        </div>
                                        <div className="supply-multi-grid">
                                            <div className="s-card miner-card-enhanced">
                                                <div className="allocation-row">
                                                    <div className="sc-label keep-all-text">⛏️ {t('explorer.minerAllocation')}</div>
                                                    <div className="sc-value">13,650,000,000 <small>BW</small></div>
                                                </div>
                                                <div className="allocation-divider"></div>
                                                <div className="payout-row">
                                                    <div className="sc-label keep-all-text">💰 {t('explorer.minerPayoutStatus')} ({((parseFloat(migrationStats.totalPaid) / 13650000000) * 100).toFixed(4)}%)</div>
                                                    <div className="sc-value payout-gold">{parseFloat(migrationStats.totalPaid).toLocaleString()} <small>BW</small></div>
                                                </div>
                                            </div>
                                            <div className="s-card miner-card-enhanced">
                                                <div className="allocation-row">
                                                    <div className="sc-label keep-all-text">🤝 {t('explorer.partnerAllocation')}</div>
                                                    <div className="sc-value">3,150,000,000 <small>BW</small></div>
                                                </div>
                                                <div className="allocation-divider"></div>
                                                <div className="payout-row">
                                                    <div className="sc-label keep-all-text">
                                                        🏪 {currentLang === 'ko' ? '파트너 풀 지급 누계' : 'Partner Pool Paid'} ({partnerPoolStats.usedPercent.toFixed(4)}%)
                                                    </div>
                                                    <div className="sc-value payout-gold">
                                                        {parseFloat(partnerPoolStats.distributedAmount).toLocaleString()} <small>BW</small>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="s-card highlight">
                                                <div className="sc-label keep-all-text">🏢 {t('explorer.foundationAllocation')}</div>
                                                <div className="sc-value highlight-gold">4,200,000,000 <small>BW</small></div>
                                            </div>
                                        </div>
                                    </div>

                                    <div className="treasury-side-box">
                                        <div className="side-label">
                                            <span className="dot gold pulse"></span> {t('explorer.ecosystemFundTitle')} (Live)
                                        </div>
                                        <div className="treasury-flow-card">
                                            {(() => {
                                                const p2pFeeNum = parseFloat(fundStats.p2pTransactionFees) || 0;
                                                const blockFeeNum = parseFloat(fundStats.blockCreationFee) || 0;
                                                const totalFeeNum = parseFloat(fundStats.totalAccumulatedFees) || 0;
                                                const p2pRatio = totalFeeNum > 0 ? Math.min(100, (p2pFeeNum / totalFeeNum) * 100) : 0;
                                                const blockRatio = totalFeeNum > 0 ? Math.min(100, (blockFeeNum / totalFeeNum) * 100) : 0;
                                                return (
                                                    <>
                                                        <div className="flow-item">
                                                            <div className="fi-header">
                                                                <label>{t('explorer.txFees')}</label>
                                                                <span>{p2pFeeNum.toFixed(8)} <small>BW</small></span>
                                                            </div>
                                                            <div className="fi-gauge"><div className="gauge-fill eco" style={{ width: `${p2pRatio}%` }}></div></div>
                                                        </div>
                                                        <div className="flow-item">
                                                            <div className="fi-header">
                                                                <label>{t('explorer.blockFees')}</label>
                                                                <span>{blockFeeNum.toFixed(8)} <small>BW</small></span>
                                                            </div>
                                                            <div className="fi-gauge">
                                                                <div className="gauge-fill foundation" style={{ width: `${blockRatio}%` }}></div>
                                                            </div>
                                                            <div className="fee-split-row">
                                                                <div className="fee-split-item">
                                                                    <span className="split-label keep-all-text">{currentLang === 'ko' ? '생태계 기금 (60%)' : 'Ecosystem Fund (60%)'}</span>
                                                                    <span className="split-value">{parseFloat(fundStats.ecosystemFund).toFixed(8)} <small>BW</small></span>
                                                                </div>
                                                                <div className="fee-split-item">
                                                                    <span className="split-label keep-all-text">{currentLang === 'ko' ? '재단 운영비 (40%)' : 'Foundation (40%)'}</span>
                                                                    <span className="split-value">{parseFloat(fundStats.foundationFund).toFixed(8)} <small>BW</small></span>
                                                                </div>
                                                            </div>
                                                        </div>
                                                        <div className="total-accumulated-box">
                                                            <label className="keep-all-text">{t('explorer.totalFees')}</label>
                                                            <span className="neon-gold">{totalFeeNum.toFixed(8)} <small>BW</small></span>
                                                        </div>
                                                    </>
                                                );
                                            })()}
                                        </div>
                                    </div>
                                </div>

                                <div className="center-footer">
                                    <div className="f-stats">
                                        <span>👥 {t('explorer.createdWallets')}: <strong>{globalStats.totalUsers}</strong></span>
                                    </div>
                                    <button
                                        type="button"
                                        className="transparency-audit-btn keep-all-text"
                                        onClick={() => setShowAuditModal(true)}
                                    >
                                        🛡️ {t('explorer.fundTransparencyAudit') || (currentLang === 'ko' ? '기금 지갑 투명성 감사' : 'Fund Transparency Audit')}
                                    </button>
                                </div>
                                <div className="dashboard-scan-line"></div>
                            </section>

                            <section className="operations-section premium-migration-section animate-fade-in">
                                <div className="section-header">
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                        <h2>{t('explorer.migrationWaitingList')}</h2>
                                        <span style={{
                                            fontSize: '11.5px',
                                            padding: '3px 10px',
                                            borderRadius: '999px',
                                            fontWeight: 700,
                                            background: isMigrationGlobalActive ? 'rgba(34, 197, 94, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                            color: isMigrationGlobalActive ? '#16a34a' : '#d97706',
                                            border: `1px solid ${isMigrationGlobalActive ? 'rgba(34, 197, 94, 0.4)' : 'rgba(245, 158, 11, 0.4)'}`
                                        }}>
                                            {currentLang === 'ko'
                                                ? (isMigrationGlobalActive ? '🟢 재단 최종 이관 게이트: 가동 중' : '🟡 재단 최종 이관 게이트: 대기 중')
                                                : (isMigrationGlobalActive ? '🟢 Migration Gate: ACTIVE' : '🟡 Migration Gate: STANDBY')}
                                        </span>
                                    </div>
                                    <button className="view-all-btn" onClick={() => { setViewMode('all'); setCurrentPage(1); fetchBlocks(1, ''); }}>
                                        {t('explorer.viewAll')}
                                    </button>
                                </div>
                                <div className="migration-table-container">
                                    <table className="migration-live-table">
                                        <thead>
                                            <tr>
                                                <th>{t('explorer.address')}</th>
                                                <th>{t('explorer.approvalDate')}</th>
                                                <th>{t('explorer.waitingTime')}</th>
                                                <th>{t('explorer.migrationStatus')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {migrationStats.recentMigrations.slice(0, 10).map((item: any, idx: number) => {
                                                const { isUnlocked, days, hours, mins, secs } = computeTimelockInfo(item);

                                                return (
                                                    <tr key={idx} className={`migration-row-item ${isUnlocked ? 'completed' : ''}`}>
                                                        <td className="addr-cell">{item.walletAddress.substring(0, 10)}...{item.walletAddress.substring(34)}</td>
                                                        <td className="date-cell">{new Date(item.kycVerifiedDate || item.settledAt).toLocaleString()}</td>
                                                        <td className="time-cell">
                                                            {isUnlocked ? (
                                                                <span className="transfer-done-text">{t('explorer.transferDone')}</span>
                                                            ) : (
                                                                <span className="countdown-raw">{days}{t('attendance.unitDays')} {hours.toString().padStart(2, '0')}:{mins.toString().padStart(2, '0')}:{secs.toString().padStart(2, '0')}</span>
                                                            )}
                                                        </td>
                                                        <td className="status-cell">
                                                            <span className={`m-badge ${isUnlocked ? 'completed-glow' : 'waiting-pulse'}`}>
                                                                {isUnlocked ? t('explorer.done') : t('explorer.waiting')}
                                                            </span>
                                                        </td>
                                                    </tr>
                                                );
                                            })}
                                        </tbody>
                                    </table>
                                </div>
                            </section>

                        <section className="transactions-section">
                            <div className="section-header explorer-ledger-header">
                                <div className="explorer-tab-buttons">
                                    <button
                                        type="button"
                                        className={`explorer-ledger-tab-btn ${activeExplorerTab === 'MAINNET' ? 'active mainnet-tab' : ''}`}
                                        onClick={() => {
                                            setActiveExplorerTab('MAINNET');
                                            fetchP2pTransactions('MAINNET');
                                        }}
                                    >
                                        🌐 {currentLang === 'ko' ? '실시간 메인넷 BW 이체 내역' : currentLang === 'ja' ? 'リアルタイムメインネットBW送金履歴' : currentLang === 'zh' ? '实时主网BW转账记录' : 'Real-time Mainnet BW Transfers'}
                                        {activeExplorerTab === 'MAINNET' && <span className="live-badge">LIVE</span>}
                                    </button>
                                    <button
                                        type="button"
                                        className={`explorer-ledger-tab-btn ${activeExplorerTab === 'TESTNET' ? 'active testnet-tab' : ''}`}
                                        onClick={() => {
                                            setActiveExplorerTab('TESTNET');
                                            fetchP2pTransactions('TESTNET');
                                        }}
                                    >
                                        🧪 {currentLang === 'ko' ? '실시간 테스트넷 BW 이체 내역' : currentLang === 'ja' ? 'リアルタイムテストネットBW送金履歴' : currentLang === 'zh' ? '实时测试网BW转账记录' : 'Real-time Testnet BW Transfers'}
                                        {activeExplorerTab === 'TESTNET' && <span className="live-badge testnet-live-badge">TESTNET</span>}
                                    </button>
                                </div>
                            </div>
                            <div className="transactions-list">
                                {loading ? (
                                    <div className="loading-state">{t('explorer.loading')}</div>
                                ) : p2pTransactions.length > 0 ? (
                                    p2pTransactions.map((tx) => {
                                        const isTxTestnet = activeExplorerTab === 'TESTNET' || tx.network === 'TESTNET';
                                        const txUnit = isTxTestnet ? 'Test-BW' : 'BW';
                                        return (
                                        <div key={tx.txHash} className={`tx-receipt-card ${isTxTestnet ? 'testnet-tx-card' : ''} ${expandedTx === tx.txHash ? 'expanded' : ''}`}>
                                            <div className="tx-receipt-main" onClick={() => toggleTxDetail(tx.txHash)}>
                                                <div className="tx-flow">
                                                    <div className="tx-party sender">
                                                        <span className="party-label">{t('explorer.txFrom')}</span>
                                                        <span className="party-address">{formatAddress(tx.senderAddress)}</span>
                                                    </div>
                                                    <div className="tx-arrow-wrap">
                                                        {isTxTestnet && <span className="tx-testnet-pill">TESTNET 🧪</span>}
                                                        <div className={`tx-amount-badge ${isTxTestnet ? 'p2p-testnet' : 'p2p'}`}>💸 {tx.amount.toFixed(8)} {txUnit}</div>
                                                        <div className="tx-arrow">➡️</div>
                                                    </div>
                                                    <div className="tx-party receiver">
                                                        <span className="party-label">{t('explorer.txTo')}</span>
                                                        <span className="party-address">{formatAddress(tx.recipientAddress)}</span>
                                                    </div>
                                                </div>
                                                <div className="tx-action-area">
                                                    <div className="tx-time-ago">{formatTimestamp(new Date(tx.timestamp).getTime())}</div>
                                                    {tx.status === 'PENDING' ? (
                                                        <span style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '999px', backgroundColor: '#FEF3C7', color: '#B45309', fontWeight: 700 }}>
                                                            ⏳ PENDING (블록 대기중)
                                                        </span>
                                                    ) : (tx.blockHeight !== null && tx.blockHeight !== undefined) ? (
                                                        <button
                                                            type="button"
                                                            onClick={(e) => {
                                                                e.stopPropagation();
                                                                openBlockDetailModal(tx.blockHeight as number, isTxTestnet ? 'TESTNET' : 'MAINNET');
                                                            }}
                                                            style={{
                                                                fontSize: '11px',
                                                                padding: '3px 9px',
                                                                borderRadius: '999px',
                                                                backgroundColor: isTxTestnet ? '#EDE9FE' : '#DCFCE7',
                                                                color: isTxTestnet ? '#6D28D9' : '#15803D',
                                                                border: `1px solid ${isTxTestnet ? '#C4B5FD' : '#86EFAC'}`,
                                                                fontWeight: 700,
                                                                cursor: 'pointer'
                                                            }}
                                                            title="블록 상세 증명 조회"
                                                        >
                                                            ⛓️ 블록 #{tx.blockHeight} 확정
                                                        </button>
                                                    ) : null}
                                                    <button className="tx-expand-btn">
                                                        {expandedTx === tx.txHash ? t('explorer.txDetail') : t('explorer.txShowDetail')}
                                                    </button>
                                                </div>
                                            </div>
                                            <div className="tx-receipt-details">
                                                <div className="tx-detail-row">
                                                    <span className="detail-label">{t('explorer.hash')}</span>
                                                    <span className="detail-value tx-hash-full">{tx.txHash}</span>
                                                </div>
                                                <div className="tx-detail-row">
                                                    <span className="detail-label">{t('explorer.txType')}</span>
                                                    <span className="detail-value">{tx.type === 'FAUCET' ? 'TESTNET FAUCET' : (isTxTestnet ? 'TESTNET P2P TRANSFER' : 'MAINNET P2P TRANSFER')}</span>
                                                </div>
                                                <div className="tx-detail-row">
                                                    <span className="detail-label">{t('explorer.txFee')}</span>
                                                    <span className="detail-value">{tx.fee.toFixed(8)} {txUnit}</span>
                                                </div>
                                                <div className="tx-detail-row">
                                                    <span className="detail-label">Status</span>
                                                    <span className="detail-value status-success">
                                                        {tx.status === 'PENDING'
                                                            ? 'PENDING (블록 대기중)'
                                                            : (tx.blockHeight !== null && tx.blockHeight !== undefined ? `SUCCESS (블록 #${tx.blockHeight} 확정)` : tx.status)}
                                                    </span>
                                                </div>
                                                {(tx.blockHeight !== null && tx.blockHeight !== undefined) && (
                                                    <>
                                                        <div className="tx-detail-row">
                                                            <span className="detail-label">Block Height</span>
                                                            <span className="detail-value">
                                                                <button
                                                                    type="button"
                                                                    onClick={() => openBlockDetailModal(tx.blockHeight as number, isTxTestnet ? 'TESTNET' : 'MAINNET')}
                                                                    style={{ background: 'none', border: 'none', color: '#38bdf8', fontWeight: 700, cursor: 'pointer', padding: 0, textDecoration: 'underline' }}
                                                                >
                                                                    #{tx.blockHeight} (상세 보기)
                                                                </button>
                                                            </span>
                                                        </div>
                                                        {tx.blockHash && (
                                                            <div className="tx-detail-row">
                                                                <span className="detail-label">Block Hash</span>
                                                                <span className="detail-value tx-hash-full">{tx.blockHash}</span>
                                                            </div>
                                                        )}
                                                        {tx.merkleRoot && (
                                                            <div className="tx-detail-row">
                                                                <span className="detail-label">Merkle Root</span>
                                                                <span className="detail-value tx-hash-full">{tx.merkleRoot}</span>
                                                            </div>
                                                        )}
                                                    </>
                                                )}
                                                {tx.nonce !== null && tx.nonce !== undefined && (
                                                    <div className="tx-detail-row">
                                                        <span className="detail-label">Nonce</span>
                                                        <span className="detail-value">{tx.nonce}</span>
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                        );
                                    })
                                ) : (
                                    <div className="no-data-state">
                                        {activeExplorerTab === 'TESTNET'
                                            ? (currentLang === 'ko' ? '최근 테스트넷 모의 이체 내역이 없습니다.' : 'No recent Testnet transfers.')
                                            : t('explorer.noBankingHistory')}
                                    </div>
                                )}
                            </div>
                        </section>

                        <section className="transactions-section blocks-section">
                            <div className="section-header">
                                <h2>⛏️ {t('explorer.latestBlocks')} (Blocks)</h2>
                                <button
                                    type="button"
                                    className="view-all-btn"
                                    onClick={() => {
                                        setShowBlocksModal(true);
                                        fetchAllBlocks(1);
                                    }}
                                >
                                    {t('explorer.viewAll')}
                                </button>
                            </div>
                            <div className="transactions-list">
                                {loading ? (
                                    <div className="loading-state">{t('explorer.loading')}</div>
                                ) : blocks.filter(b => b && b.header).map((block) => (
                                    <div key={block.hash} id={`block-${block.hash}`} className={`tx-receipt-card block-card ${expandedTx === block.hash ? 'expanded' : ''}`}>
                                        <div className="tx-receipt-main" onClick={() => toggleTxDetail(block.hash)}>
                                            <div className="tx-flow">
                                                <div className="tx-party sender">
                                                    <span className="party-label">{t('explorer.txFrom')}</span>
                                                    <span className="party-address">{t('explorer.txCoinbase')}</span>
                                                </div>
                                                <div className="tx-arrow-wrap">
                                                    <div className="tx-amount-badge">
                                                        ⛏️ {block.header?.blockReward !== undefined && block.header?.blockReward !== null && block.header?.blockReward !== '' ? Number(block.header.blockReward).toFixed(8) : '1.00000000'} BW
                                                    </div>
                                                    <div className="tx-arrow">➡️</div>
                                                </div>
                                                <div className="tx-party receiver">
                                                    <span className="party-label">{t('explorer.txTo')}</span>
                                                    <span className="party-address">{formatAddress(block.header?.miner || block.header?.validator || 'BitWish-Miner-Pool')}</span>
                                                </div>
                                            </div>
                                            <div className="tx-action-area">
                                                <div className="tx-time-ago">{formatTimestamp(block.header?.timestamp || Date.now())}</div>
                                                <button className="tx-expand-btn">
                                                    {expandedTx === block.hash ? t('explorer.txDetail') : t('explorer.txShowDetail')}
                                                </button>
                                            </div>
                                        </div>
                                        <div className="tx-receipt-details">
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{t('explorer.hash')}</span>
                                                <span className="detail-value tx-hash-full">{block.hash}</span>
                                            </div>
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{currentLang === 'ko' ? '이전 해시' : 'Previous Hash'}</span>
                                                <span className="detail-value tx-hash-full">{block.header?.previousHash || '0'.repeat(64)}</span>
                                            </div>
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{currentLang === 'ko' ? '머클 루트' : 'Merkle Root'}</span>
                                                <span className="detail-value tx-hash-full">{block.header?.merkleRoot || '-'}</span>
                                            </div>
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{t('explorer.height')}</span>
                                                <span className="detail-value">#{block.header?.blockHeight || 0}</span>
                                            </div>
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{currentLang === 'ko' ? '검증자 / Nonce' : 'Validator / Nonce'}</span>
                                                <span className="detail-value">{block.header?.validator || block.header?.miner || 'BitWish-Miner-Pool'} / {block.header?.nonce ?? 0}</span>
                                            </div>
                                            <div className="tx-detail-row">
                                                <span className="detail-label">{t('explorer.txFee')}</span>
                                                <span className="detail-value">0.001 BW</span>
                                            </div>
                                            <div style={{ marginTop: '10px', display: 'flex', justifyContent: 'flex-end' }}>
                                                <button
                                                    type="button"
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        openBlockDetailModal(block.header?.blockHeight ?? 0, 'MAINNET');
                                                    }}
                                                    style={{
                                                        padding: '6px 12px',
                                                        borderRadius: '8px',
                                                        border: '1px solid rgba(56, 189, 248, 0.45)',
                                                        background: 'rgba(14, 165, 233, 0.16)',
                                                        color: '#38bdf8',
                                                        fontSize: '12px',
                                                        fontWeight: 700,
                                                        cursor: 'pointer'
                                                    }}
                                                >
                                                    ⛓️ {currentLang === 'ko' ? '온체인 증명 · 포함 트랜잭션 전체 보기' : 'View Full On-Chain Proof & Transactions'}
                                                </button>
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </section>
                    </>
                ) : (
                    /* [4단계] 전용 전수 조사 풀스크린 뷰 (Dedicated Investigation View) */
                    <section className="dedicated-investigation-view animate-fade-in">
                        <div className="investigation-header">
                            <button className="back-to-main-btn" onClick={() => setViewMode('main')}>
                                ⬅️ {t('explorer.backToMain')}
                            </button>
                            <div className="investigation-title-area">
                                <h1>{t('explorer.investigationSystem')}</h1>
                                <p>{t('explorer.investigationSubtitle')}</p>
                            </div>
                        </div>

                        <div className="investigation-search-bar">
                            <form onSubmit={handleSearch} className="m-search-form large">
                                <input
                                    type="text"
                                    placeholder={t('explorer.searchWalletPlaceholder')}
                                    value={searchQuery}
                                    onChange={(e) => setSearchQuery(e.target.value)}
                                    className="m-search-input"
                                />
                                <button type="submit" className="m-search-btn">🔍 SEARCH</button>
                            </form>
                        </div>

                        <div className="investigation-content premium-glass-panel">
                            <table className="migration-live-table investigation-table">
                                <thead>
                                    <tr>
                                        <th>{t('explorer.address')}</th>
                                        <th>{t('explorer.approvalDate')}</th>
                                        <th>{t('explorer.waitingTime')}</th>
                                        <th>{t('explorer.migrationStatus')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {searchResult && (() => {
                                        const info = computeTimelockInfo(searchResult);
                                        return (
                                            <tr className="migration-row-item search-highlight">
                                                <td className="addr-cell">
                                                    <span className="search-tag">SEARCH RESULT</span>
                                                    {searchResult.walletAddress}
                                                </td>
                                                <td className="date-cell">{new Date(searchResult.kycVerifiedDate || searchResult.settledAt).toLocaleString()}</td>
                                                <td className="time-cell">
                                                    {info.isUnlocked
                                                        ? <span className="transfer-done-text">DONE</span>
                                                        : <span className="countdown-raw highlight-text">{info.days}d {info.hours.toString().padStart(2, '0')}:{info.mins.toString().padStart(2, '0')}:{info.secs.toString().padStart(2, '0')}</span>}
                                                </td>
                                                <td className="status-cell">
                                                    <span className="m-badge search-badge">{searchResult.migrationStatus}</span>
                                                </td>
                                            </tr>
                                        );
                                    })()}

                                    {migrationStats.recentMigrations.map((item: any, idx: number) => {
                                        const { isUnlocked, days, hours, mins, secs } = computeTimelockInfo(item);
                                        const h = hours.toString().padStart(2, '0');
                                        const m = mins.toString().padStart(2, '0');
                                        const s = secs.toString().padStart(2, '0');

                                        return (
                                            <tr key={idx} className={`migration-row-item ${isUnlocked ? 'completed' : ''}`}>
                                                <td className="addr-cell">{item.walletAddress}</td>
                                                <td className="date-cell">{new Date(item.kycVerifiedDate || item.settledAt).toLocaleString()}</td>
                                                <td className="time-cell">
                                                    {isUnlocked ? <span className="transfer-done-text">DONE</span> : <span className="countdown-raw">{days}d {h}:{m}:{s}</span>}
                                                </td>
                                                <td className="status-cell">
                                                    <span className={`m-badge ${isUnlocked ? 'completed-glow' : 'waiting-pulse'}`}>{item.migrationStatus}</span>
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>

                            <div className="migration-pagination">
                                <button className="page-btn" disabled={currentPage === 1} onClick={() => handlePageChange(currentPage - 1)}>PREV 30</button>
                                <span className="page-indicator">{currentPage} / {totalPages}</span>
                                <button className="page-btn" disabled={currentPage === totalPages} onClick={() => handlePageChange(currentPage + 1)}>NEXT 30</button>
                            </div>
                        </div>
                    </section>
                )}
            </main>

            <footer className="explorer-footer">
                <p>&copy; 2026 BitWish Network. All Rights Reserved.</p>
            </footer>

            {/* [공정 2] 기금 지갑 투명성 감사 모달 */}
            {showAuditModal && (
                <div
                    onClick={() => setShowAuditModal(false)}
                    style={{
                        position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.78)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '16px'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%', maxWidth: '620px', background: '#0f172a', color: '#f8fafc',
                            borderRadius: '16px', border: '1px solid #334155', padding: '24px',
                            boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', color: '#38bdf8' }}>
                                🛡️ {currentLang === 'ko' ? '백서 v1.0 공인 2대 수수료 금고 투명성 감사' : 'Whitepaper v1.0 Treasury Audit'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowAuditModal(false)}
                                style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '18px', cursor: 'pointer' }}
                            >
                                ✕
                            </button>
                        </div>
                        <div style={{ fontSize: '13px', lineHeight: '1.7', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                                <div style={{ fontWeight: 700, color: '#60a5fa' }}>🏛️ 생태계 조성 자금 금고 (60%)</div>
                                <div style={{ fontFamily: 'monospace', wordBreak: 'break-all', marginTop: '4px' }}>BWE92E5CA8C72E662D2A890BF22DB0A554C38E4F22</div>
                                <div style={{ color: '#4ade80', fontWeight: 700, marginTop: '4px' }}>
                                    누적 잔액: {parseFloat(fundStats.ecosystemFund).toFixed(8)} BW
                                </div>
                            </div>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155' }}>
                                <div style={{ fontWeight: 700, color: '#c084fc' }}>💻 개발팀 운영 자금 금고 (40%)</div>
                                <div style={{ fontFamily: 'monospace', wordBreak: 'break-all', marginTop: '4px' }}>BW59992AC20194AC395CCD90941CE2149A93AAA8D9</div>
                                <div style={{ color: '#4ade80', fontWeight: 700, marginTop: '4px' }}>
                                    누적 잔액: {parseFloat(fundStats.foundationFund).toFixed(8)} BW
                                </div>
                            </div>
                            <div style={{ padding: '12px', borderRadius: '10px', background: '#020617', border: '1px solid #1e293b' }}>
                                <div>• P2P 송금 수수료 누적 (건당 0.01 BW): <strong>{parseFloat(fundStats.p2pTransactionFees).toFixed(8)} BW</strong></div>
                                <div>• 블록 주조 수수료 누적 (블록당 0.001 BW): <strong>{parseFloat(fundStats.blockCreationFee).toFixed(8)} BW</strong></div>
                                <div>• 총 누적 수수료 합계: <strong style={{ color: '#fbbf24' }}>{parseFloat(fundStats.totalAccumulatedFees).toFixed(8)} BW</strong></div>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* [공정 2] 최근 생성 블록 전체 보기 페이징 모달 */}
            {showBlocksModal && (
                <div
                    onClick={() => setShowBlocksModal(false)}
                    style={{
                        position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.8)',
                        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999, padding: '16px'
                    }}
                >
                    <div
                        onClick={(e) => e.stopPropagation()}
                        style={{
                            width: '100%', maxWidth: '820px', maxHeight: '85vh', overflowY: 'auto',
                            background: '#0f172a', color: '#f8fafc', borderRadius: '16px',
                            border: '1px solid #334155', padding: '24px', boxShadow: '0 20px 50px rgba(0,0,0,0.6)'
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
                            <h3 style={{ margin: 0, fontSize: '18px', color: '#38bdf8' }}>
                                ⛏️ {currentLang === 'ko' ? '전체 생성 블록 원장 (Blocks)' : 'All Generated Blocks'}
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowBlocksModal(false)}
                                style={{ background: 'transparent', border: 'none', color: '#94a3b8', fontSize: '18px', cursor: 'pointer' }}
                            >
                                ✕
                            </button>
                        </div>
                        {blocksLoading ? (
                            <div style={{ padding: '24px', textAlign: 'center', color: '#94a3b8' }}>{t('explorer.loading')}</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                {allBlocks.filter(b => b && b.header).map((blk) => (
                                    <div
                                        key={blk.hash}
                                        onClick={() => openBlockDetailModal(blk.header?.blockHeight ?? 0, 'MAINNET')}
                                        style={{ padding: '12px 14px', borderRadius: '10px', background: '#1e293b', border: '1px solid #334155', fontSize: '12.5px', cursor: 'pointer' }}
                                    >
                                        <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                                            <strong style={{ color: '#38bdf8' }}>Block #{blk.header?.blockHeight || 0}</strong>
                                            <span style={{ color: '#4ade80', fontWeight: 700 }}>
                                                ⛏️ {blk.header?.blockReward !== undefined && blk.header?.blockReward !== null && blk.header?.blockReward !== '' ? Number(blk.header.blockReward).toFixed(8) : '1.00000000'} BW
                                            </span>
                                            <span style={{ color: '#94a3b8' }}>{new Date(blk.header?.timestamp || Date.now()).toLocaleString()}</span>
                                        </div>
                                        <div style={{ marginTop: '4px', color: '#cbd5e1', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                                            Hash: {blk.hash}
                                        </div>
                                        <div style={{ marginTop: '2px', color: '#94a3b8', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                            <span>Validator: {blk.header?.miner || blk.header?.validator || 'BitWish-Miner-Pool'}</span>
                                            <span style={{ color: '#38bdf8', fontSize: '11.5px', fontWeight: 600 }}>
                                                {currentLang === 'ko' ? '클릭하여 온체인 상세 보기 →' : 'Click for On-Chain Proof →'}
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="migration-pagination" style={{ marginTop: '16px' }}>
                            <button className="page-btn" disabled={blocksPage <= 1} onClick={() => fetchAllBlocks(blocksPage - 1)}>PREV 20</button>
                            <span className="page-indicator">{blocksPage} / {blocksTotalPages}</span>
                            <button className="page-btn" disabled={blocksPage >= blocksTotalPages} onClick={() => fetchAllBlocks(blocksPage + 1)}>NEXT 20</button>
                        </div>
                    </div>
                </div>
            )}

            {/* [공정 4] 온체인 블록 증명 상세 조회 모달 */}
            {selectedBlockDetail && (
                <div
                    className="audit-modal-overlay"
                    onClick={() => setSelectedBlockDetail(null)}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(2, 6, 23, 0.82)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 10050, padding: '16px' }}
                >
                    <div
                        className="audit-modal-content"
                        onClick={(e) => e.stopPropagation()}
                        style={{ background: '#0f172a', border: '1px solid #334155', borderRadius: '14px', maxWidth: '720px', width: '100%', maxHeight: '85vh', overflowY: 'auto', padding: '22px', color: '#e2e8f0' }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', borderBottom: '1px solid #1e293b', paddingBottom: '12px' }}>
                            <h3 style={{ margin: 0, color: '#38bdf8' }}>
                                ⛓️ {selectedBlockDetail.network === 'TESTNET' ? 'TESTNET ' : 'MAINNET '}블록 #{selectedBlockDetail.blockHeight} 온체인 증명 상세
                            </h3>
                            <button
                                type="button"
                                onClick={() => setSelectedBlockDetail(null)}
                                style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '18px', cursor: 'pointer' }}
                            >✕</button>
                        </div>

                        {blockDetailLoading || selectedBlockDetail.loading ? (
                            <div style={{ padding: '28px', textAlign: 'center', color: '#94a3b8' }}>블록 데이터를 조회하는 중입니다...</div>
                        ) : selectedBlockDetail.error ? (
                            <div style={{ padding: '24px', textAlign: 'center', color: '#f87171' }}>{selectedBlockDetail.error}</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '13px' }}>
                                <div style={{ background: '#1e293b', padding: '12px', borderRadius: '10px', fontFamily: 'monospace', wordBreak: 'break-all' }}>
                                    <div><strong style={{ color: '#94a3b8' }}>Block Hash:</strong> {selectedBlockDetail.hash}</div>
                                    <div style={{ marginTop: '6px' }}><strong style={{ color: '#94a3b8' }}>Previous Hash:</strong> {selectedBlockDetail.previousHash}</div>
                                    <div style={{ marginTop: '6px' }}><strong style={{ color: '#94a3b8' }}>Merkle Root:</strong> {selectedBlockDetail.merkleRoot}</div>
                                    <div style={{ marginTop: '6px' }}><strong style={{ color: '#94a3b8' }}>Validator:</strong> {selectedBlockDetail.validator} | <strong>Nonce:</strong> {selectedBlockDetail.nonce}</div>
                                    <div style={{ marginTop: '6px' }}><strong style={{ color: '#94a3b8' }}>Timestamp:</strong> {new Date(selectedBlockDetail.timestamp).toLocaleString()}</div>
                                </div>

                                <div style={{ marginTop: '6px', fontWeight: 700, color: '#cbd5e1' }}>
                                    📦 포함 트랜잭션 목록 ({(selectedBlockDetail.transactions || []).length}건)
                                </div>
                                {(selectedBlockDetail.transactions || []).length > 0 ? (
                                    (selectedBlockDetail.transactions || []).map((btx: any, i: number) => (
                                        <div key={btx.txHash || btx.hash || i} style={{ background: '#1e293b', padding: '10px 12px', borderRadius: '8px', border: '1px solid #334155', fontSize: '12px' }}>
                                            <div style={{ fontFamily: 'monospace', color: '#38bdf8', wordBreak: 'break-all' }}>
                                                {btx.txHash || btx.hash}
                                            </div>
                                            <div style={{ marginTop: '4px', color: '#cbd5e1' }}>
                                                {formatAddress(btx.senderAddress || btx.from)} ➡️ {formatAddress(btx.recipientAddress || btx.to)} | <strong>{Number(btx.amountStr || btx.amount || 0).toFixed(8)} {selectedBlockDetail.network === 'TESTNET' ? 'Test-BW' : 'BW'}</strong>
                                            </div>
                                        </div>
                                    ))
                                ) : (
                                    <div style={{ padding: '14px', color: '#94a3b8', background: '#1e293b', borderRadius: '8px' }}>
                                        포함된 트랜잭션이 없습니다. (제네시스 또는 채굴 증명 블록)
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

export default ExplorerPage;
