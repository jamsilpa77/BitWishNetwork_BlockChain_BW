/**
 * [공정 B-3] 5대 독립 검증 노드 HYBRID(ECDSA + ML-DSA-65) 합의 서명 Chaos & 성능 실측 PoC
 *
 * 검증 시나리오:
 *   1) 5/5 정상 HYBRID 합의 -> FINALIZED
 *   2) 1대 장애(4/5 생존) -> 2/3 정족수(>=4) 유지 -> FINALIZED
 *   3) 2대 장애(3/5 생존) -> 정족수 미달 -> REJECTED (Split-Brain 방어)
 *   4) ECDSA 서명은 정상이나 ML-DSA-65 서명이 1바이트 위조된 응답(2대 변조 프록시) -> REJECTED
 *   5) ECDSA_ONLY vs HYBRID(ECDSA + ML-DSA-65) 평균 지연시간(ms) 및 서명/응답 크기(bytes) 비교 실측
 *
 * 종료 시 모든 임시 HTTP 서버 및 임시 원장 폴더를 100% 정리합니다.
 */

import fs from 'fs';
import os from 'os';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import { performance } from 'perf_hooks';
import { startValidatorNode } from '../validator-node';
import { multiValidatorConsensusService } from '../services/MultiValidatorConsensusService';

function computeMerkleRoot(hashes: string[]): string {
    const level = hashes.map(h => crypto.createHash('sha256').update(h).digest('hex'));
    if (level.length === 1) return level[0];
    let cur = level;
    while (cur.length > 1) {
        const next: string[] = [];
        for (let i = 0; i < cur.length; i += 2) {
            next.push(crypto.createHash('sha256').update(cur[i] + (cur[i + 1] || cur[i])).digest('hex'));
        }
        cur = next;
    }
    return cur[0];
}

function assert(cond: boolean, msg: string): void {
    if (!cond) throw new Error(`ASSERTION_FAILED: ${msg}`);
}

async function closeServer(srv: http.Server): Promise<void> {
    await new Promise<void>((resolve) => srv.close(() => resolve()));
}

async function startTamperingProxy(targetEndpoint: string): Promise<{ server: http.Server; url: string }> {
    const server = http.createServer((req, res) => {
        const chunks: Buffer[] = [];
        req.on('data', (c) => chunks.push(c));
        req.on('end', async () => {
            try {
                const body = Buffer.concat(chunks).toString('utf8');
                const upstream = await fetch(`${targetEndpoint}/validator/validate-and-sign`, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'x-validator-hmac': String(req.headers['x-validator-hmac'] || ''),
                        'x-validator-timestamp': String(req.headers['x-validator-timestamp'] || '')
                    },
                    body
                });
                const json: any = await upstream.json();
                // ECDSA 서명은 그대로 두고 ML-DSA-65 서명만 1바이트 변조
                if (json?.attestation?.pqcSignature) {
                    const buf = Buffer.from(json.attestation.pqcSignature, 'hex');
                    buf[0] ^= 0xff;
                    json.attestation.pqcSignature = buf.toString('hex');
                }
                const out = JSON.stringify(json);
                res.writeHead(upstream.status, { 'Content-Type': 'application/json' });
                res.end(out);
            } catch (e: any) {
                res.writeHead(502, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ approved: false, error: e?.message || 'proxy error' }));
            }
        });
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const port = (server.address() as any).port;
    return { server, url: `http://127.0.0.1:${port}` };
}

