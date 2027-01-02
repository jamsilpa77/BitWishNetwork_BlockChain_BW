import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { BWCommunityUser, BWCommunityPost, BWCommunityComment, BWCommunityReaction, BWBannedWord, BWCommunityReport } from '../models/bwCommunityModels';
import { getJwtSecret } from '../utils/jwtSecret';

const router = express.Router();

// 중앙 JWT 시크릿 관리 모듈 사용 (하드코딩 시크릿 제거)
const JWT_SECRET = getJwtSecret();

// [공정 K-1] 커뮤니티 관리자 이메일 환경변수화 (미설정 시 기존 2개 기본 폴백 유지)
const DEFAULT_COMMUNITY_ADMIN_EMAILS = ['admin@bitwish.network', 'salmani1@naver.com'];
const getCommunityAdminEmails = (): string[] => {
    const raw = (process.env.COMMUNITY_ADMIN_EMAILS || '').trim();
    if (!raw) return DEFAULT_COMMUNITY_ADMIN_EMAILS;
    const parsed = raw
        .split(',')
        .map((e) => e.trim().toLowerCase())
        .filter(Boolean);
    return parsed.length > 0 ? parsed : DEFAULT_COMMUNITY_ADMIN_EMAILS;
};

// [공정 K-1] 인증된 커뮤니티 사용자 정보 타입
interface CommunityAuthUser {
    id: string;
    email?: string;
    role: string;
    nickname?: string;
}

interface CommunityAuthenticatedRequest extends express.Request {
    communityUser?: CommunityAuthUser;
}

// [공정 K-1] 조회수 중복 증가 방지 인메모리 TTL 맵 (10분)
const VIEW_COOLDOWN_MS = 10 * 60 * 1000;
const postViewCooldownMap = new Map<string, number>();

const shouldIncrementView = (postId: string, viewerKey: string): boolean => {
    const now = Date.now();
    // 메모리 보호: 엔트리가 10,000건 초과 시 만료 항목 정리
    if (postViewCooldownMap.size > 10000) {
        for (const [k, exp] of postViewCooldownMap.entries()) {
            if (exp <= now) postViewCooldownMap.delete(k);
        }
    }
    const cacheKey = `${postId}:${viewerKey}`;
    const expiresAt = postViewCooldownMap.get(cacheKey);
    if (expiresAt && expiresAt > now) {
        return false;
    }
    postViewCooldownMap.set(cacheKey, now + VIEW_COOLDOWN_MS);
    return true;
};

// 선택적 토큰 파싱 헬퍼 (공개 GET 조회에서 작성자 본인/관리자 판별용, 실패 시 null)
const parseOptionalCommunityUser = (req: express.Request): CommunityAuthUser | null => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET) as any;
        if (!decoded?.id) return null;
        return {
            id: String(decoded.id),
            email: decoded.email,
            role: String(decoded.role || 'USER').toUpperCase(),
            nickname: decoded.nickname
        };
    } catch {
        return null;
    }
};

// [공정 K-1] 커뮤니티 일반 사용자 JWT 인증 미들웨어
const verifyCommunityAuth = (req: CommunityAuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) {
            return res.status(401).json({ success: false, errorCode: 'COMMUNITY_TOKEN_REQUIRED', error: '로그인이 필요합니다. (인증 토큰 누락)' });
        }

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET) as any;
        if (!decoded?.id) {
            return res.status(401).json({ success: false, errorCode: 'INVALID_COMMUNITY_TOKEN', error: '유효하지 않은 인증 토큰입니다.' });
        }

        req.communityUser = {
            id: String(decoded.id),
            email: decoded.email,
            role: String(decoded.role || 'USER').toUpperCase(),
            nickname: decoded.nickname
        };
        next();
    } catch {
        return res.status(401).json({ success: false, errorCode: 'INVALID_COMMUNITY_TOKEN', error: '유효하지 않거나 만료된 인증 토큰입니다.' });
    }
};

// 관리자 권한 검증 미들웨어
const verifyCommunityAdmin = async (req: CommunityAuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    try {
        const authHeader = req.headers.authorization;
        if (!authHeader || !authHeader.startsWith('Bearer ')) return res.status(401).json({ error: 'Unauthorized' });

        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, JWT_SECRET) as any;

        if (decoded.role !== 'ADMIN') return res.status(403).json({ error: 'Forbidden. Admin access required.' });
        req.communityUser = {
            id: String(decoded.id),
            email: decoded.email,
            role: String(decoded.role || 'ADMIN').toUpperCase(),
            nickname: decoded.nickname
        };
        next();
    } catch (err) {
        return res.status(401).json({ error: 'Invalid token' });
    }
};

// [공정 K-1] 익명 게시판(ANONYMOUS) 작성자 마스킹 헬퍼
const formatPostAuthor = (post: any, viewer: CommunityAuthUser | null) => {
    const rawAuthorId = post.authorId?._id ? String(post.authorId._id) : (post.authorId ? String(post.authorId) : null);
    const isMine = Boolean(viewer && rawAuthorId && viewer.id === rawAuthorId);
    if (String(post.category || '').toUpperCase() === 'ANONYMOUS') {
        return {
            id: null,
            nickname: '익명',
            ...(isMine ? { isMine: true } : {})
        };
    }
    return post.authorId
        ? { id: post.authorId._id, nickname: post.authorId.nickname, ...(isMine ? { isMine: true } : {}) }
        : { id: null, nickname: 'Unknown' };
};

// ==============================================
// 1. 인증 로직 (Authentication)
// ==============================================

