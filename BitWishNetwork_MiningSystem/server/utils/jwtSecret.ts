/**
 * BitWishNetwork Mining System
 * [공정 2-20261213] 중앙 JWT 시크릿 관리 모듈
 *
 * - 하드코딩 고정 시크릿 문자열 사용 금지
 * - 프로덕션(NODE_ENV === 'production')에서 JWT_SECRET 미설정 시 즉시 기동 차단
 * - 개발 환경에서 미설정 시 1회성 프로세스 랜덤 시크릿 생성 및 경고 출력
 */

import crypto from 'crypto';

let cachedDevSecret: string | null = null;
let warnedOnce = false;

export function getJwtSecret(): string {
    const envSecret = process.env.JWT_SECRET?.trim();
    if (envSecret && envSecret.length >= 16) {
        return envSecret;
    }

    if (process.env.NODE_ENV === 'production') {
        throw new Error('FATAL: 프로덕션 환경에서는 반드시 16자 이상의 JWT_SECRET 환경변수를 설정해야 합니다.');
    }

    if (!cachedDevSecret) {
        cachedDevSecret = crypto.randomBytes(32).toString('hex');
    }
    if (!warnedOnce) {
        warnedOnce = true;
        console.warn('⚠️ [JWT Security] .env에 JWT_SECRET이 설정되지 않아 개발용 일회성 랜덤 시크릿으로 동작합니다. (운영 시 반드시 설정 필요)');
    }
    return cachedDevSecret;
}
