import { useEffect, useMemo, useState, type FC } from 'react';
import { Minus, Package, Plus, X } from 'lucide-react';
import type { Product } from '../../types/pos.types';

export interface PosUnitOption {
  unitId?: string;
  unitName: string;
  conversionRate: number;
  price: number;
  isBaseUnit?: boolean;
}

export interface PosUnitSelectBatchContext {
  batchId?: string;
  batchCode?: string;
  expiryDate?: string;
  discountPercent?: number;
  availableQty?: number;
}

export interface PosUnitQuantitySelection {
  unit: PosUnitOption;
  quantity: number;
}

interface PosUnitSelectModalProps {
  isOpen: boolean;
  product: Product | null;
  batchContext?: PosUnitSelectBatchContext | null;
  alreadyInCartBaseQty?: number;
  onClose: () => void;
  onSelectUnit: (product: Product, unit: PosUnitOption) => void;
  onSelectMultipleUnits?: (product: Product, selections: PosUnitQuantitySelection[]) => void;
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

const getUnitKey = (u: PosUnitOption): string => u.unitId || u.unitName;

export const PosUnitSelectModal: FC<PosUnitSelectModalProps> = ({
  isOpen,
  product,
  batchContext,
  alreadyInCartBaseQty = 0,
  onClose,
  onSelectUnit,
  onSelectMultipleUnits,
}) => {
  const [quantities, setQuantities] = useState<Record<string, number>>({});

  useEffect(() => {
    setQuantities({});
  }, [isOpen, product?.id, batchContext?.batchId]);

  const units = useMemo(() => (product ? getProductUnitOptions(product) : []), [product]);

  if (!isOpen || !product) return null;

  const cleanBaseUnit = stripUnitParen(product.baseUnit || '');
  const hasBatch = Boolean(batchContext?.batchCode);
  const rawAvailableBase =
    batchContext?.availableQty != null ? Math.max(0, batchContext.availableQty) : Math.max(0, product.quantityOnHand);
  const inCartBase = Math.max(0, alreadyInCartBaseQty);
  const remainingBase = Math.max(0, rawAvailableBase - inCartBase);
  const batchDiscountPercent = Math.max(0, Number(batchContext?.discountPercent) || 0);

  const selections: PosUnitQuantitySelection[] = units
    .map((unit) => ({ unit, quantity: Math.max(0, Math.floor(quantities[getUnitKey(unit)] || 0)) }))
    .filter((entry) => entry.quantity > 0);

  const totalRequestedBase = selections.reduce(
    (sum, entry) => sum + entry.quantity * (entry.unit.conversionRate > 0 ? entry.unit.conversionRate : 1),
    0
  );
  const hasMultiSelection = selections.length > 0;
  const exceedsRemaining = totalRequestedBase > remainingBase + 1e-6;

  const setUnitQty = (unitKey: string, nextQty: number) => {
    const safe = Number.isFinite(nextQty) ? Math.min(999, Math.max(0, Math.floor(nextQty))) : 0;
    setQuantities((prev) => ({ ...prev, [unitKey]: safe }));
  };

  const handleConfirmMultiple = () => {
    if (!hasMultiSelection || exceedsRemaining) return;
    if (onSelectMultipleUnits) {
      onSelectMultipleUnits(product, selections);
    } else {
      selections.forEach(({ unit }) => onSelectUnit(product, unit));
    }
  };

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
        style={{ maxWidth: 520 }}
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
              <div
                style={{
                  fontSize: 12,
                  color: '#64748b',
                  marginTop: 2,
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  gap: 6,
                  fontVariantNumeric: 'tabular-nums',
                }}
              >
                <span>{product.sku}</span>
                <span>·</span>
                <span>
                  {hasBatch ? 'Tồn lô còn' : 'Tồn khả dụng'}:{' '}
                  <b style={{ color: remainingBase > 0 ? '#0f172a' : '#dc2626' }}>
                    {remainingBase.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} {cleanBaseUnit}
                  </b>
                  {inCartBase > 0 ? ` (đã lấy ${inCartBase.toLocaleString('vi-VN')})` : ''}
                </span>
              </div>
              {hasBatch && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4, flexWrap: 'wrap' }}>
                  <span className="pos-kv-batch-chip">
                    {batchContext?.batchCode}
                    {batchContext?.expiryDate
                      ? ` - ${new Date(batchContext.expiryDate).toLocaleDateString('vi-VN')}`
                      : ''}
                  </span>
                  {batchDiscountPercent > 0 && (
                    <span className="pos-kv-fefo-tag">-{batchDiscountPercent}%</span>
                  )}
                </div>
              )}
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

        {/* Gợi ý mua kết hợp nhiều ĐVT cùng lúc */}
        {onSelectMultipleUnits && (
          <div style={{ padding: '6px 18px 0', fontSize: 11.5, color: '#64748b' }}>
            Bấm <b>Chọn</b> để thêm nhanh 1 đơn vị, hoặc nhập số lượng từng đơn vị để mua kết hợp (VD: 1 Thùng + 3 Hộp).
          </div>
        )}

        {/* Danh sách đơn vị gọn phẳng */}
        <div className="pos-kv-unit-modal-list">
          {units.map((u) => {
            const unitKey = getUnitKey(u);
            const rate = u.conversionRate > 0 ? u.conversionRate : 1;
            const currentQty = quantities[unitKey] || 0;
            const otherRequestedBase = Math.max(0, totalRequestedBase - currentQty * rate);
            const maxForThisUnit = Math.max(0, Math.floor((remainingBase - otherRequestedBase + 1e-6) / rate));
            const availableInUnit = Math.floor((remainingBase + 1e-6) / rate);
            const canSell = availableInUnit >= 1;
            const displayUnit = stripUnitParen(u.unitName);
            const discountedPrice =
              batchDiscountPercent > 0 ? Math.round(u.price * (1 - batchDiscountPercent / 100)) : u.price;

            return (
              <div
                key={unitKey}
                onClick={() => {
                  if (canSell && !hasMultiSelection) onSelectUnit(product, u);
                }}
                role={canSell && !hasMultiSelection ? 'button' : undefined}
                tabIndex={canSell && !hasMultiSelection ? 0 : -1}
                onKeyDown={(e) => {
                  if (canSell && !hasMultiSelection && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    onSelectUnit(product, u);
                  }
                }}
                className={`pos-kv-unit-row ${canSell ? '' : 'is-disabled'} ${currentQty > 0 ? 'is-selected' : ''}`}
              >
                <div className="pos-kv-unit-row-left">
                  <span className="pos-kv-unit-row-name">{displayUnit}</span>
                  <span className="pos-kv-unit-row-meta">
                    {rate > 1 ? `1 ${displayUnit} = ${rate} ${cleanBaseUnit} · ` : ''}
                    {canSell
                      ? `Tồn: ${availableInUnit.toLocaleString('vi-VN')}`
                      : `Không đủ tồn (cần ${rate} ${cleanBaseUnit})`}
                  </span>
                </div>

                <div className="pos-kv-unit-row-right">
                  <div style={{ textAlign: 'right' }}>
                    {batchDiscountPercent > 0 && discountedPrice < u.price ? (
                      <>
                        <div style={{ fontSize: 11, color: '#94a3b8', textDecoration: 'line-through', lineHeight: 1.1 }}>
                          {u.price.toLocaleString('vi-VN')} đ
                        </div>
                        <span className="pos-kv-unit-row-price">{discountedPrice.toLocaleString('vi-VN')} đ</span>
                      </>
                    ) : (
                      <span className="pos-kv-unit-row-price">{u.price.toLocaleString('vi-VN')} đ</span>
                    )}
                  </div>

                  {onSelectMultipleUnits && (
                    <div
                      className="pos-kv-unit-stepper"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="pos-kv-unit-stepper-btn"
                        disabled={!canSell || currentQty <= 0}
                        onClick={() => setUnitQty(unitKey, currentQty - 1)}
                        aria-label={`Giảm số lượng ${displayUnit}`}
                      >
                        <Minus size={12} />
                      </button>
                      <input
                        type="number"
                        min={0}
                        max={maxForThisUnit}
                        step={1}
                        disabled={!canSell}
                        value={currentQty}
                        aria-label={`Số lượng ${displayUnit}`}
                        onChange={(e) => setUnitQty(unitKey, Number(e.target.value))}
                        className="pos-kv-unit-stepper-input"
                      />
                      <button
                        type="button"
                        className="pos-kv-unit-stepper-btn"
                        disabled={!canSell || currentQty >= maxForThisUnit}
                        onClick={() => setUnitQty(unitKey, currentQty + 1)}
                        aria-label={`Tăng số lượng ${displayUnit}`}
                      >
                        <Plus size={12} />
                      </button>
                    </div>
                  )}

                  {!hasMultiSelection && (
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
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Footer xác nhận khi chọn kết hợp số lượng nhiều đơn vị */}
        {onSelectMultipleUnits && hasMultiSelection && (
          <div className="pos-kv-unit-modal-footer">
            <div style={{ fontSize: 12, color: exceedsRemaining ? '#dc2626' : '#334155', fontVariantNumeric: 'tabular-nums' }}>
              <div>
                Đã chọn:{' '}
                <b>
                  {selections
                    .map((s) => `${s.quantity} ${stripUnitParen(s.unit.unitName)}`)
                    .join(' + ')}
                </b>
              </div>
              <div style={{ fontSize: 11.5, color: exceedsRemaining ? '#dc2626' : '#64748b', marginTop: 2 }}>
                Tổng quy đổi: <b>{totalRequestedBase.toLocaleString('vi-VN')}</b> /{' '}
                {remainingBase.toLocaleString('vi-VN')} {cleanBaseUnit}
                {exceedsRemaining ? ' (Vượt tồn khả dụng)' : ''}
              </div>
            </div>
            <button
              type="button"
              className="pos-kv-unit-row-btn"
              style={{ height: 34, padding: '0 16px' }}
              disabled={exceedsRemaining}
              onClick={handleConfirmMultiple}
            >
              Thêm vào đơn
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
