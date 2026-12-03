import type { FC } from 'react';
import { X, Printer, Ban, ExternalLink } from 'lucide-react';
import type { LedgerTransaction } from '../types/cashbook.types';
import { formatMoney } from '../../finance/utils/formatters';

interface CashbookTransactionDetailModalProps {
  isOpen: boolean;
  transaction: LedgerTransaction | null;
  onClose: () => void;
  onPrint?: (tx: LedgerTransaction) => void;
  onVoid?: (tx: LedgerTransaction) => void;
  onNavigateSource?: (tx: LedgerTransaction) => void;
  canNavigateSource?: boolean;
  sourceLinkLabel?: string;
}

const SOURCE_LABELS: Record<string, string> = {
  SERVICE_OPEX: 'Chi phí vận hành',
  CRM_DEBT: 'Thu nợ khách hàng',
  TAX_SNAPSHOT: 'Nộp thuế',
  INTERNAL_TRANSFER: 'Chuyển quỹ nội bộ',
  POS_RETAIL: 'Bán hàng POS',
};

const TAX_TREATMENT_LABELS: Record<string, string> = {
  TaxableRevenue: 'Doanh thu chịu thuế',
  NonTaxableReceipt: 'Khoản thu không tính thuế',
  DeductibleExpense: 'Chi phí được trừ thuế',
  NonDeductibleExpense: 'Chi phí không được trừ thuế',
  ReviewRequired: 'Chờ phân loại thuế',
  TaxPayment: 'Nộp thuế',
  InternalTransfer: 'Điều chuyển nội bộ (không tính thuế)',
};

const COUNTERPARTY_TYPE_LABELS: Record<string, string> = {
  CUSTOMER: 'Khách hàng',
  SUPPLIER: 'Nhà cung cấp',
  EMPLOYEE: 'Nhân viên',
  TAX_AUTHORITY: 'Cơ quan thuế',
  INTERNAL: 'Nội bộ',
  OTHER: 'Khác',
};

/**
 * Displays complete metadata, full description, tax classification, and actions for a cashbook entry.
 */
