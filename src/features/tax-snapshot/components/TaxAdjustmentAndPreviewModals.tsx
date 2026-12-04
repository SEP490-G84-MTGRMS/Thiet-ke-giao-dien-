import { useEffect, useMemo, useState } from 'react';
import type { FC, FormEvent } from 'react';
import { Code2, FileCheck2, FilePlus2, Printer, X } from 'lucide-react';
import {
  getAdjustmentRevenueDelta,
  parseOrderYearQuarter,
  type SimpleRevenueRow,
  type SimpleTaxCalculation,
  type SimpleTaxProfile,
} from '../utils/simpleTaxExport';
import { getNextEInvoiceNumber } from '../utils/eInvoiceExport';

const MODAL_BACKDROP: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1250,
  padding: 16,
};

const INPUT_STYLE: React.CSSProperties = {
  width: '100%',
  height: 36,
  padding: '0 10px',
  borderRadius: 7,
  border: '1px solid #cbd5e1',
  fontSize: 13,
  boxSizing: 'border-box',
};

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

function formatSignedVnd(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded.toLocaleString('vi-VN')} đ`;
  return `${rounded.toLocaleString('vi-VN')} đ`;
}

/* ========================================================================== */
/* 1. MODAL LẬP MỚI HÓA ĐƠN ĐIỀU CHỈNH / THAY THẾ                             */
/* ========================================================================== */
export interface CreateAdjustmentPayload {
  orderCode: string;
  orderDate: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerTaxCode: string;
  paymentMethod: string;
  amount: number;
  vatTaxable: boolean;
  invoiceSymbol: string;
  invoiceNumber: string;
  invoiceDate: string;
  nature: 'Adjusted' | 'Replaced';
  relatedInvoiceId: string;
  relatedInvoiceSymbol: string;
  relatedInvoiceNumber: string;
  relatedInvoiceDate: string;
  relatedInvoiceAmount: number;
  declaredYear: number | null;
  declaredQuarter: number | null;
  adjustmentReason: string;
  status: 'Issued';
  submissionStatus: 'Drafted';
}

interface CreateAdjustmentInvoiceModalProps {
  isOpen: boolean;
  allRevenues: SimpleRevenueRow[];
  preselectedOriginal?: SimpleRevenueRow | null;
  defaultSymbol: string;
  defaultAttachToQuarter?: { year: number; quarter: number } | null;
  onClose: () => void;
  onCreate: (payload: CreateAdjustmentPayload) => Promise<void>;
}

/**
 * Creates a standalone Adjusted or Replaced e-invoice linked to an issued original invoice,
 * with live revenue-delta preview and optional direct attachment to the original quarter's 01/CNKD.
 */
export const CreateAdjustmentInvoiceModal: FC<CreateAdjustmentInvoiceModalProps> = ({
  isOpen,
  allRevenues,
  preselectedOriginal,
  defaultSymbol,
  defaultAttachToQuarter,
  onClose,
  onCreate,
}) => {
  const issuedOriginals = useMemo(
    () =>
      allRevenues.filter(
        (r) => r.nature === 'Original' && r.status !== 'Excluded' && Boolean(r.invoiceNumber)
      ),
    [allRevenues]
  );

  const [originalId, setOriginalId] = useState('');
  const [nature, setNature] = useState<'Adjusted' | 'Replaced'>('Adjusted');
  const [adjustDirection, setAdjustDirection] = useState<'increase' | 'decrease'>('increase');
  const [amountInput, setAmountInput] = useState('');
  const [invoiceSymbol, setInvoiceSymbol] = useState(defaultSymbol);
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [reason, setReason] = useState('');
  const [attachNow, setAttachNow] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const chosen = preselectedOriginal || issuedOriginals[0] || null;
    setOriginalId(chosen?.id || '');
    setNature('Adjusted');
    setAdjustDirection('increase');
    setAmountInput('');
    setInvoiceSymbol(chosen?.invoiceSymbol || defaultSymbol);
    setInvoiceNumber(getNextEInvoiceNumber(allRevenues));
    setInvoiceDate(new Date().toISOString().slice(0, 10));
    setReason('');
    setAttachNow(true);
  }, [isOpen, preselectedOriginal, issuedOriginals, defaultSymbol, allRevenues]);

  if (!isOpen) return null;

  const selectedOriginal = issuedOriginals.find((r) => r.id === originalId) || null;
  const origPeriod = selectedOriginal
    ? parseOrderYearQuarter(selectedOriginal.invoiceDate || selectedOriginal.orderDate)
    : null;
  const targetPeriod = defaultAttachToQuarter || origPeriod;

  const numericValue = Number(amountInput.replace(/\D/g, '')) || 0;
  const signedAmount =
    nature === 'Adjusted'
      ? adjustDirection === 'decrease'
        ? -numericValue
        : numericValue
      : numericValue;

  const revenueDelta =
    nature === 'Adjusted'
      ? signedAmount
      : selectedOriginal
        ? signedAmount - Number(selectedOriginal.amount || 0)
        : 0;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (!selectedOriginal || numericValue <= 0) return;
    setIsSaving(true);
    try {
      const prefix = nature === 'Adjusted' ? 'DC' : 'TT';
      const dateTag = invoiceDate.replace(/-/g, '').slice(2, 8);
      await onCreate({
        orderCode: `${prefix}-${dateTag}-${invoiceNumber.slice(-3)}`,
        orderDate: invoiceDate,
        branchId: selectedOriginal.branchId,
        branchName: selectedOriginal.branchName,
        customerName: selectedOriginal.customerName,
        customerTaxCode: selectedOriginal.customerTaxCode || '',
        paymentMethod: selectedOriginal.paymentMethod || 'Chuyển khoản',
        amount: signedAmount,
        vatTaxable: selectedOriginal.vatTaxable !== false,
        invoiceSymbol: invoiceSymbol.trim() || defaultSymbol,
        invoiceNumber: invoiceNumber.trim(),
        invoiceDate,
        nature,
        relatedInvoiceId: selectedOriginal.id,
        relatedInvoiceSymbol: selectedOriginal.invoiceSymbol,
        relatedInvoiceNumber: selectedOriginal.invoiceNumber,
        relatedInvoiceDate: selectedOriginal.invoiceDate || selectedOriginal.orderDate,
        relatedInvoiceAmount: Number(selectedOriginal.amount || 0),
        declaredYear: attachNow && targetPeriod ? targetPeriod.year : null,
        declaredQuarter: attachNow && targetPeriod ? targetPeriod.quarter : null,
        adjustmentReason:
          reason.trim() ||
          (nature === 'Adjusted'
            ? `Điều chỉnh ${adjustDirection === 'decrease' ? 'giảm' : 'tăng'} cho HĐ ${selectedOriginal.invoiceNumber}`
            : `Thay thế HĐ ${selectedOriginal.invoiceNumber}`),
        status: 'Issued',
        submissionStatus: 'Drafted',
      });
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div role="presentation" style={MODAL_BACKDROP} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Lập hóa đơn điều chỉnh hoặc thay thế"
        style={{ width: '100%', maxWidth: 620, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)', overflow: 'hidden' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FilePlus2 size={17} color="#0f766e" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Lập hóa đơn điều chỉnh / thay thế
            </h2>
          </div>
          <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Step 1: Select Original Invoice */}
          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
              1. Chọn hóa đơn gốc bị sai sót <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              required
              className="po-ctrl-select"
              style={{ width: '100%', height: 36 }}
              value={originalId}
              onChange={(e) => {
                setOriginalId(e.target.value);
                const found = issuedOriginals.find((r) => r.id === e.target.value);
                if (found && nature === 'Replaced') {
                  setAmountInput(String(Math.round(found.amount)));
                }
              }}
            >
              {issuedOriginals.length === 0 ? (
                <option value="">Chưa có hóa đơn gốc nào được lập</option>
              ) : (
                issuedOriginals.map((inv) => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoiceSymbol} · {inv.invoiceNumber} ({inv.invoiceDate || inv.orderDate}) — {inv.branchName} — {formatVnd(inv.amount)}
                  </option>
                ))
              )}
            </select>
            {selectedOriginal && (
              <div style={{ marginTop: 6, padding: '8px 10px', borderRadius: 7, background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: 12, color: '#475569', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 }}>
                <span>
                  Khách: <strong style={{ color: '#0f172a' }}>{selectedOriginal.customerName}</strong>
                </span>
                <span>
                  Giá trị HĐ gốc: <strong style={{ color: '#0f172a' }}>{formatVnd(selectedOriginal.amount)}</strong>
                  {origPeriod ? ` (Quý ${origPeriod.quarter}/${origPeriod.year})` : ''}
                </span>
              </div>
            )}
          </div>

          {/* Step 2: Nature & Values */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                2. Tính chất hóa đơn <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <select
                className="po-ctrl-select"
                style={{ width: '100%', height: 36 }}
                value={nature}
                onChange={(e) => {
                  const next = e.target.value as 'Adjusted' | 'Replaced';
                  setNature(next);
                  if (next === 'Replaced' && selectedOriginal) {
                    setAmountInput(String(Math.round(selectedOriginal.amount)));
                  } else {
                    setAmountInput('');
                  }
                }}
              >
                <option value="Adjusted">Hóa đơn điều chỉnh (ghi phần chênh lệch)</option>
                <option value="Replaced">Hóa đơn thay thế (ghi tổng tiền đúng mới)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                {nature === 'Adjusted' ? 'Số tiền điều chỉnh (VNĐ)' : 'Tổng tiền HĐ thay thế mới (VNĐ)'}{' '}
                <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                {nature === 'Adjusted' && (
                  <select
                    aria-label="Chiều điều chỉnh"
                    className="po-ctrl-select"
                    style={{ width: 92, height: 36, flexShrink: 0 }}
                    value={adjustDirection}
                    onChange={(e) => setAdjustDirection(e.target.value as 'increase' | 'decrease')}
                  >
                    <option value="increase">+ Tăng</option>
                    <option value="decrease">- Giảm</option>
                  </select>
                )}
                <input
                  type="text"
                  required
                  inputMode="numeric"
                  placeholder={nature === 'Adjusted' ? 'VD: 2.000.000' : 'VD: 120.000.000'}
                  value={numericValue > 0 ? numericValue.toLocaleString('vi-VN') : ''}
                  onChange={(e) => setAmountInput(e.target.value.replace(/\D/g, ''))}
                  style={{ ...INPUT_STYLE, textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums' }}
                />
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Ký hiệu HĐ mới <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input type="text" required value={invoiceSymbol} onChange={(e) => setInvoiceSymbol(e.target.value)} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Số HĐ mới (tự động)
              </label>
              <input
                type="text"
                readOnly
                value={invoiceNumber}
                title="Số hóa đơn do hệ thống tự động cấp tăng dần liên tục"
                style={{
                  ...INPUT_STYLE,
                  background: '#f8fafc',
                  color: '#0f172a',
                  fontFamily: 'monospace',
                  fontWeight: 700,
                  cursor: 'not-allowed',
                }}
              />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Ngày lập HĐ mới <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input type="date" required value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} style={INPUT_STYLE} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Lý do điều chỉnh / thay thế</label>
            <input
              type="text"
              placeholder="VD: Ghi sai số lượng/đơn giá, khách trả lại hàng..."
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              style={INPUT_STYLE}
            />
          </div>

          {/* Live Revenue Delta Preview */}
          {selectedOriginal && numericValue > 0 && (
            <div style={{ padding: '10px 12px', borderRadius: 8, background: '#f0fdfa', border: '1px solid #99f6e4', fontSize: 12.5, display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ color: '#115e59' }}>
                Chênh lệch doanh thu tác động về kỳ gốc{' '}
                <strong>{targetPeriod ? `Quý ${targetPeriod.quarter}/${targetPeriod.year}` : ''}</strong>:
              </span>
              <strong style={{ fontSize: 14, color: revenueDelta >= 0 ? '#0f766e' : '#b91c1c', fontVariantNumeric: 'tabular-nums' }}>
                {formatSignedVnd(revenueDelta)}
              </strong>
            </div>
          )}

          {targetPeriod && (
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#334155', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={attachNow}
                onChange={(e) => setAttachNow(e.target.checked)}
                style={{ accentColor: '#0f766e', width: 15, height: 15 }}
              />
              <span>
                Đưa ngay vào tờ khai kỳ gốc <strong>Quý {targetPeriod.quarter}/{targetPeriod.year}</strong> (có thể bỏ chọn để thêm sau ở tab Tờ khai)
              </span>
            </label>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
            <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>Bỏ qua</button>
            <button type="submit" disabled={isSaving || !selectedOriginal || numericValue <= 0} className="po-btn po-btn-primary">
              {isSaving ? 'Đang tạo...' : 'Lưu hóa đơn'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 2. MODAL THÊM HÓA ĐƠN ĐIỀU CHỈNH / THAY THẾ VÀO TỜ KHAI QUÝ (KIOTVIET)    */
/* ========================================================================== */
interface AttachAdjustmentModalProps {
  isOpen: boolean;
  periodLabel: string;
  availableInvoices: SimpleRevenueRow[];
  onClose: () => void;
  onAttach: (invoiceIds: string[]) => Promise<void>;
}

/**
 * KiotViet-style modal to select existing Adjusted/Replaced e-invoices and include them in the quarter's 01/CNKD.
 */
export const AttachAdjustmentModal: FC<AttachAdjustmentModalProps> = ({
  isOpen,
  periodLabel,
  availableInvoices,
  onClose,
  onAttach,
}) => {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setSelectedIds([]);
  }, [isOpen]);

  if (!isOpen) return null;

  const toggleId = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleConfirm = async () => {
    if (selectedIds.length === 0) return;
    setIsSaving(true);
    try {
      await onAttach(selectedIds);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div role="presentation" style={MODAL_BACKDROP} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Thêm hóa đơn điều chỉnh thay thế vào tờ khai ${periodLabel}`}
        style={{ width: '100%', maxWidth: 920, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.24)', overflow: 'hidden' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Thêm hóa đơn điều chỉnh / thay thế vào tờ khai {periodLabel}
            </h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Chọn các hóa đơn điều chỉnh/thay thế đã lập bên tab Hóa đơn điện tử để đưa chênh lệch về đúng kỳ gốc
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto', maxHeight: 360 }}>
            <table className="po-branch-table" style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse' }}>
              <colgroup>
                <col style={{ width: 40 }} />
                <col style={{ width: 168 }} />
                <col style={{ width: 146 }} />
                <col style={{ width: 96 }} />
                <col style={{ width: 166 }} />
                <col style={{ width: 118 }} />
                <col style={{ width: 126 }} />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'center' }} />
                  <th style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>HĐ điều chỉnh / thay thế</th>
                  <th style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>Chi nhánh</th>
                  <th style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>Tính chất</th>
                  <th style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>HĐ gốc liên quan</th>
                  <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Giá trị mới</th>
                  <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Chênh lệch (Δ DT)</th>
                </tr>
              </thead>
              <tbody>
                {availableInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                      Không còn hóa đơn điều chỉnh / thay thế nào chưa gắn kỳ. Bạn có thể lập thêm tại tab Hóa đơn điện tử.
                    </td>
                  </tr>
                ) : (
                  availableInvoices.map((inv) => {
                    const delta = getAdjustmentRevenueDelta(inv);
                    const checked = selectedIds.includes(inv.id);
                    return (
                      <tr key={inv.id} onClick={() => toggleId(inv.id)} style={{ cursor: 'pointer', background: checked ? '#f0fdfa' : undefined }}>
                        <td style={{ textAlign: 'center' }}>
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleId(inv.id)}
                            onClick={(e) => e.stopPropagation()}
                            style={{ accentColor: '#0f766e', width: 15, height: 15 }}
                          />
                        </td>
                        <td>
                          <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5, color: '#0369a1' }}>
                            {inv.invoiceSymbol} · {inv.invoiceNumber}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>Ngày: {inv.invoiceDate || inv.orderDate}</div>
                        </td>
                        <td style={{ fontSize: 12.5 }}>{inv.branchName}</td>
                        <td style={{ textAlign: 'center' }}>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: inv.nature === 'Adjusted' ? '#fef3c7' : '#e0e7ff', color: inv.nature === 'Adjusted' ? '#92400e' : '#3730a3' }}>
                            {inv.nature === 'Adjusted' ? 'Điều chỉnh' : 'Thay thế'}
                          </span>
                        </td>
                        <td>
                          <div style={{ fontFamily: 'monospace', fontSize: 12, color: '#334155' }}>
                            {inv.relatedInvoiceSymbol} · {inv.relatedInvoiceNumber || '—'}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>
                            {inv.relatedInvoiceDate || '—'} · Gốc {formatVnd(inv.relatedInvoiceAmount || 0)}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatVnd(inv.amount)}
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: delta >= 0 ? '#0f766e' : '#b91c1c', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatSignedVnd(delta)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #e2e8f0', gap: 8 }}>
            <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>Bỏ qua</button>
            <button
              type="button"
              disabled={isSaving || selectedIds.length === 0}
              className="po-btn po-btn-primary"
              onClick={() => void handleConfirm()}
            >
              {isSaving ? 'Đang thêm...' : `Thêm vào tờ khai (${selectedIds.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 3. MODAL XEM TRƯỚC TỜ KHAI MẪU 01/CNKD                                     */
/* ========================================================================== */
interface TaxDeclarationPrintPreviewModalProps {
  isOpen: boolean;
  profile: SimpleTaxProfile;
  calc: SimpleTaxCalculation;
  onClose: () => void;
  onDownloadXml: () => void;
}

/**
 * Clean printable preview of Form 01/CNKD (or 01/TKN-CNKD) matching KiotViet's "Xem trước" dialog.
 */
export const TaxDeclarationPrintPreviewModal: FC<TaxDeclarationPrintPreviewModalProps> = ({
  isOpen,
  profile,
  calc,
  onClose,
  onDownloadXml,
}) => {
  if (!isOpen) return null;

  return (
    <div role="presentation" style={MODAL_BACKDROP} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Xem trước Mẫu ${calc.formCode}`}
        style={{ width: '100%', maxWidth: 780, maxHeight: '90vh', background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
      >
        <div style={{ padding: '12px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileCheck2 size={17} color="#0f766e" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Xem trước bản in — Mẫu {calc.formCode} ({calc.periodLabel})
            </h2>
          </div>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <button type="button" className="po-btn po-btn-secondary" style={{ height: 32 }} onClick={onDownloadXml}>
              <Code2 size={14} />
              <span>Tải XML (HTKK)</span>
            </button>
            <button type="button" className="po-btn po-btn-primary" style={{ height: 32 }} onClick={() => window.print()}>
              <Printer size={14} />
              <span>In / Lưu PDF</span>
            </button>
            <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ padding: '22px 28px', overflowY: 'auto', fontSize: 13, color: '#0f172a', lineHeight: 1.55 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
            <div style={{ textAlign: 'center', flex: 1 }}>
              <div style={{ fontWeight: 700 }}>CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
              <div style={{ fontWeight: 600, fontSize: 12.5 }}>Độc lập - Tự do - Hạnh phúc</div>
            </div>
            <div style={{ border: '1px solid #94a3b8', padding: '4px 10px', fontSize: 11.5, textAlign: 'center' }}>
              <strong>Mẫu số: {calc.formCode}</strong>
            </div>
          </div>

          <div style={{ textAlign: 'center', marginBottom: 14 }}>
            <div style={{ fontSize: 15.5, fontWeight: 800 }}>
              {calc.formCode === '01/TKN-CNKD'
                ? 'THÔNG BÁO DOANH THU THỰC TẾ NĂM CỦA HỘ KINH DOANH'
                : 'TỜ KHAI THUẾ ĐỐI VỚI HỘ KINH DOANH, CÁ NHÂN KINH DOANH'}
            </div>
            <div style={{ fontSize: 12.5, color: '#475569' }}>
              Kỳ tính thuế: <strong>{calc.periodLabel}</strong> · Phạm vi: <strong>{calc.scopeLabel}</strong>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', padding: 12, background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: 6, marginBottom: 14, fontSize: 12.5 }}>
            <div><strong>Người nộp thuế:</strong> {profile.taxpayerName}</div>
            <div><strong>Mã số thuế:</strong> {profile.taxCode}</div>
            <div><strong>Trụ sở chính:</strong> {profile.businessLocation}</div>
            <div><strong>Cơ quan thuế:</strong> {profile.taxAuthorityName}</div>
            <div style={{ gridColumn: '1 / -1' }}>
              <strong>Địa điểm kinh doanh hợp nhất:</strong>{' '}
              {calc.branchBreakdowns.map((b) => `${b.branchName} (${b.branchCode})`).join('; ')}
            </div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginBottom: 14 }}>
            <thead>
              <tr style={{ background: '#f1f5f9' }}>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'left' }}>Chỉ tiêu (A1. Bán trực tiếp — Phân phối hàng hóa)</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>Doanh thu (VNĐ)</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>Thuế GTGT</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>Thuế TNCN</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px' }}>1. Doanh thu chịu thuế GTGT (1%)</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.vatTaxableRevenue)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.vatAmount)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>—</td>
              </tr>
              <tr>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px' }}>2. Doanh thu không chịu thuế GTGT</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.vatNonTaxableRevenue)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>0 đ</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>—</td>
              </tr>
              <tr style={{ background: '#f8fafc', fontWeight: 700 }}>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px' }}>
                  Tổng cộng (đã trừ miễn TNCN {formatVnd(calc.pitDeductionApplied)})
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.periodRevenue)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.vatAmount)}</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right' }}>{formatVnd(calc.pitAmount)}</td>
              </tr>
            </tbody>
          </table>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
            <div style={{ fontSize: 12, color: '#475569' }}>
              {calc.adjustmentDeltaRevenue !== 0 && (
                <span>* Đã bao gồm chênh lệch từ {calc.attachedAdjustmentCount} HĐ điều chỉnh/thay thế: {formatSignedVnd(calc.adjustmentDeltaRevenue)}</span>
              )}
            </div>
            <div style={{ textAlign: 'right' }}>
              <div style={{ fontSize: 13.5 }}>
                Tổng thuế phải nộp: <strong style={{ fontSize: 16, color: '#0f766e' }}>{formatVnd(calc.totalTax)}</strong>
              </div>
              <div style={{ fontSize: 12, color: '#475569', marginTop: 12 }}>
                Người ký: <strong>{profile.signerName}</strong>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 4. MODAL XEM BẢN THỂ HIỆN HÓA ĐƠN ĐIỆN TỬ (BÁN HÀNG HKD)                  */
