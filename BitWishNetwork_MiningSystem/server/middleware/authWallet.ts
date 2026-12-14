/**
 * BitWishNetwork Mining System
 * [공정 2-20261213] 지갑 서명 기반 JWT 세션 인증 미들웨어
 *
 * - Authorization: Bearer <token> 검증
 * - 토큰 내 walletAddress 와 요청(params/body/query) 지갑 주소 일치 강제 (타인 지갑 사칭 403 차단)
 */

import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '../utils/jwtSecret';

export interface WalletJwtPayload {
    walletAddress: string;
    role: 'USER' | 'ADMIN';
    iat?: number;
    exp?: number;
}

export interface AuthenticatedWalletRequest extends Request {
    walletUser?: WalletJwtPayload;
}

export function signWalletJwt(walletAddress: string, role: 'USER' | 'ADMIN' = 'USER'): string {
    return jwt.sign(
        {
            walletAddress: walletAddress.trim(),
            role
        },
        getJwtSecret(),
        { expiresIn: '24h' }
    );
}

export function requireWalletAuth(req: AuthenticatedWalletRequest, res: Response, next: NextFunction): void {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            res.status(401).json({
                success: false,
                errorCode: 'AUTH_TOKEN_REQUIRED',
                message: '지갑 인증 토큰(Authorization Bearer)이 필요합니다.'
            });
            return;
        }

        const token = authHeader.slice(7).trim();
        const decoded = jwt.verify(token, getJwtSecret()) as WalletJwtPayload;
        if (!decoded || !decoded.walletAddress) {
            res.status(401).json({
                success: false,
                errorCode: 'INVALID_AUTH_TOKEN',
                message: '유효하지 않은 지갑 인증 토큰입니다.'
            });
            return;
        }

        req.walletUser = decoded;

        // 요청 파라미터/본문에 지갑 주소가 명시된 경우 토큰 소유자와 대소문자 무시 일치 검증
        const requestedWallet =
            req.params?.walletAddress ||
            req.body?.walletAddress ||
            req.body?.senderAddress ||
            (typeof req.query?.walletAddress === 'string' ? req.query.walletAddress : undefined);

        if (
            requestedWallet &&
            typeof requestedWallet === 'string' &&
            requestedWallet.trim() !== '' &&
            decoded.role !== 'ADMIN' &&
            requestedWallet.trim().toLowerCase() !== decoded.walletAddress.trim().toLowerCase()
        ) {
            res.status(403).json({
                success: false,
                errorCode: 'WALLET_AUTH_MISMATCH',
                message: '인증된 지갑 주소와 요청 대상 지갑 주소가 일치하지 않습니다.'
            });
            return;
        }

        next();
    } catch (err: any) {
        const isExpired = err?.name === 'TokenExpiredError';
        res.status(401).json({
            success: false,
            errorCode: isExpired ? 'AUTH_TOKEN_EXPIRED' : 'INVALID_AUTH_TOKEN',
            message: isExpired ? '지갑 인증 세션이 만료되었습니다. 다시 로그인해 주십시오.' : '유효하지 않은 인증 토큰입니다.'
        });
    }
}
