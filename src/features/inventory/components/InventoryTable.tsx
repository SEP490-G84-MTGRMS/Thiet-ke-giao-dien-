import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import { ArrowUpDown, Boxes, Hourglass } from 'lucide-react';
import type { InventoryItem } from '../types/inventory.types';
import { TablePagination } from '../../../components/common';
import '../../../styles/so-list-page.css';

interface Props {
  items: InventoryItem[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  onViewBatches: (item: InventoryItem) => void;
  onRowClick?: (item: InventoryItem) => void;
}

type SortField = 'sku' | 'productName' | 'onHand' | 'available' | 'totalValue' | 'status';
type SortDirection = 'asc' | 'desc';

const fmt = (n: number) => new Intl.NumberFormat('vi-VN').format(n);

const statusBadge = (status: InventoryItem['status']) => {
  if (status === 'Out') return { label: 'Hết hàng', bg: '#fef2f2', color: '#b91c1c', border: '#fecaca' };
  if (status === 'Low') return { label: 'Sắp hết', bg: '#fffbeb', color: '#b45309', border: '#fde68a' };
  if (status === 'NearExpiry') return { label: 'Cận hạn', bg: '#fff7ed', color: '#c2410c', border: '#fed7aa' };
  return { label: 'Đủ hàng', bg: '#f0fdf4', color: '#15803d', border: '#bbf7d0' };
};

const COL_WIDTHS: CSSProperties[] = [
  { width: '4%' },
  { width: '11%' },
  { width: '22%' },
  { width: '6%' },
  { width: '9%' },
  { width: '9%' },
  { width: '8%' },
  { width: '8%' },
  { width: '9%' },
  { width: '7%' },
  { width: '7%' },
];

const tableColGroup = (
  <colgroup>
    {COL_WIDTHS.map((style, i) => (
      <col key={i} style={style} />
    ))}
  </colgroup>
);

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
};

const tdBase: CSSProperties = {
  padding: '5px 6px',
  fontSize: 11,
  borderBottom: '1px solid #f1f5f9',
  color: '#1e293b',
  boxSizing: 'border-box',
  lineHeight: 1.35,
  overflowWrap: 'anywhere',
  wordBreak: 'break-word',
};