// 이메일 기반 기본 회원가입
router.post('/auth/register', async (req, res) => {
    try {
        const { email, password, nickname } = req.body;
        if (!email || !password || !nickname) return res.status(400).json({ error: 'Missing required fields' });

        const existing = await BWCommunityUser.findOne({ $or: [{ email }, { nickname }] });
        if (existing) return res.status(400).json({ error: 'Email or Nickname already exists' });

        const hashedPassword = await bcrypt.hash(password, 10);
        // [공정 K-1] 관리자 이메일 환경변수(COMMUNITY_ADMIN_EMAILS) 우선 참조 (미설정 시 기본 2개 폴백)
        const normalizedEmail = String(email).trim().toLowerCase();
        const role = getCommunityAdminEmails().includes(normalizedEmail) ? 'ADMIN' : 'USER';

        const user = new BWCommunityUser({ email, password: hashedPassword, nickname, role });
        await user.save();

        const accessToken = jwt.sign({ id: user._id, email: user.email, role: user.role, nickname: user.nickname }, JWT_SECRET);
        return res.status(201).json({ success: true, tokens: { accessToken }, user: { id: user._id, email: user.email, nickname: user.nickname, role: user.role } });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 닉네임 중복 확인 API
router.get('/auth/check-nickname/:nickname', async (req, res) => {
    try {
        const { nickname } = req.params;
        if (!nickname || nickname.trim().length === 0) {
            return res.status(400).json({ error: '닉네임을 입력해주세요.' });
        }
        const existing = await BWCommunityUser.findOne({ nickname: nickname.trim() });
        return res.json({ success: true, available: !existing });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 이메일 기반 기본 로그인
router.post('/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;
        const user = await BWCommunityUser.findOne({ email });

        if (!user || user.isBanned) return res.status(400).json({ error: 'Invalid user or account is banned' });

        // 구글 로그인 전용 유저가 비밀번호 없이 시도할 때의 예외 처리 방어
        if (!user.password) return res.status(400).json({ error: 'Please login via Google' });

        const isMatch = await bcrypt.compare(password, user.password);
        if (!isMatch) return res.status(400).json({ error: 'Invalid password' });

        const accessToken = jwt.sign({ id: user._id, email: user.email, role: user.role, nickname: user.nickname }, JWT_SECRET);
        return res.json({ success: true, tokens: { accessToken }, user: { id: user._id, email: user.email, nickname: user.nickname, role: user.role } });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 2. 프리미엄 6대 카테고리 게시판 로직
// ==============================================

// 게시글 목록 페이징 · 필터링 · 검색(?q=) · 정렬(?sort=) · 댓글수 집계 조회
router.get('/posts', async (req, res) => {
    try {
        const page = parseInt(req.query.page as string) || 1;
        const category = req.query.category as string;
        const searchQuery = String(req.query.q || '').trim();
        const sortParam = String(req.query.sort || 'hot').toLowerCase();
        const limit = 20;
        const skip = (page - 1) * limit;

        const viewer = parseOptionalCommunityUser(req);
        // [공정 S-3] 공개 조회 격리: 타인/비로그인에게는 PUBLIC(또는 구형 미지정)만 노출, 본인 글은 SHADOW_HIDDEN도 정상 노출
        const visibilityFilter = viewer
            ? {
                $or: [
                    { visibility: { $in: ['PUBLIC', null] } },
                    { visibility: { $exists: false } },
                    { visibility: 'SHADOW_HIDDEN', authorId: new mongoose.Types.ObjectId(viewer.id) }
                ]
            }
            : {
                $or: [
                    { visibility: { $in: ['PUBLIC', null] } },
                    { visibility: { $exists: false } }
                ]
            };

        const query: any = { $and: [visibilityFilter] };
        if (category) {
            if (category === 'NOTICE') query.$and.push({ isNotice: true });
            else query.$and.push({ category: category.toUpperCase() });
        }
        if (searchQuery) {
            const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            query.$and.push({
                $or: [
                    { title: { $regex: escaped, $options: 'i' } },
                    { content: { $regex: escaped, $options: 'i' } }
                ]
            });
        }

        let sortSpec: Record<string, 1 | -1> = { isNotice: -1, hotScore: -1, createdAt: -1 };
        if (sortParam === 'latest') sortSpec = { isNotice: -1, createdAt: -1 };
        else if (sortParam === 'views') sortSpec = { isNotice: -1, views: -1, createdAt: -1 };
        else if (sortParam === 'likes') sortSpec = { isNotice: -1, likeCount: -1, createdAt: -1 };

        const totalPosts = await BWCommunityPost.countDocuments(query);
        const totalPages = Math.ceil(totalPosts / limit) || 1;

        const posts = await BWCommunityPost.find(query)
            .populate('authorId', 'nickname')
            .sort(sortSpec)
            .skip(skip)
            .limit(limit)
            .lean();

        // 게시글별 댓글 수 단일 집계 쿼리 (SHADOW_HIDDEN/DELETED 댓글은 타인 집계에서 제외)
        const postIds = posts.map((p: any) => p._id);
        const commentMatch: any = { postId: { $in: postIds } };
        if (viewer) {
            commentMatch.$or = [
                { visibility: { $in: ['PUBLIC', null] } },
                { visibility: { $exists: false } },
                { visibility: 'SHADOW_HIDDEN', userId: new mongoose.Types.ObjectId(viewer.id) }
            ];
        } else {
            commentMatch.$or = [
                { visibility: { $in: ['PUBLIC', null] } },
                { visibility: { $exists: false } }
            ];
        }
        const commentCountsAgg = postIds.length > 0
            ? await BWCommunityComment.aggregate([
                { $match: commentMatch },
                { $group: { _id: '$postId', count: { $sum: 1 } } }
            ])
            : [];
        const commentCountMap = new Map<string, number>();
        commentCountsAgg.forEach((row: any) => {
            commentCountMap.set(String(row._id), Number(row.count || 0));
        });

        // 프론트엔드로 안전하게 매핑 전달 (ANONYMOUS 게시판 닉네임·ID 완전 마스킹)
        const formatted = posts.map((post: any) => ({
            id: post._id,
            title: post.title,
            content: post.content,
            category: post.category,
            views: post.views,
            likeCount: post.likeCount,
            dislikeCount: post.dislikeCount,
            heartCount: post.heartCount,
            funnyCount: post.funnyCount,
            hotScore: post.hotScore,
            commentCount: commentCountMap.get(String(post._id)) || 0,
            isNotice: post.isNotice,
            images: post.images || [],
            createdAt: post.createdAt,
            author: formatPostAuthor(post, viewer)
        }));

        return res.json({ success: true, data: { posts: formatted, totalPages, currentPage: page } });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// [공정 S-3] 우회 방어 텍스트 정규화 + 2단계 금칙어/섀도우 밴 자동 필터링
// ==============================================
const normalizeForModeration = (text: string): string => {
    return String(text || '')
        .toLowerCase()
        // 공백·특수문자·구두점 제거 (예: '시 발', '시.발', '시_발' 단순 우회 차단)
        .replace(/[\s`~!@#$%^&*()\-_=+\[\]{};:'",.<>?/\\|·•※…]+/g, '')
        // 동일 문자 3회 이상 반복 축약 (예: '시이이발' 보조 완화)
        .replace(/(.)\1{2,}/g, '$1$1');
};

const checkBannedWords = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
        const bannedWords = await BWBannedWord.find({}).lean();
        if (bannedWords.length === 0) return next();

        const rawText = `${req.body.title || ''} ${req.body.content || ''}`;
        const lowerRaw = rawText.toLowerCase();
        const normalizedText = normalizeForModeration(rawText);

        const blockedFound: string[] = [];
        const shadowFound: string[] = [];

        for (const bw of bannedWords as any[]) {
            const wordRaw = String(bw?.word || '').trim();
            if (!wordRaw) continue;
            const wordLower = wordRaw.toLowerCase();
            const wordNorm = normalizeForModeration(wordRaw);

            const isMatched =
                lowerRaw.includes(wordLower) ||
                (wordNorm.length > 0 && normalizedText.includes(wordNorm));

            if (!isMatched) continue;

            const action = String(bw?.action || 'BLOCK').toUpperCase();
            if (action === 'SHADOW') shadowFound.push(wordRaw);
            else blockedFound.push(wordRaw);
        }

        if (blockedFound.length > 0) {
            return res.status(400).json({
                success: false,
                error: '금칙어가 포함되어 있습니다.',
                bannedWordsFound: [...new Set(blockedFound)]
            });
        }

        if (shadowFound.length > 0) {
            (req as any).moderationResult = {
                visibility: 'SHADOW_HIDDEN',
                flaggedKeywords: [...new Set(shadowFound)]
            };
        } else {
            (req as any).moderationResult = {
                visibility: 'PUBLIC',
                flaggedKeywords: []
            };
        }
        next();
    } catch (err) {
        next();
    }
};

// 신규 게시글 작성 ([공정 K-1] JWT 인증 필수 + 타인 authorId 사칭 차단 + 금칙어 필터링)
router.post('/posts', verifyCommunityAuth, checkBannedWords, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const { title, content, category, images, authorId } = req.body;
        if (!title || !content || !category) return res.status(400).json({ error: 'Missing required fields' });

        // 클라이언트가 타인 authorId를 실어 사칭 시도할 경우 즉시 403 차단
        if (authorId && String(authorId) !== authUserId) {
            return res.status(403).json({ success: false, errorCode: 'AUTHOR_SPOOFING_FORBIDDEN', error: '타인 명의로 게시글을 작성할 수 없습니다.' });
        }

        // 이미지 유효성 및 안전 검사
        if (images && Array.isArray(images)) {
            if (images.length > 10) {
                return res.status(400).json({ error: '이미지는 최대 10개까지 업로드할 수 있습니다.' });
            }
            const allowedImageMimeRegex = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/;
            for (const img of images) {
                if (typeof img === 'string') {
                    // 1. 형식 안전 검사 (MIME 타입 및 Base64 헤더)
                    if (!allowedImageMimeRegex.test(img)) {
                        return res.status(400).json({ error: '허용되지 않거나 손상된 이미지 형식입니다. (PNG, JPG, JPEG, GIF, WEBP만 허용)' });
                    }
                    // 2. 용량 검사 (개당 2MB 이하)
                    const sizeInBytes = (img.length * 3) / 4;
                    if (sizeInBytes > 2 * 1024 * 1024) {
                        return res.status(400).json({ error: '개당 2MB 이하의 이미지 파일만 업로드할 수 있습니다.' });
                    }
                }
            }
        }

        const mod = (req as any).moderationResult || { visibility: 'PUBLIC', flaggedKeywords: [] };
        const post = new BWCommunityPost({
            title,
            content,
            category: category.toUpperCase(),
            images: images || [],
            authorId: new mongoose.Types.ObjectId(authUserId),
            visibility: mod.visibility,
            flaggedKeywords: mod.flaggedKeywords
        });
        await post.save();

        // 섀도우 밴 여부는 작성자에게 노출하지 않고 정상 등록 응답 반환 (유튜브식)
        const safeData = post.toObject();
        delete (safeData as any).flaggedKeywords;
        if ((safeData as any).visibility === 'SHADOW_HIDDEN') {
            (safeData as any).visibility = 'PUBLIC';
        }
        return res.status(201).json({ success: true, data: safeData });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 게시글 수정 ([공정 K-1] JWT 인증 필수 + 토큰 ID 기준 작성자 본인만 허용)
router.put('/posts/:id', verifyCommunityAuth, checkBannedWords, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const { id } = req.params;
        const { title, content, images, authorId } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 게시글 ID입니다.' });
        if (authorId && String(authorId) !== authUserId) {
            return res.status(403).json({ success: false, errorCode: 'AUTHOR_SPOOFING_FORBIDDEN', error: '본인이 작성한 게시글만 수정할 수 있습니다.' });
        }

        const post = await BWCommunityPost.findById(id);
        if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });

        // 토큰의 실제 사용자 ID 기준 작성자 본인 확인
        if (post.authorId.toString() !== authUserId) {
            return res.status(403).json({ error: '본인이 작성한 게시글만 수정할 수 있습니다.' });
        }

        // 이미지 유효성 및 안전 검사
        if (images && Array.isArray(images)) {
            if (images.length > 10) {
                return res.status(400).json({ error: '이미지는 최대 10개까지 업로드할 수 있습니다.' });
            }
            const allowedImageMimeRegex = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/;
            for (const img of images) {
                if (typeof img === 'string') {
                    // 1. 형식 안전 검사 (MIME 타입 및 Base64 헤더)
                    if (!allowedImageMimeRegex.test(img)) {
                        return res.status(400).json({ error: '허용되지 않거나 손상된 이미지 형식입니다. (PNG, JPG, JPEG, GIF, WEBP만 허용)' });
                    }
                    // 2. 용량 검사 (개당 2MB 이하)
                    const sizeInBytes = (img.length * 3) / 4;
                    if (sizeInBytes > 2 * 1024 * 1024) {
                        return res.status(400).json({ error: '개당 2MB 이하의 이미지 파일만 업로드할 수 있습니다.' });
                    }
                }
            }
        }

        if (title) post.title = title;
        if (content) post.content = content;
        if (images !== undefined) post.images = images;
        await post.save();

        return res.json({ success: true, data: post });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 게시글 삭제 ([공정 K-1] JWT 인증 필수 + 토큰 ID 기준 작성자 본인 또는 관리자만 허용)
router.delete('/posts/:id', verifyCommunityAuth, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const isAdmin = req.communityUser!.role === 'ADMIN';
        const { id } = req.params;
        const { authorId } = req.body || {};

        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 게시글 ID입니다.' });
        if (authorId && String(authorId) !== authUserId && !isAdmin) {
            return res.status(403).json({ success: false, errorCode: 'AUTHOR_SPOOFING_FORBIDDEN', error: '본인이 작성한 게시글만 삭제할 수 있습니다.' });
        }

        const post = await BWCommunityPost.findById(id);
        if (!post) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });

        // 토큰의 실제 사용자 ID 기준 작성자 본인 확인 (관리자는 예외 허용)
        if (post.authorId.toString() !== authUserId && !isAdmin) {
            return res.status(403).json({ error: '본인이 작성한 게시글만 삭제할 수 있습니다.' });
        }

        // 게시글에 달린 댓글, 리액션도 함께 삭제
        await BWCommunityComment.deleteMany({ postId: id });
        await BWCommunityReaction.deleteMany({ postId: id });
        await BWCommunityPost.findByIdAndDelete(id);

        return res.json({ success: true, message: '게시글이 삭제되었습니다.' });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 게시글 상세 보기 ([공정 K-1] 10분 중복 조회수 방지 + ANONYMOUS 닉네임·ID 마스킹)
router.get('/posts/:id', async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: 'Invalid post ID format' });

        const viewer = parseOptionalCommunityUser(req);
        const viewerKey = viewer ? `u:${viewer.id}` : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;
        const incViews = shouldIncrementView(id, viewerKey);

        const post = incViews
            ? await BWCommunityPost.findByIdAndUpdate(id, { $inc: { views: 1 } }, { new: true })
                .populate('authorId', 'nickname').lean() as any
            : await BWCommunityPost.findById(id)
                .populate('authorId', 'nickname').lean() as any;

        if (!post) return res.status(404).json({ error: 'Post not found' });

        // [공정 S-3] DELETED는 전체 차단, SHADOW_HIDDEN은 작성자 본인·관리자 외 노출 차단
        const postVisibility = post.visibility || 'PUBLIC';
        const rawPostAuthorId = post.authorId?._id ? String(post.authorId._id) : String(post.authorId || '');
        const isPostOwner = Boolean(viewer && rawPostAuthorId && viewer.id === rawPostAuthorId);
        const isViewerAdmin = Boolean(viewer && viewer.role === 'ADMIN');
        if (postVisibility === 'DELETED' && !isViewerAdmin) {
            return res.status(404).json({ error: 'Post not found' });
        }
        if (postVisibility === 'SHADOW_HIDDEN' && !isPostOwner && !isViewerAdmin) {
            return res.status(404).json({ error: 'Post not found' });
        }

        const isAnonymousPost = String(post.category || '').toUpperCase() === 'ANONYMOUS';

        const commentQuery: any = { postId: id };
        if (!isViewerAdmin) {
            commentQuery.$or = viewer
                ? [
                    { visibility: { $in: ['PUBLIC', null] } },
                    { visibility: { $exists: false } },
                    { visibility: 'SHADOW_HIDDEN', userId: new mongoose.Types.ObjectId(viewer.id) }
                ]
                : [
                    { visibility: { $in: ['PUBLIC', null] } },
                    { visibility: { $exists: false } }
                ];
        }
        const comments = await BWCommunityComment.find(commentQuery)
            .populate('userId', 'nickname')
            .sort({ createdAt: 1 })
            .lean();

        const formattedComments = comments.map((c: any) => {
            const rawCommentUserId = c.userId?._id ? String(c.userId._id) : null;
            const isMine = Boolean(viewer && rawCommentUserId && viewer.id === rawCommentUserId);
            return {
                id: c._id,
                content: c.content,
                postId: c.postId,
                userId: isAnonymousPost ? null : c.userId?._id,
                parentId: c.parentId,
                user: {
                    nickname: isAnonymousPost ? '익명' : (c.userId?.nickname || 'Unknown'),
                    ...(isMine ? { isMine: true } : {})
                },
                createdAt: c.createdAt
            };
        });

        return res.json({
            success: true,
            data: {
                id: post._id,
                title: post.title,
                content: post.content,
                category: post.category,
                views: post.views,
                likeCount: post.likeCount,
                dislikeCount: post.dislikeCount,
                heartCount: post.heartCount,
                funnyCount: post.funnyCount,
                hotScore: post.hotScore,
                isNotice: post.isNotice,
                images: post.images || [],
                createdAt: post.createdAt,
                author: formatPostAuthor(post, viewer),
                comments: formattedComments
            }
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 3. 댓글 및 리액션 로직
// ==============================================

router.post('/comments', verifyCommunityAuth, checkBannedWords, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const { content, postId, userId, parentId } = req.body;
        if (!content || !postId) return res.status(400).json({ error: 'Missing fields' });
        if (userId && String(userId) !== authUserId) {
            return res.status(403).json({ success: false, errorCode: 'USER_SPOOFING_FORBIDDEN', error: '타인 명의로 댓글을 작성할 수 없습니다.' });
        }

        const mod = (req as any).moderationResult || { visibility: 'PUBLIC', flaggedKeywords: [] };
        const comment = new BWCommunityComment({
            content,
            postId: new mongoose.Types.ObjectId(postId),
            userId: new mongoose.Types.ObjectId(authUserId),
            parentId: parentId ? new mongoose.Types.ObjectId(parentId) : null,
            visibility: mod.visibility,
            flaggedKeywords: mod.flaggedKeywords
        });
        await comment.save();

        const safeComment = comment.toObject();
        delete (safeComment as any).flaggedKeywords;
        if ((safeComment as any).visibility === 'SHADOW_HIDDEN') {
            (safeComment as any).visibility = 'PUBLIC';
        }
        return res.json({ success: true, data: safeComment });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// [공정 K-2] 댓글 수정 (작성자 본인 또는 관리자만 허용)
router.put('/comments/:id', verifyCommunityAuth, checkBannedWords, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const isAdmin = req.communityUser!.role === 'ADMIN';
        const { id } = req.params;
        const { content } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 댓글 ID입니다.' });
        if (!content || !String(content).trim()) return res.status(400).json({ error: '댓글 내용을 입력해 주세요.' });

        const comment = await BWCommunityComment.findById(id);
        if (!comment) return res.status(404).json({ error: '댓글을 찾을 수 없습니다.' });

        if (comment.userId.toString() !== authUserId && !isAdmin) {
            return res.status(403).json({ error: '본인이 작성한 댓글만 수정할 수 있습니다.' });
        }

        comment.content = String(content).trim();
        await comment.save();
        return res.json({ success: true, data: comment });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// [공정 K-2] 댓글 삭제 (작성자 본인 또는 관리자만 허용, 대댓글 함께 정리)
router.delete('/comments/:id', verifyCommunityAuth, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const isAdmin = req.communityUser!.role === 'ADMIN';
        const { id } = req.params;

        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 댓글 ID입니다.' });

        const comment = await BWCommunityComment.findById(id);
        if (!comment) return res.status(404).json({ error: '댓글을 찾을 수 없습니다.' });

        if (comment.userId.toString() !== authUserId && !isAdmin) {
            return res.status(403).json({ error: '본인이 작성한 댓글만 삭제할 수 있습니다.' });
        }

        await BWCommunityComment.deleteMany({ parentId: comment._id });
        await BWCommunityComment.findByIdAndDelete(id);
        return res.json({ success: true, message: '댓글이 삭제되었습니다.' });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// [공정 K-2] 게시글 / 댓글 신고 접수 (로그인 필수)
const ALLOWED_REPORT_REASONS = ['욕설', '스팸', '사기·피싱', '개인정보', '기타'];

router.post('/reports', verifyCommunityAuth, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const reporterId = req.communityUser!.id;
        const { targetType, targetId, reason, detail } = req.body;
        const normalizedType = String(targetType || '').toUpperCase();

        if (!['POST', 'COMMENT'].includes(normalizedType)) {
            return res.status(400).json({ error: '신고 대상 유형(POST/COMMENT)이 올바르지 않습니다.' });
        }
        if (!mongoose.Types.ObjectId.isValid(String(targetId || ''))) {
            return res.status(400).json({ error: '유효하지 않은 신고 대상 ID입니다.' });
        }
        if (!ALLOWED_REPORT_REASONS.includes(String(reason || ''))) {
            return res.status(400).json({ error: '신고 사유는 욕설/스팸/사기·피싱/개인정보/기타 중 하나여야 합니다.' });
        }

        let postId: mongoose.Types.ObjectId;
        if (normalizedType === 'POST') {
            const post = await BWCommunityPost.findById(targetId).select('_id').lean();
            if (!post) return res.status(404).json({ error: '신고 대상 게시글을 찾을 수 없습니다.' });
            postId = (post as any)._id;
        } else {
            const comment = await BWCommunityComment.findById(targetId).select('postId').lean();
            if (!comment) return res.status(404).json({ error: '신고 대상 댓글을 찾을 수 없습니다.' });
            postId = (comment as any).postId;
        }

        const existing = await BWCommunityReport.findOne({
            targetType: normalizedType,
            targetId: new mongoose.Types.ObjectId(targetId),
            reporterId: new mongoose.Types.ObjectId(reporterId)
        });
        if (existing) {
            return res.status(409).json({ error: '이미 신고 접수된 항목입니다.' });
        }

        const report = new BWCommunityReport({
            targetType: normalizedType,
            targetId: new mongoose.Types.ObjectId(targetId),
            postId,
            reporterId: new mongoose.Types.ObjectId(reporterId),
            reason: String(reason),
            detail: String(detail || '').trim().slice(0, 500)
        });
        await report.save();

        return res.status(201).json({ success: true, data: report, message: '신고가 정상적으로 접수되었습니다.' });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 마이크로 인터랙션을 위한 리액션 및 핫 스코어 실시간 정산 엔진 ([공정 K-1] JWT 인증 필수)
router.post('/reactions', verifyCommunityAuth, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const authUserId = req.communityUser!.id;
        const { type, postId, userId } = req.body;
        if (!type || !postId) return res.status(400).json({ error: 'Missing fields' });
        if (userId && String(userId) !== authUserId) {
            return res.status(403).json({ success: false, errorCode: 'USER_SPOOFING_FORBIDDEN', error: '타인 명의로 리액션을 남길 수 없습니다.' });
        }
        const pId = new mongoose.Types.ObjectId(postId);
        const uId = new mongoose.Types.ObjectId(authUserId);

        const existing = await BWCommunityReaction.findOne({ postId: pId, userId: uId });

        if (existing) {
            // 이미 누른 버튼을 다시 누르면 취소 토글 로직
            const oldType = existing.type;
            const dec: any = {};
            if (oldType === 'LIKE') dec.likeCount = -1;
            else if (oldType === 'DISLIKE') dec.dislikeCount = -1;
            else if (oldType === 'HEART') dec.heartCount = -1;
            else if (oldType === 'FUNNY') dec.funnyCount = -1;

            await BWCommunityPost.findByIdAndUpdate(pId, { $inc: dec });

            if (oldType === type) {
                // 완전히 취소된 경우 삭제 및 핫 점수 재계산
                await BWCommunityReaction.deleteOne({ _id: existing._id });
                const post = await BWCommunityPost.findById(pId);
                if (post) {
                    post.hotScore = post.likeCount * 3 + post.heartCount * 5 + post.funnyCount * 2 - post.dislikeCount * 2;
                    await post.save();
                }
                return res.json({ success: true, message: 'Reaction removed' });
            } else {
                // 다른 리액션으로 스위칭
                existing.type = type;
                await existing.save();
            }
        } else {
            // 신규 리액션
            const reaction = new BWCommunityReaction({ type, postId: pId, userId: uId });
            await reaction.save();
        }

        // 새 리액션 카운트 1 증가
        const inc: any = {};
        if (type === 'LIKE') inc.likeCount = 1;
        else if (type === 'DISLIKE') inc.dislikeCount = 1;
        else if (type === 'HEART') inc.heartCount = 1;
        else if (type === 'FUNNY') inc.funnyCount = 1;

        const updated = await BWCommunityPost.findByIdAndUpdate(pId, { $inc: inc }, { new: true });

        // 핫 알고리즘 실시간 반영 (Like*3 + Heart*5 + Funny*2 - Dislike*2)
        if (updated) {
            updated.hotScore = updated.likeCount * 3 + updated.heartCount * 5 + updated.funnyCount * 2 - updated.dislikeCount * 2;
            await updated.save();
        }

        return res.json({ success: true });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 4. 관리자 전용 로직
// ==============================================

router.post('/admin/notice', verifyCommunityAdmin, async (req, res) => {
    try {
        const { title, content, authorId } = req.body;
        const notice = new BWCommunityPost({ title, content, category: 'NOTICE', isNotice: true, authorId: new mongoose.Types.ObjectId(authorId) });
        await notice.save();
        return res.json({ success: true, data: notice });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 5. 금칙어 관리 API (관리자 전용)
// ==============================================

// 금칙어 목록 조회
router.get('/admin/banned-words', verifyCommunityAdmin, async (req, res) => {
    try {
        const words = await BWBannedWord.find({}).sort({ createdAt: -1 }).lean();
        return res.json({ success: true, data: words });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 금칙어 추가 ([공정 S-3] action: BLOCK | SHADOW, category 지원)
const ALLOWED_BANNED_CATEGORIES = ['욕설', '비방', '정치·갈등', '성적발언', '사기·스팸', '기타'];

router.post('/admin/banned-words', verifyCommunityAdmin, async (req, res) => {
    try {
        const { word, action, category } = req.body;
        if (!word || word.trim().length === 0) return res.status(400).json({ error: '금칙어를 입력해주세요.' });

        const cleanWord = word.trim();
        const existing = await BWBannedWord.findOne({ word: cleanWord });
        if (existing) return res.status(400).json({ error: '이미 등록된 금칙어입니다.' });

        const safeAction = String(action || 'BLOCK').toUpperCase() === 'SHADOW' ? 'SHADOW' : 'BLOCK';
        const safeCategory = ALLOWED_BANNED_CATEGORIES.includes(String(category || '')) ? String(category) : '기타';

        const bannedWord = new BWBannedWord({
            word: cleanWord,
            action: safeAction,
            category: safeCategory
        });
        await bannedWord.save();
        return res.status(201).json({ success: true, data: bannedWord });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 금칙어 삭제
router.delete('/admin/banned-words/:id', verifyCommunityAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 ID입니다.' });

        await BWBannedWord.findByIdAndDelete(id);
        return res.json({ success: true, message: '금칙어가 삭제되었습니다.' });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 6. 공지사항 관리 API (관리자 전용)
// ==============================================

// 공지사항 목록 조회 (10개 단위 페이징)
router.get('/admin/notices', verifyCommunityAdmin, async (req, res) => {
    try {
        const page = parseInt(req.query.page as string) || 1;
        const limit = 10;
        const skip = (page - 1) * limit;

        const totalNotices = await BWCommunityPost.countDocuments({ isNotice: true });
        const notices = await BWCommunityPost.find({ isNotice: true })
            .populate('authorId', 'nickname')
            .sort({ createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const formatted = notices.map((post: any) => ({
            id: post._id,
            title: post.title,
            content: post.content,
            category: post.category,
            views: post.views,
            likeCount: post.likeCount,
            dislikeCount: post.dislikeCount,
            heartCount: post.heartCount,
            funnyCount: post.funnyCount,
            hotScore: post.hotScore,
            isNotice: post.isNotice,
            images: post.images || [],
            createdAt: post.createdAt,
            author: post.authorId ? { id: post.authorId._id, nickname: post.authorId.nickname } : { id: null, nickname: 'Unknown' }
        }));

        return res.json({
            success: true,
            data: {
                notices: formatted,
                totalPages: Math.ceil(totalNotices / limit),
                currentPage: page,
                totalNotices
            }
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 공지사항 단일 조회
router.get('/admin/notices/:id', verifyCommunityAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 공지 ID입니다.' });

        const notice = await BWCommunityPost.findById(id).populate('authorId', 'nickname').lean() as any;
        if (!notice || !notice.isNotice) return res.status(404).json({ error: '공지사항을 찾을 수 없습니다.' });

        return res.json({
            success: true,
            data: {
                id: notice._id,
                title: notice.title,
                content: notice.content,
                category: notice.category,
                views: notice.views,
                images: notice.images || [],
                createdAt: notice.createdAt,
                author: notice.authorId ? { id: notice.authorId._id, nickname: notice.authorId.nickname } : { id: null, nickname: 'Unknown' }
            }
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 공지사항 등록
router.post('/admin/notices', verifyCommunityAdmin, async (req, res) => {
    try {
        const { title, content, images, authorId } = req.body;
        if (!title || !content || !authorId) {
            return res.status(400).json({ error: '필수 항목이 누락되었습니다.' });
        }

        // 이미지 유효성 및 안전 검사
        if (images && Array.isArray(images)) {
            if (images.length > 10) {
                return res.status(400).json({ error: '이미지는 최대 10개까지 업로드할 수 있습니다.' });
            }
            const allowedImageMimeRegex = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/;
            for (const img of images) {
                if (typeof img === 'string') {
                    // 1. 형식 안전 검사 (MIME 타입 및 Base64 헤더)
                    if (!allowedImageMimeRegex.test(img)) {
                        return res.status(400).json({ error: '허용되지 않거나 손상된 이미지 형식입니다. (PNG, JPG, JPEG, GIF, WEBP만 허용)' });
                    }
                    // 2. 용량 검사 (개당 2MB 이하)
                    const sizeInBytes = (img.length * 3) / 4;
                    if (sizeInBytes > 2 * 1024 * 1024) {
                        return res.status(400).json({ error: '개당 2MB 이하의 이미지 파일만 업로드할 수 있습니다.' });
                    }
                }
            }
        }

        const notice = new BWCommunityPost({
            title,
            content,
            category: 'NOTICE',
            isNotice: true,
            images: images || [],
            authorId: new mongoose.Types.ObjectId(authorId)
        });

        await notice.save();
        return res.status(201).json({ success: true, data: notice });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 공지사항 수정
router.put('/admin/notices/:id', verifyCommunityAdmin, async (req, res) => {
    try {
        const { id } = req.params;
        const { title, content, images } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 공지 ID입니다.' });

        const notice = await BWCommunityPost.findById(id);
        if (!notice || !notice.isNotice) return res.status(404).json({ error: '공지사항을 찾을 수 없습니다.' });

        // 이미지 유효성 및 안전 검사
        if (images && Array.isArray(images)) {
            if (images.length > 10) {
                return res.status(400).json({ error: '이미지는 최대 10개까지 업로드할 수 있습니다.' });
            }
            const allowedImageMimeRegex = /^data:image\/(png|jpeg|jpg|gif|webp);base64,/;
            for (const img of images) {
                if (typeof img === 'string') {
                    // 1. 형식 안전 검사 (MIME 타입 및 Base64 헤더)
                    if (!allowedImageMimeRegex.test(img)) {
                        return res.status(400).json({ error: '허용되지 않거나 손상된 이미지 형식입니다. (PNG, JPG, JPEG, GIF, WEBP만 허용)' });
                    }
                    // 2. 용량 검사 (개당 2MB 이하)
                    const sizeInBytes = (img.length * 3) / 4;
                    if (sizeInBytes > 2 * 1024 * 1024) {
                        return res.status(400).json({ error: '개당 2MB 이하의 이미지 파일만 업로드할 수 있습니다.' });
                    }
                }
            }
        }

        if (title) notice.title = title;
        if (content) notice.content = content;
        if (images !== undefined) notice.images = images;

        await notice.save();
        return res.json({ success: true, data: notice });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 공지사항 일괄 삭제
router.post('/admin/notices/delete-multiple', verifyCommunityAdmin, async (req, res) => {
    try {
        const { ids } = req.body;
        if (!ids || !Array.isArray(ids) || ids.length === 0) {
            return res.status(400).json({ error: '삭제할 공지 ID 목록이 유효하지 않습니다.' });
        }

        const objectIds = ids.map(id => new mongoose.Types.ObjectId(id));
        
        // 해당 공지사항들에 달린 댓글 및 리액션 함께 일괄 삭제
        await BWCommunityComment.deleteMany({ postId: { $in: objectIds } });
        await BWCommunityReaction.deleteMany({ postId: { $in: objectIds } });
        const result = await BWCommunityPost.deleteMany({ _id: { $in: objectIds }, isNotice: true });

        return res.json({ success: true, message: `${result.deletedCount}개의 공지사항이 삭제되었습니다.` });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 7. [공정 K-2] 관리자 신고 처리 & 회원 정지/해제 API
// ==============================================

// 신고 목록 조회 (관리자 전용)
router.get('/admin/reports', verifyCommunityAdmin, async (req, res) => {
    try {
        const statusFilter = String(req.query.status || '').toUpperCase();
        const query: any = {};
        if (['PENDING', 'RESOLVED', 'DISMISSED'].includes(statusFilter)) {
            query.status = statusFilter;
        }

        const reports = await BWCommunityReport.find(query)
            .populate('reporterId', 'nickname email')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();

        const enriched = await Promise.all(reports.map(async (r: any) => {
            let preview = '';
            let targetUser: any = null;
            if (r.targetType === 'POST') {
                const post = await BWCommunityPost.findById(r.targetId)
                    .populate('authorId', 'nickname email isBanned')
                    .select('title content authorId')
                    .lean() as any;
                if (post) {
                    preview = `[글] ${post.title}`;
                    if (post.authorId) {
                        targetUser = {
                            id: post.authorId._id,
                            nickname: post.authorId.nickname,
                            email: post.authorId.email,
                            isBanned: Boolean(post.authorId.isBanned)
                        };
                    }
                } else {
                    preview = '[삭제된 게시글]';
                }
            } else {
                const comment = await BWCommunityComment.findById(r.targetId)
                    .populate('userId', 'nickname email isBanned')
                    .select('content userId')
                    .lean() as any;
                if (comment) {
                    preview = `[댓글] ${String(comment.content || '').slice(0, 80)}`;
                    if (comment.userId) {
                        targetUser = {
                            id: comment.userId._id,
                            nickname: comment.userId.nickname,
                            email: comment.userId.email,
                            isBanned: Boolean(comment.userId.isBanned)
                        };
                    }
                } else {
                    preview = '[삭제된 댓글]';
                }
            }

            return {
                id: r._id,
                targetType: r.targetType,
                targetId: r.targetId,
                postId: r.postId,
                reason: r.reason,
                detail: r.detail,
                status: r.status,
                preview,
                targetUser,
                reporter: r.reporterId ? { id: r.reporterId._id, nickname: r.reporterId.nickname, email: r.reporterId.email } : null,
                createdAt: r.createdAt,
                resolvedAt: r.resolvedAt
            };
        }));

        return res.json({ success: true, data: enriched });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 신고 상태 처리 (관리자 전용: RESOLVED | DISMISSED)
router.patch('/admin/reports/:id', verifyCommunityAdmin, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const { id } = req.params;
        const nextStatus = String(req.body?.status || '').toUpperCase();
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 신고 ID입니다.' });
        if (!['PENDING', 'RESOLVED', 'DISMISSED'].includes(nextStatus)) {
            return res.status(400).json({ error: '상태 값이 올바르지 않습니다.' });
        }

        const updated = await BWCommunityReport.findByIdAndUpdate(
            id,
            {
                status: nextStatus,
                resolvedBy: req.communityUser?.id ? new mongoose.Types.ObjectId(req.communityUser.id) : null,
                resolvedAt: nextStatus === 'PENDING' ? null : new Date()
            },
            { new: true }
        );
        if (!updated) return res.status(404).json({ error: '신고 내역을 찾을 수 없습니다.' });

        return res.json({ success: true, data: updated });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 커뮤니티 회원 목록 조회 (관리자 전용)
router.get('/admin/users', verifyCommunityAdmin, async (_req, res) => {
    try {
        const users = await BWCommunityUser.find({})
            .select('email nickname role isBanned createdAt')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();
        return res.json({
            success: true,
            data: users.map((u: any) => ({
                id: u._id,
                email: u.email,
                nickname: u.nickname,
                role: u.role,
                isBanned: Boolean(u.isBanned),
                createdAt: u.createdAt
            }))
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 회원 정지(isBanned: true) / 해제 토글 API (관리자 전용)
router.post('/admin/user/ban', verifyCommunityAdmin, async (req, res) => {
    try {
        const { userId, isBanned } = req.body;
        if (!mongoose.Types.ObjectId.isValid(String(userId || ''))) {
            return res.status(400).json({ error: '유효한 회원 ID가 필요합니다.' });
        }

        const user = await BWCommunityUser.findById(userId);
        if (!user) return res.status(404).json({ error: '회원을 찾을 수 없습니다.' });
        if (user.role === 'ADMIN') {
            return res.status(403).json({ error: '관리자 계정은 정지할 수 없습니다.' });
        }

        user.isBanned = typeof isBanned === 'boolean' ? isBanned : !user.isBanned;
        await user.save();

        return res.json({
            success: true,
            data: { id: user._id, email: user.email, nickname: user.nickname, isBanned: user.isBanned },
            message: user.isBanned ? '회원이 정지되었습니다.' : '회원 정지가 해제되었습니다.'
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// ==============================================
// 8. [공정 S-3] 관리자 통합 센터 전용 전체 게시글 · 섀도우 격리 관리 API
// ==============================================

// 관리자용 전체 게시글 조회 (카테고리·검색·공개상태·정렬·댓글수·감지키워드 포함)
router.get('/admin/posts', verifyCommunityAdmin, async (req, res) => {
    try {
        const page = Math.max(1, parseInt(req.query.page as string) || 1);
        const limit = Math.min(50, Math.max(1, parseInt(req.query.limit as string) || 20));
        const skip = (page - 1) * limit;
        const category = String(req.query.category || '').toUpperCase();
        const visibility = String(req.query.visibility || '').toUpperCase();
        const searchQuery = String(req.query.q || '').trim();
        const sortParam = String(req.query.sort || 'latest').toLowerCase();

        const conditions: any[] = [];
        if (category && category !== 'ALL') {
            if (category === 'NOTICE') conditions.push({ isNotice: true });
            else conditions.push({ category });
        }
        if (visibility && visibility !== 'ALL') {
            if (visibility === 'PUBLIC') {
                conditions.push({
                    $or: [
                        { visibility: { $in: ['PUBLIC', null] } },
                        { visibility: { $exists: false } }
                    ]
                });
            } else if (['SHADOW_HIDDEN', 'DELETED'].includes(visibility)) {
                conditions.push({ visibility });
            }
        }
        if (searchQuery) {
            const escaped = searchQuery.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
            conditions.push({
                $or: [
                    { title: { $regex: escaped, $options: 'i' } },
                    { content: { $regex: escaped, $options: 'i' } }
                ]
            });
        }

        const query = conditions.length > 0 ? { $and: conditions } : {};
        let sortSpec: Record<string, 1 | -1> = { createdAt: -1 };
        if (sortParam === 'hot') sortSpec = { hotScore: -1, createdAt: -1 };
        else if (sortParam === 'views') sortSpec = { views: -1, createdAt: -1 };
        else if (sortParam === 'likes') sortSpec = { likeCount: -1, createdAt: -1 };

        const [total, posts] = await Promise.all([
            BWCommunityPost.countDocuments(query),
            BWCommunityPost.find(query)
                .populate('authorId', 'nickname email isBanned')
                .sort(sortSpec)
                .skip(skip)
                .limit(limit)
                .lean()
        ]);

        const postIds = posts.map((p: any) => p._id);
        const commentCountsAgg = postIds.length > 0
            ? await BWCommunityComment.aggregate([
                { $match: { postId: { $in: postIds } } },
                { $group: { _id: '$postId', count: { $sum: 1 } } }
            ])
            : [];
        const commentCountMap = new Map<string, number>();
        commentCountsAgg.forEach((row: any) => commentCountMap.set(String(row._id), Number(row.count || 0)));

        return res.json({
            success: true,
            data: {
                posts: posts.map((p: any) => ({
                    id: p._id,
                    title: p.title,
                    content: p.content,
                    category: p.category,
                    isNotice: Boolean(p.isNotice),
                    views: p.views || 0,
                    likeCount: p.likeCount || 0,
                    dislikeCount: p.dislikeCount || 0,
                    heartCount: p.heartCount || 0,
                    funnyCount: p.funnyCount || 0,
                    hotScore: p.hotScore || 0,
                    commentCount: commentCountMap.get(String(p._id)) || 0,
                    visibility: p.visibility || 'PUBLIC',
                    flaggedKeywords: p.flaggedKeywords || [],
                    moderatedAt: p.moderatedAt || null,
                    createdAt: p.createdAt,
                    author: p.authorId
                        ? {
                            id: p.authorId._id,
                            nickname: p.authorId.nickname,
                            email: p.authorId.email,
                            isBanned: Boolean(p.authorId.isBanned)
                        }
                        : null
                })),
                pagination: {
                    total,
                    page,
                    limit,
                    totalPages: Math.ceil(total / limit) || 1
                }
            }
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 관리자용 섀도우 격리 댓글 목록 조회
router.get('/admin/comments', verifyCommunityAdmin, async (req, res) => {
    try {
        const visibility = String(req.query.visibility || 'SHADOW_HIDDEN').toUpperCase();
        const query: any = visibility === 'ALL'
            ? {}
            : visibility === 'PUBLIC'
                ? { $or: [{ visibility: { $in: ['PUBLIC', null] } }, { visibility: { $exists: false } }] }
                : { visibility };

        const comments = await BWCommunityComment.find(query)
            .populate('userId', 'nickname email isBanned')
            .populate('postId', 'title category')
            .sort({ createdAt: -1 })
            .limit(100)
            .lean();

        return res.json({
            success: true,
            data: comments.map((c: any) => ({
                id: c._id,
                content: c.content,
                visibility: c.visibility || 'PUBLIC',
                flaggedKeywords: c.flaggedKeywords || [],
                createdAt: c.createdAt,
                post: c.postId ? { id: c.postId._id, title: c.postId.title, category: c.postId.category } : null,
                user: c.userId
                    ? { id: c.userId._id, nickname: c.userId.nickname, email: c.userId.email, isBanned: Boolean(c.userId.isBanned) }
                    : null
            }))
        });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 관리자용 게시글 공개상태 변경 (PUBLIC 복원 / SHADOW_HIDDEN 격리 / DELETED 삭제)
router.patch('/admin/posts/:id/visibility', verifyCommunityAdmin, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const { id } = req.params;
        const nextVisibility = String(req.body?.visibility || '').toUpperCase();
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 게시글 ID입니다.' });
        if (!['PUBLIC', 'SHADOW_HIDDEN', 'DELETED'].includes(nextVisibility)) {
            return res.status(400).json({ error: 'visibility 값은 PUBLIC | SHADOW_HIDDEN | DELETED 중 하나여야 합니다.' });
        }

        const updated = await BWCommunityPost.findByIdAndUpdate(
            id,
            {
                visibility: nextVisibility,
                moderatedAt: new Date(),
                moderatedBy: req.communityUser?.id ? new mongoose.Types.ObjectId(req.communityUser.id) : null
            },
            { new: true }
        );
        if (!updated) return res.status(404).json({ error: '게시글을 찾을 수 없습니다.' });

        return res.json({ success: true, data: updated });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

// 관리자용 댓글 공개상태 변경 (PUBLIC 복원 / SHADOW_HIDDEN 격리 / DELETED 삭제)
router.patch('/admin/comments/:id/visibility', verifyCommunityAdmin, async (req: CommunityAuthenticatedRequest, res) => {
    try {
        const { id } = req.params;
        const nextVisibility = String(req.body?.visibility || '').toUpperCase();
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: '유효하지 않은 댓글 ID입니다.' });
        if (!['PUBLIC', 'SHADOW_HIDDEN', 'DELETED'].includes(nextVisibility)) {
            return res.status(400).json({ error: 'visibility 값은 PUBLIC | SHADOW_HIDDEN | DELETED 중 하나여야 합니다.' });
        }

        const updated = await BWCommunityComment.findByIdAndUpdate(
            id,
            {
                visibility: nextVisibility,
                moderatedAt: new Date(),
                moderatedBy: req.communityUser?.id ? new mongoose.Types.ObjectId(req.communityUser.id) : null
            },
            { new: true }
        );
        if (!updated) return res.status(404).json({ error: '댓글을 찾을 수 없습니다.' });

        return res.json({ success: true, data: updated });
    } catch (err: any) {
        return res.status(500).json({ error: err.message });
    }
});

export default router;
