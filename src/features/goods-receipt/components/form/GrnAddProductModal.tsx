import { useEffect, useMemo, useState } from 'react';
import type { FC } from 'react';
import { Check, Package, Plus, Search, X } from 'lucide-react';
import { productApi } from '../../../product/api/productApi';

export interface GrnSelectableProductUnit {
  id?: string;
  unitName: string;
  conversionRate: number;
  price?: number;
  barcode?: string | null;
  isBaseUnit?: boolean;
}

export interface GrnSelectableProduct {
  id: string;
  productCode?: string | null;
  name: string;
  barcode?: string | null;
  categoryName?: string | null;
  baseUnit?: string | null;
  costPrice?: number | null;
  sellingPrice?: number | null;
  unitPrices?: GrnSelectableProductUnit[];
}

export interface GrnProductUnitChoice {
  unitName: string;
  conversionRate: number;
  costPrice: number;
  barcode?: string | null;
  isBaseUnit: boolean;
}

export const getSelectableProductUnits = (prod: GrnSelectableProduct): GrnProductUnitChoice[] => {
  const baseName = (prod.baseUnit || 'Cái').trim() || 'Cái';
  const baseCost = Math.round(Number(prod.costPrice ?? prod.sellingPrice ?? 0));
  const seen = new Set<string>([baseName.toLowerCase()]);
  const result: GrnProductUnitChoice[] = [
    {
      unitName: baseName,
      conversionRate: 1,
      costPrice: baseCost,
      barcode: prod.barcode,
      isBaseUnit: true,
    },
  ];
  const extras = [...(prod.unitPrices || [])]
    .filter((u) => Boolean(u.unitName && u.unitName.trim()))
    .sort((a, b) => (Number(a.conversionRate) || 1) - (Number(b.conversionRate) || 1));

  for (const u of extras) {
    const name = u.unitName.trim();
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    const rate = Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1;
    result.push({
      unitName: name,
      conversionRate: rate,
      costPrice: Math.round(baseCost * rate),
      barcode: u.barcode,
      isBaseUnit: false,
    });
  }
  return result;
};

interface GrnAddProductModalProps {
  isOpen: boolean;
  existingProductIds: string[];
  onClose: () => void;
  onSelectProduct: (product: GrnSelectableProduct) => void;
}

const formatMoney = (val: number) =>
  new Intl.NumberFormat('vi-VN').format(Math.round(val || 0)) + ' đ';

export const GrnAddProductModal: FC<GrnAddProductModalProps> = ({
  isOpen,
  existingProductIds,
  onClose,
  onSelectProduct,
}) => {
  const [products, setProducts] = useState<GrnSelectableProduct[]>([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    void productApi
      .getProductsPaged({ pageIndex: 1, pageSize: 100 })
      .then((res) => {
        if (active) setProducts(res.items || []);
      })
      .catch(() => {
        if (active) setProducts([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter((p) => {
      const hay = `${p.name || ''} ${p.productCode || ''} ${p.barcode || ''} ${p.categoryName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [products, search]);

  if (!isOpen) return null;

  const existingSet = new Set(existingProductIds);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Thêm sản phẩm vào phiếu nhập hàng"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1200,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '80vh',
          backgroundColor: '#ffffff',
          borderRadius: 10,
          border: '1px solid #dbe9fe',
          boxShadow: '0 20px 50px rgba(0, 30, 90, 0.16)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          fontFamily: "'Be Vietnam Pro', -apple-system, sans-serif",
        }}
      >
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid #edf2f9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            backgroundColor: '#f7faff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Package size={18} color="#0066FF" strokeWidth={1.9} />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Thêm sản phẩm mới vào phiếu nhập
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            style={{
              width: 32,
              height: 32,
              borderRadius: 6,
              border: '1px solid #dbe9fe',
              backgroundColor: '#ffffff',
              color: '#475569',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} strokeWidth={2} />
          </button>
        </div>

        <div style={{ padding: '12px 20px', borderBottom: '1px solid #edf2f9' }}>
          <div style={{ position: 'relative' }}>
            <Search
              size={15}
              color="#64748b"
              style={{
                position: 'absolute',
                left: 14,
                top: '50%',
                transform: 'translateY(-50%)',
              }}
            />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên sản phẩm, mã SKU hoặc mã vạch..."
              autoFocus
              style={{
                width: '100%',
                height: 38,
                paddingLeft: 38,
                paddingRight: 14,
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                fontSize: 13,
                color: '#0f172a',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: '10px 20px' }}>
          {loading ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              Đang tải danh mục sản phẩm...
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 32, textAlign: 'center', color: '#64748b', fontSize: 13 }}>
              Không tìm thấy sản phẩm phù hợp.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filtered.map((prod) => {
                const added = existingSet.has(prod.id);
                const cost = Number(prod.costPrice ?? prod.sellingPrice ?? 0);
                return (
                  <div
                    key={prod.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '10px 14px',
                      borderRadius: 14,
                      border: '1px solid #edf2f9',
                      backgroundColor: added ? '#f7faff' : '#ffffff',
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div
                        style={{
                          fontSize: 13,
                          fontWeight: 700,
                          color: '#0f172a',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {prod.name}
                      </div>
                      <div
                        style={{
                          marginTop: 2,
                          fontSize: 11.5,
                          color: '#64748b',
                          fontFamily: "'JetBrains Mono', Consolas, monospace",
                        }}
                      >
                        {prod.productCode} · ĐVT: {prod.baseUnit || 'Cái'} · Giá vốn:{' '}
                        {formatMoney(cost)}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onSelectProduct(prod)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '6px 14px',
                        borderRadius: 6,
                        border: added ? '1px solid #dbe9fe' : '1px solid #0066FF',
                        backgroundColor: added ? '#f0f6ff' : '#0066FF',
                        color: added ? '#0066FF' : '#ffffff',
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: 'pointer',
                        whiteSpace: 'nowrap',
                        flexShrink: 0,
                      }}
                    >
                      {added ? <Check size={13} strokeWidth={2.2} /> : <Plus size={13} strokeWidth={2.2} />}
                      <span>{added ? 'Thêm +1' : 'Thêm'}</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #edf2f9',
            display: 'flex',
            justifyContent: 'flex-end',
            backgroundColor: '#f7faff',
          }}
        >
          <button
            type="button"
            onClick={onClose}
            style={{
              padding: '7px 18px',
              borderRadius: 6,
              border: '1px solid #cbd5e1',
              backgroundColor: '#ffffff',
              color: '#334155',
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            Đóng
          </button>
        </div>
      </div>
    </div>
  );
};
