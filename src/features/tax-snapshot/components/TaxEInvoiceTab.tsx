import { useEffect, useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Code2,
  Eye,
  FilePlus2,
  FileSpreadsheet,
  GitCompareArrows,
  Layers,
  RotateCcw,
  Search,
} from 'lucide-react';
import {
  getAdjustmentRevenueDelta,
  isWarehouseBranch,
  parseOrderYearQuarter,
  resolveEInvoiceSubmissionStatus,
  type EInvoiceSubmissionStatus,
  type SimpleRevenueRow,
  type TaxBranchInfo,
} from '../utils/simpleTaxExport';

interface TaxEInvoiceTabProps {
  year: number;
  isExempt: boolean;
  branches: TaxBranchInfo[];
  revenues: SimpleRevenueRow[];
  scopeBranchId: string;
  onDraftOrEditInvoice: (row: SimpleRevenueRow) => void;
  onBulkDraftInvoices: (ids: string[]) => Promise<void>;
  onUpdateSubmissionStatus: (row: SimpleRevenueRow, nextStatus: EInvoiceSubmissionStatus) => Promise<void>;
  onCreateAdjustmentFrom: (originalRow?: SimpleRevenueRow | null) => void;
  onPreviewInvoice: (row: SimpleRevenueRow) => void;
  onDownloadXml: (rows: SimpleRevenueRow[]) => void;
  onDownloadExcel: (rows: SimpleRevenueRow[], periodTag: string) => void;
}

type StatusFilter = 'ALL' | 'NotCreated' | 'Drafted' | 'Submitted' | 'Adjustment';

interface EInvoiceFilterState {
  keyword: string;
  quarter: number;
  statusFilter: StatusFilter;
}

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

