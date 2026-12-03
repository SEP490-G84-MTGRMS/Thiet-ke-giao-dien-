import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, ChevronUp, ChevronDown, Trash2, Check } from 'lucide-react';
import type { ComboComponent } from '../types';

export interface ComponentProductOption {
  id: string;
  productCode: string;
  productName: string;
  barcode?: string;
  baseUnit?: string;
  costPrice: number;
  sellingPrice: number;
  isRawMaterial?: boolean;
  sellRawByWeight?: boolean;
  stockOnHand?: number;
}

interface ProductComponentsSectionProps {
  components: ComboComponent[];
  availableProducts: ComponentProductOption[];
  excludeProductId?: string;
  onChange: (next: ComboComponent[]) => void;
  onApplyTotalCost?: (totalCost: number) => void;
  disabled?: boolean;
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

const formatVnd = (value?: number | null): string => {
  const num = Number(value);
  if (!Number.isFinite(num)) return '0';
  return Math.round(num).toLocaleString('vi-VN');
};

export const ProductComponentsSection: React.FC<ProductComponentsSectionProps> = ({
  components,
  availableProducts,
  excludeProductId,
  onChange,
  onApplyTotalCost,
  disabled = false,
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [searchKeyword, setSearchKeyword] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [qtyDrafts, setQtyDrafts] = useState<Record<string, string>>({});
  const searchBoxRef = useRef<HTMLDivElement | null>(null);

  const optionById = useMemo(
    () => new Map(availableProducts.map((opt) => [opt.id, opt])),
    [availableProducts]
  );

  useEffect(() => {
    if (!isSearchOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setIsSearchOpen(false);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isSearchOpen]);

  const existingIds = useMemo(
    () => new Set(components.map((c) => c.productId)),
    [components]
  );

  const rawMaterialOptions = useMemo(
    () =>
      availableProducts.filter(
        (item) => Boolean(item.isRawMaterial) && item.id !== excludeProductId
      ),
    [availableProducts, excludeProductId]
  );

  const filteredOptions = useMemo(() => {
    const kw = searchKeyword.trim().toLowerCase();
    const kwNoTone = removeVietnameseTones(kw);
    return rawMaterialOptions
      .filter((item) => {
        if (!kw) return true;
        const code = (item.productCode || '').toLowerCase();
        const barcode = (item.barcode || '').toLowerCase();
        const name = (item.productName || '').toLowerCase();
        const nameNoTone = removeVietnameseTones(item.productName);
        return (
          code.includes(kw) ||
          barcode.includes(kw) ||
          name.includes(kw) ||
          nameNoTone.includes(kwNoTone)
        );
      })
      .slice(0, 15);
  }, [rawMaterialOptions, searchKeyword]);

  const handleSelectProduct = (option: ComponentProductOption) => {
    if (disabled || !option.isRawMaterial) return;
    const existing = components.find((c) => c.productId === option.id);
    if (existing) {
      const nextQty = Number((existing.quantity + 1).toFixed(3));
      setQtyDrafts((prev) => {
        const copy = { ...prev };
        delete copy[existing.id];
        return copy;
      });
      onChange(
        components.map((c) =>
          c.productId === option.id ? { ...c, quantity: nextQty } : c
        )
      );
    } else {
      onChange([
        ...components,
        {
          id: `comp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          productId: option.id,
          productCode: option.productCode,
          productName: option.productName,
          quantity: 1,
          costPrice: option.costPrice || 0,
          sellingPrice: option.sellingPrice || 0,
        },
      ]);
    }
    setSearchKeyword('');
    setIsSearchOpen(false);
  };

  const handleQuantityChange = (id: string, rawValue: string, allowDecimal: boolean) => {
    const cleaned = rawValue.trim();
    if (cleaned === '') {
      setQtyDrafts((prev) => ({ ...prev, [id]: '' }));
      onChange(components.map((c) => (c.id === id ? { ...c, quantity: 0 } : c)));
      return;
    }

    const pattern = allowDecimal ? /^\d*([.,]\d*)?$/ : /^\d+$/;
    if (!pattern.test(cleaned)) {
      return;
    }

    setQtyDrafts((prev) => ({ ...prev, [id]: cleaned }));

    const normalized = cleaned.replace(',', '.');
    if (normalized === '.' || normalized.endsWith('.')) {
      const prefixNum = Number(normalized.slice(0, -1));
      onChange(
        components.map((c) =>
          c.id === id ? { ...c, quantity: Number.isFinite(prefixNum) ? prefixNum : 0 } : c
        )
      );
      return;
    }

    const parsed = Number(normalized);
    if (!Number.isFinite(parsed) || parsed < 0) return;
    onChange(components.map((c) => (c.id === id ? { ...c, quantity: parsed } : c)));
  };

  const handleQuantityBlur = (id: string) => {
    setQtyDrafts((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
  };

  const handleRemoveComponent = (id: string) => {
    if (disabled) return;
    setQtyDrafts((prev) => {
      if (!(id in prev)) return prev;
      const copy = { ...prev };
      delete copy[id];
      return copy;
    });
    onChange(components.filter((c) => c.id !== id));
  };

  const totals = useMemo(() => {
    return components.reduce(
      (acc, item) => {
        const qty = Number(item.quantity) || 0;
        const cost = Number(item.costPrice) || 0;
        const sell = Number(item.sellingPrice ?? item.sellingprice) || 0;
        return {
          totalCost: acc.totalCost + qty * cost,
          totalSelling: acc.totalSelling + qty * sell,
        };
      },
      { totalCost: 0, totalSelling: 0 }
    );
  }, [components]);

  return (
    <div
      style={{
        border: '1px solid #E2E8F0',
        borderRadius: 10,
        padding: '16px 20px',
        backgroundColor: '#FFFFFF',
        boxShadow: '0 1px 3px rgba(0, 0, 0, 0.02)',
      }}
    >
      {/* Header thu gọn/mở rộng giống mẫu */}
      <button
        type="button"
        onClick={() => setIsExpanded((prev) => !prev)}
        aria-expanded={isExpanded}
        style={{
          width: '100%',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          background: 'none',
          border: 'none',
          padding: 0,
          marginBottom: isExpanded ? 14 : 0,
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <h4
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: '#0F172A',
              margin: 0,
            }}
          >
            Hàng thành phần
          </h4>
          {components.length > 0 && (
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 600,
                padding: '1px 8px',
                borderRadius: 9999,
                backgroundColor: '#F0FDFA',
                color: '#0F766E',
                border: '1px solid #CCFBF1',
              }}
            >
              {components.length}
            </span>
          )}
        </div>
        {isExpanded ? (
          <ChevronUp size={18} color="#334155" />
        ) : (
          <ChevronDown size={18} color="#334155" />
        )}
      </button>

      {isExpanded && (
        <div>
          {/* Ô tìm kiếm "Thêm hàng thành phần" */}
          <div
            ref={searchBoxRef}
            style={{
              position: 'relative',
              width: '100%',
              maxWidth: 320,
              marginBottom: 14,
            }}
          >
            <Search
              size={15}
              color="#94A3B8"
              style={{
                position: 'absolute',
                left: 11,
                top: '50%',
                transform: 'translateY(-50%)',
                pointerEvents: 'none',
              }}
            />
            <input
              type="text"
              value={searchKeyword}
              disabled={disabled}
              placeholder="Thêm hàng thành phần"
              onFocus={() => setIsSearchOpen(true)}
              onChange={(e) => {
                setSearchKeyword(e.target.value);
                setIsSearchOpen(true);
              }}
              style={{
                width: '100%',
                height: 36,
                padding: '6px 12px 6px 34px',
                fontSize: 13,
                color: '#0F172A',
                backgroundColor: '#FFFFFF',
                border: isSearchOpen ? '1.5px solid #0D9488' : '1px solid #CBD5E1',
                borderRadius: 8,
                outline: 'none',
                boxShadow: isSearchOpen ? '0 0 0 3px rgba(13, 148, 136, 0.12)' : 'none',
                boxSizing: 'border-box',
              }}
            />

            {isSearchOpen && (
              <div
                style={{
                  position: 'absolute',
                  top: 'calc(100% + 4px)',
                  left: 0,
                  width: 460,
                  maxWidth: 'calc(90vw - 48px)',
                  maxHeight: 260,
                  overflowY: 'auto',
                  backgroundColor: '#FFFFFF',
                  border: '1px solid #CBD5E1',
                  borderRadius: 10,
                  boxShadow: '0 12px 28px rgba(15, 23, 42, 0.14)',
                  zIndex: 50,
                  padding: 4,
                }}
              >
                {filteredOptions.length === 0 ? (
                  <div
                    style={{
                      padding: '14px 12px',
                      textAlign: 'center',
                      fontSize: 12.5,
                      color: '#64748B',
                    }}
                  >
                    {rawMaterialOptions.length === 0
                      ? 'Chưa có sản phẩm nguyên liệu nào. Hãy bật "Hàng nguyên liệu" ở Danh mục hàng hóa.'
                      : 'Không tìm thấy hàng nguyên liệu phù hợp'}
                  </div>
                ) : (
                  filteredOptions.map((opt) => {
                    const isAdded = existingIds.has(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleSelectProduct(opt)}
                        style={{
                          width: '100%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: 10,
                          padding: '8px 10px',
                          borderRadius: 7,
                          border: 'none',
                          backgroundColor: isAdded ? '#F0FDFA' : 'transparent',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                        onMouseEnter={(e) => {
                          if (!isAdded) e.currentTarget.style.backgroundColor = '#F8FAFC';
                        }}
                        onMouseLeave={(e) => {
                          if (!isAdded) e.currentTarget.style.backgroundColor = 'transparent';
                        }}
                      >
                        <div style={{ minWidth: 0, flex: 1 }}>
                          <div
                            style={{
                              fontSize: 13,
                              fontWeight: 600,
                              color: '#0F172A',
                              whiteSpace: 'nowrap',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {opt.productName}
                          </div>
                          <div style={{ fontSize: 11.5, color: '#64748B', marginTop: 2 }}>
                            {opt.productCode}
                            {opt.baseUnit ? ` · ${opt.baseUnit}` : ''}
                            {` · Vốn: ${formatVnd(opt.costPrice)} đ`}
                            {opt.stockOnHand !== undefined
                              ? ` · Tồn: ${Number.isInteger(opt.stockOnHand) ? opt.stockOnHand.toLocaleString('vi-VN') : opt.stockOnHand.toFixed(3)}`
                              : ''}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span style={{ fontSize: 12.5, fontWeight: 600, color: '#0F766E' }}>
                            {formatVnd(opt.sellingPrice)} đ
                          </span>
                          {isAdded && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 2,
                                fontSize: 11,
                                fontWeight: 600,
                                color: '#0F766E',
                                backgroundColor: '#CCFBF1',
                                padding: '2px 6px',
                                borderRadius: 4,
                              }}
                            >
                              <Check size={12} /> +1
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* Bảng danh sách hàng thành phần */}
          <div style={{ overflowX: 'auto' }}>
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 13,
              }}
            >
              <thead>
                <tr
                  style={{
                    backgroundColor: '#F1F5F9',
                    color: '#0F172A',
                    borderBottom: '1px solid #E2E8F0',
                  }}
                >
                  <th style={{ padding: '10px 10px', textAlign: 'left', fontWeight: 700, fontSize: 12.5, width: 48 }}>
                    STT
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'left', fontWeight: 700, fontSize: 12.5, width: 115 }}>
                    Mã hàng
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'left', fontWeight: 700, fontSize: 12.5 }}>
                    Tên hàng thành phần
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 105 }}>
                    Số lượng
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 105 }}>
                    Giá vốn
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 118 }}>
                    Tổng giá vốn
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 105 }}>
                    Giá bán
                  </th>
                  <th style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, fontSize: 12.5, width: 118 }}>
                    Tổng giá bán
                  </th>
                  {components.length > 0 && (
                    <th style={{ padding: '10px 6px', width: 38 }} aria-label="Thao tác" />
                  )}
                </tr>
              </thead>

              <tbody>
                {components.length === 0 ? (
                  <tr>
                    <td
                      colSpan={8}
                      style={{
                        padding: '28px 16px',
                        textAlign: 'center',
                        color: '#64748B',
                        fontSize: 13.5,
                      }}
                    >
                      Chưa có hàng thành phần
                    </td>
                  </tr>
                ) : (
                  components.map((item, idx) => {
                    const qty = Number(item.quantity) || 0;
                    const cost = Number(item.costPrice) || 0;
                    const sell = Number(item.sellingPrice ?? item.sellingprice) || 0;
                    const allowDecimal = Boolean(optionById.get(item.productId)?.sellRawByWeight);
                    const displayQty =
                      item.id in qtyDrafts
                        ? qtyDrafts[item.id]
                        : item.quantity === 0
                          ? ''
                          : String(item.quantity);
                    return (
                      <tr
                        key={item.id}
                        style={{
                          borderBottom: '1px solid #F1F5F9',
                          backgroundColor: '#FFFFFF',
                        }}
                      >
                        <td style={{ padding: '9px 10px', color: '#475569' }}>{idx + 1}</td>
                        <td
                          style={{
                            padding: '9px 10px',
                            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                            fontSize: 12.5,
                            color: '#334155',
                          }}
                        >
                          {item.productCode || '—'}
                        </td>
                        <td style={{ padding: '9px 10px', fontWeight: 500, color: '#0F172A' }}>
                          {item.productName}
                        </td>
                        <td style={{ padding: '7px 10px', textAlign: 'right' }}>
                          <input
                            type="text"
                            inputMode={allowDecimal ? 'decimal' : 'numeric'}
                            disabled={disabled}
                            value={displayQty}
                            placeholder={allowDecimal ? '0,5' : '1'}
                            title={
                              allowDecimal
                                ? 'Cho phép nhập số thập phân (VD: 0,5 hoặc 0.5)'
                                : 'Chỉ nhập số nguyên (sản phẩm không bật Cho phép nhập số lượng thập phân)'
                            }
                            onChange={(e) => handleQuantityChange(item.id, e.target.value, allowDecimal)}
                            onBlur={() => handleQuantityBlur(item.id)}
                            aria-label={`Số lượng ${item.productName}`}
                            style={{
                              width: 82,
                              height: 32,
                              padding: '4px 8px',
                              borderRadius: 6,
                              border: qty <= 0 ? '1px solid #EF4444' : '1px solid #CBD5E1',
                              textAlign: 'right',
                              fontSize: 13,
                              color: '#0F172A',
                            }}
                          />
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', color: '#334155' }}>
                          {formatVnd(cost)}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: '#0F172A' }}>
                          {formatVnd(qty * cost)}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', color: '#334155' }}>
                          {formatVnd(sell)}
                        </td>
                        <td style={{ padding: '9px 10px', textAlign: 'right', fontWeight: 600, color: '#0F766E' }}>
                          {formatVnd(qty * sell)}
                        </td>
                        <td style={{ padding: '9px 6px', textAlign: 'center' }}>
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => handleRemoveComponent(item.id)}
                            title="Xóa hàng thành phần"
                            style={{
                              background: 'none',
                              border: 'none',
                              color: '#94A3B8',
                              cursor: disabled ? 'not-allowed' : 'pointer',
                              padding: 4,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                            onMouseEnter={(e) => (e.currentTarget.style.color = '#EF4444')}
                            onMouseLeave={(e) => (e.currentTarget.style.color = '#94A3B8')}
                          >
                            <Trash2 size={15} />
                          </button>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>

              {components.length > 0 && (
                <tfoot>
                  <tr
                    style={{
                      backgroundColor: '#F8FAFC',
                      borderTop: '1px solid #E2E8F0',
                    }}
                  >
                    <td colSpan={5} style={{ padding: '10px 10px', fontWeight: 700, color: '#0F172A' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
                        <span>Tổng cộng ({components.length} thành phần)</span>
                        {onApplyTotalCost && totals.totalCost > 0 && (
                          <button
                            type="button"
                            disabled={disabled}
                            onClick={() => onApplyTotalCost(Math.round(totals.totalCost))}
                            style={{
                              background: '#F0FDFA',
                              border: '1px solid #99F6E4',
                              color: '#0F766E',
                              borderRadius: 6,
                              padding: '3px 10px',
                              fontSize: 12,
                              fontWeight: 600,
                              cursor: disabled ? 'not-allowed' : 'pointer',
                            }}
                          >
                            Áp dụng tổng giá vốn
                          </button>
                        )}
                      </div>
                    </td>
                    <td style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, color: '#0F172A' }}>
                      {formatVnd(totals.totalCost)}
                    </td>
                    <td style={{ padding: '10px 10px' }} />
                    <td style={{ padding: '10px 10px', textAlign: 'right', fontWeight: 700, color: '#0F766E' }}>
                      {formatVnd(totals.totalSelling)}
                    </td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
