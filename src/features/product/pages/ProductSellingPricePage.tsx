import { Fragment, useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Package, Pencil, Search, Tags } from 'lucide-react';
import { TablePagination } from '../../../components/common/TablePagination';
import { useBranchScope } from '../../../hooks/useBranchScope';
import { formatVND } from '../../../utils/formatCurrency';
import { storeProductApi } from '../api/storeProductApi';
import type { StoreProductItem } from '../types/storeProduct.types';
import {
  SellingPriceFormulaModal,
  type SellingPriceEditTarget,
} from '../components/SellingPriceFormulaModal';
import { AdminToast, type ToastState } from '../../admin/components';
import '../../../styles/so-list-page.css';
import '../../purchase-order/purchase-order.css';

interface ProductUnitRowOption {
  key: string;
  unitId?: string;
  rawUnitName: string;
  displayUnitName: string;
  isBaseUnit: boolean;
  conversionRate: number;
  costPrice: number;
  lastImportPrice: number;
  sellingPrice: number;
}

/** Bỏ phần quy đổi trong ngoặc, VD: "Thùng (12 Hộp)" -> "Thùng", "Lốc (6 Lon)" -> "Lốc" */
function cleanUnitDisplayName(raw: string): string {
  const stripped = raw.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  return stripped || raw.trim();
}

function getStoreProductUnits(item: StoreProductItem): ProductUnitRowOption[] {
  const baseUnitObj = item.unitPrices?.find((u) => u.isBaseUnit);
  const baseRawName = (
    baseUnitObj?.unitName ||
    item.stockUnit ||
    item.unit ||
    'Cái'
  ).trim();
  const baseCost = Math.round(Number(item.averageCost ?? item.costPrice ?? 0));
  const baseLastImport = Math.round(Number(item.costPrice ?? item.averageCost ?? 0));
  const baseSelling = Math.round(Number(item.retailPrice ?? baseUnitObj?.price ?? 0));

  const list: ProductUnitRowOption[] = [
    {
      key: baseUnitObj?.unitId || baseRawName,
      unitId: baseUnitObj?.unitId,
      rawUnitName: baseRawName,
      displayUnitName: cleanUnitDisplayName(baseRawName),
      isBaseUnit: true,
      conversionRate: 1,
      costPrice: baseCost,
      lastImportPrice: baseLastImport,
      sellingPrice: baseSelling,
    },
  ];

  const seen = new Set<string>([baseRawName.toLowerCase()]);
  const extraUnits = (item.unitPrices ?? [])
    .filter((u) => !u.isBaseUnit && Boolean(u.unitName && u.unitName.trim()))
    .sort((a, b) => (a.conversionRate || 1) - (b.conversionRate || 1));

  for (const u of extraUnits) {
    const rawName = u.unitName.trim();
    const lower = rawName.toLowerCase();
    if (seen.has(lower)) continue;
    seen.add(lower);
    const rate = Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1;
    list.push({
      key: u.unitId || rawName,
      unitId: u.unitId,
      rawUnitName: rawName,
      displayUnitName: cleanUnitDisplayName(rawName),
      isBaseUnit: false,
      conversionRate: rate,
      costPrice: Math.round(baseCost * rate),
      lastImportPrice: Math.round(baseLastImport * rate),
      sellingPrice: Math.round(Number(u.price ?? 0)),
    });
  }

  return list;
}

export function ProductSellingPricePage() {
  const { scopedBranchIdOrAll, topbarBranch } = useBranchScope();

  return (
    <section className="flex min-h-0 flex-1 flex-col gap-3">
      <header className="so-list-header">
        <h1 className="so-list-title">
          <Tags size={22} className="text-teal-700" aria-hidden="true" />
          Cấu hình giá bán
        </h1>
        <span className="text-sm text-slate-600">{topbarBranch.name}</span>
      </header>
      <SellingPriceList key={scopedBranchIdOrAll} storeId={scopedBranchIdOrAll} />
    </section>
  );
}