export const CashbookTransactionDetailModal: FC<CashbookTransactionDetailModalProps> = ({
  isOpen,
  transaction,
  onClose,
  onPrint,
  onVoid,
  onNavigateSource,
  canNavigateSource = false,
  sourceLinkLabel = 'Mở chứng từ gốc',
}) => {
  if (!isOpen || !transaction) return null;

  const isAdjustment = transaction.transactionType === 'ADJUSTMENT';
  const isReceipt =
    transaction.transactionType === 'RECEIPT' || (isAdjustment && transaction.amount >= 0);
  const isVoided = Boolean(transaction.isVoided);
  const isComp = Boolean(transaction.isCompensating);
  const canVoid =
    !isVoided &&
    !isComp &&
    Boolean(onVoid) &&
    !transaction.isAutomated &&
    (!transaction.sourceType || transaction.sourceType === 'MANUAL');

  const typeLabel = isAdjustment
    ? isReceipt
      ? 'Điều chỉnh tăng (Thu)'
      : 'Điều chỉnh giảm (Chi)'
    : isReceipt
    ? 'Phiếu thu tiền'
    : 'Phiếu chi tiền';

  const statusLabel = isVoided
    ? 'Đã hủy (Gạch bỏ)'
    : isComp
    ? 'Bút toán đảo hủy'
    : 'Đã ghi sổ';

  const sourceLabel =
    (transaction.sourceModuleName && SOURCE_LABELS[transaction.sourceModuleName]) ||
    (transaction.isAutomated ? 'Hệ thống tự động' : 'Phiếu lập thủ công');

  const taxLabel = transaction.taxTreatment
    ? TAX_TREATMENT_LABELS[transaction.taxTreatment] || transaction.taxTreatment
    : 'Không áp dụng';

  const isShiftCounterparty =
    /^CA-/i.test((transaction.counterpartyName || '').trim()) ||
    /^CA-/i.test((transaction.referenceDocId || '').trim());

  const counterpartyTypeLabel = isShiftCounterparty
    ? 'Ca bán hàng'
    : transaction.counterpartyType
    ? COUNTERPARTY_TYPE_LABELS[transaction.counterpartyType] || transaction.counterpartyType
    : '';

  const formattedTime = new Date(transaction.createdAt).toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const cleanDesc = (transaction.description || '')
    .replace(/^\[BÚT TOÁN GẠCH BỎ\]\s*/i, '')
    .trim();

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div
        className="cb-modal-container"
        style={{ maxWidth: 620 }}
        role="dialog"
        aria-modal="true"
        aria-label="Chi tiết giao dịch sổ quỹ"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cb-modal-header">
          <div className="cb-modal-title-wrap">
            <div>
              <h2 className="cb-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>Chi tiết giao dịch</span>
                <span
                  style={{
                    fontFamily: 'var(--font-mono, monospace)',
                    fontSize: 13,
                    fontWeight: 600,
                    color: '#0f766e',
                  }}
                >
                  {transaction.transactionCode}
                </span>
              </h2>
              <p className="cb-modal-subtitle">
                {typeLabel} · {formattedTime}
              </p>
            </div>
          </div>
          <button
            type="button"
            className="cb-modal-close-btn"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={18} />
          </button>
        </div>

        <div className="cb-modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {/* Amount & balance strip */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr auto',
              gap: 12,
              alignItems: 'center',
              padding: '12px 14px',
              borderRadius: 8,
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
            }}
          >
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Số tiền giao dịch</div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 800,
                  fontVariantNumeric: 'tabular-nums',
                  color: isReceipt ? '#0f766e' : '#b91c1c',
                  textDecoration: isVoided ? 'line-through' : 'none',
                  marginTop: 2,
                }}
              >
                {isReceipt ? '+' : '-'}
                {formatMoney(Math.abs(transaction.amount))}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Tồn quỹ sau giao dịch</div>
              <div
                style={{
                  fontSize: 15,
                  fontWeight: 700,
                  fontVariantNumeric: 'tabular-nums',
                  color: '#0f172a',
                  marginTop: 2,
                }}
              >
                {formatMoney(transaction.balanceAfter)}
              </div>
            </div>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12, fontWeight: 600, color: isVoided ? '#64748b' : isComp ? '#b45309' : '#0f766e' }}>
              <span
                style={{
                  width: 7,
                  height: 7,
                  borderRadius: '50%',
                  background: isVoided ? '#94a3b8' : isComp ? '#d97706' : '#0f766e',
                }}
              />
              <span>{statusLabel}</span>
            </div>
          </div>

          {/* 2-column detail grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
              gap: '10px 18px',
              fontSize: 13,
            }}
          >
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Tài khoản quỹ</div>
              <div style={{ color: '#0f172a', fontWeight: 600, marginTop: 2 }}>{transaction.accountName}</div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Đối tượng</div>
              <div style={{ color: '#0f172a', fontWeight: 600, marginTop: 2 }}>
                {transaction.counterpartyName || '—'}
                {counterpartyTypeLabel ? (
                  <span style={{ color: '#64748b', fontWeight: 500 }}> ({counterpartyTypeLabel})</span>
                ) : null}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Danh mục / Nguồn</div>
              <div style={{ color: '#0f172a', fontWeight: 500, marginTop: 2 }}>
                {transaction.category || sourceLabel}
                {transaction.category && transaction.category !== sourceLabel ? (
                  <span style={{ color: '#64748b' }}> · {sourceLabel}</span>
                ) : null}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Phân loại thuế</div>
              <div style={{ color: '#0f172a', fontWeight: 500, marginTop: 2 }}>{taxLabel}</div>
              {transaction.taxTreatmentReason && (
                <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>
                  {transaction.taxTreatmentReason}
                </div>
              )}
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Người lập phiếu</div>
              <div style={{ color: '#0f172a', fontWeight: 500, marginTop: 2 }}>
                {transaction.createdBy || 'Hệ thống'}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600 }}>Chứng từ liên kết</div>
              <div style={{ marginTop: 2 }}>
                {transaction.referenceDocId ? (
                  canNavigateSource && onNavigateSource ? (
                    <button
                      type="button"
                      onClick={() => {
                        onClose();
                        onNavigateSource(transaction);
                      }}
                      style={{
                        border: 'none',
                        background: 'none',
                        padding: 0,
                        color: '#0f766e',
                        fontWeight: 600,
                        fontSize: 13,
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                      }}
                    >
                      <span>{transaction.referenceDocId}</span>
                      <ExternalLink size={12} />
                    </button>
                  ) : (
                    <span style={{ fontFamily: 'var(--font-mono, monospace)', color: '#334155', fontWeight: 600 }}>
                      {transaction.referenceDocId}
                    </span>
                  )
                ) : canNavigateSource && onNavigateSource ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onNavigateSource(transaction);
                    }}
                    style={{
                      border: 'none',
                      background: 'none',
                      padding: 0,
                      color: '#0f766e',
                      fontWeight: 600,
                      fontSize: 12.5,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <span>{sourceLinkLabel}</span>
                    <ExternalLink size={12} />
                  </button>
                ) : (
                  <span style={{ color: '#94a3b8' }}>—</span>
                )}
              </div>
            </div>
          </div>

          {/* Full Description */}
          <div>
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, marginBottom: 4 }}>
              Diễn giải chi tiết
            </div>
            <div
              style={{
                padding: '10px 12px',
                borderRadius: 8,
                border: '1px solid #e2e8f0',
                background: '#ffffff',
                fontSize: 13,
                color: '#1e293b',
                lineHeight: 1.5,
                maxHeight: 140,
                overflowY: 'auto',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {cleanDesc || 'Không có diễn giải bổ sung.'}
            </div>
          </div>

          {isVoided && transaction.voidReason && (
            <div
              style={{
                padding: '9px 12px',
                borderRadius: 8,
                border: '1px solid #fecaca',
                background: '#fef2f2',
                color: '#991b1b',
                fontSize: 12.5,
              }}
            >
              <strong>Lý do hủy phiếu:</strong> {transaction.voidReason}
            </div>
          )}
        </div>

        <div className="cb-modal-footer" style={{ justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', gap: 8 }}>
            {canVoid && (
              <button
                type="button"
                className="po-btn po-btn-secondary"
                style={{ color: '#dc2626', borderColor: '#fecaca' }}
                onClick={() => {
                  onClose();
                  onVoid?.(transaction);
                }}
              >
                <Ban size={14} />
                <span>Hủy bút toán</span>
              </button>
            )}
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="cb-btn cb-btn-outline" onClick={onClose}>
              Đóng
            </button>
            {onPrint && (
              <button
                type="button"
                className="po-btn po-btn-primary"
                onClick={() => {
                  onClose();
                  onPrint(transaction);
                }}
              >
                <Printer size={14} />
                <span>In phiếu</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
