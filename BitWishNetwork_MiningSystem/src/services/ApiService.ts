/**
 * BitWishNetwork Mining System
 * API Service
 * 
 * ⚠️ 중요 준수 사항:
 * 1. 백엔드 서버와의 통신을 전담하는 모듈
 * 2. 모든 요청에 지갑 주소 및 인증 토큰 포함
 * 3. 에러 처리 및 재시도 로직 구현
 */

import axios, { AxiosInstance } from 'axios';

// 환경 변수에서 API URL 로드 (프로덕션: 상대경로 '/api', 개발: 'http://localhost:5001/api')
// 프로덕션 빌드 시 Nginx 리버스 프록시를 통해 동일 도메인에서 API를 서빙하므로 상대경로 사용
let API_BASE_URL = '/api';
try {
    // @ts-ignore
    if (typeof process !== 'undefined' && process.env && process.env.REACT_APP_API_URL) {
        // @ts-ignore
        API_BASE_URL = process.env.REACT_APP_API_URL;
    } else if (typeof window !== 'undefined' && window.location.hostname === 'localhost') {
        API_BASE_URL = 'http://localhost:5001/api';
    }
} catch (error) {
    console.warn('Failed to load environment variable, using default URL');
}

class ApiService {
    private client: AxiosInstance;

    constructor() {
        this.client = axios.create({
            baseURL: API_BASE_URL,
            timeout: 10000, // 10초 타임아웃
            headers: {
                'Content-Type': 'application/json',
            },
        });

        // 요청 인터셉터: 인증 헤더 추가 (관리자 엔드포인트는 ADMIN JWT 우선 첨부)
        this.client.interceptors.request.use(
            (config) => {
                const reqUrl = String(config.url || '');
                const isAdminEndpoint = reqUrl.includes('/admin');
                const token = isAdminEndpoint
                    ? (localStorage.getItem('bw_community_access_token') || localStorage.getItem('bw_auth_token'))
                    : (localStorage.getItem('bw_auth_token') || localStorage.getItem('bw_community_access_token'));
                if (token) {
                    config.headers['Authorization'] = `Bearer ${token}`;
                }
                return config;
            },
            (error) => {
                return Promise.reject(error);
            }
        );

        // 응답 인터셉터: 관리자 API 401/403 수신 시 관리자 세션 만료 이벤트 전파
        this.client.interceptors.response.use(
            (response) => response,
            (error) => {
                const reqUrl = String(error?.config?.url || '');
                const status = error?.response?.status;
                if (typeof window !== 'undefined' && reqUrl.includes('/admin') && (status === 401 || status === 403)) {
                    window.dispatchEvent(new CustomEvent('bw:admin-auth-expired', { detail: { status } }));
                }
                return Promise.reject(error);
            }
        );
        // [공정 2-20261213] 모든 컴포넌트의 fetch('/api/...') 호출에 JWT Bearer 토큰 자동 첨부
        this.installGlobalFetchAuthInterceptor();
    }

