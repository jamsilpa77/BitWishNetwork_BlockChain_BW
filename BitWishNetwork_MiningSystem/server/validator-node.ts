/**
 * BitWishNetwork Mining System
 * [공정 3-20261213] 독립 다중 검증 노드 데몬 (Independent Multi-Validator Node)
 *
 * - 메인 API/제안 서버와 완전히 분리된 독립 프로세스/서버로 실행
 * - POST /validator/validate-and-sign : HMAC 인증 + 머클루트/해시체인/트랜잭션 서명 독립 검증 후 ECDSA 서명 응답
 * - 자체 로컬 체크포인트 원장(.validator-ledger/<nodeId>.jsonl) 영구 보존
 */

import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import http from 'http';
import express from 'express';
// @ts-ignore
import { ec as EC } from 'elliptic';
import { verifyPayloadSignature, buildCanonicalTransferPayload, computeWitnessDigest } from './utils/signingVerifier';
import { deriveDomainSeed32 } from '../../BitWishNetwork_BlockChain/src/core/pqcKdf';
// @ts-ignore - @noble/post-quantum@0.8.1 내장 타입/ESM 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const secp256k1 = new EC('secp256k1');

export interface ValidatorNodeConfig {
    nodeId: string;
    region: string;
    port: number;
    privateKey?: string;
    hmacSecret?: string;
    ledgerDir?: string;
    enablePqcHybrid?: boolean; // [공정 B-3] ENABLE_PQC_HYBRID_VALIDATOR 격리 플래그
}

function computeMerkleRoot(hashes: string[]): string {
    if (hashes.length === 0) return '0'.repeat(64);
    let level = hashes.map(h => crypto.createHash('sha256').update(h).digest('hex'));
    if (level.length === 1) return level[0];
    while (level.length > 1) {
        const next: string[] = [];
        for (let i = 0; i < level.length; i += 2) {
            const left = level[i];
            const right = level[i + 1] || left;
            next.push(crypto.createHash('sha256').update(left + right).digest('hex'));
        }
        level = next;
    }
    return level[0];
}

