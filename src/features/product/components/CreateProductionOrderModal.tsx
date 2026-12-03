import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  AlertCircle,
  Factory,
  Search,
  ChevronDown,
  Check,
  Loader2,
} from 'lucide-react';
import type { ProductResponse } from '../types';
import type { ProductionOrderItem } from '../types/production.types';
import { productionApi } from '../api/productionApi';
import { inventoryApi } from '../../inventory/api/inventoryApi';
import { DEFAULT_INVENTORY_FILTERS } from '../../inventory/types/inventory.types';

export interface ProductionBranchOption {
  id: string;
  code: string;
  name: string;
}

interface DraftComponentRow {
  id: string;
  productId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  perUnitQty: number;
  costPrice: number;
}

interface CreateProductionOrderModalProps {
  isOpen: boolean;
  branches: ProductionBranchOption[];
  defaultBranchId?: string;
  products: ProductResponse[];
  /** Cho phép truyền tồn kho sẵn (hữu ích khi test hoặc đã tải trước). */
  initialStockByProductId?: Record<string, number>;
  onClose: () => void;
  onCreated: (order: ProductionOrderItem) => Promise<void> | void;
}

const removeVietnameseTones = (str?: string | null): string => {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
};

const formatStockQty = (num: number): string => {
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 1000) / 1000;
  if (Number.isInteger(rounded)) return rounded.toLocaleString('vi-VN');
  return rounded.toFixed(3);
};

const sectionCardStyle: React.CSSProperties = {
  border: '1px solid #E2E8F0',
  borderRadius: 10,
  padding: '16px 20px',
  backgroundColor: '#FFFFFF',
  boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
};

const errorBorderStyle: React.CSSProperties = {
  borderColor: '#EF4444',
  boxShadow: '0 0 0 2px rgba(239, 68, 68, 0.12)',
};

