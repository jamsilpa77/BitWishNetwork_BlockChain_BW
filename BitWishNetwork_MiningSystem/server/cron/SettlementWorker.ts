/**
 * BitWishNetwork BW 무인 정산 엔진 및 타임락 오토메이션 워커
 * 
 * ⚠️ 안전 수칙 헌장 및 무결성 원칙 준수:
 * 1. 100% Mongoose ODM 모델(User, MiningState, MonthlySettlement, BonusRecord) 기반 운영 DB(bitwish_mining) 매핑
 * 2. Decimal.js 50자리 부동소수점 정밀 연산 준수
 * 3. 매월 말일 23:59:59 자동 월간 정산 스냅샷 영구 장부(MonthlySettlement) 적립
 * 4. 매일 자정 00:00:00 15일 타임락 만료 순찰대 (LOCKED -> UNLOCKED 전환) 가동
 */

import * as cron from 'node-cron';
import Decimal from 'decimal.js';
import User from '../models/User';
import MiningState from '../models/MiningState';
import MonthlySettlement from '../models/MonthlySettlement';
import BonusRecord from '../models/BonusRecord';
import SystemConfig, { getExtensionPolicy, saveExtensionPolicy } from '../models/SystemConfig';

import { BlockMiningService } from '../services/BlockMiningService';
import { testnetRehearsalService } from '../services/TestnetRehearsalService';
import { HalvingPolicyEngine } from '../services/HalvingPolicyEngine';
import { migrationAirdropService } from '../services/MigrationAirdropService';
import { syncExtensionPolicyToMiners } from '../services/ExtensionPolicyService';

Decimal.set({ precision: 50 });

export class SettlementWorker {
    private isBlockSyncRunning: boolean = false;

    constructor() {
        console.log('⚙️ [SettlementWorker] Mongoose 무인 정산 및 타임락 오토메이션 엔진 기동 완료');
        this.initializeMidnightPatrol();
        this.initializeMonthlySnapshot();
        this.initializeMonthlyHalvingSchedule();
        this.initializeExtensionBetaPatrol();
        this.initializeGlobalBlockHeartbeat();
        this.initializeOnChainBlockSealer();
    }

    /**
     * [공정 3] 온체인 트랜잭션 블록 봉인 스케줄러 (3초 주기)
     * - bwChainCore 대기열(PENDING)의 메인넷 P2P·수수료 분할·1:1 마그 에어드롭을
     *   실제 물리 블록(bitwish_network.blocks)에 머클 루트로 봉인하고 SUCCESS 확정
     */
    private initializeOnChainBlockSealer(): void {
        console.log('⛓️ [SettlementWorker] 온체인 P2P·마그 블록 실링 엔진(3초 주기) 기동 완료');
        setInterval(async () => {
            try {
                await BlockMiningService.sealPendingOnChainTransactions();
                await testnetRehearsalService.sealPendingTestnetTransactions();
            } catch (error) {
                console.error('[OnChain Block Sealer Error]:', error);
            }
        }, 3000);
    }

    /**
     * [오토 하트비트 타이머] 24시간 무인 실시간 총발행량-물리블록 1:1 칼동기화 엔진
     * 10초 주기 정밀 감시: 오직 [Math.floor(totalSupply) > currentBlockCount] 일 때만 부족분 1:1 생성
     */
    private initializeGlobalBlockHeartbeat(): void {
        console.log('💓 [SettlementWorker] 백엔드 오토 하트비트 타이머(1:1 칼동기화 엔진) 기동 완료');
        setInterval(async () => {
            if (this.isBlockSyncRunning) {
                return;
            }
            this.isBlockSyncRunning = true;
            try {
                await BlockMiningService.syncGlobalBlocks();
            } catch (error) {
                console.error('[Heartbeat Engine Error] 블록 무인 동기화 감시 예외 발생:', error);
            } finally {
                this.isBlockSyncRunning = false;
            }
        }, 10000); // 10초 주기 정밀 체크
    }

