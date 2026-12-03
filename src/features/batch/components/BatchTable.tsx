import { useState, useMemo, useRef, useEffect } from 'react';
import type { FC, CSSProperties } from 'react';
import {
  ArrowUpDown,
  PackageOpen,
  Eye,
  AlertTriangle,
  ClipboardCheck,
  ChefHat,
} from 'lucide-react';
import type { BatchItem, BatchStatus } from '../types/batch.types';
import { TablePagination } from '../../../components/common';

interface BatchTableProps {
  batches: BatchItem[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  showHoldBreakdown?: boolean;
  onQuickStocktake?: (batch: BatchItem) => void;
  onProcessBatch?: (batch: BatchItem) => void;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newSize: number) => void;
  onSelectBatch: (batch: BatchItem) => void;
  onWriteOffClick: (batch: BatchItem) => void;
  onResetFilters: () => void;
}

const isKgBatch = (row: BatchItem) =>
  Boolean(row.isWeightProduct) || String(row.unit || '').trim().toLowerCase() === 'kg';

const fmtQty = (n: number) =>
  n.toLocaleString('vi-VN', { maximumFractionDigits: 3 });

/** Tồn đang lưu theo ĐVT tồn (base). Chỉ quy đổi khi cần hiển thị theo ĐVT nhập. */
const getPurchaseQty = (stockQty: number, rate: number) => {
  const r = rate > 0 ? rate : 1;
  return Math.round((stockQty / r) * 1000) / 1000;
};

const getUnitMeta = (row: BatchItem) => {
  const stockUnit = (row.stockUnit || row.unit || 'Cái').trim() || 'Cái';
  const purchaseUnit = (row.unit || '').trim() || stockUnit;
  const rate = Number(row.purchaseToStockRate) > 0 ? Number(row.purchaseToStockRate) : 1;
  const sameUnit = rate === 1 || purchaseUnit.toLowerCase() === stockUnit.toLowerCase();
  const rateLabel = Number.isInteger(rate) ? String(rate) : rate.toLocaleString('vi-VN');
  return { stockUnit, purchaseUnit, rate, sameUnit, rateLabel };
};

type SortField =
  | 'productName'
  | 'sku'
  | 'batchCode'
  | 'expiryDate'
  | 'daysLeft'
  | 'qtyCurrent'
  | 'costPrice'
  | 'status';
type SortOrder = 'asc' | 'desc';

const formatCurrency = (val: number): string =>
  new Intl.NumberFormat('vi-VN').format(val) + ' đ';

const thBaseStyle: CSSProperties = {
  backgroundColor: '#f8fafc',
  padding: '6px 5px',
  fontSize: 10.5,
  fontWeight: 700,
  color: '#334155',
  textTransform: 'uppercase',
  letterSpacing: '0.01em',
  whiteSpace: 'nowrap',
  lineHeight: 1.2,
  boxSizing: 'border-box',
  borderBottom: '1px solid #cbd5e1',
  userSelect: 'none',
};