/* ========================================================================== */
interface EInvoicePrintPreviewModalProps {
  row: SimpleRevenueRow | null;
  profile: SimpleTaxProfile;
  onClose: () => void;
  onDownloadXml: (row: SimpleRevenueRow) => void;
}

/**
 * Clean printable representation of a Household Business Sales E-Invoice (Form 2C / 1C).
 */
export const EInvoicePrintPreviewModal: FC<EInvoicePrintPreviewModalProps> = ({
  row,
  profile,
  onClose,
  onDownloadXml,
}) => {
  if (!row) return null;

  return (
    <div role="presentation" style={MODAL_BACKDROP} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bản thể hiện hóa đơn điện tử"
        style={{ width: '100%', maxWidth: 680, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.28)', overflow: 'hidden' }}
      >
        <div style={{ padding: '12px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
            Bản thể hiện hóa đơn điện tử — {row.invoiceSymbol || profile.defaultInvoiceSymbol} · {row.invoiceNumber || 'Nháp'}
          </h2>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <button
              type="button"
              className="po-btn po-btn-secondary"
              title="Tải XML"
              aria-label="Tải XML hóa đơn điện tử"
              style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
              onClick={() => onDownloadXml(row)}
            >
              <Code2 size={15} />
            </button>
            <button
              type="button"
              className="po-btn po-btn-primary"
              title="In / Lưu PDF"
              aria-label="In hoặc lưu PDF hóa đơn điện tử"
              style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
              onClick={() => window.print()}
            >
              <Printer size={15} />
            </button>
            <button
              type="button"
              title="Đóng"
              aria-label="Đóng bản thể hiện hóa đơn điện tử"
              onClick={onClose}
              style={{ width: 32, height: 32, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div style={{ padding: '20px 26px', fontSize: 13, color: '#0f172a', lineHeight: 1.55 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', borderBottom: '2px solid #0f766e', paddingBottom: 10, marginBottom: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 800, color: '#0f766e' }}>HÓA ĐƠN BÁN HÀNG</div>
              <div style={{ fontSize: 12, color: '#475569' }}>Ngày lập: {row.invoiceDate || row.orderDate}</div>
            </div>
            <div style={{ textAlign: 'right', fontSize: 12.5 }}>
              <div>Ký hiệu: <strong style={{ fontFamily: 'monospace' }}>{row.invoiceSymbol || profile.defaultInvoiceSymbol}</strong></div>
              <div>Số: <strong style={{ fontFamily: 'monospace', color: '#b91c1c' }}>{row.invoiceNumber || 'Chưa cấp số'}</strong></div>
              {row.taxAuthorityCode && <div style={{ fontSize: 11.5, color: '#475569' }}>Mã CQT: {row.taxAuthorityCode}</div>}
            </div>
          </div>

          {row.nature !== 'Original' && (
            <div style={{ padding: '8px 12px', borderRadius: 6, background: '#fffbeb', border: '1px solid #fde68a', fontSize: 12.5, color: '#92400e', marginBottom: 12 }}>
              <strong>{row.nature === 'Adjusted' ? 'Hóa đơn điều chỉnh' : 'Hóa đơn thay thế'}</strong> cho hóa đơn gốc ký hiệu{' '}
              <strong>{row.relatedInvoiceSymbol}</strong> số <strong>{row.relatedInvoiceNumber}</strong> lập ngày{' '}
              <strong>{row.relatedInvoiceDate || '—'}</strong> (giá trị gốc {formatVnd(row.relatedInvoiceAmount || 0)}).
              {row.adjustmentReason ? ` Lý do: ${row.adjustmentReason}.` : ''}
            </div>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 16px', fontSize: 12.5, marginBottom: 12 }}>
            <div><strong>Đơn vị bán:</strong> {profile.taxpayerName}</div>
            <div><strong>MST bán:</strong> {profile.taxCode}</div>
            <div><strong>Chi nhánh xuất:</strong> {row.branchName}</div>
            <div><strong>Khách hàng:</strong> {row.customerName}</div>
            <div><strong>MST người mua:</strong> {row.customerTaxCode || '—'}</div>
            <div><strong>Thanh toán:</strong> {row.paymentMethod}</div>
          </div>

          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5, marginBottom: 14 }}>
            <thead>
              <tr style={{ background: '#f1f5f9' }}>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', width: 44 }}>STT</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'left' }}>Tên hàng hóa, dịch vụ</th>
                <th style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', width: 150 }}>Thành tiền (VNĐ)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'center' }}>1</td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px' }}>
                  {profile.businessSectorName} — Đơn {row.orderCode}
                  {row.vatTaxable === false ? ' (Không chịu thuế GTGT)' : ''}
                </td>
                <td style={{ border: '1px solid #cbd5e1', padding: '6px 8px', textAlign: 'right', fontWeight: 700 }}>
                  {formatVnd(row.amount)}
                </td>
              </tr>
            </tbody>
          </table>

          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#64748b' }}>
            <span>File XML chuẩn NĐ 123/2020 &amp; NĐ 70/2025 để tự nộp Cổng HĐĐT</span>
            <span>Người lập: <strong style={{ color: '#0f172a' }}>{profile.signerName}</strong></span>
          </div>
        </div>
      </div>
    </div>
  );
};
