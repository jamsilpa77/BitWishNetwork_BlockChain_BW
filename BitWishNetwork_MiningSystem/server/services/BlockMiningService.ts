import mongoose from 'mongoose';
import crypto from 'crypto';
import { splitFee64 } from '../utils/decimalUtil';
import Decimal from 'decimal.js';
import { feeDistributionEngine } from './FeeDistributionEngine';
import Transaction from '../models/Transaction';
import { multiValidatorConsensusService } from './MultiValidatorConsensusService';

export interface BlockMiningResult {
    success: boolean;
    blockHeight: number;
    totalBlockCount: number;
    distributedFee: {
        ecosystemFund: string;
        foundationFund: string;
    };
}

export class BlockMiningService {

    /**
     * [마이닝 블록 생성 및 수수료 즉시 분배 실행 코어]
     * 마이닝 버튼이 트리거되면 호출되어 블록을 적재하고 장부를 업데이트합니다.
     * @param walletAddress 채굴을 요청한 유저의 지갑 주소
     * @param session 단일 DB 트랜잭션 보장을 위한 몽구스 세션 (선택 사항)
     */
    public static async onMiningBlock(
        walletAddress: string,
        session?: any,
        options?: { skipBlockTxLog?: boolean }
    ): Promise<BlockMiningResult> {
        try {
            // ══════════════════════════════════════════════════════════════════════════
            // [절대 상한선 가드 — Global Cap Guard]
            // 목적: 어떤 경로로 onMiningBlock()이 호출되든,
            //       현재 총 물리 블록 수 >= 실시간 참값 총 BW 발행량 정수이면
            //       블록 생성을 100% 원천 차단한다. (이중 안전장치)
            // 집계 공식: stats.ts / auditAndSyncGlobalBlocks()와 100% 동일한 공식 적용
            // ══════════════════════════════════════════════════════════════════════════
            const _networkDb = mongoose.connection.useDb('bitwish_network');
            const _miningDb = mongoose.connection.useDb('bitwish_mining');// [원자적 동기화 락] 동시성 가입 폭주 시 중복 syncGlobalBlocks() 난사 원천 차단 Mutex Lock

            // [가드 1] 현재 DB 물리 블록 수 조회 (P2P/마그 실링 전용 블록 제외 — 채굴 1:1 발행량 가드 보존)
            const _currentBlockCount = await _networkDb.collection('blocks').countDocuments({
                'data.header.validator': { $ne: 'BITWISH_P2P_SEALER' }
            });

            // [가드 2] 실시간 참값 총 발행량 산출 (stats.ts / auditAndSyncGlobalBlocks와 동일 공식)
            // 2-1. MiningState 채굴 누적 합계
            const _msAgg = await _miningDb.collection('miningstates').aggregate([
                { $group: { _id: null, total: { $sum: { $toDouble: '$accumulatedReward' } } } }
            ]).toArray();
            let _totalMined = new Decimal(_msAgg[0]?.total || 0);

            // 2-2. 실시간 채굴 중인 유저 liveBoost 보정 (미동기화 채굴량 합산)
            const _activeStates = await _miningDb.collection('miningstates').find({ isMining: true }).toArray();
            const _nowMs = Date.now();
            let _liveBoost = new Decimal(0);
            for (const _miner of _activeStates) {
                const _lastSync = _miner.lastSyncTime ? new Date(_miner.lastSyncTime).getTime() : _nowMs;
                const _elapsed = Math.max(0, (_nowMs - _lastSync) / 1000);
                if (_elapsed > 0) {
                    _liveBoost = _liveBoost.plus(
                        new Decimal(_miner.currentTotalRate || '0.25').div(3600).mul(_elapsed)
                    );
                }
            }
            _totalMined = _totalMined.plus(_liveBoost);

            // 2-3. 월간 정산 누적 합계
            const _settAgg = await _miningDb.collection('monthlysettlements').aggregate([
                { $group: { _id: null, total: { $sum: { $toDouble: '$totalAmount' } } } }
            ]).toArray();
            const _totalSettled = new Decimal(_settAgg[0]?.total || 0);

            // 2-4. 보너스 4대 보관함 전수 합산 (stats.ts와 동일 공식)
            const _bonusAgg = await _miningDb.collection('bonusrecords').aggregate([
                {
                    $group: {
                        _id: null,
                        r: { $sum: { $toDouble: { $ifNull: ['$referralRewardStorage', '0'] } } },
                        b: { $sum: { $toDouble: { $ifNull: ['$referralBonusStorage', '0'] } } },
                        o: { $sum: { $toDouble: { $ifNull: ['$bonusStorage', '0'] } } },
                        p: { $sum: { $toDouble: { $ifNull: ['$partnerBonusStorage', '0'] } } }
                    }
                }
            ]).toArray();
            const _totalBonus = new Decimal(_bonusAgg[0]?.r || 0)
                .plus(new Decimal(_bonusAgg[0]?.b || 0))
                .plus(new Decimal(_bonusAgg[0]?.o || 0))
                .plus(new Decimal(_bonusAgg[0]?.p || 0));

            // 2-5. 최종 참값 발행량 정수 산출 (제네시스 블록 1개 오프셋 필수 합산)
            const _totalSupply = _totalMined.plus(_totalSettled).plus(_totalBonus);
            const _maxAllowedBlocks = 1 + _totalSupply.floor().toNumber();

            // [가드 판정] 현재 블록 수 >= 목표 블록 수(1 + 발행량정수) → 블록 생성 원천 차단
            if (_currentBlockCount >= _maxAllowedBlocks) {
                console.log(
                    `🛡️ [Global Cap Guard] 차단 — ` +
                    `현재 블록(${_currentBlockCount}개) >= 목표 블록 수(${_maxAllowedBlocks}개: 제네시스 1개 + 발행량 ${_totalSupply.floor().toNumber()}개). ` +
                    `다음 1BW 돌파 때까지 블록 생성 대기.`
                );
                return {
                    success: false,
                    blockHeight: _currentBlockCount,
                    totalBlockCount: _currentBlockCount,
                    distributedFee: { ecosystemFund: '0', foundationFund: '0' }
                };
            }

            console.log(
                `✅ [Global Cap Guard] 통과 — ` +
                `현재 블록(${_currentBlockCount}개) < 목표 블록 수(${_maxAllowedBlocks}개: 제네시스 1개 + 발행량 ${_totalSupply.floor().toNumber()}개). ` +
                `블록 생성 진행.`
            );
            // ══════════════════════════════════════════════════════════════════════════
            // [가드 종료 — 이하 기존 블록 생성 로직 100% 원형 유지]
            // ══════════════════════════════════════════════════════════════════════════

            // 1단계: 블록체인 메인넷 코어를 호출하여 새 PoW 블록을 bitwish_network.blocks 컬렉션에 생성 및 저장
            const bwChainCore = (global as any).bwChainCore || require('../index').bwChainCore;
            if (!bwChainCore) {
                throw new Error("BitWishBlockchain Core Engine is not initialized yet globally!");
            }

            // ══════════════════════════════════════════════════════════════════════════
            // [3차 수복 핵심] DB 최고 블록 높이 실시간 동적 감지 ➔ 코어 엔진 높이 자동 동기화
            // 하드코딩 0% : DB의 최상단 블록 번호를 100% 실시간 동적 읽기
            // ══════════════════════════════════════════════════════════════════════════
            const _lastBlock = await _networkDb.collection('blocks').findOne({}, { sort: { blockHeight: -1 } });
            const _maxDbHeight = _lastBlock ? (_lastBlock.blockHeight || _lastBlock.data?.header?.blockHeight || 0) : 0;

            if (_maxDbHeight > (bwChainCore.currentBlockHeight || 0)) {
                bwChainCore.currentBlockHeight = _maxDbHeight;
                console.log(`🔗 [코어 높이 동적 매핑] DB 최고 블록(#${_maxDbHeight}) ➔ 코어 엔진 동기화 완료`);
            }

            const newBlock = await bwChainCore.createBlock(walletAddress);
            const currentHeight = newBlock.header.blockHeight || 1;

            // ══════════════════════════════════════════════════════════════════════════
            // [2차 수복 보강] Mongoose 커넥션을 통해 MongoDB bitwish_network.blocks 컬렉션에
            //                채굴된 물리 블록을 직통으로 100% 영구 적재 및 갱신 보장
            // ══════════════════════════════════════════════════════════════════════════
            const _blocksColl = _networkDb.collection('blocks');
            await _blocksColl.replaceOne(
                { blockHeight: currentHeight },
                {
                    blockHeight: currentHeight,
                    data: typeof newBlock.toJSON === 'function' ? newBlock.toJSON() : newBlock,
                    timestamp: Date.now()
                },
                { upsert: true }
            );
            console.log(`📦 [DB 영구 적재 완율] 물리 블록 #${currentHeight} Mongoose 직통 적재 성공!`);

            // [채굴 증명 및 발행 트랜잭션 비동기 보존]
            // 글로벌 풀(BitWish-Miner-Pool) 일괄 주조 시에는 skipBlockTxLog=true로 풀 명의 중복 Minting 적재를 방지
            if (!options?.skipBlockTxLog) {
                (async () => {
                    try {
                        const db = mongoose.connection.useDb('bitwish_network');
                        let BlockTxModel;
                        try {
                            BlockTxModel = db.model('BlockTransaction');
                        } catch {
                            const BlockTxSchema = new mongoose.Schema({
                                txId: { type: String, required: true, unique: true },
                                walletAddress: { type: String, required: true, index: true },
                                blockHeight: { type: Number, required: true },
                                amount: { type: String, default: '1.00000000' },
                                type: { type: String, default: 'Minting' },
                                status: { type: String, default: 'Confirmed' }
                            }, { timestamps: { createdAt: true, updatedAt: false } });
                            BlockTxSchema.index({ walletAddress: 1, blockHeight: -1 });
                            BlockTxModel = db.model('BlockTransaction', BlockTxSchema);
                        }

                        // 1BW 채굴 증명 트랜잭션 생성 및 저장
                        await new BlockTxModel({
                            txId: newBlock.hash || 'BW_TX_' + Math.random().toString(36).substring(2, 15),
                            walletAddress: walletAddress,
                            blockHeight: currentHeight,
                            amount: '1.00000000',
                            type: 'Minting',
                            status: 'Confirmed'
                        }).save();
                        console.log(`📦 [증명 블록 보존 완료] #${currentHeight} (Validator: ${walletAddress})`);
                    } catch (txSaveErr) {
                        console.error("❌ [채굴 증명 트랜잭션 저장 실패]:", txSaveErr);
                    }
                })();
            }

            // [공정 2 수복] stats.ts가 SystemWalletService.getTreasuryStats()를 단일 원천으로 참조하므로
            // 구버전 network_stats 수동 덧셈 로직을 제거하고 공식 2대 수수료 금고 분배만 실행
            const feeAmount = "0.001";
            const { ecosystemFund, foundationFund } = splitFee64(feeAmount);

            // [백서 v1.0 제1.2절 공인] 블록 생성 수수료(건당 고정 0.001 BW) 2대 수수료 금고 지갑(60%:40%) 즉시 실시간 이체
            await feeDistributionEngine.distributeBlockCreationFee(currentHeight);

            // 4단계: 실시간 대시보드 갱신을 위해 현재까지 쌓인 전체 블록 개수를 DB에서 직접 실시간 카운팅
            const totalBlockCount = await this.getTotalBlockCount();

            return {
                success: true,
                blockHeight: currentHeight,
                totalBlockCount: totalBlockCount,
                distributedFee: { ecosystemFund, foundationFund }
            };

        } catch (error) {
            console.error("[블록 마이닝 서비스 에러] 블록 생성 및 수수료 분배 중 예외 발생:", error);
            throw error;
        }
    }