    /**
     * [자정 순찰대] 매일 밤 자정(00:00:00 KST) 15일 타임락 기한 도래 검증 및 LOCKED -> UNLOCKED 전환
     */
    private initializeMidnightPatrol(): void {
        cron.schedule('0 0 * * *', async () => {
            console.log(`[SettlementWorker] 🌙 자정 순찰대 가동(KST): 타임락 15일 만료 유저 전수 검증 시작`);
            await this.executeTimelockRelease();
        }, {
            timezone: 'Asia/Seoul' // KST 한국 표준시 엄격 지정
        });
    }

    /**
     * [스냅샷] 매월 말일 23:59:59 월간 정산 자동 가동 (KST 한국 표준시 기준)
     */
    private initializeMonthlySnapshot(): void {
        cron.schedule('59 59 23 * * *', async () => {
            const now = new Date();
            // 한국 표준시(KST) 기준 현재 연, 월, 일 정밀 추출
            const kstDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' }); // YYYY-MM-DD
            const [year, month, day] = kstDateStr.split('-').map(Number);

            // 해당 월의 실제 마지막 날짜 계산 (11월: 30, 12월: 31, 2월: 28/29)
            const lastDayOfMonth = new Date(year, month, 0).getDate();

            if (day === lastDayOfMonth) {
                console.log(`[SettlementWorker] 📸 KST 말일 도래 확인(${kstDateStr}): 월간 채굴 보존 및 이관 스냅샷 가동`);
                await this.executeMonthlySnapshot();
            }
        }, {
            timezone: 'Asia/Seoul' // KST 한국 표준시 엄격 지정
        });
    }

    /**
     * [공정 4-3 세부 작업 3] 매월 1일 AM 00:00:00(KST) 무인 자동 선형 반감기 스케줄러
     */
    private initializeMonthlyHalvingSchedule(): void {
        // 매월 1일 AM 00:00:00 (KST 한국 표준시 정각 기준)
        cron.schedule('0 0 1 * *', async () => {
            console.log(`[SettlementWorker] ⏰ 매월 1일 KST 자정 도래: 무인 선형 반감기 자동 판별 및 전파 시작`);
            await this.executeMonthlyHalvingRoutine();
        }, {
            timezone: 'Asia/Seoul'
        });
    }

    /**
     * [공정 4 신설] 크롬 확장프로그램 베타 종료 일시 무인 감시 순찰대
     * 매 1분 주기 감시: 예약된 betaEndDate 도래 시 30% -> 10% 정규 모드로 무인 자동 전환
     */
    private initializeExtensionBetaPatrol(): void {
        console.log('🛡️ [SettlementWorker] 크롬 확장프로그램 베타 무인 순찰대(ExtensionBetaPatrol) 기동 완료');
        cron.schedule('*/1 * * * *', async () => {
            await this.executeExtensionBetaCheck();
        }, {
            timezone: 'Asia/Seoul'
        });
    }

    /**
     * 크롬 확장프로그램 베타 종료 판별 및 10% 일괄 자동 전환 루틴
     */
    public async executeExtensionBetaCheck(): Promise<boolean> {
        try {
            const policy = await getExtensionPolicy();

            // 베타가 가동 중(30%)이고, 종료 일시(betaEndDate)가 설정되어 있는 경우
            if (policy.isBetaActive && policy.betaEndDate) {
                const targetTime = new Date(policy.betaEndDate).getTime();
                const now = Date.now();

                // 지정 시각 도래 또는 경과 시 무인 자동 전환 가동
                if (now >= targetTime) {
                    console.log(`\n═══════════════════════════════════════════════════════════════════════════════`);
                    console.log(`[ExtensionBetaPatrol] 🚀 크롬 확장프로그램 클로즈 베타 종료 일시 도래 (${policy.betaEndDate})`);
                    console.log(`[ExtensionBetaPatrol] 🛡️ 30% 베타 모드를 공식 종료하고 10% 정규 운영 모드로 무인 자동 전환을 시작합니다...`);

                    const updatedPolicy = await saveExtensionPolicy({
                        isBetaActive: false,
                        betaEndDate: '',
                        lastAutoEndedAt: policy.betaEndDate,
                        description: `크롬 확장프로그램 클로즈 베타가 지정 일시(${policy.betaEndDate})에 무인 자동 종료되어 10% 정규 모드로 전환되었습니다.`
                    }, 'SYSTEM_PATROL_AUTO');

                    const newTargetRate = updatedPolicy.currentRate; // 0.10
                    const syncStats = await syncExtensionPolicyToMiners(newTargetRate);

                    console.log(
                        `[ExtensionBetaPatrol] ✅ 무인 자동 전환 완료! 확장프로그램 활성 대상 ${syncStats.syncedUsers}명 갱신 ` +
                        `(전체 채굴자 ${syncStats.totalMiners}명 중 / 미활성 ${syncStats.inactiveExtUsers}명 제외)`
                    );
                    console.log(`═══════════════════════════════════════════════════════════════════════════════\n`);
                    return true;
                }
            }
            return false;
        } catch (error) {
            console.error('[ExtensionBetaPatrol Error] 확장프로그램 베타 순찰 중 오류 발생:', error);
            return false;
        }
    }

