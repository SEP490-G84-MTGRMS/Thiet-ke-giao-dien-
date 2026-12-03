import React, { useState, useEffect, useCallback } from 'react';
import {
  Factory,
  Plus,
  Search,
  Loader2,
  ChevronDown,
  ChevronRight,
  Package,
  RefreshCw,
} from 'lucide-react';
import type { ProductResponse } from '../types';
import type { ProductionOrderItem } from '../types/production.types';
import { productApi } from '../api/productApi';
import { productionApi } from '../api/productionApi';
import { branchApi } from '../../purchase-order/api/branchApi';
import { useBranchScope } from '../../../hooks/useBranchScope';
import { TablePagination } from '../../../components/common';
import { AdminToast, type ToastState } from '../../admin/components';
import {
  CreateProductionOrderModal,
  type ProductionBranchOption,
} from '../components/CreateProductionOrderModal';
import '../../purchase-order/purchase-order.css';
import '../product.css';

const formatQty = (num: number): string => {
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 1000) / 1000;
  if (Number.isInteger(rounded)) return rounded.toLocaleString('vi-VN');
  return rounded.toFixed(3);
};

const formatDateTime = (iso?: string): string => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const ProductionListPage: React.FC = () => {
  const { scopedBranchId } = useBranchScope('store_owner');

  const [orders, setOrders] = useState<ProductionOrderItem[]>([]);
  const [totalCount, setTotalCount] = useState<number>(0);
  const [pageIndex, setPageIndex] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(20);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const [searchInput, setSearchInput] = useState<string>('');
  const [appliedSearch, setAppliedSearch] = useState<string>('');

  const [branches, setBranches] = useState<ProductionBranchOption[]>([]);
  const [allProducts, setAllProducts] = useState<ProductResponse[]>([]);

  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});
  const [isCreateModalOpen, setIsCreateModalOpen] = useState<boolean>(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const fetchReferenceData = useCallback(async () => {
    try {
      const [branchRes, productsRes] = await Promise.all([
        branchApi.getBranches({ status: 'active', pageIndex: 1, pageSize: 100 }),
        productApi.getAllProducts({ status: 'Active' }),
      ]);
      setBranches(
        (branchRes.items ?? []).map((b) => ({
          id: b.id,
          code: b.code || '',
          name: b.name,
        }))
      );
      setAllProducts(productsRes);
    } catch (err) {
      console.error('Lỗi khi tải dữ liệu chi nhánh / hàng hóa:', err);
    }
  }, []);

  const fetchOrders = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await productionApi.getProductionOrders({
        searchTerm: appliedSearch || undefined,
        branchId: scopedBranchId || undefined,
        pageIndex,
        pageSize,
      });
      setOrders(res.items || []);
      setTotalCount(res.totalCount || 0);
    } catch (err: any) {
      console.error('Lỗi khi tải danh sách sản xuất:', err);
      setOrders([]);
      setTotalCount(0);
      showToast(err?.response?.data?.message || err?.message || 'Không thể tải danh sách sản xuất.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [appliedSearch, scopedBranchId, pageIndex, pageSize]);

  useEffect(() => {
    setPageIndex(1);
  }, [scopedBranchId]);

  useEffect(() => {
    void fetchReferenceData();
  }, [fetchReferenceData]);

  useEffect(() => {
    void fetchOrders();
  }, [fetchOrders]);

  const toggleExpand = (id: string) => {
    setExpandedOrderIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const handleOrderCreated = async (order: ProductionOrderItem) => {
    setPageIndex(1);
    await fetchOrders();
    showToast(
      `Đã sản xuất +${formatQty(order.quantity)} ${order.baseUnit} "${order.productName}" (đã trừ tồn kho ${order.components.length} nguyên liệu).`,
      'success'
    );
  };

  const activeBranchId = scopedBranchId || branches[0]?.id || '';

  return (
    <div
      className="po-matrix-container"
      style={{
        width: '100%',
        maxWidth: '100%',
        height: '100%',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        minWidth: 0,
        flex: 1,
        overflow: 'hidden',
        boxSizing: 'border-box',
      }}
    >
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      {/* Header */}
      <div className="so-list-header">
        <div>
          <h1 className="so-list-title">
            <Factory size={22} color="var(--blue-primary, #0f766e)" />
            <span>Sản xuất</span>
            {isLoading && (
              <Loader2 size={16} className="animate-spin" style={{ color: 'var(--blue-primary, #0f766e)' }} />
            )}
          </h1>
        </div>

        <div className="so-list-header-actions">
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => void fetchOrders()}
            disabled={isLoading}
          >
            <RefreshCw size={14} />
            <span>Làm mới</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-primary"
            onClick={() => setIsCreateModalOpen(true)}
          >
            <Plus size={14} />
            <span>Tạo phiếu sản xuất</span>
          </button>
        </div>
      </div>

      {/* KPI Strip + Filter */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          flexWrap: 'wrap',
          padding: '10px 14px',
          backgroundColor: '#FFFFFF',
          border: '1px solid #E2E8F0',
          borderRadius: 10,
          marginBottom: 10,
          flexShrink: 0,
        }}
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setAppliedSearch(searchInput.trim());
            setPageIndex(1);
          }}
          style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: 1, minWidth: 260 }}
        >
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 360 }}>
            <Search
              size={15}
              color="#94A3B8"
              style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', pointerEvents: 'none' }}
            />
            <input
              type="text"
              placeholder="Tìm mã phiếu, mã hàng, tên sản phẩm đã sản xuất..."
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              style={{
                width: '100%',
                height: 34,
                padding: '5px 10px 5px 32px',
                borderRadius: 6,
                border: '1px solid #CBD5E1',
                fontSize: 13,
                boxSizing: 'border-box',
              }}
            />
          </div>

          <button type="submit" className="po-btn po-btn-secondary" style={{ height: 34 }}>
            <Search size={13} />
            <span>Tìm kiếm</span>
          </button>
        </form>
      </div>

      {/* Table Card */}
      <div className="so-list-table-card so-list-table-card--fit" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
        <div style={{ flex: 1, overflow: 'auto' }}>
          <table className="so-list-table" style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
            <colgroup>
              <col style={{ width: '36px' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '15%' }} />
              <col style={{ width: '29%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
            </colgroup>
            <thead>
              <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #CBD5E1' }}>
                <th style={{ padding: '10px 6px' }} />
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Mã sản xuất
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Thời gian
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Mã hàng
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'left', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Tên hàng
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'right', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Số lượng
                </th>
                <th style={{ padding: '10px 12px', textAlign: 'center', fontSize: 11.5, fontWeight: 700, color: '#334155', textTransform: 'uppercase' }}>
                  Trạng thái
                </th>
              </tr>
            </thead>
            <tbody>
              {!isLoading && orders.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ padding: '48px 20px', textAlign: 'center' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                      <Package size={38} color="#CBD5E1" />
                      <div style={{ fontSize: 14, fontWeight: 600, color: '#475569' }}>
                        Chưa có sản phẩm nào được sản xuất
                      </div>
                      <div style={{ fontSize: 12.5, color: '#64748B' }}>
                        Tạo phiếu sản xuất để cộng tồn kho thành phẩm và tự động trừ tồn kho hàng nguyên liệu.
                      </div>
                      <button
                        type="button"
                        className="po-btn po-btn-primary"
                        style={{ marginTop: 4 }}
                        onClick={() => setIsCreateModalOpen(true)}
                      >
                        <Plus size={14} />
                        <span>Tạo phiếu sản xuất</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                orders.map((order) => {
                  const isExpanded = Boolean(expandedOrderIds[order.id]);
                  return (
                    <React.Fragment key={order.id}>
                      <tr
                        onClick={() => toggleExpand(order.id)}
                        style={{
                          borderBottom: '1px solid #F1F5F9',
                          cursor: 'pointer',
                          backgroundColor: isExpanded ? '#F8FAFC' : '#FFFFFF',
                        }}
                      >
                        <td style={{ padding: '10px 6px', textAlign: 'center', color: '#64748B' }}>
                          {isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontWeight: 600, color: '#0F766E', fontSize: 13 }}>
                          {order.code}
                        </td>
                        <td style={{ padding: '10px 12px', fontSize: 12.5, color: '#475569', whiteSpace: 'nowrap' }}>
                          {formatDateTime(order.createdAt)}
                        </td>
                        <td style={{ padding: '10px 12px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#334155', fontSize: 13 }}>
                          {order.productCode || '—'}
                        </td>
                        <td style={{ padding: '10px 12px', fontWeight: 600, color: '#0F172A', fontSize: 13 }}>
                          {order.productName}
                          {order.baseUnit ? ` (${order.baseUnit})` : ''}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', fontSize: 13, fontWeight: 500, color: '#0F172A' }}>
                          {formatQty(order.quantity)}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'center' }}>
                          <span
                            style={{
                              display: 'inline-block',
                              padding: '2px 10px',
                              borderRadius: 9999,
                              backgroundColor: '#F0FDFA',
                              color: '#0F766E',
                              border: '1px solid #CCFBF1',
                              fontSize: 11.5,
                              fontWeight: 600,
                              whiteSpace: 'nowrap',
                            }}
                          >
                            {order.status === 'Cancelled' ? 'Đã hủy' : 'Hoàn thành'}
                          </span>
                        </td>
                      </tr>

                      {isExpanded && (
                        <tr style={{ backgroundColor: '#F8FAFC', borderBottom: '1px solid #E2E8F0' }}>
                          <td colSpan={7} style={{ padding: '12px 24px 16px 44px' }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: '#334155', marginBottom: 8 }}>
                              Chi tiết nguyên liệu đã trừ kho ({order.components.length} thành phần)
                            </div>
                            <div style={{ border: '1px solid #E2E8F0', borderRadius: 8, overflow: 'hidden', backgroundColor: '#FFFFFF' }}>
                              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                                <thead>
                                  <tr style={{ backgroundColor: '#F1F5F9', color: '#334155' }}>
                                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 700 }}>Mã thành phần</th>
                                    <th style={{ padding: '7px 10px', textAlign: 'left', fontWeight: 700 }}>Tên thành phần</th>
                                    <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}>Định mức / 1 SP</th>
                                    <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}>Đã trừ kho</th>
                                    <th style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700 }}>Tồn trước → Sau</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {order.components.map((comp) => (
                                    <tr key={comp.productId} style={{ borderTop: '1px solid #F1F5F9' }}>
                                      <td style={{ padding: '7px 10px', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', color: '#0066FF' }}>
                                        {comp.productCode}
                                      </td>
                                      <td style={{ padding: '7px 10px', color: '#0F172A', fontWeight: 500 }}>
                                        {comp.productName} ({comp.baseUnit})
                                      </td>
                                      <td style={{ padding: '7px 10px', textAlign: 'right', color: '#475569' }}>
                                        {formatQty(comp.perUnitQty)}
                                      </td>
                                      <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700, color: '#DC2626' }}>
                                        -{formatQty(comp.requiredQty)}
                                      </td>
                                      <td style={{ padding: '7px 10px', textAlign: 'right', color: '#334155' }}>
                                        {formatQty(comp.stockBefore)} → <strong>{formatQty(comp.stockAfter)}</strong>
                                      </td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          currentPage={pageIndex}
          totalItems={totalCount}
          pageSize={pageSize}
          onPageChange={setPageIndex}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPageIndex(1);
          }}
          itemLabel="phiếu sản xuất"
        />
      </div>

      <CreateProductionOrderModal
        isOpen={isCreateModalOpen}
        branches={branches}
        defaultBranchId={activeBranchId}
        products={allProducts}
        onClose={() => setIsCreateModalOpen(false)}
        onCreated={handleOrderCreated}
      />
    </div>
  );
};
