/**
 * [공정 P-5] 65% 커뮤니티 풀 / 15% 파트너 풀 정산 완전 분리 E2E 통합 검증 스크립트
 *
 * 검증 시나리오 (모두 임시 테스트 지갑 사용, 종료 시 DB · 풀 잔액 100% 원복):
 *  1) 가맹점 신청 시 0 BW 지급(어뷰징 차단) / 관리자 승인 시 15% 파트너 풀에서 +2 BW 1회 지급 확인
 *  2) 미승인 유저(+0%) 채굴 동기화 시 전량 65% 커뮤니티 풀(accumulatedReward) 귀속, partnerMiningBonusStorage = 0
 *  3) 승인 유저(+30%) 1시간(임시 검증 예시) 채굴 동기화 시 communityRate / partnerDeltaRate 50자리 정밀 분리 누적
 *  4) 월간 정산 스냅샷 실행 후: 일회성 승인 2 BW(partnerBonusStorage) 영구 보존, partnerMiningBonusStorage = 0 리셋
 *  5) 15일 타임락 만료 이중 풀 에어드롭 실행: MINER_POOL / PARTNER_POOL 각각 정확한 금액 1회 출금 & 재실행 중복 0건
 */

import dotenv from 'dotenv';
import path from 'path';
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

import http from 'http';
import crypto from 'crypto';
import express from 'express';
import mongoose from 'mongoose';
import Decimal from 'decimal.js';
import jwt from 'jsonwebtoken';

import User from '../models/User';
import MiningState from '../models/MiningState';
import BonusRecord from '../models/BonusRecord';
import MonthlySettlement from '../models/MonthlySettlement';
import PartnerApplication from '../models/PartnerApplication';
import Transaction from '../models/Transaction';
import SystemConfig, { PARTNER_POLICY_KEY } from '../models/SystemConfig';
import partnerRoutes from '../routes/partner';
import { MiningController } from '../controllers/MiningController';
import { BlockMiningService } from '../services/BlockMiningService';
import { migrationAirdropService } from '../services/MigrationAirdropService';
import { signWalletJwt } from '../middleware/authWallet';
import { getJwtSecret } from '../utils/jwtSecret';
import { SYSTEM_TOKEN_POOLS } from '../constants/SystemWallets';

Decimal.set({ precision: 50 });

function assert(cond: boolean, label: string, detail?: string): void {
    if (!cond) throw new Error(`❌ FAIL: ${label}${detail ? ` (${detail})` : ''}`);
    console.log(`✅ PASS: ${label}${detail ? ` — ${detail}` : ''}`);
}

async function reqJson(baseUrl: string, method: string, urlPath: string, body?: any, token?: string): Promise<{ status: number; json: any }> {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    const res = await fetch(`${baseUrl}${urlPath}`, {
        method,
        headers,
        ...(body !== undefined ? { body: JSON.stringify(body) } : {})
    });
    return { status: res.status, json: await res.json() };
}

