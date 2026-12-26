import mongoose, { Schema, Document } from 'mongoose';

export interface IFeeDistribution {
    ecosystemFee: string;       // 생태계 조성 자금 (60%) 50자리 정밀도
    devFee: string;             // 개발팀 운영 자금 (40%) 50자리 정밀도
    ecosystemAddress: string;   // 생태계 지갑 주소 (BWE92E5CA8C72E662D2A890BF22DB0A554C38E4F22)
    devAddress: string;         // 개발팀 지갑 주소 (BW59992AC20194AC395CCD90941CE2149A93AAA8D9)
    distributedAt: Date;        // 분배 완료 일시
}

export interface ITransaction extends Document {
    txHash: string;
    senderAddress: string;
    recipientAddress: string;
    amount: number;
    amountStr?: string;         // 50자리 초정밀 전송 수량 문자열
    fee: number;
    feeStr?: string;            // 50자리 초정밀 총 수수료 문자열
    executionTimeMs?: number;   // 거래 처리 소요 시간 (밀리초)
    feeDistribution?: IFeeDistribution; // 6:4 원자적 분배 내역
    type?: string;              // 거래 유형 ('TRANSFER', 'MINTING', 'FAUCET', 'MIGRATION_AIRDROP' 등)
    timestamp: Date;
    status: 'PENDING' | 'SUCCESS' | 'FAILED';
    nonce?: number;             // [공정 2~3] 송신자 트랜잭션 순번
    signature?: string;         // [공정 2~3] ECDSA(secp256k1) 전자서명
    signingPublicKey?: string;  // [공정 2~3] 송신자 압축 공개키
    sigScheme?: 'ECDSA_SECP256K1_V1' | 'HYBRID_ECDSA_MLDSA65_V1' | 'MLDSA65_V1'; // [공정 B-2] 서명 알고리즘 버전
    witnessDigest?: string;     // [공정 B-2] SHA-256(ecdsaSig || mlDsa65Sig) 분리 서명 다이제스트
    blockHeight?: number;       // [공정 3] 온체인 봉인 블록 높이
    blockHash?: string;         // [공정 3] 온체인 봉인 블록 해시
    merkleRoot?: string;        // [공정 3] 온체인 블록 머클 루트
    isFeeSplit?: boolean;       // 6:4 수수료 분할 입금 트랜잭션 여부 (송신자 이중 차감 방지 플래그)
    network?: 'MAINNET' | 'TESTNET'; // [공정 3-1] 메인넷/테스트넷 원장 격리 인덱스
}

const transactionSchema = new Schema({
    txHash: { type: String, required: true, unique: true },
    senderAddress: { type: String, required: true, index: true },
    recipientAddress: { type: String, required: true, index: true },
    amount: { type: Number, required: true },
    amountStr: { type: String },
    fee: { type: Number, required: true },
    feeStr: { type: String },
    executionTimeMs: { type: Number, default: 0 },
    feeDistribution: {
        ecosystemFee: { type: String },
        devFee: { type: String },
        ecosystemAddress: { type: String },
        devAddress: { type: String },
        distributedAt: { type: Date, default: Date.now }
    },
    timestamp: { type: Date, default: Date.now, index: true },
    status: { type: String, enum: ['PENDING', 'SUCCESS', 'FAILED'], default: 'SUCCESS' },
    type: { type: String, default: 'TRANSFER' },
    nonce: { type: Number },
    signature: { type: String },
    signingPublicKey: { type: String },
    sigScheme: {
        type: String,
        enum: ['ECDSA_SECP256K1_V1', 'HYBRID_ECDSA_MLDSA65_V1', 'MLDSA65_V1']
    },
    witnessDigest: { type: String },
    blockHeight: { type: Number, index: true },
    blockHash: { type: String },
    merkleRoot: { type: String },
    isFeeSplit: { type: Boolean, default: false, index: true },
    network: { type: String, enum: ['MAINNET', 'TESTNET'], default: 'MAINNET', index: true }
}, {
    timestamps: true
});

export const Transaction = mongoose.model<ITransaction>('Transaction', transactionSchema);
export default Transaction;
