import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import { ArrowUpDown, Edit3, Package, Plus } from 'lucide-react';
import type { ProductItem } from '../types';
import { TablePagination } from '../../../components/common';

interface MasterProductTableProps {
  products: ProductItem[];
  totalCount: number;
  pageIndex: number;
  pageSize: number;
  userRole: 'StoreOwner' | 'Cashier' | string;
  isLoading?: boolean;
  selectedIds?: string[];
  onSelectionChange?: (ids: string[]) => void;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onEdit: (item: ProductItem) => void;
  onChangeStatus?: (item: ProductItem, nextStatus: 'Active' | 'Discontinued') => void;
  onOpenCreate: () => void;
}

type SortField = 'sku' | 'name' | 'costPrice' | 'sellingPrice' | 'status';
type SortDirection = 'asc' | 'desc';

interface ProductUnitOption {
  name: string;
  conversionRate: number;
  sellingPrice: number;
}

function getProductUnits(p: ProductItem): ProductUnitOption[] {
  const baseName = (p.baseUnit || 'Cái').trim() || 'Cái';
  const seen = new Set<string>([baseName.toLowerCase()]);
  const list: ProductUnitOption[] = [
    {
      name: baseName,
      conversionRate: 1,
      sellingPrice: Number(p.sellingPrice) || 0,
    },
  ];
  const conversions = [...(p.uomConversions || [])]
    .filter((u) => Boolean(u.unitName && u.unitName.trim()))
    .sort((a, b) => (a.conversionRate || 1) - (b.conversionRate || 1));

  for (const u of conversions) {
    const name = u.unitName.trim();
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    list.push({
      name,
      conversionRate: Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1,
      sellingPrice: Number(u.price) || 0,
    });
  }
  return list;
}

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

/** Căn giữa dọc, text dài tự rút gọn với dấu ... */
const cellTextStyle: CSSProperties = {
  display: 'block',
  width: '100%',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  lineHeight: 1.35,
  fontSize: 11.5,
};