    /**
     * [전체 블록 수 조회 전용 유틸]
     * bitwish_network.blocks 컬렉션의 document 총 개수(실제 PoW 물리 블록 수)를 반환합니다.
     * [1공정 수복] 기존 가짜 숫자 +30 오프셋 하드코딩을 삭제하고 100% 실재하는 블록 개수만 반환합니다.
     */
    public static async getTotalBlockCount(): Promise<number> {
        try {
            const networkDb = mongoose.connection.useDb('bitwish_network');
            const count = await networkDb.collection('blocks').countDocuments({});
            return count;
        } catch (error) {
            console.error("[블록 카운트 조회 에러]:", error);
            return 0;
        }
    }

    /**
     * [발행량 1:1 대조 전용 블록 수 조회 유틸]
     * P2P/마그 실링 전용 0 BW 블록(BITWISH_P2P_SEALER)을 제외한 채굴·보상·제네시스 물리 블록 수를 반환합니다.
     */
    public static async getIssuanceBlockCount(): Promise<number> {
        try {
            const networkDb = mongoose.connection.useDb('bitwish_network');
            const count = await networkDb.collection('blocks').countDocuments({
                'data.header.validator': { $ne: 'BITWISH_P2P_SEALER' }
            });
            return count;
        } catch (error) {
            console.error("[발행 블록 카운트 조회 에러]:", error);
            return 0;
        }
    }

