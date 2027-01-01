/**
 * BitWishNetwork Mining System
 * [공정 M-1] 글로벌 다국어 로드맵 공개 조회 API
 */

import express from 'express';
import { getRoadmapConfig } from '../models/SystemConfig';

const router = express.Router();

/**
 * GET /api/roadmap
 * DB에 저장된 4개국어(ko, en, ja, zh) 로드맵 문구 조회 (없으면 data: null 반환 → 프론트 기본값 사용)
 */
router.get('/', async (_req, res) => {
    try {
        const roadmap = await getRoadmapConfig();
        return res.status(200).json({
            success: true,
            data: roadmap
        });
    } catch (error) {
        console.error('[Roadmap GET Error]:', error);
        return res.status(500).json({
            success: false,
            message: '로드맵 데이터를 불러오는 중 오류가 발생했습니다.'
        });
    }
});

export default router;
