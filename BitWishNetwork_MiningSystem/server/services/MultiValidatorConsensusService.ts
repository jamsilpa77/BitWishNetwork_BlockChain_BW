/**
 * BitWishNetwork Mining System
 * [공정 5] 폐쇄형 메인넷 다중 검증 노드(Multi-Validator 2/3 BFT) 합의 엔진
 *
 * - 블록 생성 제안 노드(Proposer)가 만든 블록과 트랜잭션 묶음을 독립 검증 노드 클러스터(5개)가 교차 검증
 * - 이전 블록 해시 연속성 + 머클 루트 무결성 + 트랜잭션 존재 확인 후 각 검증 노드가 ECDSA(secp256k1) 서명
 * - 전체 노드의 2/3 이상(5개 중 4개 이상) 서명 동의 시에만 FINALIZED(최종 확정) 판정
 */

import crypto from 'crypto';
// @ts-ignore - elliptic v6.6.1 내장 모듈
import { ec as EC } from 'elliptic';
import { computeWitnessDigest, SignatureScheme } from '../utils/signingVerifier';
// @ts-ignore - @noble/post-quantum@0.8.1 내장 타입/ESM 호환
import { ml_dsa65 } from '@noble/post-quantum/ml-dsa.js';

const secp256k1 = new EC('secp256k1');

export interface IValidatorNodeInfo {
    nodeId: string;
    region: string;
    publicKey: string; // 66자 압축 secp256k1 공개키
}

export interface IValidatorAttestation {
    nodeId: string;
    region: string;
    publicKey: string;
    signature: string;
    sigScheme?: SignatureScheme;
    pqcPublicKey?: string;
    pqcSignature?: string;
    witnessDigest?: string;
    attestedAt: number;
}

export interface IConsensusResult {
    finalityStatus: 'FINALIZED' | 'REJECTED';
    consensusMode?: 'DISTRIBUTED_HTTP' | 'IN_PROCESS_DEV';
    sigScheme?: SignatureScheme;
    witnessDigest?: string;
    quorumMet: boolean;
    totalValidators: number;
    quorumRequired: number;
    approvedCount: number;
    validatorAttestations: IValidatorAttestation[];
    errors: string[];
}

interface InternalValidatorNode extends IValidatorNodeInfo {
    privateKey: string;
}

const DEFAULT_VALIDATOR_SPECS = [
    { nodeId: 'Validator-Seoul-1', region: 'KR-Seoul' },
    { nodeId: 'Validator-Tokyo-2', region: 'JP-Tokyo' },
    { nodeId: 'Validator-Singapore-3', region: 'SG-Singapore' },
    { nodeId: 'Validator-Frankfurt-4', region: 'EU-Frankfurt' },
    { nodeId: 'Validator-Virginia-5', region: 'US-Virginia' }
];

class MultiValidatorConsensusService {
    private static instance: MultiValidatorConsensusService;
    private readonly validators: InternalValidatorNode[];

    private constructor() {
        const clusterSeed = process.env.VALIDATOR_CLUSTER_SEED || 'BITWISH_ENCLOSED_MAINNET_VALIDATOR_CLUSTER_V1';
        this.validators = DEFAULT_VALIDATOR_SPECS.map((spec) => {
            const privateKey = crypto
                .createHash('sha256')
                .update(`${clusterSeed}:${spec.nodeId}:${spec.region}`)
                .digest('hex');
            const keyPair = secp256k1.keyFromPrivate(privateKey, 'hex');
            const publicKey = keyPair.getPublic(true, 'hex');
            return {
                nodeId: spec.nodeId,
                region: spec.region,
                privateKey,
                publicKey
            };
        });
    }

    public static getInstance(): MultiValidatorConsensusService {
        if (!MultiValidatorConsensusService.instance) {
            MultiValidatorConsensusService.instance = new MultiValidatorConsensusService();
        }
        return MultiValidatorConsensusService.instance;
    }

