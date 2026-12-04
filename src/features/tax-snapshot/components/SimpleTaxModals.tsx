import { useEffect, useState } from 'react';
import type { FC, FormEvent } from 'react';
import { FileText, Settings2, X } from 'lucide-react';
import type {
  SimpleBranchTaxBreakdown,
  SimpleRevenueRow,
  SimpleTaxProfile,
} from '../utils/simpleTaxExport';

const MODAL_BACKDROP: React.CSSProperties = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.42)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1200,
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

/* ========================================================================== */
/* 1. MODAL HỒ SƠ THUẾ                                                        */
/* ========================================================================== */
interface ProfileModalProps {
  isOpen: boolean;
  profile: SimpleTaxProfile;
  onClose: () => void;
  onSave: (nextProfile: SimpleTaxProfile) => Promise<void>;
}

/**
 * Compact modal to edit household tax profile (<= 10B VND simplified revenue-rate scope).
 */
export const SimpleTaxProfileModal: FC<ProfileModalProps> = ({
  isOpen,
  profile,
  onClose,
  onSave,
}) => {
  const [form, setForm] = useState<SimpleTaxProfile>(profile);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (isOpen) setForm(profile);
  }, [isOpen, profile]);

  if (!isOpen) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      await onSave(form);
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
        aria-label="Hồ sơ thuế"
        style={{ width: '100%', maxWidth: 520, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)', overflow: 'hidden' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Settings2 size={17} color="#0f766e" />
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>Hồ sơ thuế hộ kinh doanh</h2>
          </div>
          <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Người nộp thuế <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input type="text" required value={form.taxpayerName} onChange={(e) => setForm((p) => ({ ...p, taxpayerName: e.target.value }))} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Mã số thuế <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input type="text" required value={form.taxCode} onChange={(e) => setForm((p) => ({ ...p, taxCode: e.target.value }))} style={INPUT_STYLE} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Địa chỉ trụ sở chính</label>
            <input type="text" value={form.businessLocation} onChange={(e) => setForm((p) => ({ ...p, businessLocation: e.target.value }))} style={INPUT_STYLE} />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Cơ quan thuế quản lý</label>
              <input type="text" value={form.taxAuthorityName} onChange={(e) => setForm((p) => ({ ...p, taxAuthorityName: e.target.value }))} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Người ký tờ khai</label>
              <input type="text" value={form.signerName} onChange={(e) => setForm((p) => ({ ...p, signerName: e.target.value }))} style={INPUT_STYLE} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Nhóm doanh thu toàn chuỗi</label>
            <select
              className="po-ctrl-select"
              style={{ width: '100%', height: 36 }}
              value={form.householdGroup}
              onChange={(e) => setForm((p) => ({ ...p, householdGroup: Number(e.target.value) as 1 | 2 }))}
            >
              <option value={1}>Nhóm 1: ≤ 1 tỷ/năm (Miễn thuế · Mẫu 01/TKN-CNKD · S1a-HKD)</option>
              <option value={2}>Nhóm 2: 1 – 10 tỷ/năm (Tỷ lệ % doanh thu · Mẫu 01/CNKD · S2a-HKD)</option>
            </select>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
            <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>Bỏ qua</button>
            <button type="submit" disabled={isSaving} className="po-btn po-btn-primary">{isSaving ? 'Đang lưu...' : 'Lưu'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 2. MODAL PHÂN BỔ DOANH THU MIỄN TNCN 1 TỶ THEO TỪNG CHI NHÁNH             */
/* ========================================================================== */
interface PitDeductionModalProps {
  isOpen: boolean;
  periodLabel: string;
  branchBreakdowns: SimpleBranchTaxBreakdown[];
  annualLimit: number;
  usedInOtherQuarters: number;
  onClose: () => void;
  onSave: (nextByBranch: Record<string, number>) => void;
}

/**
 * Multi-branch modal for allocating the 1B VND annual PIT-exempt revenue threshold across store locations.
 */
export const PitDeductionModal: FC<PitDeductionModalProps> = ({
  isOpen,
  periodLabel,
  branchBreakdowns,
  annualLimit,
  usedInOtherQuarters,
  onClose,
  onSave,
}) => {
  const [allocations, setAllocations] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isOpen) return;
    const initial: Record<string, number> = {};
    for (const b of branchBreakdowns) {
      initial[b.branchId] = b.pitDeductionApplied;
    }
    setAllocations(initial);
  }, [isOpen, branchBreakdowns]);

  if (!isOpen) return null;

  const availableForPeriod = Math.max(0, annualLimit - usedInOtherQuarters);
  const totalRevenue = branchBreakdowns.reduce((s, b) => s + b.revenue, 0);
  const totalAllocated = branchBreakdowns.reduce(
    (s, b) => s + Math.max(0, Math.min(b.revenue, allocations[b.branchId] ?? 0)),
    0
  );
  const isOverLimit = totalAllocated > availableForPeriod;
  const carryOver = Math.max(0, availableForPeriod - totalAllocated);

  const handleAutoAllocate = () => {
    let remaining = availableForPeriod;
    const next: Record<string, number> = {};
    for (const b of branchBreakdowns) {
      const take = Math.min(b.revenue, remaining);
      next[b.branchId] = take;
      remaining = Math.max(0, remaining - take);
    }
    setAllocations(next);
  };

  const handleClearAll = () => {
    const next: Record<string, number> = {};
    for (const b of branchBreakdowns) {
      next[b.branchId] = 0;
    }
    setAllocations(next);
  };

  return (
    <div role="presentation" style={MODAL_BACKDROP} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Phân bổ doanh thu tính thuế TNCN được trừ theo chi nhánh"
        style={{ width: '100%', maxWidth: 740, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)', overflow: 'hidden' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Phân bổ doanh thu miễn thuế TNCN — {periodLabel}
            </h2>
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
              Hạn mức miễn thuế TNCN chung toàn hộ kinh doanh: {annualLimit.toLocaleString('vi-VN')} đ/năm
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, fontSize: 12.5 }}>
            <div style={{ display: 'inline-flex', gap: 16, flexWrap: 'wrap', color: '#475569' }}>
              <span>
                Đã dùng các kỳ khác: <strong style={{ color: '#0f172a' }}>{usedInOtherQuarters.toLocaleString('vi-VN')} đ</strong>
              </span>
              <span>
                Còn được trừ kỳ này: <strong style={{ color: '#0f766e' }}>{availableForPeriod.toLocaleString('vi-VN')} đ</strong>
              </span>
            </div>
            <div style={{ display: 'inline-flex', gap: 6 }}>
              <button type="button" className="po-branch-btn-view" onClick={handleAutoAllocate}>
                Tự động phân bổ tối đa
              </button>
              <button type="button" className="po-branch-btn-view" onClick={handleClearAll}>
                Đặt về 0
              </button>
            </div>
          </div>

          <div style={{ border: '1px solid #e2e8f0', borderRadius: 8, overflowX: 'auto' }}>
            <table className="po-branch-table" style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse' }}>
              <colgroup>
                <col style={{ width: '38%' }} />
                <col style={{ width: '20%' }} />
                <col style={{ width: '22%' }} />
                <col style={{ width: '20%' }} />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'left' }}>Chi nhánh &amp; địa điểm kinh doanh</th>
                  <th style={{ textAlign: 'right' }}>Doanh thu kỳ</th>
                  <th style={{ textAlign: 'right' }}>Doanh thu được trừ</th>
                  <th style={{ textAlign: 'right' }}>DT tính thuế TNCN</th>
                </tr>
              </thead>
              <tbody>
                {branchBreakdowns.map((b) => {
                  const val = Math.max(0, Math.min(b.revenue, allocations[b.branchId] ?? 0));
                  const taxable = Math.max(0, b.revenue - val);
                  return (
                    <tr key={b.branchId}>
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{b.branchName}</div>
                        {b.branchAddress && (
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>{b.branchAddress}</div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {b.revenue.toLocaleString('vi-VN')} đ
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          aria-label={`Doanh thu được trừ ${b.branchName}`}
                          value={val.toLocaleString('vi-VN')}
                          onChange={(e) => {
                            const digits = e.target.value.replace(/\D/g, '');
                            const parsed = digits ? Number(digits) : 0;
                            setAllocations((prev) => ({
                              ...prev,
                              [b.branchId]: Math.min(b.revenue, parsed),
                            }));
                          }}
                          style={{
                            width: 135,
                            height: 30,
                            padding: '0 8px',
                            borderRadius: 6,
                            border: `1px solid ${isOverLimit ? '#ef4444' : '#cbd5e1'}`,
                            textAlign: 'right',
                            fontWeight: 700,
                            fontSize: 12.5,
                            fontVariantNumeric: 'tabular-nums',
                          }}
                        />
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#0f766e', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        {taxable.toLocaleString('vi-VN')} đ
                      </td>
                    </tr>
                  );
                })}
                <tr style={{ background: '#f8fafc' }}>
                  <td style={{ fontWeight: 700, color: '#0f172a' }}>Tổng hợp ({branchBreakdowns.length} chi nhánh)</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {totalRevenue.toLocaleString('vi-VN')} đ
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: isOverLimit ? '#dc2626' : '#0f172a', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {totalAllocated.toLocaleString('vi-VN')} đ
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, color: '#0f766e', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {Math.max(0, totalRevenue - totalAllocated).toLocaleString('vi-VN')} đ
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {isOverLimit && (
            <div style={{ fontSize: 12.5, color: '#b91c1c', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: 7, padding: '8px 12px' }}>
              Tổng mức phân bổ ({totalAllocated.toLocaleString('vi-VN')} đ) đang vượt hạn mức còn lại trong năm ({availableForPeriod.toLocaleString('vi-VN')} đ). Vui lòng giảm bớt trước khi lưu.
            </div>
          )}

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: 8, borderTop: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: 12.5, color: '#475569' }}>
              Hạn mức miễn chuyển sang kỳ sau: <strong style={{ color: '#0f172a' }}>{carryOver.toLocaleString('vi-VN')} đ</strong>
            </span>
            <div style={{ display: 'inline-flex', gap: 8 }}>
              <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>Bỏ qua</button>
              <button
                type="button"
                disabled={isOverLimit}
                className="po-btn po-btn-primary"
                onClick={() => {
                  const clean: Record<string, number> = {};
                  for (const b of branchBreakdowns) {
                    clean[b.branchId] = Math.max(0, Math.min(b.revenue, allocations[b.branchId] ?? 0));
                  }
                  onSave(clean);
                  onClose();
                }}
              >
                Lưu phân bổ
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/* ========================================================================== */
/* 4. MODAL GẮN / SỬA SỐ HÓA ĐƠN ĐIỆN TỬ                                     */
/* ========================================================================== */
interface InvoiceRefModalProps {
  row: SimpleRevenueRow | null;
  defaultSymbol: string;
  onClose: () => void;
  onSave: (id: string, patch: Partial<SimpleRevenueRow>) => Promise<void>;
}

