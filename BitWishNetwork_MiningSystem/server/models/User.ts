/**
 * BitWishNetwork Mining System
 * User Model Schema
 * 
 * ⚠️ 중요 준수 사항:
 * 1. 개인 단독 데이터베이스 구조 지원을 위한 설계
 * 2. 지갑 주소의 유일성 보장 (BW + 40자리 16진수)
 * 3. 2차 비밀번호 필수 저장 (해시화)
 * 4. 추천인 코드 및 관계의 영구적 저장
 */

import mongoose, { Schema, Document } from 'mongoose';

export interface IUser extends Document {
    walletAddress: string;       // 지갑 주소 (Unique Key)
    publicKey: string;           // 공개키
    encryptedMnemonic: string;   // 암호화된 니모닉
    secondPasswordHash: string;  // 2차 비밀번호 해시 (필수)

    myReferralCode: string;      // 내 추천 코드 (Unique)
    referrerCode?: string;       // 나를 초대한 사람의 코드 (Optional)

    isKycVerified: boolean;      // KYC 인증 여부
    kycVerifiedDate?: Date;      // KYC 인증 날짜
    isOTPEnabled: boolean;       // OTP 설정 여부 (송금 보안용)
    otpSecret?: string | null;   // [공정 4] Google OTP 영구 비밀키 (Base32, API 외부 노출 엄금)
    otpTempSecret?: string | null; // [공정 4] Google OTP 등록 검증 전 임시 비밀키 (Base32)
    signingPublicKey?: string | null; // [공정 2] ECDSA secp256k1 압축 공개키 (66자 Hex)
    sigScheme?: 'ECDSA_SECP256K1_V1' | 'HYBRID_ECDSA_MLDSA65_V1' | 'MLDSA65_V1'; // [공정 B-2] 서명 알고리즘 버전
    pqcPublicKey?: string | null; // [공정 B-2] ML-DSA-65 공개키 (기본 null, 하위 호환)
    pqcKeyBoundAt?: Date | null;  // [공정 B-2] PQC 공개키 영구 바인딩 일시
    txNonce?: number;            // [공정 2] 메인넷 송금 순번 카운터 (리플레이 공격 및 이중 지불 방어)
    testnetNonce?: number;       // [공정 1-20261213] 테스트넷 송금 순번 카운터 (메인넷 txNonce와 독립 격리)
    isSystemWallet?: boolean;    // 재단 시스템 공식 지갑 여부
    systemWalletIdentifier?: string; // 시스템 지갑 식별자 (ECOSYSTEM_FEE_60, DEV_FEE_40 등)
    testnetAvailableBalance?: string; // [공정 3-1] 테스트넷 전용 가용 잔액 (50자리 정밀도, 기본 100 Test-BW)

    kycApplication?: {
        fullName: string;
        birthDate: string;       // 생년월일 추가
        country: string;
        phone: string;
        address: {
            city: string;
            roadAddress: string;
            detailAddress: string;
        };
        idImageBase64: string;   // 신분증 이미지 (Base64)
        status: 'NONE' | 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED' | 'WITHDRAWN';
        rejectionReason?: string;
        holdReason?: string;
        submittedAt?: Date;
        reviewedAt?: Date | null;
        withdrawnAt?: Date | null;
    };

    ipAddress: string;           // 생성 시 IP 주소 (중복 방지용)
    createdAt: Date;             // 계정 생성일
    lastLoginAt: Date;           // 마지막 접속일
}

const UserSchema: Schema = new Schema({
    walletAddress: {
        type: String,
        required: true,
        unique: true,
        trim: true,
        validate: {
            validator: function (v: string) {
                // BW + 40자리 16진수 = 총 42자리 검증 (대소문자 모두 허용)
                return /^BW[0-9A-Fa-f]{40}$/.test(v);
            },
            message: 'Invalid wallet address format'
        }
    },
    publicKey: { type: String, required: true },
    encryptedMnemonic: { type: String, required: true },
    secondPasswordHash: { type: String, required: true }, // 2차 비번 필수

    myReferralCode: {
        type: String,
        required: true,
        unique: true,
        minlength: 8
    },
    referrerCode: { type: String, default: null },

    isKycVerified: { type: Boolean, default: false },
    kycVerifiedDate: { type: Date },
    isOTPEnabled: { type: Boolean, default: false }, // OTP 보안 기본값 false
    otpSecret: { type: String, default: null }, // [공정 4] Google OTP 영구 비밀키 (Base32)
    otpTempSecret: { type: String, default: null }, // [공정 4] Google OTP 검증 대기 임시 비밀키 (Base32)
    signingPublicKey: { type: String, default: null }, // [공정 2] ECDSA secp256k1 압축 공개키 (66자 Hex)
    sigScheme: {
        type: String,
        enum: ['ECDSA_SECP256K1_V1', 'HYBRID_ECDSA_MLDSA65_V1', 'MLDSA65_V1'],
        default: 'ECDSA_SECP256K1_V1'
    }, // [공정 B-2] 서명 알고리즘 버전 (기본값 V1 하위 호환)
    pqcPublicKey: { type: String, default: null }, // [공정 B-2] ML-DSA-65 공개키
    pqcKeyBoundAt: { type: Date, default: null },  // [공정 B-2] PQC 공개키 영구 바인딩 일시
    txNonce: { type: Number, default: 0 }, // [공정 2] 메인넷 송금 순번 카운터 (리플레이 공격 방어)
    testnetNonce: { type: Number, default: 0 }, // [공정 1-20261213] 테스트넷 송금 순번 카운터 (메인넷과 격리)
    isSystemWallet: { type: Boolean, default: false }, // 재단 시스템 공식 지갑 여부
    systemWalletIdentifier: { type: String, default: null }, // 시스템 지갑 식별자
    testnetAvailableBalance: {
        type: String,
        default: '100.00000000000000000000000000000000000000000000000000'
    },

    kycApplication: {
        fullName: { type: String, default: '' },
        birthDate: { type: String, default: '' }, // 생년월일 추가
        country: { type: String, default: '' },
        phone: { type: String, default: '' },
        address: {
            city: { type: String, default: '' },
            roadAddress: { type: String, default: '' },
            detailAddress: { type: String, default: '' }
        },
        idImageBase64: { type: String, default: '' },
        status: {
            type: String,
            enum: ['NONE', 'PENDING', 'HOLD', 'APPROVED', 'REJECTED', 'WITHDRAWN'],
            default: 'NONE'
        },
        rejectionReason: { type: String, default: '' },
        holdReason: { type: String, default: '' },
        submittedAt: { type: Date },
        reviewedAt: { type: Date, default: null },
        withdrawnAt: { type: Date, default: null }
    },

    ipAddress: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
    lastLoginAt: { type: Date, default: Date.now }
}, {
    timestamps: true // 생성/수정 시간 자동 기록
});

// 인덱스 설정으로 조회 성능 최적화
UserSchema.index({ walletAddress: 1 });
UserSchema.index({ myReferralCode: 1 });

export default mongoose.model<IUser>('User', UserSchema);