    public getValidatorRoster(): { totalValidators: number; quorumRequired: number; validators: IValidatorNodeInfo[] } {
        const totalValidators = this.validators.length;
        const quorumRequired = Math.ceil((totalValidators * 2) / 3);
        return {
            totalValidators,
            quorumRequired,
            validators: this.validators.map(({ nodeId, region, publicKey }) => ({ nodeId, region, publicKey }))
        };
    }

    public buildBlockAttestationPayload(blockHeight: number, blockHash: string, merkleRoot: string): string {
        return `BITWISH_BLOCK_ATTESTATION:${blockHeight}:${blockHash}:${merkleRoot}`;
    }

    /**
     * 블록 제안(Proposer)에 대한 다중 검증 노드 2/3 교차 검증 및 ECDSA 합의 서명 수집
     */
    public attestAndFinalizeBlock(params: {
        blockHeight: number;
        blockHash: string;
        previousHash: string;
        expectedPreviousHash: string;
        merkleRoot: string;
        computedMerkleRoot: string;
        transactions: any[];
    }): IConsensusResult {
        const totalValidators = this.validators.length;
        const quorumRequired = Math.ceil((totalValidators * 2) / 3);
        const errors: string[] = [];
        const attestations: IValidatorAttestation[] = [];

        const attestationPayload = this.buildBlockAttestationPayload(
            params.blockHeight,
            params.blockHash,
            params.merkleRoot
        );
        const msgHash = crypto.createHash('sha256').update(attestationPayload, 'utf8').digest('hex');

        for (const node of this.validators) {
            const nodeErrors: string[] = [];

            if (!params.blockHash || params.blockHash.length < 32) {
                nodeErrors.push(`[${node.nodeId}] 유효하지 않은 블록 해시`);
            }
            if (params.blockHeight > 0 && params.previousHash !== params.expectedPreviousHash) {
                nodeErrors.push(`[${node.nodeId}] 이전 블록 해시 불일치`);
            }
            if (params.merkleRoot !== params.computedMerkleRoot) {
                nodeErrors.push(`[${node.nodeId}] 머클 루트 계산 불일치`);
            }
            if (!Array.isArray(params.transactions) || params.transactions.length === 0) {
                nodeErrors.push(`[${node.nodeId}] 봉인 트랜잭션 누락`);
            }

            if (nodeErrors.length > 0) {
                errors.push(...nodeErrors);
                continue;
            }

            const keyPair = secp256k1.keyFromPrivate(node.privateKey, 'hex');
            const signature = keyPair.sign(msgHash, { canonical: true }).toDER('hex');
            attestations.push({
                nodeId: node.nodeId,
                region: node.region,
                publicKey: node.publicKey,
                signature,
                attestedAt: Date.now()
            });
        }

        const quorumMet = attestations.length >= quorumRequired;
        return {
            finalityStatus: quorumMet ? 'FINALIZED' : 'REJECTED',
            consensusMode: 'IN_PROCESS_DEV',
            quorumMet,
            totalValidators,
            quorumRequired,
            approvedCount: attestations.length,
            validatorAttestations: attestations,
            errors
        };
    }

