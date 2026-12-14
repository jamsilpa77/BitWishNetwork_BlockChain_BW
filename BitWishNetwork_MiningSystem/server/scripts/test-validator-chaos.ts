/**
 * [공정 3-20261213] 독립 다중 검증 노드 5대 분산 HTTP 합의 및 장애 내성(Chaos) 실측 테스트
 * - 5개 독립 HTTP 검증 노드 기동 -> 5/5 FINALIZED 확인
 * - 1대 강제 종료 -> 4/5(2/3 이상) FINALIZED 확인
 * - 2대 강제 종료 -> 3/5(2/3 미달) REJECTED 안전 보류 확인
 * - 위조 HMAC 차단 확인
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { startValidatorNode } from '../validator-node';
import { multiValidatorConsensusService } from '../services/MultiValidatorConsensusService';

function assert(cond: boolean, msg: string) {
    if (!cond) throw new Error(`CHAOS TEST FAILED: ${msg}`);
}

function computeMerkleRoot(hashes: string[]): string {
    if (hashes.length === 0) return '0'.repeat(64);
    let level = [...hashes];
    while (level.length > 1) {
        const next: string[] = [];
        for (let i = 0; i < level.length; i += 2) {
            const left = level[i];
            const right = i + 1 < level.length ? level[i + 1] : left;
            next.push(crypto.createHash('sha256').update(left + right).digest('hex'));
        }
        level = next;
    }
    return level[0];
}

async function main() {
    const tmpLedgerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-validator-chaos-'));
    const specs = [
        { nodeId: 'Validator-Seoul-1', region: 'KR-Seoul' },
        { nodeId: 'Validator-Tokyo-2', region: 'JP-Tokyo' },
        { nodeId: 'Validator-Singapore-3', region: 'SG-Singapore' },
        { nodeId: 'Validator-Frankfurt-4', region: 'EU-Frankfurt' },
        { nodeId: 'Validator-Virginia-5', region: 'US-Virginia' }
    ];

    const startedNodes: Awaited<ReturnType<typeof startValidatorNode>>[] = [];
    try {
        for (const s of specs) {
            const node = await startValidatorNode({
                nodeId: s.nodeId,
                region: s.region,
                port: 0,
                ledgerDir: tmpLedgerDir
            });
            startedNodes.push(node);
        }

        const endpoints = startedNodes.map(n => `http://127.0.0.1:${n.port}`);
        const txHash = '0x' + crypto.randomBytes(32).toString('hex');
        const merkleRoot = computeMerkleRoot([txHash]);
        const blockHash = crypto.createHash('sha256').update(`CHAOS_BLOCK_1:${merkleRoot}`).digest('hex');
        const prevHash = '0'.repeat(64);

        const blockInput = {
            blockHeight: 1,
            blockHash,
            previousHash: prevHash,
            expectedPreviousHash: prevHash,
            merkleRoot,
            computedMerkleRoot: merkleRoot,
            transactions: [{ hash: txHash }],
            overrideEndpoints: endpoints
        };

        // 1. 정상 5/5 합의 확인
        const res5 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync(blockInput);
        assert(res5.consensusMode === 'DISTRIBUTED_HTTP', '분산 HTTP 모드 미작동');
        assert(res5.finalityStatus === 'FINALIZED' && res5.approvedCount === 5 && res5.quorumMet, `5/5 합의 실패: ${res5.approvedCount}`);
        console.log(`✅ [Chaos 1] 5대 노드 정상 합의 통과 (${res5.approvedCount}/${res5.totalValidators}, FINALIZED)`);

        // 2. 위조 HMAC 차단 확인
        const badHmacResp = await fetch(`${endpoints[0]}/validator/validate-and-sign`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-validator-hmac': '0'.repeat(64),
                'x-validator-timestamp': String(Date.now())
            },
            body: JSON.stringify({ blockHeight: 1 })
        });
        assert(badHmacResp.status === 403, `위조 HMAC 차단 실패: ${badHmacResp.status}`);
        console.log('✅ [Chaos 2] 위조 HMAC 인증 403 차단 통과');

        // 3. 1대 강제 종료 -> 4/5(2/3 이상) 정상 확정 확인
        await new Promise<void>((resolve) => startedNodes[4].server.close(() => resolve()));
        const res4 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync(blockInput);
        assert(res4.finalityStatus === 'FINALIZED' && res4.approvedCount === 4 && res4.quorumMet, `4/5 합의 실패: ${res4.approvedCount}`);
        console.log(`✅ [Chaos 3] 1대 장애 내성 통과 (${res4.approvedCount}/${res4.totalValidators}, FINALIZED)`);

        // 4. 2대 강제 종료 -> 3/5(2/3 미달) 안전 보류(REJECTED) 확인
        await new Promise<void>((resolve) => startedNodes[3].server.close(() => resolve()));
        const res3 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync(blockInput);
        assert(res3.finalityStatus === 'REJECTED' && res3.approvedCount === 3 && !res3.quorumMet, `3/5 거부 실패: ${res3.finalityStatus}`);
        console.log(`✅ [Chaos 4] 2대 장애 시 Split-Brain 방어 확인 (${res3.approvedCount}/${res3.totalValidators}, REJECTED)`);

        console.log('🎉 [공정 3 Chaos 검증 완료] 분산 5대 검증 노드 BFT 합의 & 장애 내성 100% PASS!');
    } finally {
        await Promise.all(
            startedNodes.map(n => new Promise<void>((resolve) => {
                if (n.server.listening) n.server.close(() => resolve());
                else resolve();
            }))
        );
        fs.rmSync(tmpLedgerDir, { recursive: true, force: true });
    }
}

main().catch((err) => {
    console.error('❌ Chaos 테스트 실패:', err);
    process.exit(1);
});