    private installGlobalFetchAuthInterceptor(): void {
        if (typeof window === 'undefined' || (window as any).__bwFetchAuthInstalled) return;
        (window as any).__bwFetchAuthInstalled = true;
        const originalFetch = window.fetch.bind(window);
        window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
            try {
                const urlStr = typeof input === 'string' ? input : (input instanceof URL ? input.toString() : input.url);
                const isInternalApi = urlStr.startsWith('/api') || urlStr.includes('/api/');
                if (isInternalApi) {
                    const isAdminEndpoint = urlStr.includes('/api/admin') || urlStr.includes('/api/partner/admin');
                    const token = isAdminEndpoint
                        ? (localStorage.getItem('bw_community_access_token') || localStorage.getItem('bw_auth_token'))
                        : (localStorage.getItem('bw_auth_token') || localStorage.getItem('bw_community_access_token'));
                    if (token) {
                        const nextHeaders = new Headers(init?.headers || (input instanceof Request ? input.headers : undefined));
                        if (!nextHeaders.has('Authorization')) {
                            nextHeaders.set('Authorization', `Bearer ${token}`);
                        }
                        return originalFetch(input, { ...init, headers: nextHeaders });
                    }
                }
            } catch {
                // fallback to originalFetch
            }
            return originalFetch(input, init);
        };
    }

    /**
     * 마이닝 시작 요청
     * @param walletAddress 지갑 주소
     */
    public async startMining(walletAddress: string): Promise<any> {
        try {
            const response = await this.client.post('/mining/start', { walletAddress });
            return response.data;
        } catch (error) {
            console.error('Failed to start mining:', error);
            throw error;
        }
    }

    /**
     * 마이닝 정지 요청
     * @param walletAddress 지갑 주소
     */
    public async stopMining(walletAddress: string): Promise<any> {
        try {
            const response = await this.client.post('/mining/stop', { walletAddress });
            return response.data;
        } catch (error) {
            console.error('Failed to stop mining:', error);
            throw error;
        }
    }

    /**
     * 마이닝 데이터 동기화 (30초마다 호출)
     * @param walletAddress 지갑 주소
     * @param currentAmount 현재 클라이언트 측 계산값 (검증용)
     */
    public async syncMiningData(walletAddress: string, currentAmount: string, currentBonus: string): Promise<any> {
        try {
            const response = await this.client.post('/mining/sync', {
                walletAddress,
                clientAmount: currentAmount,
                clientBonus: currentBonus
            });
            return response.data;
        } catch (error) {
            console.error('Failed to sync mining data:', error);
            // 동기화 실패 시 에러를 던지지 않고 무시 (사용자 경험 저해 방지)
            return null;
        }
    }

    /**
     * 사용자 등록 (지갑 생성 시)
     * @param userData 사용자 등록 정보
     */
    /**
     * [공정 C-1] 공개 서명 정책(sig_policy) 조회
     */
    public async getSigPolicy(): Promise<{ newWalletRequireHybrid: boolean; allowLegacyUpgrade: boolean }> {
        try {
            const response = await this.client.get('/user/sig-policy');
            const data = response.data?.data;
            return {
                newWalletRequireHybrid: Boolean(data?.newWalletRequireHybrid),
                allowLegacyUpgrade: data?.allowLegacyUpgrade !== false
            };
        } catch (error) {
            console.warn('[ApiService] sig-policy 조회 실패 (안전 기본값 false 적용):', error);
            return { newWalletRequireHybrid: false, allowLegacyUpgrade: true };
        }
    }

    public async registerUser(userData: any): Promise<any> {
        try {
            const response = await this.client.post('/user/register', userData);
            if (response.data?.token && typeof window !== 'undefined') {
                localStorage.setItem('bw_auth_token', response.data.token);
            }
            return response.data;
        } catch (error) {
            console.error('Failed to register user:', error);
            throw error;
        }
    }

    /**
     * 추천인 코드 유효성 검사
     * @param code 추천인 코드
     */
    public async checkReferralCode(code: string): Promise<any> {
        try {
            const response = await this.client.get(`/user/referral/${code}`);
            return response.data;
        } catch (error) {
            console.error('Failed to check referral code:', error);
            return { success: false, isValid: false };
        }
    }

    /**
     * 사용자 상태 조회 (초기 로딩 시)
     * @param walletAddress 지갑 주소
     */
    public async getUserStatus(walletAddress: string): Promise<any> {
        try {
            // mining 라우트의 status 엔드포인트 사용
            const response = await this.client.get(`/mining/status/${walletAddress}`);
            return response.data;
        } catch (error) {
            console.error('Failed to get user status:', error);
            throw error;
        }
    }

    /**
     * 추천 보상 상태 조회 (Step 4 실시간 연동용)
     * @param walletAddress 지갑 주소
     */
    public async getBonusStatus(walletAddress: string): Promise<any> {
        try {
            const response = await this.client.get(`/referral/stats/${walletAddress}`);
            if (response.data && response.data.success) {
                return {
                    referral: {
                        bonusStorage: response.data.data.referralBonusStorage,
                        rewardStorage: response.data.data.referralRewardStorage
                    }
                };
            }
            return null;
        } catch (error) {
            console.error('Failed to get bonus status:', error);
            return null;
        }
    }

    /**
     * 추천인 코드 서버 동기화 (Step 2 작업)
     * @param walletAddress 지갑 주소
     * @param myReferralCode 추천 코드
     */
    public async updateReferralCode(walletAddress: string, myReferralCode: string): Promise<any> {
        try {
            const response = await this.client.post('/user/code', { walletAddress, myReferralCode });
            return response.data;
        } catch (error) {
            console.error('Failed to update referral code:', error);
            throw error;
        }
    }

    /**
     * KYC 신청 데이터 제출 (Step 2 작업)
     * @param kycData KYC 신청 데이터 (이미지 Base64 포함)
     */
    public async submitKYC(kycData: any): Promise<any> {
        try {
            const response = await this.client.post('/kyc/submit', kycData);
            return response.data;
        } catch (error) {
            console.error('Failed to submit KYC:', error);
            throw error;
        }
    }

    /**
     * KYC 거버넌스 + 공고·접수 기간 설정 조회
     */
    public async getKYCConfig(): Promise<any> {
        try {
            const response = await this.client.get('/kyc/config');
            return response.data;
        } catch (error) {
            console.error('Failed to get KYC config:', error);
            return { success: true, isActive: true, isWithinPeriod: true }; // 실패 시 기본값 활성
        }
    }

    /**
     * [공정 6] 유저 본인 KYC 신청 현황 조회
     */
    public async getKYCUserStatus(walletAddress: string): Promise<any> {
        try {
            const response = await this.client.get(`/kyc/status/${encodeURIComponent(walletAddress)}`);
            return response.data;
        } catch (error) {
            console.error('Failed to get user KYC status:', error);
            throw error;
        }
    }

    /**
     * [공정 6] 유저 본인 KYC 신청 철회
     */
    public async withdrawKYC(walletAddress: string): Promise<any> {
        try {
            const response = await this.client.post('/kyc/withdraw', { walletAddress });
            return response.data;
        } catch (error) {
            console.error('Failed to withdraw KYC:', error);
            throw error;
        }
    }

    /**
     * KYC 거버넌스 + 공고 기간 설정 업데이트 (Admin 전용)
     */
    public async updateKYCConfig(
        payload: boolean | {
            isActive?: boolean;
            startDate?: string;
            endDate?: string;
            isAlwaysOpen?: boolean;
            noticeTitle?: string;
            noticeContent?: string;
        }
    ): Promise<any> {
        try {
            const body = typeof payload === 'boolean' ? { isActive: payload } : payload;
            const response = await this.client.post('/admin/kyc/config', body);
            return response.data;
        } catch (error) {
            console.error('Failed to update KYC config:', error);
            throw error;
        }
    }

    /**
     * [공정 6] KYC 다단계 신청자 목록 조회 (Admin 전용)
     */
    public async getKYCList(status: string = 'ALL'): Promise<any> {
        try {
            const response = await this.client.get(`/admin/kyc/list?status=${encodeURIComponent(status)}`);
            return response.data;
        } catch (error) {
            console.error('Failed to get KYC list:', error);
            throw error;
        }
    }

    /**
     * KYC 대기 리스트 조회 (Admin 전용 - 레거시 호환)
     */
    public async getKYCPendingList(): Promise<any> {
        try {
            const response = await this.client.get('/admin/kyc/pending');
            return response.data;
        } catch (error) {
            console.error('Failed to get KYC pending list:', error);
            throw error;
        }
    }

    /**
     * KYC 다단계 심사 결과 반영 (Admin 전용 - [공정 3 & 공정 6])
     */
    public async updateKYCStatus(walletAddress: string, status: string, reason?: string): Promise<any> {
        try {
            const response = await this.client.post('/admin/kyc/status', {
                walletAddress,
                status,
                rejectionReason: status === 'REJECTED' ? reason : undefined,
                holdReason: status === 'HOLD' ? reason : undefined
            });
            return response.data;
        } catch (error) {
            console.error('Failed to update KYC status:', error);
            throw error;
        }
    }

    /**
     * [Phase 2] 글로벌 마이그레이션 설정 조회
     */
    public async getMigrationConfig(): Promise<any> {
        try {
            const response = await this.client.get('/admin/migration/config');
            return response.data;
        } catch (error) {
            console.error('Failed to get migration config:', error);
            return { success: true, isActive: false };
        }
    }

    /**
     * [Phase 2] 글로벌 마이그레이션 설정 업데이트
     * @param isActive 활성화 여부
     */
    public async updateMigrationConfig(isActive: boolean): Promise<any> {
        try {
            const response = await this.client.post('/admin/migration/config', { isActive });
            return response.data;
        } catch (error) {
            console.error('Failed to update migration config:', error);
            throw error;
        }
    }

    /**
     * [Phase 4] P2P 송금 내역 기록 및 익스플로러 동기화
     */
    public async recordTransaction(txData: { senderAddress: string, recipientAddress: string, amount: number | string, fee: number | string }): Promise<any> {
        try {
            const response = await this.client.post('/transactions/record', txData);
            return response.data;
        } catch (error) {
            console.error('Failed to record transaction:', error);
            throw error;
        }
    }
    /**
     * [Phase 5 & 공정 3-5] 익스플로러용 최신 거래 내역 조회 (MAINNET | TESTNET 분리)
     */
    public async getLatestTransactions(network: 'MAINNET' | 'TESTNET' = 'MAINNET'): Promise<any> {
        try {
            const response = await this.client.get(`/transactions/latest?network=${network}`);
            return response.data;
        } catch (error) {
            console.error('Failed to fetch latest transactions:', error);
            return { success: false, data: [] };
        }
    }

    /**
     * [공정 3] 개인 지갑 송금/수신 거래 내역 조회 (MAINNET | TESTNET & ALL/SENT/RECEIVED)
     */
    public async getWalletTransactionHistory(
        walletAddress: string,
        network: 'MAINNET' | 'TESTNET' = 'MAINNET',
        direction: 'ALL' | 'SENT' | 'RECEIVED' = 'ALL',
        page: number = 1,
        limit: number = 20
    ): Promise<any> {
        try {
            const response = await this.client.get(
                `/transactions/history/${encodeURIComponent(walletAddress)}?network=${network}&direction=${direction}&page=${page}&limit=${limit}`
            );
            return response.data;
        } catch (error) {
            console.error('Failed to fetch wallet transaction history:', error);
            return { success: false, data: [], totalCount: 0, totalPages: 1, currentPage: 1 };
        }
    }

    /**
     * [공정 4-1] 반감기 정책 설정 조회 (Admin 거버넌스 전용)
     */
    public async getHalvingConfig(): Promise<any> {
        try {
            const response = await this.client.get('/admin/halving/config');
            return response.data;
        } catch (error) {
            console.error('Failed to get halving config:', error);
            throw error;
        }
    }

    /**
     * [공정 4-1] 반감기 정책 설정 업데이트 및 MongoDB 영구 저장 (Admin 거버넌스 전용)
     * @param configData 반감기 설정 데이터 (isEnabled, startDate, monthlyReductionRate, baseRate, description)
     */
    public async saveHalvingConfig(configData: any): Promise<any> {
        try {
            const response = await this.client.post('/admin/halving/config', configData);
            return response.data;
        } catch (error) {
            console.error('Failed to save halving config:', error);
            throw error;
        }
    }

    /**
     * [공정 4-1] 전체 마이너 최신 반감기 채굴률 즉시 일괄 동기화 (Admin 거버넌스 전용)
     */
    public async syncGlobalHalvingMiners(): Promise<any> {
        try {
            const response = await this.client.post('/admin/halving/sync-global');
            return response.data;
        } catch (error) {
            console.error('Failed to sync global halving miners:', error);
            throw error;
        }
    }
}

export const apiService = new ApiService();