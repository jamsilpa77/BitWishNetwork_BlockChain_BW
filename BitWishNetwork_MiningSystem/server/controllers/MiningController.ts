/**
 * BitWishNetwork Mining System
 * Mining Controller
 * 
 * ⚠️ 중요 준수 사항:
 * 1. 서버 시간 기준의 엄격한 채굴량 계산
 * 2. 50자리 정밀도 연산 (Decimal.js 사용)
 * 3. 리셋 방지 및 오프라인 채굴 보상 로직 구현
 */

import { Request, Response } from 'express';
import mongoose from 'mongoose';
import MiningState from '../models/MiningState';
import User from '../models/User';
import BonusRecord from '../models/BonusRecord';
import MonthlySettlement from '../models/MonthlySettlement';
import Decimal from 'decimal.js';
import { BlockMiningService } from '../services/BlockMiningService';
import { HalvingPolicyEngine } from '../services/HalvingPolicyEngine';
import { userController } from './UserController';

// 50자리 정밀도 설정
Decimal.set({ precision: 50 });

export class MiningController {

    /**
     * 마이닝 시작
     */
    public async startMining(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.body;

            let totalBlockCount = 31;
            let distributedFee = null;
            let successState = null;

            // [절대 준수 3] 블록 생성, 추천 보상 30 BW 스냅샷 유지, 수수료 누적 연산 및 MongoDB 반영을 트랜잭션으로 묶는 함수 정의
            const runDatabaseOperations = async (dbSession?: mongoose.ClientSession) => {
                let state = await MiningState.findOne({ walletAddress }).session(dbSession || null);

                if (!state) {
                    // 최초 시작 시 상태 생성
                    const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();
                    state = new MiningState({
                        walletAddress,
                        isMining: true,
                        miningStartTime: new Date(),
                        lastSyncTime: new Date(),
                        currentBaseRate: effectiveBaseRate.toFixed(8),
                        currentTotalRate: effectiveBaseRate.toFixed(8)
                    });
                } else {
                    // 이미 존재하는 경우 상태 업데이트
                    if (!state.isMining) {
                        state.isMining = true;
                        state.miningStartTime = new Date(); // 재시작 시간 기록
                        state.lastSyncTime = new Date();
                    }
                }

                // [7단계 수술] 실시간 동기화 보정 엔진 (Sync Guard) 이식
                // 채굴을 시작하는 시점에 실제 자식 수를 다시 카운트하여 마이닝 상태를 강제 동기화함
                const user = await User.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') }).session(dbSession || null);
                if (user) {
                    // 1. 실제 자식 수 전수 조사 (신/구 버전 및 지갑주소 변종 동시 대응)
                    const parentBase = (user.myReferralCode || '').substring(0, 11);
                    const searchQuery = {
                        $or: [
                            { referrerCode: new RegExp('^\\s*' + (user.myReferralCode || '').trim() + '\\s*$', 'i') },
                            { referrerCode: new RegExp('^\\s*' + (user.walletAddress || '').trim() + '\\s*$', 'i') },
                            { referrerCode: new RegExp('^' + parentBase, 'i') }
                        ]
                    };
                    const actualReferralCount = await User.countDocuments(searchQuery).session(dbSession || null);

                    console.log(`[SyncGuard] Re-counting for ${walletAddress}: Actual=${actualReferralCount}, Stored=${state.referralCount}`);

                    // 2. 수치 강제 보정 및 보너스율 재계산 (공정 1 정규 공식 이식)
                    const hasParent = user.referrerCode && user.referrerCode.trim() !== '';
                    const initialBonus = hasParent ? new Decimal(0.02) : new Decimal(0);
                    const correctedReferralRate = initialBonus.plus(new Decimal(actualReferralCount).mul(0.02));

                    state.referralCount = actualReferralCount;
                    state.referralBonusRate = correctedReferralRate.toString();

                    // 3. 최종 채굴률(currentTotalRate) 합산 업데이트 (반감기 정책 엔진 동적 연동)
                    const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();
                    state.currentBaseRate = effectiveBaseRate.toFixed(8);
                    const baseRate = effectiveBaseRate;
                    const attendanceRate = state.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
                    const partnerRate = (state.partnerStatus === 'REGISTERED' || state.partnerStatus === 'APPROVED')
                        ? new Decimal(state.partnerBonusRate || '0.3')
                        : new Decimal(0);

                    const extensionRate = new Decimal(state.extensionBonusRate || '0');

                    state.currentTotalRate = baseRate
                        .mul(new Decimal(1).plus(attendanceRate))
                        .mul(new Decimal(1).plus(correctedReferralRate))
                        .mul(new Decimal(1).plus(partnerRate))
                        .mul(new Decimal(1).plus(extensionRate))
                        .toString();

                    console.log(`[SyncGuard] ${walletAddress} rate corrected to: ${state.currentTotalRate}`);
                }

                await state.save({ session: dbSession });
                successState = state;

                // [1공정 수복] 최초 채굴 시작 시 억제 블록 강제 생성 코드 제거 및 대시보드 블록 수 동기화
                const currentBlockCount = await BlockMiningService.getTotalBlockCount();
                totalBlockCount = currentBlockCount;
                distributedFee = { ecosystemFund: '0', foundationFund: '0' };
            };

            // Mongoose 세션 트랜잭션 수행 시도 (ReplicaSet 환경 대응)
            const session = await mongoose.startSession();
            try {
                await session.withTransaction(async () => {
                    await runDatabaseOperations(session);
                });
            } catch (txError: any) {
                // Standalone MongoDB 환경 등의 이유로 트랜잭션이 지원되지 않는 경우 예외 처리 후 트랜잭션 없이 실행
                if (txError.message?.includes('Transaction numbers are only allowed') ||
                    txError.message?.includes('does not support transactions') ||
                    txError.codeName === 'CommandNotSupportedOnReplicaSetMember' ||
                    txError.code === 20) {
                    console.warn('[MiningController] DB does not support transactions. Falling back to non-transaction execution.');
                    await runDatabaseOperations();
                } else {
                    throw txError;
                }
            } finally {
                await session.endSession();
            }

            res.status(200).json({
                success: true,
                serverTimestamp: Date.now(),
                data: successState,
                totalBlockCount: totalBlockCount,
                distributedFee: distributedFee
            });
        } catch (error) {
            console.error('Start mining error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 마이닝 정지
     */
    public async stopMining(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.body;

            const state = await MiningState.findOne({ walletAddress });

            if (state && state.isMining) {
                // 정지 전까지의 채굴량 정산
                await this.calculatePendingReward(state);

                state.isMining = false;
                state.miningStartTime = null;
                state.lastSyncTime = new Date();
                await state.save();
            }

            res.status(200).json({ success: true, data: state });
        } catch (error) {
            console.error('Stop mining error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 마이닝 데이터 동기화 (30초 주기)
     * 핵심 로직: 클라이언트가 보낸 데이터가 아닌, 서버 시간 기준으로 계산하여 업데이트
     * 추천 보너스 2% 분리 계산 및 저장
     */
    public async syncMiningData(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.body;

            const state = await MiningState.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });

            if (!state) {
                res.status(404).json({ success: false, message: 'Mining state not found' });
                return;
            }

            // [Step 2: Healer Engine] 실시간 동기화 중 데이터 정합성 상시 수복 (자식 0명 유저 포함)
            const user = await User.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });
            if (user) {
                const parentBase = (user.myReferralCode || '').substring(0, 11);
                const referrals = await User.find({
                    $or: [
                        { referrerCode: new RegExp('^\\s*' + (user.myReferralCode || '').trim() + '\\s*$', 'i') },
                        { referrerCode: new RegExp('^\\s*' + (user.walletAddress || '').trim() + '\\s*$', 'i') },
                        { referrerCode: new RegExp('^' + parentBase, 'i') }
                    ]
                });

                const actualCount = referrals.length;
                const hasParent = user.referrerCode && user.referrerCode.trim() !== '';
                const initialBonus = hasParent ? new Decimal(0.02) : new Decimal(0);
                const correctedRate = initialBonus.plus(new Decimal(actualCount).mul(0.02));

                let isChanged = false;
                if (state.referralCount !== actualCount) {
                    state.referralCount = actualCount;
                    isChanged = true;
                }
                if (!new Decimal(state.referralBonusRate || '0').equals(correctedRate)) {
                    state.referralBonusRate = correctedRate.toString();
                    isChanged = true;
                }

                if (isChanged) {
                    const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();
                    state.currentBaseRate = effectiveBaseRate.toFixed(8);
                    const baseRate = effectiveBaseRate;
                    const attendanceRate = state.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
                    const partnerRate = (state.partnerStatus === 'REGISTERED' || state.partnerStatus === 'APPROVED')
                        ? new Decimal(state.partnerBonusRate || '0.3')
                        : new Decimal(0);

                    const extensionRate = new Decimal(state.extensionBonusRate || '0');

                    state.currentTotalRate = baseRate
                        .mul(new Decimal(1).plus(attendanceRate))
                        .mul(new Decimal(1).plus(correctedRate))
                        .mul(new Decimal(1).plus(partnerRate))
                        .mul(new Decimal(1).plus(extensionRate))
                        .toString();

                    console.log(`[HEALER-SYNC] Corrected for ${walletAddress}: Count=${actualCount}`);
                }
            }

            if (state.isMining) {
                const now = new Date();
                const lastSync = new Date(state.lastSyncTime);
                const diffSeconds = (now.getTime() - lastSync.getTime()) / 1000;

                if (diffSeconds > 0) {
                    // [공정 P-3] 65% 커뮤니티 풀 / 15% 파트너 풀(+30%) 실시간 분리 연산 (Decimal 50자리 정밀도)
                    const currentReward = new Decimal(state.accumulatedReward || '0');
                    const baseRate = new Decimal(state.currentBaseRate || '0.25');
                    const attendanceRate = state.isAttendanceActive ? new Decimal('0.05') : new Decimal('0');
                    const referralRate = new Decimal(state.referralBonusRate || '0');
                    const extensionRate = new Decimal(state.extensionBonusRate || '0');
                    const isPartnerActive = state.partnerStatus === 'REGISTERED' || state.partnerStatus === 'APPROVED';
                    const partnerRate = isPartnerActive ? new Decimal(state.partnerBonusRate || '0.3') : new Decimal('0');

                    const communityRate = baseRate
                        .mul(new Decimal(1).plus(attendanceRate))
                        .mul(new Decimal(1).plus(referralRate))
                        .mul(new Decimal(1).plus(extensionRate));
                    const totalRate = communityRate.mul(new Decimal(1).plus(partnerRate));
                    const partnerDeltaRate = totalRate.minus(communityRate);

                    const communityAdditionalReward = communityRate.div(3600).mul(diffSeconds);
                    const partnerAdditionalReward = partnerDeltaRate.gt(0)
                        ? partnerDeltaRate.div(3600).mul(diffSeconds)
                        : new Decimal('0');

                    // 2. 추천 보너스(2%) 및 가맹점 채굴 보너스(+30%) 분리 누적 (대소문자 무시 검색 적용)
                    const needBonusRecord = referralRate.gt(0) || partnerAdditionalReward.gt(0);
                    let bonusRecordForSync = needBonusRecord
                        ? await BonusRecord.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') })
                        : null;

                    if (partnerAdditionalReward.gt(0) && !bonusRecordForSync) {
                        bonusRecordForSync = new BonusRecord({
                            walletAddress: state.walletAddress || walletAddress,
                            referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                            referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
                            partnerBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                            partnerMiningBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                            referralList: [],
                            attendanceHistory: []
                        });
                    }

                    if (bonusRecordForSync) {
                        let bonusModified = false;

                        // 2-1. 추천 보너스 2% 계산
                        if (referralRate.gt(0)) {
                            const referralRatePerSecond = baseRate.mul(referralRate).div(3600);
                            const referralBonus = referralRatePerSecond.mul(diffSeconds);

                            const currentStorage = new Decimal(bonusRecordForSync.referralBonusStorage || '0');
                            bonusRecordForSync.referralBonusStorage = currentStorage.plus(referralBonus).toString();

                            if (bonusRecordForSync.referralList.length > 0) {
                                const bonusPerReferral = referralBonus.div(bonusRecordForSync.referralList.length);
                                for (let i = 0; i < bonusRecordForSync.referralList.length; i++) {
                                    const currentAccumulated = new Decimal(bonusRecordForSync.referralList[i].accumulatedBonus || '0');
                                    bonusRecordForSync.referralList[i].accumulatedBonus = currentAccumulated.plus(bonusPerReferral).toString();
                                }
                            }
                            bonusModified = true;
                        }

                        // 2-2. [공정 P-3] 가맹점 +30% 채굴분 순수 증분 → partnerMiningBonusStorage (일회성 partnerBonusStorage 보존)
                        if (partnerAdditionalReward.gt(0)) {
                            const currentPartnerMining = new Decimal(bonusRecordForSync.partnerMiningBonusStorage || '0');
                            bonusRecordForSync.partnerMiningBonusStorage = currentPartnerMining.plus(partnerAdditionalReward).toFixed(50);
                            bonusModified = true;
                        }

                        if (bonusModified) {
                            await bonusRecordForSync.save();
                        }
                    }

                    // 3. 커뮤니티 몫 누적 보상 업데이트 (65% 커뮤니티 풀 전용)
                    const newAccumulatedReward = currentReward.plus(communityAdditionalReward);
                    state.accumulatedReward = newAccumulatedReward.toFixed(50);
                    state.lastSyncTime = now;

                    // [공정 3] 개인 1 BW 돌파 시 blocktransactions 개인 채굴 증명 기록 복원
                    const latestBonus = referralRate.gt(0)
                        ? (bonusRecordForSync || await BonusRecord.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') }))
                        : null;
                    await BlockMiningService.recordPersonalBlockProofs(walletAddress, state, latestBonus);
                    if (latestBonus && latestBonus.isModified('lastBonusBlockThreshold')) {
                        await latestBonus.save();
                    }

                    // [2공정 수복] 30초 마이닝 동기화 시 글로벌 단일 정문 엔진 비동기 호출
                    BlockMiningService.syncGlobalBlocks().catch(err => {
                        console.error('❌ [2공정] 글로벌 블록 동기화 에러:', err);
                    });

                    await state.save();
                }
            }

            // [Step 4 Fix & 공정 P-3] 최신 보너스 잔액(일회성 + 당월 가맹점 채굴분 포함) 반환
            const bonusRecord = await BonusRecord.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });

            res.status(200).json({
                success: true,
                data: {
                    ...state.toObject(),
                    referralBonusStorage: bonusRecord?.referralBonusStorage || '0.00000000',
                    referralRewardStorage: bonusRecord?.referralRewardStorage || '0.00000000',
                    partnerBonusStorage: bonusRecord?.partnerBonusStorage || '0.00000000',
                    partnerMiningBonusStorage: bonusRecord?.partnerMiningBonusStorage || '0.00000000'
                }
            });
        } catch (error) {
            console.error('Sync mining error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 사용자 상태 조회 (초기 접속 시 복구용)
     */
    public async getUserStatus(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.params;

            const user = await User.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });
            const miningState = await MiningState.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });
            // [Step 2-1 Fix] BonusRecord 조회 추가 (대소문자 무시 검색 적용)
            const bonusRecord = await BonusRecord.findOne({ walletAddress: new RegExp('^' + walletAddress + '$', 'i') });

            // [공통 직결] 최신 반감기 유효 기본 채굴률 사전 조회
            const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();

            // [Step 2: Healer Engine] 데이터 정합성 수복 로직 (자식 0명 유저 포함 전수 조사)
            if (miningState) {
                // 1. 실제 추천인 데이터 전수 조사 (Robust Search Query)
                const parentBase = (user?.myReferralCode || '').substring(0, 11);
                const referrals = await User.find({
                    $or: [
                        { referrerCode: new RegExp('^\\s*' + (user?.myReferralCode || '').trim() + '\\s*$', 'i') },
                        { referrerCode: new RegExp('^\\s*' + (user?.walletAddress || '').trim() + '\\s*$', 'i') },
                        { referrerCode: new RegExp('^' + parentBase, 'i') }
                    ]
                });

                const actualCount = referrals.length;

                // 2. MiningState 카운트 및 보너스율 강제 보정 (공정 1 정규 공식 이식)
                const hasParent = user?.referrerCode && user.referrerCode.trim() !== '';
                const initialBonus = hasParent ? new Decimal(0.02) : new Decimal(0);
                const correctedRate = initialBonus.plus(new Decimal(actualCount).mul(0.02));

                let isChanged = false;
                if (miningState.referralCount !== actualCount) {
                    miningState.referralCount = actualCount;
                    isChanged = true;
                }

                // 보너스율 정밀 비교 (Decimal.js 사용)
                if (!new Decimal(miningState.referralBonusRate || '0').equals(correctedRate)) {
                    miningState.referralBonusRate = correctedRate.toString();
                    isChanged = true;
                }

                // [공정 4-4 세부 작업 2] 반감기 기본 채굴률 변동 감지 및 미채굴 대기 상태 즉시 최신화
                const isBaseRateChanged = !new Decimal(miningState.currentBaseRate || '0.25').equals(effectiveBaseRate);

                if (isChanged || isBaseRateChanged) {
                    miningState.currentBaseRate = effectiveBaseRate.toFixed(8);
                    const baseRate = effectiveBaseRate;
                    const attendanceRate = miningState.isAttendanceActive ? new Decimal(0.05) : new Decimal(0);
                    const partnerRate = (miningState.partnerStatus === 'REGISTERED' || miningState.partnerStatus === 'APPROVED')
                        ? new Decimal(miningState.partnerBonusRate || '0.3')
                        : new Decimal(0);

                    const extensionRate = new Decimal(miningState.extensionBonusRate || '0');
                    const activeReferralRate = new Decimal(miningState.referralBonusRate || '0');

                    miningState.currentTotalRate = baseRate
                        .mul(new Decimal(1).plus(attendanceRate))
                        .mul(new Decimal(1).plus(activeReferralRate))
                        .mul(new Decimal(1).plus(partnerRate))
                        .mul(new Decimal(1).plus(extensionRate))
                        .toFixed(8);

                    await miningState.save();
                    console.log(`[HEALER] MiningState sync for ${walletAddress}: Count=${actualCount}, BaseRate=${miningState.currentBaseRate}, Rate=${miningState.currentTotalRate}`);
                }

                // 3. BonusRecord 수복 (리스트가 비어있거나 레코드가 없는 경우)
                if (!bonusRecord || (actualCount > 0 && bonusRecord.referralList.length === 0)) {
                    let record = bonusRecord;
                    if (!record) {
                        record = new BonusRecord({
                            walletAddress: walletAddress.toUpperCase(),
                            referralBonusStorage: '0',
                            referralRewardStorage: '0',
                            referralList: []
                        });
                    }

                    if (actualCount > 0) {
                        record.referralList = referrals.map((ref: any) => ({
                            childWalletAddress: ref.walletAddress,
                            joinedAt: ref.createdAt || new Date(),
                            accumulatedBonus: '0',
                            isKycVerified: ref.isKycVerified || false,
                            rewardStatus: 'PENDING'
                        }));
                    }

                    await record.save();
                    // 하단 응답에서 최신 데이터를 사용하도록 변수 업데이트
                    (bonusRecord as any) = record;
                    console.log(`[HEALER] BonusRecord restored for ${walletAddress}: Referrals=${actualCount}`);
                }
            }

            if (miningState) {
                // [공정 5-1 수복] 출석 보너스 유효기간 검사 (매일 오전 9시 기준) 및 공식 무결성 보장
                const now = new Date();
                const cutoffTime = new Date();
                cutoffTime.setHours(9, 0, 0, 0);

                // 현재 시간이 9시 이전이면, 기준은 어제 9시
                if (now.getHours() < 9) {
                    cutoffTime.setDate(cutoffTime.getDate() - 1);
                }

                // 마지막 출석 시간이 기준 시간보다 이전이면 만료 처리
                if (miningState.isAttendanceActive && miningState.attendanceDate) {
                    const lastAttendance = new Date(miningState.attendanceDate);
                    if (lastAttendance < cutoffTime) {
                        console.log('[AUTO-EXPIRE] Attendance bonus expired for:', walletAddress);
                        miningState.isAttendanceActive = false;

                        // [공정 5-1 핵심 수복]:
                        // 1. 반감기 최신 기본 채굴률(effectiveBaseRate) 반영
                        // 2. 가맹점 보너스(partnerRate 1.25) 절대 누락 방지 및 곱연산 유지
                        // 3. 추천(referralRate), 크롬익스텐션(extensionRate) 보너스 온전 보존
                        const baseRate = effectiveBaseRate; // 위에서 조회한 HalvingPolicyEngine.getCurrentBaseRate()
                        miningState.currentBaseRate = baseRate.toFixed(8);

                        const referralRate = new Decimal(miningState.referralBonusRate || '0');
                        const partnerRate = (miningState.partnerStatus === 'REGISTERED' || miningState.partnerStatus === 'APPROVED')
                            ? new Decimal(miningState.partnerBonusRate || '0.3')
                            : new Decimal(0);
                        const extensionRate = new Decimal(miningState.extensionBonusRate || '0');

                        miningState.currentTotalRate = baseRate
                            .mul(new Decimal(1).plus(referralRate))
                            .mul(new Decimal(1).plus(partnerRate))
                            .mul(new Decimal(1).plus(extensionRate))
                            .toFixed(8);

                        await miningState.save();
                        console.log(`[AUTO-EXPIRE] Recalculated TotalRate for ${walletAddress}: BaseRate=${miningState.currentBaseRate}, Partner=${partnerRate}, TotalRate=${miningState.currentTotalRate}`);
                    }
                }
            }

            if (miningState && miningState.isMining) {
                const now = new Date();
                const lastSync = new Date(miningState.lastSyncTime);
                const diffSeconds = (now.getTime() - lastSync.getTime()) / 1000;

                if (diffSeconds > 0) {
                    // 1. 메인 채굴 보상 소급 정산 (조회 전용 소급 가산)
                    await this.calculatePendingReward(miningState);

                    // 2. 추천 보너스 보관함 소급 정산
                    if (new Decimal(miningState.referralBonusRate || '0').gt(0)) {
                        const baseRate = new Decimal(miningState.currentBaseRate || '0.25');
                        const referralRate = new Decimal(miningState.referralBonusRate || '0');
                        const referralRatePerSecond = baseRate.mul(referralRate).div(3600);
                        const referralBonusDelta = referralRatePerSecond.mul(diffSeconds);

                        // 장부 수록
                        if (bonusRecord) {
                            const currentStorage = new Decimal(bonusRecord.referralBonusStorage || '0');
                            const newBonusStorage = currentStorage.plus(referralBonusDelta);
                            bonusRecord.referralBonusStorage = newBonusStorage.toString();
                            await bonusRecord.save();
                        }
                    }
                }
                // [공정 3] 재접속 시 소급 정산된 1 BW 돌파분 개인 채굴 증명 기록 복원
                await BlockMiningService.recordPersonalBlockProofs(walletAddress, miningState, bonusRecord);
                if (bonusRecord && bonusRecord.isModified('lastBonusBlockThreshold')) {
                    await bonusRecord.save();
                }

                miningState.lastSyncTime = new Date();
                await miningState.save();
            }

            // [공정 1 수복] 50자리 초정밀 회계 정산 엔진 연동 (availableBalance, totalSettledAmount, unlockedSettledAmount, sent/received)
            const accounting = await userController.calculateWalletAccounting(walletAddress);
            const totalSettledAmount = new Decimal(accounting.totalSettledAmount);
            const availableBalanceStr = accounting.availableBalance;
            const unlockedSettledAmountStr = accounting.unlockedSettledAmount;

            // [2단계 핵심] 영구 장부(MonthlySettlement)에서 최신 정산 이력 조회 (대소문자 무시 검색 적용)
            const miningHistory = await MonthlySettlement.find({ walletAddress: new RegExp('^' + walletAddress.trim() + '$', 'i') }).sort({ year: -1, month: -1 });

            // [수복 2차] 랭킹 시스템과 100% 동일한 실시간 보정(LiveBoost) 엔진 가동
            const now = new Date();
            let liveBoostAmount = new Decimal(0);

            if (miningState?.isMining) {
                const lastSync = miningState.lastSyncTime || (miningState as any).updatedAt || now;
                const diffSeconds = (now.getTime() - new Date(lastSync).getTime()) / 1000;
                const ratePerHour = new Decimal(miningState.currentTotalRate || '0.25');
                // 초단위 실시간 증분 계산 (50자리 정밀도)
                liveBoostAmount = new Decimal(diffSeconds).mul(ratePerHour).div(3600);
            }

            // [수복 로직] 현재 채굴량 + 과거 정산 합계 + 실시간 보정치 = 진짜 전체 누적 보상 (랭킹 100% 동기화)
            const trueLifeTimeMined = new Decimal(miningState?.accumulatedReward || '0')
                .plus(totalSettledAmount)
                .plus(liveBoostAmount)
                .toString();

            // [공정 4-4 세부 작업 2] 아직 채굴을 시작하지 않은 신규 지갑도 최신 반감기 채굴률 즉시 선반영
            const currentBaseRateStr = effectiveBaseRate.toFixed(8);

            const hasParent = user?.referrerCode && user.referrerCode.trim() !== '';
            const initialBonus = hasParent ? new Decimal(0.02) : new Decimal(0);
            const initialTotalRate = effectiveBaseRate.mul(new Decimal(1).plus(initialBonus)).toFixed(8);

            const safeUser = user ? user.toObject() : null;
            if (safeUser) {
                delete (safeUser as any).otpSecret;
                delete (safeUser as any).otpTempSecret;
            }

            res.status(200).json({
                success: true,
                serverTimestamp: Date.now(),
                effectiveBaseRate: currentBaseRateStr,
                user: safeUser ? {
                    ...safeUser,
                    availableBalance: availableBalanceStr,
                    testnetAvailableBalance: accounting.testnetAvailableBalance,
                    totalSettledAmount: accounting.totalSettledAmount,
                    unlockedSettledAmount: unlockedSettledAmountStr,
                    totalSent: accounting.totalSent,
                    totalReceived: accounting.totalReceived,
                    referralBonusStorage: bonusRecord?.referralBonusStorage || '0',
                    referralRewardStorage: bonusRecord?.referralRewardStorage || '0',
                    referralList: bonusRecord?.referralList || []
                } : null,
                miningState: miningState ? {
                    ...miningState.toObject(),
                    availableBalance: availableBalanceStr,
                    miningHistory, // 지갑 UI '이중 원장' 표출용 데이터
                    trueLifeTimeMined, // 랭킹과 100% 동기화된 실시간 전체 누적 보상
                    totalSettledAmount: accounting.totalSettledAmount, // [수복 2차] 순수 과거 정산금 합계 (50자리 초정밀)
                    unlockedSettledAmount: unlockedSettledAmountStr,
                    effectiveBaseRate: currentBaseRateStr
                } : {
                    isMining: false,
                    currentBaseRate: currentBaseRateStr,
                    currentTotalRate: initialTotalRate,
                    referralCount: 0,
                    referralBonusRate: hasParent ? '0.02' : '0',
                    isAttendanceActive: false,
                    partnerStatus: 'NOT_REGISTERED',
                    accumulatedReward: '0',
                    trueLifeTimeMined: '0',
                    totalSettledAmount: accounting.totalSettledAmount,
                    availableBalance: availableBalanceStr,
                    unlockedSettledAmount: unlockedSettledAmountStr,
                    miningHistory: [],
                    effectiveBaseRate: currentBaseRateStr
                }
            });
        } catch (error) {
            console.error('Get user status error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * [공정 3단계] 월별 정산 이력 전용 조회 API (/api/mining/history/:walletAddress)
     */
    public async getMiningHistory(req: Request, res: Response): Promise<void> {
        try {
            const { walletAddress } = req.params;

            const miningHistory = await MonthlySettlement.find({
                walletAddress: new RegExp('^' + walletAddress + '$', 'i')
            }).sort({ year: -1, month: -1, settledAt: -1 });

            const formattedHistory = miningHistory.map((item: any) => ({
                id: item._id,
                walletAddress: item.walletAddress,
                year: item.year,
                month: item.month,
                minedAmount: new Decimal(item.minedAmount || '0').toFixed(50),
                bonusAmount: new Decimal(item.bonusAmount || '0').toFixed(50),
                totalAmount: new Decimal(item.totalAmount || '0').toFixed(50),
                settledAt: item.settledAt,
                migrationStatus: item.migrationStatus,
                migrationDate: item.migrationDate
            }));

            res.status(200).json({
                success: true,
                history: formattedHistory
            });
        } catch (error) {
            console.error('Get mining history error:', error);
            res.status(500).json({ success: false, message: 'Internal server error' });
        }
    }

    /**
     * 보상 계산 내부 로직 (Private)
     * 시간 차이(초) * 초당 채굴률
     */
    private async calculatePendingReward(state: any): Promise<void> {
        const now = new Date();
        const lastSync = new Date(state.lastSyncTime);

        // 밀리초 단위 차이 -> 초 단위 변환
        const diffSeconds = (now.getTime() - lastSync.getTime()) / 1000;

        if (diffSeconds > 0) {
            const currentReward = new Decimal(state.accumulatedReward);
            const ratePerSecond = new Decimal(state.currentTotalRate).div(3600); // 시간당 -> 초당

            const additionalReward = ratePerSecond.mul(diffSeconds);

            // 누적 보상 업데이트
            state.accumulatedReward = currentReward.plus(additionalReward).toString();
        }
    }

    /**
     * 마이닝 데이터 초기화 (관리자 전용 - 테스트 목적)
     */
    public async resetMiningData(walletAddress: string): Promise<boolean> {
        try {
            const effectiveBaseRate = await HalvingPolicyEngine.getCurrentBaseRate();
            const result = await MiningState.findOneAndUpdate(
                { walletAddress },
                {
                    isMining: false,
                    miningStartTime: null,
                    lastSyncTime: new Date(),
                    accumulatedReward: '0.0',
                    currentBaseRate: effectiveBaseRate.toFixed(8),
                    currentTotalRate: effectiveBaseRate.toFixed(8)
                }
            );

            return !!result;
        } catch (error) {
            console.error('Reset mining data error:', error);
            return false;
        }
    }
}

export const miningController = new MiningController();
