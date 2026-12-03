import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import type { FC, KeyboardEvent } from 'react';
import {
  Boxes,
  Barcode,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Layers,
  X,
} from 'lucide-react';
import type { GrnItemDetail } from '../../types/grn.types';
import {
  getSelectableProductUnits,
  type GrnProductUnitChoice,
  type GrnSelectableProduct,
} from './GrnAddProductModal';
import { GrnProductBatchPanel, type GrnBatchOption } from './GrnProductBatchPanel';

interface GrnProductEntryTableProps {
  items: GrnItemDetail[];
  catalogProducts?: GrnSelectableProduct[];
  productBatches?: GrnBatchOption[];
  readOnly?: boolean;
  onItemChange: (itemId: string, field: keyof GrnItemDetail, value: any) => void;
  onChangeItemUnit?: (itemId: string, nextUnit: GrnProductUnitChoice) => void;
  onToggleBatch?: (
    itemId: string,
    batch: { batchCode: string; manufactureDate: string; expiryDate: string }
  ) => void;
  onUpdateBatchQty?: (itemId: string, batchCode: string, qty: number) => void;
  onRemoveBatch?: (itemId: string, batchCode: string) => void;
  onOpenCreateBatchModal?: (target: {
    itemId: string;
    productId: string;
    productCode: string;
    productName: string;
  }) => void;
  onRemoveRow?: (itemId: string) => void;
  onBarcodeScan?: (code: string) => void;
  onSelectCatalogProduct?: (
    product: GrnSelectableProduct,
    selectedUnit?: GrnProductUnitChoice
  ) => void;
  onCreateNewProduct?: () => void;
}

const formatCurrency = (val: number): string => {
  return new Intl.NumberFormat('vi-VN').format(val);
};