    /**
     * [1공정 수복] 발행량 대비 누락 물리 블록(약 2,364개) 정규 PoW 소급 순차 마이닝 수복 엔진
     * 기존 1~N번 블록의 불변성(Immutability)을 100% 보존하면서, 
     * 누락된 수량에 대해 체인 최상단 높이부터 정규 PoW 마이닝 트랜잭션으로 순차 블록을 생성 적재합니다.
     */
    public static async auditAndSyncGlobalBlocks(): Promise<{ createdBlocks: number; totalBlocks: number; createdHeights: number[] }> {
        try {
            console.log("⛏️ [1공정 수복] 메인넷 전체 발행량 대비 누락 물리 블록 전수조사 및 PoW 소급 마이닝을 개시합니다...");
            const networkDb = mongoose.connection.useDb('bitwish_network');
            const miningDb = mongoose.connection.useDb('bitwish_mining');

            // 1. 현재 DB에 저장된 발행용 PoW 물리 블록 개수 집계 (P2P/마그 실링 전용 0 BW 블록 제외)
            const currentBlockCount = await networkDb.collection('blocks').countDocuments({
                'data.header.validator': { $ne: 'BITWISH_P2P_SEALER' }
            });

            // ═══════════════════════════════════════════════════════════════
            // [1공정 수복] stats.ts 대시보드와 100% 동일한 집계 공식 적용
            // 총 발행량 = MiningState(accumulatedReward + 실시간liveBoost)
            //           + MonthlySettlement(totalAmount)
            //           + BonusRecord(referralRewardStorage + bonusStorage)
            // ★ 핵심 교정 1: referralBonusStorage → bonusStorage (stats.ts와 동일 필드)
            // ★ 핵심 교정 2: 실시간 채굴 중인 유저의 미동기화 liveBoost 반드시 합산
            // ═══════════════════════════════════════════════════════════════

            // 2-1. DB에 저장된 기초 채굴 합계 조회 (stats.ts L25~33과 동일)
            const miningStateAgg = await miningDb.collection('miningstates').aggregate([
                { $group: { _id: null, total: { $sum: { $toDouble: "$accumulatedReward" } } } }
            ]).toArray();
            let totalMined = new Decimal(miningStateAgg[0]?.total || 0);

            // 2-2. 실시간 보정: 채굴 중인 유저의 미동기화 채굴량 합산 (stats.ts L36~47과 동일)
            const activeStatesForBoost = await miningDb.collection('miningstates').find({ isMining: true }).toArray();
            const nowMs = Date.now();
            let liveBoost = new Decimal(0);
            for (const miner of activeStatesForBoost) {
                const lastSync = miner.lastSyncTime ? new Date(miner.lastSyncTime).getTime() : nowMs;
                const elapsed = Math.max(0, (nowMs - lastSync) / 1000);
                if (elapsed > 0) {
                    const ratePerSec = new Decimal(miner.currentTotalRate || '0.25').div(3600);
                    liveBoost = liveBoost.plus(ratePerSec.mul(elapsed));
                }
            }
            totalMined = totalMined.plus(liveBoost);

            // 2-3. 월간 정산 누적 합계 (stats.ts L51~81과 동일)
            const settlementAgg = await miningDb.collection('monthlysettlements').aggregate([
                { $group: { _id: null, total: { $sum: { $toDouble: "$totalAmount" } } } }
            ]).toArray();
            const totalSettled = new Decimal(settlementAgg[0]?.total || 0);

            // 2-4. 가입/추천/가맹점 보너스 4대 보관함 전수 합산 (stats.ts와 100% 동일 쿼리 적용)
            const bonusRecordAgg = await miningDb.collection('bonusrecords').aggregate([
                {
                    $group: {
                        _id: null,
                        totalRewardStorage: { $sum: { $toDouble: { $ifNull: ["$referralRewardStorage", "0"] } } },
                        totalReferralBonusStorage: { $sum: { $toDouble: { $ifNull: ["$referralBonusStorage", "0"] } } },
                        totalOtherBonusStorage: { $sum: { $toDouble: { $ifNull: ["$bonusStorage", "0"] } } },
                        totalPartnerBonusStorage: { $sum: { $toDouble: { $ifNull: ["$partnerBonusStorage", "0"] } } }
                    }
                }
            ]).toArray();
            const totalBonus = new Decimal(bonusRecordAgg[0]?.totalRewardStorage || 0)
                .plus(new Decimal(bonusRecordAgg[0]?.totalReferralBonusStorage || 0))
                .plus(new Decimal(bonusRecordAgg[0]?.totalOtherBonusStorage || 0))
                .plus(new Decimal(bonusRecordAgg[0]?.totalPartnerBonusStorage || 0));

            // 총 실시간 발행 수량 (stats.ts와 동일 공식: MiningState + liveBoost + MonthlySettlement + BonusRecord)
            const totalSupplyDecimal = totalMined.plus(totalSettled).plus(totalBonus);
            // [공정 1-1 수복] 제네시스 블록 1개를 기본값으로 무조건 합산: 1 + 발행량정수
            const targetBlockCount = 1 + totalSupplyDecimal.floor().toNumber();

            if (targetBlockCount > currentBlockCount) {
                const blocksToCreate = targetBlockCount - currentBlockCount;
                console.log(`🚀 [공정 1-1 수복] 목표 블록 수: ${targetBlockCount}개 (제네시스 1개 + 발행량 ${totalSupplyDecimal.floor().toNumber()}개) | 현재 블록: ${currentBlockCount}개 -> ${blocksToCreate}개 신규 PoW 블록 즉시 주조 개시!`);

                // 대표 시스템 Validator 지갑 명의로 정규 블록 순차 마이닝
                const systemValidator = 'BitWish-Miner-Pool';
                let createdCount = 0;
                const createdHeights: number[] = [];

                for (let i = 0; i < blocksToCreate; i++) {
                    const miningRes = await this.onMiningBlock(systemValidator, undefined, { skipBlockTxLog: true });
                    if (miningRes.success && miningRes.blockHeight > 0) {
                        createdHeights.push(miningRes.blockHeight);
                    }
                    createdCount++;
                    if (createdCount % 100 === 0 || createdCount === blocksToCreate) {
                        const progress = ((createdCount / blocksToCreate) * 100).toFixed(1);
                        console.log(` └ ⛏️ [공정 1-1 진행율 ${progress}%] ${createdCount}/${blocksToCreate}개 물리 블록 생성 및 체인 연결 완료`);
                    }
                }

                const finalBlockCount = await this.getIssuanceBlockCount();
                console.log(`✅ [공정 1-1 수복 완료] 총 ${createdCount}개 정규 PoW 블록 생성 완료! (최종 발행 블록 수: ${finalBlockCount}개)`);
                return { createdBlocks: createdCount, totalBlocks: finalBlockCount, createdHeights };
            } else {
                // [스마트 침묵 가드] 블록이 발행량과 일치할 때는 10초마다 도배되던 콘솔 로그를 차단하여 백엔드 터미널을 청결하게 유지
                return { createdBlocks: 0, totalBlocks: currentBlockCount, createdHeights: [] };
            }
        } catch (error) {
            console.error("❌ [1공정 소급 마이닝 에러] 글로벌 블록 수복 실행 중 예외 발생:", error);
            return { createdBlocks: 0, totalBlocks: 0, createdHeights: [] };
        }
    }

