import { describe, expect, it } from 'vitest';
import { getCartStockViolations } from '../components/PosCartTable';
import { resolveBankDisplayName } from '../../../utils/vietQrHelper';
import type { CartItem, Product } from '../types/pos.types';

const makeProduct = (overrides: Partial<Product> = {}): Product => ({
  id: 'prod-1',
  sku: 'COCA01',
  barcode: '8930001',
  name: 'Coca Cola Lon',
  category: 'Nước giải khát',
  baseUnit: 'Lon',
  basePrice: 10000,
  costPrice: 8000,
  quantityOnHand: 10,
  unitPrices: [
    { unitId: 'u-lon', unitName: 'Lon', price: 10000, conversionRate: 1 },
    { unitId: 'u-thung', unitName: 'Thùng', price: 220000, conversionRate: 24 },
  ],
  ...overrides,
});

const makeCartItem = (overrides: Partial<CartItem> = {}): CartItem => {
  const product = overrides.product ?? makeProduct();
  return {
    id: overrides.id ?? product.id,
    product,
    unit: 'Lon',
    unitId: 'u-lon',
    quantity: 1,
    unitPrice: 10000,
    discountPerItem: 0,
    discountType: 'vnd',
    actualPrice: 10000,
    totalAmount: 10000,
    ...overrides,
  };
};

describe('POS Cart Real-Time Stock Validation & Bank Display Name', () => {
  it('flags violation immediately when quantity exceeds product stock', () => {
    const item = makeCartItem({ quantity: 12 });
    const violations = getCartStockViolations([item]);
    expect(violations[item.id]).toBeDefined();
    expect(violations[item.id].maxUnitsForLine).toBe(10);
    expect(violations[item.id].message).toContain('Không đủ tồn kho');
  });

  it('flags violation when switching to a larger conversion unit (Thùng x24 > 10 Lon)', () => {
    const item = makeCartItem({ unit: 'Thùng', unitId: 'u-thung', quantity: 1 });
    const violations = getCartStockViolations([item]);
    expect(violations[item.id]).toBeDefined();
    expect(violations[item.id].maxUnitsForLine).toBe(0);
  });

  it('aggregates multiple lines of the same product and flags over-allocation', () => {
    const product = makeProduct({ quantityOnHand: 10 });
    const line1 = makeCartItem({ id: 'line-1', product, quantity: 6 });
    const line2 = makeCartItem({ id: 'line-2', product, batchId: 'b-1', availableQty: 8, quantity: 5 });
    const violations = getCartStockViolations([line1, line2]);
    expect(violations['line-1']).toBeDefined();
    expect(violations['line-2']).toBeDefined();
    expect(violations['line-2'].maxUnitsForLine).toBe(4);
  });

  it('passes with no violations when quantity is within stock', () => {
    const item = makeCartItem({ quantity: 10 });
    expect(Object.keys(getCartStockViolations([item]))).toHaveLength(0);
  });

  it('resolves readable bank display names instead of raw bank codes', () => {
    expect(resolveBankDisplayName('TPB', 'TPB')).toBe('TPBank');
    expect(resolveBankDisplayName('TPB', null)).toBe('TPBank');
    expect(resolveBankDisplayName('MB', '')).toBe('MBBank');
    expect(resolveBankDisplayName('CTG', 'CTG')).toBe('VietinBank');
    expect(resolveBankDisplayName('VCB', 'Vietcombank')).toBe('Vietcombank');
  });
});
