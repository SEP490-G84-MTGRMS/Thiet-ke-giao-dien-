import { useState, useEffect, useCallback } from 'react';
import type { FC } from 'react';
import { useNavigate } from 'react-router-dom';
import { Boxes, Hourglass, Download, Printer, Loader2, Truck } from 'lucide-react';
import { useBranchScope } from '../../../hooks/useBranchScope';
import type { InventoryFilterState, InventoryItem } from '../types/inventory.types';
import { DEFAULT_INVENTORY_FILTERS } from '../types/inventory.types';
import { inventoryApi } from '../api/inventoryApi';
import { supplierVisitApi, type SupplierVisitEligibility } from '../api/supplierVisitApi';
import { branchApi } from '../../purchase-order/api/branchApi';
import { InventoryFilterBar } from '../components/InventoryFilterBar';
import { InventoryTable } from '../components/InventoryTable';
import { InventoryBatchDrawer } from '../components/InventoryBatchDrawer';
import { SupplierVisitModal } from '../components/SupplierVisitModal';
import '../../purchase-order/purchase-order.css';
import '../../supplier/supplier.css';

function tokenMatches(value: string | undefined, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const hay = (value || '').toLowerCase();
  return tokens.some((t) => hay.includes(t.trim().toLowerCase()));
}

function resolveUniqueBranchId(
  options: { id: string; code: string; name: string }[],
  codes: string[],
  names: string[]
): string {
  if (!codes.length && !names.length) return '';
  const matched = options.filter(
    (o) => tokenMatches(o.code, codes) && tokenMatches(o.name, names)
  );
  return matched.length === 1 ? matched[0].id : '';
}

