import React, { useState, useEffect, useCallback } from 'react';

interface CommunityAdminPanelProps {
    token: string | null;
    communityUser: any;
    noticeAndBannedSlot: React.ReactNode;
}

type SubTabKey = 'posts' | 'shadow' | 'reports' | 'users' | 'noticeAndBanned';

const CATEGORY_OPTIONS = [
    { id: 'ALL', label: '전체' },
    { id: 'NOTICE', label: '공지' },
    { id: 'HUMOR', label: '유머' },
    { id: 'INFO', label: '정보' },
    { id: 'FREE', label: '자유' },
    { id: 'QUESTION', label: '질문' },
    { id: 'GAME', label: '게임' },
    { id: 'ANONYMOUS', label: '익명' }
];

const VISIBILITY_OPTIONS = [
    { id: 'ALL', label: '전체 상태' },
    { id: 'PUBLIC', label: '공개' },
    { id: 'SHADOW_HIDDEN', label: '섀도우 격리' },
    { id: 'DELETED', label: '삭제됨' }
];

const renderVisibilityBadge = (visibility: string) => {
    const v = String(visibility || 'PUBLIC').toUpperCase();
    if (v === 'SHADOW_HIDDEN') {
        return (
            <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' }}>
                🛡️ 섀도우격리
            </span>
        );
    }
    if (v === 'DELETED') {
        return (
            <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, background: '#fee2e2', color: '#991b1b', border: '1px solid #fca5a5' }}>
                🗑️ 삭제됨
            </span>
        );
    }
    return (
        <span style={{ padding: '3px 8px', borderRadius: '6px', fontSize: '11px', fontWeight: 700, background: '#dcfce7', color: '#166534', border: '1px solid #86efac' }}>
            공개
        </span>
    );
};

