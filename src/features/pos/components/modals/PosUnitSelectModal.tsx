import type { FC } from 'react';
import { Package, X } from 'lucide-react';
import type { Product } from '../../types/pos.types';

export interface PosUnitOption {
  unitId?: string;
  unitName: string;
  conversionRate: number;
  price: number;
  isBaseUnit?: boolean;
}

interface PosUnitSelectModalProps {
  isOpen: boolean;
  product: Product | null;
  onClose: () => void;
  onSelectUnit: (product: Product, unit: PosUnitOption) => void;
}

const stripUnitParen = (name: string): string =>
  name.replace(/\s*\([^)]*\)\s*/g, '').trim() || name.trim();

export const getProductUnitOptions = (product: Product): PosUnitOption[] => {
  const raw = Array.isArray(product.unitPrices) ? product.unitPrices : [];
  const seen = new Set<string>();
  const result: PosUnitOption[] = [];

  for (const u of raw) {
    const name = String(u.unitName || '').trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({
      unitId: u.unitId,
      unitName: name,
      conversionRate: Number(u.conversionRate) > 0 ? Number(u.conversionRate) : 1,
      price: Number(u.price) >= 0 ? Number(u.price) : product.basePrice,
      isBaseUnit: Boolean(u.isBaseUnit) || Number(u.conversionRate) === 1,
    });
  }

  const baseName = String(product.baseUnit || '').trim();
  if (baseName && !seen.has(baseName.toLowerCase())) {
    result.unshift({
      unitId: undefined,
      unitName: baseName,
      conversionRate: 1,
      price: product.basePrice,
      isBaseUnit: true,
    });
  }

  return result;
};

export const PosUnitSelectModal: FC<PosUnitSelectModalProps> = ({
  isOpen,
  product,
  onClose,
  onSelectUnit,
}) => {
  if (!isOpen || !product) return null;

  const units = getProductUnitOptions(product);
  const cleanBaseUnit = stripUnitParen(product.baseUnit || '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pos-unit-select-modal-title"
      className="pos-modal-overlay"
      onClick={onClose}
      style={{ zIndex: 1300 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="pos-kv-clean-modal"
        style={{ maxWidth: 440 }}
      >
        {/* Header tối giản */}
        <div className="pos-kv-clean-modal-header" style={{ padding: '14px 18px 12px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
            <div className="pos-kv-search-thumb-empty" style={{ width: 38, height: 38, overflow: 'hidden' }}>
              {product.imageUrl ? (
                <img
                  src={product.imageUrl}
                  alt={product.name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <Package size={18} color="#0d7c66" />
              )}
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="pos-unit-select-modal-title"
                style={{
                  margin: 0,
                  fontSize: 14.5,
                  fontWeight: 700,
                  color: '#0f172a',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
              >
                {product.name}
              </h3>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 1, fontVariantNumeric: 'tabular-nums' }}>
                {product.sku} · Tồn: {product.quantityOnHand.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} {cleanBaseUnit}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="pos-kv-clean-modal-close"
            onClick={onClose}
            aria-label="Đóng"
          >
            <X size={17} />
          </button>
        </div>

        {/* Danh sách đơn vị gọn phẳng */}
        <div className="pos-kv-unit-modal-list">
          {units.map((u) => {
            const rate = u.conversionRate > 0 ? u.conversionRate : 1;
            const availableInUnit = Math.floor(product.quantityOnHand / rate);
            const canSell = availableInUnit >= 1;
            const displayUnit = stripUnitParen(u.unitName);

            return (
              <div
                key={u.unitId || u.unitName}
                onClick={() => {
                  if (canSell) onSelectUnit(product, u);
                }}
                role={canSell ? 'button' : undefined}
                tabIndex={canSell ? 0 : -1}
                onKeyDown={(e) => {
                  if (canSell && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectUnit(product, u);
                  }
                }}
                className={`pos-kv-unit-row ${canSell ? '' : 'is-disabled'}`}
              >
                <div className="pos-kv-unit-row-left">
                  <span className="pos-kv-unit-row-name">{displayUnit}</span>
                  <span className="pos-kv-unit-row-meta">
                    {rate > 1 ? `1 ${displayUnit} = ${rate} ${cleanBaseUnit} · ` : ''}
                    {canSell
                      ? `Tồn: ${availableInUnit.toLocaleString('vi-VN')}`
                      : `Hết hàng (cần ${rate} ${cleanBaseUnit})`}
                  </span>
                </div>

                <div className="pos-kv-unit-row-right">
                  <span className="pos-kv-unit-row-price">
                    {u.price.toLocaleString('vi-VN')} đ
                  </span>
                  <button
                    type="button"
                    disabled={!canSell}
                    className="pos-kv-unit-row-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (canSell) onSelectUnit(product, u);
                    }}
                  >
                    Chọn
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