    /**
     * 매월 1일 자정 무인 자동 반감기 판별, 전체 마이너 DB 동기화 및 터미널 정밀 브리핑 실행 로직
     */
    public async executeMonthlyHalvingRoutine(): Promise<void> {
        try {
            // 1. 메모리 캐시 즉각 무효화하여 최신 상태 유도
            HalvingPolicyEngine.invalidateCache();

            // 2. 최신 반감기 상태 판별
            const status = await HalvingPolicyEngine.getHalvingStatus();

            // 3. 반감기가 활성화(ON)되어 있고 시작일이 경과/도달한 경우
            if (status.config.isEnabled && status.isActive) {
                console.log('\n' +
                    '═══════════════════════════════════════════════════════════════════════════════\n' +
                    ' [BitWish Monthly Halving] ⏰ 새 월(Month) 진입: 무인 선형 반감기 자동 정밀 가동\n' +
                    '───────────────────────────────────────────────────────────────────────────────\n' +
                    ` • 발동 일시         : 매월 01일 AM 00:00:00 (KST 한국 표준시 정각)\n` +
                    ` • 적용 상태         : ${status.currentElapsedMonths}차 선형 감산 (-${status.currentReductionPercent.toFixed(1)}%) 정밀 발동\n` +
                    ` • 신규 기본 채굴률 : ${status.currentBaseRate} BW/h\n` +
                    '═══════════════════════════════════════════════════════════════════════════════\n'
                );

                // 4. 전체 활성 마이너들의 DB 장부(MiningState)에 새 기본 채굴률 무인 일괄 영구 동기화
                const syncResult = await HalvingPolicyEngine.syncGlobalMiners();
                console.log(`[BitWish Monthly Halving] ✅ 전체 활성 마이너 ${syncResult.updatedCount}명에게 새 기본 채굴률(${syncResult.currentBaseRate} BW/h)이 무인 자동 동기화되었습니다.`);
            }

            // 5. 정밀 거버넌스 종합 브리핑 터미널 출력
            HalvingPolicyEngine.printGovernanceBriefing(status);

        } catch (error) {
            console.error('[SettlementWorker] ❌ 월간 무인 반감기 스케줄 처리 중 오류 발생:', error);
        }
    }