const formatViDateShort = (iso?: string): string => {
  if (!iso) return '—';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const groupKey = (row: GrnItemDetail): string =>
  String(row.purchaseOrderDetailId || row.productId || row.productCode);

export const GrnProductEntryTable: FC<GrnProductEntryTableProps> = ({
  items,
  catalogProducts = [],
  productBatches = [],
  readOnly = false,
  onItemChange,
  onChangeItemUnit,
  onToggleBatch,
  onUpdateBatchQty,
  onRemoveBatch,
  onOpenCreateBatchModal,
  onRemoveRow,
  onBarcodeScan,
  onSelectCatalogProduct,
  onCreateNewProduct,
}) => {
  const [barcodeQuery, setBarcodeQuery] = useState('');
  const [barcodeAlert, setBarcodeAlert] = useState<string | null>(null);
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [expandedBatchRowId, setExpandedBatchRowId] = useState<string | null>(null);
  const searchWrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDropdownOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (searchWrapRef.current && !searchWrapRef.current.contains(e.target as Node)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [isDropdownOpen]);

  const matchedCatalogEntries = useMemo(() => {
    const q = barcodeQuery.trim().toLowerCase();
    if (!q) return [];
    const entries: Array<{ product: GrnSelectableProduct; unit: GrnProductUnitChoice }> = [];
    for (const p of catalogProducts) {
      const units = getSelectableProductUnits(p);
      const unitBarcodes = units.map((u) => u.barcode || '').join(' ');
      const unitNames = units.map((u) => u.unitName).join(' ');
      const hay = `${p.name || ''} ${p.productCode || ''} ${p.barcode || ''} ${unitBarcodes} ${unitNames}`.toLowerCase();
      if (!hay.includes(q)) continue;
      for (const u of units) {
        entries.push({ product: p, unit: u });
      }
      if (entries.length >= 24) break;
    }
    return entries.slice(0, 24);
  }, [barcodeQuery, catalogProducts]);

  const handlePickFromDropdown = (
    prod: GrnSelectableProduct,
    unit: GrnProductUnitChoice
  ) => {
    onSelectCatalogProduct?.(prod, unit);
    setBarcodeQuery('');
    setIsDropdownOpen(false);
  };

  const handleBarcodeKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setIsDropdownOpen(false);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const code = barcodeQuery.trim();
      if (!code) return;

      if (onSelectCatalogProduct && matchedCatalogEntries.length > 0) {
        const lower = code.toLowerCase();
        const exact = matchedCatalogEntries.find(
          (entry) =>
            (entry.unit.barcode || '').toLowerCase() === lower ||
            ((entry.product.barcode || '').toLowerCase() === lower && entry.unit.isBaseUnit) ||
            ((entry.product.productCode || '').toLowerCase() === lower && entry.unit.isBaseUnit)
        );
        if (exact || matchedCatalogEntries.length === 1) {
          const picked = exact || matchedCatalogEntries[0];
          handlePickFromDropdown(picked.product, picked.unit);
          return;
        }
      }

      if (onBarcodeScan) {
        onBarcodeScan(code);
        setBarcodeQuery('');
        setIsDropdownOpen(false);
        return;
      }

      // Default internal scanning logic (GR-02)
      const targetItem = items.find(
        (it) =>
          it.productCode.toLowerCase() === code.toLowerCase() ||
          it.productName.toLowerCase().includes(code.toLowerCase())
      );

      if (targetItem) {
        const nextReceived = targetItem.receivedQty + 1;
        onItemChange(targetItem.id, 'receivedQty', nextReceived);

        setBarcodeAlert(`Đã quét mã ${targetItem.productCode}: +1 cho "${targetItem.productName}"`);
        setTimeout(() => setBarcodeAlert(null), 3000);
      } else {
        setBarcodeAlert(`Không tìm thấy sản phẩm mã "${code}" trong đơn mua hàng này!`);
        setTimeout(() => setBarcodeAlert(null), 4000);
      }
      setBarcodeQuery('');
    }
  };

  const totalReceivedQty = items.reduce((acc, it) => acc + (it.receivedQty || 0), 0);
  const totalGoodsAmount = items.reduce((acc, it) => acc + (it.lineTotal || 0), 0);

  const canRemove = (row: GrnItemDetail) =>
    !row.purchaseOrderDetailId || items.filter((it) => groupKey(it) === groupKey(row)).length > 1;

  return (
    <div
      style={{
        marginTop: 8,
        padding: '12px 14px',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
        overflow: 'visible',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        backgroundColor: '#ffffff',
        boxSizing: 'border-box',
      }}
    >
      {/* Table Header Section */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          marginBottom: 10,
          flexShrink: 0,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Boxes size={16} color="#0d9488" />
          <h2
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: '#0f172a',
              textTransform: 'uppercase',
              letterSpacing: 0.3,
              margin: 0,
            }}
          >
            Danh sách mặt hàng kiểm đếm thực tế
          </h2>
          <span
            style={{
              padding: '1px 8px',
              borderRadius: 12,
              backgroundColor: '#f1f5f9',
              color: '#475569',
              fontSize: 11.5,
              fontWeight: 700,
            }}
          >
            {items.length} mặt hàng
          </span>
        </div>

        {/* Barcode / Product Search Autocomplete & Create Product Button */}
        {!readOnly && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <div ref={searchWrapRef} style={{ position: 'relative', width: 360 }}>
              <Barcode
                size={16}
                color="#64748b"
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                }}
              />
              <input
                type="text"
                value={barcodeQuery}
                onChange={(e) => {
                  setBarcodeQuery(e.target.value);
                  setIsDropdownOpen(true);
                }}
                onFocus={() => {
                  if (barcodeQuery.trim()) setIsDropdownOpen(true);
                }}
                onKeyDown={handleBarcodeKeyDown}
                placeholder="Tìm tên, SKU hoặc quét mã vạch sản phẩm..."
                style={{
                  width: '100%',
                  height: 32,
                  paddingLeft: 34,
                  paddingRight: 10,
                  borderRadius: 6,
                  border: isDropdownOpen && matchedCatalogEntries.length > 0 ? '1px solid #0066FF' : '1px solid #cbd5e1',
                  fontSize: 12,
                  color: '#0f172a',
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />

              {isDropdownOpen && matchedCatalogEntries.length > 0 && (
                <div
                  role="listbox"
                  aria-label="Kết quả tìm kiếm sản phẩm"
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 4px)',
                    left: 0,
                    right: 0,
                    zIndex: 700,
                    backgroundColor: '#ffffff',
                    border: '1px solid #dbe9fe',
                    borderRadius: 14,
                    boxShadow: '0 14px 34px rgba(0, 30, 90, 0.14)',
                    maxHeight: 280,
                    overflowY: 'auto',
                    padding: 4,
                  }}
                >
                  {matchedCatalogEntries.map(({ product: prod, unit }) => {
                    const alreadyAdded = items.some(
                      (it) =>
                        it.productId === prod.id &&
                        it.unit.trim().toLowerCase() === unit.unitName.trim().toLowerCase()
                    );
                    const baseUnitLabel = prod.baseUnit || 'Cái';
                    return (
                      <button
                        key={`${prod.id}::${unit.unitName}`}
                        type="button"
                        role="option"
                        onClick={() => handlePickFromDropdown(prod, unit)}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: 'none',
                          backgroundColor: 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                        }}
                        onMouseEnter={(e) => {
                          e.currentTarget.style.backgroundColor = '#f0f6ff';
                        }}
                        onMouseLeave={(e) => {
                          e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              minWidth: 0,
                            }}
                          >
                            <span
                              style={{
                                fontSize: 12.5,
                                fontWeight: 600,
                                color: '#0f172a',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {prod.name}
                            </span>
                            <span
                              style={{
                                padding: '1px 7px',
                                borderRadius: 6,
                                backgroundColor: unit.isBaseUnit ? '#f1f5f9' : '#e8f1ff',
                                color: unit.isBaseUnit ? '#334155' : '#0052cc',
                                fontSize: 10.5,
                                fontWeight: 700,
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              {unit.unitName}
                            </span>
                            {alreadyAdded && (
                              <span
                                style={{
                                  padding: '1px 6px',
                                  borderRadius: 6,
                                  backgroundColor: '#e8f9ee',
                                  color: '#15803d',
                                  fontSize: 10,
                                  fontWeight: 600,
                                  whiteSpace: 'nowrap',
                                  flexShrink: 0,
                                }}
                              >
                                Đã có
                              </span>
                            )}
                          </div>
                          <div
                            style={{
                              fontSize: 11,
                              color: '#64748b',
                              fontFamily: "'JetBrains Mono', Consolas, monospace",
                              marginTop: 1,
                            }}
                          >
                            {prod.productCode}
                            {unit.barcode ? ` · ${unit.barcode}` : ''}
                            {!unit.isBaseUnit && unit.conversionRate > 1
                              ? ` · 1 ${unit.unitName} = ${unit.conversionRate} ${baseUnitLabel}`
                              : ''}
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: 11.5,
                            fontWeight: 700,
                            color: '#0066FF',
                            fontFamily: "'JetBrains Mono', Consolas, monospace",
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {formatCurrency(unit.costPrice)} đ
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            {onCreateNewProduct && (
              <button
                type="button"
                onClick={onCreateNewProduct}
                style={{
                  height: 32,
                  padding: '0 14px',
                  borderRadius: 6,
                  border: '1px solid #0066FF',
                  backgroundColor: '#0066FF',
                  color: '#ffffff',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  whiteSpace: 'nowrap',
                }}
              >
                <Plus size={14} strokeWidth={2.2} />
                <span>Thêm sản phẩm mới</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* Barcode Feedback Alert Message */}
      {barcodeAlert && (
        <div
          style={{
            marginBottom: 12,
            padding: '6px 12px',
            borderRadius: 6,
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            backgroundColor: barcodeAlert.includes('Không tìm thấy') ? '#fef2f2' : '#f0fdf4',
            color: barcodeAlert.includes('Không tìm thấy') ? '#dc2626' : '#15803d',
            border: `1px solid ${barcodeAlert.includes('Không tìm thấy') ? '#fca5a5' : '#86efac'}`,
          }}
        >
          {barcodeAlert.includes('Không tìm thấy') ? (
            <AlertCircle size={14} />
          ) : (
            <CheckCircle2 size={14} />
          )}
          <span>{barcodeAlert}</span>
        </div>
      )}

      {/* Chỉ scroll dọc trong danh sách — không scroll ngang */}
      <div
        style={{
          width: '100%',
          flex: 1,
          minHeight: 0,
          overflowX: 'hidden',
          overflowY: 'auto',
          border: '1px solid #e2e8f0',
          borderRadius: '6px 6px 0 0',
          borderBottom: items.length > 0 ? 'none' : '1px solid #e2e8f0',
        }}
      >
        <table
          style={{
            width: '100%',
            tableLayout: 'fixed',
            borderCollapse: 'collapse',
            fontSize: 12,
            textAlign: 'left',
          }}
        >
          {/* Header */}
          <thead>
            <tr
              style={{
                backgroundColor: '#f8fafc',
                borderBottom: '1px solid #cbd5e1',
                color: '#475569',
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: 0.3,
                whiteSpace: 'nowrap',
              }}
            >
              <th style={{ padding: '9px 4px', textAlign: 'center', width: '5%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>STT</th>
              <th style={{ padding: '9px 6px', width: '13%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>MÃ HÀNG</th>
              <th style={{ padding: '9px 6px', width: '31%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>
                TÊN SẢN PHẨM
              </th>
              <th style={{ padding: '9px 4px', textAlign: 'center', width: '10%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }} title="Đơn vị nhập">ĐVT nhập</th>
              <th style={{ padding: '9px 6px', textAlign: 'right', width: '12%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>SỐ LƯỢNG</th>
              <th style={{ padding: '9px 6px', textAlign: 'right', width: '12%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>ĐƠN GIÁ</th>
              <th style={{ padding: '9px 6px', textAlign: 'right', width: '12%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>THÀNH TIỀN</th>
              {!readOnly && (
                <th style={{ padding: '9px 4px', textAlign: 'center', width: '5%', position: 'sticky', top: 0, zIndex: 2, backgroundColor: '#f8fafc' }}>THAO TÁC</th>
              )}
            </tr>
          </thead>

          {/* Body */}
          <tbody>
            {items.length === 0 ? (
              <tr>
                <td
                  colSpan={readOnly ? 7 : 8}
                  style={{
                    padding: '36px 16px',
                    textAlign: 'center',
                    color: '#64748b',
                    fontSize: 13,
                  }}
                >
                  Chưa có sản phẩm nào. Tìm kiếm sản phẩm hoặc chọn đơn mua hàng để thêm hàng hóa!
                </td>
              </tr>
            ) : (
              items.map((row, idx) => {
                const manageBatch = Boolean(row.hasBatches ?? row.manageBatch);
                const selectedBatches =
                  row.batches && row.batches.length > 0
                    ? row.batches
                    : manageBatch && row.batchCode?.trim()
                      ? [
                          {
                            id: `${row.id}-legacy`,
                            batchCode: row.batchCode,
                            manufactureDate: row.manufactureDate,
                            expiryDate: row.expiryDate || '',
                            acceptedQty: row.receivedQty || 1,
                          },
                        ]
                      : [];
                const hasBatchesSelected = selectedBatches.length > 0;

                return (
                  <Fragment key={row.id}>
                    <tr
                      style={{
                        borderBottom: 'none',
                        backgroundColor: '#ffffff',
                        transition: 'background-color 0.15s ease',
                      }}
                    >
                      {/* 1. STT */}
                      <td style={{ padding: '8px 8px', textAlign: 'center', color: '#64748b', fontSize: 12 }}>
                        {idx + 1}
                      </td>

                      {/* 2. Mã SKU */}
                      <td style={{ padding: '8px 10px', fontFamily: 'monospace', fontWeight: 700, color: '#0d9488' }}>
                        {row.productCode}
                      </td>

                      {/* 3. Tên sản phẩm */}
                      <td
                        style={{
                          padding: '8px 6px',
                          fontWeight: 600,
                          color: '#0f172a',
                          whiteSpace: 'normal',
                          overflowWrap: 'anywhere',
                          wordBreak: 'break-word',
                          lineHeight: 1.35,
                        }}
                      >
                        {row.productName}
                      </td>

                      {/* 4. ĐVT — cho đổi đơn vị nếu SP có >1 ĐVT và hiện chỉ có 1 dòng của SP này; nếu đã chọn thêm ĐVT khác thì khóa cố định */}
                      <td style={{ padding: '6px 6px', textAlign: 'center', color: '#475569' }}>
                        {(() => {
                          const prod = row.productId
                            ? catalogProducts.find((p) => p.id === row.productId)
                            : undefined;
                          const unitOptions = prod ? getSelectableProductUnits(prod) : [];
                          const sameProductRowsCount = row.productId
                            ? items.filter((it) => it.productId === row.productId).length
                            : 1;
                          const canSwitchUnit =
                            !readOnly &&
                            !row.purchaseOrderDetailId &&
                            Boolean(onChangeItemUnit) &&
                            unitOptions.length > 1 &&
                            sameProductRowsCount === 1;

                          if (!canSwitchUnit) {
                            return <span>{row.unit}</span>;
                          }

                          return (
                            <select
                              value={row.unit}
                              aria-label={`Đơn vị nhập ${row.productName}`}
                              onChange={(e) => {
                                const picked = unitOptions.find(
                                  (u) => u.unitName === e.target.value
                                );
                                if (picked) {
                                  onChangeItemUnit?.(row.id, picked);
                                }
                              }}
                              style={{
                                maxWidth: '100%',
                                height: 28,
                                padding: '0 6px',
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                backgroundColor: '#f8fafc',
                                color: '#0f172a',
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: 'pointer',
                                outline: 'none',
                              }}
                            >
                              {unitOptions.map((u) => (
                                <option key={u.unitName} value={u.unitName}>
                                  {u.unitName}
                                </option>
                              ))}
                            </select>
                          );
                        })()}
                      </td>

                      {/* 5. Số lượng (khóa tự động tính tổng theo các lô khi đã chọn lô; tự xóa số 0 thừa ở đầu) */}
                      <td style={{ padding: '6px 6px', textAlign: 'right' }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={readOnly || hasBatchesSelected}
                          value={String(row.receivedQty ?? 0)}
                          title={
                            hasBatchesSelected
                              ? 'Số lượng tự động tính bằng tổng số lượng của các lô đã chọn'
                              : 'Nhập số lượng'
                          }
                          onChange={(e) => {
                            const cleaned = e.target.value
                              .replace(/\D/g, '')
                              .replace(/^0+(?=\d)/, '');
                            const val = cleaned === '' ? 0 : Number(cleaned);
                            onItemChange(row.id, 'receivedQty', val);
                          }}
                          style={{
                            width: 76,
                            height: 28,
                            padding: '0 8px',
                            textAlign: 'right',
                            borderRadius: 6,
                            border:
                              '1.5px solid ' +
                              (readOnly || hasBatchesSelected ? '#cbd5e1' : '#0066FF'),
                            fontWeight: 700,
                            fontSize: 12.5,
                            fontFamily: "'JetBrains Mono', Consolas, monospace",
                            color: readOnly || hasBatchesSelected ? '#475569' : '#0f172a',
                            backgroundColor: readOnly || hasBatchesSelected ? '#f1f5f9' : '#f7faff',
                            outline: 'none',
                            cursor: readOnly || hasBatchesSelected ? 'not-allowed' : 'text',
                          }}
                        />
                      </td>

                      {/* 6. Đơn giá (cho phép nhập chỉnh sửa, tự xóa số 0 thừa ở đầu) */}
                      <td style={{ padding: '6px 6px', textAlign: 'right' }}>
                        <input
                          type="text"
                          inputMode="numeric"
                          disabled={readOnly}
                          value={String(row.unitPrice ?? 0)}
                          aria-label={`Đơn giá ${row.productName}`}
                          onChange={(e) => {
                            const cleaned = e.target.value
                              .replace(/\D/g, '')
                              .replace(/^0+(?=\d)/, '');
                            const val = cleaned === '' ? 0 : Number(cleaned);
                            onItemChange(row.id, 'unitPrice', val);
                          }}
                          style={{
                            width: 100,
                            height: 28,
                            padding: '0 8px',
                            textAlign: 'right',
                            borderRadius: 6,
                            border: '1px solid ' + (readOnly ? '#cbd5e1' : '#94a3b8'),
                            fontWeight: 600,
                            fontSize: 12,
                            fontFamily: "'JetBrains Mono', Consolas, monospace",
                            color: readOnly ? '#475569' : '#0f172a',
                            backgroundColor: readOnly ? '#f1f5f9' : '#ffffff',
                            outline: 'none',
                            cursor: readOnly ? 'not-allowed' : 'text',
                          }}
                        />
                      </td>

                      {/* 7. Thành tiền */}
                      <td
                        style={{
                          padding: '8px 10px',
                          textAlign: 'right',
                          fontWeight: 700,
                          fontFamily: 'monospace',
                          color: '#0f172a',
                          fontSize: 12.5,
                        }}
                      >
                        {formatCurrency(row.lineTotal)}
                      </td>

                      {/* 8. Thao tác (chỉ giữ nút xóa, bỏ nhân bản/tách lô) */}
                      {!readOnly && (
                        <td style={{ padding: '6px 4px', textAlign: 'center' }}>
                          {onRemoveRow && canRemove(row) && (
                            <button
                              type="button"
                              onClick={() => onRemoveRow(row.id)}
                              style={{
                                border: 'none',
                                background: 'transparent',
                                color: '#dc2626',
                                cursor: 'pointer',
                                padding: 4,
                                borderRadius: 4,
                              }}
                              title="Xóa sản phẩm này"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>

                    {/* Row riêng cho Lô hàng ngay dưới sản phẩm — scroll ngang, chỉ hiển thị HSD và SL */}
                    <tr
                      style={{
                        borderBottom: '1px solid #e2e8f0',
                        backgroundColor: '#FAFCFF',
                      }}
                    >
                      <td
                        colSpan={readOnly ? 7 : 8}
                        style={{ padding: '6px 12px 8px 36px', maxWidth: 0 }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            flexWrap: 'nowrap',
                            overflowX: 'auto',
                            paddingBottom: 2,
                          }}
                        >
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              fontSize: 11,
                              fontWeight: 600,
                              color: '#64748b',
                              whiteSpace: 'nowrap',
                              flexShrink: 0,
                            }}
                          >
                            <Layers size={12} color="#0066FF" />
                            <span>Lô hàng:</span>
                          </span>

                          {selectedBatches.map((b) => (
                            <span
                              key={b.id || b.batchCode}
                              title={`Mã lô: ${b.batchCode}`}
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                padding: '3px 10px',
                                borderRadius: 6,
                                backgroundColor: '#F0F6FF',
                                border: '1px solid #DBE9FE',
                                color: '#003D99',
                                fontSize: 11.5,
                                fontWeight: 600,
                                fontFamily: "'JetBrains Mono', Consolas, monospace",
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              <span>HSD: {formatViDateShort(b.expiryDate)}</span>
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 4,
                                  paddingLeft: 6,
                                  borderLeft: '1px solid #BFDBFE',
                                  color: '#475569',
                                  fontSize: 11,
                                }}
                              >
                                <span>SL:</span>
                                <input
                                  type="text"
                                  inputMode="numeric"
                                  disabled={readOnly}
                                  value={String(b.acceptedQty || 1)}
                                  onChange={(e) => {
                                    const cleaned = e.target.value
                                      .replace(/\D/g, '')
                                      .replace(/^0+(?=\d)/, '');
                                    const nextQty = Math.max(1, Number(cleaned) || 1);
                                    onUpdateBatchQty?.(row.id, b.batchCode, nextQty);
                                  }}
                                  aria-label={`Số lượng lô ${b.batchCode}`}
                                  style={{
                                    width: 48,
                                    height: 22,
                                    padding: '0 4px',
                                    textAlign: 'right',
                                    borderRadius: 6,
                                    border: '1px solid #93C5FD',
                                    backgroundColor: readOnly ? '#f1f5f9' : '#FFFFFF',
                                    color: '#0f172a',
                                    fontSize: 11.5,
                                    fontWeight: 700,
                                    fontFamily: "'JetBrains Mono', Consolas, monospace",
                                    outline: 'none',
                                  }}
                                />
                              </span>
                              {!readOnly && onRemoveBatch && (
                                <button
                                  type="button"
                                  onClick={() => onRemoveBatch(row.id, b.batchCode)}
                                  title="Xóa lô này khỏi sản phẩm"
                                  style={{
                                    border: 'none',
                                    background: 'transparent',
                                    color: '#64748b',
                                    cursor: 'pointer',
                                    padding: 0,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  <X size={12} />
                                </button>
                              )}
                            </span>
                          ))}

                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => setExpandedBatchRowId(row.id)}
                              style={{
                                height: 26,
                                padding: '0 11px',
                                borderRadius: 6,
                                border: '1px solid #DBE9FE',
                                backgroundColor: '#FFFFFF',
                                color: '#0066FF',
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                whiteSpace: 'nowrap',
                                flexShrink: 0,
                              }}
                            >
                              <Plus size={12} />
                              <span>Thêm lô</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  </Fragment>
                );
              })
            )}
          </tbody>

        </table>
      </div>

      {/* Footer tổng — cố định đáy khối danh sách (không scroll theo bảng) */}
      {items.length > 0 && (
        <div
          style={{
            flexShrink: 0,
            marginTop: 0,
            borderTop: '2px solid #cbd5e1',
            backgroundColor: '#f8fafc',
            borderBottomLeftRadius: 6,
            borderBottomRightRadius: 6,
            padding: '10px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
            flexWrap: 'wrap',
            fontSize: 12,
            fontWeight: 700,
            color: '#0f172a',
          }}
        >
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 16,
              flexWrap: 'wrap',
            }}
          >
            <span>TỔNG CỘNG:</span>
            <span style={{ color: '#0066FF', fontWeight: 600 }}>
              Tổng số lượng <strong>{totalReceivedQty}</strong>
            </span>
          </div>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 8,
              marginLeft: 'auto',
            }}
          >
            <span style={{ color: '#64748b', fontWeight: 600 }}>Tiền hàng</span>
            <span
              style={{
                fontFamily: 'monospace',
                fontSize: 13,
                color: '#0d9488',
                whiteSpace: 'nowrap',
              }}
            >
              {formatCurrency(totalGoodsAmount)}
            </span>
          </div>
        </div>
      )}
      {/* Popup chọn / tạo lô cho sản phẩm đang chọn */}
      {(() => {
        const activeRow = expandedBatchRowId
          ? items.find((it) => it.id === expandedBatchRowId) || null
          : null;
        if (!activeRow) return null;
        const activeRowBatches = activeRow.productId
          ? productBatches.filter((b) => b.productId === activeRow.productId)
          : [];
        const activeSelectedCodes = (
          activeRow.batches && activeRow.batches.length > 0
            ? activeRow.batches.map((b) => b.batchCode)
            : activeRow.manageBatch && activeRow.batchCode?.trim()
              ? [activeRow.batchCode]
              : []
        );
        return (
          <GrnProductBatchPanel
            isOpen={true}
            productCode={activeRow.productCode}
            productName={activeRow.productName}
            unit={activeRow.unit}
            existingBatches={activeRowBatches}
            selectedBatchCodes={activeSelectedCodes}
            readOnly={readOnly}
            onSelectBatch={(batch) => onToggleBatch?.(activeRow.id, batch)}
            onOpenCreateModal={() =>
              onOpenCreateBatchModal?.({
                itemId: activeRow.id,
                productId: activeRow.productId || '',
                productCode: activeRow.productCode,
                productName: activeRow.productName,
              })
            }
            onClose={() => setExpandedBatchRowId(null)}
          />
        );
      })()}
    </div>
  );
};