export const MasterProductTable: FC<MasterProductTableProps> = ({
  products,
  totalCount,
  pageIndex,
  pageSize,
  isLoading = false,
  selectedIds = [],
  onSelectionChange,
  onPageChange,
  onPageSizeChange,
  onEdit,
  onChangeStatus,
  onOpenCreate,
}) => {
  const [sortField, setSortField] = useState<SortField | null>('sku');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [selectedUnitByProduct, setSelectedUnitByProduct] = useState<Record<string, string>>({});

  const headerRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [hasScrollY, setHasScrollY] = useState(false);
  const [emptyViewportWidth, setEmptyViewportWidth] = useState(0);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      if (sortDir === 'asc') setSortDir('desc');
      else {
        setSortField(null);
        setSortDir('asc');
      }
    } else {
      setSortField(field);
      setSortDir('asc');
    }
  };

  const sortedProducts = useMemo(() => {
    if (!sortField) return products;
    return [...products].sort((a, b) => {
      let cmp = 0;
      switch (sortField) {
        case 'sku':
          cmp = (a.productCode || '').localeCompare(b.productCode || '', undefined, {
            numeric: true,
            sensitivity: 'base',
          });
          break;
        case 'name':
          cmp = (a.productName || '').localeCompare(b.productName || '', 'vi', { sensitivity: 'base' });
          break;
        case 'costPrice':
          cmp = (a.costPrice ?? 0) - (b.costPrice ?? 0);
          break;
        case 'sellingPrice':
          cmp = (a.sellingPrice ?? 0) - (b.sellingPrice ?? 0);
          break;
        case 'status':
          cmp = (a.status || '').localeCompare(b.status || '');
          break;
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [products, sortField, sortDir]);

  useEffect(() => {
    const updateScrollState = () => {
      if (bodyRef.current) {
        setHasScrollY(bodyRef.current.scrollHeight > bodyRef.current.clientHeight);
        setEmptyViewportWidth(bodyRef.current.clientWidth);
      }
    };
    updateScrollState();
    let observer: ResizeObserver | null = null;
    if (bodyRef.current && typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => updateScrollState());
      observer.observe(bodyRef.current);
    }
    window.addEventListener('resize', updateScrollState);
    return () => {
      window.removeEventListener('resize', updateScrollState);
      observer?.disconnect();
    };
  }, [sortedProducts, pageSize]);

  const handleBodyScroll = () => {
    if (headerRef.current && bodyRef.current) {
      headerRef.current.scrollLeft = bodyRef.current.scrollLeft;
    }
  };

  const currentPageIds = sortedProducts.map((p) => p.id);
  const allCurrentPageSelected =
    currentPageIds.length > 0 && currentPageIds.every((id) => selectedIds.includes(id));

  const toggleSelectAll = () => {
    if (!onSelectionChange) return;
    if (allCurrentPageSelected) {
      onSelectionChange(selectedIds.filter((id) => !currentPageIds.includes(id)));
    } else {
      const merged = Array.from(new Set([...selectedIds, ...currentPageIds]));
      onSelectionChange(merged);
    }
  };

  const toggleSelectOne = (id: string) => {
    if (!onSelectionChange) return;
    if (selectedIds.includes(id)) {
      onSelectionChange(selectedIds.filter((x) => x !== id));
    } else {
      onSelectionChange([...selectedIds, id]);
    }
  };

  const tableColGroup = (
    <colgroup>
      <col style={{ width: '3%' }} />
      <col style={{ width: '3%' }} />
      <col style={{ width: '4.5%' }} />
      <col style={{ width: '11%' }} />
      <col style={{ width: '22%' }} />
      <col style={{ width: '7.5%' }} />
      <col style={{ width: '9.5%' }} />
      <col style={{ width: '9.5%' }} />
      <col style={{ width: '6.5%' }} />
      <col style={{ width: '7.5%' }} />
      <col style={{ width: '10%' }} />
      <col style={{ width: '6%' }} />
    </colgroup>
  );

  const tableFitStyle: CSSProperties = {
    width: '100%',
    minWidth: 0,
    tableLayout: 'fixed',
  };

  const colSpan = 12;

  const sortIcon = (field: SortField) => (
    <ArrowUpDown
      size={11}
      style={{ color: sortField === field ? '#0f766e' : '#94a3b8', flexShrink: 0 }}
    />
  );

  return (
    <div className="so-list-table-card so-list-table-card--fit so-list-table-card--dense master-product-table--centered">
      <div
        ref={headerRef}
        className="so-list-table-head"
        style={{ paddingRight: hasScrollY ? 6 : 0 }}
      >
        <table className="so-list-table" style={tableFitStyle}>
          {tableColGroup}
          <thead>
            <tr>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>
                <input
                  type="checkbox"
                  checked={allCurrentPageSelected}
                  onChange={toggleSelectAll}
                  aria-label="Chọn tất cả sản phẩm trang hiện tại"
                  style={{ width: 14, height: 14, accentColor: '#0066FF', cursor: 'pointer', verticalAlign: 'middle' }}
                />
              </th>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>#</th>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>Ảnh</th>
              <th
                onClick={() => handleSort('sku')}
                style={{ ...thBaseStyle, cursor: 'pointer' }}
                title="Sắp xếp theo mã hàng"
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <span>Mã hàng</span>
                  {sortIcon('sku')}
                </div>
              </th>
              <th
                onClick={() => handleSort('name')}
                style={{ ...thBaseStyle, cursor: 'pointer' }}
                title="Sắp xếp theo tên hàng hóa"
              >
                <div style={{ display: 'inline-flex', alignItems: 'center', gap: 3 }}>
                  <span>Tên hàng</span>
                  {sortIcon('name')}
                </div>
              </th>
              <th style={thBaseStyle}>
                <span>ĐVT</span>
              </th>
              <th
                onClick={() => handleSort('costPrice')}
                style={{ ...thBaseStyle, textAlign: 'right', cursor: 'pointer' }}
                title="Sắp xếp theo giá vốn"
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 3,
                    width: '100%',
                  }}
                >
                  <span>Giá vốn</span>
                  {sortIcon('costPrice')}
                </div>
              </th>
              <th
                onClick={() => handleSort('sellingPrice')}
                style={{ ...thBaseStyle, textAlign: 'right', cursor: 'pointer' }}
                title="Sắp xếp theo giá bán"
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'flex-end',
                    gap: 3,
                    width: '100%',
                  }}
                >
                  <span>Giá bán</span>
                  {sortIcon('sellingPrice')}
                </div>
              </th>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>
                <span>Lô &amp; HSD</span>
              </th>
              <th style={{ ...thBaseStyle, textAlign: 'center', whiteSpace: 'nowrap' }} title="Số ngày trước HSD tính cảnh báo hạn">
                <span>Cảnh báo hạn</span>
              </th>
              <th
                onClick={() => handleSort('status')}
                style={{ ...thBaseStyle, textAlign: 'center', cursor: 'pointer' }}
                title="Sắp xếp theo trạng thái"
              >
                <div
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    width: '100%',
                  }}
                >
                  <span>Trạng thái</span>
                  {sortIcon('status')}
                </div>
              </th>
              <th style={{ ...thBaseStyle, textAlign: 'center' }}>
                <span>Thao tác</span>
              </th>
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
            {sortedProducts.length > 0 ? (
              sortedProducts.map((p, idx) => {
                const stt = (pageIndex - 1) * pageSize + idx + 1;
                const isActive = p.status === 'Active';
                const unitOptions = getProductUnits(p);
                const selectedUnitName = selectedUnitByProduct[p.id] || unitOptions[0].name;
                const activeUnit =
                  unitOptions.find((u) => u.name === selectedUnitName) || unitOptions[0];
                const unitCostPrice =
                  p.costPrice != null && Number(p.costPrice) > 0
                    ? Math.round(Number(p.costPrice) * activeUnit.conversionRate)
                    : null;
                const unitSellingPrice = activeUnit.sellingPrice;
                const isSelected = selectedIds.includes(p.id);
                return (
                  <tr
                    key={p.id}
                    style={{
                      backgroundColor: isSelected
                        ? '#F0F6FF'
                        : !isActive
                          ? '#f8fafc'
                          : undefined,
                      opacity: !isActive ? 0.8 : 1,
                    }}
                  >
                    <td
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 4px',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectOne(p.id)}
                        aria-label={`Chọn ${p.productName}`}
                        style={{ width: 14, height: 14, accentColor: '#0066FF', cursor: 'pointer', verticalAlign: 'middle' }}
                      />
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 6px',
                        color: '#64748b',
                        fontWeight: 600,
                        fontSize: 11,
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      {stt}
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 4px',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      {p.imageUrl ? (
                        <img
                          src={p.imageUrl}
                          alt=""
                          style={{
                            width: 32,
                            height: 32,
                            borderRadius: 6,
                            objectFit: 'cover',
                            border: '1px solid #e2e8f0',
                            display: 'block',
                            margin: '0 auto',
                          }}
                        />
                      ) : (
                        <div
                          style={{
                            width: 32,
                            height: 32,
                            margin: '0 auto',
                            borderRadius: 6,
                            border: '1px dashed #cbd5e1',
                            backgroundColor: '#f8fafc',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 9,
                            color: '#94a3b8',
                          }}
                        >
                          N/A
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '6px 6px', verticalAlign: 'middle', borderBottom: '1px solid #f1f5f9' }}>
                      <span
                        className="product-code-link"
                        style={{ ...cellTextStyle, fontWeight: 700, color: '#0f766e' }}
                        title={p.productCode}
                      >
                        {p.productCode}
                      </span>
                    </td>
                    <td style={{ padding: '6px 6px', verticalAlign: 'middle', borderBottom: '1px solid #f1f5f9' }}>
                      <span
                        style={{ ...cellTextStyle, fontWeight: 600, color: '#1e293b' }}
                        title={p.productName}
                      >
                        {p.productName}
                        {p.isCombo ? ' · Combo' : ''}
                      </span>
                    </td>
                    <td style={{ padding: '6px 4px', verticalAlign: 'middle', borderBottom: '1px solid #f1f5f9' }}>
                      <select
                        value={activeUnit.name}
                        title={activeUnit.name}
                        aria-label={`Đơn vị tính ${p.productName}`}
                        onChange={(e) =>
                          setSelectedUnitByProduct((prev) => ({
                            ...prev,
                            [p.id]: e.target.value,
                          }))
                        }
                        style={{
                          width: '100%',
                          maxWidth: 96,
                          height: 26,
                          padding: '0 6px',
                          borderRadius: 6,
                          border: '1px solid #DBE9FE',
                          backgroundColor: '#F7FAFF',
                          color: '#003D99',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                          outline: 'none',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {unitOptions.map((u) => (
                          <option key={u.name} value={u.name}>
                            {u.name}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        verticalAlign: 'middle',
                        padding: '6px 6px',
                        color: '#64748b',
                        fontSize: 11.5,
                        fontWeight: 600,
                        fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: '1px solid #f1f5f9',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {unitCostPrice != null ? `${unitCostPrice.toLocaleString('vi-VN')} đ` : '—'}
                    </td>
                    <td
                      style={{
                        textAlign: 'right',
                        verticalAlign: 'middle',
                        padding: '6px 6px',
                        color: '#0f172a',
                        fontSize: 12,
                        fontWeight: 700,
                        fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                        fontVariantNumeric: 'tabular-nums',
                        borderBottom: '1px solid #f1f5f9',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {`${unitSellingPrice.toLocaleString('vi-VN')} đ`}
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 4px',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      {p.hasBatches ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            fontSize: 10.5,
                            fontWeight: 700,
                            color: '#1d4ed8',
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            padding: '2px 6px',
                            borderRadius: 6,
                          }}
                        >
                          Có
                        </span>
                      ) : (
                        <span style={{ color: '#94a3b8', fontSize: 11 }}>—</span>
                      )}
                    </td>
                    <td
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 4px',
                        borderBottom: '1px solid #f1f5f9',
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: p.hasBatches ? '#0f766e' : '#94a3b8',
                        whiteSpace: 'nowrap',
                      }}
                      title={
                        p.hasBatches
                          ? `Cảnh báo hạn khi còn ≤ ${p.nearExpiryThresholdDays && p.nearExpiryThresholdDays > 0 ? p.nearExpiryThresholdDays : 30} ngày`
                          : 'Chỉ áp dụng khi bật quản lý lô'
                      }
                    >
                      {p.hasBatches
                        ? `${p.nearExpiryThresholdDays && p.nearExpiryThresholdDays > 0 ? p.nearExpiryThresholdDays : 30} ngày`
                        : '—'}
                    </td>
                    <td
                      className="so-list-td--status"
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 6px',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <select
                        value={isActive ? 'Active' : 'Discontinued'}
                        aria-label={`Trạng thái ${p.productName}`}
                        onChange={(e) =>
                          onChangeStatus?.(p, e.target.value as 'Active' | 'Discontinued')
                        }
                        style={{
                          height: 26,
                          padding: '0 8px',
                          borderRadius: 6,
                          fontSize: 11,
                          fontWeight: 600,
                          backgroundColor: isActive ? '#E8F9EE' : '#F1F5F9',
                          color: isActive ? '#15803d' : '#475569',
                          border: isActive ? '1px solid #BBF7D0' : '1px solid #CBD5E1',
                          cursor: 'pointer',
                          outline: 'none',
                        }}
                      >
                        <option value="Active">Đang bán</option>
                        <option value="Discontinued">Ngừng KD</option>
                      </select>
                    </td>
                    <td
                      className="so-list-td--actions"
                      style={{
                        textAlign: 'center',
                        verticalAlign: 'middle',
                        padding: '6px 6px',
                        borderBottom: '1px solid #f1f5f9',
                      }}
                    >
                      <div className="so-list-actions" style={{ justifyContent: 'center' }}>
                        <button
                          type="button"
                          className="so-list-action-btn"
                          title="Chỉnh sửa hàng hóa"
                          aria-label={`Chỉnh sửa ${p.productName}`}
                          onClick={() => onEdit(p)}
                        >
                          <Edit3 size={11} />
                          <span>Sửa</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            ) : (
              <tr>
                <td
                  colSpan={colSpan}
                  style={{
                    padding: 0,
                    borderBottom: '1px solid #f1f5f9',
                    verticalAlign: 'middle',
                  }}
                >
                  <div
                    style={{
                      position: 'sticky',
                      left: 0,
                      width: emptyViewportWidth || '100%',
                      minHeight: 220,
                      boxSizing: 'border-box',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 8,
                      padding: '48px 16px',
                      color: '#64748b',
                      fontSize: 13,
                      textAlign: 'center',
                    }}
                  >
                    <Package size={36} color="#cbd5e1" />
                    <span style={{ fontWeight: 600, color: '#475569' }}>
                      Chưa có sản phẩm nào phù hợp với bộ lọc
                    </span>
                    <span style={{ fontSize: 12, color: '#94a3b8' }}>
                      Thử đặt lại bộ lọc hoặc thêm hàng hóa mới vào danh mục Master.
                    </span>
                    <button
                      type="button"
                      onClick={onOpenCreate}
                      className="po-btn po-btn-primary"
                      style={{
                        marginTop: 8,
                        height: 32,
                        padding: '0 14px',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <Plus size={14} />
                      <span>Thêm hàng hóa</span>
                    </button>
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
        pageSizeOptions={[15, 20, 36, 48]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        itemLabel="hàng hóa"
        isLoading={isLoading}
      />
    </div>
  );
};

export default MasterProductTable;