    /**
     * [공정 3-20261213] 분산 독립 검증 노드 네트워크(VALIDATOR_ENDPOINTS) 기반 2/3 BFT 합의 수집
     * - VALIDATOR_ENDPOINTS 설정 시: 실제 독립 HTTP 검증 노드들에 병렬 요청(2초 타임아웃 + HMAC 인증)
     * - 5대 중 1대 장애 -> 4/5(>=4) FINALIZED, 2대 이상 장애 -> 3/5 이하 REJECTED (Split-Brain 차단)
     * - VALIDATOR_ENDPOINTS 미설정 시: 로컬 단일 프로세스 개발 모드(IN_PROCESS_DEV) 폴백
     */
    public async attestAndFinalizeBlockAsync(params: {
        blockHeight: number;
        blockHash: string;
        previousHash: string;
        expectedPreviousHash: string;
        merkleRoot: string;
        computedMerkleRoot: string;
        transactions: any[];
        overrideEndpoints?: string[];
        enablePqcHybrid?: boolean; // [공정 B-3] ENABLE_PQC_HYBRID_VALIDATOR 격리 플래그
    }): Promise<IConsensusResult> {
        const enablePqcHybrid = params.enablePqcHybrid ?? (process.env.ENABLE_PQC_HYBRID_VALIDATOR === 'true');
        const rawEndpoints = params.overrideEndpoints
            ?? (process.env.VALIDATOR_ENDPOINTS
                ? process.env.VALIDATOR_ENDPOINTS.split(',').map(s => s.trim()).filter(Boolean)
                : []);

        if (rawEndpoints.length === 0) {
            return this.attestAndFinalizeBlock(params);
        }

        const totalValidators = rawEndpoints.length;
        const quorumRequired = Math.ceil((totalValidators * 2) / 3);
        const hmacSecret = process.env.VALIDATOR_HMAC_SECRET || 'BITWISH_VALIDATOR_HMAC_V1';
        const payloadBody = {
            blockHeight: params.blockHeight,
            blockHash: params.blockHash,
            previousHash: params.previousHash,
            expectedPreviousHash: params.expectedPreviousHash,
            merkleRoot: params.merkleRoot,
            transactions: params.transactions
        };
        const rawBody = JSON.stringify(payloadBody);

        const attestationPayload = this.buildBlockAttestationPayload(params.blockHeight, params.blockHash, params.merkleRoot);
        const msgHash = crypto.createHash('sha256').update(attestationPayload, 'utf8').digest('hex');

        const errors: string[] = [];
        const attestations: IValidatorAttestation[] = [];

        const responses = await Promise.all(
            rawEndpoints.map(async (endpoint) => {
                const reqTs = Date.now();
                const reqHmac = crypto
                    .createHmac('sha256', hmacSecret)
                    .update(`${reqTs}:${rawBody}`)
                    .digest('hex');
                try {
                    const resp = await fetch(`${endpoint.replace(/\/+$/, '')}/validator/validate-and-sign`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'x-validator-hmac': reqHmac,
                            'x-validator-timestamp': String(reqTs)
                        },
                        body: rawBody,
                        signal: AbortSignal.timeout(2000)
                    });
                    const json: any = await resp.json().catch(() => ({}));
                    return { endpoint, status: resp.status, json };
                } catch (err: any) {
                    return { endpoint, status: 0, json: { approved: false, error: err?.message || '연결 타임아웃/실패' } };
                }
            })
        );

        const seenNodeIds = new Set<string>();
        for (const item of responses) {
            if (item.status !== 200 || !item.json?.approved || !item.json?.attestation) {
                errors.push(`[${item.endpoint}] ${item.json?.error || `HTTP ${item.status}`}`);
                continue;
            }
            const att: IValidatorAttestation = item.json.attestation;
            if (!att.nodeId || seenNodeIds.has(att.nodeId)) continue;
            seenNodeIds.add(att.nodeId);

            // 제안 노드 측 2차 ECDSA (+ 플래그 활성 시 ML-DSA-65 AND) 서명 진위 검증
            try {
                const key = secp256k1.keyFromPublic(att.publicKey, 'hex');
                const ecdsaOk = Boolean(key.verify(msgHash, att.signature));
                if (!ecdsaOk) {
                    errors.push(`[${att.nodeId}] 반환 ECDSA 서명 검증 실패`);
                    continue;
                }

                if (enablePqcHybrid) {
                    if (!att.pqcPublicKey || !att.pqcSignature || att.sigScheme !== 'HYBRID_ECDSA_MLDSA65_V1') {
                        errors.push(`[${att.nodeId}] 하이브리드 모드에서 ML-DSA-65 서명 또는 공개키 누락`);
                        continue;
                    }
                    const msgBytes = new Uint8Array(Buffer.from(msgHash, 'hex'));
                    const pqcSigBytes = new Uint8Array(Buffer.from(att.pqcSignature, 'hex'));
                    const pqcPubBytes = new Uint8Array(Buffer.from(att.pqcPublicKey, 'hex'));
                    const pqcOk = ml_dsa65.verify(pqcSigBytes, msgBytes, pqcPubBytes);
                    if (!pqcOk) {
                        errors.push(`[${att.nodeId}] 반환 ML-DSA-65 양자내성 서명 검증 실패`);
                        continue;
                    }
                    if (att.witnessDigest) {
                        const expectedWitness = computeWitnessDigest(att.signature, att.pqcSignature);
                        if (att.witnessDigest !== expectedWitness) {
                            errors.push(`[${att.nodeId}] witnessDigest 불일치`);
                            continue;
                        }
                    }
                }

                attestations.push(att);
            } catch {
                errors.push(`[${att.nodeId}] 공개키/서명 포맷 오류`);
            }
        }

        const quorumMet = attestations.length >= quorumRequired;
        const blockWitnessDigest = attestations.length > 0
            ? crypto
                .createHash('sha256')
                .update(
                    attestations
                        .map((a) => `${a.nodeId}:${a.witnessDigest || computeWitnessDigest(a.signature, a.pqcSignature || null)}`)
                        .sort()
                        .join('|'),
                    'utf8'
                )
                .digest('hex')
            : undefined;
        return {
            finalityStatus: quorumMet ? 'FINALIZED' : 'REJECTED',
            consensusMode: 'DISTRIBUTED_HTTP',
            sigScheme: enablePqcHybrid ? 'HYBRID_ECDSA_MLDSA65_V1' : 'ECDSA_SECP256K1_V1',
            ...(blockWitnessDigest ? { witnessDigest: blockWitnessDigest } : {}),
            quorumMet,
            totalValidators,
            quorumRequired,
            approvedCount: attestations.length,
            validatorAttestations: attestations,
            errors
        };
    }

    /**
     * [개방형 전환 대비] 외부/피어 노드가 블록 헤더 + 다중 검증 노드 서명을 독립 수학 검증
     */
    public verifyBlockAttestations(params: {
        blockHeight: number;
        blockHash: string;
        merkleRoot: string;
        validatorAttestations: IValidatorAttestation[];
    }): { valid: boolean; quorumMet: boolean; validCount: number; quorumRequired: number; invalidNodes: string[] } {
        const totalValidators = this.validators.length;
        const quorumRequired = Math.ceil((totalValidators * 2) / 3);
        const trustedMap = new Map(this.validators.map(v => [v.nodeId, v.publicKey]));
        const seenNodes = new Set<string>();
        const invalidNodes: string[] = [];
        let validCount = 0;

        const payload = this.buildBlockAttestationPayload(params.blockHeight, params.blockHash, params.merkleRoot);
        const msgHash = crypto.createHash('sha256').update(payload, 'utf8').digest('hex');

        for (const att of params.validatorAttestations || []) {
            if (!att || !att.nodeId || seenNodes.has(att.nodeId)) continue;
            seenNodes.add(att.nodeId);

            const trustedPub = trustedMap.get(att.nodeId);
            if (!trustedPub || trustedPub.toLowerCase() !== String(att.publicKey || '').toLowerCase()) {
                invalidNodes.push(att.nodeId);
                continue;
            }

            try {
                const key = secp256k1.keyFromPublic(trustedPub, 'hex');
                const ok = key.verify(msgHash, String(att.signature || ''));
                if (ok) {
                    validCount++;
                } else {
                    invalidNodes.push(att.nodeId);
                }
            } catch {
                invalidNodes.push(att.nodeId);
            }
        }

        const quorumMet = validCount >= quorumRequired;
        return {
            valid: quorumMet && invalidNodes.length === 0,
            quorumMet,
            validCount,
            quorumRequired,
            invalidNodes
        };
    }
}

export const multiValidatorConsensusService = MultiValidatorConsensusService.getInstance();