export const InventoryListPage: FC = () => {
  const navigate = useNavigate();
  const { isBranchLocked, lockedBranchId, scopedBranchId, isEmployee } = useBranchScope();
  const lockedBranch = lockedBranchId;
  const batchBase = isEmployee ? '/employee/batches' : '/store-owner/batches';
  const [drawerItem, setDrawerItem] = useState<InventoryItem | null>(null);

  const [applied, setApplied] = useState<InventoryFilterState>(() => ({
    ...DEFAULT_INVENTORY_FILTERS,
    branchId: scopedBranchId,
    pageSize: 15,
  }));

  useEffect(() => {
    if (![15, 20, 30, 50].includes(applied.pageSize)) {
      setApplied((prev) => ({ ...prev, pageSize: 15, pageIndex: 1 }));
    }
  }, [applied.pageSize]);

  useEffect(() => {
    setApplied((prev) =>
      prev.branchId === scopedBranchId &&
      prev.branchCodes.length === 0 &&
      prev.branchNames.length === 0
        ? prev
        : {
            ...prev,
            branchId: scopedBranchId,
            branchCodes: [],
            branchNames: [],
            pageIndex: 1,
          }
    );
  }, [scopedBranchId]);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [toastMessage, setToastMessage] = useState('');
  const [branchOptions, setBranchOptions] = useState<{ id: string; code: string; name: string }[]>(
    []
  );
  const [visitEligibility, setVisitEligibility] = useState<SupplierVisitEligibility | null>(null);
  const [isVisitModalOpen, setIsVisitModalOpen] = useState(false);

  const refreshVisitEligibility = useCallback(async () => {
    try {
      const elig = await supplierVisitApi.getEligibility();
      setVisitEligibility(elig);
    } catch {
      setVisitEligibility((prev) => prev);
    }
  }, []);

  useEffect(() => {
    void refreshVisitEligibility();
  }, [refreshVisitEligibility]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await branchApi.getBranches({
          status: 'all',
          pageIndex: 1,
          pageSize: 100,
        });
        if (!mounted) return;
        setBranchOptions(
          (res.items ?? []).map((b) => ({
            id: b.id,
            code: b.code || '',
            name: b.name,
          }))
        );
      } catch {
        if (!mounted) return;
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const resolvedBranchId =
        lockedBranch ||
        resolveUniqueBranchId(branchOptions, applied.branchCodes, applied.branchNames) ||
        applied.branchId;

      const fetchFilters: InventoryFilterState = {
        ...applied,
        branchId: resolvedBranchId,
      };

      const res = await inventoryApi.getStockSummary(fetchFilters);
      setItems(res.items);
      setTotalCount(res.totalCount);
    } catch (err: any) {
      setItems([]);
      setTotalCount(0);
      setToastMessage(err?.message || 'Không tải được tồn kho. Kiểm tra kết nối API.');
      setTimeout(() => setToastMessage(''), 4000);
    } finally {
      setIsLoading(false);
    }
  }, [applied, branchOptions, lockedBranch]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(''), 3000);
  };

  const handleSearch = (values: InventoryFilterState) => {
    const resolvedBranchId =
      lockedBranch ||
      resolveUniqueBranchId(branchOptions, values.branchCodes, values.branchNames) ||
      scopedBranchId;
    setApplied({ ...values, branchId: resolvedBranchId, pageIndex: 1 });
  };

  const handleReset = () => {
    setApplied({ ...DEFAULT_INVENTORY_FILTERS, branchId: scopedBranchId, pageSize: applied.pageSize });
  };

  const handleExportExcel = () => {
    if (items.length === 0) {
      showToast('Không có dữ liệu tồn kho để xuất.');
      return;
    }

    const headers = [
      'STT',
      'Mã hàng',
      'Tên sản phẩm',
      'Ngành hàng',
      'Chi nhánh',
      'Vị trí kệ',
      'ĐVT',
      'Tồn',
      'Cách ly/Giữ',
      'Khả dụng',
      'Đang đặt',
      'Điểm đặt lại',
      'Giá vốn',
      'Tổng giá trị tồn',
      'Trạng thái',
    ];

    const rows = items.map((item, idx) => [
      idx + 1,
      `"${item.sku}"`,
      `"${item.productName.replace(/"/g, '""')}"`,
      `"${item.categoryLabel}"`,
      `"${item.branchName}"`,
      `"${item.location}"`,
      `"${item.unit}"`,
      item.onHand,
      item.committed,
      item.available,
      item.onOrder,
      item.reorderPoint,
      item.avgCost,
      item.totalValue,
      item.status === 'Low' ? 'Sắp hết' : item.status === 'Out' ? 'Hết hàng' : 'Đủ hàng',
    ]);

    const csvContent = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Bao_cao_ton_kho_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    showToast('Đã xuất báo cáo tồn kho ra tệp Excel (.csv) thành công!');
  };

  const handlePrint = () => {
    window.print();
  };

  const accessibleVisitBranches = visitEligibility?.branches ?? [];
  const canUseSupplierVisit = Boolean(
    visitEligibility &&
      (visitEligibility.isEligible ?? visitEligibility.activeBranchCount > 0) &&
      (accessibleVisitBranches.length > 0 || visitEligibility.activeBranchCount > 0)
  );
  const defaultVisitBranchId =
    lockedBranch ||
    applied.branchId ||
    visitEligibility?.singleBranchId ||
    accessibleVisitBranches[0]?.id ||
    undefined;
  const defaultVisitBranchName =
    accessibleVisitBranches.find((b) => b.id === defaultVisitBranchId)?.name ||
    branchOptions.find((b) => b.id === defaultVisitBranchId)?.name ||
    visitEligibility?.singleBranchName ||
    '';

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
      {toastMessage && (
        <div
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 10000,
            background: '#0f766e',
            color: '#ffffff',
            padding: '10px 18px',
            borderRadius: 8,
            boxShadow: '0 8px 20px rgba(0,0,0,0.2)',
            fontSize: 13,
            fontWeight: 600,
            animation: 'fadeIn 0.2s',
          }}
        >
          {toastMessage}
        </div>
      )}

      <div className="so-list-header">
        <div>
          <h1 className="so-list-title">
            <Boxes size={22} color="var(--blue-primary, #0f766e)" />
            <span>Tồn kho cửa hàng</span>
            {isLoading && (
              <Loader2
                size={16}
                className="animate-spin"
                style={{ color: 'var(--blue-primary, #0f766e)' }}
              />
            )}
          </h1>
        </div>

        <div className="so-list-header-actions">
          {canUseSupplierVisit && (
            <button
              type="button"
              className="po-btn po-btn-primary"
              onClick={() => {
                void refreshVisitEligibility();
                setIsVisitModalOpen(true);
              }}
              style={{ background: '#0f766e', color: '#ffffff', border: 'none' }}
              title="Nhập bổ sung & đổi hàng cận hạn trực tiếp khi Sales NCC ghé cửa hàng"
            >
              <Truck size={14} />
              <span>Sales NCC đến</span>
            </button>
          )}
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={handleExportExcel}
            title="Xuất bảng tồn kho ra Excel"
          >
            <Download size={14} />
            <span>Xuất Excel</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={handlePrint}
            title="In báo cáo tồn kho A4"
          >
            <Printer size={14} />
            <span>In báo cáo</span>
          </button>
          <button
            type="button"
            className="po-btn po-btn-secondary"
            onClick={() => navigate(batchBase)}
          >
            <Hourglass size={14} />
            <span>Quản lý lô &amp; HSD</span>
          </button>
        </div>
      </div>

      <div style={{ flexShrink: 0, marginBottom: 8 }}>
        <InventoryFilterBar
          initialValues={applied}
          lockBranch={isBranchLocked}
          branches={branchOptions}
          products={items.map((i) => ({ sku: i.sku, productName: i.productName }))}
          onSearch={handleSearch}
          onReset={handleReset}
        />
      </div>

      <InventoryTable
        items={items}
        totalCount={totalCount}
        pageIndex={applied.pageIndex}
        pageSize={applied.pageSize}
        onPageChange={(page) => setApplied((prev) => ({ ...prev, pageIndex: page }))}
        onPageSizeChange={(size) =>
          setApplied((prev) => ({ ...prev, pageSize: size, pageIndex: 1 }))
        }
        onRowClick={(item) => setDrawerItem(item)}
        onViewBatches={(item) => {
          const params = new URLSearchParams();
          params.set('sku', item.sku);
          if (item.branchId) params.set('branch', item.branchId);
          params.set('from', 'inventory');
          navigate(`${batchBase}?${params.toString()}`);
        }}
      />

      <InventoryBatchDrawer
        isOpen={Boolean(drawerItem)}
        item={drawerItem}
        onClose={() => setDrawerItem(null)}
      />

      {canUseSupplierVisit && visitEligibility && (
        <SupplierVisitModal
          isOpen={isVisitModalOpen}
          onClose={() => setIsVisitModalOpen(false)}
          suppliers={visitEligibility.suppliers}
          branches={accessibleVisitBranches}
          isBranchLocked={isBranchLocked}
          branchId={defaultVisitBranchId}
          branchName={defaultVisitBranchName}
          onSuccess={() => {
            void loadData();
            void refreshVisitEligibility();
            showToast('Đã cập nhật tồn kho, lô FEFO và công nợ NCC thành công!');
          }}
        />
      )}
    </div>
  );
};

export default InventoryListPage;