function SellingPriceList({ storeId }: { storeId: string }) {
  const queryClient = useQueryClient();
  const [keyword, setKeyword] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [editTarget, setEditTarget] = useState<SellingPriceEditTarget | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3200);
  };

  const products = useQuery({
    queryKey: ['product-selling-prices', storeId, searchTerm, pageIndex, pageSize],
    queryFn: () =>
      storeProductApi.getStoreProducts({
        storeId,
        searchTerm,
        statusFilter: 'ALL',
        pageIndex,
        pageSize,
      }),
  });

  const updatePriceMutation = useMutation({
    mutationFn: async ({
      target,
      nextPrice,
    }: {
      target: SellingPriceEditTarget;
      nextPrice: number;
    }) => {
      const item = (products.data?.items ?? []).find(
        (sp) => sp.productId === target.productId && sp.storeId === target.storeId
      );
      if (!item) {
        throw new Error('Không tìm thấy sản phẩm để cập nhật giá bán.');
      }

      const existingUnits = item.unitPrices ?? [];
      const hasMatchingUnit = existingUnits.some(
        (u) =>
          (target.unitId && u.unitId === target.unitId) ||
          cleanUnitDisplayName(u.unitName).toLowerCase() ===
            cleanUnitDisplayName(target.unitName).toLowerCase()
      );

      const nextUnitPrices = hasMatchingUnit
        ? existingUnits.map((u) => {
            const matched =
              (target.unitId && u.unitId === target.unitId) ||
              cleanUnitDisplayName(u.unitName).toLowerCase() ===
                cleanUnitDisplayName(target.unitName).toLowerCase();
            return matched ? { ...u, price: nextPrice } : u;
          })
        : [
            ...existingUnits,
            {
              unitId: target.unitId,
              unitName: target.unitName,
              conversionRate: target.conversionRate,
              price: nextPrice,
              isBaseUnit: target.isBaseUnit,
            },
          ];

      await storeProductApi.updateProduct(item.storeId, item.productId, {
        retailPrice: target.isBaseUnit ? nextPrice : item.retailPrice,
        unitPrices: nextUnitPrices,
        status: item.status,
        shelfLocation: item.shelfLocation,
        processedSellingPricePerKg: item.processedSellingPricePerKg ?? null,
      });
    },
    onSuccess: (_data, variables) => {
      void queryClient.invalidateQueries({ queryKey: ['product-selling-prices'] });
      showToast(
        `Đã cập nhật giá bán "${variables.target.productName} (${variables.target.unitName})" thành ${formatVND(variables.nextPrice)}.`,
        'success'
      );
      setEditTarget(null);
    },
    onError: (err: unknown) => {
      const msg = err instanceof Error ? err.message : 'Không thể cập nhật giá bán.';
      showToast(msg, 'error');
    },
  });

  const handleSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSearchTerm(keyword.trim());
    setPageIndex(1);
  };

  const colCount = storeId === 'ALL' ? 8 : 7;

  return (
    <>
      <form
        className="so-list-filter so-list-filter-row"
        style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'nowrap', gap: 10 }}
        onSubmit={handleSearch}
      >
        <input
          type="search"
          aria-label="Tìm sản phẩm"
          placeholder="Nhập mã hoặc tên sản phẩm"
          className="so-list-filter-input focus-visible:outline-2 focus-visible:outline-teal-700"
          style={{ borderRadius: 6, maxWidth: 360, flex: '1 1 auto' }}
          value={keyword}
          onChange={(event) => setKeyword(event.target.value)}
        />
        <button
          type="submit"
          className="po-btn po-btn-primary"
          style={{ whiteSpace: 'nowrap', flexShrink: 0 }}
        >
          <Search size={14} aria-hidden="true" />
          Tìm kiếm
        </button>
      </form>

      <div className="so-list-table-card">
        <div className="so-list-table-body">
          <table
            className="so-list-table so-list-table--readable"
            aria-label="Bảng giá bán sản phẩm"
            style={{ minWidth: 920 }}
          >
            <thead className="sticky top-0">
              <tr>
                <th scope="col" style={{ width: 58, textAlign: 'center', whiteSpace: 'nowrap' }}>
                  Ảnh
                </th>
                <th scope="col" style={{ width: 175, whiteSpace: 'nowrap' }}>
                  Mã hàng
                </th>
                <th scope="col" style={{ whiteSpace: 'nowrap' }}>
                  Tên sản phẩm
                </th>
                {storeId === 'ALL' && (
                  <th scope="col" style={{ width: 150, whiteSpace: 'nowrap' }}>
                    Chi nhánh
                  </th>
                )}
                <th scope="col" style={{ width: 105, textAlign: 'center', whiteSpace: 'nowrap' }}>
                  Đơn vị
                </th>
                <th scope="col" style={{ width: 130, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  Giá vốn
                </th>
                <th scope="col" style={{ width: 175, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  Giá nhập gần nhất
                </th>
                <th scope="col" style={{ width: 175, textAlign: 'right', whiteSpace: 'nowrap' }}>
                  Giá bán hiện tại
                </th>
              </tr>
            </thead>
            <tbody>
              {(products.data?.items ?? []).map((item) => {
                const units = getStoreProductUnits(item);
                const span = units.length;

                return (
                  <Fragment key={item.id}>
                    {units.map((u, uIdx) => {
                      const isFirst = uIdx === 0;
                      const isLast = uIdx === span - 1;
                      const unitCellBorder = isLast
                        ? '1px solid #E2E8F0'
                        : '1px dashed #EDF2F9';

                      return (
                        <tr key={`${item.id}::${u.key}`}>
                          {isFirst && (
                            <>
                              {/* 1. Hình sản phẩm (gộp theo mã hàng) */}
                              <td
                                rowSpan={span}
                                style={{
                                  verticalAlign: 'middle',
                                  textAlign: 'center',
                                  padding: '8px 8px',
                                  borderBottom: '1px solid #E2E8F0',
                                }}
                              >
                                {item.imageUrl ? (
                                  <img
                                    src={item.imageUrl}
                                    alt={item.name}
                                    style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: 8,
                                      objectFit: 'cover',
                                      border: '1px solid #E2E8F0',
                                      display: 'block',
                                      margin: '0 auto',
                                      backgroundColor: '#F8FAFC',
                                    }}
                                  />
                                ) : (
                                  <div
                                    aria-hidden="true"
                                    style={{
                                      width: 36,
                                      height: 36,
                                      borderRadius: 8,
                                      border: '1px solid #E2E8F0',
                                      backgroundColor: '#F1F5F9',
                                      color: '#64748B',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      margin: '0 auto',
                                    }}
                                  >
                                    <Package size={16} strokeWidth={1.8} />
                                  </div>
                                )}
                              </td>

                              {/* 2. Mã hàng (gộp theo mã hàng) */}
                              <td
                                rowSpan={span}
                                className="so-list-code"
                                style={{
                                  verticalAlign: 'middle',
                                  whiteSpace: 'nowrap',
                                  borderBottom: '1px solid #E2E8F0',
                                }}
                              >
                                {item.sku}
                              </td>

                              {/* 3. Tên sản phẩm (gộp theo mã hàng) */}
                              <td
                                rowSpan={span}
                                style={{
                                  verticalAlign: 'middle',
                                  fontWeight: 600,
                                  color: '#0F172A',
                                  borderBottom: '1px solid #E2E8F0',
                                }}
                              >
                                {item.name}
                              </td>

                              {/* Optional Chi nhánh */}
                              {storeId === 'ALL' && (
                                <td
                                  rowSpan={span}
                                  style={{
                                    verticalAlign: 'middle',
                                    color: '#475569',
                                    borderBottom: '1px solid #E2E8F0',
                                  }}
                                >
                                  {item.storeName}
                                </td>
                              )}
                            </>
                          )}

                          {/* 4. Đơn vị (mỗi đơn vị 1 dòng con trong cùng mã hàng) */}
                          <td
                            style={{
                              verticalAlign: 'middle',
                              textAlign: 'center',
                              padding: '7px 8px',
                              borderBottom: unitCellBorder,
                            }}
                          >
                            <span
                              style={{
                                display: 'inline-block',
                                color: '#334155',
                                fontSize: 13,
                                fontWeight: 600,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {u.displayUnitName}
                            </span>
                          </td>

                          {/* 5. Giá vốn */}
                          <td
                            style={{
                              verticalAlign: 'middle',
                              textAlign: 'right',
                              padding: '7px 12px',
                              fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                              fontVariantNumeric: 'tabular-nums',
                              fontWeight: 600,
                              color: '#475569',
                              whiteSpace: 'nowrap',
                              borderBottom: unitCellBorder,
                            }}
                          >
                            {formatVND(u.costPrice)}
                          </td>

                          {/* 6. Giá nhập gần nhất */}
                          <td
                            style={{
                              verticalAlign: 'middle',
                              textAlign: 'right',
                              padding: '7px 12px',
                              fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                              fontVariantNumeric: 'tabular-nums',
                              fontWeight: 600,
                              color: '#475569',
                              whiteSpace: 'nowrap',
                              borderBottom: unitCellBorder,
                            }}
                          >
                            {formatVND(u.lastImportPrice)}
                          </td>

                          {/* 7. Giá bán hiện tại */}
                          <td
                            style={{
                              verticalAlign: 'middle',
                              textAlign: 'right',
                              padding: '6px 12px',
                              borderBottom: unitCellBorder,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() =>
                                setEditTarget({
                                  storeId: item.storeId,
                                  productId: item.productId,
                                  sku: item.sku,
                                  productName: item.name,
                                  unitId: u.unitId,
                                  unitName: u.displayUnitName,
                                  isBaseUnit: u.isBaseUnit,
                                  conversionRate: u.conversionRate,
                                  costPrice: u.costPrice,
                                  lastImportPrice: u.lastImportPrice,
                                  currentSellingPrice: u.sellingPrice,
                                })
                              }
                              title="Bấm để sửa giá bán hoặc tính theo công thức"
                              aria-label={`Sửa giá bán ${item.name} (${u.displayUnitName})`}
                              style={{
                                minWidth: 128,
                                height: 30,
                                padding: '0 11px',
                                borderRadius: 6,
                                border: '1px solid #DBE9FE',
                                backgroundColor: '#F7FAFF',
                                color: '#0052CC',
                                fontFamily: "var(--font-sans, 'Be Vietnam Pro', -apple-system, sans-serif)",
                                fontVariantNumeric: 'tabular-nums',
                                fontSize: 13,
                                fontWeight: 700,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'flex-end',
                                gap: 7,
                                whiteSpace: 'nowrap',
                              }}
                            >
                              <span>{formatVND(u.sellingPrice)}</span>
                              <Pencil size={12.5} strokeWidth={2} color="#0066FF" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </Fragment>
                );
              })}
              {(products.isPending || products.isError || products.data?.total === 0) && (
                <tr>
                  <td colSpan={colCount} className="text-center">
                    {products.isPending ? (
                      <span role="status">Đang tải giá bán…</span>
                    ) : products.isError ? (
                      <div role="alert" className="flex flex-wrap items-center justify-center gap-2">
                        Không thể tải giá bán.
                        <button
                          type="button"
                          className="po-btn po-btn-secondary"
                          onClick={() => void products.refetch()}
                        >
                          Thử lại
                        </button>
                      </div>
                    ) : (
                      <span>Không tìm thấy sản phẩm.</span>
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {products.isSuccess && (
          <TablePagination
            currentPage={pageIndex}
            pageSize={pageSize}
            totalItems={products.data.total}
            onPageChange={setPageIndex}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPageIndex(1);
            }}
            itemLabel="sản phẩm"
          />
        )}
      </div>

      <SellingPriceFormulaModal
        target={editTarget}
        isSaving={updatePriceMutation.isPending}
        onClose={() => setEditTarget(null)}
        onSave={(target, nextPrice) => updatePriceMutation.mutate({ target, nextPrice })}
      />

      <AdminToast toast={toast} onClose={() => setToast(null)} />
    </>
  );
}
