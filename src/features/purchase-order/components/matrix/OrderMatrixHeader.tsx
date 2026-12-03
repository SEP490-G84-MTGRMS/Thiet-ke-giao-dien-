import type { FC } from 'react';
import { Grid } from 'lucide-react';

export interface MatrixDaySummary {
  openDays: number;
  finalizedDays: number;
  lockedDays: number;
}

interface OrderMatrixHeaderProps {
  /** @deprecated Matrix không còn 1 status DRAFT toàn màn — dùng daySummary */
  status?: string;
  daySummary?: MatrixDaySummary;
  onBack: () => void;
  onSave?: () => void;
  title?: string;
  readOnly?: boolean;
  isSaving?: boolean;
  saveDisabled?: boolean;
  saveDisabledReason?: string;
  isStoreOwner?: boolean;
  onSwitchScreen?: () => void;
  switchScreenLabel?: string;
}

export const OrderMatrixHeader: FC<OrderMatrixHeaderProps> = ({
  status,
  daySummary,
  onBack,
  onSave,
  title,
  readOnly = false,
  isSaving = false,
  saveDisabled = false,
  saveDisabledReason,
  isStoreOwner = true,
  onSwitchScreen,
  switchScreenLabel,
}) => {
  const summaryLabel = daySummary
    ? daySummary.finalizedDays > 0 || daySummary.lockedDays > 0
      ? `${daySummary.openDays} ngày còn mở · ${daySummary.finalizedDays} đã chốt · ${daySummary.lockedDays} khóa`
      : `${daySummary.openDays} ngày còn mở`
    : null;
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 12,
        marginBottom: 4,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
        <h1
          style={{
            fontSize: 22,
            fontWeight: 800,
            color: 'var(--text-main)',
            margin: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Grid size={22} style={{ color: 'var(--blue-primary)' }} />
          {title || (readOnly ? 'Chi Tiết Đơn Đặt Hàng' : 'Đề xuất đặt hàng')}
        </h1>

        {/* Nút chuyển đổi nhanh giữa màn Store Owner và Employee để test không cần login */}
        {onSwitchScreen && switchScreenLabel && (
          <button
            type="button"
            onClick={onSwitchScreen}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '5px 14px',
              fontSize: 12,
              fontWeight: 700,
              borderRadius: 10,
              border: isStoreOwner ? '1.5px solid #3b82f6' : '1.5px solid #f59e0b',
              backgroundColor: isStoreOwner ? '#eff6ff' : '#fffbeb',
              color: isStoreOwner ? '#1d4ed8' : '#b45309',
              cursor: 'pointer',
              boxShadow: '0 1px 4px rgba(0,0,0,0.08)',
              transition: 'all 0.15s ease',
            }}
            title={
              isStoreOwner
                ? 'Bấm để chuyển sang màn hình Nhân viên nhập số lượng đề xuất'
                : 'Bấm để chuyển sang màn hình Chủ cửa hàng xem và điều chỉnh'
            }
          >
            <span>{switchScreenLabel}</span>
          </button>
        )}
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        {!readOnly && onSave && (
          <button
            type="button"
            onClick={onSave}
            disabled={isSaving || saveDisabled}
            className="po-btn po-btn-primary"
            style={{
              height: 32,
              padding: '0 16px',
              opacity: isSaving || saveDisabled ? 0.55 : 1,
              cursor: isSaving ? 'wait' : saveDisabled ? 'not-allowed' : 'pointer',
            }}
            title={
              saveDisabled
                ? saveDisabledReason || 'Không lưu được vì còn ô dưới MOQ'
                : isStoreOwner
                ? 'Lưu bản thảo ma trận đặt hàng'
                : 'Lưu số lượng đề xuất của nhân viên'
            }
          >
            <span>{isSaving ? 'Đang lưu...' : isStoreOwner ? 'Lưu Bản Thảo' : 'Lưu Đề Xuất'}</span>
          </button>
        )}

        {readOnly && (
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: '4px 12px',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: '#f1f5f9',
              color: '#475569',
              border: '1px solid #cbd5e1',
            }}
          >
            Chế độ: <b>Chỉ xem (Chi tiết)</b>
          </span>
        )}

        {summaryLabel ? (
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: '4px 12px',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: daySummary && daySummary.finalizedDays > 0 ? '#ecfdf5' : 'var(--bg-soft-blue)',
              color: daySummary && daySummary.finalizedDays > 0 ? '#047857' : 'var(--blue-primary)',
              border: `1px solid ${daySummary && daySummary.finalizedDays > 0 ? '#a7f3d0' : 'var(--blue-border)'}`,
            }}
            title="Trạng thái theo từng ngày giao, không phải cả ma trận"
          >
            {summaryLabel}
          </span>
        ) : status && status.toUpperCase() !== 'DRAFT' ? (
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              padding: '4px 12px',
              borderRadius: 'var(--radius-pill)',
              backgroundColor: 'var(--bg-soft-blue)',
              color: 'var(--blue-primary)',
              border: '1px solid var(--blue-border)',
            }}
          >
            {status}
          </span>
        ) : null}

        <button
          type="button"
          onClick={onBack}
          className="po-btn po-btn-secondary"
          style={{ height: 32, padding: '0 14px' }}
          title="Quay lại danh sách PO"
        >
          <span>Quay lại</span>
        </button>
      </div>
    </div>
  );
};
