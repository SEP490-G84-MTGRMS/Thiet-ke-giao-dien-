import { useEffect, useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  FilePlus2,
  RotateCcw,
  Search,
  Trash2,
} from 'lucide-react';
import {
  filterRevenuesByScope,
  type SimpleRevenueRow,
  type TaxBranchInfo,
} from '../utils/simpleTaxExport';

interface TaxRevenueBookTabProps {
  year: number;
  bookCode: 'S1a-HKD' | 'S2a-HKD';
  isExempt: boolean;
  branches: TaxBranchInfo[];
  revenues: SimpleRevenueRow[];
  scopeBranchId: string;
  initialQuarter: number;
  onEditInvoice: (row: SimpleRevenueRow) => void;
  onToggleExclude: (row: SimpleRevenueRow) => void;
  onDownloadBookExcel: (quarter: number, branchId: string, rows: SimpleRevenueRow[]) => void;
}

interface BookFilterState {
  keyword: string;
  quarter: number;
}

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

const ICON_BTN_STYLE: React.CSSProperties = {
  width: 30,
  height: 30,
  padding: 0,
  borderRadius: 6,
  border: '1px solid #cbd5e1',
  background: '#ffffff',
  color: '#334155',
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  cursor: 'pointer',
  flexShrink: 0,
};

/**
 * Enterprise revenue book tab (S1a-HKD / S2a-HKD) with global branch scope from header/topbar,
 * Draft -> Applied search & quarter filter, icon-only row actions, and pagination footer.
 */