/**
 * Lightweight modal to attach or edit e-invoice reference number/symbol on a revenue row.
 */
export const SimpleInvoiceRefModal: FC<InvoiceRefModalProps> = ({
  row,
  defaultSymbol,
  onClose,
  onSave,
}) => {
  const [invoiceSymbol, setInvoiceSymbol] = useState('');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [invoiceDate, setInvoiceDate] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [customerTaxCode, setCustomerTaxCode] = useState('');
  const [taxAuthorityCode, setTaxAuthorityCode] = useState('');
  const [submissionStatus, setSubmissionStatus] = useState<'Drafted' | 'Submitted'>('Drafted');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!row) return;
    setInvoiceSymbol(row.invoiceSymbol || defaultSymbol);
    setInvoiceNumber(row.invoiceNumber || '');
    setInvoiceDate(row.invoiceDate || row.orderDate || new Date().toISOString().slice(0, 10));
    setCustomerName(row.customerName || '');
    setCustomerTaxCode(row.customerTaxCode || '');
    setTaxAuthorityCode(row.taxAuthorityCode || '');
    setSubmissionStatus(row.submissionStatus === 'Submitted' || Boolean(row.taxAuthorityCode) ? 'Submitted' : 'Drafted');
  }, [row, defaultSymbol]);

  if (!row) return null;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setIsSaving(true);
    try {
      const num = invoiceNumber.trim();
      await onSave(row.id, {
        invoiceSymbol: invoiceSymbol.trim(),
        invoiceNumber: num,
        invoiceDate,
        customerName: customerName.trim() || row.customerName,
        customerTaxCode: customerTaxCode.trim(),
        taxAuthorityCode: taxAuthorityCode.trim(),
        status: num ? 'Issued' : 'Pending',
        submissionStatus: num ? submissionStatus : 'NotCreated',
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
        aria-label="Lập hoặc cập nhật hóa đơn điện tử"
        style={{ width: '100%', maxWidth: 480, background: '#ffffff', borderRadius: 12, boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)', overflow: 'hidden' }}
      >
        <div style={{ padding: '14px 18px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={16} color="#0f766e" />
            <div>
              <h2 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
                {row.invoiceNumber ? 'Cập nhật hóa đơn điện tử' : 'Lập hóa đơn điện tử'}
              </h2>
              <span style={{ fontSize: 12, color: '#64748b' }}>
                {row.orderCode} · {row.branchName}
              </span>
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Ký hiệu <span style={{ color: '#dc2626' }}>*</span>
              </label>
              <input type="text" required placeholder="VD: 1C26TMT" value={invoiceSymbol} onChange={(e) => setInvoiceSymbol(e.target.value)} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>
                Số hóa đơn (tự động)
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
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Ngày hóa đơn</label>
              <input type="date" value={invoiceDate} onChange={(e) => setInvoiceDate(e.target.value)} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Trạng thái gửi CQT</label>
              <select className="po-ctrl-select" style={{ width: '100%', height: 36 }} value={submissionStatus} onChange={(e) => setSubmissionStatus(e.target.value as 'Drafted' | 'Submitted')}>
                <option value="Drafted">Đã lập (chờ xuất file gửi CQT)</option>
                <option value="Submitted">Đã gửi CQT</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Tên người mua</label>
              <input type="text" value={customerName} onChange={(e) => setCustomerName(e.target.value)} style={INPUT_STYLE} />
            </div>
            <div>
              <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>MST người mua (nếu có)</label>
              <input type="text" placeholder="Để trống nếu khách lẻ" value={customerTaxCode} onChange={(e) => setCustomerTaxCode(e.target.value)} style={INPUT_STYLE} />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: 12.5, fontWeight: 600, color: '#334155', marginBottom: 4 }}>Mã cơ quan thuế (nếu đã nhận sau khi nộp)</label>
            <input type="text" placeholder="VD: M1-26-8F4A2-00000130" value={taxAuthorityCode} onChange={(e) => setTaxAuthorityCode(e.target.value)} style={INPUT_STYLE} />
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, paddingTop: 10, borderTop: '1px solid #e2e8f0' }}>
            <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>Bỏ qua</button>
            <button type="submit" disabled={isSaving} className="po-btn po-btn-primary">{isSaving ? 'Đang lưu...' : 'Lưu'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};