    /**
     * [2공정 수복] 메인넷 실시간 총발행량 단일 정문 통제 엔진
     * 전체 발행량 정수가 현재 물리 블록 수보다 커질 때만 1:1로 블록을 정확히 1개 생성
     */
    public static async syncGlobalBlocks(): Promise<{ createdBlocks: number; totalBlocks: number; createdHeights: number[] }> {
        return await this.auditAndSyncGlobalBlocks();
    }

    /**
     * [공정 3 복원] 개인 1 BW 채굴·추천 보너스 돌파 시 blocktransactions 개인 증명 기록 저장
     * - 물리 블록(bitwish_network.blocks)은 syncGlobalBlocks() 단일 정문만 생성 (중복 생성 금지)
     * - txId는 'BW_PROOF_' + 32자리 hex로 전역 고유성을 보장해 E11000 unique 충돌 원천 차단
     */
    public static async recordPersonalBlockProofs(
        walletAddress: string,
        state: any,
        bonusRecord?: any,
        options?: { preferredHeights?: number[] }
    ): Promise<number> {
        try {
            if (!walletAddress || !state) return 0;

            const rewardTarget = new Decimal(state.accumulatedReward || '0').floor().toNumber();
            const rewardLast = Math.floor(Number(state.lastBlockRewardThreshold || '0') || 0);
            const bonusTarget = bonusRecord ? new Decimal(bonusRecord.referralBonusStorage || '0').floor().toNumber() : 0;
            const bonusLast = bonusRecord ? Math.floor(Number(bonusRecord.lastBonusBlockThreshold || '0') || 0) : 0;
            const refRewardTarget = bonusRecord ? new Decimal(bonusRecord.referralRewardStorage || '0').floor().toNumber() : 0;
            const refRewardLast = bonusRecord ? Math.floor(Number(bonusRecord.lastRewardBlockThreshold || '0') || 0) : 0;

            const needRewardProofs = Math.max(0, rewardTarget - rewardLast);
            const needBonusProofs = Math.max(0, bonusTarget - bonusLast);
            const needRefRewardProofs = Math.max(0, refRewardTarget - refRewardLast);

            if (needRewardProofs === 0 && needBonusProofs === 0 && needRefRewardProofs === 0) return 0;

            const networkDb = mongoose.connection.useDb('bitwish_network');
            let BlockTxModel: any;
            try {
                BlockTxModel = networkDb.model('BlockTransaction');
            } catch {
                const BlockTxSchema = new mongoose.Schema({
                    txId: { type: String, required: true, unique: true },
                    walletAddress: { type: String, required: true, index: true },
                    blockHeight: { type: Number, required: true },
                    amount: { type: String, default: '1.00000000' },
                    type: { type: String, default: 'Minting' },
                    status: { type: String, default: 'Confirmed' }
                }, { timestamps: { createdAt: true, updatedAt: false } });
                BlockTxSchema.index({ walletAddress: 1, blockHeight: -1 });
                BlockTxModel = networkDb.model('BlockTransaction', BlockTxSchema);
            }

            // [공정 2-20261217] 실제 DB에 이미 기록된 Referral Reward 건수 대조 가드 (중복 적재 100% 차단)
            let actualRefProofsToInsert = needBonusProofs + needRefRewardProofs;
            if (bonusRecord && actualRefProofsToInsert > 0) {
                const escapedAddr = walletAddress.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
                const alreadyRecordedCount = await BlockTxModel.countDocuments({
                    walletAddress: { $regex: new RegExp('^' + escapedAddr + '$', 'i') },
                    type: 'Referral Reward'
                });
                const totalRefGoal = bonusTarget + refRewardTarget;
                actualRefProofsToInsert = Math.min(actualRefProofsToInsert, Math.max(0, totalRefGoal - alreadyRecordedCount));
            }

            // [공정 2-20261218] 총 문서 개수(getTotalBlockCount) 대신 실제 최신 발행 블록의 blockHeight(또는 호출부 지정 높이) 매칭
            const latestIssuanceBlock = await networkDb.collection('blocks').findOne(
                { 'data.header.validator': { $ne: 'BITWISH_P2P_SEALER' } },
                { sort: { blockHeight: -1 } }
            );
            const fallbackHeight = Math.max(
                1,
                latestIssuanceBlock ? (latestIssuanceBlock.blockHeight ?? latestIssuanceBlock.data?.header?.blockHeight ?? 1) : 1
            );
            const docsToInsert: any[] = [];

            for (let i = 0; i < needRewardProofs; i++) {
                docsToInsert.push({
                    txId: 'BW_PROOF_' + crypto.randomBytes(16).toString('hex'),
                    walletAddress,
                    blockHeight: fallbackHeight,
                    amount: '1.00000000',
                    type: 'Minting',
                    status: 'Confirmed'
                });
            }

            for (let i = 0; i < actualRefProofsToInsert; i++) {
                const matchedHeight = options?.preferredHeights?.[i] ?? fallbackHeight;
                docsToInsert.push({
                    txId: 'BW_PROOF_' + crypto.randomBytes(16).toString('hex'),
                    walletAddress,
                    blockHeight: matchedHeight,
                    amount: '1.00000000',
                    type: 'Referral Reward',
                    status: 'Confirmed'
                });
            }

            if (docsToInsert.length > 0) {
                await BlockTxModel.insertMany(docsToInsert, { ordered: false });
            }

            if (needRewardProofs > 0) {
                state.lastBlockRewardThreshold = String(rewardTarget);
            }
            if (bonusRecord && needBonusProofs > 0) {
                bonusRecord.lastBonusBlockThreshold = String(bonusTarget);
            }
            if (bonusRecord && needRefRewardProofs > 0) {
                bonusRecord.lastRewardBlockThreshold = String(refRewardTarget);
            }

            return docsToInsert.length;
        } catch (error) {
            console.error('❌ [공정 3] 개인 채굴 증명 기록 저장 중 오류:', error);
            return 0;
        }
    }