export const TaxRevenueBookTab: FC<TaxRevenueBookTabProps> = ({
  year,
  bookCode,
  isExempt,
  branches,
  revenues,
  scopeBranchId,
  initialQuarter,
  onEditInvoice,
  onToggleExclude,
  onDownloadBookExcel,
}) => {
  const [draft, setDraft] = useState<BookFilterState>({
    keyword: '',
    quarter: initialQuarter,
  });
  const [applied, setApplied] = useState<BookFilterState>({
    keyword: '',
    quarter: initialQuarter,
  });
  const [showExcluded, setShowExcluded] = useState(false);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setDraft((prev) => ({ ...prev, quarter: initialQuarter }));
    setApplied((prev) => ({ ...prev, quarter: initialQuarter }));
    setPageIndex(1);
  }, [initialQuarter, scopeBranchId, year]);

  const branchCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of branches) map.set(b.id, b.code);
    return map;
  }, [branches]);

  const periodActiveRows = useMemo(
    () =>
      filterRevenuesByScope(revenues, {
        year,
        quarter: applied.quarter,
        branchId: scopeBranchId,
        includeExcluded: false,
      }),
    [revenues, year, applied.quarter, scopeBranchId]
  );

  const periodExcludedRows = useMemo(
    () =>
      filterRevenuesByScope(revenues, {
        year,
        quarter: applied.quarter,
        branchId: scopeBranchId,
        includeExcluded: true,
      }).filter((r) => r.status === 'Excluded'),
    [revenues, year, applied.quarter, scopeBranchId]
  );

  const filteredRows = useMemo(() => {
    const source = showExcluded ? periodExcludedRows : periodActiveRows;
    const kw = applied.keyword.trim().toLowerCase();
    if (!kw) return source;
    return source.filter(
      (r) =>
        r.orderCode.toLowerCase().includes(kw) ||
        r.customerName.toLowerCase().includes(kw) ||
        r.branchName.toLowerCase().includes(kw) ||
        r.invoiceNumber.toLowerCase().includes(kw) ||
        r.invoiceSymbol.toLowerCase().includes(kw)
    );
  }, [applied.keyword, periodActiveRows, periodExcludedRows, showExcluded]);

  const totals = useMemo(() => {
    const revenue = periodActiveRows.reduce((s, r) => s + Number(r.amount || 0), 0);
    const vatRevenue = periodActiveRows
      .filter((r) => r.vatTaxable !== false)
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    return {
      revenue,
      vat: isExempt ? 0 : Math.round((vatRevenue * 1) / 100),
      pit: isExempt ? 0 : Math.round((revenue * 0.5) / 100),
    };
  }, [periodActiveRows, isExempt]);

  const totalCount = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(pageIndex, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedRows = filteredRows.slice(startIdx, startIdx + pageSize);

  const handleSearch = () => {
    setApplied({ ...draft });
    setPageIndex(1);
  };

  const handleReset = () => {
    const next: BookFilterState = { keyword: '', quarter: 0 };
    setDraft(next);
    setApplied(next);
    setShowExcluded(false);
    setPageIndex(1);
  };

  const periodLabel = applied.quarter === 0 ? `Cả năm ${year}` : `Quý ${applied.quarter}/${year}`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {/* Summary bar */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          gap: 28,
          flexWrap: 'wrap',
        }}
      >
        <div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Tổng doanh thu ({periodLabel})</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
            {formatVnd(totals.revenue)}
          </div>
        </div>
        <div style={{ width: 1, height: 30, background: '#e2e8f0' }} />
        <div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Thuế GTGT chuẩn ({isExempt ? 0 : 1}%)</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#0369a1', fontVariantNumeric: 'tabular-nums' }}>
            {formatVnd(totals.vat)}
          </div>
        </div>
        <div style={{ width: 1, height: 30, background: '#e2e8f0' }} />
        <div>
          <div style={{ fontSize: 12, color: '#64748b' }}>Thuế TNCN tạm tính ({isExempt ? 0 : 0.5}%)</div>
          <div style={{ fontSize: 17, fontWeight: 800, color: '#b45309', fontVariantNumeric: 'tabular-nums' }}>
            {formatVnd(totals.pit)}
          </div>
        </div>
      </div>

      {/* Unified Filter Bar (Draft -> Applied; branch scope inherited from Topbar / All-branches toggle) */}
      <div className="po-unified-bar" style={{ flexWrap: 'wrap', height: 'auto', minHeight: 48, padding: '8px 10px', gap: 8 }}>
        <div className="po-ctrl-search" style={{ width: 215, flex: '0 0 215px' }}>
          <Search size={14} className="po-ctrl-search-icon" />
          <input
            type="text"
            className="po-ctrl-search-input"
            placeholder="Mã GD, khách hàng, số HĐ..."
            value={draft.keyword}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSearch();
            }}
            onChange={(e) => setDraft((p) => ({ ...p, keyword: e.target.value }))}
          />
        </div>

        <div className="po-bar-divider" />

        <div className="po-bar-group">
          <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Kỳ:</label>
          <select
            aria-label="Lọc kỳ sổ doanh thu"
            className="po-ctrl-select"
            style={{ height: 32, minWidth: 124 }}
            value={draft.quarter}
            onChange={(e) => setDraft((p) => ({ ...p, quarter: Number(e.target.value) }))}
          >
            <option value={0}>Cả năm {year}</option>
            <option value={1}>Quý 1/{year}</option>
            <option value={2}>Quý 2/{year}</option>
            <option value={3}>Quý 3/{year}</option>
            <option value={4}>Quý 4/{year}</option>
          </select>
        </div>

        <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="po-btn po-btn-primary"
            title="Tìm kiếm"
            aria-label="Tìm kiếm sổ doanh thu"
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
            onClick={handleSearch}
          >
            <Search size={14} />
          </button>

          <button
            type="button"
            className="po-btn po-btn-secondary"
            title="Đặt lại bộ lọc"
            aria-label="Đặt lại bộ lọc sổ doanh thu"
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
            onClick={handleReset}
          >
            <RotateCcw size={14} />
          </button>

          <button
            type="button"
            className="po-btn po-btn-secondary"
            style={{ height: 32 }}
            onClick={() => {
              setShowExcluded((v) => !v);
              setPageIndex(1);
            }}
          >
            <span>{showExcluded ? `Sổ chính (${periodActiveRows.length})` : `Đã loại bỏ (${periodExcludedRows.length})`}</span>
          </button>

          <button
            type="button"
            className="po-btn po-btn-primary"
            title={`Tải sổ ${bookCode} (.xlsx)`}
            aria-label={`Tải sổ ${bookCode}`}
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
            onClick={() => onDownloadBookExcel(applied.quarter, scopeBranchId, periodActiveRows)}
          >
            <Download size={14} />
          </button>
        </div>
      </div>

      {/* Single semantic table with always-visible pagination footer */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="po-branch-table" style={{ width: '100%', minWidth: 1120, borderCollapse: 'collapse' }}>
            <colgroup>
              <col style={{ width: 106 }} />
              <col style={{ width: 130 }} />
              <col style={{ width: 170 }} />
              <col style={{ width: 250 }} />
              <col style={{ width: 132 }} />
              <col style={{ width: 112 }} />
              <col style={{ width: 106 }} />
              <col style={{ width: 98 }} />
              <col style={{ width: 92 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ textAlign: 'center' }}>Ngày</th>
                <th style={{ textAlign: 'left' }}>Mã giao dịch</th>
                <th style={{ textAlign: 'left' }}>Chi nhánh</th>
                <th style={{ textAlign: 'left' }}>Khách hàng</th>
                <th style={{ textAlign: 'right' }}>Doanh thu</th>
                <th style={{ textAlign: 'right' }}>GTGT</th>
                <th style={{ textAlign: 'right' }}>TNCN</th>
                <th style={{ textAlign: 'left' }}>Số HĐĐT</th>
                <th style={{ textAlign: 'center' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={9} style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                    Không có giao dịch nào trong {periodLabel}.
                  </td>
                </tr>
              ) : (
                pagedRows.map((row) => (
                  <tr key={row.id}>
                    <td style={{ textAlign: 'center', fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>{row.orderDate}</td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-block', fontFamily: 'monospace', fontSize: 12, fontWeight: 700, background: '#e0f2fe', color: '#0369a1', padding: '2px 6px', borderRadius: 4 }}>
                        {row.orderCode}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: 12.5, fontWeight: 600, color: '#0f172a' }}>
                        {branchCodeMap.get(row.branchId) ? `${branchCodeMap.get(row.branchId)} · ` : ''}
                        {row.branchName}
                      </div>
                    </td>
                    <td>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{row.customerName}</div>
                      <div style={{ fontSize: 11.5, color: '#64748b' }}>{row.paymentMethod}</div>
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(row.amount)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#475569', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(isExempt || row.vatTaxable === false ? 0 : (row.amount * 1) / 100)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#475569', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(isExempt ? 0 : (row.amount * 0.5) / 100)}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      {row.invoiceNumber ? (
                        <span style={{ fontFamily: 'monospace', fontSize: 12, fontWeight: 600, color: '#047857' }}>
                          {row.invoiceNumber}
                        </span>
                      ) : (
                        <span style={{ fontSize: 12, color: '#94a3b8' }}>—</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                        {!showExcluded && (
                          <button
                            type="button"
                            title={row.invoiceNumber ? 'Sửa hóa đơn điện tử' : 'Lập / gắn số hóa đơn điện tử'}
                            aria-label={row.invoiceNumber ? `Sửa hóa đơn ${row.orderCode}` : `Gắn hóa đơn ${row.orderCode}`}
                            style={{
                              ...ICON_BTN_STYLE,
                              color: row.invoiceNumber ? '#0369a1' : '#0f766e',
                              borderColor: row.invoiceNumber ? '#bae6fd' : '#99f6e4',
                            }}
                            onClick={() => onEditInvoice(row)}
                          >
                            {row.invoiceNumber ? <Edit3 size={14} /> : <FilePlus2 size={14} />}
                          </button>
                        )}
                        <button
                          type="button"
                          title={showExcluded ? 'Khôi phục vào sổ doanh thu' : 'Loại bỏ khỏi sổ doanh thu'}
                          aria-label={showExcluded ? `Khôi phục ${row.orderCode}` : `Loại bỏ ${row.orderCode}`}
                          style={
                            showExcluded
                              ? { ...ICON_BTN_STYLE, color: '#0f766e', borderColor: '#99f6e4' }
                              : { ...ICON_BTN_STYLE, color: '#b91c1c', borderColor: '#fecaca' }
                          }
                          onClick={() => onToggleExclude(row)}
                        >
                          {showExcluded ? <RotateCcw size={14} /> : <Trash2 size={14} />}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer per RULE_UI_DESIGN_SYSTEM */}
        {totalCount > 0 && (
          <div
            style={{
              padding: '9px 16px',
              background: '#ffffff',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 12.5,
            }}
          >
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
              <span style={{ color: '#475569' }}>
                Hiển thị <strong>{startIdx + 1}</strong> - <strong>{Math.min(startIdx + pageSize, totalCount)}</strong> trên{' '}
                <strong>{totalCount}</strong> giao dịch
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#64748b' }}>Bản ghi/trang:</span>
                <select
                  aria-label="Số bản ghi mỗi trang"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPageIndex(1);
                  }}
                  style={{
                    height: 28,
                    padding: '0 8px',
                    borderRadius: 5,
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#0f172a',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                    outline: 'none',
                  }}
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={30}>30</option>
                  <option value={50}>50</option>
                </select>
              </div>
            </div>

            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
                style={{
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: safePage <= 1 ? '#94a3b8' : '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  cursor: safePage <= 1 ? 'not-allowed' : 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <ChevronLeft size={13} />
                <span>Trước</span>
              </button>
              <span style={{ fontSize: 12, fontWeight: 600, color: '#334155', padding: '0 6px' }}>
                Trang {safePage} / {totalPages}
              </span>
              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
                style={{
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: safePage >= totalPages ? '#94a3b8' : '#334155',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 3,
                  cursor: safePage >= totalPages ? 'not-allowed' : 'pointer',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <span>Sau</span>
                <ChevronRight size={13} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