function formatSignedVnd(value: number): string {
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded.toLocaleString('vi-VN')} đ`;
  return `${rounded.toLocaleString('vi-VN')} đ`;
}

const ACTION_ICON_STYLE: React.CSSProperties = {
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
 * Offline E-Invoice management & file-export tab (XML Decree 123/70 + Excel import template).
 * Supports single/batch e-invoice numbering, creating Adjusted/Replaced invoices,
 * tracking manual CQT submission status, and printing invoice previews.
 */
export const TaxEInvoiceTab: FC<TaxEInvoiceTabProps> = ({
  year,
  isExempt,
  branches,
  revenues,
  scopeBranchId,
  onDraftOrEditInvoice,
  onBulkDraftInvoices,
  onUpdateSubmissionStatus,
  onCreateAdjustmentFrom,
  onPreviewInvoice,
  onDownloadXml,
  onDownloadExcel,
}) => {
  const [draft, setDraft] = useState<EInvoiceFilterState>({
    keyword: '',
    quarter: 0,
    statusFilter: 'ALL',
  });
  const [applied, setApplied] = useState<EInvoiceFilterState>({
    keyword: '',
    quarter: 0,
    statusFilter: 'ALL',
  });
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    setSelectedIds([]);
    setPageIndex(1);
  }, [scopeBranchId, year]);

  const sellingBranches = useMemo(
    () => branches.filter((b) => !isWarehouseBranch(b)),
    [branches]
  );

  const branchCodeMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const b of sellingBranches) map.set(b.id, b.code);
    return map;
  }, [sellingBranches]);

  const yearRecords = useMemo(() => {
    return revenues.filter((r) => {
      if (r.status === 'Excluded') return false;
      if (scopeBranchId !== 'ALL' && r.branchId !== scopeBranchId) return false;
      const parsed = parseOrderYearQuarter(r.invoiceDate || r.orderDate);
      if (!parsed || parsed.year !== year) return false;
      if (applied.quarter !== 0 && parsed.quarter !== applied.quarter) return false;
      return true;
    });
  }, [revenues, year, scopeBranchId, applied.quarter]);

  const kpi = useMemo(() => {
    let notCreated = 0;
    let drafted = 0;
    let submitted = 0;
    let adjustments = 0;
    for (const r of yearRecords) {
      if (r.nature !== 'Original') adjustments += 1;
      const st = resolveEInvoiceSubmissionStatus(r);
      if (st === 'NotCreated') notCreated += 1;
      else if (st === 'Drafted') drafted += 1;
      else submitted += 1;
    }
    return { total: yearRecords.length, notCreated, drafted, submitted, adjustments };
  }, [yearRecords]);

  const filteredRows = useMemo(() => {
    const kw = applied.keyword.trim().toLowerCase();
    return yearRecords.filter((r) => {
      const sub = resolveEInvoiceSubmissionStatus(r);
      if (applied.statusFilter === 'NotCreated' && sub !== 'NotCreated') return false;
      if (applied.statusFilter === 'Drafted' && sub !== 'Drafted') return false;
      if (applied.statusFilter === 'Submitted' && sub !== 'Submitted') return false;
      if (applied.statusFilter === 'Adjustment' && r.nature === 'Original') return false;
      if (!kw) return true;
      return (
        r.orderCode.toLowerCase().includes(kw) ||
        r.customerName.toLowerCase().includes(kw) ||
        r.branchName.toLowerCase().includes(kw) ||
        r.invoiceNumber.toLowerCase().includes(kw) ||
        r.invoiceSymbol.toLowerCase().includes(kw) ||
        r.relatedInvoiceNumber.toLowerCase().includes(kw)
      );
    });
  }, [yearRecords, applied.statusFilter, applied.keyword]);

  const totalCount = filteredRows.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const safePage = Math.min(pageIndex, totalPages);
  const startIdx = (safePage - 1) * pageSize;
  const pagedRows = filteredRows.slice(startIdx, startIdx + pageSize);

  const selectedRows = useMemo(
    () => filteredRows.filter((r) => selectedIds.includes(r.id)),
    [filteredRows, selectedIds]
  );
  const selectedPendingIds = useMemo(
    () =>
      selectedRows
        .filter((r) => resolveEInvoiceSubmissionStatus(r) === 'NotCreated')
        .map((r) => r.id),
    [selectedRows]
  );
  const selectedIssuedRows = useMemo(
    () => selectedRows.filter((r) => Boolean(r.invoiceNumber)),
    [selectedRows]
  );

  const allPagedSelected =
    pagedRows.length > 0 && pagedRows.every((r) => selectedIds.includes(r.id));

  const toggleSelectAllPaged = () => {
    if (allPagedSelected) {
      const pageIds = new Set(pagedRows.map((r) => r.id));
      setSelectedIds((prev) => prev.filter((id) => !pageIds.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...pagedRows.map((r) => r.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleRow = (id: string) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSearch = () => {
    setApplied({ ...draft });
    setSelectedIds([]);
    setPageIndex(1);
  };

  const handleReset = () => {
    const next: EInvoiceFilterState = { keyword: '', quarter: 0, statusFilter: 'ALL' };
    setDraft(next);
    setApplied(next);
    setSelectedIds([]);
    setPageIndex(1);
  };

  const handleBulkDraft = async () => {
    if (selectedPendingIds.length === 0) return;
    setIsBulkRunning(true);
    try {
      await onBulkDraftInvoices(selectedPendingIds);
      setSelectedIds([]);
    } finally {
      setIsBulkRunning(false);
    }
  };

  const periodLabel = applied.quarter === 0 ? `Cả năm ${year}` : `Quý ${applied.quarter}/${year}`;
  const periodTag = applied.quarter === 0 ? `Nam_${year}` : `Q${applied.quarter}_${year}`;
  const xmlTargetRows =
    selectedIssuedRows.length > 0
      ? selectedIssuedRows
      : filteredRows.filter((r) => Boolean(r.invoiceNumber));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      {isExempt && (
        <div
          style={{
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: 8,
            padding: '7px 12px',
            fontSize: 12.5,
            color: '#475569',
          }}
        >
          Hộ kinh doanh <strong>Nhóm 1 (≤ 1 tỷ/năm)</strong> không bắt buộc xuất HĐĐT theo từng đơn lẻ; chỉ lập khi khách yêu cầu hoặc tự nguyện đăng ký.
        </div>
      )}

      {/* KPI strip */}
      <div
        style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: 10,
          padding: '12px 18px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 20,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 26, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Tổng chứng từ ({periodLabel})</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
              {kpi.total}
            </div>
          </div>
          <div style={{ width: 1, height: 30, background: '#e2e8f0' }} />
          <div>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              {isExempt ? 'Chưa lập HĐ (không bắt buộc)' : 'Chờ lập HĐĐT'}
            </div>
            <div
              style={{
                fontSize: 17,
                fontWeight: 800,
                color: isExempt ? '#475569' : '#b45309',
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              {kpi.notCreated}
            </div>
          </div>
          <div style={{ width: 1, height: 30, background: '#e2e8f0' }} />
          <div>
            <div style={{ fontSize: 12, color: '#64748b' }}>Đã lập / Đã gửi CQT</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0f766e', fontVariantNumeric: 'tabular-nums' }}>
              {kpi.drafted + kpi.submitted}{' '}
              <span style={{ fontSize: 12, fontWeight: 500, color: '#64748b' }}>
                ({kpi.drafted} chờ gửi · {kpi.submitted} đã gửi)
              </span>
            </div>
          </div>
          <div style={{ width: 1, height: 30, background: '#e2e8f0' }} />
          <div>
            <div style={{ fontSize: 12, color: '#64748b' }}>HĐ điều chỉnh / thay thế</div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0369a1', fontVariantNumeric: 'tabular-nums' }}>
              {kpi.adjustments}
            </div>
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
            placeholder="Mã GD, số HĐ, khách..."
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
            aria-label="Lọc kỳ hóa đơn điện tử"
            className="po-ctrl-select"
            style={{ height: 32, minWidth: 118 }}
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

        <div className="po-bar-divider" />

        <div className="po-bar-group">
          <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Trạng thái:</label>
          <select
            aria-label="Lọc trạng thái hóa đơn điện tử"
            className="po-ctrl-select"
            style={{ height: 32, minWidth: 158 }}
            value={draft.statusFilter}
            onChange={(e) => setDraft((p) => ({ ...p, statusFilter: e.target.value as StatusFilter }))}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="NotCreated">Chờ lập HĐĐT</option>
            <option value="Drafted">Đã lập (chờ gửi CQT)</option>
            <option value="Submitted">Đã gửi CQT</option>
            <option value="Adjustment">HĐ điều chỉnh / thay thế</option>
          </select>
        </div>

        <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="po-btn po-btn-primary"
            title="Tìm kiếm"
            aria-label="Tìm kiếm hóa đơn điện tử"
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
            onClick={handleSearch}
          >
            <Search size={14} />
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            title="Đặt lại bộ lọc"
            aria-label="Đặt lại bộ lọc hóa đơn điện tử"
            style={{ width: 32, height: 32, padding: 0, justifyContent: 'center' }}
            onClick={handleReset}
          >
            <RotateCcw size={14} />
          </button>
        </div>
      </div>

      {/* Offline File-Export Toolbar */}
      <div
        style={{
          background: '#f8fafc',
          border: '1px solid #e2e8f0',
          borderRadius: 8,
          padding: '8px 12px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 8,
        }}
      >
        <span style={{ fontSize: 12.5, color: '#475569' }}>
          {selectedIds.length > 0 ? (
            <>
              Đã chọn <strong style={{ color: '#0f172a' }}>{selectedIds.length}</strong> chứng từ
            </>
          ) : (
            'Lập số HĐĐT và xuất tệp XML (chuẩn NĐ 123/70) hoặc bảng kê Excel để tự nộp lên Cổng Hóa đơn điện tử'
          )}
        </span>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          {selectedPendingIds.length > 0 && (
            <button
              type="button"
              disabled={isBulkRunning}
              className="po-btn po-btn-primary"
              style={{ height: 32 }}
              onClick={() => void handleBulkDraft()}
            >
              <Layers size={13} />
              <span>{isBulkRunning ? 'Đang lập...' : `Lập HĐ hàng loạt (${selectedPendingIds.length})`}</span>
            </button>
          )}

          <button
            type="button"
            disabled={xmlTargetRows.length === 0}
            className="po-btn po-btn-secondary"
            style={{ height: 32 }}
            onClick={() => onDownloadXml(xmlTargetRows)}
          >
            <Code2 size={14} color="#0f766e" />
            <span>
              Tải XML HĐĐT{selectedIssuedRows.length > 0 ? ` (${selectedIssuedRows.length})` : ` (${xmlTargetRows.length})`}
            </span>
          </button>

          <button
            type="button"
            disabled={filteredRows.length === 0}
            className="po-btn po-btn-secondary"
            style={{ height: 32 }}
            onClick={() => onDownloadExcel(selectedRows.length > 0 ? selectedRows : filteredRows, periodTag)}
          >
            <FileSpreadsheet size={14} color="#059669" />
            <span>Tải Excel bảng kê</span>
          </button>
        </div>
      </div>

      {/* Single semantic table — fits cleanly inside desktop viewports with icon-only actions */}
      <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table className="po-branch-table" style={{ width: '100%', minWidth: 1060, borderCollapse: 'collapse' }}>
            <colgroup>
              <col style={{ width: 38 }} />
              <col style={{ width: 156 }} />
              <col style={{ width: 184 }} />
              <col style={{ width: '24%' }} />
              <col style={{ width: 118 }} />
              <col style={{ width: 124 }} />
              <col style={{ width: 132 }} />
              <col style={{ width: 122 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ textAlign: 'center' }}>
                  <input
                    type="checkbox"
                    aria-label="Chọn tất cả hóa đơn trang này"
                    checked={allPagedSelected}
                    onChange={toggleSelectAllPaged}
                    style={{ accentColor: '#0f766e', width: 15, height: 15 }}
                  />
                </th>
                <th style={{ textAlign: 'left' }}>Ký hiệu &amp; số HĐ</th>
                <th style={{ textAlign: 'left' }}>Mã GD &amp; chi nhánh</th>
                <th style={{ textAlign: 'left' }}>Khách hàng</th>
                <th style={{ textAlign: 'center' }}>Tính chất</th>
                <th style={{ textAlign: 'right' }}>Giá trị</th>
                <th style={{ textAlign: 'center' }}>Trạng thái CQT</th>
                <th style={{ textAlign: 'center' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {pagedRows.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: 32, color: '#64748b' }}>
                    Không có hóa đơn nào phù hợp điều kiện lọc.
                  </td>
                </tr>
              ) : (
                pagedRows.map((row) => {
                  const subStatus = resolveEInvoiceSubmissionStatus(row);
                  const checked = selectedIds.includes(row.id);
                  const delta = getAdjustmentRevenueDelta(row);

                  return (
                    <tr key={row.id} style={{ background: checked ? '#f0fdfa' : undefined }}>
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          aria-label={`Chọn ${row.orderCode}`}
                          checked={checked}
                          onChange={() => toggleRow(row.id)}
                          style={{ accentColor: '#0f766e', width: 15, height: 15 }}
                        />
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        {row.invoiceNumber ? (
                          <div>
                            <div style={{ fontFamily: 'monospace', fontSize: 12.5, fontWeight: 700, color: '#047857' }}>
                              {row.invoiceSymbol} · {row.invoiceNumber}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#64748b' }}>
                              {row.invoiceDate || row.orderDate}
                            </div>
                          </div>
                        ) : (
                          <div>
                            <div style={{ fontSize: 12, color: '#b45309', fontWeight: 600 }}>Chưa cấp số</div>
                            <div style={{ fontSize: 11.5, color: '#64748b' }}>{row.orderDate}</div>
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, flexWrap: 'wrap' }}>
                          <span style={{ display: 'inline-block', fontFamily: 'monospace', fontSize: 11.5, fontWeight: 700, background: '#e0f2fe', color: '#0369a1', padding: '1px 6px', borderRadius: 4 }}>
                            {row.orderCode}
                          </span>
                          {branchCodeMap.get(row.branchId) && (
                            <span style={{ fontSize: 11, fontWeight: 700, color: '#475569' }}>
                              {branchCodeMap.get(row.branchId)}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 2 }}>{row.branchName}</div>
                      </td>
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{row.customerName}</div>
                        <div style={{ fontSize: 11.5, color: '#64748b' }}>
                          {row.customerTaxCode ? `MST: ${row.customerTaxCode}` : row.paymentMethod}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {row.nature === 'Original' ? (
                          <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: '#f1f5f9', color: '#475569' }}>
                            Hóa đơn gốc
                          </span>
                        ) : (
                          <div>
                            <span style={{ padding: '2px 8px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: row.nature === 'Adjusted' ? '#fef3c7' : '#e0e7ff', color: row.nature === 'Adjusted' ? '#92400e' : '#3730a3' }}>
                              {row.nature === 'Adjusted' ? 'Điều chỉnh' : 'Thay thế'}
                            </span>
                            {row.relatedInvoiceNumber && (
                              <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                                Gốc: {row.relatedInvoiceNumber}
                              </div>
                            )}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        <div style={{ fontWeight: 700, color: row.amount < 0 ? '#b91c1c' : '#0f172a' }}>
                          {row.nature === 'Adjusted' ? formatSignedVnd(row.amount) : formatVnd(row.amount)}
                        </div>
                        {row.nature === 'Replaced' && (
                          <div style={{ fontSize: 11, color: delta >= 0 ? '#047857' : '#b91c1c' }}>
                            Δ {formatSignedVnd(delta)}
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        {subStatus === 'NotCreated' ? (
                          <span style={{ padding: '3px 9px', borderRadius: 999, fontSize: 11.5, fontWeight: 600, background: '#fef3c7', color: '#92400e' }}>
                            Chờ lập HĐ
                          </span>
                        ) : (
                          <select
                            aria-label={`Trạng thái gửi CQT ${row.orderCode}`}
                            value={subStatus}
                            onChange={(e) =>
                              void onUpdateSubmissionStatus(row, e.target.value as EInvoiceSubmissionStatus)
                            }
                            style={{
                              height: 28,
                              padding: '0 8px',
                              borderRadius: 999,
                              border: `1px solid ${subStatus === 'Submitted' ? '#86efac' : '#cbd5e1'}`,
                              background: subStatus === 'Submitted' ? '#ecfdf5' : '#ffffff',
                              color: subStatus === 'Submitted' ? '#047857' : '#334155',
                              fontSize: 11.5,
                              fontWeight: 600,
                              cursor: 'pointer',
                              outline: 'none',
                            }}
                          >
                            <option value="Drafted">Chờ gửi CQT</option>
                            <option value="Submitted">Đã gửi CQT</option>
                          </select>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                          {subStatus === 'NotCreated' ? (
                            <button
                              type="button"
                              title="Lập hóa đơn điện tử"
                              aria-label={`Lập hóa đơn ${row.orderCode}`}
                              style={{ ...ACTION_ICON_STYLE, background: '#0f766e', borderColor: '#0f766e', color: '#ffffff' }}
                              onClick={() => onDraftOrEditInvoice(row)}
                            >
                              <FilePlus2 size={14} />
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                title="Xem bản thể hiện hóa đơn"
                                aria-label={`Xem hóa đơn ${row.invoiceNumber || row.orderCode}`}
                                style={ACTION_ICON_STYLE}
                                onClick={() => onPreviewInvoice(row)}
                              >
                                <Eye size={14} />
                              </button>
                              <button
                                type="button"
                                title="Tải file XML hóa đơn để nộp CQT"
                                aria-label={`Tải XML ${row.invoiceNumber || row.orderCode}`}
                                style={{ ...ACTION_ICON_STYLE, color: '#0369a1', borderColor: '#bae6fd' }}
                                onClick={() => onDownloadXml([row])}
                              >
                                <Code2 size={14} />
                              </button>
                              {row.nature === 'Original' && (
                                <button
                                  type="button"
                                  title="Lập hóa đơn điều chỉnh hoặc thay thế từ hóa đơn gốc này"
                                  aria-label={`Điều chỉnh hoặc thay thế ${row.invoiceNumber || row.orderCode}`}
                                  style={{ ...ACTION_ICON_STYLE, color: '#0f766e', borderColor: '#99f6e4' }}
                                  onClick={() => onCreateAdjustmentFrom(row)}
                                >
                                  <GitCompareArrows size={14} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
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
                <strong>{totalCount}</strong> chứng từ
              </span>
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span style={{ color: '#64748b' }}>Bản ghi/trang:</span>
                <select
                  aria-label="Số hóa đơn mỗi trang"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPageIndex(1);
                  }}
                  style={{ height: 28, padding: '0 8px', borderRadius: 5, border: '1px solid #cbd5e1', backgroundColor: '#ffffff', color: '#0f172a', fontSize: 12, fontWeight: 600, cursor: 'pointer', outline: 'none' }}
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
                style={{ height: 28, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: safePage <= 1 ? '#94a3b8' : '#334155', display: 'inline-flex', alignItems: 'center', gap: 3, cursor: safePage <= 1 ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 600 }}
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
                style={{ height: 28, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', color: safePage >= totalPages ? '#94a3b8' : '#334155', display: 'inline-flex', alignItems: 'center', gap: 3, cursor: safePage >= totalPages ? 'not-allowed' : 'pointer', fontSize: 12, fontWeight: 600 }}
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