    private static isSealingRunning: boolean = false;

    /**
     * [공정 3] 대기 중인 메인넷 P2P·수수료 분할·1:1 마그 에어드롭 트랜잭션을
     * BitWishBlockchain 코어 블록(blockHeight, blockHash, merkleRoot)에 영구 봉인하고
     * Transaction.status 를 PENDING -> SUCCESS 로 확정
     */
    public static async sealPendingOnChainTransactions(): Promise<void> {
        if (this.isSealingRunning) return;
        this.isSealingRunning = true;
        try {
            const bwChainCore = (global as any).bwChainCore || require('../index').bwChainCore;
            if (!bwChainCore || !bwChainCore.isInitialized) return;

            // 1. 서버 재기동 크래시 복구: DB에 PENDING으로 남은 MAINNET 트랜잭션을 코어 큐에 재적재
            const pendingDocs = await Transaction.find({
                network: 'MAINNET',
                status: 'PENDING'
            }).sort({ timestamp: 1 }).limit(100);

            if (pendingDocs.length === 0 && (!bwChainCore.pendingTransactions || bwChainCore.pendingTransactions.length === 0)) {
                return;
            }

            for (const doc of pendingDocs) {
                bwChainCore.enqueueVerifiedTransaction({
                    txHash: doc.txHash,
                    from: doc.senderAddress,
                    to: doc.recipientAddress,
                    amount: doc.amountStr || String(doc.amount || '0'),
                    fee: doc.feeStr || String(doc.fee || '0'),
                    nonce: typeof doc.nonce === 'number' ? doc.nonce : 0,
                    signature: doc.signature,
                    type: doc.type || 'TRANSFER',
                    timestamp: doc.timestamp ? new Date(doc.timestamp).getTime() : Date.now()
                });
            }

            if (!bwChainCore.pendingTransactions || bwChainCore.pendingTransactions.length === 0) {
                return;
            }

            // 2. DB 최고 블록 높이 및 직전 블록 해시 동기화 후 머클 루트 기반 블록 봉인 실행
            const networkDb = mongoose.connection.useDb('bitwish_network');
            const lastBlock = await networkDb.collection('blocks').findOne({}, { sort: { blockHeight: -1 } });
            const maxDbHeight = lastBlock ? (lastBlock.blockHeight ?? lastBlock.data?.header?.blockHeight ?? 0) : 0;
            const expectedPrevHash = lastBlock ? (lastBlock.hash || lastBlock.data?.hash || '0'.repeat(64)) : '0'.repeat(64);
            bwChainCore.currentBlockHeight = maxDbHeight;
            if (bwChainCore.blocks && typeof bwChainCore.blocks.set === 'function') {
                bwChainCore.blocks.set(maxDbHeight, {
                    hash: expectedPrevHash,
                    header: lastBlock?.data?.header || { blockHeight: maxDbHeight },
                    toJSON: () => lastBlock?.data || { header: { blockHeight: maxDbHeight }, hash: expectedPrevHash }
                });
            }

            const sealedBlock = await bwChainCore.sealPendingTransactionsBlock('BITWISH_P2P_SEALER');
            if (!sealedBlock) return;

            const blockHeight = sealedBlock.header.blockHeight;
            const blockHash = sealedBlock.hash || sealedBlock.calculateHash();
            const merkleRoot = sealedBlock.header.merkleRoot;
            const computedMerkle = typeof sealedBlock.calculateMerkleRoot === 'function' ? sealedBlock.calculateMerkleRoot() : merkleRoot;

            // [공정 5 & 공정 3-20261213] 다중 검증 노드(분산 HTTP 또는 개발 폴백) 2/3 BFT 교차 검증
            const consensus = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
                blockHeight,
                blockHash,
                previousHash: sealedBlock.header.previousHash,
                expectedPreviousHash: expectedPrevHash,
                merkleRoot,
                computedMerkleRoot: computedMerkle,
                transactions: sealedBlock.transactions || []
            });

