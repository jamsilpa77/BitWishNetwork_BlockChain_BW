import express from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import mongoose from 'mongoose';
import { BWCommunityUser, BWCommunityPost, BWCommunityComment, BWCommunityReaction, BWBannedWord } from '../models/bwCommunityModels';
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

// 게시글 목록 페이징 및 필터링 조회
router.get('/posts', async (req, res) => {
    try {
        const page = parseInt(req.query.page as string) || 1;
        const category = req.query.category as string;
        const limit = 20;
        const skip = (page - 1) * limit;

        const query: any = {};
        if (category) {
            if (category === 'NOTICE') query.isNotice = true;
            else query.category = category.toUpperCase();
        }

        const totalPosts = await BWCommunityPost.countDocuments(query);
        const totalPages = Math.ceil(totalPosts / limit) || 1;

        // 핫 스코어 및 최신순 정렬
        const posts = await BWCommunityPost.find(query)
            .populate('authorId', 'nickname')
            .sort({ isNotice: -1, hotScore: -1, createdAt: -1 })
            .skip(skip)
            .limit(limit)
            .lean();

        const viewer = parseOptionalCommunityUser(req);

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
// 금칙어 필터링 미들웨어 (게시글/댓글 작성 시점에만 적용)
// ==============================================
const checkBannedWords = async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    try {
        const bannedWords = await BWBannedWord.find({}).lean();
        if (bannedWords.length === 0) return next();

        // 금칙어 정규식 패턴 생성 (대소문자 무시)
        const pattern = new RegExp(
            bannedWords.map((bw: any) => bw.word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'),
            'gi'
        );

        const textToCheck = `${req.body.title || ''} ${req.body.content || ''}`;
        const found = textToCheck.match(pattern);

        if (found) {
            return res.status(400).json({
                success: false,
                error: '금칙어가 포함되어 있습니다.',
                bannedWordsFound: [...new Set(found.map((w: string) => w.toLowerCase()))]
            });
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

        const post = new BWCommunityPost({
            title,
            content,
            category: category.toUpperCase(),
            images: images || [],
            authorId: new mongoose.Types.ObjectId(authUserId)
        });
        await post.save();

        return res.status(201).json({ success: true, data: post });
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

        const isAnonymousPost = String(post.category || '').toUpperCase() === 'ANONYMOUS';

        const comments = await BWCommunityComment.find({ postId: id })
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

        const comment = new BWCommunityComment({
            content,
            postId: new mongoose.Types.ObjectId(postId),
            userId: new mongoose.Types.ObjectId(authUserId),
            parentId: parentId ? new mongoose.Types.ObjectId(parentId) : null
        });
        await comment.save();
        return res.json({ success: true, data: comment });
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

// 금칙어 추가
router.post('/admin/banned-words', verifyCommunityAdmin, async (req, res) => {
    try {
        const { word } = req.body;
        if (!word || word.trim().length === 0) return res.status(400).json({ error: '금칙어를 입력해주세요.' });

        const existing = await BWBannedWord.findOne({ word: word.trim() });
        if (existing) return res.status(400).json({ error: '이미 등록된 금칙어입니다.' });

        const bannedWord = new BWBannedWord({ word: word.trim() });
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

export default router;
