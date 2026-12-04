import { useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import {
  ArrowLeft,
  CalendarClock,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Download,
  Eye,
  FileSpreadsheet,
  Plus,
  Unlink,
} from 'lucide-react';
import {
  getAdjustmentRevenueDelta,
  type SimpleRevenueRow,
  type SimpleTaxCalculation,
  type SimpleTaxProfile,
} from '../utils/simpleTaxExport';
import { TaxBranchBreakdownCard } from './TaxBranchBreakdownCard';

type DeclarationSubTab = 'form01' | 'adjusted';

interface TaxDeclarationDetailViewProps {
  profile: SimpleTaxProfile;
  calc: SimpleTaxCalculation;
  attachedAdjustments: SimpleRevenueRow[];
  unattachedAdjustmentCount: number;
  isExempt: boolean;
  onBackToOverview: () => void;
  onOpenProfile: () => void;
  onOpenPreview: () => void;
  onOpenPitDeduction: () => void;
  onOpenAttachAdjustment: () => void;
  onDetachAdjustment: (row: SimpleRevenueRow) => void;
  onDownloadXml: () => void;
  onDownloadExcel: () => void;
  onInspectBranchBook: (branchId: string) => void;
}

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

function formatSignedVnd(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded.toLocaleString('vi-VN')} đ`;
  return `${rounded.toLocaleString('vi-VN')} đ`;
}

/**
 * KiotViet-inspired quarterly (or Group-1 annual) tax declaration detail view,
 * streamlined for grocery retail (Form 01/CNKD A1 + multi-branch breakdown + Adjusted/Replaced invoices).
 */
export const TaxDeclarationDetailView: FC<TaxDeclarationDetailViewProps> = ({
  profile,
  calc,
  attachedAdjustments,
  unattachedAdjustmentCount,
  isExempt,
  onBackToOverview,
  onOpenProfile,
  onOpenPreview,
  onOpenPitDeduction,
  onOpenAttachAdjustment,
  onDetachAdjustment,
  onDownloadXml,
  onDownloadExcel,
  onInspectBranchBook,
}) => {
  const [subTab, setSubTab] = useState<DeclarationSubTab>('form01');
  const [isGeneralInfoExpanded, setIsGeneralInfoExpanded] = useState(false);
  const [isRetailSectorExpanded, setIsRetailSectorExpanded] = useState(true);
  const [isDownloadMenuOpen, setIsDownloadMenuOpen] = useState(false);
  const downloadMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSubTab('form01');
    setIsGeneralInfoExpanded(false);
  }, [calc.year, calc.quarter]);

  useEffect(() => {
    if (!isDownloadMenuOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!downloadMenuRef.current?.contains(event.target as Node)) {
        setIsDownloadMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsDownloadMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [isDownloadMenuOpen]);

  const headingTitle =
    calc.quarter === 0
      ? `Thông báo doanh thu — Năm ${calc.year}`
      : `Tờ khai thuế — ${calc.periodLabel}`;

  const iconBtnStyle: React.CSSProperties = {
    width: 34,
    height: 34,
    padding: 0,
    borderRadius: 8,
    border: '1px solid #cbd5e1',
    background: '#ffffff',
    color: '#334155',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    cursor: 'pointer',
    position: 'relative',
    flexShrink: 0,
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Top Action Bar — single clean line with compact icon-only action buttons */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'nowrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', minWidth: 0 }}>
          <button
            type="button"
            onClick={onBackToOverview}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              background: 'transparent',
              border: 'none',
              padding: 0,
              cursor: 'pointer',
              color: '#0f172a',
              fontSize: 16,
              fontWeight: 700,
              whiteSpace: 'nowrap',
            }}
          >
            <ArrowLeft size={18} color="#475569" />
            <span>{headingTitle}</span>
          </button>

          <span
            style={{
              fontFamily: 'monospace',
              fontSize: 11.5,
              fontWeight: 700,
              background: '#f0fdfa',
              color: '#0f766e',
              border: '1px solid #99f6e4',
              padding: '2px 8px',
              borderRadius: 999,
              whiteSpace: 'nowrap',
            }}
          >
            Mẫu {calc.formCode}
          </span>

          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>
            <CalendarClock size={13} color="#64748b" />
            <span>Hạn nộp: {calc.deadline}</span>
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            title="Xem trước bản in tờ khai"
            aria-label="Xem trước bản in tờ khai"
            style={iconBtnStyle}
            onClick={onOpenPreview}
          >
            <Eye size={15} />
          </button>

          <div ref={downloadMenuRef} style={{ position: 'relative' }}>
            <button
              type="button"
              title="Tải tờ khai (XML / Excel)"
              aria-label="Tải tờ khai"
              className="po-btn po-btn-primary"
              style={{ height: 34, padding: '0 10px', borderRadius: 8, gap: 4 }}
              onClick={() => setIsDownloadMenuOpen((v) => !v)}
            >
              <Download size={15} />
              <ChevronDown size={13} />
            </button>

            {isDownloadMenuOpen && (
              <div
                role="menu"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: 'calc(100% + 6px)',
                  width: 235,
                  background: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 8,
                  boxShadow: '0 10px 28px rgba(15, 23, 42, 0.14)',
                  padding: 6,
                  zIndex: 50,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 2,
                }}
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDownloadXml();
                    setIsDownloadMenuOpen(false);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: 13, color: '#0f172a', textAlign: 'left' }}
                >
                  <Code2 size={15} color="#0f766e" />
                  <span>Tải file XML (HTKK)</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onDownloadExcel();
                    setIsDownloadMenuOpen(false);
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 10px', border: 'none', background: 'transparent', borderRadius: 6, cursor: 'pointer', fontSize: 13, color: '#0f172a', textAlign: 'left' }}
                >
                  <FileSpreadsheet size={15} color="#059669" />
                  <span>Tải file Excel (.xlsx)</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 2 Sub-tabs (KiotViet structure) */}
      <div style={{ display: 'inline-flex', gap: 6, alignSelf: 'flex-start', flexWrap: 'wrap' }}>
        {(
          [
            { id: 'form01', label: `Mẫu ${calc.formCode}` },
            { id: 'adjusted', label: `Hóa đơn điều chỉnh / thay thế (${attachedAdjustments.length})` },
          ] as const
        ).map((st) => {
          const active = subTab === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => setSubTab(st.id)}
              style={{
                height: 32,
                padding: '0 12px',
                borderRadius: 7,
                border: `1px solid ${active ? '#0f766e' : '#e2e8f0'}`,
                background: active ? '#f0fdfa' : '#ffffff',
                color: active ? '#0f766e' : '#475569',
                fontSize: 12.5,
                fontWeight: active ? 700 : 500,
                cursor: 'pointer',
              }}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {subTab === 'form01' ? (
        <>
          {/* Card 1: Thông tin chung (collapsed by default) */}
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, padding: '12px 16px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', fontSize: 13 }}>
                <strong style={{ color: '#0f172a' }}>Thông tin chung</strong>
                <span style={{ color: '#cbd5e1' }}>|</span>
                <span style={{ color: '#334155' }}>{profile.taxpayerName}</span>
                <span style={{ fontFamily: 'monospace', fontSize: 12, color: '#0369a1', background: '#f0f9ff', padding: '1px 6px', borderRadius: 4 }}>
                  MST: {profile.taxCode}
                </span>
                <span style={{ fontSize: 12, color: '#0f766e', background: '#f0fdfa', padding: '1px 7px', borderRadius: 4, fontWeight: 600 }}>
                  {calc.scopeLabel}
                </span>
              </div>

              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 12 }}>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  style={{ background: 'transparent', border: 'none', color: '#0f766e', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  Chỉnh sửa
                </button>
                <button
                  type="button"
                  onClick={() => setIsGeneralInfoExpanded((v) => !v)}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 4, background: 'transparent', border: 'none', color: '#475569', fontSize: 12.5, cursor: 'pointer', padding: 0 }}
                >
                  <span>{isGeneralInfoExpanded ? 'Thu gọn' : 'Mở rộng'}</span>
                  {isGeneralInfoExpanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
            </div>

            {isGeneralInfoExpanded && (
              <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid #f1f5f9', display: 'flex', flexDirection: 'column', gap: 8, fontSize: 12.5, color: '#334155' }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '8px 18px' }}>
                  <div><span style={{ color: '#64748b' }}>Địa chỉ trụ sở chính: </span>{profile.businessLocation}</div>
                  <div><span style={{ color: '#64748b' }}>Cơ quan thuế: </span>{profile.taxAuthorityName}</div>
                  <div><span style={{ color: '#64748b' }}>Người ký: </span>{profile.signerName}</div>
                </div>
                {calc.branchBreakdowns.length > 0 && (
                  <div>
                    <span style={{ color: '#64748b' }}>Địa điểm kinh doanh hợp nhất ({calc.branchBreakdowns.length}): </span>
                    {calc.branchBreakdowns
                      .map((b) => `${b.branchName}${b.branchAddress ? ` (${b.branchAddress})` : ''}`)
                      .join(' · ')}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Card 2: A. Kê khai thuế GTGT, TNCN (Streamlined KiotViet 01/CNKD for Grocery Retail) */}
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>
                A. Kê khai thuế giá trị gia tăng (GTGT), thuế thu nhập cá nhân (TNCN)
              </h2>

              {!isExempt && (
                <button
                  type="button"
                  onClick={onOpenPitDeduction}
                  style={{ background: 'transparent', border: 'none', color: '#0f766e', fontSize: 12.5, fontWeight: 600, cursor: 'pointer', padding: 0 }}
                >
                  Phân bổ doanh thu tính thuế TNCN được trừ
                </button>
              )}
            </div>

            <div style={{ overflowX: 'auto' }}>
              <table className="po-branch-table" style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse' }}>
                <colgroup>
                  <col style={{ width: '46%' }} />
                  <col style={{ width: '18%' }} />
                  <col style={{ width: '18%' }} />
                  <col style={{ width: '18%' }} />
                </colgroup>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'left' }}>Ngành nghề</th>
                    <th style={{ textAlign: 'right' }}>Doanh thu</th>
                    <th style={{ textAlign: 'right' }}>Thuế GTGT</th>
                    <th style={{ textAlign: 'right' }}>Thuế TNCN</th>
                  </tr>
                </thead>
                <tbody>
                  <tr style={{ background: '#f8fafc' }}>
                    <td colSpan={4} style={{ fontSize: 12.5, fontWeight: 700, color: '#334155', padding: '8px 12px' }}>
                      A1. Bán trực tiếp tại địa điểm kinh doanh cố định ({calc.activeBranchCount}/{calc.branchCount} chi nhánh phát sinh)
                    </td>
                  </tr>

                  {/* Expandable Parent Row: Phân phối, cung cấp hàng hóa */}
                  <tr>
                    <td>
                      <button
                        type="button"
                        onClick={() => setIsRetailSectorExpanded((v) => !v)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'transparent', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left' }}
                      >
                        {isRetailSectorExpanded ? <ChevronDown size={15} color="#475569" /> : <ChevronRight size={15} color="#475569" />}
                        <span style={{ fontWeight: 700, color: '#0f172a', fontSize: 13.5 }}>
                          {profile.businessSectorName}
                        </span>
                      </button>
                      {calc.adjustmentDeltaRevenue !== 0 && (
                        <div style={{ marginLeft: 21, marginTop: 3 }}>
                          <span style={{ fontSize: 11.5, fontWeight: 600, padding: '1px 7px', borderRadius: 999, background: '#eff6ff', color: '#1d4ed8' }}>
                            Đã gồm {calc.attachedAdjustmentCount} HĐ điều chỉnh/thay thế: {formatSignedVnd(calc.adjustmentDeltaRevenue)}
                          </span>
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(calc.periodRevenue)}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatVnd(calc.vatAmount)}</div>
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{formatVnd(calc.pitAmount)}</div>
                      {calc.pitDeductionApplied > 0 && (
                        <div style={{ fontSize: 11, color: '#047857' }}>Trừ DT {formatVnd(calc.pitDeductionApplied)}</div>
                      )}
                    </td>
                  </tr>

                  {/* Child rows matching KiotViet A1 */}
                  {isRetailSectorExpanded && (
                    <>
                      <tr>
                        <td style={{ paddingLeft: 34, color: '#334155', fontSize: 13 }}>Chịu thuế GTGT (1%)</td>
                        <td style={{ textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatVnd(calc.vatTaxableRevenue)}
                        </td>
                        <td style={{ textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatVnd(calc.vatAmount)}
                        </td>
                        <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                      </tr>
                      <tr>
                        <td style={{ paddingLeft: 34, color: '#334155', fontSize: 13 }}>
                          Không chịu thuế GTGT <span style={{ fontSize: 11.5, color: '#64748b' }}>(nông sản chưa sơ chế...)</span>
                        </td>
                        <td style={{ textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatVnd(calc.vatNonTaxableRevenue)}
                        </td>
                        <td style={{ textAlign: 'right', color: '#334155', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          0 đ
                        </td>
                        <td style={{ textAlign: 'right', color: '#94a3b8' }}>—</td>
                      </tr>
                    </>
                  )}

                  <tr style={{ background: '#f8fafc' }}>
                    <td style={{ fontWeight: 700, color: '#0f172a' }}>Tổng cộng</td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(calc.periodRevenue)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(calc.vatAmount)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(calc.pitAmount)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div style={{ padding: '11px 16px', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <span style={{ fontSize: 12, color: '#64748b' }}>
                Tải file XML (HTKK) hoặc Excel tổng hợp để tự nộp trên Cổng Thuế điện tử eTax
              </span>
              <div style={{ fontSize: 14, color: '#334155' }}>
                Tổng thuế phải nộp:{' '}
                <strong style={{ fontSize: 16, color: '#0f766e', fontVariantNumeric: 'tabular-nums' }}>
                  {formatVnd(calc.totalTax)}
                </strong>
              </div>
            </div>
          </div>

          {/* Card 3: B. Phân bổ theo từng chi nhánh */}
          <TaxBranchBreakdownCard
            sectionTitle="B. Phân bổ doanh thu & nghĩa vụ thuế theo từng chi nhánh"
            calc={calc}
            isExempt={isExempt}
            onInspectBranchBook={onInspectBranchBook}
          />
        </>
      ) : (
        /* Sub-tab 2: Hóa đơn điều chỉnh / thay thế (KiotViet workflow + real delta calculation) */
        <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
          <div style={{ padding: '12px 16px', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <div>
              <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>
                Danh sách hóa đơn điều chỉnh, thay thế được kê khai kỳ này ({calc.periodLabel})
              </h2>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                Hóa đơn điều chỉnh/thay thế lập ở kỳ sau cho sai sót của kỳ này được đưa về đúng kỳ gốc để tự động cộng/trừ chênh lệch lên Mẫu {calc.formCode}
              </div>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
              <button type="button" className="po-btn po-btn-primary" style={{ height: 32 }} onClick={onOpenAttachAdjustment}>
                <Plus size={14} />
                <span>
                  Thêm hóa đơn{unattachedAdjustmentCount > 0 ? ` (${unattachedAdjustmentCount} chờ gắn)` : ''}
                </span>
              </button>
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <table className="po-branch-table" style={{ width: '100%', minWidth: 960, borderCollapse: 'collapse' }}>
              <colgroup>
                <col style={{ width: 48 }} />
                <col style={{ width: 168 }} />
                <col style={{ width: 158 }} />
                <col style={{ width: 104 }} />
                <col style={{ width: 132 }} />
                <col style={{ width: 196 }} />
                <col style={{ width: 132 }} />
                <col style={{ width: 108 }} />
              </colgroup>
              <thead>
                <tr>
                  <th style={{ textAlign: 'center' }}>STT</th>
                  <th style={{ textAlign: 'left' }}>HĐ điều chỉnh / thay thế</th>
                  <th style={{ textAlign: 'left' }}>Chi nhánh</th>
                  <th style={{ textAlign: 'center' }}>Tính chất</th>
                  <th style={{ textAlign: 'right' }}>Giá trị HĐ mới</th>
                  <th style={{ textAlign: 'left' }}>HĐ gốc liên quan</th>
                  <th style={{ textAlign: 'right' }}>Chênh lệch (Δ DT)</th>
                  <th style={{ textAlign: 'right' }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {attachedAdjustments.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                      Chưa có hóa đơn điều chỉnh hoặc thay thế nào được đưa vào tờ khai {calc.periodLabel}.
                      {unattachedAdjustmentCount > 0 && (
                        <div style={{ marginTop: 8 }}>
                          <button type="button" className="po-btn po-btn-primary" style={{ height: 32 }} onClick={onOpenAttachAdjustment}>
                            <Plus size={14} />
                            <span>Chọn từ {unattachedAdjustmentCount} hóa đơn chờ gắn kỳ</span>
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                ) : (
                  attachedAdjustments.map((inv, idx) => {
                    const delta = getAdjustmentRevenueDelta(inv);
                    return (
                      <tr key={inv.id}>
                        <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                        <td>
                          <div style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 12.5, color: '#0369a1' }}>
                            {inv.invoiceSymbol} · {inv.invoiceNumber}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>Ngày lập: {inv.invoiceDate || inv.orderDate}</div>
                        </td>
                        <td style={{ fontSize: 12.5, color: '#0f172a', fontWeight: 600 }}>{inv.branchName}</td>
                        <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: inv.nature === 'Adjusted' ? '#fef3c7' : '#e0e7ff', color: inv.nature === 'Adjusted' ? '#92400e' : '#3730a3' }}>
                            {inv.nature === 'Adjusted' ? 'Điều chỉnh' : 'Thay thế'}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {inv.nature === 'Adjusted' ? formatSignedVnd(inv.amount) : formatVnd(inv.amount)}
                        </td>
                        <td>
                          <div style={{ fontFamily: 'monospace', fontSize: 12, color: '#334155', fontWeight: 600 }}>
                            {inv.relatedInvoiceSymbol ? `${inv.relatedInvoiceSymbol} · ` : ''}
                            {inv.relatedInvoiceNumber || '—'}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748b' }}>
                            {inv.relatedInvoiceDate || '—'} · Gốc {formatVnd(inv.relatedInvoiceAmount || 0)}
                          </div>
                        </td>
                        <td style={{ textAlign: 'right', fontWeight: 700, color: delta >= 0 ? '#0f766e' : '#b91c1c', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                          {formatSignedVnd(delta)}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="po-branch-btn-view"
                            style={{ color: '#b91c1c', borderColor: '#fecaca' }}
                            onClick={() => onDetachAdjustment(inv)}
                          >
                            <Unlink size={12} />
                            <span>Gỡ</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {attachedAdjustments.length > 0 && (
            <div style={{ padding: '10px 16px', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13 }}>
              <span style={{ color: '#475569' }}>
                Tổng cộng <strong>{attachedAdjustments.length}</strong> hóa đơn điều chỉnh/thay thế đã áp dụng lên Mẫu {calc.formCode}
              </span>
              <span>
                Tổng chênh lệch doanh thu:{' '}
                <strong style={{ color: calc.adjustmentDeltaRevenue >= 0 ? '#0f766e' : '#b91c1c', fontVariantNumeric: 'tabular-nums' }}>
                  {formatSignedVnd(calc.adjustmentDeltaRevenue)}
                </strong>
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