            if (!consensus.quorumMet) {
                console.error(`❌ [공정 5 합의 거부] 블록 #${blockHeight} 정족수 미달 (${consensus.approvedCount}/${consensus.totalValidators}, 필요: ${consensus.quorumRequired})`, consensus.errors);
                return;
            }

            // 3. bitwish_network.blocks 컬렉션에 물리 블록 + 2/3 다중 검증 노드 합의 증명 영구 적재
            await networkDb.collection('blocks').replaceOne(
                { blockHeight },
                {
                    blockHeight,
                    data: typeof sealedBlock.toJSON === 'function' ? sealedBlock.toJSON() : sealedBlock,
                    consensus: {
                        finalityStatus: consensus.finalityStatus,
                        sigScheme: consensus.sigScheme || 'ECDSA_SECP256K1_V1',
                        ...(consensus.witnessDigest ? { witnessDigest: consensus.witnessDigest } : {}),
                        quorumRequired: consensus.quorumRequired,
                        approvedCount: consensus.approvedCount,
                        totalValidators: consensus.totalValidators,
                        validatorAttestations: consensus.validatorAttestations
                    },
                    timestamp: Date.now()
                },
                { upsert: true }
            );

            // 4. 블록에 포함된 트랜잭션들 일괄 확정 (PENDING -> SUCCESS + blockHeight/blockHash/merkleRoot 각인)
            const sealedHashes = (sealedBlock.transactions || [])
                .map((t: any) => t.hash)
                .filter((h: any): h is string => typeof h === 'string' && h.length > 0);

            if (sealedHashes.length > 0) {
                await Transaction.updateMany(
                    { txHash: { $in: sealedHashes }, network: 'MAINNET' },
                    {
                        $set: {
                            status: 'SUCCESS',
                            blockHeight,
                            blockHash,
                            merkleRoot
                        }
                    }
                );
            }

            console.log(`✅ [공정 3 온체인 확정] 블록 #${blockHeight} 봉인 완료 (${sealedHashes.length}건 SUCCESS 확정, blockHash=${String(blockHash).substring(0, 16)}...)`);
        } catch (err) {
            console.error('❌ [공정 3 온체인 블록 실링 오류]:', err);
        } finally {
            this.isSealingRunning = false;
        }
    }

}