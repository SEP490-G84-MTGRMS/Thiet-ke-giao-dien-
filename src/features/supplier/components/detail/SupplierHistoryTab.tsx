import { useState, useMemo, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import { Search, RotateCcw, X, ArrowUpDown } from 'lucide-react';
import type { SupplierSummary, PurchaseOrderItem } from '../../types/supplier.types';
import { TablePagination } from '../../../../components/common/TablePagination';

interface Props {
  supplier: SupplierSummary;
  purchaseOrders: PurchaseOrderItem[];
}

const TX_STATUS_LABEL: Record<string, { text: string; color: string }> = {
  PENDING: { text: 'Chờ duyệt', color: '#b45309' },
  PENDING_APPROVAL: { text: 'Chờ duyệt', color: '#b45309' },
  PENDING_SUPPLIER: { text: 'Chờ NCC xác nhận', color: '#b45309' },
  APPROVED: { text: 'Đã duyệt', color: '#1d4ed8' },
  CONFIRMED: { text: 'Đã xác nhận', color: '#1d4ed8' },
  PARTIALLY_RECEIVED: { text: 'Nhận một phần', color: '#d97706' },
  COMPLETED: { text: 'Hoàn tất', color: '#047857' },
  CANCELLED: { text: 'Đã hủy', color: '#b91c1c' },
};

const STATUS_OPTIONS = [
  { value: '', label: 'Tất cả trạng thái' },
  { value: 'PENDING', label: 'Chờ duyệt' },
  { value: 'CONFIRMED', label: 'Đã xác nhận' },
  { value: 'PARTIALLY_RECEIVED', label: 'Nhận một phần' },
  { value: 'COMPLETED', label: 'Hoàn tất' },
  { value: 'CANCELLED', label: 'Đã hủy' },
];

const formatDateVi = (value?: string) => {
  if (!value) return '—';
  const match = value.slice(0, 10).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (match) return `${match[3]}/${match[2]}/${match[1]}`;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? value : d.toLocaleDateString('vi-VN');
};

type HistorySortField =
  | 'code'
  | 'type'
  | 'orderDate'
  | 'deliveryDate'
  | 'branchName'
  | 'totalAmount'
  | 'status';
type SortDir = 'asc' | 'desc';

export const SupplierHistoryTab: FC<Props> = ({ purchaseOrders }) => {
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'IMPORT' | 'RETURN'>('ALL');
  const [sortField, setSortField] = useState<HistorySortField | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');

  // Draft & applied search filters (theo đúng kiểu SupplierFilterBar ở trang Nhà cung cấp)
  const [draftCode, setDraftCode] = useState<string>('');
  const [draftBranch, setDraftBranch] = useState<string>('');
  const [draftStatus, setDraftStatus] = useState<string>('');

  const [appliedCode, setAppliedCode] = useState<string>('');
  const [appliedBranch, setAppliedBranch] = useState<string>('');
  const [appliedStatus, setAppliedStatus] = useState<string>('');

  const [pageIndex, setPageIndex] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(15);
  const fmt = (val: number) => new Intl.NumberFormat('vi-VN').format(val) + ' đ';

  const normalizedOrders = useMemo(
    () =>
      purchaseOrders.map((po) => ({
        ...po,
        transactionType:
          po.transactionType || (String(po.code || '').toUpperCase().startsWith('THN') ? 'RETURN' : 'IMPORT'),
      })),
    [purchaseOrders]
  );

  const branchOptions = useMemo(() => {
    const unique = new Set<string>();
    normalizedOrders.forEach((o) => {
      if (o.branchName?.trim()) unique.add(o.branchName.trim());
    });
    return Array.from(unique);
  }, [normalizedOrders]);

  const filteredOrders = useMemo(() => {
    const codeQ = appliedCode.trim().toLowerCase();
    const branchQ = appliedBranch.trim().toLowerCase();

    return normalizedOrders.filter((o) => {
      if (typeFilter !== 'ALL' && o.transactionType !== typeFilter) return false;
      if (codeQ && !String(o.code || '').toLowerCase().includes(codeQ)) return false;
      if (branchQ && !String(o.branchName || '').toLowerCase().includes(branchQ)) return false;
      if (appliedStatus) {
        if (appliedStatus === 'PENDING') {
          if (!['PENDING', 'PENDING_APPROVAL', 'PENDING_SUPPLIER'].includes(o.status)) return false;
        } else if (appliedStatus === 'CONFIRMED') {
          if (!['CONFIRMED', 'APPROVED'].includes(o.status)) return false;
        } else if (o.status !== appliedStatus) {
          return false;
        }
      }
      return true;
    });
  }, [normalizedOrders, typeFilter, appliedCode, appliedBranch, appliedStatus]);

  useEffect(() => {
    const maxPage = Math.max(1, Math.ceil(filteredOrders.length / pageSize));
    if (pageIndex > maxPage) {
      setPageIndex(1);
    }
  }, [filteredOrders.length, pageIndex, pageSize]);

  const handleSort = (field: HistorySortField) => {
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

  const sortedOrders = useMemo(() => {
    if (!sortField) return filteredOrders;
    return [...filteredOrders].sort((a, b) => {
      let valA: string | number = '';
      let valB: string | number = '';
      switch (sortField) {
        case 'code':
          valA = (a.code || '').toLowerCase();
          valB = (b.code || '').toLowerCase();
          break;
        case 'type':
          valA = a.transactionType || '';
          valB = b.transactionType || '';
          break;
        case 'orderDate':
          valA = new Date(a.orderDate || 0).getTime() || 0;
          valB = new Date(b.orderDate || 0).getTime() || 0;
          break;
        case 'deliveryDate':
          valA = new Date(a.deliveryDate || 0).getTime() || 0;
          valB = new Date(b.deliveryDate || 0).getTime() || 0;
          break;
        case 'branchName':
          valA = (a.branchName || '').toLowerCase();
          valB = (b.branchName || '').toLowerCase();
          break;
        case 'totalAmount':
          valA = a.transactionType === 'RETURN' ? -Math.abs(a.totalAmount) : Math.abs(a.totalAmount);
          valB = b.transactionType === 'RETURN' ? -Math.abs(b.totalAmount) : Math.abs(b.totalAmount);
          break;
        case 'status':
          valA = (TX_STATUS_LABEL[a.status]?.text || a.status || '').toLowerCase();
          valB = (TX_STATUS_LABEL[b.status]?.text || b.status || '').toLowerCase();
          break;
      }
      if (valA < valB) return sortDir === 'asc' ? -1 : 1;
      if (valA > valB) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [filteredOrders, sortField, sortDir]);

  const sortIcon = (field: HistorySortField) => (
    <ArrowUpDown
      size={12}
      style={{ color: sortField === field ? '#0f766e' : '#94a3b8', flexShrink: 0 }}
    />
  );

  const paginatedOrders = useMemo(() => {
    const start = (pageIndex - 1) * pageSize;
    return sortedOrders.slice(start, start + pageSize);
  }, [sortedOrders, pageIndex, pageSize]);

  const handleSearch = (e?: FormEvent) => {
    e?.preventDefault();
    setAppliedCode(draftCode);
    setAppliedBranch(draftBranch);
    setAppliedStatus(draftStatus);
    setPageIndex(1);
  };

  const handleReset = () => {
    setDraftCode('');
    setDraftBranch('');
    setDraftStatus('');
    setAppliedCode('');
    setAppliedBranch('');
    setAppliedStatus('');
    setTypeFilter('ALL');
    setPageIndex(1);
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {/* Thanh tìm kiếm đồng bộ kiểu Quản lý Nhà Cung Cấp (SupplierFilterBar) */}
      <form onSubmit={handleSearch} className="so-list-filter" data-testid="supplier-history-filter-bar">
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(200px, 1.2fr) minmax(180px, 1fr) minmax(170px, 1fr) auto',
            gap: '10px 14px',
            alignItems: 'center',
          }}
        >
          {/* Mã chứng từ */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <label
              htmlFor="history-filter-code"
              style={{ fontSize: 12, fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}
            >
              Mã chứng từ:
            </label>
            <div style={{ position: 'relative', flex: 1, minWidth: 0 }}>
              <input
                id="history-filter-code"
                data-testid="history-filter-code"
                type="text"
                value={draftCode}
                onChange={(e) => setDraftCode(e.target.value)}
                placeholder="Nhập mã phiếu..."
                style={{
                  width: '100%',
                  height: 32,
                  padding: draftCode ? '0 26px 0 10px' : '0 10px',
                  borderRadius: 6,
                  border: draftCode ? '1px solid #0d9488' : '1px solid #cbd5e1',
                  fontSize: 12.5,
                  color: '#0f172a',
                  backgroundColor: '#ffffff',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
              {draftCode && (
                <button
                  type="button"
                  aria-label="Xóa mã chứng từ"
                  onClick={() => setDraftCode('')}
                  style={{
                    position: 'absolute',
                    right: 4,
                    top: 5,
                    width: 22,
                    height: 22,
                    border: 'none',
                    background: 'transparent',
                    color: '#94a3b8',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          </div>

          {/* Chi nhánh */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <label
              htmlFor="history-filter-branch"
              style={{ fontSize: 12, fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}
            >
              Chi nhánh:
            </label>
            <select
              id="history-filter-branch"
              data-testid="history-filter-branch"
              value={draftBranch}
              onChange={(e) => setDraftBranch(e.target.value)}
              style={{
                height: 32,
                flex: 1,
                padding: '0 8px',
                borderRadius: 6,
                border: draftBranch ? '1px solid #0d9488' : '1px solid #cbd5e1',
                fontSize: 12.5,
                fontWeight: draftBranch ? 600 : 500,
                color: draftBranch ? '#0f766e' : '#1e293b',
                backgroundColor: draftBranch ? '#f0fdfa' : '#ffffff',
                cursor: 'pointer',
                minWidth: 0,
              }}
            >
              <option value="">Tất cả chi nhánh</option>
              {branchOptions.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          {/* Trạng thái */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <label
              htmlFor="history-filter-status"
              style={{ fontSize: 12, fontWeight: 700, color: '#475569', whiteSpace: 'nowrap' }}
            >
              Trạng thái:
            </label>
            <select
              id="history-filter-status"
              data-testid="history-filter-status"
              value={draftStatus}
              onChange={(e) => setDraftStatus(e.target.value)}
              style={{
                height: 32,
                flex: 1,
                padding: '0 8px',
                borderRadius: 6,
                border: draftStatus ? '1px solid #0d9488' : '1px solid #cbd5e1',
                fontSize: 12.5,
                fontWeight: draftStatus ? 600 : 500,
                color: draftStatus ? '#0f766e' : '#1e293b',
                backgroundColor: draftStatus ? '#f0fdfa' : '#ffffff',
                cursor: 'pointer',
                minWidth: 0,
              }}
            >
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value || 'ALL'} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          {/* Hành động Tìm kiếm / Đặt lại */}
          <div className="so-list-filter-actions" style={{ gap: 8, flexWrap: 'nowrap' }}>
            <button type="submit" className="so-list-filter-search" style={{ flexShrink: 0 }}>
              <Search size={14} />
              <span>Tìm kiếm</span>
            </button>
            <button type="button" className="so-list-filter-reset" onClick={handleReset} style={{ flexShrink: 0 }}>
              <RotateCcw size={13} />
              <span>Đặt lại</span>
            </button>
          </div>
        </div>
      </form>

      {/* Bảng lịch sử nhập / trả hàng + lọc loại đồng bộ như Công nợ & thanh toán */}
      <div className="supplier-detail-card sup-ap-flat-card">
        <div className="sup-ap-toolbar-row">
          <h2 className="supplier-detail-card-title" style={{ margin: 0, border: 'none', padding: 0 }}>
            Lịch sử nhập / trả hàng ({filteredOrders.length})
          </h2>

          <select
            data-testid="history-filter-type"
            aria-label="Lọc loại phiếu"
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value as 'ALL' | 'IMPORT' | 'RETURN');
              setPageIndex(1);
            }}
            className="sup-ap-filter-select"
          >
            <option value="ALL">Tất cả giao dịch</option>
            <option value="IMPORT">Nhập hàng</option>
            <option value="RETURN">Trả hàng</option>
          </select>
        </div>

        <div className="sup-ap-ledger-table-wrap">
          <table className="sup-ap-ledger-table">
            <thead>
              <tr>
                <th
                  style={{ minWidth: 165, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('code')}
                  title="Sắp xếp theo mã chứng từ"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Mã chứng từ</span>
                    {sortIcon('code')}
                  </div>
                </th>
                <th
                  style={{ width: 110, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('type')}
                  title="Sắp xếp theo loại"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Loại</span>
                    {sortIcon('type')}
                  </div>
                </th>
                <th
                  style={{ width: 115, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('orderDate')}
                  title="Sắp xếp theo ngày lập"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Ngày lập</span>
                    {sortIcon('orderDate')}
                  </div>
                </th>
                <th
                  style={{ width: 135, cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('deliveryDate')}
                  title="Sắp xếp theo ngày giao / hoàn"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Ngày giao / hoàn</span>
                    {sortIcon('deliveryDate')}
                  </div>
                </th>
                <th
                  style={{ cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('branchName')}
                  title="Sắp xếp theo chi nhánh"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Chi nhánh</span>
                    {sortIcon('branchName')}
                  </div>
                </th>
                <th
                  style={{ width: 145, textAlign: 'right', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('totalAmount')}
                  title="Sắp xếp theo giá trị"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4, width: '100%' }}>
                    <span>Giá trị</span>
                    {sortIcon('totalAmount')}
                  </div>
                </th>
                <th
                  style={{ width: 145, textAlign: 'left', cursor: 'pointer', userSelect: 'none' }}
                  onClick={() => handleSort('status')}
                  title="Sắp xếp theo trạng thái"
                >
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <span>Trạng thái</span>
                    {sortIcon('status')}
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {paginatedOrders.length > 0 ? (
                paginatedOrders.map((po) => {
                  const statusInfo = TX_STATUS_LABEL[po.status] || { text: po.status, color: '#475569' };
                  const isReturn = po.transactionType === 'RETURN';
                  return (
                    <tr key={po.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span className="sup-ap-doc-code">{po.code}</span>
                      </td>
                      <td style={{ whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            fontSize: 12.5,
                            fontWeight: 600,
                            color: isReturn ? '#b45309' : '#0f766e',
                          }}
                        >
                          {isReturn ? 'Trả hàng' : 'Nhập hàng'}
                        </span>
                      </td>
                      <td className="sup-ap-time-cell">{formatDateVi(po.orderDate)}</td>
                      <td className="sup-ap-time-cell">{formatDateVi(po.deliveryDate)}</td>
                      <td>
                        <span style={{ fontWeight: 500, color: '#0f172a' }}>{po.branchName}</span>
                      </td>
                      <td
                        className="sup-ap-num-cell sup-ap-num-cell--balance"
                        style={{ color: isReturn ? '#b45309' : '#0f172a' }}
                      >
                        {isReturn ? '-' : ''}{fmt(po.totalAmount)}
                      </td>
                      <td style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>
                        <span
                          style={{
                            color: statusInfo.color,
                            fontSize: 12.5,
                            fontWeight: 600,
                          }}
                        >
                          {statusInfo.text}
                        </span>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '30px', color: '#64748b' }}>
                    Chưa có phiếu nhập hoặc trả hàng nào phù hợp.
                  </td>
                </tr>
              )}
            </tbody>
          </table>

          {filteredOrders.length > 0 && (
            <TablePagination
              currentPage={pageIndex}
              pageSize={pageSize}
              totalItems={filteredOrders.length}
              pageSizeOptions={[10, 15, 25, 50]}
              onPageChange={setPageIndex}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPageIndex(1);
              }}
              itemLabel="chứng từ"
            />
          )}
        </div>
      </div>
    </div>
  );
};