export const InventoryTable: FC<Props> = ({
  items,
  totalCount,
  pageIndex,
  pageSize,
  onPageChange,
  onPageSizeChange,
  onViewBatches,
  onRowClick,
}) => {
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<SortDirection>('asc');

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDir === 'asc') {
        setSortDir('desc');
      } else {
        setSortField(null);
        setSortDir('asc');
      }
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedItems = useMemo(() => {
    if (!sortField) return items;
    return [...items].sort((a, b) => {
      let valA: string | number = '';
      let valB: string | number = '';
      switch (sortField) {
        case 'sku':
          valA = a.sku.toLowerCase();
          valB = b.sku.toLowerCase();
          break;
        case 'productName':
          valA = a.productName.toLowerCase();
          valB = b.productName.toLowerCase();
          break;
        case 'onHand':
          valA = a.onHand;
          valB = b.onHand;
          break;
        case 'available':
          valA = a.available;
          valB = b.available;
          break;
        case 'totalValue':
          valA = a.totalValue;
          valB = b.totalValue;
          break;
        case 'status':
          valA = a.status;
          valB = b.status;
          break;
      }
      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [items, sortField, sortDir]);

  const startItem = totalCount === 0 ? 0 : (pageIndex - 1) * pageSize + 1;

  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hasScrollY, setHasScrollY] = useState(false);

  useEffect(() => {
    const updateScrollState = () => {
      if (bodyRef.current) {
        setHasScrollY(bodyRef.current.scrollHeight > bodyRef.current.clientHeight);
      }
    };

    updateScrollState();

    let observer: ResizeObserver | null = null;
    if (bodyRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        updateScrollState();
      });
      observer.observe(bodyRef.current);
    }

    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      if (observer) observer.disconnect();
    };
  }, [sortedItems, pageSize]);

  const handleBodyScroll = () => {
    if (headerRef.current && bodyRef.current) {
      headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
    }
  };

  const renderSortTh = (field: SortField, label: string, align: 'left' | 'right' | 'center' = 'left') => (
    <th
      onClick={() => handleSort(field)}
      style={{
        ...thBaseStyle,
        textAlign: align,
        cursor: 'pointer',
        userSelect: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: align === 'right' ? 'flex-end' : align === 'center' ? 'center' : 'flex-start',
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

  const tableStyle: CSSProperties = {
    width: '100%',
    tableLayout: 'fixed',
    borderCollapse: 'separate',
    borderSpacing: 0,
    textAlign: 'left',
    fontSize: 11,
  };

  return (
    <div className="so-list-table-card so-list-table-card--dense so-list-table-card--wrap">
      <div
        ref={headerRef}
        className="so-list-table-head"
        style={{ paddingRight: hasScrollY ? 6 : 0 }}
      >
        <table className="so-list-table" style={tableStyle}>
          {tableColGroup}
          <thead>
            <tr>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>#</th>
              {renderSortTh('sku', 'Mã hàng')}
              {renderSortTh('productName', 'Tên sản phẩm')}
              <th style={{ ...thBaseStyle, textAlign: 'center' }} title="Đơn vị nhập">ĐVT</th>
              <th style={{ ...thBaseStyle, textAlign: 'right' }}>Cách ly/Giữ</th>
              {renderSortTh('available', 'Khả dụng', 'right')}
              <th style={{ ...thBaseStyle, textAlign: 'right' }}>Đang đặt</th>
              <th style={{ ...thBaseStyle, textAlign: 'right' }}>Giá vốn</th>
              {renderSortTh('totalValue', 'Giá trị', 'right')}
              {renderSortTh('status', 'Trạng thái', 'center')}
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
        <table className="so-list-table" style={tableStyle}>
          {tableColGroup}
          <tbody>
            {sortedItems.length > 0 ? (
              sortedItems.map((item, idx) => {
                const badge = statusBadge(item.status);
                const rowNo = startItem + idx;
                return (
                  <tr
                    key={item.id}
                    onClick={() => onRowClick?.(item)}
                    style={{
                      backgroundColor: '#ffffff',
                      transition: 'background-color 0.12s ease',
                      cursor: onRowClick ? 'pointer' : 'default',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.backgroundColor = '#f8fafc';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.backgroundColor = '#ffffff';
                    }}
                  >
                    <td style={{ ...tdBase, textAlign: 'center', color: '#64748b' }}>{rowNo}</td>
                    <td
                      style={{
                        ...tdBase,
                        fontFamily: 'var(--font-mono, monospace)',
                        fontWeight: 600,
                        color: '#0f766e',
                      }}
                      title={item.sku}
                    >
                      {item.sku}
                    </td>
                    <td className="so-list-td--wrap" style={tdBase} title={item.productName}>
                      <div className="so-list-name">{item.productName}</div>
                    </td>
                    <td style={{ ...tdBase, textAlign: 'center' }}>{item.unit}</td>
                    <td
                      style={{
                        ...tdBase,
                        textAlign: 'right',
                        color: item.committed > 0 || (item.expiredQty ?? 0) > 0 ? '#dc2626' : '#64748b',
                      }}
                      title={`Giữ chỗ: ${fmt(item.reserved ?? 0)} | Cách ly: ${fmt(item.quarantined ?? 0)} | Hết hạn: ${fmt(item.expiredQty ?? 0)}`}
                    >
                      <div>{fmt(item.committed)}</div>
                      {(item.expiredQty ?? 0) > 0 && (
                        <div style={{ fontSize: 10, color: '#b91c1c', fontWeight: 600 }}>
                          Hết hạn: {fmt(item.expiredQty ?? 0)}
                        </div>
                      )}
                    </td>
                    <td
                      style={{
                        ...tdBase,
                        textAlign: 'right',
                        fontWeight: 700,
                        color: item.available <= item.reorderPoint ? '#dc2626' : '#16a34a',
                      }}
                    >
                      {fmt(item.available)}
                    </td>
                    <td
                      style={{
                        ...tdBase,
                        textAlign: 'right',
                        fontWeight: 700,
                        color: item.onOrder > 0 ? '#2563eb' : '#94a3b8',
                      }}
                    >
                      {fmt(item.onOrder)}
                    </td>
                    <td style={{ ...tdBase, textAlign: 'right' }}>{fmt(item.avgCost)}</td>
                    <td style={{ ...tdBase, textAlign: 'right', fontWeight: 600 }}>{fmt(item.totalValue)}</td>
                    <td style={{ ...tdBase, textAlign: 'center' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '2px 7px',
                          borderRadius: 6,
                          fontSize: 10.5,
                          fontWeight: 600,
                          backgroundColor: badge.bg,
                          color: badge.color,
                          border: `1px solid ${badge.border}`,
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {badge.label}
                      </span>
                    </td>
                      <td
                        style={{ ...tdBase, textAlign: 'center', whiteSpace: 'nowrap' }}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => onViewBatches(item)}
                          title="Mở màn hạn sử dụng để xem từng lô của sản phẩm này"
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            height: 26,
                            padding: '0 8px',
                            borderRadius: 6,
                            fontSize: 11,
                            fontWeight: 600,
                            background: '#ffffff',
                            border: '1px solid #0d9488',
                            color: '#0f766e',
                            cursor: 'pointer',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          <Hourglass size={12} />
                          <span>HSD</span>
                        </button>
                      </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={11}
                  style={{
                    textAlign: 'center',
                    padding: '48px 16px',
                    color: '#64748b',
                    fontSize: 13,
                    borderBottom: '1px solid #f1f5f9',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                    <Boxes size={36} color="#cbd5e1" />
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      Không tìm thấy dòng tồn kho phù hợp
                    </span>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>
                      Vui lòng thử thay đổi từ khóa tìm kiếm hoặc bấm &quot;Đặt lại&quot; bộ lọc.
                    </span>
                  </div>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <TablePagination
        currentPage={pageIndex}
        pageSize={pageSize}
        totalItems={totalCount}
        pageSizeOptions={[10, 15, 20, 50]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        itemLabel="dòng tồn kho"
      />
    </div>
  );
};