async function main(): Promise<void> {
    const tmpLedgerDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bw-pqc-chaos-'));
    const specs = [
        { nodeId: 'PQC-Val-1', region: 'KR-Seoul' },
        { nodeId: 'PQC-Val-2', region: 'JP-Tokyo' },
        { nodeId: 'PQC-Val-3', region: 'SG-Singapore' },
        { nodeId: 'PQC-Val-4', region: 'EU-Frankfurt' },
        { nodeId: 'PQC-Val-5', region: 'US-Virginia' }
    ];

    const hybridNodes: Array<Awaited<ReturnType<typeof startValidatorNode>>> = [];
    const ecdsaNodes: Array<Awaited<ReturnType<typeof startValidatorNode>>> = [];
    const proxies: Array<{ server: http.Server; url: string }> = [];

    try {
        // 5대 HYBRID 독립 검증 노드 기동
        for (const s of specs) {
            hybridNodes.push(await startValidatorNode({
                nodeId: s.nodeId,
                region: s.region,
                port: 0,
                ledgerDir: tmpLedgerDir,
                enablePqcHybrid: true
            }));
        }
        const hybridEndpoints = hybridNodes.map(n => `http://127.0.0.1:${n.port}`);

        const sampleTxs = [
            { hash: 'tx_pqc_001', txHash: 'tx_pqc_001', amount: '1.00000000' },
            { hash: 'tx_pqc_002', txHash: 'tx_pqc_002', amount: '0.00600000' },
            { hash: 'tx_pqc_003', txHash: 'tx_pqc_003', amount: '0.00400000' }
        ];
        const merkleRoot = computeMerkleRoot(sampleTxs.map(t => t.hash));
        const baseBlock = {
            blockHeight: 100,
            blockHash: crypto.createHash('sha256').update('bw-pqc-block-100').digest('hex'),
            previousHash: 'a'.repeat(64),
            expectedPreviousHash: 'a'.repeat(64),
            merkleRoot,
            computedMerkleRoot: merkleRoot,
            transactions: sampleTxs
        };

        // [시나리오 1] 5/5 정상 HYBRID 합의
        const r1 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
            ...baseBlock,
            overrideEndpoints: hybridEndpoints,
            enablePqcHybrid: true
        });
        assert(r1.finalityStatus === 'FINALIZED' && r1.approvedCount === 5, `시나리오 1 실패: ${r1.finalityStatus} (${r1.approvedCount}/5)`);
        const sampleAtt = r1.validatorAttestations[0];
        assert(sampleAtt.sigScheme === 'HYBRID_ECDSA_MLDSA65_V1', 'sigScheme 불일치');
        assert(Boolean(sampleAtt.pqcPublicKey && sampleAtt.pqcSignature && sampleAtt.witnessDigest), 'PQC 필드 누락');
        console.log(`✅ [시나리오 1 PASS] 5/5 정상 HYBRID 합의 -> ${r1.finalityStatus} (${r1.approvedCount}/5)`);

        // [시나리오 4] ECDSA 정상 / ML-DSA-65 위조(2대 프록시 변조 -> 정상 3/5만 남아 REJECTED)
        const p4 = await startTamperingProxy(hybridEndpoints[3]);
        const p5 = await startTamperingProxy(hybridEndpoints[4]);
        proxies.push(p4, p5);
        const r4 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
            ...baseBlock,
            blockHeight: 101,
            blockHash: crypto.createHash('sha256').update('bw-pqc-block-101').digest('hex'),
            overrideEndpoints: [hybridEndpoints[0], hybridEndpoints[1], hybridEndpoints[2], p4.url, p5.url],
            enablePqcHybrid: true
        });
        assert(r4.finalityStatus === 'REJECTED' && r4.approvedCount === 3, `시나리오 4 실패: ${r4.finalityStatus} (${r4.approvedCount}/5)`);
        assert(r4.errors.some(e => e.includes('ML-DSA-65')), 'ML-DSA-65 거부 에러 메시지 누락');
        console.log(`✅ [시나리오 4 PASS] ECDSA 정상 / ML-DSA-65 위조(2대) -> ${r4.finalityStatus} (${r4.approvedCount}/5, 위조 2건 차단)`);

        // [시나리오 5] ECDSA_ONLY vs HYBRID 성능/크기 실측 (5회 평균)
        for (const s of specs) {
            ecdsaNodes.push(await startValidatorNode({
                nodeId: `${s.nodeId}-ECDSA`,
                region: s.region,
                port: 0,
                ledgerDir: tmpLedgerDir,
                enablePqcHybrid: false
            }));
        }
        const ecdsaEndpoints = ecdsaNodes.map(n => `http://127.0.0.1:${n.port}`);

        const ROUNDS = 5;
        let ecdsaTotalMs = 0;
        let hybridTotalMs = 0;
        let ecdsaBytes = 0;
        let hybridBytes = 0;
        let ecdsaSigBytes = 0;
        let pqcSigBytes = 0;
        let pqcPubBytes = 0;

        for (let i = 0; i < ROUNDS; i++) {
            const t0 = performance.now();
            const re = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
                ...baseBlock,
                blockHeight: 200 + i,
                blockHash: crypto.createHash('sha256').update(`ecdsa-${i}`).digest('hex'),
                overrideEndpoints: ecdsaEndpoints,
                enablePqcHybrid: false
            });
            ecdsaTotalMs += performance.now() - t0;
            ecdsaBytes = Buffer.byteLength(JSON.stringify(re.validatorAttestations), 'utf8');
            ecdsaSigBytes = Buffer.from(re.validatorAttestations[0].signature, 'hex').length;

            const t1 = performance.now();
            const rh = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
                ...baseBlock,
                blockHeight: 300 + i,
                blockHash: crypto.createHash('sha256').update(`hybrid-${i}`).digest('hex'),
                overrideEndpoints: hybridEndpoints,
                enablePqcHybrid: true
            });
            hybridTotalMs += performance.now() - t1;
            hybridBytes = Buffer.byteLength(JSON.stringify(rh.validatorAttestations), 'utf8');
            pqcSigBytes = Buffer.from(rh.validatorAttestations[0].pqcSignature || '', 'hex').length;
            pqcPubBytes = Buffer.from(rh.validatorAttestations[0].pqcPublicKey || '', 'hex').length;
        }
        console.log(
            `✅ [시나리오 5 PASS] 성능/용량 실측 (${ROUNDS}회 평균)\n` +
            `   • ECDSA_ONLY 합의 평균 지연 : ${(ecdsaTotalMs / ROUNDS).toFixed(2)} ms | 5노드 증명 크기: ${ecdsaBytes} bytes | 단일 서명: ${ecdsaSigBytes} bytes\n` +
            `   • HYBRID     합의 평균 지연 : ${(hybridTotalMs / ROUNDS).toFixed(2)} ms | 5노드 증명 크기: ${hybridBytes} bytes | ML-DSA-65 서명: ${pqcSigBytes} bytes | ML-DSA-65 공개키: ${pqcPubBytes} bytes\n` +
            `   • Witness 요약본(SHA-256)   : 32 bytes (블록 헤더 고정 크기 유지)`
        );

        // [시나리오 2] 1대 강제 종료 -> 4/5 생존 -> FINALIZED
        await closeServer(hybridNodes[4].server);
        const r2 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
            ...baseBlock,
            blockHeight: 102,
            blockHash: crypto.createHash('sha256').update('bw-pqc-block-102').digest('hex'),
            overrideEndpoints: hybridEndpoints,
            enablePqcHybrid: true
        });
        assert(r2.finalityStatus === 'FINALIZED' && r2.approvedCount === 4, `시나리오 2 실패: ${r2.finalityStatus} (${r2.approvedCount}/5)`);
        console.log(`✅ [시나리오 2 PASS] 1대 장애(4/5 생존) -> ${r2.finalityStatus} (${r2.approvedCount}/5)`);

        // [시나리오 3] 2대 강제 종료 -> 3/5 생존 -> REJECTED (Split-Brain 방어)
        await closeServer(hybridNodes[3].server);
        const r3 = await multiValidatorConsensusService.attestAndFinalizeBlockAsync({
            ...baseBlock,
            blockHeight: 103,
            blockHash: crypto.createHash('sha256').update('bw-pqc-block-103').digest('hex'),
            overrideEndpoints: hybridEndpoints,
            enablePqcHybrid: true
        });
        assert(r3.finalityStatus === 'REJECTED' && r3.approvedCount === 3, `시나리오 3 실패: ${r3.finalityStatus} (${r3.approvedCount}/5)`);
        console.log(`✅ [시나리오 3 PASS] 2대 장애(3/5 생존) -> ${r3.finalityStatus} (${r3.approvedCount}/5, Split-Brain 방어)`);

        console.log('🎉 [공정 B-3] 5대 검증 노드 HYBRID(ECDSA + ML-DSA-65) Chaos 및 성능 실측 전수 PASS');
    } finally {
        for (const p of proxies) await closeServer(p.server).catch(() => {});
        for (const n of hybridNodes) await closeServer(n.server).catch(() => {});
        for (const n of ecdsaNodes) await closeServer(n.server).catch(() => {});
        fs.rmSync(tmpLedgerDir, { recursive: true, force: true });
    }
}

main().catch((err) => {
    console.error('❌ [공정 B-3 검증 실패]:', err);
    process.exit(1);
});