const CommunityAdminPanel: React.FC<CommunityAdminPanelProps> = ({
    token,
    communityUser,
    noticeAndBannedSlot
}) => {
    const [activeSubTab, setActiveSubTab] = useState<SubTabKey>('posts');

    // 1. 전체 게시글 관리 상태
    const [posts, setPosts] = useState<any[]>([]);
    const [postPage, setPostPage] = useState<number>(1);
    const [postTotalPages, setPostTotalPages] = useState<number>(1);
    const [postTotal, setPostTotal] = useState<number>(0);
    const [postCategory, setPostCategory] = useState<string>('ALL');
    const [postVisibility, setPostVisibility] = useState<string>('ALL');
    const [postSort, setPostSort] = useState<string>('latest');
    const [postSearchInput, setPostSearchInput] = useState<string>('');
    const [postSearchQuery, setPostSearchQuery] = useState<string>('');
    const [postsLoading, setPostsLoading] = useState<boolean>(false);

    // 2. 자동 격리(섀도우 밴) 검토 상태
    const [shadowPosts, setShadowPosts] = useState<any[]>([]);
    const [shadowComments, setShadowComments] = useState<any[]>([]);
    const [shadowLoading, setShadowLoading] = useState<boolean>(false);

    // 3. 신고 내역 관리 상태
    const [reports, setReports] = useState<any[]>([]);
    const [reportsLoading, setReportsLoading] = useState<boolean>(false);

    // 4. 회원 정지 관리 상태
    const [users, setUsers] = useState<any[]>([]);
    const [usersLoading, setUsersLoading] = useState<boolean>(false);

    const authHeaders = useCallback((): HeadersInit => ({
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {})
    }), [token]);

    // 전체 게시글 조회
    const fetchAdminPosts = useCallback(async () => {
        if (!token) return;
        setPostsLoading(true);
        try {
            const params = new URLSearchParams({
                category: postCategory,
                visibility: postVisibility,
                sort: postSort,
                page: String(postPage),
                limit: '20'
            });
            if (postSearchQuery.trim()) params.set('q', postSearchQuery.trim());
            const res = await fetch(`/api/community/admin/posts?${params.toString()}`, {
                headers: authHeaders()
            });
            const json = await res.json();
            if (json.success && json.data) {
                setPosts(json.data.posts || []);
                setPostTotal(json.data.pagination?.total || 0);
                setPostTotalPages(json.data.pagination?.totalPages || 1);
            }
        } catch (err) {
            console.error('[CommunityAdminPanel] 게시글 조회 실패:', err);
        } finally {
            setPostsLoading(false);
        }
    }, [token, postCategory, postVisibility, postSort, postPage, postSearchQuery, authHeaders]);

    // 섀도우 격리 글/댓글 조회
    const fetchShadowQueue = useCallback(async () => {
        if (!token) return;
        setShadowLoading(true);
        try {
            const [pRes, cRes] = await Promise.all([
                fetch('/api/community/admin/posts?visibility=SHADOW_HIDDEN&limit=50', { headers: authHeaders() }),
                fetch('/api/community/admin/comments?visibility=SHADOW_HIDDEN', { headers: authHeaders() })
            ]);
            const [pJson, cJson] = await Promise.all([pRes.json(), cRes.json()]);
            if (pJson.success && pJson.data) setShadowPosts(pJson.data.posts || []);
            if (cJson.success && Array.isArray(cJson.data)) setShadowComments(cJson.data);
        } catch (err) {
            console.error('[CommunityAdminPanel] 자동 격리 목록 조회 실패:', err);
        } finally {
            setShadowLoading(false);
        }
    }, [token, authHeaders]);

    // 신고 목록 조회
    const fetchReports = useCallback(async () => {
        if (!token) return;
        setReportsLoading(true);
        try {
            const res = await fetch('/api/community/admin/reports', { headers: authHeaders() });
            const json = await res.json();
            if (json.success && Array.isArray(json.data)) setReports(json.data);
        } catch (err) {
            console.error('[CommunityAdminPanel] 신고 내역 조회 실패:', err);
        } finally {
            setReportsLoading(false);
        }
    }, [token, authHeaders]);

    // 회원 목록 조회
    const fetchUsers = useCallback(async () => {
        if (!token) return;
        setUsersLoading(true);
        try {
            const res = await fetch('/api/community/admin/users', { headers: authHeaders() });
            const json = await res.json();
            if (json.success && Array.isArray(json.data)) setUsers(json.data);
        } catch (err) {
            console.error('[CommunityAdminPanel] 회원 목록 조회 실패:', err);
        } finally {
            setUsersLoading(false);
        }
    }, [token, authHeaders]);

    useEffect(() => {
        if (!token) return;
        if (activeSubTab === 'posts') fetchAdminPosts();
        else if (activeSubTab === 'shadow') fetchShadowQueue();
        else if (activeSubTab === 'reports') fetchReports();
        else if (activeSubTab === 'users') fetchUsers();
    }, [activeSubTab, token, fetchAdminPosts, fetchShadowQueue, fetchReports, fetchUsers]);

    // 게시글 공개상태 변경
    const handlePostVisibility = async (postId: string, visibility: 'PUBLIC' | 'SHADOW_HIDDEN' | 'DELETED') => {
        const labels = { PUBLIC: '공개 복원', SHADOW_HIDDEN: '섀도우 숨김', DELETED: '삭제' };
        if (!window.confirm(`이 게시글을 [${labels[visibility]}] 처리하시겠습니까?`)) return;
        try {
            const res = await fetch(`/api/community/admin/posts/${postId}/visibility`, {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ visibility })
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.error || '상태 변경 실패');
                return;
            }
            if (activeSubTab === 'posts') fetchAdminPosts();
            if (activeSubTab === 'shadow') fetchShadowQueue();
        } catch {
            alert('서버 통신 오류');
        }
    };

    // 댓글 공개상태 변경
    const handleCommentVisibility = async (commentId: string, visibility: 'PUBLIC' | 'SHADOW_HIDDEN' | 'DELETED') => {
        const labels = { PUBLIC: '공개 복원', SHADOW_HIDDEN: '섀도우 숨김', DELETED: '삭제' };
        if (!window.confirm(`이 댓글을 [${labels[visibility]}] 처리하시겠습니까?`)) return;
        try {
            const res = await fetch(`/api/community/admin/comments/${commentId}/visibility`, {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ visibility })
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.error || '댓글 상태 변경 실패');
                return;
            }
            fetchShadowQueue();
        } catch {
            alert('서버 통신 오류');
        }
    };

    // 신고 상태 처리
    const handleResolveReport = async (reportId: string, status: 'RESOLVED' | 'DISMISSED') => {
        try {
            const res = await fetch(`/api/community/admin/reports/${reportId}`, {
                method: 'PATCH',
                headers: authHeaders(),
                body: JSON.stringify({ status })
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.error || '신고 처리 실패');
                return;
            }
            fetchReports();
        } catch {
            alert('서버 통신 오류');
        }
    };

    // 회원 정지 / 해제 토글
    const handleToggleBan = async (userId: string, nextBanned: boolean) => {
        const msg = nextBanned
            ? '이 회원을 커뮤니티에서 정지하시겠습니까?'
            : '이 회원의 정지를 해제하시겠습니까?';
        if (!window.confirm(msg)) return;
        try {
            const res = await fetch('/api/community/admin/user/ban', {
                method: 'POST',
                headers: authHeaders(),
                body: JSON.stringify({ userId, isBanned: nextBanned })
            });
            const json = await res.json();
            if (!res.ok || !json.success) {
                alert(json.error || '회원 정지 처리 실패');
                return;
            }
            alert(json.message || '처리되었습니다.');
            if (activeSubTab === 'users') fetchUsers();
            if (activeSubTab === 'reports') fetchReports();
            if (activeSubTab === 'shadow') fetchShadowQueue();
        } catch {
            alert('서버 통신 오류');
        }
    };

    const subTabBtnStyle = (key: SubTabKey): React.CSSProperties => ({
        padding: '10px 16px',
        borderRadius: '10px',
        border: activeSubTab === key ? '1px solid #2563eb' : '1px solid #cbd5e1',
        background: activeSubTab === key ? '#2563eb' : '#f8fafc',
        color: activeSubTab === key ? '#ffffff' : '#334155',
        fontWeight: 700,
        fontSize: '13px',
        cursor: 'pointer'
    });

    return (
        <div className="admin-panel animate-fade-in">
            <h2>💬 BW 커뮤니티 통합 관리도구</h2>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '8px' }}>
                <span style={{ fontSize: '13px', color: '#475569' }}>
                    접속 계정: <strong>{communityUser?.nickname} ({communityUser?.email})</strong>
                </span>
                <span style={{ fontSize: '12px', color: '#64748b' }}>
                    전체 게시글 · 자동 격리(섀도우 밴) · 신고 · 회원 정지 · 공지/금칙어 통합 제어
                </span>
            </div>

            {/* 5개 하위 탭 바 */}
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginBottom: '20px', borderBottom: '1px solid #e2e8f0', paddingBottom: '14px' }}>
                <button type="button" style={subTabBtnStyle('posts')} onClick={() => setActiveSubTab('posts')}>
                    📋 전체 게시글 관리
                </button>
                <button type="button" style={subTabBtnStyle('shadow')} onClick={() => setActiveSubTab('shadow')}>
                    🛡️ 자동 격리(섀도우 밴) 검토
                </button>
                <button type="button" style={subTabBtnStyle('reports')} onClick={() => setActiveSubTab('reports')}>
                    🚨 신고 내역 관리
                </button>
                <button type="button" style={subTabBtnStyle('users')} onClick={() => setActiveSubTab('users')}>
                    👥 회원 정지 관리
                </button>
                <button type="button" style={subTabBtnStyle('noticeAndBanned')} onClick={() => setActiveSubTab('noticeAndBanned')}>
                    📢 공지사항 & 🚫 금칙어 관리
                </button>
            </div>

            {/* ── 탭 1: 전체 게시글 관리 ── */}
            {activeSubTab === 'posts' && (
                <div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '14px' }}>
                        {CATEGORY_OPTIONS.map((c) => (
                            <button
                                key={c.id}
                                type="button"
                                onClick={() => { setPostCategory(c.id); setPostPage(1); }}
                                style={{
                                    padding: '6px 12px',
                                    borderRadius: '16px',
                                    fontSize: '12px',
                                    fontWeight: 600,
                                    border: postCategory === c.id ? '1px solid #2563eb' : '1px solid #cbd5e1',
                                    background: postCategory === c.id ? '#dbeafe' : '#ffffff',
                                    color: postCategory === c.id ? '#1d4ed8' : '#475569',
                                    cursor: 'pointer'
                                }}
                            >
                                {c.label}
                            </button>
                        ))}
                    </div>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginBottom: '16px' }}>
                        <select
                            value={postVisibility}
                            onChange={(e) => { setPostVisibility(e.target.value); setPostPage(1); }}
                            className="admin-input"
                            style={{ width: 'auto' }}
                        >
                            {VISIBILITY_OPTIONS.map((v) => <option key={v.id} value={v.id}>{v.label}</option>)}
                        </select>
                        <select
                            value={postSort}
                            onChange={(e) => { setPostSort(e.target.value); setPostPage(1); }}
                            className="admin-input"
                            style={{ width: 'auto' }}
                        >
                            <option value="latest">최신순</option>
                            <option value="hot">인기순</option>
                            <option value="views">조회수순</option>
                            <option value="likes">좋아요순</option>
                        </select>
                        <form
                            onSubmit={(e) => { e.preventDefault(); setPostSearchQuery(postSearchInput.trim()); setPostPage(1); }}
                            style={{ display: 'flex', gap: '6px', flex: '1 1 260px' }}
                        >
                            <input
                                type="text"
                                value={postSearchInput}
                                onChange={(e) => setPostSearchInput(e.target.value)}
                                placeholder="제목·내용 검색..."
                                className="admin-input"
                                style={{ flex: 1 }}
                            />
                            <button type="submit" className="admin-button primary" style={{ padding: '8px 14px', fontSize: '12px' }}>검색</button>
                            <button type="button" onClick={fetchAdminPosts} className="admin-button secondary" style={{ padding: '8px 12px', fontSize: '12px' }}>🔄</button>
                        </form>
                        <span style={{ fontSize: '12px', color: '#64748b' }}>총 {postTotal}건</span>
                    </div>

                    {postsLoading ? (
                        <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>게시글을 불러오는 중...</div>
                    ) : posts.length === 0 ? (
                        <div style={{ padding: '40px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', color: '#64748b' }}>
                            조건에 맞는 게시글이 없습니다.
                        </div>
                    ) : (
                        <div style={{ overflowX: 'auto' }}>
                            <table className="admin-system-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
                                <thead>
                                    <tr style={{ background: '#f1f5f9' }}>
                                        <th style={{ padding: '10px', textAlign: 'left' }}>분류 / 제목</th>
                                        <th style={{ padding: '10px', textAlign: 'left' }}>작성자</th>
                                        <th style={{ padding: '10px', textAlign: 'center' }}>반응 / 조회 / 댓글</th>
                                        <th style={{ padding: '10px', textAlign: 'center' }}>상태</th>
                                        <th style={{ padding: '10px', textAlign: 'center' }}>관리</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {posts.map((p) => (
                                        <tr key={p.id} style={{ borderBottom: '1px solid #e2e8f0' }}>
                                            <td style={{ padding: '10px' }}>
                                                <div style={{ fontWeight: 700, color: '#0f172a' }}>
                                                    <span style={{ color: '#2563eb', marginRight: '6px' }}>[{p.category}]</span>
                                                    {p.title}
                                                </div>
                                                {Array.isArray(p.flaggedKeywords) && p.flaggedKeywords.length > 0 && (
                                                    <div style={{ marginTop: '4px', display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                                        {p.flaggedKeywords.map((kw: string) => (
                                                            <span key={kw} style={{ fontSize: '11px', background: '#fee2e2', color: '#991b1b', padding: '1px 6px', borderRadius: '10px', fontWeight: 600 }}>
                                                                감지: {kw}
                                                            </span>
                                                        ))}
                                                    </div>
                                                )}
                                                <div style={{ fontSize: '11px', color: '#64748b', marginTop: '2px' }}>
                                                    {new Date(p.createdAt).toLocaleString('ko-KR')}
                                                </div>
                                            </td>
                                            <td style={{ padding: '10px', fontSize: '12px' }}>
                                                {p.author ? `${p.author.nickname} (${p.author.email})` : '알 수 없음'}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'center', fontSize: '12px', whiteSpace: 'nowrap' }}>
                                                👍 {p.likeCount} · ❤️ {p.heartCount} · 😂 {p.funnyCount} · 👎 {p.dislikeCount} · 👁️ {p.views} · 💬 {p.commentCount}
                                            </td>
                                            <td style={{ padding: '10px', textAlign: 'center' }}>{renderVisibilityBadge(p.visibility)}</td>
                                            <td style={{ padding: '10px', textAlign: 'center', whiteSpace: 'nowrap' }}>
                                                {p.visibility !== 'PUBLIC' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handlePostVisibility(p.id, 'PUBLIC')}
                                                        className="admin-button primary"
                                                        style={{ padding: '4px 8px', fontSize: '11px', marginRight: '4px' }}
                                                    >
                                                        공개 복원
                                                    </button>
                                                )}
                                                {p.visibility !== 'SHADOW_HIDDEN' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handlePostVisibility(p.id, 'SHADOW_HIDDEN')}
                                                        className="admin-button secondary"
                                                        style={{ padding: '4px 8px', fontSize: '11px', marginRight: '4px' }}
                                                    >
                                                        숨김
                                                    </button>
                                                )}
                                                {p.visibility !== 'DELETED' && (
                                                    <button
                                                        type="button"
                                                        onClick={() => handlePostVisibility(p.id, 'DELETED')}
                                                        className="admin-button danger"
                                                        style={{ padding: '4px 8px', fontSize: '11px' }}
                                                    >
                                                        삭제
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}

                    <div style={{ display: 'flex', justifyContent: 'center', alignItems: 'center', gap: '12px', marginTop: '16px' }}>
                        <button type="button" disabled={postPage <= 1} onClick={() => setPostPage((prev) => Math.max(1, prev - 1))} className="admin-button secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>이전</button>
                        <span style={{ fontSize: '13px' }}>{postPage} / {postTotalPages}</span>
                        <button type="button" disabled={postPage >= postTotalPages} onClick={() => setPostPage((prev) => Math.min(postTotalPages, prev + 1))} className="admin-button secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>다음</button>
                    </div>
                </div>
            )}

            {/* ── 탭 2: 자동 격리(섀도우 밴) 검토 ── */}
            {activeSubTab === 'shadow' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <p style={{ margin: 0, fontSize: '13px', color: '#475569' }}>
                            금칙어(<strong>SHADOW</strong>)가 감지되어 <strong>작성자 본인에게만 보이고 타인에게는 숨겨진</strong> 글과 댓글입니다.
                        </p>
                        <button type="button" onClick={fetchShadowQueue} className="admin-button secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>🔄 새로고침</button>
                    </div>

                    {shadowLoading ? (
                        <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>격리 목록 조회 중...</div>
                    ) : (
                        <>
                            <div className="admin-system-card">
                                <h3>📝 섀도우 격리 게시글 ({shadowPosts.length}건)</h3>
                                {shadowPosts.length === 0 ? (
                                    <div style={{ padding: '20px', color: '#64748b', fontSize: '13px' }}>격리된 게시글이 없습니다.</div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        {shadowPosts.map((p) => (
                                            <div key={p.id} style={{ padding: '14px', borderRadius: '10px', border: '1px solid #fcd34d', background: '#fffbeb', display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontWeight: 700, fontSize: '14px' }}>
                                                        [{p.category}] {p.title}
                                                    </div>
                                                    <div style={{ fontSize: '12px', color: '#475569', margin: '4px 0' }}>{String(p.content || '').slice(0, 140)}</div>
                                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                                        {(p.flaggedKeywords || []).map((kw: string) => (
                                                            <span key={kw} style={{ fontSize: '11px', background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                                                                🚫 {kw}
                                                            </span>
                                                        ))}
                                                        <span style={{ fontSize: '11px', color: '#64748b' }}>
                                                            작성자: {p.author ? `${p.author.nickname} (${p.author.isBanned ? '정지됨' : '정상'})` : '알수없음'}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <button type="button" onClick={() => handlePostVisibility(p.id, 'PUBLIC')} className="admin-button primary" style={{ padding: '6px 10px', fontSize: '12px' }}>공개 복원</button>
                                                    <button type="button" onClick={() => handlePostVisibility(p.id, 'DELETED')} className="admin-button danger" style={{ padding: '6px 10px', fontSize: '12px' }}>영구 삭제</button>
                                                    {p.author?.id && (
                                                        <button type="button" onClick={() => handleToggleBan(String(p.author.id), !p.author.isBanned)} className="admin-button secondary" style={{ padding: '6px 10px', fontSize: '12px' }}>
                                                            {p.author.isBanned ? '정지 해제' : '작성자 정지'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <div className="admin-system-card">
                                <h3>💬 섀도우 격리 댓글 ({shadowComments.length}건)</h3>
                                {shadowComments.length === 0 ? (
                                    <div style={{ padding: '20px', color: '#64748b', fontSize: '13px' }}>격리된 댓글이 없습니다.</div>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                                        {shadowComments.map((c) => (
                                            <div key={c.id} style={{ padding: '14px', borderRadius: '10px', border: '1px solid #fcd34d', background: '#fffbeb', display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ fontWeight: 600, fontSize: '13px' }}>{c.content}</div>
                                                    <div style={{ fontSize: '11px', color: '#64748b', margin: '4px 0' }}>
                                                        원본 글: {c.post ? `[${c.post.category}] ${c.post.title}` : '삭제됨'}
                                                    </div>
                                                    <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap', alignItems: 'center' }}>
                                                        {(c.flaggedKeywords || []).map((kw: string) => (
                                                            <span key={kw} style={{ fontSize: '11px', background: '#fee2e2', color: '#991b1b', padding: '2px 8px', borderRadius: '12px', fontWeight: 700 }}>
                                                                🚫 {kw}
                                                            </span>
                                                        ))}
                                                        <span style={{ fontSize: '11px', color: '#64748b' }}>
                                                            작성자: {c.user ? `${c.user.nickname} (${c.user.isBanned ? '정지됨' : '정상'})` : '알수없음'}
                                                        </span>
                                                    </div>
                                                </div>
                                                <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                                    <button type="button" onClick={() => handleCommentVisibility(c.id, 'PUBLIC')} className="admin-button primary" style={{ padding: '6px 10px', fontSize: '12px' }}>공개 복원</button>
                                                    <button type="button" onClick={() => handleCommentVisibility(c.id, 'DELETED')} className="admin-button danger" style={{ padding: '6px 10px', fontSize: '12px' }}>영구 삭제</button>
                                                    {c.user?.id && (
                                                        <button type="button" onClick={() => handleToggleBan(String(c.user.id), !c.user.isBanned)} className="admin-button secondary" style={{ padding: '6px 10px', fontSize: '12px' }}>
                                                            {c.user.isBanned ? '정지 해제' : '작성자 정지'}
                                                        </button>
                                                    )}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </>
                    )}
                </div>
            )}

            {/* ── 탭 3: 신고 내역 관리 ── */}
            {activeSubTab === 'reports' && (
                <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <h3 style={{ margin: 0 }}>🚨 접수된 신고 내역 ({reports.length}건)</h3>
                        <button type="button" onClick={fetchReports} className="admin-button secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>🔄 새로고침</button>
                    </div>
                    {reportsLoading ? (
                        <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>신고 목록 조회 중...</div>
                    ) : reports.length === 0 ? (
                        <div style={{ padding: '40px', textAlign: 'center', background: '#f8fafc', borderRadius: '12px', color: '#64748b' }}>접수된 신고가 없습니다.</div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                            {reports.map((r) => (
                                <div key={r.id} style={{ padding: '16px', borderRadius: '12px', border: '1px solid #e2e8f0', background: '#ffffff', display: 'flex', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
                                    <div style={{ flex: 1 }}>
                                        <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginBottom: '4px' }}>
                                            <span style={{ fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '6px', background: r.status === 'PENDING' ? '#fef3c7' : r.status === 'RESOLVED' ? '#dcfce7' : '#e2e8f0', color: r.status === 'PENDING' ? '#92400e' : r.status === 'RESOLVED' ? '#166534' : '#475569' }}>
                                                {r.status}
                                            </span>
                                            <strong style={{ color: '#dc2626' }}>[{r.reason}]</strong>
                                            <span style={{ fontWeight: 600 }}>{r.preview}</span>
                                        </div>
                                        {r.detail && <div style={{ fontSize: '12px', color: '#475569', marginBottom: '4px' }}>상세: {r.detail}</div>}
                                        <div style={{ fontSize: '12px', color: '#64748b' }}>
                                            신고자: {r.reporter?.nickname || '알수없음'} | 대상 회원: {r.targetUser ? `${r.targetUser.nickname} (${r.targetUser.isBanned ? '정지됨' : '정상'})` : '삭제됨'}
                                        </div>
                                    </div>
                                    <div style={{ display: 'flex', gap: '6px', alignItems: 'center', flexWrap: 'wrap' }}>
                                        {r.status === 'PENDING' && (
                                            <>
                                                <button type="button" onClick={() => handleResolveReport(r.id, 'RESOLVED')} className="admin-button primary" style={{ padding: '6px 10px', fontSize: '12px' }}>처리완료</button>
                                                <button type="button" onClick={() => handleResolveReport(r.id, 'DISMISSED')} className="admin-button secondary" style={{ padding: '6px 10px', fontSize: '12px' }}>기각</button>
                                            </>
                                        )}
                                        {r.targetUser && (
                                            <button type="button" onClick={() => handleToggleBan(String(r.targetUser.id), !r.targetUser.isBanned)} className="admin-button danger" style={{ padding: '6px 10px', fontSize: '12px' }}>
                                                {r.targetUser.isBanned ? '정지 해제' : '회원 정지'}
                                            </button>
                                        )}
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── 탭 4: 회원 정지 관리 ── */}
            {activeSubTab === 'users' && (
                <div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px' }}>
                        <h3 style={{ margin: 0 }}>👥 커뮤니티 회원 목록 ({users.length}명)</h3>
                        <button type="button" onClick={fetchUsers} className="admin-button secondary" style={{ padding: '6px 12px', fontSize: '12px' }}>🔄 새로고침</button>
                    </div>
                    {usersLoading ? (
                        <div style={{ padding: '30px', textAlign: 'center', color: '#64748b' }}>회원 목록 조회 중...</div>
                    ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {users.map((u) => (
                                <div key={u.id} style={{ padding: '14px 16px', borderRadius: '10px', border: '1px solid #e2e8f0', background: '#ffffff', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px' }}>
                                    <div>
                                        <strong style={{ marginRight: '8px' }}>{u.nickname}</strong>
                                        <span style={{ fontSize: '12px', color: '#64748b', marginRight: '8px' }}>{u.email}</span>
                                        {u.role === 'ADMIN' && <span style={{ fontSize: '11px', fontWeight: 700, color: '#2563eb' }}>ADMIN</span>}
                                        <span style={{ marginLeft: '8px', fontSize: '11px', fontWeight: 700, padding: '2px 8px', borderRadius: '10px', background: u.isBanned ? '#fee2e2' : '#dcfce7', color: u.isBanned ? '#991b1b' : '#166534' }}>
                                            {u.isBanned ? '정지됨' : '정상'}
                                        </span>
                                    </div>
                                    {u.role !== 'ADMIN' && (
                                        <button
                                            type="button"
                                            onClick={() => handleToggleBan(String(u.id), !u.isBanned)}
                                            className={u.isBanned ? 'admin-button primary' : 'admin-button danger'}
                                            style={{ padding: '6px 14px', fontSize: '12px' }}
                                        >
                                            {u.isBanned ? '정지 해제' : '정지'}
                                        </button>
                                    )}
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            )}

            {/* ── 탭 5: 공지사항 & 금칙어 관리 (기존 기능 100% 보존 + 2단계 금칙어 확장) ── */}
            {activeSubTab === 'noticeAndBanned' && noticeAndBannedSlot}
        </div>
    );
};

export default CommunityAdminPanel;