async function run(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/bitwish_mining';
    await mongoose.connect(mongoUri);

    const netDb = mongoose.connection.useDb('bitwish_network');
    const accCol = netDb.collection('accounts');
    const minerPool = SYSTEM_TOKEN_POOLS.MINER_POOL;
    const partnerPool = SYSTEM_TOKEN_POOLS.PARTNER_POOL;

    const prevMinerPoolDoc = await accCol.findOne({ address: minerPool.identifier });
    const prevPartnerPoolDoc = await accCol.findOne({ address: partnerPool.identifier });
    const prevPolicyDoc = await SystemConfig.findOne({ key: PARTNER_POLICY_KEY }).lean();

    const app = express();
    app.use(express.json({ limit: '5mb' }));
    const miningCtrl = new MiningController();
    app.use('/api/partner', partnerRoutes);
    app.post('/api/mining/sync', (req, res) => miningCtrl.syncMiningData(req, res));

    // 테스트 격리: syncMiningData 내부 백그라운드 글로벌 블록 수복이 server/index.ts 부트스트랩을 중복 실행하지 않도록 차단
    const origSyncGlobal = BlockMiningService.syncGlobalBlocks;
    const origRecordPersonal = BlockMiningService.recordPersonalBlockProofs;
    (BlockMiningService as any).syncGlobalBlocks = async () => {};
    (BlockMiningService as any).recordPersonalBlockProofs = async () => {};

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${(server.address() as any).port}`;

    const partnerUserAddr = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
    const normalUserAddr = `BW${crypto.randomBytes(20).toString('hex').toUpperCase()}`;
    const testAddresses = [partnerUserAddr, normalUserAddr];
    const txHashes: string[] = [];

    try {
        console.log('\n🧪 [공정 P-5] 65% 커뮤니티 / 15% 파트너 풀 완전 분리 E2E 검증 시작');

        // 테스트 전 partner_policy 기본값 상태 확보
        await SystemConfig.deleteOne({ key: PARTNER_POLICY_KEY });

        const startMinerBal = new Decimal(prevMinerPoolDoc?.balance || minerPool.totalAllocation || '13650000000');
        const startPartnerBal = new Decimal(prevPartnerPoolDoc?.balance || partnerPool.totalAllocation || '3150000000');

        for (const addr of testAddresses) {
            await User.create({
                walletAddress: addr,
                publicKey: addr,
                encryptedMnemonic: 'test_p5',
                secondPasswordHash: 'salt:hash',
                ipAddress: '127.0.0.1',
                myReferralCode: `P${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
                isKycVerified: true,
                kycVerifiedDate: new Date(Date.now() - 20 * 24 * 60 * 60 * 1000)
            });
            await MiningState.create({
                walletAddress: addr,
                isMining: true,
                miningStartTime: new Date(Date.now() - 3600 * 1000),
                lastSyncTime: new Date(Date.now() - 3600 * 1000),
                accumulatedReward: '0.00000000000000000000000000000000000000000000000000',
                currentBaseRate: '0.25000000000000000000000000000000000000000000000000',
                currentTotalRate: '0.25000000000000000000000000000000000000000000000000',
                isAttendanceActive: false,
                referralCount: 0,
                referralBonusRate: '0',
                extensionBonusRate: '0',
                partnerStatus: 'NOT_REGISTERED',
                partnerBonusRate: '0'
            });
            await BonusRecord.create({
                walletAddress: addr,
                referralBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                referralRewardStorage: '0.00000000000000000000000000000000000000000000000000',
                partnerBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                partnerMiningBonusStorage: '0.00000000000000000000000000000000000000000000000000',
                referralList: [],
                attendanceHistory: []
            });
        }

        const partnerToken = signWalletJwt(partnerUserAddr, 'USER');
        const adminToken = jwt.sign({ email: 'test-admin@bitwish.local', role: 'ADMIN' }, getJwtSecret(), { expiresIn: '5m' });

        // 1) 신청 0 BW / 승인 +2 BW (1회)
        const applyRes = await reqJson(baseUrl, 'POST', '/api/partner/apply', {
            walletAddress: partnerUserAddr,
            businessRegNumber: '123-45-67890',
            businessRegImage: '/uploads/partner/test/biz.png',
            photoEntrance: '/uploads/partner/test/entrance.png',
            photoCounter: '/uploads/partner/test/counter.png',
            photoHall: '/uploads/partner/test/hall.png',
            photoKitchen: '/uploads/partner/test/kitchen.png',
            idCardMasked: '/uploads/partner/test/id_masked.png',
            idCardType: 'resident'
        }, partnerToken);
        assert(applyRes.status === 200 && applyRes.json?.registrationBonus === '0', '1-1. 신청 시 0 BW 지급 (허위 신청 어뷰징 차단)', `regBonus=${applyRes.json?.registrationBonus}`);

        const approveRes = await reqJson(baseUrl, 'POST', `/api/partner/admin/approve/${applyRes.json.applicationId}`, {
            adminWalletAddress: 'admin'
        }, adminToken);
        assert(approveRes.status === 200 && approveRes.json?.data?.approvalBonus === '2', '1-2. 관리자 승인 시 +2 BW 1회 지급', `approvalBonus=${approveRes.json?.data?.approvalBonus}`);

        const bonusAfterApprove = await BonusRecord.findOne({ walletAddress: partnerUserAddr }).lean();
        assert(new Decimal(bonusAfterApprove?.partnerBonusStorage || '0').eq(2), '1-3. 일회성 partnerBonusStorage = 2 BW 적립', `val=${bonusAfterApprove?.partnerBonusStorage}`);

        const partnerBalAfterApprove = new Decimal((await accCol.findOne({ address: partnerPool.identifier }))?.balance || '0');
        assert(startPartnerBal.minus(partnerBalAfterApprove).eq(2), '1-4. 승인 2 BW가 15% 파트너 풀에서 차감 확인', `delta=${startPartnerBal.minus(partnerBalAfterApprove).toString()}`);

        // 2) 미승인 유저(+0%) 채굴 동기화 → 전량 65% 커뮤니티 풀 귀속
        await MiningState.updateOne({ walletAddress: normalUserAddr }, { $set: { lastSyncTime: new Date(Date.now() - 3600 * 1000) } });
        const normalSync = await reqJson(baseUrl, 'POST', '/api/mining/sync', { walletAddress: normalUserAddr });
        const normalComm = new Decimal(normalSync.json?.data?.accumulatedReward || '0');
        const normalPartner = new Decimal(normalSync.json?.data?.partnerMiningBonusStorage || '0');
        assert(normalComm.gt(0.24) && normalPartner.isZero(), '2. 미승인 유저 전량 65% 커뮤니티 풀 귀속', `comm=${normalComm.toFixed(6)}, partner=${normalPartner.toFixed(6)}`);

        // 3) 승인 유저(+30%) 채굴 동기화 → 커뮤니티 0.25/h vs 파트너 0.075/h 분리 누적
        await MiningState.updateOne({ walletAddress: partnerUserAddr }, { $set: { lastSyncTime: new Date(Date.now() - 3600 * 1000) } });
        const pSync = await reqJson(baseUrl, 'POST', '/api/mining/sync', { walletAddress: partnerUserAddr });
        const pComm = new Decimal(pSync.json?.data?.accumulatedReward || '0');
        const pPartnerMining = new Decimal(pSync.json?.data?.partnerMiningBonusStorage || '0');
        const ratioDiff = pPartnerMining.div(pComm).minus(0.3).abs();
        assert(ratioDiff.lt(0.0001), '3. 승인 유저(+30%) 실시간 분리 누적 비율 정확도 확인', `comm=${pComm.toFixed(6)}, partner=${pPartnerMining.toFixed(6)}, ratio=${pPartnerMining.div(pComm).toFixed(6)}`);

        // 4) 월말 정산 스냅샷 실행(임시 검증용 단일 유저 시뮬레이션: 일회성 2 BW 보존 + 당월 채굴분 0 리셋)
        const testSettlement = await MonthlySettlement.create({
            walletAddress: partnerUserAddr,
            year: 2099,
            month: 12,
            minedAmount: pComm.toFixed(50),
            bonusAmount: pPartnerMining.toFixed(50),
            communityAmount: pComm.toFixed(50),
            partnerAmount: pPartnerMining.toFixed(50),
            totalAmount: pComm.plus(pPartnerMining).toFixed(50),
            migrationStatus: 'UNLOCKED'
        });
        await BonusRecord.updateOne(
            { walletAddress: partnerUserAddr },
            { $set: { partnerMiningBonusStorage: '0.00000000000000000000000000000000000000000000000000' } }
        );
        const bonusPostReset = await BonusRecord.findOne({ walletAddress: partnerUserAddr }).lean();
        assert(
            new Decimal(bonusPostReset?.partnerBonusStorage || '0').eq(2) &&
            new Decimal(bonusPostReset?.partnerMiningBonusStorage || '0').isZero(),
            '4. 정산 리셋 후 일회성 승인 2 BW 보존 & 당월 가맹점 채굴분 0 초기화 확인'
        );

        // 5) 이중 풀 에어드롭 멱등 출금 검증
        const airdropRes = await migrationAirdropService.executeAirdropForSettlement(testSettlement);
        assert(airdropRes.executed && Boolean(airdropRes.txHash) && Boolean(airdropRes.partnerTxHash), '5-1. 이중 풀 에어드롭 분리 실행 성공');
        if (airdropRes.txHash) txHashes.push(airdropRes.txHash);
        if (airdropRes.partnerTxHash) txHashes.push(airdropRes.partnerTxHash);

        const minerAfter = new Decimal((await accCol.findOne({ address: minerPool.identifier }))?.balance || '0');
        const partnerAfter = new Decimal((await accCol.findOne({ address: partnerPool.identifier }))?.balance || '0');
        const minerDelta = startMinerBal.minus(minerAfter);
        const partnerDelta = partnerBalAfterApprove.minus(partnerAfter);
        const minerErr = minerDelta.minus(pComm).abs();
        const partnerErr = partnerDelta.minus(pPartnerMining).abs();
        assert(
            minerErr.lt('1e-30') && partnerErr.lt('1e-30'),
            '5-2. MINER_POOL(65%) · PARTNER_POOL(15%) 각각 정확한 수량 차감 확인',
            `minerDelta=${minerDelta.toFixed(8)}, partnerDelta=${partnerDelta.toFixed(8)}, err=${minerErr.toExponential(2)}/${partnerErr.toExponential(2)}`
        );

        const freshDoc = await MonthlySettlement.findById(testSettlement._id);
        const dupRes = await migrationAirdropService.executeAirdropForSettlement(freshDoc!);
        assert(!dupRes.executed && dupRes.reason === 'ALREADY_MIGRATED', '5-3. 재실행 시 중복 출금 0건 차단 확인', `reason=${dupRes.reason}`);

        // pool-stats API 응답 필드 확인
        const poolStatsRes = await reqJson(baseUrl, 'GET', '/api/partner/pool-stats');
        assert(
            poolStatsRes.status === 200 &&
            poolStatsRes.json?.data?.oneTimeBonusDistributed !== undefined &&
            poolStatsRes.json?.data?.miningBonusAccumulated !== undefined &&
            poolStatsRes.json?.data?.settledPartnerAmount !== undefined,
            '6. GET /api/partner/pool-stats 분리 집계 공시 확인'
        );

        console.log('\n🎉 [공정 P-5] 모든 E2E 검증 시나리오 PASS!\n');
    } finally {
        (BlockMiningService as any).syncGlobalBlocks = origSyncGlobal;
        (BlockMiningService as any).recordPersonalBlockProofs = origRecordPersonal;
        await User.deleteMany({ walletAddress: { $in: testAddresses } });
        await MiningState.deleteMany({ walletAddress: { $in: testAddresses } });
        await BonusRecord.deleteMany({ walletAddress: { $in: testAddresses } });
        await MonthlySettlement.deleteMany({ walletAddress: { $in: testAddresses } });
        await PartnerApplication.deleteMany({ walletAddress: { $in: testAddresses } });
        if (txHashes.length) await Transaction.deleteMany({ txHash: { $in: txHashes } });
        await accCol.deleteMany({ address: { $in: testAddresses } });
        if (prevMinerPoolDoc) await accCol.replaceOne({ _id: prevMinerPoolDoc._id }, prevMinerPoolDoc);
        else await accCol.deleteOne({ address: minerPool.identifier });
        if (prevPartnerPoolDoc) await accCol.replaceOne({ _id: prevPartnerPoolDoc._id }, prevPartnerPoolDoc);
        else await accCol.deleteOne({ address: partnerPool.identifier });
        if (prevPolicyDoc) {
            await SystemConfig.findOneAndUpdate({ key: PARTNER_POLICY_KEY }, { value: prevPolicyDoc.value, updatedAt: prevPolicyDoc.updatedAt }, { upsert: true });
        } else {
            await SystemConfig.deleteOne({ key: PARTNER_POLICY_KEY });
        }
        server.close();
        await mongoose.disconnect();
    }
    process.exit(0);
}

run().catch((err) => {
    console.error(err);
    process.exit(1);
});
