/**
 * BitWishNetwork Mining System
 * [공정 2-20261213] 관리자(ADMIN) 전용 RBAC JWT 인증 미들웨어
 *
 * - Authorization: Bearer <token> 검증 후 role === 'ADMIN' 필수 확인
 * - 비인가 외부인의 관리자 정책·KYC·가맹점 심사·이관 게이트 API 직접 호출 100% 차단
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../utils/jwtSecret';

export interface AdminJwtPayload {
    id?: string;
    email?: string;
    role?: string;
    nickname?: string;
}

export interface AuthenticatedAdminRequest extends Request {
    adminUser?: AdminJwtPayload;
}

export function requireAdminAuth(req: AuthenticatedAdminRequest, res: Response, next: NextFunction): void {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            res.status(401).json({
                success: false,
                errorCode: 'ADMIN_TOKEN_REQUIRED',
                message: '관리자 인증 토큰(Authorization Bearer)이 필요합니다.'
            });
            return;
        }

        const token = authHeader.slice(7).trim();
        const decoded = jwt.verify(token, getJwtSecret()) as AdminJwtPayload;

        if (!decoded || String(decoded.role || '').toUpperCase() !== 'ADMIN') {
            res.status(403).json({
                success: false,
                errorCode: 'ADMIN_ROLE_REQUIRED',
                message: '관리자(ADMIN) 권한이 필요합니다.'
            });
            return;
        }

        req.adminUser = decoded;
        next();
    } catch (err: any) {
        const isExpired = err?.name === 'TokenExpiredError';
        res.status(401).json({
            success: false,
            errorCode: isExpired ? 'ADMIN_TOKEN_EXPIRED' : 'INVALID_ADMIN_TOKEN',
            message: isExpired ? '관리자 세션이 만료되었습니다. 다시 로그인해 주십시오.' : '유효하지 않은 관리자 인증 토큰입니다.'
        });
    }
}