    /**
     * 15일 타임락 해제 순찰대 실행 로직
     * - [공정 4-1] global_migration_status === true일 때 만료 시 MINER_POOL -> 유저 지갑 1:1 에어드롭(MIGRATED) 집행
     */
    public async executeTimelockRelease(): Promise<void> {
        try {
            const migrationConfig = await SystemConfig.findOne({ key: 'global_migration_status' });
            const isGlobalActive = migrationConfig ? Boolean(migrationConfig.value) : false;

            const lockedRecords = await MonthlySettlement.find({ migrationStatus: 'LOCKED' });
            const now = new Date();
            let unlockedCount = 0;
            let migratedCount = 0;

            for (const record of lockedRecords) {
                const user = await User.findOne({ walletAddress: new RegExp('^' + record.walletAddress.trim() + '$', 'i') });
                if (!user) continue;

                const isKycApproved = Boolean(user.isKycVerified || user.kycApplication?.status === 'APPROVED');
                if (!isKycApproved) {
                    record.migrationStatus = 'WAITING_KYC';
                    await record.save();
                    continue;
                }

                // [단일 기준일] max(settledAt, kycVerifiedDate) 기준 15일 경과 여부 측정
                const settledTime = record.settledAt
                    ? new Date(record.settledAt).getTime()
                    : (record.createdAt ? new Date(record.createdAt).getTime() : now.getTime());
                const kycTime = user.kycVerifiedDate ? new Date(user.kycVerifiedDate).getTime() : 0;
                const baseTime = Math.max(settledTime, kycTime);
                const diffTime = now.getTime() - baseTime;
                const diffDays = diffTime / (1000 * 60 * 60 * 24);

                if (diffDays >= 15) {
                    if (isGlobalActive) {
                        const airdropRes = await migrationAirdropService.executeAirdropForSettlement(record);
                        if (airdropRes.executed) migratedCount++;
                    } else {
                        record.migrationStatus = 'UNLOCKED';
                        record.migrationDate = now;
                        await record.save();
                        unlockedCount++;
                        console.log(`[SettlementWorker] 🔓 타임락 해제 완료(게이트 대기): ${record.walletAddress} (${record.year}-${record.month}) -> UNLOCKED`);
                    }
                }
            }

            // 게이트 ON 상태일 때 기존 UNLOCKED 대기 건도 즉시 소급 1:1 에어드롭 집행
            if (isGlobalActive) {
                const pendingAirdrops = await MonthlySettlement.find({
                    migrationStatus: 'UNLOCKED',
                    $or: [
                        { migrationTxHash: { $exists: false } },
                        { migrationTxHash: null },
                        { migrationTxHash: '' }
                    ]
                });
                for (const pending of pendingAirdrops) {
                    const airdropRes = await migrationAirdropService.executeAirdropForSettlement(pending);
                    if (airdropRes.executed) migratedCount++;
                }
            }

            console.log(`[SettlementWorker] 🌙 자정 순찰대 검증 종료: UNLOCKED ${unlockedCount}건, 1:1 마그 에어드롭(MIGRATED) ${migratedCount}건 완료.`);
        } catch (error) {
            console.error(`[SettlementWorker] ❌ 타임락 해제 처리 중 예외 발생:`, error);
        }
    }