export async function startValidatorNode(customConfig?: Partial<ValidatorNodeConfig>): Promise<{
    server: http.Server;
    port: number;
    nodeId: string;
    publicKey: string;
    pqcPublicKey?: string | null;
    sigScheme: 'ECDSA_SECP256K1_V1' | 'HYBRID_ECDSA_MLDSA65_V1';
}> {
    const nodeId = customConfig?.nodeId || process.env.VALIDATOR_NODE_ID || 'Validator-Seoul-1';
    const region = customConfig?.region || process.env.VALIDATOR_REGION || 'KR-Seoul';
    const port = customConfig?.port ?? Number(process.env.VALIDATOR_PORT || 6001);
    const enablePqcHybrid = customConfig?.enablePqcHybrid ?? (process.env.ENABLE_PQC_HYBRID_VALIDATOR === 'true');
    const clusterSeed = process.env.VALIDATOR_CLUSTER_SEED || 'BITWISH_ENCLOSED_MAINNET_VALIDATOR_CLUSTER_V1';
    const privateKey = customConfig?.privateKey || process.env.VALIDATOR_PRIVATE_KEY || crypto
        .createHash('sha256')
        .update(`${clusterSeed}:${nodeId}:${region}`)
        .digest('hex');

    const hmacSecret = customConfig?.hmacSecret || process.env.VALIDATOR_HMAC_SECRET || 'BITWISH_VALIDATOR_HMAC_V1';
    const ledgerDir = customConfig?.ledgerDir || process.env.VALIDATOR_DATA_DIR || path.resolve(__dirname, '../.validator-ledger');

    if (!fs.existsSync(ledgerDir)) {
        fs.mkdirSync(ledgerDir, { recursive: true });
    }
    const checkpointFile = path.join(ledgerDir, `${nodeId}.jsonl`);

    const keyPair = secp256k1.keyFromPrivate(privateKey, 'hex');
    const publicKey = keyPair.getPublic(true, 'hex');

    // [공정 B-3] 격리 플래그 활성 시에만 HKDF-SHA256 표준 시드로 ML-DSA-65 키쌍 파생
    const sigScheme: 'ECDSA_SECP256K1_V1' | 'HYBRID_ECDSA_MLDSA65_V1' = enablePqcHybrid
        ? 'HYBRID_ECDSA_MLDSA65_V1'
        : 'ECDSA_SECP256K1_V1';
    let pqcKeyPair: { publicKey: Uint8Array; secretKey: Uint8Array } | null = null;
    let pqcPublicKeyHex: string | null = null;
    if (enablePqcHybrid) {
        const bip39StyleSeed64 = crypto
            .createHash('sha512')
            .update(`${clusterSeed}:${nodeId}:${region}`)
            .digest();
        const pqcSeed32 = deriveDomainSeed32(bip39StyleSeed64, 'ML-DSA-65', 'VALIDATOR_SIGNING_SEED');
        pqcKeyPair = ml_dsa65.keygen(new Uint8Array(pqcSeed32));
        pqcPublicKeyHex = Buffer.from(pqcKeyPair.publicKey).toString('hex');
    }

    let lastAttestedHeight = -1;

    const app = express();
    app.use(express.json({ limit: '5mb' }));

    app.get('/health', (_req, res) => {
        res.status(200).json({
            success: true,
            nodeId,
            region,
            publicKey,
            sigScheme,
            ...(pqcPublicKeyHex ? { pqcPublicKey: pqcPublicKeyHex } : {}),
            lastAttestedHeight,
            status: 'ONLINE'
        });
    });

    app.post('/validator/validate-and-sign', (req, res) => {
        try {
            // 1. 노드 간 HMAC-SHA256 인증 검증
            const reqHmac = String(req.headers['x-validator-hmac'] || '');
            const reqTs = Number(req.headers['x-validator-timestamp'] || 0);
            if (!reqHmac || !Number.isFinite(reqTs) || Math.abs(Date.now() - reqTs) > 30 * 1000) {
                return res.status(401).json({ approved: false, error: 'HMAC 타임스탬프 또는 헤더가 유효하지 않습니다.' });
            }

            const rawBody = JSON.stringify(req.body || {});
            const expectedHmac = crypto
                .createHmac('sha256', hmacSecret)
                .update(`${reqTs}:${rawBody}`)
                .digest('hex');

            if (reqHmac.length !== expectedHmac.length || !crypto.timingSafeEqual(Buffer.from(reqHmac), Buffer.from(expectedHmac))) {
                return res.status(403).json({ approved: false, error: '노드 간 HMAC 인증에 실패했습니다.' });
            }

            const { blockHeight, blockHash, previousHash, expectedPreviousHash, merkleRoot, transactions } = req.body;

            // 2. 독립 블록 무결성 검증
            if (typeof blockHeight !== 'number' || blockHeight < 0 || !blockHash || String(blockHash).length < 32) {
                return res.status(422).json({ approved: false, error: `[${nodeId}] 유효하지 않은 블록 높이 또는 해시` });
            }
            if (blockHeight > 0 && previousHash !== expectedPreviousHash) {
                return res.status(422).json({ approved: false, error: `[${nodeId}] 이전 블록 해시 불일치` });
            }
            if (!Array.isArray(transactions) || transactions.length === 0) {
                return res.status(422).json({ approved: false, error: `[${nodeId}] 봉인할 트랜잭션이 비어 있습니다.` });
            }

            const txHashes = transactions.map((t: any) => String(t.hash || t.txHash || '')).filter(Boolean);
            const recomputedMerkle = computeMerkleRoot(txHashes);
            if (merkleRoot !== recomputedMerkle) {
                return res.status(422).json({ approved: false, error: `[${nodeId}] 머클 루트 재계산 불일치` });
            }

            // 서명이 포함된 트랜잭션이 있으면 독립 ECDSA 서명 검증 수행
            for (const tx of transactions) {
                if (tx.signature && tx.signingPublicKey && tx.senderAddress && tx.recipientAddress && tx.amountStr && tx.feeStr) {
                    const payload = buildCanonicalTransferPayload({
                        senderAddress: tx.senderAddress,
                        recipientAddress: tx.recipientAddress,
                        amountFixed50: tx.amountStr,
                        feeFixed50: tx.feeStr,
                        network: tx.network === 'TESTNET' ? 'TESTNET' : 'MAINNET',
                        nonce: typeof tx.nonce === 'number' ? tx.nonce : 0,
                        timestamp: Number(tx.signedTimestamp || tx.timestamp)
                    });
                    if (Number.isFinite(Number(tx.signedTimestamp)) && !verifyPayloadSignature(payload, tx.signature, tx.signingPublicKey)) {
                        return res.status(422).json({ approved: false, error: `[${nodeId}] 트랜잭션 ECDSA 서명 검증 실패` });
                    }
                }
            }

            // 3. ECDSA (+ 플래그 활성 시 ML-DSA-65) 블록 합의 서명 생성 및 자체 체크포인트 원장 저장
            const attestationPayload = `BITWISH_BLOCK_ATTESTATION:${blockHeight}:${blockHash}:${merkleRoot}`;
            const msgHash = crypto.createHash('sha256').update(attestationPayload, 'utf8').digest('hex');
            const signature = keyPair.sign(msgHash, { canonical: true }).toDER('hex');
            const attestedAt = Date.now();
            lastAttestedHeight = Math.max(lastAttestedHeight, blockHeight);

            let pqcSignatureHex: string | null = null;
            let witnessDigestHex: string | null = null;
            if (enablePqcHybrid && pqcKeyPair) {
                const msgBytes = Buffer.from(msgHash, 'hex');
                const pqcSigBytes = ml_dsa65.sign(new Uint8Array(msgBytes), pqcKeyPair.secretKey);
                pqcSignatureHex = Buffer.from(pqcSigBytes).toString('hex');
                witnessDigestHex = computeWitnessDigest(signature, pqcSignatureHex);
            }

            const checkpointLine = JSON.stringify({
                nodeId,
                blockHeight,
                blockHash,
                merkleRoot,
                sigScheme,
                ...(witnessDigestHex ? { witnessDigest: witnessDigestHex } : {}),
                txCount: transactions.length,
                attestedAt
            });
            fs.appendFileSync(checkpointFile, checkpointLine + '\n', 'utf8');

            return res.status(200).json({
                approved: true,
                attestation: {
                    nodeId,
                    region,
                    publicKey,
                    signature,
                    sigScheme,
                    ...(pqcPublicKeyHex && pqcSignatureHex && witnessDigestHex ? {
                        pqcPublicKey: pqcPublicKeyHex,
                        pqcSignature: pqcSignatureHex,
                        witnessDigest: witnessDigestHex
                    } : {}),
                    attestedAt
                }
            });
        } catch (err: any) {
            return res.status(500).json({ approved: false, error: err?.message || '검증 노드 내부 오류' });
        }
    });

    const server = await new Promise<http.Server>((resolve) => {
        const srv = app.listen(port, '0.0.0.0', () => resolve(srv));
    });
    const actualPort = (server.address() as any)?.port ?? port;
    console.log(`🛡️ [Validator Node] ${nodeId} (${region}) 독립 검증 노드 가동 중: http://0.0.0.0:${actualPort}`);

    return { server, port: actualPort, nodeId, publicKey, pqcPublicKey: pqcPublicKeyHex, sigScheme };
}

// 직접 CLI로 실행된 경우에만 독립 데몬으로 즉시 기동
if (require.main === module) {
    startValidatorNode().catch((err) => {
        console.error('❌ [Validator Node] 기동 실패:', err);
        process.exit(1);
    });
}