export const BatchTable: FC<BatchTableProps> = ({
  batches,
  totalCount,
  pageIndex,
  pageSize,
  showHoldBreakdown = true,
  onQuickStocktake,
  onProcessBatch,
  onPageChange,
  onPageSizeChange,
  onSelectBatch,
  onWriteOffClick: _onWriteOffClick,
  onResetFilters,
}) => {
  const [sortField, setSortField] = useState<SortField | null>('sku');
  const [sortOrder, setSortOrder] = useState<SortOrder>('asc');

  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hasScrollY, setHasScrollY] = useState(false);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortOrder === 'asc') {
        setSortOrder('desc');
      } else {
        setSortField(null);
        setSortOrder('asc');
      }
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
  };

  const sortedBatches = useMemo(() => {
    const qtyOf = (r: BatchItem) => {
      if (isKgBatch(r)) {
        return Number(
          r.rawSellableQty ??
            r.qtyAvailable ??
            Math.max(0, (Number(r.qtyCurrent) || 0) - (Number(r.packagedQty) || 0))
        );
      }
      return Number(r.qtyCurrent) || 0;
    };

    return [...batches].sort((a, b) => {
      // Mặc định / tie-break: gom các dòng cùng SKU lại với nhau
      const skuCmp = a.sku.toLowerCase().localeCompare(b.sku.toLowerCase(), 'vi');

      if (!sortField) {
        if (skuCmp !== 0) return skuCmp;
        return a.daysLeft - b.daysLeft;
      }

      let valA: string | number = '';
      let valB: string | number = '';

      switch (sortField) {
        case 'productName':
          valA = a.productName.toLowerCase();
          valB = b.productName.toLowerCase();
          break;
        case 'sku':
          valA = a.sku.toLowerCase();
          valB = b.sku.toLowerCase();
          break;
        case 'batchCode':
          valA = a.batchCode.toLowerCase();
          valB = b.batchCode.toLowerCase();
          break;
        case 'expiryDate':
          valA = a.rawExpiryDate;
          valB = b.rawExpiryDate;
          break;
        case 'daysLeft':
          valA = a.daysLeft;
          valB = b.daysLeft;
          break;
        case 'qtyCurrent':
          valA = qtyOf(a);
          valB = qtyOf(b);
          break;
        case 'costPrice':
          valA = a.costPrice;
          valB = b.costPrice;
          break;
        case 'status':
          valA = a.status;
          valB = b.status;
          break;
      }

      if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
      if (valA > valB) return sortOrder === 'asc' ? 1 : -1;

      // Cùng giá trị cột đang sort → giữ nhóm SKU, trong SKU theo HSD (FEFO)
      if (sortField !== 'sku' && skuCmp !== 0) return skuCmp;
      return a.daysLeft - b.daysLeft;
    });
  }, [batches, sortField, sortOrder]);

  useEffect(() => {
    const updateScrollState = () => {
      if (bodyRef.current) {
        setHasScrollY(bodyRef.current.scrollHeight > bodyRef.current.clientHeight);
      }
    };
    updateScrollState();
    let observer: ResizeObserver | null = null;
    if (bodyRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(updateScrollState);
      observer.observe(bodyRef.current);
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
    };
  }, [sortedBatches, pageSize]);

  const handleBodyScroll = () => {
    if (headerRef.current && bodyRef.current) {
      headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
    }
  };

  const tableFitStyle: CSSProperties = {
    // Giữ nhịp đọc ổn định ở màn hình nhỏ; màn hình rộng sẽ phân bổ theo colgroup.
    minWidth: 1680,
    width: '100%',
    tableLayout: 'fixed',
  };

  const tableColGroup = (
    <colgroup>
      <col style={{ width: '7%' }} />
      <col style={{ width: '13%' }} />
      <col style={{ width: '10%' }} />
      <col style={{ width: '7%' }} />
      <col style={{ width: '11%' }} />
      <col style={{ width: '7%' }} />
      <col style={{ width: '7%' }} />
      <col style={{ width: '5%' }} />
      <col style={{ width: '6%' }} />
      <col style={{ width: '8%' }} />
      <col style={{ width: '6%' }} />
      <col style={{ width: '6%' }} />
      <col style={{ width: '7%' }} />
    </colgroup>
  );

  const renderStatusBadge = (status: BatchStatus) => {
    const map: Record<BatchStatus, { bg: string; color: string; border: string; label: string }> = {
      Expired: { bg: '#fef2f2', color: '#b91c1c', border: '#fecaca', label: 'Hết hạn' },
      Critical: { bg: '#fffbeb', color: '#b45309', border: '#fde68a', label: 'Khẩn cấp' },
      Warning: { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe', label: 'Cận hạn' },
      Normal: { bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0', label: 'An toàn' },
    };
    const s = map[status];
    return (
      <span
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: '2px 7px',
          borderRadius: 6,
          fontSize: 10.5,
          fontWeight: 600,
          color: s.color,
          backgroundColor: s.bg,
          border: `1px solid ${s.border}`,
          whiteSpace: 'nowrap',
        }}
      >
        {s.label}
      </span>
    );
  };

  const renderDaysLeft = (days: number, expiryDate?: string, status?: BatchStatus) => {
    if (days >= 9999 || !expiryDate || expiryDate === '—') {
      return (
        <span style={{ color: '#94a3b8', fontWeight: 600, fontFamily: 'monospace' }}>—</span>
      );
    }
    if (days < 0 || status === 'Expired') {
      return (
        <span
          style={{
            color: '#e11d48',
            fontWeight: 800,
            fontFamily: 'monospace',
            display: 'inline-flex',
            alignItems: 'center',
            gap: 3,
          }}
        >
          <AlertTriangle size={12} color="#e11d48" />
          {days}
        </span>
      );
    }
    // Màu theo Status BE (ngưỡng NearExpiryThresholdDays từng SP) — không hardcode 30 ngày
    if (status === 'Critical') {
      return (
        <span style={{ color: '#d97706', fontWeight: 800, fontFamily: 'monospace' }}>{days}</span>
      );
    }
    if (status === 'Warning') {
      return (
        <span style={{ color: '#2563eb', fontWeight: 700, fontFamily: 'monospace' }}>{days}</span>
      );
    }
    return (
      <span style={{ color: '#334155', fontWeight: 600, fontFamily: 'monospace' }}>{days}</span>
    );
  };

  const SortTh: FC<{
    field: SortField;
    label: string;
    align?: 'left' | 'right' | 'center';
  }> = ({ field, label, align = 'left' }) => (
    <th
      onClick={() => handleSort(field)}
      style={{
        ...thBaseStyle,
        cursor: 'pointer',
        userSelect: 'none',
        textAlign: align,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent:
            align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
          gap: 4,
        }}
      >
        <span>{label}</span>
        <ArrowUpDown
          size={11}
          style={{ color: sortField === field ? '#0f766e' : '#94a3b8', flexShrink: 0 }}
        />
      </div>
    </th>
  );

  return (
    <div className="so-list-table-card so-list-table-card--dense so-list-table-card--wrap so-list-table-card--fit">
      <div
        ref={headerRef}
        className="so-list-table-head"
        style={{ paddingRight: hasScrollY ? 6 : 0 }}
      >
        <table className="so-list-table" style={tableFitStyle}>
          {tableColGroup}
          <thead>
            <tr>
              <SortTh field="sku" label="Mã SKU" />
              <SortTh field="productName" label="Tên sản phẩm" />
              <SortTh field="batchCode" label="Mã lô" />
              <th style={thBaseStyle}>Vị trí kệ</th>
              <th style={thBaseStyle}>Chi nhánh</th>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>Ngày SX</th>
              <SortTh field="expiryDate" label="Hạn dùng" align="center" />
              <SortTh field="daysLeft" label="Còn (ngày)" align="right" />
              <th
                style={{ ...thBaseStyle, textAlign: 'center' }}
                title="Đơn vị nhập (purchase UoM)"
              >
                ĐVT nhập
              </th>
              <SortTh
                field="qtyCurrent"
                label="Tồn"
                align="right"
              />
              <SortTh field="costPrice" label="Giá vốn" align="right" />
              <SortTh field="status" label="Trạng thái" align="center" />
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>Thao tác</th>
            </tr>
          </thead>
        </table>
      </div>

      <div
        ref={bodyRef}
        className="so-list-table-body supplier-table-scroll-container"
        onScroll={handleBodyScroll}
      >
        <table className="so-list-table" style={tableFitStyle}>
          {tableColGroup}
          <tbody>
            {sortedBatches.length === 0 ? (
              <tr>
                <td
                  colSpan={13}
                  style={{
                    padding: '48px 16px',
                    textAlign: 'center',
                    color: '#64748b',
                    borderBottom: '1px solid #f1f5f9',
                  }}
                >
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      gap: 8,
                    }}
                  >
                    <PackageOpen size={36} color="#cbd5e1" />
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      Không tìm thấy lô hàng nào phù hợp với bộ lọc
                    </span>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>
                      Thử đổi điều kiện hoặc đặt lại bộ lọc.
                    </span>
                    <button
                      type="button"
                      className="po-btn po-btn-secondary"
                      onClick={onResetFilters}
                      style={{ marginTop: 8, height: 32, padding: '0 14px' }}
                    >
                      Đặt lại bộ lọc
                    </button>
                  </div>
                </td>
              </tr>
            ) : (
              sortedBatches.map((row) => {
                return (
                  <tr key={row.id} className="so-list-row">
                    <td>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono, monospace)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#0f766e',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.35,
                        }}
                      >
                        {row.sku}
                      </span>
                    </td>

                    <td className="so-list-td--wrap">
                      <button
                        type="button"
                        onClick={() => onSelectBatch(row)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                        title="Xem chi tiết lô"
                      >
                        <div className="so-list-name" style={{ color: '#0f766e' }}>
                          {row.productName}
                        </div>
                      </button>
                    </td>

                    <td>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono, monospace)',
                          fontSize: 11,
                          fontWeight: 700,
                          color: row.batchCode === '—' ? '#94a3b8' : '#0f172a',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.35,
                        }}
                      >
                        {row.batchCode}
                      </span>
                    </td>

                    <td>
                      <span
                        style={{
                          fontFamily: 'var(--font-mono, monospace)',
                          fontSize: 11,
                          fontWeight: 600,
                          color: '#334155',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.35,
                        }}
                      >
                        {row.shelfLocation}
                      </span>
                    </td>

                    <td style={{ color: '#475569', fontSize: 11, lineHeight: 1.35 }}>
                      {row.branchName}
                    </td>

                    <td style={{ textAlign: 'center', fontWeight: 500, color: row.mfgDate === '—' ? '#94a3b8' : '#334155' }}>
                      {row.mfgDate || '—'}
                    </td>

                    <td style={{ textAlign: 'center', fontWeight: 600, color: row.expiryDate === '—' ? '#94a3b8' : '#1e293b' }}>
                      {row.expiryDate || '—'}
                    </td>

                    <td style={{ textAlign: 'right' }}>
                      {renderDaysLeft(row.daysLeft, row.expiryDate, row.status)}
                    </td>

                    {(() => {
                      const { stockUnit, purchaseUnit, rate, sameUnit, rateLabel } = getUnitMeta(row);
                      const stockQty = Number(row.qtyCurrent) || 0;
                      const packagedQty = Number(row.packagedQty) || 0;
                      const isWeight = isKgBatch(row);
                      // SP kg: Tồn = nguyên quả còn (đã trừ kg đóng khay). QOH vẫn gồm kg trong khay.
                      const displayStock = isWeight
                        ? Number(
                            row.rawSellableQty ??
                              row.qtyAvailable ??
                              Math.max(0, stockQty - packagedQty)
                          ) || 0
                        : stockQty;
                      const availStock = row.qtyAvailable ?? stockQty;
                      const hasHold =
                        !isWeight &&
                        ((row.qtyQuarantined ?? 0) > 0 || (row.qtyReserved ?? 0) > 0);
                      const packagedPurchase = getPurchaseQty(packagedQty, rate);

                      return (
                        <>
                          {/* Chỉ tên đơn vị nhập */}
                          <td
                            style={{
                              textAlign: 'center',
                              fontWeight: 700,
                              color: '#334155',
                            }}
                            title={
                              sameUnit
                                ? purchaseUnit
                                : `1 ${purchaseUnit} = ${rateLabel} ${stockUnit}`
                            }
                          >
                            {purchaseUnit}
                          </td>

                          {/* Tồn luôn hiển thị theo đơn vị tồn (base) */}
                          <td
                            style={{
                              textAlign: 'right',
                              fontFamily: 'monospace',
                              fontWeight: 800,
                              color: '#0f172a',
                            }}
                            title={
                              isWeight
                                ? `Nguyên quả còn: ${fmtQty(displayStock)} ${stockUnit}` +
                                  (packagedQty > 0
                                    ? ` · Đã đóng khay: ${fmtQty(packagedQty)} ${stockUnit}` +
                                      ` · Tổng tồn: ${fmtQty(stockQty)} ${stockUnit}`
                                    : ` · Tổng tồn: ${fmtQty(stockQty)} ${stockUnit}`)
                                : sameUnit
                                  ? undefined
                                  : `Tồn gốc: ${fmtQty(stockQty)} ${stockUnit}`
                            }
                          >
                            <div>
                              {fmtQty(displayStock)}{' '}
                              <span style={{ fontWeight: 600, color: '#64748b' }}>{stockUnit}</span>
                            </div>
                            {isWeight && packagedQty > 0 && (
                              <div style={{ fontSize: 10, fontWeight: 600, color: '#0f766e', lineHeight: 1.2 }}>
                                Khay: {fmtQty(packagedPurchase)} {purchaseUnit}
                              </div>
                            )}
                            {showHoldBreakdown && hasHold && (
                              <div style={{ fontSize: 10, fontWeight: 600, color: '#b45309', lineHeight: 1.2 }}>
                                KD: {fmtQty(Number(availStock) || 0)} {stockUnit}
                                {(row.qtyQuarantined ?? 0) > 0
                                  ? ` · CL:${fmtQty(row.qtyQuarantined ?? 0)} ${stockUnit}`
                                  : ''}
                                {(row.qtyReserved ?? 0) > 0
                                  ? ` · RTV:${fmtQty(row.qtyReserved ?? 0)} ${stockUnit}`
                                  : ''}
                              </div>
                            )}
                          </td>
                        </>
                      );
                    })()}

                    <td
                      style={{
                        textAlign: 'right',
                        fontFamily: 'monospace',
                        fontSize: 11,
                        color: '#475569',
                      }}
                    >
                      {formatCurrency(row.costPrice)}
                    </td>

                    <td className="so-list-td--status" style={{ textAlign: 'center' }}>
                      {renderStatusBadge(row.status)}
                    </td>

                    <td
                      className="so-list-td--actions"
                      style={{
                        textAlign: 'center',
                        overflow: 'visible',
                        paddingLeft: 4,
                        paddingRight: 4,
                      }}
                    >
                      <div
                        className="so-list-actions"
                        style={{ justifyContent: 'center', gap: 4, flexWrap: 'nowrap' }}
                      >
                        <button
                          type="button"
                          className="so-list-action-btn so-list-action-btn--icon so-list-action-btn--success"
                          onClick={() => onSelectBatch(row)}
                          title="Chi tiết"
                          aria-label="Chi tiết"
                        >
                          <Eye size={13} />
                        </button>
                        {onQuickStocktake && (
                          <button
                            type="button"
                            className="so-list-action-btn so-list-action-btn--icon"
                            onClick={() => onQuickStocktake(row)}
                            title={
                              row.status === 'Expired' || row.status === 'Critical'
                                ? 'Kiểm kê / xuất hủy'
                                : 'Kiểm kê lô hàng này'
                            }
                            aria-label="Kiểm kê lô hàng"
                            style={{
                              color: row.status === 'Expired' ? '#dc2626' : '#0f766e',
                              borderColor: row.status === 'Expired' ? '#fecaca' : '#99f6e4',
                            }}
                          >
                            <ClipboardCheck size={13} />
                          </button>
                        )}
                        {onProcessBatch && isKgBatch(row) && (
                          <button
                            type="button"
                            className="so-list-action-btn so-list-action-btn--icon"
                            onClick={() => onProcessBatch(row)}
                            title="Quản lý / chế biến khay"
                            aria-label="Quản lý khay"
                            style={{
                              color: '#b45309',
                              borderColor: '#fde68a',
                              background: '#fffbeb',
                            }}
                          >
                            <ChefHat size={13} />
                          </button>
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

      <TablePagination
        currentPage={pageIndex}
        pageSize={pageSize}
        totalItems={totalCount}
        pageSizeOptions={[10, 15, 20, 30, 50]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        itemLabel="lô hàng"
      />
    </div>
  );
};