    /**
     * 월간 말일 정산 스냅샷 실행 로직
     */
    public async executeMonthlySnapshot(): Promise<{ success: boolean; settledCount: number; targetYear: number; targetMonth: number; message: string }> {
        try {
            const now = new Date();
            const kstDateStr = now.toLocaleDateString('en-CA', { timeZone: 'Asia/Seoul' });
            const [kstYear, kstMonth] = kstDateStr.split('-').map(Number);
            const targetYear = kstYear;
            const targetMonth = kstMonth; // 1~12 (KST 기준 정밀 연월)

            // [공정 4-1 안전 방어선] 이전 비정상 실행 등으로 발생했을 수 있는 walletAddress null/빈값 결함 레코드 사전 정리
            await MonthlySettlement.deleteMany({
                $or: [
                    { walletAddress: null },
                    { walletAddress: '' },
                    { walletAddress: { $exists: false } }
                ]
            });

            const users = await User.find({ isSystemWallet: { $ne: true } });
            console.log(`[SettlementWorker] ${targetYear}-${targetMonth} 월간 정산 스냅샷 대상 회원: 총 ${users.length}명`);

            let settledCount = 0;

            for (const user of users) {
                const walletAddress = user.walletAddress;
                const normalizedAddress = walletAddress.trim();
                const isKycApproved = Boolean(user.isKycVerified || user.kycApplication?.status === 'APPROVED');
                const migrationStatus = isKycApproved ? 'LOCKED' : 'WAITING_KYC';

                const miningState = await MiningState.findOne({
                    walletAddress: new RegExp('^' + normalizedAddress + '$', 'i')
                });
                let bonusRecord = await BonusRecord.findOne({
                    walletAddress: new RegExp('^' + normalizedAddress + '$', 'i')
                });

                if (!miningState) continue;

                // [공정 2 수복 & 공정 P-3] 스냅샷 직전 미동기화 실시간 채굴량 65% 커뮤니티 / 15% 파트너(+30%) 50자리 분리 소급 결산
                if (miningState.isMining) {
                    const lastSync = miningState.lastSyncTime || (miningState as any).updatedAt || now;
                    const diffSeconds = Math.max(0, (now.getTime() - new Date(lastSync).getTime()) / 1000);
                    if (diffSeconds > 0) {
                        const baseRate = new Decimal(miningState.currentBaseRate || '0.25');
                        const attendanceRate = miningState.isAttendanceActive ? new Decimal('0.05') : new Decimal('0');
                        const referralRate = new Decimal(miningState.referralBonusRate || '0');
                        const extensionRate = new Decimal(miningState.extensionBonusRate || '0');
                        const isPartnerActive = miningState.partnerStatus === 'REGISTERED' || miningState.partnerStatus === 'APPROVED';
                        const partnerRate = isPartnerActive ? new Decimal(miningState.partnerBonusRate || '0.3') : new Decimal('0');

                        const communityRate = baseRate
                            .mul(new Decimal(1).plus(attendanceRate))
                            .mul(new Decimal(1).plus(referralRate))
                            .mul(new Decimal(1).plus(extensionRate));
                        const totalRate = communityRate.mul(new Decimal(1).plus(partnerRate));
                        const partnerDeltaRate = totalRate.minus(communityRate);

                        // 1. 커뮤니티 몫 (65% 풀) 실시간 증분 소급 합산
                        const currentReward = new Decimal(miningState.accumulatedReward || '0');
                        const livePendingCommunity = communityRate.div(3600).mul(diffSeconds);
                        miningState.accumulatedReward = currentReward.plus(livePendingCommunity).toFixed(50);

                        // 2. 가맹점 +30% 채굴분 (15% 파트너 풀) 실시간 증분 소급 합산
                        if (partnerDeltaRate.gt(0)) {
                            if (!bonusRecord) {
                                bonusRecord = new BonusRecord({
                                    walletAddress: normalizedAddress,
                                    referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                                    referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
                                    partnerBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                                    partnerMiningBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                                    referralList: [],
                                    attendanceHistory: []
                                });
                            }
                            const livePendingPartner = partnerDeltaRate.div(3600).mul(diffSeconds);
                            const currentPartnerMining = new Decimal(bonusRecord.partnerMiningBonusStorage || '0');
                            bonusRecord.partnerMiningBonusStorage = currentPartnerMining.plus(livePendingPartner).toFixed(50);
                        }

                        // 3. 추천 보너스 보관함 실시간 증분 소급 합산 (50자리 초정밀 연산)
                        if (bonusRecord && referralRate.gt(0)) {
                            const referralRatePerSecond = baseRate.mul(referralRate).div(3600);
                            const livePendingBonus = referralRatePerSecond.mul(diffSeconds);
                            const currentBonusStorage = new Decimal(bonusRecord.referralBonusStorage || '0');
                            bonusRecord.referralBonusStorage = currentBonusStorage.plus(livePendingBonus).toFixed(50);
                        }
                        miningState.lastSyncTime = now;
                    }
                }

                const currentMined = new Decimal(miningState.accumulatedReward || '0');
                const currentRefBonus = new Decimal(bonusRecord?.referralBonusStorage || '0');
                const currentPartnerMiningBonus = new Decimal(bonusRecord?.partnerMiningBonusStorage || '0');
                const communityAmountDec = currentMined.plus(currentRefBonus);
                const partnerAmountDec = currentPartnerMiningBonus;
                const totalSettled = communityAmountDec.plus(partnerAmountDec);

                // [공정 3] 월말 스냅샷 정산 직전 미기록 1 BW 돌파분 개인 채굴 증명 기록 소급 저장
                await BlockMiningService.recordPersonalBlockProofs(normalizedAddress, miningState, bonusRecord);

                if (totalSettled.isZero()) continue;

                const minedAmountStr = currentMined.toFixed(50);
                const bonusAmountStr = currentRefBonus.plus(currentPartnerMiningBonus).toFixed(50);
                const communityAmountStr = communityAmountDec.toFixed(50);
                const partnerAmountStr = partnerAmountDec.toFixed(50);
                const totalAmountStr = totalSettled.toFixed(50);

                // [공정 4-1 수복 & 공정 P-3] MonthlySettlement 영구 장부에 65% 커뮤니티 / 15% 파트너 분리 기록
                await MonthlySettlement.findOneAndUpdate(
                    { 
                        walletAddress: normalizedAddress, 
                        year: targetYear, 
                        month: targetMonth 
                    },
                    {
                        $set: {
                            minedAmount: minedAmountStr,
                            bonusAmount: bonusAmountStr,
                            communityAmount: communityAmountStr,
                            partnerAmount: partnerAmountStr,
                            totalAmount: totalAmountStr,
                            settledAt: now,
                            migrationStatus: migrationStatus
                        },
                        $setOnInsert: {
                            walletAddress: normalizedAddress,
                            year: targetYear,
                            month: targetMonth,
                            createdAt: now
                        }
                    },
                    { upsert: true, new: true }
                );

                // 2. 실시간 당월 채굴량 '0'으로 초기화하여 다음 달로 이관 (추천 수/속도는 영구 유지)
                miningState.accumulatedReward = '0.00000000000000000000000000000000000000000000000000';
                miningState.lastSyncTime = now;
                // [4공정 수복] 채굴량 기준점도 0으로 리셋 — 다음 달부터 0→1 BW 도달 시 블록 생성 재개
                miningState.lastBlockRewardThreshold = '0';
                await miningState.save();

                // 3. 추천 보너스 보관함 + 당월 가맹점 채굴분 초기화 (일회성 승인 2 BW partnerBonusStorage는 영구 보존)
                if (bonusRecord) {
                    const hasRefBonus = !new Decimal(bonusRecord.referralBonusStorage || '0').isZero();
                    const hasPartnerMiningBonus = !new Decimal(bonusRecord.partnerMiningBonusStorage || '0').isZero();
                    if (hasRefBonus || hasPartnerMiningBonus) {
                        if (hasRefBonus) {
                            bonusRecord.referralBonusStorage = '0.00000000000000000000000000000000000000000000000000';
                            (bonusRecord as any).lastBonusBlockThreshold = '0';
                        }
                        if (hasPartnerMiningBonus) {
                            bonusRecord.partnerMiningBonusStorage = '0.00000000000000000000000000000000000000000000000000';
                        }
                        await bonusRecord.save();
                    }
                }

                settledCount++;
                console.log(`[SettlementWorker] ✅ 정산 완료: ${walletAddress} (${targetYear}-${targetMonth}) [${migrationStatus}] - 수량: ${totalSettled.toFixed(8)} BW`);
            }

            console.log(`[SettlementWorker] 🎉 ${targetYear}-${targetMonth} 월간 무인 스냅샷 공정 성공적 종료! 총 ${settledCount}명 정산 적립 완료.`);
            return {
                success: true,
                settledCount,
                targetYear,
                targetMonth,
                message: `${targetYear}년 ${targetMonth}월 정산 스냅샷이 성공적으로 완료되었습니다. (정산 인원: ${settledCount}명)`
            };
        } catch (error: any) {
            console.error(`[SettlementWorker] ❌ 월간 스냅샷 처리 중 심각한 오류 발생:`, error);
            return {
                success: false,
                settledCount: 0,
                targetYear: 0,
                targetMonth: 0,
                message: error.message || '월간 정산 스냅샷 처리 중 오류가 발생했습니다.'
            };
        }
    }
}

export const settlementWorker = new SettlementWorker();
