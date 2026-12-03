import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { FC } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  Package,
  FileText,
  ArrowLeft,
  ClipboardCheck,
  ClipboardList,
  AlertTriangle,
} from 'lucide-react';
import type {
  BatchItem,
  BatchFilterState,
  BatchKpiSummary,
  BatchStatus,
  UserRole,
} from '../types/batch.types';
import { batchApi } from '../api/batchApi';
import { BatchFilterBar, type BatchSuggestProduct } from '../components/BatchFilterBar';
import { BatchTable } from '../components/BatchTable';
import { BatchDetailDrawer } from '../components/BatchDetailDrawer';
import {
  BatchExpiryAlertModal,
  type BatchAlertMode,
} from '../components/BatchExpiryAlertModal';
import { AdminToast, type ToastState } from '../../admin/components';
import { productApi } from '../../product/api/productApi';
import '../../purchase-order/purchase-order.css';
import '../../supplier/supplier.css';
import { useBranchScope } from '../../../hooks/useBranchScope';

const DEFAULT_FILTERS: BatchFilterState = {
  keyword: '',
  productName: '',
  sku: '',
  batchCode: '',
  supplierName: '',
  branchId: 'ALL',
  status: 'ALL',
  pageIndex: 1,
  pageSize: 20,
};

export const BatchListPage: FC<{ defaultRole?: UserRole }> = ({
  defaultRole = 'store_owner',
}) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  const skuParam = searchParams.get('sku');
  const fromInventory = searchParams.get('from') === 'inventory';
  const {
    isStoreOwner,
    isEmployee,
    lockedBranchId,
    scopedBranchIdOrAll,
  } = useBranchScope(defaultRole);
  const role: UserRole = isEmployee ? 'employee' : 'store_owner';
  const employeeBranchId = isEmployee ? lockedBranchId : '';

  const [batches, setBatches] = useState<BatchItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [filterInputs, setFilterInputs] = useState<BatchFilterState>(() => ({
    ...DEFAULT_FILTERS,
    branchId: scopedBranchIdOrAll,
  }));
  const [appliedFilters, setAppliedFilters] = useState<BatchFilterState>(() => ({
    ...DEFAULT_FILTERS,
    branchId: scopedBranchIdOrAll,
  }));
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [catalogProducts, setCatalogProducts] = useState<BatchSuggestProduct[]>([]);

  const [selectedBatch, setSelectedBatch] = useState<BatchItem | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [kpi, setKpi] = useState<BatchKpiSummary | null>(null);
  const [isAlertOpen, setIsAlertOpen] = useState(false);
  const [alertMode, setAlertMode] = useState<BatchAlertMode>('near_expiry');
  const [toast, setToast] = useState<ToastState | null>(null);

  const nearExpiryCount = (kpi?.warningCount || 0) + (kpi?.criticalCount || 0);
  const expiredCount = kpi?.expiredCount || 0;

  const openAlert = (mode: BatchAlertMode) => {
    setAlertMode(mode);
    setIsAlertOpen(true);
  };

  const stocktakeBasePath =
    role === 'employee' ? '/employee/stocktakes' : '/store-owner/stocktakes';
  const inventoryBasePath =
    role === 'employee' ? '/employee/inventory' : '/store-owner/inventory';
  const goodsReceiptBasePath =
    role === 'employee' ? '/employee/goods-receipts' : '/store-owner/goods-receipts';

  const handleCreateStocktake = (singleBatch?: BatchItem) => {
    const itemsToCount = singleBatch ? [singleBatch] : [];
    navigate(`${stocktakeBasePath}/create`, {
      state: {
        preselectedBatches: itemsToCount,
        branchId:
          itemsToCount[0]?.branchId ||
          (appliedFilters.branchId !== 'ALL' ? appliedFilters.branchId : ''),
      },
    });
  };

  const fetchIdRef = useRef(0);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Pool gợi ý Mã hàng / Tên SP (catalog + lô đã load)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const page = await productApi.getProductsPaged({
          status: 'Active',
          pageIndex: 1,
          pageSize: 300,
        });
        if (cancelled) return;
        setCatalogProducts(
          (page.items || [])
            .map((p) => ({
              sku: (p.productCode || '').trim(),
              productName: (p.name || '').trim(),
            }))
            .filter((p) => p.sku || p.productName)
        );
      } catch {
        if (!cancelled) setCatalogProducts([]);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const suggestionProducts = useMemo(() => {
    const map = new Map<string, BatchSuggestProduct>();
    for (const p of catalogProducts) {
      const key = `${p.sku.toLowerCase()}|${p.productName.toLowerCase()}`;
      map.set(key, p);
    }
    for (const b of batches) {
      const sku = (b.sku || '').trim();
      const productName = (b.productName || '').trim();
      if (!sku && !productName) continue;
      const key = `${sku.toLowerCase()}|${productName.toLowerCase()}`;
      map.set(key, { sku, productName });
    }
    return Array.from(map.values());
  }, [catalogProducts, batches]);

  // Sync initial query params from URL
  useEffect(() => {
    const skuFromUrl = searchParams.get('sku');
    const batchParam = searchParams.get('batch');
    const keywordParam = searchParams.get('keyword') || searchParams.get('grn') || '';
    const statusParam = searchParams.get('status') as BatchStatus | null;
    const branchParam = searchParams.get('branch');

    const updated = { ...DEFAULT_FILTERS };
    if (skuFromUrl) updated.sku = skuFromUrl;
    if (batchParam && !skuFromUrl) updated.batchCode = batchParam;
    // ?keyword=GRN-... / mã lô → ô Mã lô (và keyword BE)
    if (keywordParam && !batchParam && !skuFromUrl) {
      updated.batchCode = keywordParam;
      updated.keyword = keywordParam;
    }

    if (statusParam && ['Expired', 'Critical', 'Warning', 'Normal'].includes(statusParam)) {
      updated.status = statusParam;
    }
    if (isEmployee) {
      updated.branchId = lockedBranchId || 'ALL';
    } else if (branchParam && branchParam !== 'ALL') {
      updated.branchId = branchParam;
    } else {
      updated.branchId = scopedBranchIdOrAll;
    }

    setFilterInputs(updated);
    setAppliedFilters(updated);
    setPageIndex(1);
  }, [searchParams, isEmployee, lockedBranchId, scopedBranchIdOrAll]);

  // Đồng bộ Topbar branch selector (Store Owner) / khóa chi nhánh (Employee)
  const prevScopedBranchRef = useRef<string>(scopedBranchIdOrAll);
  useEffect(() => {
    if (prevScopedBranchRef.current === scopedBranchIdOrAll) return;
    prevScopedBranchRef.current = scopedBranchIdOrAll;
    setFilterInputs((prev) => ({ ...prev, branchId: scopedBranchIdOrAll }));
    setAppliedFilters((prev) => ({ ...prev, branchId: scopedBranchIdOrAll }));
    setPageIndex(1);
  }, [scopedBranchIdOrAll]);

  const loadBatches = useCallback(async () => {
    const fetchId = ++fetchIdRef.current;
    setIsLoading(true);
    try {
      const branchId =
        role === 'employee' && employeeBranchId
          ? employeeBranchId
          : appliedFilters.branchId;

      const result = await batchApi.getBatches({
        ...appliedFilters,
        sku: appliedFilters.sku || skuParam || '',
        branchId,
        pageIndex,
        pageSize,
      });

      if (fetchId !== fetchIdRef.current) return;
      setBatches(result.items);
      setTotalCount(result.totalCount);
      setKpi(result.kpiSummary);
    } catch (err: unknown) {
      if (fetchId !== fetchIdRef.current) return;
      setBatches([]);
      setTotalCount(0);
      setKpi(null);
      const message =
        err instanceof Error ? err.message : 'Không thể tải danh sách lô hàng.';
      showToast(message, 'error');
    } finally {
      if (fetchId === fetchIdRef.current) setIsLoading(false);
    }
  }, [appliedFilters, pageIndex, pageSize, role, employeeBranchId, skuParam]);

  useEffect(() => {
    void loadBatches();
  }, [loadBatches]);

  const focusedProduct = skuParam
    ? batches.find((b) => b.sku.toLowerCase() === skuParam.toLowerCase()) || batches[0]
    : null;

  const handleFilterChange = <K extends keyof BatchFilterState>(
    key: K,
    value: BatchFilterState[K]
  ) => {
    setFilterInputs((prev) => ({ ...prev, [key]: value }));
  };

  const handleSearch = () => {
    setAppliedFilters({ ...filterInputs });
    setPageIndex(1);
  };

  const handleReset = () => {
    const resetBranch = scopedBranchIdOrAll;
    const resetState: BatchFilterState = {
      ...DEFAULT_FILTERS,
      branchId: resetBranch,
    };
    setFilterInputs(resetState);
    setAppliedFilters(resetState);
    setPageIndex(1);
    const keep = new URLSearchParams();
    if (skuParam) keep.set('sku', skuParam);
    if (fromInventory) keep.set('from', 'inventory');
    if (searchParams.get('branch')) keep.set('branch', searchParams.get('branch') || '');
    setSearchParams(keep, { replace: true });
    showToast('Đã đặt lại toàn bộ tiêu chí tìm kiếm', 'info');
  };

  const handleSelectBatch = (batch: BatchItem) => {
    setSelectedBatch(batch);
    setIsDrawerOpen(true);
  };

  const handleUpdateLocation = (_batchId: string, _newLocation: string) => {
    showToast('Chưa có API cập nhật vị trí kệ — thay đổi chưa được lưu.', 'warning');
  };

  const handleWriteOff = (batch: BatchItem) => {
    handleCreateStocktake(batch);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div
      className="po-matrix-container"
      style={{
        width: '100%',
        height: '100%',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
        overflow: 'hidden',
      }}
    >
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      <div className="so-list-header">
        <div>
          <h1 className="so-list-title">
            {(fromInventory || skuParam) && (
              <button
                type="button"
                onClick={() => navigate(inventoryBasePath)}
                className="po-btn po-btn-secondary"
                style={{ height: 28, padding: '0 10px', marginRight: 4 }}
                title="Quay lại tồn kho"
              >
                <ArrowLeft size={13} />
              </button>
            )}
            <Package size={22} color="var(--blue-primary, #0f766e)" />
            <span>
              {skuParam ? 'Chi tiết lô & hạn sử dụng' : 'Quản lý lô & hạn sử dụng'}
            </span>
          </h1>
          {skuParam && (
            <div style={{ fontSize: 12, color: '#64748b', marginTop: 4, marginLeft: 30 }}>
              {focusedProduct?.productName || skuParam} · Mã hàng {skuParam} · {totalCount} lô
              {isLoading ? ' · Đang tải…' : ''}
            </div>
          )}
        </div>

        <div className="so-list-header-actions">
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => openAlert('near_expiry')}
            style={
              nearExpiryCount > 0
                ? { borderColor: '#f59e0b', color: '#b45309', fontWeight: 800 }
                : undefined
            }
          >
            <AlertTriangle size={14} />
            <span>Cận hạn{nearExpiryCount > 0 ? ` (${nearExpiryCount})` : ''}</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => openAlert('expired')}
            style={
              expiredCount > 0
                ? { borderColor: '#f87171', color: '#be123c', fontWeight: 800 }
                : undefined
            }
          >
            <ClipboardCheck size={14} />
            <span>Hết hạn{expiredCount > 0 ? ` (${expiredCount})` : ''}</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-primary"
            style={{ backgroundColor: '#0f766e' }}
            onClick={() => handleCreateStocktake()}
          >
            <ClipboardCheck size={14} />
            <span>Kiểm kê hàng hóa</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => navigate(stocktakeBasePath)}
          >
            <ClipboardList size={14} />
            <span>Phiếu kiểm kê</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => navigate(goodsReceiptBasePath)}
          >
            <FileText size={14} />
            <span>Phiếu nhập kho</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => navigate(inventoryBasePath)}
          >
            <Package size={14} />
            <span>Tồn kho</span>
          </button>
        </div>
      </div>

      <div style={{ flexShrink: 0, marginBottom: 8 }}>
        <BatchFilterBar
          filterInputs={filterInputs}
          role={role}
          employeeBranchId={employeeBranchId}
          suggestionProducts={suggestionProducts}
          onFilterChange={handleFilterChange}
          onSearch={handleSearch}
          onReset={handleReset}
          onPrint={handlePrint}
        />
      </div>

      <BatchTable
        batches={batches}
        totalCount={totalCount}
        pageIndex={pageIndex}
        pageSize={pageSize}
        showHoldBreakdown={role !== 'store_owner'}
        onQuickStocktake={(b) => handleCreateStocktake(b)}
        onProcessBatch={(b) => {
          const base = role === 'employee' ? '/employee/batches' : '/store-owner/batches';
          navigate(`${base}/${b.id}/packages`);
        }}
        onPageChange={(p) => setPageIndex(p)}
        onPageSizeChange={(s) => {
          setPageSize(s);
          setPageIndex(1);
        }}
        onSelectBatch={handleSelectBatch}
        onWriteOffClick={handleWriteOff}
        onResetFilters={handleReset}
      />

      <BatchDetailDrawer
        isOpen={isDrawerOpen}
        batch={selectedBatch}
        onClose={() => setIsDrawerOpen(false)}
        onUpdateLocation={handleUpdateLocation}
        onWriteOffClick={handleWriteOff}
        onStocktakeClick={(b) => {
          setIsDrawerOpen(false);
          handleCreateStocktake(b);
        }}
        onViewGrn={(grnNo) => {
          setIsDrawerOpen(false);
          navigate(`${goodsReceiptBasePath}?keyword=${encodeURIComponent(grnNo)}`);
        }}
      />

      <BatchExpiryAlertModal
        isOpen={isAlertOpen}
        mode={alertMode}
        canManageDiscount={isStoreOwner}
        branchId={
          role === 'employee' && employeeBranchId
            ? employeeBranchId
            : appliedFilters.branchId !== 'ALL'
              ? appliedFilters.branchId
              : ''
        }
        onClose={() => setIsAlertOpen(false)}
        onDiscountSaved={async (message) => {
          showToast(message, 'success');
          await loadBatches();
        }}
        onCreated={(codes) => {
          setIsAlertOpen(false);
          const msg =
            codes.length === 1
              ? `Đã tạo phiếu trả hàng nháp ${codes[0]} — xem tại Phiếu trả NCC.`
              : `Đã tạo ${codes.length} phiếu trả hàng nháp: ${codes.join(', ')}.`;
          if (role !== 'employee') {
            // Toast gắn vào trang đích — navigate ngay sẽ unmount toast của trang lô.
            navigate('/store-owner/supplier-returns', {
              state: { toastMessage: msg },
            });
          } else {
            showToast(msg, 'success');
          }
        }}
        onCreateStocktake={(items) => {
          setIsAlertOpen(false);
          navigate(`${stocktakeBasePath}/create`, {
            state: {
              preselectedBatches: items,
              branchId: items[0]?.branchId || '',
            },
          });
        }}
      />
    </div>
  );
};
