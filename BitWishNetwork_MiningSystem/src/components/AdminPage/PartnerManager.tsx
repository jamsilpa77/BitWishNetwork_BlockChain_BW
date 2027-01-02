/**
 * BitWishNetwork Admin System
 * Partner Management Tab Component (가맹점 승인/반려 관리 탭)
 *
 * ⚠️ 주요 기능:
 * 1. 상태별 필터링 탭 (전체 | 심사대기 | 승인완료 | 반려)
 * 2. 신청 내역 목록 테이블 & 페이지네이션
 * 3. 상세보기 갤러리 모달 (사업자등록증, 매장사진 5장, 마스킹 신분증 뷰어)
 * 4. 관리자 승인 (POST /api/partner/admin/approve/:id) 및 반려 (POST /api/partner/admin/reject/:id)
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import './PartnerManager.css';

export interface PartnerApplicationData {
  _id: string;
  walletAddress: string;
  businessRegNumber: string;
  businessRegImage: string;
  photoEntrance: string;
  photoCounter: string;
  photoHall: string;
  photoKitchen: string;
  photoExtra?: string;
  idCardMasked: string;
  idCardType: 'resident' | 'driver';
  status: 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED';
  registrationBonusPaid: boolean;
  approvalBonusPaid: boolean;
  adminNote?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface FloatingImageWindow {
  id: string;
  title: string;
  src: string;
  x: number;
  y: number;
  zIndex: number;
  zoom: number;
}

export const PartnerManager: React.FC = () => {
  const [filterStatus, setFilterStatus] = useState<'ALL' | 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED'>('ALL');
  const [statusCounts, setStatusCounts] = useState<Record<string, number>>({ ALL: 0, PENDING: 0, HOLD: 0, APPROVED: 0, REJECTED: 0 });
  const [applications, setApplications] = useState<PartnerApplicationData[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [totalPages, setTotalPages] = useState<number>(1);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string>('');

  // 상세보기 모달 상태
  const [selectedApp, setSelectedApp] = useState<PartnerApplicationData | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState<boolean>(false);
  const [adminNoteInput, setAdminNoteInput] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);

  // [공정 U-2] 다중 독립 드래그 이미지 윈도우 상태 (기존 단일 previewImageUrl 대체)
  const [openImageWindows, setOpenImageWindows] = useState<FloatingImageWindow[]>([]);
  const [draggingImageId, setDraggingImageId] = useState<string | null>(null);
  const imageDragRef = useRef<{ id: string; startX: number; startY: number; origX: number; origY: number } | null>(null);

  // [공정 U-1] 상세 모달 Portal 드래그 & 동적 z-index 상태
  const nextZIndexRef = useRef<number>(3000);
  const [detailModalZIndex, setDetailModalZIndex] = useState<number>(3000);
  const [detailModalPos, setDetailModalPos] = useState<{ x: number; y: number }>({ x: 0, y: 150 });
  const [isDraggingDetail, setIsDraggingDetail] = useState<boolean>(false);
  const detailDragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const detailModalRef = useRef<HTMLDivElement | null>(null);

  const closeDetailModal = useCallback(() => {
    setIsDetailModalOpen(false);
    setOpenImageWindows([]);
  }, []);

  const openImageWindow = useCallback((id: string, title: string, src: string) => {
    if (!src) return;
    nextZIndexRef.current += 1;
    const z = nextZIndexRef.current;

    setOpenImageWindows((prev) => {
      const existing = prev.find((w) => w.id === id);
      if (existing) {
        return prev.map((w) => (w.id === id ? { ...w, zIndex: z } : w));
      }
      const winW = Math.min(540, window.innerWidth - 40);
      const offset = (prev.length % 7) * 32;
      const baseLeft = prev.length % 2 === 0
        ? Math.max(24, 40 + offset)
        : Math.max(24, window.innerWidth - winW - 40 - offset);
      const baseTop = Math.max(120, Math.min(150 + offset, window.innerHeight - 260));
      return [
        ...prev,
        { id, title, src, x: baseLeft, y: baseTop, zIndex: z, zoom: 1 }
      ];
    });
  }, []);

  const updateImageZoom = useCallback((id: string, delta: number | 'reset') => {
    setOpenImageWindows((prev) =>
      prev.map((w) => {
        if (w.id !== id) return w;
        const nextZoom = delta === 'reset'
          ? 1
          : Math.round(Math.max(0.5, Math.min(3.0, w.zoom + delta)) * 100) / 100;
        return { ...w, zoom: nextZoom };
      })
    );
  }, []);

  const handleImageWheelZoom = (e: React.WheelEvent<HTMLDivElement>, id: string) => {
    e.preventDefault();
    e.stopPropagation();
    updateImageZoom(id, e.deltaY < 0 ? 0.25 : -0.25);
  };

  const bringImageToFront = useCallback((id: string) => {
    nextZIndexRef.current += 1;
    const z = nextZIndexRef.current;
    setOpenImageWindows((prev) => prev.map((w) => (w.id === id ? { ...w, zIndex: z } : w)));
  }, []);

  const closeImageWindow = useCallback((id: string) => {
    setOpenImageWindows((prev) => prev.filter((w) => w.id !== id));
  }, []);

  const handleImageHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>, win: FloatingImageWindow) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    e.stopPropagation();
    bringImageToFront(win.id);
    setDraggingImageId(win.id);
    imageDragRef.current = {
      id: win.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: win.x,
      origY: win.y
    };
  };

  useEffect(() => {
    if (!draggingImageId) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!imageDragRef.current) return;
      const { id, startX, startY, origX, origY } = imageDragRef.current;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      const winW = Math.min(540, window.innerWidth - 40);
      const minX = -winW + 140;
      const maxX = window.innerWidth - 140;
      const minY = 0;
      const maxY = window.innerHeight - 52;

      const nextX = Math.max(minX, Math.min(maxX, origX + dx));
      const nextY = Math.max(minY, Math.min(maxY, origY + dy));
      setOpenImageWindows((prev) =>
        prev.map((w) => (w.id === id ? { ...w, x: nextX, y: nextY } : w))
      );
    };

    const handleMouseUp = () => {
      setDraggingImageId(null);
      imageDragRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [draggingImageId]);

  const bringDetailToFront = useCallback(() => {
    nextZIndexRef.current += 1;
    setDetailModalZIndex(nextZIndexRef.current);
  }, []);

  const getInitialDetailPos = useCallback(() => {
    const modalWidth = Math.min(800, window.innerWidth - 32);
    const x = Math.max(16, Math.round((window.innerWidth - modalWidth) / 2));
    const y = Math.max(145, Math.min(160, window.innerHeight - 220));
    return { x, y };
  }, []);

  const handleDetailHeaderMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    // 닫기 버튼 클릭 시 드래그 시작 방지
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    bringDetailToFront();
    setIsDraggingDetail(true);
    detailDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: detailModalPos.x,
      origY: detailModalPos.y
    };
  };

  useEffect(() => {
    if (!isDraggingDetail) return;

    const handleMouseMove = (e: MouseEvent) => {
      if (!detailDragRef.current) return;
      const dx = e.clientX - detailDragRef.current.startX;
      const dy = e.clientY - detailDragRef.current.startY;
      const modalWidth = detailModalRef.current?.offsetWidth || Math.min(800, window.innerWidth - 32);
      const minX = -modalWidth + 180;
      const maxX = window.innerWidth - 180;
      const minY = 0;
      const maxY = window.innerHeight - 64;

      setDetailModalPos({
        x: Math.max(minX, Math.min(maxX, detailDragRef.current.origX + dx)),
        y: Math.max(minY, Math.min(maxY, detailDragRef.current.origY + dy))
      });
    };

    const handleMouseUp = () => {
      setIsDraggingDetail(false);
      detailDragRef.current = null;
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [isDraggingDetail]);

  // ── 목록 조회 API 호출 ───────────────────────────────────────────────────
  const fetchApplications = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMsg('');

      const url = `/api/partner/admin/list?status=${filterStatus}&page=${page}&limit=10`;
      const response = await fetch(url);
      const data = await response.json();

      if (data.success && data.data) {
        setApplications(data.data.applications || []);
        setTotalCount(data.data.pagination?.total || 0);
        setTotalPages(data.data.pagination?.totalPages || 1);
        if (data.data.counts) {
          setStatusCounts(data.data.counts);
        }
      } else {
        setErrorMsg(data.message || '신청 목록을 불러오지 못했습니다.');
      }
    } catch (err: any) {
      console.error('가맹점 신청 목록 조회 에러:', err);
      setErrorMsg('서버 연동 실패: ' + (err.message || '네트워크 오류'));
    } finally {
      setIsLoading(false);
    }
  }, [filterStatus, page]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  // ── 필터 변경 ─────────────────────────────────────────────────────────────
  const handleFilterChange = (status: 'ALL' | 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED') => {
    setFilterStatus(status);
    setPage(1);
  };

  // ── 상세보기 모달 열기 ───────────────────────────────────────────────────
  const handleOpenDetail = async (appId: string) => {
    try {
      setIsProcessing(true);
      const response = await fetch(`/api/partner/admin/detail/${appId}`);
      const data = await response.json();

      if (data.success && data.data) {
        setSelectedApp(data.data);
        setAdminNoteInput(data.data.adminNote || '');
        setDetailModalPos(getInitialDetailPos());
        bringDetailToFront();
        setIsDetailModalOpen(true);
      } else {
        alert(data.message || '상세 정보를 불러올 수 없습니다.');
      }
    } catch (err) {
      alert('상세 정보 로딩 오류');
    } finally {
      setIsProcessing(false);
    }
  };

  // ── 승인 처리 ─────────────────────────────────────────────────────────────
  const handleApprove = async () => {
    if (!selectedApp) return;

    if (!window.confirm(`사업자번호 [${selectedApp.businessRegNumber}]\n가맹점 신청을 승인하시겠습니까?\n\n- 채굴률 +30% 가산 적용\n- 승인 보상 2 BW 즉시 지급`)) {
      return;
    }

    try {
      setIsProcessing(true);

      // 백엔드 API 호환성: /api/partner/admin/approve/:id 및 /api/admin/partner/:id/approve 모두 지원
      const response = await fetch(`/api/partner/admin/approve/${selectedApp._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adminWalletAddress: 'admin_master' })
      });

      const data = await response.json();

      if (data.success) {
        alert(`✅ 가맹점 승인이 완료되었습니다!\n\n- 승인 보너스 2 BW가 지급되었습니다.\n- 해당 지갑 채굴률이 +30% 가산되었습니다.`);
        setIsDetailModalOpen(false);
        setOpenImageWindows([]);
        fetchApplications();
      } else {
        alert(`승인 처리 실패: ${data.message}`);
      }
    } catch (err: any) {
      alert(`승인 중 에러 발생: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // ── 보류(HOLD) 처리 ──────────────────────────────────────────────────────
  const handleHold = async () => {
    if (!selectedApp) return;

    if (!adminNoteInput.trim()) {
      alert('보류 사유를 입력해주세요.');
      return;
    }

    if (!window.confirm(`가맹점 신청을 보류(HOLD) 처리하시겠습니까?\n\n보류 사유: ${adminNoteInput}`)) {
      return;
    }

    try {
      setIsProcessing(true);

      const response = await fetch(`/api/partner/admin/hold/${selectedApp._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminNote: adminNoteInput,
          adminWalletAddress: 'admin_master'
        })
      });

      const data = await response.json();

      if (data.success) {
        alert(`⏸️ 가맹점 신청이 보류(HOLD) 처리되었습니다.`);
        setIsDetailModalOpen(false);
        setOpenImageWindows([]);
        fetchApplications();
      } else {
        alert(`보류 처리 실패: ${data.message}`);
      }
    } catch (err: any) {
      alert(`보류 처리 오류: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // ── 반려 처리 ─────────────────────────────────────────────────────────────
  const handleReject = async () => {
    if (!selectedApp) return;

    if (!adminNoteInput.trim()) {
      alert('반려 사유를 입력해주세요.');
      return;
    }

    if (!window.confirm(`가맹점 신청을 반려하시겠습니까?\n\n반려 사유: ${adminNoteInput}`)) {
      return;
    }

    try {
      setIsProcessing(true);

      const response = await fetch(`/api/partner/admin/reject/${selectedApp._id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          adminNote: adminNoteInput,
          adminWalletAddress: 'admin_master'
        })
      });

      const data = await response.json();

      if (data.success) {
        alert(`❌ 가맹점 신청이 반려 처리되었습니다.`);
        setIsDetailModalOpen(false);
        setOpenImageWindows([]);
        fetchApplications();
      } else {
        alert(`반려 처리 실패: ${data.message}`);
      }
    } catch (err: any) {
      alert(`반려 처리 오류: ${err.message}`);
    } finally {
      setIsProcessing(false);
    }
  };

  // ── 상태 배지 컴포넌트 ─────────────────────────────────────────────────────
  const renderStatusBadge = (status: 'PENDING' | 'HOLD' | 'APPROVED' | 'REJECTED') => {
    switch (status) {
      case 'PENDING':
        return <span className="partner-badge pending">⏳ 심사 대기</span>;
      case 'HOLD':
        return <span className="partner-badge pending" style={{ backgroundColor: '#fef3c7', color: '#92400e' }}>⏸️ 보류 처리</span>;
      case 'APPROVED':
        return <span className="partner-badge approved">✅ 승인 완료</span>;
      case 'REJECTED':
        return <span className="partner-badge rejected">❌ 반려 처리</span>;
      default:
        return <span className="partner-badge">{status}</span>;
    }
  };

  return (
    <div className="partner-manager-container">

      {/* 헤더 타이틀 & 설명 */}
      <div className="partner-header-section">
        <div className="partner-title-box">
          <h2>🏪 가맹점 신청 승인 및 거버넌스 관리</h2>
          <span className="count-pill">전체 {totalCount}건</span>
        </div>
        <p className="partner-sub-text">
          가맹점주가 제출한 사업자등록증, 매장 현장 사진 5장 및 마스킹 신분증을 검토하고 승인/반려를 수행합니다.
        </p>
      </div>

      {/* 상태별 필터 탭 버튼 바 (5탭: 전체 / 대기 / 보류 / 승인 / 반려) */}
      <div className="partner-filter-bar">
        <button
          className={`filter-btn ${filterStatus === 'ALL' ? 'active' : ''}`}
          onClick={() => handleFilterChange('ALL')}
        >
          📋 전체 목록 ({statusCounts['ALL'] ?? totalCount})
        </button>
        <button
          className={`filter-btn ${filterStatus === 'PENDING' ? 'active' : ''}`}
          onClick={() => handleFilterChange('PENDING')}
        >
          ⏳ 심사 대기 ({statusCounts['PENDING'] ?? 0})
        </button>
        <button
          className={`filter-btn ${filterStatus === 'HOLD' ? 'active' : ''}`}
          onClick={() => handleFilterChange('HOLD')}
        >
          ⏸️ 보류 내역 ({statusCounts['HOLD'] ?? 0})
        </button>
        <button
          className={`filter-btn ${filterStatus === 'APPROVED' ? 'active' : ''}`}
          onClick={() => handleFilterChange('APPROVED')}
        >
          ✅ 승인 완료 ({statusCounts['APPROVED'] ?? 0})
        </button>
        <button
          className={`filter-btn ${filterStatus === 'REJECTED' ? 'active' : ''}`}
          onClick={() => handleFilterChange('REJECTED')}
        >
          ❌ 반려 내역 ({statusCounts['REJECTED'] ?? 0})
        </button>
        <button className="refresh-btn" onClick={fetchApplications} title="새로고침">
          🔄 새로고침
        </button>
      </div>

      {/* 에러 메시지 표시 */}
      {errorMsg && (
        <div className="partner-error-box">
          ⚠️ {errorMsg}
        </div>
      )}

      {/* 신청 목록 테이블 */}
      <div className="partner-table-wrapper">
        <table className="partner-table">
          <thead>
            <tr>
              <th>신청 일시</th>
              <th>신청자 지갑 주소</th>
              <th>사업자등록번호</th>
              <th>신분증 종류</th>
              <th>현재 상태</th>
              <th>관리</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={6} className="text-center py-8">
                  <div className="loading-spinner">🔄 데이터를 불러오는 중입니다...</div>
                </td>
              </tr>
            ) : applications.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-center py-8 empty-msg">
                  신청 내역이 존재하지 않습니다.
                </td>
              </tr>
            ) : (
              applications.map((app) => (
                <tr key={app._id} className="partner-table-row">
                  <td className="date-cell">
                    {new Date(app.createdAt).toLocaleString('ko-KR', {
                      year: 'numeric', month: '2-digit', day: '2-digit',
                      hour: '2-digit', minute: '2-digit'
                    })}
                  </td>
                  <td className="wallet-cell">
                    <span className="wallet-code" title={app.walletAddress}>
                      {app.walletAddress}
                    </span>
                  </td>
                  <td className="bus-num-cell">
                    <strong>{app.businessRegNumber}</strong>
                  </td>
                  <td className="id-type-cell">
                    {app.idCardType === 'resident' ? '🪪 주민등록증' : '🪪 운전면허증'}
                  </td>
                  <td className="status-cell">
                    {renderStatusBadge(app.status)}
                  </td>
                  <td className="action-cell">
                    <button
                      className="btn-view-detail"
                      onClick={() => handleOpenDetail(app._id)}
                    >
                      👁️ 상세보기
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* 페이지네이션 Controls */}
      {totalPages > 1 && (
        <div className="partner-pagination">
          <button
            disabled={page <= 1}
            onClick={() => setPage(p => Math.max(1, p - 1))}
            className="pg-btn"
          >
            ← 이전
          </button>
          <span className="pg-info">{page} / {totalPages} 페이지</span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage(p => Math.min(totalPages, p + 1))}
            className="pg-btn"
          >
            다음 →
          </button>
        </div>
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 🔍 상세보기 & 갤러리 검토 모달 (React Portal로 stacking context 탈출) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {isDetailModalOpen && selectedApp && createPortal(
        <div
          className="partner-modal-portal-layer"
          style={{ zIndex: detailModalZIndex }}
        >
          <div
            ref={detailModalRef}
            className={`partner-detail-modal partner-detail-modal-draggable ${isDraggingDetail ? 'dragging' : ''}`}
            style={{
              left: `${detailModalPos.x}px`,
              top: `${detailModalPos.y}px`
            }}
            onMouseDown={bringDetailToFront}
          >

            <div
              className={`detail-modal-header detail-modal-drag-handle ${isDraggingDetail ? 'dragging' : ''}`}
              onMouseDown={handleDetailHeaderMouseDown}
              title="상단 바를 잡고 원하는 위치로 이동하세요"
            >
              <div className="header-title">
                <h3>🏪 가맹점 신청 심사 상세 검토</h3>
                <span className="app-id">ID: {selectedApp._id}</span>
              </div>
              <button
                className="modal-close-btn"
                onClick={closeDetailModal}
              >
                ✕
              </button>
            </div>

            <div className="detail-modal-body">
              {/* 상단 기본 정보 리스트 */}
              <div className="info-summary-grid">
                <div className="info-item">
                  <span className="info-label">신청 지갑 주소:</span>
                  <span className="info-val wallet">{selectedApp.walletAddress}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">사업자등록번호:</span>
                  <span className="info-val highlight">{selectedApp.businessRegNumber}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">신청 일시:</span>
                  <span className="info-val">{new Date(selectedApp.createdAt).toLocaleString('ko-KR')}</span>
                </div>
                <div className="info-item">
                  <span className="info-label">현재 심사 상태:</span>
                  <span className="info-val">{renderStatusBadge(selectedApp.status)}</span>
                </div>
              </div>

              {/* 1. 사업자등록증 이미지 뷰어 */}
              <div className="document-section">
                <h4>📄 사업자등록증 첨부 이미지</h4>
                <div className="single-doc-viewer">
                  {selectedApp.businessRegImage ? (
                    <div className="doc-image-box" onClick={() => openImageWindow('biz', '📄 사업자등록증', selectedApp.businessRegImage)}>
                      <img src={selectedApp.businessRegImage} alt="사업자등록증" />
                      <span className="zoom-hint">🔍 클릭하여 독립 창으로 보기</span>
                    </div>
                  ) : (
                    <div className="no-image-box">첨부된 사업자등록증이 없습니다.</div>
                  )}
                </div>
              </div>

              {/* 2. 매장 사진 5장 갤러리 뷰어 */}
              <div className="document-section">
                <h4>🏪 매장 현장 사진 5장 갤러리</h4>
                <div className="store-gallery-grid">

                  {/* ① 입구 전면/간판 */}
                  <div className="gallery-card">
                    <span className="gallery-tag">① 입구 전면 / 간판</span>
                    <div className="gallery-img-box" onClick={() => selectedApp.photoEntrance && openImageWindow('entrance', '① 입구 전면 / 간판', selectedApp.photoEntrance)}>
                      {selectedApp.photoEntrance ? (
                        <img src={selectedApp.photoEntrance} alt="입구 전면" />
                      ) : (
                        <span className="no-img">미첨부</span>
                      )}
                    </div>
                  </div>

                  {/* ② 카운터 */}
                  <div className="gallery-card">
                    <span className="gallery-tag">② 카운터</span>
                    <div className="gallery-img-box" onClick={() => selectedApp.photoCounter && openImageWindow('counter', '② 카운터', selectedApp.photoCounter)}>
                      {selectedApp.photoCounter ? (
                        <img src={selectedApp.photoCounter} alt="카운터" />
                      ) : (
                        <span className="no-img">미첨부</span>
                      )}
                    </div>
                  </div>

                  {/* ③ 매장 홀 */}
                  <div className="gallery-card">
                    <span className="gallery-tag">③ 매장 홀</span>
                    <div className="gallery-img-box" onClick={() => selectedApp.photoHall && openImageWindow('hall', '③ 매장 홀', selectedApp.photoHall)}>
                      {selectedApp.photoHall ? (
                        <img src={selectedApp.photoHall} alt="매장 홀" />
                      ) : (
                        <span className="no-img">미첨부</span>
                      )}
                    </div>
                  </div>

                  {/* ④ 주방 */}
                  <div className="gallery-card">
                    <span className="gallery-tag">④ 주방</span>
                    <div className="gallery-img-box" onClick={() => selectedApp.photoKitchen && openImageWindow('kitchen', '④ 주방', selectedApp.photoKitchen)}>
                      {selectedApp.photoKitchen ? (
                        <img src={selectedApp.photoKitchen} alt="주방" />
                      ) : (
                        <span className="no-img">미첨부</span>
                      )}
                    </div>
                  </div>

                  {/* ⑤ 추가 사진 */}
                  <div className="gallery-card">
                    <span className="gallery-tag">⑤ 추가 사진</span>
                    <div className="gallery-img-box" onClick={() => selectedApp.photoExtra && openImageWindow('extra', '⑤ 추가 사진', selectedApp.photoExtra)}>
                      {selectedApp.photoExtra ? (
                        <img src={selectedApp.photoExtra} alt="추가 사진" />
                      ) : (
                        <span className="no-img">선택 미첨부</span>
                      )}
                    </div>
                  </div>

                </div>
              </div>

              {/* 3. 마스킹 처리된 대표자 신분증 뷰어 */}
              <div className="document-section">
                <h4>🪪 대표자 신분증 (클라이언트 마스킹 완료본)</h4>
                <div className="id-card-viewer-box">
                  {selectedApp.idCardMasked ? (
                    <div className="id-masked-img-box" onClick={() => openImageWindow('idcard', '🪪 대표자 신분증 (마스킹 완료)', selectedApp.idCardMasked)}>
                      <img src={selectedApp.idCardMasked} alt="마스킹 신분증" />
                      <div className="privacy-secure-tag">🔒 주민등록번호 뒷자리 & 상세 주소 자동 마스킹 완료 (서버 원본 미저장)</div>
                    </div>
                  ) : (
                    <div className="no-image-box">신분증 이미지가 없습니다.</div>
                  )}
                </div>
              </div>

              {/* 4. 관리자 메모 및 사유 입력란 */}
              <div className="document-section">
                <h4>📝 관리자 사유 및 심사 메모</h4>
                <textarea
                  className="admin-note-textarea"
                  rows={3}
                  placeholder="승인 메모 또는 보류/반려 사유를 입력하세요 (보류·반려 시 필수)"
                  value={adminNoteInput}
                  onChange={(e) => setAdminNoteInput(e.target.value)}
                  disabled={(selectedApp.status !== 'PENDING' && selectedApp.status !== 'HOLD') || isProcessing}
                />
              </div>

            </div>

            {/* 하단 심사 처리 액션 푸터 */}
            <div className="detail-modal-footer">
              <button
                type="button"
                className="btn-modal-close"
                onClick={closeDetailModal}
                disabled={isProcessing}
              >
                닫기
              </button>

              {(selectedApp.status === 'PENDING' || selectedApp.status === 'HOLD') ? (
                <div className="action-btn-group">
                  <button
                    type="button"
                    className="btn-action-reject"
                    style={{ backgroundColor: '#d97706' }}
                    onClick={handleHold}
                    disabled={isProcessing}
                  >
                    ⏸️ 보류 처리
                  </button>
                  <button
                    type="button"
                    className="btn-action-reject"
                    onClick={handleReject}
                    disabled={isProcessing}
                  >
                    ❌ 반려 처리
                  </button>
                  <button
                    type="button"
                    className="btn-action-approve"
                    onClick={handleApprove}
                    disabled={isProcessing}
                  >
                    {isProcessing ? '처리 중...' : '✅ 승인 완료 (+30% 채굴률 & 2 BW)'}
                  </button>
                </div>
              ) : (
                <div className="reviewed-info">
                  <span>처리 완료일: {selectedApp.reviewedAt ? new Date(selectedApp.reviewedAt).toLocaleString('ko-KR') : '-'}</span>
                  <span>처리 담당자: {selectedApp.reviewedBy || 'admin'}</span>
                </div>
              )}
            </div>

          </div>
        </div>,
        document.body
      )}

      {/* ─────────────────────────────────────────────────────────────────── */}
      {/* 🖼️ [공정 U-2] 다중 독립 드래그 이미지 윈도우 (Portal + 동적 z-index) */}
      {/* ─────────────────────────────────────────────────────────────────── */}
      {openImageWindows.length > 0 && createPortal(
        <>
          {openImageWindows.map((win) => (
            <div
              key={win.id}
              className={`floating-img-window ${draggingImageId === win.id ? 'dragging' : ''}`}
              style={{
                left: `${win.x}px`,
                top: `${win.y}px`,
                zIndex: win.zIndex
              }}
              onMouseDown={() => bringImageToFront(win.id)}
            >
              <div
                className={`floating-img-header ${draggingImageId === win.id ? 'dragging' : ''}`}
                onMouseDown={(e) => handleImageHeaderMouseDown(e, win)}
                title="상단 바를 잡고 좌/우/상/하 자유롭게 이동하세요"
              >
                <span className="floating-img-title">{win.title}</span>
                <div className="floating-img-controls">
                  <button
                    type="button"
                    className="floating-img-zoom-btn"
                    onClick={() => updateImageZoom(win.id, -0.25)}
                    disabled={win.zoom <= 0.5}
                    title="25% 축소"
                  >
                    −
                  </button>
                  <button
                    type="button"
                    className="floating-img-zoom-reset"
                    onClick={() => updateImageZoom(win.id, 'reset')}
                    title="100% 원래 크기로 초기화"
                  >
                    {Math.round(win.zoom * 100)}%
                  </button>
                  <button
                    type="button"
                    className="floating-img-zoom-btn"
                    onClick={() => updateImageZoom(win.id, 0.25)}
                    disabled={win.zoom >= 3.0}
                    title="25% 확대"
                  >
                    +
                  </button>
                  <button
                    type="button"
                    className="floating-img-close-btn"
                    onClick={() => closeImageWindow(win.id)}
                    title="이미지 창 닫기"
                  >
                    ✕
                  </button>
                </div>
              </div>
              <div
                className={`floating-img-body ${win.zoom > 1 ? 'zoomed' : ''}`}
                onWheel={(e) => handleImageWheelZoom(e, win.id)}
                title="마우스 휠로 확대/축소할 수 있습니다 (50% ~ 300%)"
              >
                <img
                  src={win.src}
                  alt={win.title}
                  draggable={false}
                  style={
                    win.zoom === 1
                      ? undefined
                      : {
                          width: `${Math.round(win.zoom * 100)}%`,
                          maxWidth: 'none',
                          maxHeight: 'none',
                          height: 'auto'
                        }
                  }
                />
              </div>
            </div>
          ))}
        </>,
        document.body
      )}

    </div>
  );
};