export const CreateProductionOrderModal: React.FC<CreateProductionOrderModalProps> = ({
  isOpen,
  branches,
  defaultBranchId,
  products,
  initialStockByProductId,
  onClose,
  onCreated,
}) => {
  const activeBranch = useMemo(() => {
    if (defaultBranchId && defaultBranchId !== 'ALL') {
      const matched = branches.find((b) => b.id === defaultBranchId);
      if (matched) return matched;
      return { id: defaultBranchId, code: '', name: '' };
    }
    return branches[0] ?? null;
  }, [defaultBranchId, branches]);

  const branchId = activeBranch?.id || '';

  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [productionQtyInput, setProductionQtyInput] = useState<string>('1');
  const [components, setComponents] = useState<DraftComponentRow[]>([]);
  const [note, setNote] = useState<string>('');

  const [stockByProductId, setStockByProductId] = useState<Record<string, number>>({});
  const [isLoadingStock, setIsLoadingStock] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [validationPopupMsg, setValidationPopupMsg] = useState<string>('');

  // Product dropdown state
  const [isProductDropdownOpen, setIsProductDropdownOpen] = useState(false);
  const [productSearchKeyword, setProductSearchKeyword] = useState('');
  const productDropdownRef = useRef<HTMLDivElement | null>(null);

  const productById = useMemo(
    () => new Map(products.map((p) => [p.id, p])),
    [products]
  );

  const selectedProduct = selectedProductId ? productById.get(selectedProductId) : undefined;

  // Khởi tạo khi mở modal
  useEffect(() => {
    if (!isOpen) {
      setIsProductDropdownOpen(false);
      return;
    }

    setSelectedProductId('');
    setProductionQtyInput('1');
    setComponents([]);
    setNote('');
    setProductSearchKeyword('');
    setValidationPopupMsg('');
    setIsSubmitting(false);

    if (initialStockByProductId) {
      setStockByProductId(initialStockByProductId);
    }
  }, [isOpen, initialStockByProductId]);

  // Tải tồn kho theo chi nhánh đã chọn
  useEffect(() => {
    if (!isOpen || !branchId) return;
    if (initialStockByProductId) {
      setStockByProductId(initialStockByProductId);
      return;
    }

    let cancelled = false;
    setIsLoadingStock(true);
    inventoryApi
      .getStockSummary({
        ...DEFAULT_INVENTORY_FILTERS,
        branchId,
        pageIndex: 1,
        pageSize: 500,
      })
      .then((res) => {
        if (cancelled) return;
        const map: Record<string, number> = {};
        for (const item of res.items || []) {
          if (!item.productId) continue;
          const qty = Number.isFinite(item.available) ? item.available : Number(item.onHand ?? 0);
          map[item.productId] = (map[item.productId] ?? 0) + Math.max(0, qty);
        }
        setStockByProductId(map);
      })
      .catch(() => {
        if (!cancelled) setStockByProductId({});
      })
      .finally(() => {
        if (!cancelled) setIsLoadingStock(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, branchId, initialStockByProductId]);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    if (!isProductDropdownOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (productDropdownRef.current && !productDropdownRef.current.contains(e.target as Node)) {
        setIsProductDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isProductDropdownOpen]);

  const selectableFinishedProducts = useMemo(() => {
    const kw = productSearchKeyword.trim().toLowerCase();
    const kwNoTone = removeVietnameseTones(kw);
    return [...products]
      .filter((p) => p.productType === 'MANUFACTURED' || (p.comboComponents?.length ?? 0) > 0)
      .filter((p) => {
        if (!kw) return true;
        return (
          (p.productCode || '').toLowerCase().includes(kw) ||
          (p.name || '').toLowerCase().includes(kw) ||
          removeVietnameseTones(p.name).includes(kwNoTone)
        );
      })
      .sort((a, b) => (a.name || '').localeCompare(b.name || '', 'vi'));
  }, [products, productSearchKeyword]);

  const handleSelectFinishedProduct = (prod: ProductResponse) => {
    setSelectedProductId(prod.id);
    setIsProductDropdownOpen(false);
    setProductSearchKeyword('');
    const recipe = Array.isArray(prod.comboComponents) ? prod.comboComponents : [];
    setComponents(
      recipe.map((c) => {
        const refProd = productById.get(c.productId);
        return {
          id: c.id || `comp-${c.productId}`,
          productId: c.productId,
          productCode: c.productCode || refProd?.productCode || '—',
          productName: c.productName || refProd?.name || '',
          baseUnit: refProd?.baseUnit || 'Cái',
          perUnitQty: Number(c.quantity) > 0 ? Number(c.quantity) : 1,
          costPrice: Number(c.costPrice ?? refProd?.costPrice ?? 0),
        };
      })
    );
  };

  if (!isOpen) return null;

  const parsedProductionQty =
    productionQtyInput.trim() === '' ? 0 : Number(productionQtyInput.trim());
  const isQtyInvalid =
    productionQtyInput.trim() === '' ||
    !Number.isFinite(parsedProductionQty) ||
    parsedProductionQty <= 0;

  const stockRows = components.map((comp) => {
    const stockOnHand = Number(stockByProductId[comp.productId] ?? 0);
    const requiredQty =
      parsedProductionQty > 0 ? Math.round(comp.perUnitQty * parsedProductionQty * 1000) / 1000 : 0;
    const isInsufficient = parsedProductionQty > 0 && requiredQty > stockOnHand + 1e-9;
    return {
      ...comp,
      stockOnHand,
      requiredQty,
      isInsufficient,
    };
  });

  const insufficientRows = stockRows.filter((r) => r.isInsufficient);
  const maxProducibleQty =
    stockRows.length > 0 && stockRows.every((r) => r.perUnitQty > 0)
      ? Math.floor(Math.min(...stockRows.map((r) => Math.max(0, r.stockOnHand) / r.perUnitQty)))
      : 0;

  const finishedProductStockBefore = selectedProduct
    ? Number(stockByProductId[selectedProduct.id] ?? 0)
    : 0;
  const finishedProductStockAfter =
    parsedProductionQty > 0
      ? Math.round((finishedProductStockBefore + parsedProductionQty) * 1000) / 1000
      : finishedProductStockBefore;

  const handleSubmit = async () => {
    setValidationPopupMsg('');

    if (!branchId) {
      setValidationPopupMsg('Vui lòng chọn chi nhánh sản xuất.');
      return;
    }
    if (!selectedProduct) {
      setValidationPopupMsg('Vui lòng chọn sản phẩm cần sản xuất.');
      return;
    }
    if (isQtyInvalid) {
      setValidationPopupMsg('Số lượng khi sản xuất phải lớn hơn 0.');
      return;
    }
    if (components.length === 0) {
      setValidationPopupMsg(
        'Sản phẩm này chưa có hàng thành phần được lưu. Vui lòng cấu hình thành phần ở Danh mục hàng hóa trước khi sản xuất.'
      );
      return;
    }
    const invalidComp = components.find((c) => !Number.isFinite(c.perUnitQty) || c.perUnitQty <= 0);
    if (invalidComp) {
      setValidationPopupMsg(`Định mức của thành phần "${invalidComp.productName}" phải lớn hơn 0.`);
      return;
    }
    if (insufficientRows.length > 0) {
      const detail = insufficientRows
        .map(
          (r) =>
            `${r.productCode} - ${r.productName} (cần ${formatStockQty(r.requiredQty)}, tồn ${formatStockQty(r.stockOnHand)})`
        )
        .join('; ');
      setValidationPopupMsg(
        `Không đủ tồn kho nguyên liệu để sản xuất ${formatStockQty(parsedProductionQty)} ${selectedProduct.baseUnit || 'sản phẩm'}: ${detail}.`
      );
      return;
    }

    try {
      setIsSubmitting(true);
      const created = await productionApi.createProductionOrder({
        productId: selectedProduct.id,
        branchId,
        quantity: parsedProductionQty,
        note: note.trim() || undefined,
        components: components.map((c) => ({
          productId: c.productId,
          productCode: c.productCode,
          productName: c.productName,
          baseUnit: c.baseUnit,
          perUnitQty: c.perUnitQty,
          costPrice: c.costPrice,
        })),
      });
      await onCreated(created);
      onClose();
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể tạo phiếu sản xuất.';
      setValidationPopupMsg(msg);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="custom-modal-backdrop">
      <div
        className="custom-modal-box"
        style={{
          maxWidth: 920,
          width: '96vw',
          maxHeight: '88vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          borderRadius: 10,
        }}
      >
        {/* HEADER */}
        <div className="custom-modal-header" style={{ padding: '16px 24px', flexShrink: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <Factory size={20} color="#0F766E" />
            <h3 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: '#0F172A' }}>
              Tạo phiếu sản xuất
            </h3>
            {activeBranch?.name && (
              <span
                style={{
                  fontSize: 12,
                  fontWeight: 600,
                  padding: '2px 10px',
                  borderRadius: 9999,
                  backgroundColor: '#F0FDFA',
                  color: '#0F766E',
                  border: '1px solid #CCFBF1',
                }}
              >
                {activeBranch.name}
              </span>
            )}
          </div>
          <button
            type="button"
            className="custom-modal-close"
            onClick={onClose}
            disabled={isSubmitting}
            title="Đóng"
          >
            <X size={20} />
          </button>
        </div>

        {/* BODY */}
        <div
          className="custom-modal-body"
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            padding: '20px 24px',
            display: 'flex',
            flexDirection: 'column',
            gap: 16,
            backgroundColor: '#F8FAFC',
          }}
        >
          {/* 1. Chọn sản phẩm & số lượng sản xuất */}
          <div style={sectionCardStyle}>
            <div style={{ marginBottom: 16 }}>
              {/* Sản phẩm cần sản xuất */}
              <div ref={productDropdownRef} style={{ position: 'relative' }}>
                <label style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Sản phẩm sản xuất <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => !isSubmitting && setIsProductDropdownOpen((prev) => !prev)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      if (!isSubmitting) setIsProductDropdownOpen((prev) => !prev);
                    }
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    height: 38,
                    padding: '6px 12px',
                    background: '#FFFFFF',
                    border: isProductDropdownOpen ? '1.5px solid #0D9488' : '1px solid #CBD5E1',
                    borderRadius: 8,
                    cursor: isSubmitting ? 'not-allowed' : 'pointer',
                    boxSizing: 'border-box',
                  }}
                >
                  {selectedProduct ? (
                    <span
                      style={{
                        fontSize: 13.5,
                        fontWeight: 600,
                        color: '#0F172A',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {selectedProduct.productCode ? `${selectedProduct.productCode} - ` : ''}
                      {selectedProduct.name}
                    </span>
                  ) : (
                    <span style={{ fontSize: 13, color: '#94A3B8' }}>Chọn sản phẩm sản xuất...</span>
                  )}
                  <ChevronDown size={16} color="#64748B" style={{ flexShrink: 0 }} />
                </div>

                {isProductDropdownOpen && (
                  <div
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 4px)',
                      left: 0,
                      right: 0,
                      zIndex: 60,
                      background: '#FFFFFF',
                      border: '1px solid #CBD5E1',
                      borderRadius: 10,
                      boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                      overflow: 'hidden',
                    }}
                  >
                    <div style={{ padding: 8, borderBottom: '1px solid #F1F5F9', position: 'relative' }}>
                      <Search
                        size={14}
                        color="#94A3B8"
                        style={{ position: 'absolute', left: 16, top: '50%', transform: 'translateY(-50%)' }}
                      />
                      <input
                        type="text"
                        placeholder="Tìm mã hoặc tên sản phẩm..."
                        value={productSearchKeyword}
                        onChange={(e) => setProductSearchKeyword(e.target.value)}
                        style={{
                          width: '100%',
                          height: 32,
                          padding: '4px 10px 4px 30px',
                          border: '1px solid #E2E8F0',
                          borderRadius: 6,
                          fontSize: 12.5,
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                    <div style={{ maxHeight: 220, overflowY: 'auto' }}>
                      {selectableFinishedProducts.length === 0 ? (
                        <div style={{ padding: 14, textAlign: 'center', fontSize: 12.5, color: '#64748B' }}>
                          Không tìm thấy sản phẩm phù hợp
                        </div>
                      ) : (
                        selectableFinishedProducts.map((p) => {
                          const isSelected = p.id === selectedProductId;
                          const isMfg =
                            p.productType === 'MANUFACTURED' || (p.comboComponents?.length ?? 0) > 0;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              onClick={() => handleSelectFinishedProduct(p)}
                              style={{
                                width: '100%',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 8,
                                padding: '8px 12px',
                                border: 'none',
                                background: isSelected ? '#F0FDFA' : 'transparent',
                                cursor: 'pointer',
                                textAlign: 'left',
                              }}
                            >
                              <div style={{ minWidth: 0, flex: 1 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                  <span
                                    style={{
                                      fontSize: 13,
                                      fontWeight: isSelected ? 700 : 600,
                                      color: isSelected ? '#0F766E' : '#0F172A',
                                      whiteSpace: 'nowrap',
                                      overflow: 'hidden',
                                      textOverflow: 'ellipsis',
                                    }}
                                  >
                                    {p.name}
                                  </span>
                                  {isMfg && (
                                    <span
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: 600,
                                        padding: '1px 6px',
                                        borderRadius: 4,
                                        backgroundColor: '#CCFBF1',
                                        color: '#0F766E',
                                        flexShrink: 0,
                                      }}
                                    >
                                      Hàng SX
                                    </span>
                                  )}
                                </div>
                                <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                                  {p.productCode} · {p.baseUnit} · Tồn:{' '}
                                  {formatStockQty(Number(stockByProductId[p.id] ?? 0))}
                                </div>
                              </div>
                              {isSelected && <Check size={15} color="#0D9488" style={{ flexShrink: 0 }} />}
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Số lượng khi sản xuất */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 16,
                flexWrap: 'wrap',
                paddingTop: 14,
                borderTop: '1px solid #F1F5F9',
              }}
            >
              <div>
                <label
                  htmlFor="create-production-qty"
                  style={{ display: 'block', fontSize: 13.5, fontWeight: 700, color: '#0F172A' }}
                >
                  Số lượng khi sản xuất <span style={{ color: '#EF4444' }}>*</span>
                </label>
                <div style={{ fontSize: 12, color: '#64748B', marginTop: 2 }}>
                  {selectedProduct ? (
                    <>
                      Tồn thành phẩm hiện tại:{' '}
                      <strong style={{ color: '#0F172A' }}>
                        {formatStockQty(finishedProductStockBefore)}
                      </strong>{' '}
                      → Sau sản xuất:{' '}
                      <strong style={{ color: '#0F766E' }}>
                        {formatStockQty(finishedProductStockAfter)} {selectedProduct.baseUnit}
                      </strong>
                    </>
                  ) : (
                    'Nhập số lượng thành phẩm cần sản xuất để đối chiếu tồn kho hàng thành phần hiện có.'
                  )}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <input
                  id="create-production-qty"
                  type="number"
                  min={0}
                  step="any"
                  disabled={isSubmitting}
                  className="filter-input"
                  placeholder="0"
                  value={productionQtyInput}
                  onChange={(e) => setProductionQtyInput(e.target.value)}
                  onFocus={(e) => e.target.select()}
                  style={{
                    width: 140,
                    height: 36,
                    textAlign: 'right',
                    fontWeight: 700,
                    fontSize: 14,
                    ...(insufficientRows.length > 0 ? errorBorderStyle : {}),
                  }}
                />
                <span style={{ fontSize: 13, fontWeight: 600, color: '#475569', minWidth: 44 }}>
                  {selectedProduct?.baseUnit || 'ĐVT'}
                </span>
              </div>
            </div>
          </div>

          {/* 2. Bảng dự tính sử dụng nguyên liệu (chỉ đọc từ công thức đã lưu) */}
          <div style={sectionCardStyle}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                marginBottom: 12,
              }}
            >
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: '#0F172A' }}>
                Bảng dự tính sử dụng nguyên liệu
              </h4>
              {isLoadingStock && <Loader2 size={14} className="animate-spin" color="#0F766E" />}
            </div>

            <div style={{ border: '1px solid #E2E8F0', borderRadius: 8, overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                <thead>
                  <tr
                    style={{
                      backgroundColor: '#F1F5F9',
                      color: '#0F172A',
                      borderBottom: '1px solid #E2E8F0',
                    }}
                  >
                    <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 12.5, width: 145 }}>
                      Mã thành phần
                    </th>
                    <th style={{ padding: '10px 12px', textAlign: 'left', fontWeight: 700, fontSize: 12.5 }}>
                      Tên thành phần
                    </th>
                    <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 130 }}>
                      Tồn kho
                    </th>
                    <th style={{ padding: '10px 12px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 130 }}>
                      Sử dụng
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {stockRows.length === 0 ? (
                    <tr>
                      <td
                        colSpan={4}
                        style={{
                          padding: '24px 12px',
                          textAlign: 'center',
                          color: '#64748B',
                          fontSize: 13,
                        }}
                      >
                        {selectedProduct
                          ? 'Sản phẩm này chưa có hàng thành phần được lưu.'
                          : 'Vui lòng chọn sản phẩm sản xuất để xem bảng dự tính sử dụng nguyên liệu.'}
                      </td>
                    </tr>
                  ) : (
                    stockRows.map((row) => (
                      <tr
                        key={row.id}
                        style={{
                          borderBottom: '1px solid #F1F5F9',
                          backgroundColor: row.isInsufficient ? '#FEF2F2' : '#FFFFFF',
                        }}
                      >
                        <td
                          style={{
                            padding: '10px 12px',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            fontSize: 13,
                            color: '#0066FF',
                            fontWeight: 500,
                          }}
                        >
                          {row.productCode}
                        </td>
                        <td style={{ padding: '10px 12px', color: '#0F172A', fontWeight: 500 }}>
                          {row.productName}
                          {row.baseUnit ? ` (${row.baseUnit})` : ''}
                        </td>
                        <td style={{ padding: '10px 12px', textAlign: 'right', color: '#0F172A' }}>
                          {formatStockQty(row.stockOnHand)}
                        </td>
                        <td
                          style={{
                            padding: '10px 12px',
                            textAlign: 'right',
                            fontWeight: row.isInsufficient ? 700 : 500,
                            color: row.isInsufficient ? '#EF4444' : '#0F172A',
                          }}
                        >
                          {formatStockQty(row.requiredQty)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {insufficientRows.length > 0 && (
              <div
                role="alert"
                style={{
                  marginTop: 10,
                  padding: '9px 12px',
                  borderRadius: 8,
                  backgroundColor: '#FEF2F2',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: 12.5,
                  fontWeight: 500,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertCircle size={15} style={{ flexShrink: 0 }} />
                <span>
                  Không đủ tồn kho cho {insufficientRows.length} thành phần để sản xuất{' '}
                  <strong>
                    {formatStockQty(parsedProductionQty)} {selectedProduct?.baseUnit || 'sản phẩm'}
                  </strong>
                  . Tối đa có thể sản xuất: <strong>{formatStockQty(maxProducibleQty)}</strong>.
                </span>
              </div>
            )}
          </div>

          {/* 3. Ghi chú */}
          <div style={sectionCardStyle}>
            <label
              htmlFor="production-order-note"
              style={{ display: 'block', fontSize: 13, fontWeight: 600, color: '#334155', marginBottom: 6 }}
            >
              Ghi chú đợt sản xuất
            </label>
            <textarea
              id="production-order-note"
              className="filter-input"
              rows={2}
              disabled={isSubmitting}
              placeholder="Ghi chú ca sản xuất, lô nguyên liệu hoặc lưu ý đóng gói..."
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>

        {/* FOOTER */}
        <div
          className="custom-modal-footer"
          style={{
            padding: '14px 24px',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: 12,
            borderTop: '1px solid #E2E8F0',
            backgroundColor: '#F8FAFC',
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="btn-secondary-white"
            onClick={onClose}
            disabled={isSubmitting}
            style={{
              borderRadius: 8,
              minWidth: 110,
              height: 40,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            Bỏ qua
          </button>
          <button
            type="button"
            className="btn-primary-teal"
            disabled={isSubmitting || isLoadingStock}
            onClick={handleSubmit}
            style={{
              borderRadius: 8,
              minWidth: 165,
              height: 40,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
            }}
          >
            <Factory size={16} />
            <span>{isSubmitting ? 'Đang xử lý...' : 'Xác nhận sản xuất'}</span>
          </button>
        </div>
      </div>

      {/* Validation Alert Popup */}
      {validationPopupMsg && (
        <div
          className="custom-modal-backdrop"
          style={{ zIndex: 10001, backgroundColor: 'rgba(15, 23, 42, 0.65)' }}
          onClick={() => setValidationPopupMsg('')}
        >
          <div
            style={{
              background: '#FFFFFF',
              borderRadius: 14,
              padding: '24px 28px',
              maxWidth: 440,
              width: '90%',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.25)',
              textAlign: 'center',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: '50%',
                background: '#FEF2F2',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                margin: '0 auto 14px',
              }}
            >
              <AlertCircle size={28} color="#EF4444" />
            </div>
            <h4 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: '#0F172A' }}>
              Không thể tạo phiếu sản xuất
            </h4>
            <p style={{ margin: '0 0 20px', fontSize: 14, color: '#475569', lineHeight: 1.5 }}>
              {validationPopupMsg}
            </p>
            <button
              type="button"
              className="btn-primary-teal"
              style={{ width: '100%', padding: '10px 16px', fontWeight: 600, fontSize: 14, borderRadius: 8, justifyContent: 'center' }}
              onClick={() => setValidationPopupMsg('')}
              autoFocus
            >
              Đã hiểu
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
