import React, { useState, useEffect, useMemo } from 'react';
import type { FC } from 'react';
import { Lock, AlertCircle, CheckCircle, X, CreditCard, Banknote, TrendingUp, BarChart3, AlertTriangle, Clock } from 'lucide-react';
import { posShiftApi } from '../../api/posShiftApi';
import type { ShiftDetailResponse, ShiftCashMovementDto } from '../../types/posShift.types';
import { ConfirmDialog } from '../../../../components/common';

interface Props {
  isOpen: boolean;
  shift: ShiftDetailResponse;
  onClose: () => void;
  onShiftClosed: (closedShift: ShiftDetailResponse) => void;
}

const DENOMINATIONS = [500000, 200000, 100000, 50000, 20000, 10000, 5000, 2000, 1000];
const DISCREPANCY_REASON_THRESHOLD = 1000;

export const CloseShiftModal: FC<Props> = ({
  isOpen,
  shift,
  onClose,
  onShiftClosed,
}) => {
  const [currentShiftData, setCurrentShiftData] = useState<ShiftDetailResponse>(shift);

  // Chế độ kiểm đếm: 'quick' = Nhập nhanh tổng tiền mặt, 'detail' = Đếm 9 mệnh giá
  const [countMode, setCountMode] = useState<'quick' | 'detail'>('quick');

  // Giá trị nhập nhanh tổng tiền mặt
  const [quickCashAmount, setQuickCashAmount] = useState<number>(() => {
    return shift.expectedCash || (shift.openingFloat + shift.totalCashIn - shift.totalCashOut);
  });

  // Bảng kiểm đếm 9 mệnh giá
  const [counts, setCounts] = useState<{ [denom: number]: number }>({
    500000: 0,
    200000: 0,
    100000: 0,
    50000: 0,
    20000: 0,
    10000: 0,
    5000: 0,
    2000: 0,
    1000: 0,
  });

  // Phân bổ tiền cuối ca
  const [retainedFloat, setRetainedFloat] = useState<number>(1500000);
  const [droppedToSafe, setDroppedToSafe] = useState<number>(0);
  const [discrepancyReason, setDiscrepancyReason] = useState<string>('');
  const [notes, setNotes] = useState<string>('');
  const [earlyOrLateReason, setEarlyOrLateReason] = useState<string>('');
  const [plannedEndTime, setPlannedEndTime] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [pendingCancelMovementId, setPendingCancelMovementId] = useState<string | null>(null);

  // Danh sách phiếu và trạng thái chờ duyệt
  const [movements, setMovements] = useState<ShiftCashMovementDto[]>(shift.cashMovements || []);

  // Đọc danh sách đơn hàng phát sinh trong ca từ cache local (hỗ trợ hiển thị tức thì & đối soát)
  const shiftOrders = useMemo(() => {
    try {
      const cached = localStorage.getItem(`mtgrms_shift_orders_${shift.id}`);
      if (cached) {
        return JSON.parse(cached) as Array<{
          id: string;
          totalAmount?: number;
          finalAmount?: number;
          paymentMethod?: string | number;
        }>;
      }
    } catch {
      // ignore
    }
    return [];
  }, [shift.id]);

  const localCashSales = useMemo(() => {
    return shiftOrders.reduce((sum, o) => {
      const pm = String(o.paymentMethod || '').toUpperCase();
      const isCash = pm === 'CASH' || pm === '1';
      return sum + (isCash ? (o.finalAmount || o.totalAmount || 0) : 0);
    }, 0);
  }, [shiftOrders]);

  const localBankSales = useMemo(() => {
    return shiftOrders.reduce((sum, o) => {
      const pm = String(o.paymentMethod || '').toUpperCase();
      const isBank = pm === 'VIETQR' || pm === 'BANK_TRANSFER' || pm === '2' || pm === 'QR';
      return sum + (isBank ? (o.finalAmount || o.totalAmount || 0) : 0);
    }, 0);
  }, [shiftOrders]);

  const refreshMovements = async () => {
    try {
      const refreshed = await posShiftApi.getShiftById(shift.id);
      if (refreshed) {
        setCurrentShiftData(refreshed);
        setMovements(refreshed.cashMovements || []);
      }
    } catch {
      // fallback
    }
  };

  useEffect(() => {
    if (isOpen) {
      setCurrentShiftData(shift);
      refreshMovements();
      posShiftApi.checkCashierEligibility(shift.branchId)
        .then((res) => {
          if (res?.activeSchedule?.plannedEndTime) {
            setPlannedEndTime(res.activeSchedule.plannedEndTime);
          }
        })
        .catch(() => { });
    }
  }, [isOpen, shift.id, shift.branchId]);

  // Phát hiện chốt ca SỚM hoặc MUỘN để kiểm soát thời gian trực ca
  const shiftTimingStatus = useMemo(() => {
    const now = new Date();
    const openedAt = new Date(currentShiftData.openedAtUtc);
    const durationMinutes = Math.max(1, Math.round((now.getTime() - openedAt.getTime()) / 60000));
    const hours = Math.floor(durationMinutes / 60);
    const mins = durationMinutes % 60;
    const durationText = hours > 0 ? `${hours} giờ ${mins} phút` : `${mins} phút`;

    // Giờ kết thúc ca do chủ cửa hàng phân công (plannedEndTime)
    let targetEndStr = plannedEndTime;
    if (!targetEndStr) {
      const nameLower = (currentShiftData.shiftName || '').toLowerCase();
      if (nameLower.includes('sáng')) targetEndStr = '14:00';
      else if (nameLower.includes('chiều')) targetEndStr = '22:00';
      else if (nameLower.includes('tối')) targetEndStr = '22:00';
    }

    // Kiểm tra xem ca có phải ca linh hoạt / ca cả ngày (00:00 - 23:59:59) hay ca có giờ tan cụ thể
    const isAllDayOrFlexible =
      !targetEndStr ||
      targetEndStr.startsWith('23:59') ||
      targetEndStr.startsWith('00:00') ||
      targetEndStr === '24:00';

    if (targetEndStr && !isAllDayOrFlexible && /^\d{1,2}:\d{2}/.test(targetEndStr)) {
      const [eh, em] = targetEndStr.split(':').map(Number);
      const plannedEndMinutes = eh * 60 + em;
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      const diffMinutes = nowMinutes - plannedEndMinutes;

      // Chốt sớm hơn giờ tan ca phân công quá 20 phút
      if (diffMinutes < -20) {
        const earlyMins = Math.abs(diffMinutes);
        return {
          type: 'EARLY' as const,
          label: `Chốt ca sớm (${earlyMins >= 60 ? `${Math.floor(earlyMins / 60)}h${earlyMins % 60}p` : `${earlyMins} phút`} trước giờ kết ca ${targetEndStr})`,
          durationText,
          targetEndStr,
        };
      }
      // Chốt muộn hơn giờ tan ca phân công quá 30 phút
      if (diffMinutes > 30) {
        return {
          type: 'LATE' as const,
          label: `Chốt ca muộn (${diffMinutes >= 60 ? `${Math.floor(diffMinutes / 60)}h${diffMinutes % 60}p` : `${diffMinutes} phút`} sau giờ kết ca ${targetEndStr})`,
          durationText,
          targetEndStr,
        };
      }
      // Nằm trong khung tan ca bình thường (-20p đến +30p)
      return {
        type: 'ON_TIME' as const,
        label: `Đúng giờ tan ca ${targetEndStr} (Đã trực ${durationText})`,
        durationText,
        targetEndStr,
      };
    }

    // Với ca linh hoạt / ca mở cả ngày (23:59): Đánh giá theo thời lượng trực ca thực tế
    // Tiêu chuẩn ca làm việc bán lẻ là từ 3.5h đến 9h
    if (durationMinutes < 210) {
      return {
        type: 'EARLY' as const,
        label: `Chốt ca sớm (Mới mở ca được ${durationText})`,
        durationText,
        targetEndStr: 'Tiêu chuẩn ca >= 3.5h',
      };
    }
    if (durationMinutes > 600) {
      return {
        type: 'LATE' as const,
        label: `Chốt ca muộn (Ca trực kéo dài ${durationText})`,
        durationText,
        targetEndStr: 'Tiêu chuẩn ca <= 9h',
      };
    }

    return {
      type: 'ON_TIME' as const,
      label: `Đúng giờ (Đã trực ${durationText})`,
      durationText,
      targetEndStr: 'Ca linh hoạt',
    };
  }, [currentShiftData.openedAtUtc, currentShiftData.shiftName, plannedEndTime]);

  const isEarlyOrLate = shiftTimingStatus.type === 'EARLY' || shiftTimingStatus.type === 'LATE';

  // Tiền đếm từ 9 mệnh giá
  const detailCashCounted = useMemo(() => {
    return DENOMINATIONS.reduce((sum, denom) => {
      return sum + denom * (counts[denom] || 0);
    }, 0);
  }, [counts]);

  // Số lượng đơn hàng đã bán trong ca
  const ordersCount = Math.max(currentShiftData.totalOrdersCount || 0, shiftOrders.length);

  // Doanh thu chuyển khoản / VietQR
  const bankRevenue = (currentShiftData.totalBankRevenue && currentShiftData.totalBankRevenue > 0)
    ? currentShiftData.totalBankRevenue
    : localBankSales;

  // Doanh thu tiền mặt bán hàng
  const backendCashSales = Math.max(0, (currentShiftData.expectedCash || 0) - currentShiftData.openingFloat - (currentShiftData.totalCashIn || 0) + (currentShiftData.totalCashOut || 0));
  const cashSales = backendCashSales > 0 ? backendCashSales : localCashSales;

  // Tổng doanh thu toàn ca
  const totalShiftRevenue = cashSales + bankRevenue;

  // Tiền lý thuyết trong két (G) = Tiền đầu ca + Doanh thu tiền mặt + Thu két - Chi két
  const expectedCash = (currentShiftData.openingFloat || 0) + cashSales + (currentShiftData.totalCashIn || 0) - (currentShiftData.totalCashOut || 0);

  // Tự động đồng bộ quickCashAmount khi expectedCash cập nhật từ doanh số thực tế
  useEffect(() => {
    if (expectedCash > 0 && (quickCashAmount === 0 || quickCashAmount === (shift.openingFloat || 1500000))) {
      setQuickCashAmount(expectedCash);
    }
  }, [expectedCash, shift.openingFloat]);

  // Tổng tiền kiểm đếm thực tế H theo chế độ được chọn
  const actualCashCounted = countMode === 'quick' ? quickCashAmount : detailCashCounted;

  // Tự động phân bổ khi H thay đổi
  useEffect(() => {
    if (actualCashCounted <= 1500000) {
      setRetainedFloat(actualCashCounted);
      setDroppedToSafe(0);
    } else {
      setRetainedFloat(1500000);
      setDroppedToSafe(actualCashCounted - 1500000);
    }
  }, [actualCashCounted]);

  if (!isOpen) return null;

  const discrepancy = actualCashCounted - expectedCash;
  const requiresDiscrepancyReason = Math.abs(discrepancy) >= DISCREPANCY_REASON_THRESHOLD;
  const isMinorDiscrepancy = discrepancy !== 0 && !requiresDiscrepancyReason;

  // Kiểm tra phiếu pending
  const pendingMovements = movements.filter((m) => m.status === 'PendingApproval' || m.status === 2);
  const hasPending = pendingMovements.length > 0;

  // Kiểm tra Invariant
  const allocatedSum = retainedFloat + droppedToSafe;
  const isAllocationValid =
    Number.isSafeInteger(actualCashCounted) &&
    actualCashCounted >= 0 &&
    Number.isSafeInteger(retainedFloat) &&
    retainedFloat >= 0 &&
    Number.isSafeInteger(droppedToSafe) &&
    droppedToSafe >= 0 &&
    Math.abs(allocatedSum - actualCashCounted) < 1;

  const handleCountChange = (denom: number, count: number) => {
    setCounts((prev) => ({
      ...prev,
      [denom]: Math.max(0, count || 0),
    }));
  };

  const handleCancelPendingMovement = (id: string) => {
    setPendingCancelMovementId(id);
  };

  const confirmCancelPendingMovement = async () => {
    if (!pendingCancelMovementId) return;
    const id = pendingCancelMovementId;
    setPendingCancelMovementId(null);
    setErrorMsg(null);
    try {
      await posShiftApi.cancelCashMovement(id);
      await refreshMovements();
      setInfoMsg('Đã hủy yêu cầu chi đang chờ duyệt.');
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || 'Không thể hủy yêu cầu chi');
    }
  };

  const isShiftClosing = currentShiftData.status === 'Closing' || currentShiftData.status === 3;
  const isShiftOpen = currentShiftData.status === 'Open' || currentShiftData.status === 1;

  const handleStartClosing = async () => {
    if (notes.trim().length > 500) {
      setErrorMsg('Ghi chú tối đa 500 ký tự.');
      return;
    }
    setIsLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const updated = await posShiftApi.startClosingShift(shift.id, { notes: notes.trim() || undefined });
      setCurrentShiftData(updated);
      setInfoMsg('Đã chuyển sang trạng thái kiểm đếm chốt ca (Closing). Toàn bộ quầy POS thuộc chi nhánh đã tạm thời khóa bán hàng để bảo toàn tiền két.');
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || err.message || 'Lỗi khi bắt đầu chốt ca');
    } finally {
      setIsLoading(false);
    }
  };

  const handleCancelClosing = () => {
    if (notes.trim().length > 500) {
      setErrorMsg('Ghi chú tối đa 500 ký tự.');
      return;
    }
    setShowCancelConfirm(true);
  };

  const confirmCancelClosing = async () => {
    setShowCancelConfirm(false);
    setIsLoading(true);
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const updated = await posShiftApi.cancelClosingShift(shift.id, { reason: notes.trim() || 'Thu ngân mở lại quầy' });
      setCurrentShiftData(updated);
      setInfoMsg('Đã hủy chốt ca. Quầy POS của chi nhánh đã được mở lại để tiếp tục bán hàng.');
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || err.message || 'Lỗi khi hủy chốt ca');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isShiftClosing) {
      setErrorMsg('Vui lòng bấm “Bắt đầu kiểm đếm” để khóa bán quầy trước khi hoàn tất đóng ca.');
      return;
    }
    if (!Number.isSafeInteger(actualCashCounted) || actualCashCounted < 0) {
      setErrorMsg('Tiền mặt thực đếm phải là số nguyên không âm trong giới hạn hợp lệ.');
      return;
    }
    if (
      !Number.isSafeInteger(retainedFloat) ||
      retainedFloat < 0 ||
      !Number.isSafeInteger(droppedToSafe) ||
      droppedToSafe < 0
    ) {
      setErrorMsg('Tiền để lại két và tiền nộp két phải là số nguyên không âm.');
      return;
    }
    if (notes.trim().length > 500 || earlyOrLateReason.trim().length > 500 || discrepancyReason.trim().length > 500) {
      setErrorMsg('Ghi chú và giải trình tối đa 500 ký tự.');
      return;
    }
    if (hasPending) {
      setErrorMsg('Vui lòng xử lý hết các phiếu chi đang chờ duyệt trước khi chốt ca!');
      return;
    }

    if (!isAllocationValid) {
      setErrorMsg('Tổng tiền để lại và tiền bàn giao phải bằng tiền thực tế trong két.');
      return;
    }

    if (requiresDiscrepancyReason && !discrepancyReason.trim()) {
      setErrorMsg('Vui lòng nhập lý do chênh lệch tiền trong két (từ 1.000đ trở lên).');
      return;
    }

    if (isEarlyOrLate && !earlyOrLateReason.trim()) {
      setErrorMsg(
        `Bắt buộc nhập lý do giải trình vì bạn đang ${shiftTimingStatus.type === 'EARLY' ? 'chốt ca sớm' : 'chốt ca muộn'} để Chủ cửa hàng kiểm soát!`
      );
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);

    try {
      const formattedEarlyLateReason = isEarlyOrLate && earlyOrLateReason.trim()
        ? `[${shiftTimingStatus.type === 'EARLY' ? 'CHỐT CA SỚM' : 'CHỐT CA MUỘN'} - ${shiftTimingStatus.label}]: ${earlyOrLateReason.trim()}`
        : undefined;

      const closed = await posShiftApi.confirmCloseShift(shift.id, {
        actualCashCounted,
        retainedFloatAmount: retainedFloat,
        droppedToSafeAmount: droppedToSafe,
        notes: notes.trim() || undefined,
        earlyOrLateReason: formattedEarlyLateReason,
        discrepancyReason: discrepancyReason.trim() || undefined,
      });

      onShiftClosed(closed);
    } catch (err: any) {
      setErrorMsg(err.response?.data?.message || err.message || 'Lỗi khi chốt ca làm việc');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="pos-modal-overlay">
      <div
        className="pos-modal-dialog pos-close-shift-dialog"
        style={{
          maxWidth: 'min(96vw, 1040px)',
          width: '100%',
          maxHeight: 'min(92vh, 840px)',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: '#ffffff',
          borderRadius: 14,
          boxShadow: '0 20px 40px -15px rgba(0,0,0,0.3)',
          overflow: 'hidden',
          fontFamily: 'var(--font-sans, "Be Vietnam Pro", -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif)',
          fontVariantNumeric: 'normal',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="pos-modal-header"
          style={{
            borderBottom: '1px solid #e2e8f0',
            padding: '14px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#ffffff',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div style={{ padding: 8, borderRadius: 8, backgroundColor: '#f1f5f9', color: '#334155', border: '1px solid #e2e8f0' }}>
              <Lock size={18} />
            </div>
            <div>
              <h2 className="pos-modal-title" style={{ fontSize: 16, fontWeight: 700, margin: 0, color: '#0f172a' }}>
                Chốt Ca Bán Hàng &amp; Kết Toán Tiền Mặt
              </h2>
              <p style={{ margin: 0, fontSize: 12, color: '#64748b' }}>
                Mã ca: <b style={{ color: '#0f766e' }}>{currentShiftData.shiftCode}</b> &bull; Tên ca: <b style={{ color: '#334155' }}>{currentShiftData.shiftName}</b>
              </p>
            </div>
          </div>
          <button type="button" className="pos-modal-close-btn" onClick={onClose} style={{ cursor: 'pointer', background: 'none', border: 'none', padding: 4 }}>
            <X size={18} className="text-slate-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div
            className="pos-modal-body"
            style={{
              flex: 1,
              overflowY: 'auto',
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            {errorMsg && (
              <div style={{ padding: '8px 12px', borderRadius: 6, backgroundColor: '#fef2f2', color: '#b91c1c', fontSize: 13, border: '1px solid #fecaca' }}>
                {errorMsg}
              </div>
            )}
            {infoMsg && (
              <div style={{ padding: '8px 12px', borderRadius: 6, backgroundColor: '#f0fdfa', color: '#0f766e', fontSize: 13, border: '1px solid #99f6e4' }}>
                {infoMsg}
              </div>
            )}

            {/* TRẠNG THÁI CLOSING LOCKDOWN BANNER */}
            {isShiftClosing && (
              <div
                style={{
                  padding: '10px 14px',
                  borderRadius: 8,
                  backgroundColor: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderLeft: '3px solid #0f766e',
                  color: '#1e293b',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  fontSize: 13,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Lock size={15} color="#0f766e" />
                  <span>
                    <strong>Đang kiểm đếm chốt ca (Closing).</strong> Toàn bộ quầy POS chi nhánh đang tạm khóa thanh toán.
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isLoading}
                  onClick={handleCancelClosing}
                  style={{
                    padding: '5px 10px',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    color: '#334155',
                    borderRadius: 6,
                    fontWeight: 600,
                    cursor: 'pointer',
                    fontSize: 12,
                    flexShrink: 0,
                  }}
                >
                  Hủy chốt ca &amp; Mở lại bán
                </button>
              </div>
            )}

            {/* CẢNH BÁO KHÓA CHỐT CA KHI CÒN PHIẾU CHỜ DUYỆT */}
            {hasPending && (
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: 8,
                  backgroundColor: '#fef2f2',
                  border: '1px solid #f87171',
                  color: '#991b1b',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, fontSize: 13.5 }}>
                  <AlertCircle size={18} />
                  <span>CHẶN CHỐT CA: Còn {pendingMovements.length} phiếu chi đang chờ Chủ duyệt!</span>
                </div>
                <div style={{ fontSize: 12.5 }}>
                  Hệ thống không cho phép chốt ca khi quỹ tiền két chưa được chốt dứt điểm. Bạn hãy đợi Chủ duyệt hoặc tự bấm <b>"Hủy yêu cầu"</b> bên dưới:
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 4 }}>
                  {pendingMovements.map((p) => (
                    <div
                      key={p.id}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        backgroundColor: '#ffffff',
                        padding: '6px 10px',
                        borderRadius: 6,
                        border: '1px solid #fecaca',
                        fontSize: 12.5,
                      }}
                    >
                      <span>{p.reason} (<b>{p.amount.toLocaleString('vi-VN')} đ</b>)</span>
                      <button
                        type="button"
                        onClick={() => handleCancelPendingMovement(p.id)}
                        style={{
                          padding: '3px 8px',
                          borderRadius: 4,
                          border: 'none',
                          backgroundColor: '#ef4444',
                          color: '#ffffff',
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Hủy yêu cầu này
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* BỐ CỤC 2 CỘT RỘNG RÃI & KHOA HỌC */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(460px, 100%), 1fr))', gap: 16 }}>
              {/* CỘT TRÁI: DOANH THU & KIỂM ĐẾM TIỀN MẶT */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 1. TỔNG HỢP DOANH THU & PHƯƠNG THỨC THANH TOÁN */}
                <div
                  style={{
                    borderRadius: 10,
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span style={{ fontSize: 13, fontWeight: 700, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <BarChart3 size={15} color="#475569" /> Doanh thu &amp; thanh toán ca
                    </span>
                    <span style={{ fontSize: 12, color: '#64748b' }}>
                      Đã hoàn thành: <b style={{ color: '#0f172a' }}>{ordersCount} đơn</b>
                    </span>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 10 }}>
                    {/* Thẻ 1: Tiền mặt đầu ca */}
                    <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                        <Banknote size={14} color="#64748b" />
                        <span>Tiền đầu ca</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                        {(currentShiftData.openingFloat || 0).toLocaleString('vi-VN')} đ
                      </div>
                    </div>

                    {/* Thẻ 2: Bán tiền mặt */}
                    <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                        <Banknote size={14} color="#64748b" />
                        <span>Bán tiền mặt</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                        {cashSales.toLocaleString('vi-VN')} đ
                      </div>
                    </div>

                    {/* Thẻ 3: Chuyển khoản VietQR */}
                    <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #e2e8f0' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>
                        <CreditCard size={14} color="#64748b" />
                        <span>Chuyển khoản / QR</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 700, color: '#0f172a', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                        {bankRevenue.toLocaleString('vi-VN')} đ
                      </div>
                    </div>

                    {/* Thẻ 4: Tổng doanh thu toàn ca */}
                    <div style={{ padding: '10px 12px', backgroundColor: '#ffffff', borderRadius: 8, border: '1px solid #cbd5e1' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5, color: '#475569', fontWeight: 600 }}>
                        <TrendingUp size={14} color="#0f766e" />
                        <span>Tổng doanh thu</span>
                      </div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: '#0f766e', marginTop: 4, fontVariantNumeric: 'tabular-nums' }}>
                        {totalShiftRevenue.toLocaleString('vi-VN')} đ
                      </div>
                    </div>
                  </div>
                </div>

                {/* 2. KIỂM ĐẾM TIỀN MẶT THỰC TẾ TRONG KÉT */}
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px', backgroundColor: '#ffffff' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <Banknote size={15} color="#475569" /> Kiểm đếm tiền mặt thực tế trong két
                    </div>

                    <div style={{ display: 'flex', gap: 4, backgroundColor: '#f1f5f9', padding: 2, borderRadius: 6 }}>
                      <button
                        type="button"
                        onClick={() => setCountMode('quick')}
                        style={{
                          padding: '4px 10px',
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 4,
                          border: 'none',
                          backgroundColor: countMode === 'quick' ? '#0f766e' : 'transparent',
                          color: countMode === 'quick' ? '#ffffff' : '#64748b',
                          cursor: 'pointer',
                        }}
                      >
                        Nhập nhanh tổng tiền
                      </button>
                      <button
                        type="button"
                        onClick={() => setCountMode('detail')}
                        style={{
                          padding: '4px 10px',
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 4,
                          border: 'none',
                          backgroundColor: countMode === 'detail' ? '#0f766e' : 'transparent',
                          color: countMode === 'detail' ? '#ffffff' : '#64748b',
                          cursor: 'pointer',
                        }}
                      >
                        Đếm 9 mệnh giá
                      </button>
                    </div>
                  </div>

                  {countMode === 'quick' ? (
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <div style={{ flex: 1, position: 'relative' }}>
                        <input
                          type="number"
                          min={0}
                          max={Number.MAX_SAFE_INTEGER}
                          step={1}
                          value={quickCashAmount === 0 ? '' : quickCashAmount}
                          onChange={(e) => setQuickCashAmount(Math.max(0, parseInt(e.target.value, 10) || 0))}
                          placeholder="Nhập tổng số tiền thực đếm..."
                          style={{
                            width: '100%',
                            height: 42,
                            padding: '0 36px 0 12px',
                            fontSize: 16,
                            fontWeight: 700,
                            color: '#0f172a',
                            borderRadius: 6,
                            border: '1.5px solid #0f766e',
                            outline: 'none',
                            boxSizing: 'border-box',
                            fontFamily: 'inherit',
                            fontVariantNumeric: 'tabular-nums',
                          }}
                          autoFocus
                        />
                        <span style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)', fontWeight: 600, color: '#64748b' }}>
                          đ
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setQuickCashAmount(expectedCash)}
                        style={{
                          height: 42,
                          padding: '0 12px',
                          borderRadius: 6,
                          border: '1px solid #cbd5e1',
                          backgroundColor: '#f8fafc',
                          color: '#334155',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 4,
                        }}
                        title="Gán bằng đúng tiền lý thuyết hệ thống"
                      >
                        <span>Khớp lý thuyết</span>
                      </button>
                    </div>
                  ) : (
                    <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflow: 'hidden' }}>
                      <div style={{ padding: '8px 10px', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '6px 10px' }}>
                        {DENOMINATIONS.map((denom) => {
                          const count = counts[denom] || 0;
                          const totalLine = denom * count;
                          return (
                            <div
                              key={denom}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                padding: '4px 6px',
                                borderRadius: 6,
                                backgroundColor: count > 0 ? '#f8fafc' : '#ffffff',
                                border: count > 0 ? '1px solid #94a3b8' : '1px solid #e2e8f0',
                              }}
                            >
                              <span style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
                                {denom >= 1000 ? `${denom / 1000}k` : denom}
                              </span>
                              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                <input
                                  type="number"
                                  min={0}
                                  max={Number.MAX_SAFE_INTEGER}
                                  step={1}
                                  value={count === 0 ? '' : count}
                                  onChange={(e) => handleCountChange(denom, Math.max(0, parseInt(e.target.value, 10) || 0))}
                                  placeholder="0"
                                  style={{
                                    width: 48,
                                    padding: '2px 4px',
                                    textAlign: 'right',
                                    fontSize: 12,
                                    borderRadius: 4,
                                    border: '1px solid #cbd5e1',
                                    fontFamily: 'inherit',
                                    fontVariantNumeric: 'tabular-nums',
                                  }}
                                />
                                <span style={{ fontSize: 10.5, color: '#64748b', minWidth: 38, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                                  {totalLine > 0 ? `${(totalLine / 1000).toLocaleString('vi-VN')}k` : '0'}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* CỘT PHẢI: ĐỐI SOÁT, BÀN GIAO & GIẢI TRÌNH */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                {/* 3. BẢNG ĐỐI SOÁT CHÊNH LỆCH KÉT */}
                <div
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: '12px 14px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontWeight: 700, fontSize: 13, color: '#0f172a' }}>Đối soát tiền mặt két</span>
                    <span style={{ fontSize: 11.5, color: '#64748b' }}>
                      (Đầu ca + Bán TM + Thu - Chi)
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: '#475569' }}>Tiền lý thuyết hệ thống:</span>
                    <span style={{ fontWeight: 700, color: '#1e293b', fontVariantNumeric: 'tabular-nums' }}>
                      {expectedCash.toLocaleString('vi-VN')} đ
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13 }}>
                    <span style={{ color: '#475569' }}>Tiền thực tế trong két:</span>
                    <span style={{ fontWeight: 800, color: '#0f172a', fontSize: 15, fontVariantNumeric: 'tabular-nums' }}>
                      {actualCashCounted.toLocaleString('vi-VN')} đ
                    </span>
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: 8,
                      borderTop: '1px dashed #cbd5e1',
                      fontSize: 13,
                      fontWeight: 700,
                    }}
                  >
                    <span style={{ color: '#334155' }}>Chênh lệch:</span>
                    <span
                      style={{
                        padding: '3px 8px',
                        borderRadius: 6,
                        fontSize: 12.5,
                        fontVariantNumeric: 'tabular-nums',
                        backgroundColor: !requiresDiscrepancyReason ? '#ffffff' : discrepancy > 0 ? '#ffffff' : '#fef2f2',
                        color: !requiresDiscrepancyReason ? '#0f766e' : discrepancy > 0 ? '#1d4ed8' : '#b91c1c',
                        border: !requiresDiscrepancyReason ? '1px solid #cbd5e1' : discrepancy > 0 ? '1px solid #cbd5e1' : '1px solid #fecaca',
                      }}
                    >
                      {discrepancy > 0 ? `+${discrepancy.toLocaleString('vi-VN')}` : discrepancy.toLocaleString('vi-VN')} đ
                      {discrepancy === 0
                        ? ' (Khớp 100%)'
                        : isMinorDiscrepancy
                          ? ' (Lệch nhỏ < 1.000đ)'
                          : discrepancy > 0
                            ? ' (Thừa)'
                            : ' (Thiếu)'}
                    </span>
                  </div>

                  {requiresDiscrepancyReason && (
                    <div style={{ marginTop: 4 }}>
                      <label className="modal-label" style={{ fontSize: 12, color: '#b91c1c' }}>
                        Lý do chênh lệch (*)
                        {!discrepancyReason.trim() && <span style={{ fontSize: 11, fontWeight: 500, color: '#b91c1c' }}> — Bắt buộc nhập giải trình (lệch ≥ 1.000đ)</span>}
                      </label>
                      <textarea
                        value={discrepancyReason}
                        onChange={(e) => setDiscrepancyReason(e.target.value)}
                        maxLength={500}
                        rows={2}
                        className="modal-input"
                        aria-required="true"
                        placeholder="Mô tả nguyên nhân thừa hoặc thiếu tiền trong két..."
                        style={{ fontSize: 12.5 }}
                      />
                    </div>
                  )}
                </div>

                {/* 4. PHÂN BỔ BÀN GIAO TIỀN MẶT */}
                <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 14px', backgroundColor: '#ffffff' }}>
                  <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 8, color: '#0f172a' }}>
                    Bàn giao tiền sau khi chốt ca
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div>
                      <label className="modal-label" style={{ fontSize: 11.5 }}>Để lại ca sau (*):</label>
                      <input
                        type="number"
                        min={0}
                        max={Number.MAX_SAFE_INTEGER}
                        step={1}
                        value={retainedFloat}
                        onChange={(e) => setRetainedFloat(Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="modal-input font-bold"
                        style={{ fontSize: 13, height: 36, fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}
                      />
                    </div>

                    <div>
                      <label className="modal-label" style={{ fontSize: 11.5 }}>Nộp két chủ (*):</label>
                      <input
                        type="number"
                        min={0}
                        max={Number.MAX_SAFE_INTEGER}
                        step={1}
                        value={droppedToSafe}
                        onChange={(e) => setDroppedToSafe(Math.max(0, parseInt(e.target.value, 10) || 0))}
                        className="modal-input font-bold"
                        style={{ fontSize: 13, height: 36, fontFamily: 'inherit', fontVariantNumeric: 'tabular-nums' }}
                      />
                    </div>
                  </div>

                  {!isAllocationValid && (
                    <div style={{ marginTop: 8, fontSize: 12, color: '#b91c1c', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                      <AlertTriangle size={14} color="#b91c1c" style={{ flexShrink: 0 }} />
                      <span>Tổng 2 khoản phải bằng tiền thực đếm ({actualCashCounted.toLocaleString('vi-VN')} đ). Lệch: {Math.abs(allocatedSum - actualCashCounted).toLocaleString('vi-VN')} đ.</span>
                    </div>
                  )}
                </div>

                {/* 5. CẢNH BÁO GIẢI TRÌNH KHI CHỐT CA SỚM / MUỘN (CHỈ HIỂN THỊ KHI CÓ BẤT THƯỜNG) */}
                {isEarlyOrLate && (
                  <div
                    style={{
                      padding: '10px 12px',
                      borderRadius: 8,
                      backgroundColor: '#ffffff',
                      border: '1px solid #e2e8f0',
                      borderLeft: shiftTimingStatus.type === 'EARLY' ? '3px solid #d97706' : '3px solid #dc2626',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 6,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, fontSize: 12.5, color: '#0f172a' }}>
                        <Clock size={14} color={shiftTimingStatus.type === 'EARLY' ? '#b45309' : '#b91c1c'} />
                        <span>Thời gian trực ca: {shiftTimingStatus.label}</span>
                      </div>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 700,
                          backgroundColor: '#f8fafc',
                          color: shiftTimingStatus.type === 'EARLY' ? '#b45309' : '#b91c1c',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        {shiftTimingStatus.type === 'EARLY' ? 'CHỐT CA SỚM' : 'CHỐT CA MUỘN'}
                      </span>
                    </div>

                    <div style={{ fontSize: 12, color: '#475569' }}>
                      Chốt ca <b>{shiftTimingStatus.type === 'EARLY' ? 'sớm hơn' : 'muộn hơn'}</b> khung giờ ({shiftTimingStatus.targetEndStr}). Bắt buộc nhập lý do giải trình:
                    </div>
                    <input
                      type="text"
                      value={earlyOrLateReason}
                      onChange={(e) => setEarlyOrLateReason(e.target.value)}
                      maxLength={500}
                      placeholder={`Nhập lý do ${shiftTimingStatus.type === 'EARLY' ? 'chốt ca sớm' : 'chốt ca muộn'} (Bắt buộc)...`}
                      className="modal-input"
                      style={{
                        height: 34,
                        fontSize: 12,
                        borderColor: !earlyOrLateReason.trim() ? '#cbd5e1' : '#0f766e',
                        backgroundColor: '#ffffff',
                      }}
                      required={isEarlyOrLate}
                    />
                    {!earlyOrLateReason.trim() && (
                      <div style={{ fontSize: 11, color: '#b45309', fontWeight: 500, marginTop: 2 }}>
                        * Vui lòng nhập lý do giải trình để hoàn tất chốt ca.
                      </div>
                    )}
                  </div>
                )}

                {/* 6. GHI CHÚ CA BÁN HÀNG & BÀN GIAO */}
                <div>
                  <label className="modal-label" style={{ fontSize: 11.5 }}>Ghi chú ca bán hàng / bàn giao (tùy chọn):</label>
                  <input
                    type="text"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={500}
                    className="modal-input"
                    placeholder="Ghi chú về tình hình quầy, dặn dò hoặc bàn giao ca sau..."
                    style={{ height: 34, fontSize: 12 }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Footer */}
          <div
            className="pos-modal-footer"
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              padding: '12px 20px',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '8px 16px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#475569',
                cursor: 'pointer',
              }}
            >
              Hủy bỏ
            </button>

            {isShiftOpen && (
              <button
                type="button"
                disabled={isLoading}
                onClick={handleStartClosing}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: '1px solid #d97706',
                  backgroundColor: '#fffbeb',
                  color: '#b45309',
                  fontWeight: 600,
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                }}
                title="Tạm khóa bán hàng toàn chi nhánh để đếm tiền"
              >
                <Lock size={15} />
                <span>Bắt Đầu Kiểm Đếm (Khóa Bán Quầy)</span>
              </button>
            )}

            {isShiftClosing && (
              <button
                type="button"
                disabled={isLoading}
                onClick={handleCancelClosing}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '8px 16px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  backgroundColor: '#ffffff',
                  color: '#b91c1c',
                  fontWeight: 600,
                  cursor: isLoading ? 'not-allowed' : 'pointer',
                }}
                title="Mở lại quầy để tiếp tục bán hàng"
              >
                <X size={15} />
                <span>Hủy Chốt Ca &amp; Mở Lại Bán</span>
              </button>
            )}

            <button
              type="submit"
              disabled={!isShiftClosing || isLoading || hasPending || !isAllocationValid || (requiresDiscrepancyReason && !discrepancyReason.trim()) || (isEarlyOrLate && !earlyOrLateReason.trim())}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                padding: '8px 22px',
                borderRadius: 6,
                backgroundColor: !isShiftClosing || hasPending || !isAllocationValid || (requiresDiscrepancyReason && !discrepancyReason.trim()) || (isEarlyOrLate && !earlyOrLateReason.trim()) ? '#94a3b8' : '#0f766e',
                color: '#ffffff',
                border: 'none',
                fontWeight: 600,
                cursor: !isShiftClosing || hasPending || !isAllocationValid || (requiresDiscrepancyReason && !discrepancyReason.trim()) || (isEarlyOrLate && !earlyOrLateReason.trim()) || isLoading ? 'not-allowed' : 'pointer',
              }}
            >
              <CheckCircle size={16} />
              <span>{isLoading ? 'Đang gửi...' : (isShiftClosing ? 'Xác Nhận & Hoàn Tất Đóng Ca' : 'Gửi Báo Cáo Chốt Ca Cho Chủ Cửa Hàng')}</span>
            </button>
          </div>
        </form>
      </div>
      <ConfirmDialog
        isOpen={showCancelConfirm}
        title="Hủy chốt ca & mở lại quầy bán"
        message="Bạn có chắc muốn hủy trạng thái kiểm đếm chốt ca và mở lại quầy cho các thu ngân tiếp tục bán hàng?"
        confirmLabel="Xác nhận mở lại quầy"
        cancelLabel="Quay lại"
        variant="warning"
        onConfirm={confirmCancelClosing}
        onCancel={() => setShowCancelConfirm(false)}
      />
      <ConfirmDialog
        isOpen={Boolean(pendingCancelMovementId)}
        title="Hủy yêu cầu chi chờ duyệt"
        message="Hủy yêu cầu chi này để mở khóa chốt ca?"
        confirmLabel="Hủy yêu cầu chi"
        cancelLabel="Quay lại"
        variant="danger"
        onConfirm={confirmCancelPendingMovement}
        onCancel={() => setPendingCancelMovementId(null)}
      />
    </div>
  );
};
