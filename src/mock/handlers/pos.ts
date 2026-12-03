import { register } from '../router';
import { fail, find, list, ok, paginate, registerSeed, saveDb } from '../db';
import { DEMO_TENANT_ID, dateOnlyFromNow } from '../seed/core';
import { seedPos } from '../seed/pos';

registerSeed(seedPos);

function getQueryParam(queryObject: Record<string, any>, ...keys: string[]): any {
  for (const key of keys) {
    if (queryObject[key] !== undefined && queryObject[key] !== null && queryObject[key] !== '') {
      return queryObject[key];
    }
    const lowerKey = key.toLowerCase();
    for (const [qk, qv] of Object.entries(queryObject)) {
      if (qk.toLowerCase() === lowerKey && qv !== undefined && qv !== null && qv !== '') {
        return qv;
      }
    }
  }
  return undefined;
}

function getHeader(headers: Record<string, any>, name: string): string | undefined {
  if (!headers) return undefined;
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target && v !== undefined && v !== null) {
      return String(v);
    }
  }
  return undefined;
}

function getCurrentDemoUser() {
  try {
    const userId = localStorage.getItem('mtgrms_demo_session');
    if (userId) {
      const u = find<any>('users', userId);
      if (u) return u;
    }
    const rawUser = localStorage.getItem('auth_user');
    if (rawUser) {
      return JSON.parse(rawUser);
    }
  } catch {
    // ignore
  }
  return list<any>('users')[0] || {
    id: 'a1000000-0000-4000-8000-000000000001',
    fullName: 'Trần Minh Chủ Tiệm',
    roleName: 'STORE_OWNER',
    tenantId: DEMO_TENANT_ID,
    branchId: 'b1000000-0000-4000-8000-000000000001',
  };
}

function newId(prefix: string): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function computeDaysLeft(expiryDate?: string | null): number | null {
  if (!expiryDate) return null;
  const exp = new Date(expiryDate);
  if (Number.isNaN(exp.getTime())) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  exp.setHours(0, 0, 0, 0);
  return Math.round((exp.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

function getBatchStatus(daysLeft: number | null): {
  status: string;
  fefoDiscountPercent: number;
  isFefoDiscountActive: boolean;
} {
  if (daysLeft === null) {
    return { status: 'NoExpiry', fefoDiscountPercent: 0, isFefoDiscountActive: false };
  }
  if (daysLeft < 0) {
    return { status: 'Expired', fefoDiscountPercent: 0, isFefoDiscountActive: false };
  }
  if (daysLeft <= 7) {
    return { status: 'Critical', fefoDiscountPercent: 20, isFefoDiscountActive: true };
  }
  if (daysLeft <= 15) {
    return { status: 'Warning', fefoDiscountPercent: 10, isFefoDiscountActive: true };
  }
  return { status: 'Normal', fefoDiscountPercent: 0, isFefoDiscountActive: false };
}

function getProductBranchStock(product: any, branchId: string): number {
  const batches = list<any>('batches').filter(
    (b) => b.productId === product.id && b.branchId === branchId
  );
  if (batches.length > 0) {
    return batches.reduce((sum, b) => {
      const daysLeft = computeDaysLeft(b.expiryDate);
      if (daysLeft !== null && daysLeft < 0) return sum;
      return sum + Math.max(0, Number(b.remainingQuantity ?? b.quantity ?? 0));
    }, 0);
  }
  const bs = Array.isArray(product.branchStocks)
    ? product.branchStocks.find((s: any) => s.branchId === branchId)
    : undefined;
  if (bs) {
    return Math.max(0, Number(bs.available ?? bs.quantity ?? 0));
  }
  return Math.max(0, Number(product.stockQuantity ?? product.quantityOnHand ?? 0));
}

function syncProductBranchStockTotals(productId: string, branchId: string) {
  const products = list<any>('products');
  const product = products.find((p) => p.id === productId);
  if (!product) return;

  const batches = list<any>('batches').filter(
    (b) => b.productId === productId && b.branchId === branchId
  );
  if (batches.length > 0) {
    const total = batches.reduce(
      (sum, b) => sum + Math.max(0, Number(b.remainingQuantity ?? b.quantity ?? 0)),
      0
    );
    if (Array.isArray(product.branchStocks)) {
      const entry = product.branchStocks.find((s: any) => s.branchId === branchId);
      if (entry) {
        entry.quantity = total;
        entry.available = total;
      } else {
        const branch = find<any>('branches', branchId);
        product.branchStocks.push({
          branchId,
          branchName: branch?.name || branchId,
          quantity: total,
          available: total,
        });
      }
    }
    if (branchId === 'b1000000-0000-4000-8000-000000000001' || !product.branchStocks?.length) {
      product.stockQuantity = total;
      product.quantityOnHand = total;
      product.availableQuantity = total;
    }
  }
}

function resolveUnitConversionRate(product: any, unitId?: string, unitName?: string): number {
  if (!product) return 1;
  const units = Array.isArray(product.units) ? product.units : [];
  if (unitName && unitName.trim().toLowerCase() === String(product.baseUnit || '').trim().toLowerCase()) {
    return 1;
  }
  for (const u of units) {
    if (unitId && (u.id === unitId || u.unitId === unitId)) {
      return Number(u.conversionFactor ?? u.conversionRate ?? 1) || 1;
    }
    if (unitName && String(u.unitName || '').trim().toLowerCase() === unitName.trim().toLowerCase()) {
      return Number(u.conversionFactor ?? u.conversionRate ?? 1) || 1;
    }
  }
  return 1;
}

function allocateStockFefo(
  productId: string,
  branchId: string,
  qtyBase: number,
  preferredBatchId?: string | null
): Array<{ branchStockId: string; batchCode: string; quantityBase: number; returnedBase: number; costPerBase: number }> {
  const product = find<any>('products', productId);
  const costPerBase = Number(product?.costPrice ?? 0);
  const allBatches = list<any>('batches').filter(
    (b) => b.productId === productId && b.branchId === branchId
  );

  // Sort FEFO ascending by expiryDate
  const sorted = [...allBatches].sort((a, b) => {
    if (preferredBatchId) {
      if (a.id === preferredBatchId || a.batchCode === preferredBatchId) return -1;
      if (b.id === preferredBatchId || b.batchCode === preferredBatchId) return 1;
    }
    const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
    const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
    return ta - tb;
  });

  const allocations: Array<{
    branchStockId: string;
    batchCode: string;
    quantityBase: number;
    returnedBase: number;
    costPerBase: number;
  }> = [];

  let remaining = qtyBase;
  for (const batch of sorted) {
    if (remaining <= 0) break;
    const daysLeft = computeDaysLeft(batch.expiryDate);
    if (daysLeft !== null && daysLeft < 0) continue;
    const avail = Math.max(0, Number(batch.remainingQuantity ?? batch.quantity ?? 0));
    if (avail <= 0) continue;
    const take = Math.min(avail, remaining);
    batch.remainingQuantity = Math.max(0, avail - take);
    batch.quantity = batch.remainingQuantity;
    remaining -= take;
    allocations.push({
      branchStockId: batch.id,
      batchCode: batch.batchCode || batch.batchNumber || batch.id,
      quantityBase: take,
      returnedBase: 0,
      costPerBase: Number(batch.costPrice ?? costPerBase),
    });
  }

  // Fallback: deduct from product.branchStocks if batches weren't sufficient
  if (remaining > 0 && product && Array.isArray(product.branchStocks)) {
    const bs = product.branchStocks.find((s: any) => s.branchId === branchId);
    if (bs) {
      bs.quantity = Math.max(0, Number(bs.quantity ?? 0) - remaining);
      bs.available = Math.max(0, Number(bs.available ?? bs.quantity ?? 0) - remaining);
    }
  }

  syncProductBranchStockTotals(productId, branchId);
  return allocations;
}

function restoreStockFromOrder(order: any) {
  const branchId = order.branchId;
  for (const item of order.items || []) {
    if (item.packageId) {
      const pkg = find<any>('pos_packages', item.packageId);
      if (pkg) {
        pkg.status = 'AVAILABLE';
        pkg.soldAt = null;
      }
    }
    const allocations = Array.isArray(item.stockAllocations) ? item.stockAllocations : [];
    if (allocations.length > 0) {
      for (const alloc of allocations) {
        const toRestore = Math.max(0, Number(alloc.quantityBase || 0) - Number(alloc.returnedBase || 0));
        if (toRestore <= 0) continue;
        const batch = find<any>('batches', alloc.branchStockId);
        if (batch) {
          batch.remainingQuantity = Number(batch.remainingQuantity ?? batch.quantity ?? 0) + toRestore;
          batch.quantity = batch.remainingQuantity;
        }
      }
      syncProductBranchStockTotals(item.productId, branchId);
    } else {
      const product = find<any>('products', item.productId);
      const rate = Number(item.conversionRate || 1) || 1;
      const restoreQty = Number(item.quantity || 0) * rate;
      const batch = list<any>('batches').find(
        (b) => b.productId === item.productId && b.branchId === branchId
      );
      if (batch) {
        batch.remainingQuantity = Number(batch.remainingQuantity ?? batch.quantity ?? 0) + restoreQty;
        batch.quantity = batch.remainingQuantity;
        syncProductBranchStockTotals(item.productId, branchId);
      } else if (product && Array.isArray(product.branchStocks)) {
        const bs = product.branchStocks.find((s: any) => s.branchId === branchId);
        if (bs) {
          bs.quantity = Number(bs.quantity ?? 0) + restoreQty;
          bs.available = Number(bs.available ?? 0) + restoreQty;
        }
      }
    }
  }
}

function buildOrderCode(prefix = 'HD'): string {
  const d = new Date();
  const ymd = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const seq = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}${ymd}-${seq}`;
}

function maskApiKey(rawKey?: string): string {
  if (!rawKey) return '';
  const trimmed = rawKey.trim();
  if (trimmed.length <= 8) return '••••••••';
  const prefix = trimmed.startsWith('sepay_apikey_') ? 'sepay_apikey_' : trimmed.slice(0, 6);
  const tail = trimmed.slice(-4);
  return `${prefix}••••••••••••${tail}`;
}

function getOrCreatePaymentConfig(tenantId?: string) {
  const configs = list<any>('pos_payment_configs');
  let cfg = configs.find((c) => !tenantId || c.tenantId === tenantId) || configs[0];
  if (!cfg) {
    cfg = {
      id: 'pay-cfg-01',
      tenantId: tenantId || DEMO_TENANT_ID,
      tenantPrefix: 'MT01',
      bankCode: 'MB',
      bankName: 'MBBank - Ngân hàng TMCP Quân Đội',
      bankAccountNumber: '0902000002',
      bankAccountName: 'TRAN MINH CHU TIEM',
      sepayApiKey: 'sepay_apikey_mtmart_demo_secret_8899',
      sepayApiKeyMasked: 'sepay_apikey_••••••••••••8899',
      hasApiKey: true,
      isEncryptedAtRest: true,
      webhookUrl: 'https://api.mtgrms.vn/api/webhooks/sepay',
      isActive: true,
      paymentAccounts: [],
      linkedAccounts: [],
    };
    configs.push(cfg);
    saveDb();
  }
  return cfg;
}

function getOrderPaymentBreakdown(order: any): { cash: number; bank: number; credit: number } {
  const splits = Array.isArray(order?.paymentSplits) ? order.paymentSplits : [];
  if (order?.paymentMethod === 'MIXED' && splits.length > 0) {
    let cash = 0;
    let bank = 0;
    let credit = 0;
    for (const sp of splits) {
      const m = String(sp?.method || '').toUpperCase();
      const amt = Math.max(0, Number(sp?.amount || 0));
      if (m === 'CASH') cash += amt;
      else if (m === 'BANK' || m === 'VIETQR') bank += amt;
      else if (m === 'CREDIT' || m === 'DEBT') credit += amt;
    }
    return { cash, bank, credit };
  }
  const pm = String(order?.paymentMethod || 'CASH').toUpperCase();
  const amt = Math.max(0, Number(order?.finalAmount || 0));
  if (pm === 'BANK' || pm === 'VIETQR') return { cash: 0, bank: amt, credit: 0 };
  if (pm === 'CREDIT' || pm === 'DEBT') {
    const dep = Math.max(0, Number(order?.depositAmount || 0));
    return { cash: dep, bank: 0, credit: Math.max(0, amt - dep) };
  }
  return { cash: amt, bank: 0, credit: 0 };
}

function applyPaidEffectsToOrderAndShift(order: any) {
  if (order._paidEffectsApplied) return;
  order._paidEffectsApplied = true;

  const breakdown = getOrderPaymentBreakdown(order);
  const paidUpfront = breakdown.cash + breakdown.bank;

  if (order.customerId) {
    const cust = find<any>('customers', order.customerId);
    if (cust) {
      cust.totalOrders = Number(cust.totalOrders || 0) + 1;
      cust.totalSpent = Number(cust.totalSpent || 0) + Number(order.finalAmount || 0);
      if (breakdown.credit > 0) {
        cust.currentDebt = Number(cust.currentDebt || 0) + breakdown.credit;
        cust.debtAmount = cust.currentDebt;
        cust.debtCount = Number(cust.debtCount || 0) + 1;
        cust.totalDebtPurchased = Number(cust.totalDebtPurchased || 0) + breakdown.credit;
      }
      if (paidUpfront > 0) {
        const redeemed = Number(order.pointsRedeemed || 0);
        const earned = Math.floor(paidUpfront / 10000);
        cust.loyaltyPoints = Math.max(0, Number(cust.loyaltyPoints || 0) - redeemed + earned);
      }
    }
  }

  if (order.shiftId) {
    const shift = find<any>('pos_shifts', order.shiftId);
    if (shift) {
      shift.totalOrdersCount = Number(shift.totalOrdersCount || 0) + 1;
      if (breakdown.cash > 0) {
        shift.totalCashSales = Number(shift.totalCashSales || 0) + breakdown.cash;
        shift.expectedCash = Number(shift.expectedCash || 0) + breakdown.cash;
      }
      if (breakdown.bank > 0) {
        shift.totalBankRevenue = Number(shift.totalBankRevenue || 0) + breakdown.bank;
      }
    }
  }
}

// ============================================================================
// 1. INVENTORY & BATCHES & BRANCH PRODUCTS & PACKAGES
// ============================================================================

register('GET', '/inventory', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'BranchId', 'branchId');
  const keyword = String(getQueryParam(queryObject, 'Keyword', 'keyword', 'search') || '')
    .trim()
    .toLowerCase();
  const pageIndex = Math.max(1, Number(getQueryParam(queryObject, 'PageIndex', 'pageIndex', 'page')) || 1);
  const pageSize = Math.max(1, Number(getQueryParam(queryObject, 'PageSize', 'pageSize')) || 100);

  const products = list<any>('products');
  const branches = list<any>('branches');
  const allBatches = list<any>('batches');

  const targetBranches = branchId
    ? branches.filter((b) => b.id === branchId)
    : branches.filter((b) => !b.isWarehouse);

  const items: any[] = [];
  for (const p of products) {
    if (keyword) {
      const hay = `${p.name} ${p.sku} ${p.barcode}`.toLowerCase();
      if (!hay.includes(keyword)) continue;
    }

    const effectiveBranch = targetBranches[0] || branches[0];
    const bId = branchId || effectiveBranch?.id || 'b1000000-0000-4000-8000-000000000001';
    const bName = effectiveBranch?.name || 'Chi nhánh Quận 1 (Trung tâm)';

    const prodBatches = allBatches
      .filter((b) => b.productId === p.id && (!branchId || b.branchId === branchId))
      .map((b) => {
        const daysLeft = computeDaysLeft(b.expiryDate);
        const st = getBatchStatus(daysLeft);
        const qtyOnHand = Math.max(0, Number(b.remainingQuantity ?? b.quantity ?? 0));
        return {
          batchId: b.id,
          batchCode: b.batchCode || b.batchNumber,
          mfgDate: b.manufacturingDate || null,
          expiryDate: b.expiryDate || null,
          daysLeft,
          quantityOnHand: qtyOnHand,
          reservedQty: 0,
          availableQty: qtyOnHand,
          status: st.status,
          fefoDiscountPercent: st.fefoDiscountPercent,
          isFefoDiscountActive: st.isFefoDiscountActive,
        };
      })
      .sort((a, b) => {
        const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        return ta - tb;
      });

    const physicalQty = prodBatches.length
      ? prodBatches.reduce((sum, b) => sum + b.quantityOnHand, 0)
      : getProductBranchStock(p, bId);
    const expiredQty = prodBatches
      .filter((b) => b.daysLeft !== null && b.daysLeft < 0)
      .reduce((sum, b) => sum + b.quantityOnHand, 0);
    const availableQty = Math.max(0, physicalQty - expiredQty);
    const minStock = Number(p.minStockThreshold ?? 15);
    const avgCost = Number(p.costPrice ?? 0);

    items.push({
      productId: p.id,
      sku: p.sku,
      barcode: p.barcode,
      productName: p.name,
      categoryName: p.categoryName || 'Chưa phân loại',
      branchId: bId,
      branchName: bName,
      unit: p.baseUnit,
      physicalQty,
      availableQty,
      pendingReturnQty: 0,
      expiredQty,
      damagedQty: 0,
      minStock,
      avgCost,
      totalValue: physicalQty * avgCost,
      status: availableQty === 0 ? 'OUT_OF_STOCK' : availableQty <= minStock ? 'LOW_STOCK' : 'IN_STOCK',
      batches: prodBatches,
    });
  }

  const paged = paginate(items, pageIndex, pageSize);
  const kpiSummary = {
    totalSkus: items.length,
    totalValue: items.reduce((s, it) => s + it.totalValue, 0),
    lowStockCount: items.filter((it) => it.availableQty > 0 && it.availableQty <= it.minStock).length,
    outOfStockCount: items.filter((it) => it.availableQty <= 0).length,
    expiryWarningCount: items.filter((it) =>
      it.batches.some((b: any) => b.daysLeft !== null && b.daysLeft >= 0 && b.daysLeft <= 15)
    ).length,
  };

  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
    kpiSummary,
  });
});

register('GET', '/inventory/:productId/batches', ({ params, queryObject }) => {
  const { productId } = params;
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const product = find<any>('products', productId);

  let batches = list<any>('batches').filter(
    (b) => b.productId === productId && (!branchId || b.branchId === branchId)
  );

  // If branch has no dedicated batch record yet, synthesize from product.branchStocks
  if (batches.length === 0 && product && branchId) {
    const qty = getProductBranchStock(product, branchId);
    if (qty > 0) {
      batches = [
        {
          id: `batch-${product.sku}-${branchId}`,
          batchCode: product.batchCode || `LOT-${product.sku}`,
          manufacturingDate: dateOnlyFromNow(-30),
          expiryDate: product.expiryDate || dateOnlyFromNow(90),
          remainingQuantity: qty,
          quantity: qty,
        },
      ];
    }
  }

  const mapped = batches
    .map((b) => {
      const daysLeft = computeDaysLeft(b.expiryDate);
      const st = getBatchStatus(daysLeft);
      const qty = Math.max(0, Number(b.remainingQuantity ?? b.quantity ?? 0));
      return {
        batchId: b.id,
        batchCode: b.batchCode || b.batchNumber || b.id,
        mfgDate: b.manufacturingDate || null,
        expiryDate: b.expiryDate || null,
        daysLeft,
        quantityOnHand: qty,
        reservedQty: 0,
        availableQty: qty,
        status: st.status,
        fefoDiscountPercent: st.fefoDiscountPercent,
        isFefoDiscountActive: st.isFefoDiscountActive,
      };
    })
    .sort((a, b) => {
      const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
      const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
      return ta - tb;
    });

  return ok(mapped);
});

register('GET', '/batches', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const page = Math.max(1, Number(getQueryParam(queryObject, 'page', 'pageIndex', 'PageIndex')) || 1);
  const pageSize = Math.max(1, Number(getQueryParam(queryObject, 'pageSize', 'PageSize')) || 500);

  let batches = list<any>('batches');
  if (branchId) {
    batches = batches.filter((b) => b.branchId === branchId);
  }
  const rows = batches.map((b) => ({
    ...b,
    batchId: b.id,
    branchStockId: b.id,
  }));
  return ok(paginate(rows, page, pageSize));
});

register('GET', '/branch-stocks/:batchId/packages', ({ params }) => {
  const { batchId } = params;
  const batch = list<any>('batches').find(
    (b) => b.id === batchId || b.batchCode === batchId
  );
  const packages = list<any>('pos_packages').filter(
    (pkg) => pkg.branchStockId === batchId || (batch && pkg.branchStockId === batch.id)
  );
  const packagedQty = packages
    .filter((pkg) => pkg.status === 'AVAILABLE')
    .reduce((s, pkg) => s + Number(pkg.netWeight || 0), 0);
  const qtyOnHand = Number(batch?.remainingQuantity ?? batch?.quantity ?? 0);

  return ok({
    branchStockId: batch?.id || batchId,
    productId: batch?.productId || '',
    productName: batch?.productName || '',
    batchCode: batch?.batchCode || batchId,
    unit: batch?.unitName || 'Cái',
    isWeightProduct: packages.length > 0,
    allowRepack: true,
    quantityOnHand: qtyOnHand,
    quantityReserved: 0,
    quantityQuarantined: 0,
    packagedQty,
    packageCount: packages.length,
    rawSellableQty: Math.max(0, qtyOnHand - packagedQty),
    expiryDate: batch?.expiryDate || null,
    landedCostPerUnit: Number(batch?.costPrice ?? 0),
    suggestPricePerKg: null,
    packages,
  });
});

register('GET', '/packages/scan', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const code = String(getQueryParam(queryObject, 'code', 'Code') || '').trim().toLowerCase();
  if (!code) {
    return fail(404, 'Không tìm thấy mã khay.', 'PACKAGE_NOT_FOUND');
  }
  const pkg = list<any>('pos_packages').find(
    (p) =>
      p.status === 'AVAILABLE' &&
      (!branchId || p.branchId === branchId) &&
      (String(p.barcode || '').toLowerCase() === code ||
        String(p.internalCode || '').toLowerCase() === code)
  );
  if (!pkg) {
    return fail(404, 'Không tìm thấy khay.', 'PACKAGE_NOT_FOUND');
  }
  return ok({
    package: pkg,
    productName: pkg.productName,
    batchCode: pkg.batchCode,
    batchExpiryDate: pkg.batchExpiryDate || pkg.expiryDate || null,
  });
});

register('GET', '/packages/search', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const q = String(getQueryParam(queryObject, 'q', 'keyword') || '').trim().toLowerCase();
  const limit = Math.max(1, Number(getQueryParam(queryObject, 'limit')) || 20);
  if (!q) return ok([]);

  const matches = list<any>('pos_packages')
    .filter(
      (p) =>
        p.status === 'AVAILABLE' &&
        (!branchId || p.branchId === branchId) &&
        (`${p.internalCode} ${p.barcode || ''} ${p.name || ''} ${p.productName || ''}`
          .toLowerCase()
          .includes(q))
    )
    .slice(0, limit)
    .map((pkg) => ({
      package: pkg,
      productName: pkg.productName,
      batchCode: pkg.batchCode,
      batchExpiryDate: pkg.batchExpiryDate || pkg.expiryDate || null,
    }));

  return ok(matches);
});

register('GET', '/branches/:branchId/products', ({ params, queryObject }) => {
  const { branchId } = params;
  const branch = find<any>('branches', branchId);
  const searchTerm = String(
    getQueryParam(queryObject, 'SearchTerm', 'searchTerm', 'keyword') || ''
  )
    .trim()
    .toLowerCase();
  const statusFilter = getQueryParam(queryObject, 'Status', 'status');
  const pageIndex = Math.max(1, Number(getQueryParam(queryObject, 'PageIndex', 'pageIndex', 'page')) || 1);
  const pageSize = Math.max(1, Number(getQueryParam(queryObject, 'PageSize', 'pageSize')) || 500);

  const products = list<any>('products');
  const allBatches = list<any>('batches');
  const mapped: any[] = [];

  for (const p of products) {
    if (statusFilter && String(statusFilter).toLowerCase() === 'active' && !p.isActive) {
      continue;
    }
    if (searchTerm) {
      const hay = `${p.name} ${p.sku} ${p.barcode} ${p.categoryName || ''}`.toLowerCase();
      const unitBarcodeMatch = (p.units || []).some((u: any) =>
        String(u.barcode || '').toLowerCase().includes(searchTerm)
      );
      if (!hay.includes(searchTerm) && !unitBarcodeMatch) continue;
    }

    const currentStock = getProductBranchStock(p, branchId);
    const branchBatches = allBatches
      .filter((b) => b.productId === p.id && b.branchId === branchId)
      .filter((b) => {
        const d = computeDaysLeft(b.expiryDate);
        return (d === null || d >= 0) && Number(b.remainingQuantity ?? b.quantity ?? 0) > 0;
      })
      .sort((a, b) => {
        const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        return ta - tb;
      });

    const firstBatchDays = branchBatches[0]
      ? computeDaysLeft(branchBatches[0].expiryDate)
      : computeDaysLeft(p.expiryDate);
    const fefoInfo = getBatchStatus(firstBatchDays);

    const baseUnitPrice = {
      unitId: `${p.id}-base`,
      unitName: p.baseUnit || 'Cái',
      conversionRate: 1,
      price: Number(p.retailPrice ?? p.basePrice ?? 0),
      barcode: p.barcode || undefined,
      isBaseUnit: true,
    };
    const extraUnits = (Array.isArray(p.units) ? p.units : []).map((u: any, idx: number) => ({
      unitId: u.unitId || `${p.id}-u-${idx}`,
      unitName: u.unitName,
      conversionRate: Number(u.conversionFactor ?? u.conversionRate ?? 1) || 1,
      price: Number(u.price ?? 0),
      barcode: u.barcode || undefined,
      isBaseUnit: false,
    }));

    mapped.push({
      id: `${branchId}_${p.id}`,
      productId: p.id,
      branchId,
      branchCode: branch?.code || '',
      branchName: branch?.name || 'Chi nhánh',
      sku: p.sku,
      barcode: p.barcode,
      name: p.name,
      productName: p.name,
      imageUrl: p.imageUrl,
      shelfLocation: p.shelfLocation || 'Kệ chính',
      categoryId: p.categoryId,
      categoryName: p.categoryName,
      stockUnit: p.baseUnit,
      unit: p.baseUnit,
      baseUnit: p.baseUnit,
      purchaseToStockRate: 1,
      retailPrice: Number(p.retailPrice ?? p.basePrice ?? 0),
      basePrice: Number(p.retailPrice ?? p.basePrice ?? 0),
      costPrice: Number(p.costPrice ?? 0),
      currentStock,
      quantityOnHand: currentStock,
      minStockLevel: Number(p.minStockThreshold ?? 15),
      autoFefoDiscountPercent: fefoInfo.fefoDiscountPercent,
      hasBatches: p.hasBatches !== false,
      batchCode: branchBatches[0]?.batchCode || p.batchCode || undefined,
      expiryDate: branchBatches[0]?.expiryDate || p.expiryDate || undefined,
      status: p.isActive === false ? 'Inactive' : 'Active',
      unitPrices: [baseUnitPrice, ...extraUnits],
    });
  }

  return ok(paginate(mapped, pageIndex, pageSize));
});

register('GET', '/products/barcode/:barcode', ({ params }) => {
  const code = String(params.barcode || '').trim().toLowerCase();
  const product = list<any>('products').find((p) => {
    if (String(p.barcode || '').toLowerCase() === code) return true;
    if (String(p.sku || '').toLowerCase() === code) return true;
    return (p.units || []).some((u: any) => String(u.barcode || '').toLowerCase() === code);
  });

  if (!product) {
    return fail(404, `Không tìm thấy sản phẩm với mã "${params.barcode}".`, 'PRODUCT_NOT_FOUND');
  }
  return ok(product);
});

register('GET', '/customers', ({ queryObject }) => {
  const keyword = String(
    getQueryParam(queryObject, 'keyword', 'Keyword', 'search', 'searchTerm', 'SearchTerm') || ''
  )
    .trim()
    .toLowerCase();
  const page = Math.max(1, Number(getQueryParam(queryObject, 'page', 'pageIndex', 'PageIndex')) || 1);
  const pageSize = Math.max(1, Number(getQueryParam(queryObject, 'pageSize', 'PageSize')) || 500);

  let customers = list<any>('customers');
  if (keyword) {
    customers = customers.filter((c) =>
      `${c.code || ''} ${c.name || ''} ${c.phone || ''} ${c.email || ''}`
        .toLowerCase()
        .includes(keyword)
    );
  }

  const mapped = customers.map((c) => ({
    ...c,
    customerCode: c.code,
    fullName: c.name,
    phoneNumber: c.phone,
    currentDebtAR: Number(c.currentDebt ?? c.debtAmount ?? 0),
    debtOrderCount: Number(c.debtCount ?? 0),
  }));

  return ok(paginate(mapped, page, pageSize));
});

// ============================================================================
// 2. ORDERS, PRE-ORDERS, PRINT, SETTLEMENT, RETURN/EXCHANGE
// ============================================================================

register('GET', '/orders/summary', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const fromDate = getQueryParam(queryObject, 'fromDate', 'FromDate');
  const toDate = getQueryParam(queryObject, 'toDate', 'ToDate');

  let orders = list<any>('pos_orders');
  if (branchId && branchId !== 'ALL') {
    orders = orders.filter((o) => o.branchId === branchId);
  }
  if (fromDate) {
    const fromMs = new Date(fromDate).getTime();
    if (!Number.isNaN(fromMs)) {
      orders = orders.filter((o) => new Date(o.orderDate).getTime() >= fromMs);
    }
  }
  if (toDate) {
    const toMs = new Date(toDate).getTime();
    if (!Number.isNaN(toMs)) {
      orders = orders.filter((o) => new Date(o.orderDate).getTime() <= toMs);
    }
  }

  const completed = orders.filter((o) => o.status === 'Completed');
  const cashRevenue = completed.reduce((s, o) => s + getOrderPaymentBreakdown(o).cash, 0);
  const bankRevenue = completed.reduce((s, o) => s + getOrderPaymentBreakdown(o).bank, 0);
  const creditRevenue = completed.reduce((s, o) => s + getOrderPaymentBreakdown(o).credit, 0);

  const summary = {
    totalOrders: orders.length,
    completedOrders: completed.length,
    cancelledOrders: orders.filter((o) => o.status === 'Cancelled').length,
    pendingPaymentOrders: orders.filter((o) => o.status === 'PendingPayment').length,
    preOrdersCount: orders.filter((o) => o.status === 'PreOrder' || o.status === 'PendingPickup').length,
    totalRevenue: cashRevenue + bankRevenue + creditRevenue,
    cashRevenue,
    bankRevenue,
    creditRevenue,
  };

  return {
    success: true,
    data: summary,
    ...summary,
  };
});

register('GET', '/orders/owner-unsettled-summary', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const orders = list<any>('pos_orders').filter((o) => {
    if (branchId && branchId !== 'ALL' && o.branchId !== branchId) return false;
    if (o.shiftId !== null && o.shiftId !== undefined) return false;
    if (o.isSettled) return false;
    if (o.status !== 'Completed') return false;
    if (String(o.orderCode || '').startsWith('DT')) return false;
    return true;
  });

  const cashRevenue = orders.reduce((s, o) => s + getOrderPaymentBreakdown(o).cash, 0);
  const bankRevenue = orders.reduce((s, o) => s + getOrderPaymentBreakdown(o).bank, 0);
  const dates = orders
    .map((o) => o.orderDate)
    .filter(Boolean)
    .sort();

  return ok({
    unsettledOrdersCount: orders.length,
    cashRevenue,
    bankRevenue,
    totalRevenue: cashRevenue + bankRevenue,
    earliestOrderTimeUtc: dates[0] || null,
    latestOrderTimeUtc: dates[dates.length - 1] || null,
  });
});

register('POST', '/orders/owner-settle-daily', ({ body }) => {
  const branchId = body?.branchId;
  const note = body?.note ? String(body.note).trim() : '';
  const orders = list<any>('pos_orders').filter((o) => {
    if (branchId && branchId !== 'ALL' && o.branchId !== branchId) return false;
    if (o.shiftId !== null && o.shiftId !== undefined) return false;
    if (o.isSettled) return false;
    if (o.status !== 'Completed') return false;
    if (String(o.orderCode || '').startsWith('DT')) return false;
    return true;
  });

  const settlementCode = `STL-${dateOnlyFromNow(0).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;
  const settledAtUtc = new Date().toISOString();
  let cashSettledAmount = 0;
  let bankSettledAmount = 0;

  for (const o of orders) {
    o.isSettled = true;
    o.settlementCode = settlementCode;
    if (note) {
      o.note = o.note ? `${o.note} [CHỐT CUỐI NGÀY: ${settlementCode}]` : `[CHỐT CUỐI NGÀY: ${settlementCode}]`;
    }
    const breakdown = getOrderPaymentBreakdown(o);
    cashSettledAmount += breakdown.cash;
    bankSettledAmount += breakdown.bank;
  }

  saveDb();

  return ok({
    settledOrdersCount: orders.length,
    cashSettledAmount,
    bankSettledAmount,
    totalSettledAmount: cashSettledAmount + bankSettledAmount,
    settlementCode,
    settledAtUtc,
  });
});

register('POST', '/orders/pre-orders', ({ body }) => {
  const branchId = body?.branchId;
  if (!branchId) {
    return fail(400, 'Thiếu thông tin chi nhánh tạo đơn đặt trước.', 'BRANCH_REQUIRED');
  }
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    return fail(400, 'Đơn đặt trước phải có ít nhất 1 sản phẩm.', 'EMPTY_ITEMS');
  }

  const branch = find<any>('branches', branchId);
  const customer = body?.customerId ? find<any>('customers', body.customerId) : null;
  const user = getCurrentDemoUser();
  const orderId = newId('ord-pre');
  const orderCode = buildOrderCode('PO-');

  const mappedItems: any[] = [];
  let totalAmount = 0;

  for (const it of items) {
    const product = find<any>('products', it.productId);
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitPrice = it.isGift ? 0 : Number(it.unitPrice ?? product?.retailPrice ?? 0);
    const rate = resolveUnitConversionRate(product, it.unitId, it.unitName) || Number(it.conversionRate || 1);
    const allocations = allocateStockFefo(it.productId, branchId, qty * rate, it.batchId);
    const lineTotal = it.isGift ? 0 : unitPrice * qty;
    totalAmount += lineTotal;

    mappedItems.push({
      id: newId('oi-pre'),
      productId: it.productId,
      productName: it.productName || product?.name || 'Sản phẩm',
      barcode: product?.barcode || '',
      unitName: it.unitName || product?.baseUnit || 'Cái',
      quantity: qty,
      unitPrice,
      discountAmount: 0,
      actualPrice: unitPrice,
      totalLineAmount: lineTotal,
      appliedVatRate: 0,
      vatAmount: 0,
      batchCode: allocations[0]?.batchCode || product?.batchCode || '',
      batchId: allocations[0]?.branchStockId || null,
      conversionRate: rate,
      stockAllocations: allocations,
      isGift: Boolean(it.isGift),
      promotionId: it.promotionId || null,
    });
  }

  const discountAmount = Math.max(0, Number(body?.discountAmount || 0));
  const finalAmount = Math.max(0, totalAmount - discountAmount);
  const depositAmount = Math.max(0, Math.min(finalAmount, Number(body?.depositAmount || 0)));
  const remainingAmount = Math.max(0, finalAmount - depositAmount);
  const paymentMethod = String(body?.paymentMethod || 'CASH').toUpperCase();

  // If there's an open shift at this branch and deposit > 0, credit shift
  const activeShift = list<any>('pos_shifts').find(
    (s) => s.branchId === branchId && (s.status === 'Open' || s.status === 1)
  );
  if (activeShift && depositAmount > 0) {
    if (paymentMethod === 'CASH') {
      activeShift.totalCashSales = Number(activeShift.totalCashSales || 0) + depositAmount;
      activeShift.expectedCash = Number(activeShift.expectedCash || 0) + depositAmount;
    } else if (paymentMethod === 'BANK' || paymentMethod === 'VIETQR') {
      activeShift.totalBankRevenue = Number(activeShift.totalBankRevenue || 0) + depositAmount;
    }
  }

  const newPreOrder = {
    id: orderId,
    orderCode,
    tenantId: user?.tenantId || DEMO_TENANT_ID,
    branchId,
    branchName: branch?.name || 'Chi nhánh',
    customerId: customer?.id || body?.customerId || null,
    customerName: customer?.name || body?.customerName || 'Khách đặt trước',
    customerPhone: customer?.phone || body?.customerPhone || '',
    shiftId: activeShift?.id || null,
    cashierName: body?.cashierName || user?.fullName || 'Thu ngân POS',
    orderDate: new Date().toISOString(),
    expectedPickupDate: body?.expectedPickupDate || null,
    totalAmount,
    discountAmount,
    finalAmount,
    depositAmount,
    remainingAmount,
    cashTendered: depositAmount,
    changeAmount: 0,
    paymentMethod,
    paymentStatus: remainingAmount === 0 ? 'PAID' : 'PARTIALLY_PAID',
    status: 'PreOrder',
    isSettled: false,
    note: body?.note || '',
    appliedPromotionId: body?.appliedPromotionId || null,
    appliedPromotionSummary: body?.appliedPromotionSummary || null,
    items: mappedItems,
  };

  list<any>('pos_orders').unshift(newPreOrder);
  saveDb();

  return ok(newPreOrder, 'Tạo đơn đặt trước giữ kho thành công.');
});

register('GET', '/orders', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const customerId = getQueryParam(queryObject, 'customerId', 'CustomerId');
  const status = getQueryParam(queryObject, 'status', 'Status');
  const paymentMethod = getQueryParam(queryObject, 'paymentMethod', 'PaymentMethod');
  const shiftId = getQueryParam(queryObject, 'shiftId', 'ShiftId');
  const keyword = String(
    getQueryParam(queryObject, 'keyword', 'Keyword', 'search', 'searchTerm', 'SearchTerm') || ''
  )
    .trim()
    .toLowerCase();
  const fromDate = getQueryParam(queryObject, 'fromDate', 'FromDate');
  const toDate = getQueryParam(queryObject, 'toDate', 'ToDate');
  const page = Math.max(1, Number(getQueryParam(queryObject, 'page', 'pageIndex', 'PageIndex')) || 1);
  const pageSize = Math.max(1, Number(getQueryParam(queryObject, 'pageSize', 'PageSize')) || 500);

  let orders = [...list<any>('pos_orders')];

  if (branchId && branchId !== 'ALL') {
    orders = orders.filter((o) => o.branchId === branchId);
  }
  if (customerId) {
    orders = orders.filter((o) => o.customerId === customerId);
  }
  if (status && status !== 'ALL') {
    orders = orders.filter((o) => String(o.status || '').toLowerCase() === String(status).toLowerCase());
  }
  if (paymentMethod && paymentMethod !== 'ALL') {
    orders = orders.filter(
      (o) => String(o.paymentMethod || '').toLowerCase() === String(paymentMethod).toLowerCase()
    );
  }
  if (shiftId) {
    orders = orders.filter((o) => o.shiftId === shiftId);
  }
  if (keyword) {
    orders = orders.filter((o) =>
      `${o.orderCode || ''} ${o.customerName || ''} ${o.customerPhone || ''} ${o.cashierName || ''}`
        .toLowerCase()
        .includes(keyword)
    );
  }
  if (fromDate) {
    const fromMs = new Date(fromDate).getTime();
    if (!Number.isNaN(fromMs)) {
      orders = orders.filter((o) => new Date(o.orderDate).getTime() >= fromMs);
    }
  }
  if (toDate) {
    const toMs = new Date(toDate).getTime();
    if (!Number.isNaN(toMs)) {
      orders = orders.filter((o) => new Date(o.orderDate).getTime() <= toMs);
    }
  }

  orders.sort((a, b) => new Date(b.orderDate).getTime() - new Date(a.orderDate).getTime());

  return ok(paginate(orders, page, pageSize));
});

register('POST', '/orders', ({ body, headers }) => {
  const idempotencyKey = getHeader(headers, 'Idempotency-Key');
  const orders = list<any>('pos_orders');

  if (idempotencyKey) {
    const existing = orders.find((o) => o.idempotencyKey === idempotencyKey);
    if (existing) {
      return ok(existing);
    }
  }

  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const branch = find<any>('branches', branchId);
  const items = Array.isArray(body?.items) ? body.items : [];
  if (items.length === 0) {
    return fail(400, 'Giỏ hàng trống, không thể tạo đơn hàng.', 'EMPTY_ITEMS');
  }

  const rawPm = String(body?.paymentMethod || 'CASH').toUpperCase();
  const paymentMethod = rawPm === 'VIETQR' ? 'BANK' : rawPm === 'DEBT' ? 'CREDIT' : rawPm;
  const isPendingPayment = Boolean(body?.isPendingPayment);
  const rawSplits = Array.isArray(body?.paymentSplits)
    ? body.paymentSplits
        .map((s: any) => {
          const m = String(s?.method || '').toUpperCase();
          const normalized = m === 'VIETQR' ? 'BANK' : m === 'DEBT' ? 'CREDIT' : m;
          return {
            method: normalized as 'CASH' | 'BANK' | 'CREDIT',
            amount: Math.max(0, Math.round(Number(s?.amount || 0))),
          };
        })
        .filter((s: { method: string; amount: number }) => s.amount > 0 && ['CASH', 'BANK', 'CREDIT'].includes(s.method))
    : [];
  const hasCreditSplit = rawSplits.some((s: { method: string; amount: number }) => s.method === 'CREDIT' && s.amount > 0);
  const isCredit = paymentMethod === 'CREDIT' || (paymentMethod === 'MIXED' && hasCreditSplit);

  const customer = body?.customerId ? find<any>('customers', body.customerId) : null;
  if (isCredit && !customer) {
    return fail(400, 'Bán nợ yêu cầu chọn khách hàng định danh.', 'CUSTOMER_REQUIRED_FOR_CREDIT');
  }

  const user = getCurrentDemoUser();
  const giftWarnings: string[] = [];
  const mappedItems: any[] = [];
  let totalAmount = 0;
  let totalItemDiscount = 0;

  for (const it of items) {
    const product = find<any>('products', it.productId);
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitPrice = it.isGift ? 0 : Number(it.unitPrice ?? product?.retailPrice ?? 0);
    const itemDiscount = it.isGift ? 0 : Math.max(0, Number(it.discountAmount || 0));
    const rate = it.packageId
      ? 1
      : resolveUnitConversionRate(product, it.unitId, it.unitName) || Number(it.conversionRate || 1);

    let allocations: any[] = [];
    if (it.packageId) {
      const pkg = find<any>('pos_packages', it.packageId);
      if (pkg) {
        pkg.status = 'SOLD';
        pkg.soldAt = new Date().toISOString();
      }
    } else if (it.isGift) {
      const stockAvail = product ? getProductBranchStock(product, branchId) : 0;
      if (stockAvail < qty * rate) {
        giftWarnings.push(`Quà tặng "${it.productName || product?.name}" không đủ tồn kho.`);
      } else {
        allocations = allocateStockFefo(it.productId, branchId, qty * rate, it.batchId);
      }
    } else {
      allocations = allocateStockFefo(it.productId, branchId, qty * rate, it.batchId);
    }

    const gross = unitPrice * qty;
    const totalLineAmount = it.isGift ? 0 : Math.max(0, gross - itemDiscount);
    const actualPrice = qty > 0 ? Math.round(totalLineAmount / qty) : unitPrice;
    totalAmount += gross;
    totalItemDiscount += itemDiscount;

    mappedItems.push({
      id: newId('oi'),
      productId: it.productId,
      productName: it.productName || product?.name || 'Sản phẩm',
      barcode: product?.barcode || '',
      unitName: it.unitName || product?.baseUnit || 'Cái',
      quantity: qty,
      unitPrice,
      discountAmount: itemDiscount,
      actualPrice,
      costPriceAtSale: Number(product?.costPrice ?? 0),
      totalLineAmount,
      appliedVatRate: 0,
      vatAmount: 0,
      batchCode: allocations[0]?.batchCode || product?.batchCode || '',
      batchId: allocations[0]?.branchStockId || it.batchId || null,
      packageId: it.packageId || null,
      conversionRate: rate,
      stockAllocations: allocations,
      isGift: Boolean(it.isGift),
      promotionId: it.promotionId || null,
    });
  }

  const orderLevelDiscount = Math.max(0, Number(body?.discountAmount || 0));
  const totalDiscount = totalItemDiscount + orderLevelDiscount;
  const finalAmount = Math.max(0, totalAmount - totalDiscount);
  const isMixed = paymentMethod === 'MIXED' && rawSplits.length > 0;
  const mixedCashAmount = isMixed
    ? rawSplits.filter((s: any) => s.method === 'CASH').reduce((sum: number, s: any) => sum + s.amount, 0)
    : 0;
  const mixedBankAmount = isMixed
    ? rawSplits.filter((s: any) => s.method === 'BANK').reduce((sum: number, s: any) => sum + s.amount, 0)
    : 0;
  const mixedDebtAmount = isMixed
    ? rawSplits.filter((s: any) => s.method === 'CREDIT').reduce((sum: number, s: any) => sum + s.amount, 0)
    : 0;
  const cashTendered =
    paymentMethod === 'CASH'
      ? Number(body?.cashTendered ?? finalAmount)
      : isMixed && mixedCashAmount > 0
      ? Number(body?.cashTendered ?? mixedCashAmount)
      : 0;
  const changeAmount =
    paymentMethod === 'CASH'
      ? Math.max(0, cashTendered - finalAmount)
      : isMixed && mixedCashAmount > 0
      ? Math.max(0, cashTendered - mixedCashAmount)
      : 0;
  const depositAmount = isMixed ? mixedCashAmount + mixedBankAmount : 0;
  const debtAmount = isMixed ? mixedDebtAmount : paymentMethod === 'CREDIT' ? finalAmount : 0;

  const newOrder = {
    id: newId('ord'),
    orderCode: buildOrderCode('HD'),
    idempotencyKey: idempotencyKey || undefined,
    tenantId: user?.tenantId || DEMO_TENANT_ID,
    branchId,
    branchName: branch?.name || 'Chi nhánh',
    customerId: customer?.id || body?.customerId || null,
    customerName: customer?.name || 'Khách lẻ',
    customerPhone: customer?.phone || '',
    shiftId: body?.shiftId ?? null,
    cashierName: body?.cashierName || user?.fullName || 'Thu ngân POS',
    creatorRole: body?.creatorRole || user?.roleName || 'STAFF',
    orderDate: new Date().toISOString(),
    totalAmount,
    discountAmount: totalDiscount,
    finalAmount,
    cashTendered,
    changeAmount,
    depositAmount,
    debtAmount,
    paymentMethod,
    paymentSplits: isMixed ? rawSplits : undefined,
    paymentStatus: isPendingPayment
      ? 'PENDING'
      : isMixed
      ? mixedDebtAmount > 0 && depositAmount > 0
        ? 'PARTIALLY_PAID'
        : mixedDebtAmount > 0
        ? 'UNPAID'
        : 'PAID'
      : isCredit
      ? 'UNPAID'
      : 'PAID',
    status: isPendingPayment ? 'PendingPayment' : 'Completed',
    isSettled: false,
    note: body?.note || '',
    appliedPromotionId: body?.appliedPromotionId || null,
    appliedPromotionSummary: body?.appliedPromotionSummary || null,
    promotionDiscountAmount: Number(body?.promotionDiscountAmount || 0),
    appliedVoucherCode: body?.voucherCode ? String(body.voucherCode).toUpperCase() : null,
    voucherDiscountAmount: Number(body?.voucherDiscountAmount || 0),
    pointsRedeemed: Number(body?.pointsRedeemed || 0),
    pointsDiscountAmount: Number(body?.pointsDiscountAmount || 0),
    giftStockWarning: giftWarnings.length > 0 ? giftWarnings.join(' ') : null,
    items: mappedItems,
    _paidEffectsApplied: false,
  };

  if (!isPendingPayment) {
    applyPaidEffectsToOrderAndShift(newOrder);
  }

  orders.unshift(newOrder);
  saveDb();

  return ok(newOrder, 'Tạo đơn hàng thành công.');
});

register('GET', '/orders/:id', ({ params }) => {
  const order = list<any>('pos_orders').find(
    (o) => o.id === params.id || o.orderCode === params.id
  );
  if (!order) {
    return fail(404, 'Không tìm thấy đơn hàng.', 'ORDER_NOT_FOUND');
  }
  return ok(order);
});

register('POST', '/orders/:orderId/print', ({ params, body }) => {
  const printer = body?.printerName || 'POS-58';
  return {
    success: true,
    message: `Đã gửi lệnh in đơn ${params.orderId} tới máy in ${printer} thành công.`,
  };
});

register('PUT', '/orders/:orderId/fulfill', ({ params, body }) => {
  const order = list<any>('pos_orders').find(
    (o) => o.id === params.orderId || o.orderCode === params.orderId
  );
  if (!order) {
    return fail(404, 'Không tìm thấy đơn đặt trước.', 'ORDER_NOT_FOUND');
  }
  if (order.status === 'Cancelled') {
    return fail(400, 'Đơn đặt trước đã bị hủy trước đó.', 'ORDER_CANCELLED');
  }

  const rawPm = String(body?.paymentMethod || 'CASH').toUpperCase();
  const paymentMethod = rawPm === 'VIETQR' ? 'BANK' : rawPm;
  const amountPaid = Math.max(0, Number(body?.amountPaid ?? order.remainingAmount ?? 0));

  order.paymentMethod = paymentMethod;
  order.depositAmount = Number(order.finalAmount || 0);
  order.remainingAmount = 0;
  order.paymentStatus = 'PAID';
  order.status = 'Completed';
  order.fulfilledByCashierName = body?.cashierName || order.cashierName;
  order.fulfilledAt = new Date().toISOString();
  if (body?.note) {
    order.note = order.note ? `${order.note} | Xuất hàng: ${body.note}` : `Xuất hàng: ${body.note}`;
  }

  const shiftId = body?.shiftId || order.shiftId;
  if (shiftId && amountPaid > 0) {
    const shift = find<any>('pos_shifts', shiftId);
    if (shift) {
      shift.totalOrdersCount = Number(shift.totalOrdersCount || 0) + 1;
      if (paymentMethod === 'CASH') {
        shift.totalCashSales = Number(shift.totalCashSales || 0) + amountPaid;
        shift.expectedCash = Number(shift.expectedCash || 0) + amountPaid;
      } else if (paymentMethod === 'BANK' || paymentMethod === 'VIETQR') {
        shift.totalBankRevenue = Number(shift.totalBankRevenue || 0) + amountPaid;
      }
    }
  }

  saveDb();
  return ok(order, 'Hoàn tất giao hàng đơn đặt trước thành công.');
});

register('PUT', '/orders/:orderId/cancel', ({ params, body }) => {
  const order = list<any>('pos_orders').find(
    (o) => o.id === params.orderId || o.orderCode === params.orderId
  );
  if (!order) {
    return fail(404, 'Không tìm thấy đơn hàng.', 'ORDER_NOT_FOUND');
  }
  if (order.status === 'Cancelled') {
    return fail(400, 'Đơn hàng này đã bị hủy trước đó.', 'ALREADY_CANCELLED');
  }

  const wasPaidCompleted = order.status === 'Completed' && order._paidEffectsApplied;
  restoreStockFromOrder(order);

  // Restore customer debt & shift revenue accurately (supports single & MIXED split payments)
  const cancelBreakdown = getOrderPaymentBreakdown(order);
  if (wasPaidCompleted && order.customerId && cancelBreakdown.credit > 0) {
    const cust = find<any>('customers', order.customerId);
    if (cust) {
      cust.currentDebt = Math.max(0, Number(cust.currentDebt || 0) - cancelBreakdown.credit);
      cust.debtAmount = cust.currentDebt;
    }
  }

  // Rollback shift revenue if order was completed in an open shift
  if (wasPaidCompleted && order.shiftId) {
    const shift = find<any>('pos_shifts', order.shiftId);
    if (shift) {
      shift.totalOrdersCount = Math.max(0, Number(shift.totalOrdersCount || 0) - 1);
      if (cancelBreakdown.cash > 0) {
        shift.totalCashSales = Math.max(0, Number(shift.totalCashSales || 0) - cancelBreakdown.cash);
        shift.expectedCash = Math.max(0, Number(shift.expectedCash || 0) - cancelBreakdown.cash);
      }
      if (cancelBreakdown.bank > 0) {
        shift.totalBankRevenue = Math.max(0, Number(shift.totalBankRevenue || 0) - cancelBreakdown.bank);
      }
    }
  }

  const reason = String(body?.reason || 'Hủy đơn hàng').trim();
  const note = String(body?.note || '').trim();
  order.status = 'Cancelled';
  order.paymentStatus = 'CANCELLED';
  order.cancelReason = reason;
  order.note = note ? `Đã hủy: ${reason}. ${note}` : `Đã hủy: ${reason}`;
  order.cancelledAt = new Date().toISOString();

  saveDb();
  return ok(order, 'Đã hủy đơn hàng và hoàn trả tồn kho.');
});

register('POST', '/orders/:orderId/confirm-payment', ({ params }) => {
  const order = list<any>('pos_orders').find(
    (o) => o.id === params.orderId || o.orderCode === params.orderId
  );
  if (!order) {
    return fail(404, 'Không tìm thấy đơn hàng chờ thanh toán.', 'ORDER_NOT_FOUND');
  }
  if (order.status === 'Cancelled') {
    return fail(400, 'Đơn hàng đã bị hủy hoặc hết hạn.', 'ORDER_CANCELLED');
  }

  const confirmBreakdown = getOrderPaymentBreakdown(order);
  order.status = 'Completed';
  order.paymentStatus = confirmBreakdown.credit > 0 ? 'PARTIALLY_PAID' : 'PAID';
  order.depositAmount = confirmBreakdown.cash + confirmBreakdown.bank;
  order.debtAmount = confirmBreakdown.credit;
  order.remainingAmount = confirmBreakdown.credit;
  order.paidAtUtc = new Date().toISOString();

  applyPaidEffectsToOrderAndShift(order);
  saveDb();

  return ok(order, 'Xác nhận thanh toán thành công.');
});

register('POST', '/orders/:orderId/return-exchange', ({ params, body, headers }) => {
  const idempotencyKey = getHeader(headers, 'Idempotency-Key');
  const existingReturn = idempotencyKey
    ? list<any>('pos_return_exchanges').find((r) => r.idempotencyKey === idempotencyKey)
    : undefined;
  if (existingReturn) {
    const existingOrder = find<any>('pos_orders', existingReturn.returnOrderId) || existingReturn;
    return { success: true, orderCode: existingOrder.orderCode, data: existingOrder };
  }

  const original = list<any>('pos_orders').find(
    (o) => o.id === params.orderId || o.orderCode === params.orderId
  );
  if (!original) {
    return fail(404, 'Không tìm thấy hóa đơn gốc để đổi/trả.', 'ORDER_NOT_FOUND');
  }

  const branchId = original.branchId || 'b1000000-0000-4000-8000-000000000001';
  const returnedItems = Array.isArray(body?.returnedItems) ? body.returnedItems : [];
  const newItems = Array.isArray(body?.newItems) ? body.newItems : [];

  let returnedTotal = 0;
  const returnedLineDescriptions: string[] = [];

  for (const r of returnedItems) {
    const qty = Number(r.quantity || 0);
    if (qty <= 0) continue;
    const origItem = (original.items || []).find(
      (it: any) =>
        (r.orderDetailId && it.id === r.orderDetailId) || it.productId === r.productId
    );
    const product = find<any>('products', r.productId);
    const isGift = Boolean(r.isGift || origItem?.isGift);
    const unitPrice = isGift ? 0 : Number(r.unitPrice ?? origItem?.actualPrice ?? origItem?.unitPrice ?? 0);
    const lineAmt = qty * unitPrice;
    returnedTotal += lineAmt;

    const rate = Number(origItem?.conversionRate || 1) || 1;
    const qtyBase = qty * rate;

    // Update returnedBase on original order allocations
    if (origItem && Array.isArray(origItem.stockAllocations)) {
      const targetAlloc = r.batchId
        ? origItem.stockAllocations.find((a: any) => a.branchStockId === r.batchId || a.batchCode === r.batchId)
        : origItem.stockAllocations[0];
      if (targetAlloc) {
        targetAlloc.returnedBase = Number(targetAlloc.returnedBase || 0) + qtyBase;
      }
    }

    // Restock if condition is Restock
    if ((r.condition || 'Restock') === 'Restock') {
      const batch = r.batchId
        ? list<any>('batches').find(
            (b) => (b.id === r.batchId || b.batchCode === r.batchId) && b.branchId === branchId
          )
        : list<any>('batches').find(
            (b) => b.productId === r.productId && b.branchId === branchId
          );
      if (batch) {
        batch.remainingQuantity = Number(batch.remainingQuantity ?? batch.quantity ?? 0) + qtyBase;
        batch.quantity = batch.remainingQuantity;
        syncProductBranchStockTotals(r.productId, branchId);
      } else if (product && Array.isArray(product.branchStocks)) {
        const bs = product.branchStocks.find((s: any) => s.branchId === branchId);
        if (bs) {
          bs.quantity = Number(bs.quantity ?? 0) + qtyBase;
          bs.available = Number(bs.available ?? 0) + qtyBase;
        }
      }
    }

    const condLabel = r.condition === 'Damaged' ? 'Lỗi / hỏng' : 'Nguyên vẹn';
    returnedLineDescriptions.push(
      `${product?.name || origItem?.productName || 'Sản phẩm'} x ${qty} ${r.unitName || origItem?.unitName || 'Cái'} (${condLabel}) - ${lineAmt.toLocaleString('vi-VN')} đ`
    );
  }

  let newTotal = 0;
  const mappedNewItems: any[] = [];
  for (const n of newItems) {
    const qty = Math.max(1, Number(n.quantity || 1));
    const product = find<any>('products', n.productId);
    const unitPrice = Number(n.unitPrice ?? product?.retailPrice ?? 0);
    const discountAmount = Math.max(0, Number(n.discountAmount || 0));
    const lineTotal = Math.max(0, qty * unitPrice - discountAmount);
    newTotal += lineTotal;

    const rate =
      Number(n.conversionRate || 0) ||
      resolveUnitConversionRate(product, n.unitId, n.unitName);
    const allocations = allocateStockFefo(n.productId, branchId, qty * rate);

    mappedNewItems.push({
      id: newId('oi-dt'),
      productId: n.productId,
      productName: product?.name || 'Sản phẩm mới',
      barcode: product?.barcode || '',
      unitName: n.unitName || product?.baseUnit || 'Cái',
      quantity: qty,
      unitPrice,
      discountAmount,
      actualPrice: unitPrice,
      totalLineAmount: lineTotal,
      appliedVatRate: 0,
      vatAmount: 0,
      batchCode: allocations[0]?.batchCode || product?.batchCode || '',
      batchId: allocations[0]?.branchStockId || null,
      conversionRate: rate,
      stockAllocations: allocations,
      isGift: false,
      promotionId: null,
    });
  }

  const netAmount = newTotal - returnedTotal;
  const settlementMethod = String(body?.settlementMethod || 'CASH').toUpperCase();
  const reason = String(body?.reason || 'DEFECTIVE');
  const extraNote = String(body?.note || '').trim();
  const cashFundSource = body?.cashFundSource || 'SHIFT';

  // Adjust customer debt if REDUCE_DEBT or DEBT
  if (original.customerId && (settlementMethod === 'REDUCE_DEBT' || settlementMethod === 'DEBT')) {
    const cust = find<any>('customers', original.customerId);
    if (cust) {
      cust.currentDebt = Math.max(0, Number(cust.currentDebt || 0) + netAmount);
      cust.debtAmount = cust.currentDebt;
    }
  }

  // Adjust active shift if cash settlement
  const activeShift = list<any>('pos_shifts').find(
    (s) => s.branchId === branchId && (s.status === 'Open' || s.status === 1)
  );
  if (activeShift && netAmount !== 0) {
    if (settlementMethod === 'CASH' && (netAmount > 0 || cashFundSource === 'SHIFT')) {
      activeShift.expectedCash = Math.max(0, Number(activeShift.expectedCash || 0) + netAmount);
      if (netAmount > 0) {
        activeShift.totalCashSales = Number(activeShift.totalCashSales || 0) + netAmount;
      } else {
        activeShift.totalReturnRefunds = Number(activeShift.totalReturnRefunds || 0) + Math.abs(netAmount);
      }
    } else if (settlementMethod === 'VIETQR' || settlementMethod === 'BANK') {
      activeShift.totalBankRevenue = Math.max(0, Number(activeShift.totalBankRevenue || 0) + netAmount);
    }
  }

  const dtCode = buildOrderCode('DT');
  const user = getCurrentDemoUser();
  const noteParts = [
    `Đổi/Trả từ đơn '${original.orderCode}'.`,
    `Tiền hàng trả: ${returnedTotal.toLocaleString('vi-VN')} đ.`,
    `Tiền hàng mới: ${newTotal.toLocaleString('vi-VN')} đ.`,
    `Chênh lệch: ${netAmount.toLocaleString('vi-VN')} đ.`,
    returnedLineDescriptions.length ? `[HÀNG TRẢ: ${returnedLineDescriptions.join('; ')}]` : '',
    `[LÝ DO: ${reason}]`,
    extraNote,
  ]
    .filter(Boolean)
    .join(' ');

  const dtOrder = {
    id: newId('ord-dt'),
    orderCode: dtCode,
    originalOrderId: original.id,
    originalOrderCode: original.orderCode,
    tenantId: user?.tenantId || DEMO_TENANT_ID,
    branchId,
    branchName: original.branchName || 'Chi nhánh',
    customerId: original.customerId || null,
    customerName: original.customerName || 'Khách lẻ',
    customerPhone: original.customerPhone || '',
    shiftId: activeShift?.id || null,
    cashierName: user?.fullName || 'Thu ngân POS',
    orderDate: new Date().toISOString(),
    totalAmount: newTotal,
    discountAmount: 0,
    finalAmount: netAmount,
    cashTendered: netAmount > 0 ? netAmount : 0,
    changeAmount: 0,
    paymentMethod: settlementMethod,
    paymentStatus: 'PAID',
    status: 'Completed',
    isSettled: false,
    note: noteParts,
    items: mappedNewItems,
  };

  list<any>('pos_orders').unshift(dtOrder);
  list<any>('pos_return_exchanges').unshift({
    id: newId('ret'),
    idempotencyKey: idempotencyKey || undefined,
    returnOrderId: dtOrder.id,
    orderCode: dtCode,
    originalOrderId: original.id,
    originalOrderCode: original.orderCode,
    branchId,
    returnedItems,
    newItems: mappedNewItems,
    returnedTotal,
    newTotal,
    netAmount,
    settlementMethod,
    reason,
    note: extraNote,
    cashFundSource,
    createdAt: dtOrder.orderDate,
  });

  saveDb();

  return {
    success: true,
    orderCode: dtCode,
    message: `Đã xử lý đổi/trả hàng ${dtCode} thành công.`,
    data: dtOrder,
  };
});

// ============================================================================
// 3. POS SHIFTS, CASH MOVEMENTS, SETTINGS & BUSINESS DAYS
// ============================================================================

register('GET', '/pos/shifts/current', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const tillId = getQueryParam(queryObject, 'tillId', 'TillId');
  const shifts = list<any>('pos_shifts');

  const current = shifts.find((s) => {
    const isActive = s.status === 'Open' || s.status === 1 || s.status === 'Closing' || s.status === 3;
    if (!isActive) return false;
    if (branchId && s.branchId !== branchId) return false;
    if (tillId && s.tillId && s.tillId !== tillId) return false;
    return true;
  });

  return ok(current || null);
});

register('GET', '/pos/shifts/history', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  const fromDate = getQueryParam(queryObject, 'fromDate', 'FromDate');
  const toDate = getQueryParam(queryObject, 'toDate', 'ToDate');

  let shifts = [...list<any>('pos_shifts')];
  if (branchId && branchId !== 'ALL') {
    shifts = shifts.filter((s) => s.branchId === branchId);
  }
  if (fromDate) {
    const fromMs = new Date(fromDate).getTime();
    if (!Number.isNaN(fromMs)) {
      shifts = shifts.filter((s) => new Date(s.openedAtUtc).getTime() >= fromMs);
    }
  }
  if (toDate) {
    const toMs = new Date(toDate).getTime();
    if (!Number.isNaN(toMs)) {
      shifts = shifts.filter((s) => new Date(s.openedAtUtc).getTime() <= toMs);
    }
  }

  shifts.sort((a, b) => new Date(b.openedAtUtc).getTime() - new Date(a.openedAtUtc).getTime());
  return ok(shifts);
});

register('GET', '/pos/shifts/cashier-eligibility', () => {
  const user = getCurrentDemoUser();
  return ok({
    isAllowed: true,
    isExempt: user?.roleName === 'STORE_OWNER' || user?.roleName === 'ADMIN',
    role: user?.roleName || 'STAFF',
    employeeName: user?.fullName || 'Lê Thị Thu Ngân',
    reason: null,
    isFullTime: true,
    hasClosedShiftToday: false,
    salaryType: 'MONTHLY',
    activeSchedule: {
      scheduleId: 'sched-demo-01',
      shiftCode: 'CA-SANG',
      shiftName: 'Ca Sáng (07:00 - 15:00)',
      plannedStartTime: '07:00',
      plannedEndTime: '15:00',
    },
  });
});

register('POST', '/pos/shifts/open', ({ body }) => {
  const branchId = body?.branchId;
  const tillId = body?.tillId || 'cd5e8d1b-b08b-448d-beff-b85ea5873d52';
  const shiftName = String(body?.shiftName || 'Ca làm việc').trim();
  const openingFloat = Math.max(0, Number(body?.openingFloat ?? 0));

  const shifts = list<any>('pos_shifts');
  const existingOpen = shifts.find(
    (s) =>
      s.branchId === branchId &&
      s.tillId === tillId &&
      (s.status === 'Open' || s.status === 1 || s.status === 'Closing' || s.status === 3)
  );
  if (existingOpen) {
    return fail(400, 'Quầy thu ngân này đang có ca làm việc chưa chốt.', 'SHIFT_ALREADY_OPEN');
  }

  const branch = find<any>('branches', branchId);
  const user = getCurrentDemoUser();
  const prevShift = shifts.find((s) => s.branchId === branchId && (s.status === 'Closed' || s.status === 2));
  const openingFloatExpected = prevShift?.retainedFloatAmount ?? openingFloat;
  const todayStr = dateOnlyFromNow(0);

  const newShift = {
    id: newId('shift'),
    tenantId: user?.tenantId || DEMO_TENANT_ID,
    branchId,
    branchName: branch?.name || 'Chi nhánh',
    tillId,
    shiftCode: `CA-${todayStr.replace(/-/g, '')}-${String(shifts.length + 1).padStart(2, '0')}`,
    shiftName,
    cashierUserId: user?.id || 'a1000000-0000-4000-8000-000000000002',
    cashierName: user?.fullName || 'Thu ngân POS',
    receiverUserId: null,
    prevShiftId: prevShift?.id || null,
    openedAtUtc: new Date().toISOString(),
    closedAtUtc: null,
    openingFloatExpected,
    openingFloat,
    openingDiscrepancy: openingFloat - openingFloatExpected,
    totalCashIn: 0,
    totalCashOut: 0,
    totalCashSales: 0,
    totalBankRevenue: 0,
    totalOrdersCount: 0,
    expectedCash: openingFloat,
    actualCashCounted: null,
    discrepancy: null,
    retainedFloatAmount: 0,
    droppedToSafeAmount: 0,
    handoverStatus: 'PENDING',
    status: 'Open',
    notes: body?.notes || null,
    businessDate: todayStr,
    discrepancyReason: null,
    openedScheduleId: 'sched-demo-01',
    closedScheduleId: null,
    cashMovements: [],
    participants: [
      {
        id: newId('part'),
        shiftId: '',
        userId: user?.id || 'a1000000-0000-4000-8000-000000000002',
        userName: user?.email || 'staff@demo.vn',
        fullName: user?.fullName || 'Thu ngân POS',
        joinedAtUtc: new Date().toISOString(),
        lastActiveAtUtc: new Date().toISOString(),
      },
    ],
    closeConfirmations: [],
  };
  newShift.participants[0].shiftId = newShift.id;

  shifts.unshift(newShift);
  saveDb();

  return ok(newShift, 'Mở ca làm việc thành công.');
});

register('GET', '/pos/cash-movements/pending', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId');
  let movements = list<any>('pos_cash_movements');
  if (branchId && branchId !== 'ALL') {
    movements = movements.filter((m) => m.branchId === branchId);
  }

  const relevant = movements.filter(
    (m) =>
      m.status === 'PendingApproval' ||
      m.status === 2 ||
      ((m.category === 'CASH_DRAW' || m.category === 2) &&
        !m.isConfirmedByOwner &&
        m.status !== 'Cancelled' &&
        m.status !== 'Rejected')
  );

  return ok({
    pendingApprovalsCount: relevant.filter((m) => m.status === 'PendingApproval' || m.status === 2).length,
    unconfirmedDropsCount: relevant.filter(
      (m) => (m.category === 'CASH_DRAW' || m.category === 2) && !m.isConfirmedByOwner
    ).length,
    movements: relevant,
  });
});

register('GET', '/pos/settings/cash-movement', () => {
  const settings = list<any>('pos_cash_settings')[0] || {
    cashOutApprovalThreshold: 200000,
    cashOutShiftTotalLimit: 1000000,
  };
  return ok({
    cashOutApprovalThreshold: Number(settings.cashOutApprovalThreshold ?? 200000),
    cashOutShiftTotalLimit: Number(settings.cashOutShiftTotalLimit ?? 0),
  });
});

register('PUT', '/pos/settings/cash-movement', ({ body }) => {
  const settingsList = list<any>('pos_cash_settings');
  const next = {
    id: 'default',
    tenantId: DEMO_TENANT_ID,
    cashOutApprovalThreshold: Math.max(0, Number(body?.cashOutApprovalThreshold ?? 200000)),
    cashOutShiftTotalLimit: Math.max(0, Number(body?.cashOutShiftTotalLimit ?? 0)),
  };
  if (settingsList.length > 0) {
    Object.assign(settingsList[0], next);
  } else {
    settingsList.push(next);
  }
  saveDb();
  return ok(next, 'Cập nhật hạn mức duyệt chi két thành công.');
});

register('GET', '/pos/shifts/:id', ({ params }) => {
  const shift = list<any>('pos_shifts').find(
    (s) => s.id === params.id || s.shiftCode === params.id
  );
  if (!shift) {
    return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  }
  return ok(shift);
});

register('POST', '/pos/shifts/:shiftId/cash-movements', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) {
    return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  }

  const movementType = body?.movementType === 1 || body?.movementType === 'IN' ? 'IN' : 'OUT';
  const catMap: Record<number, string> = {
    1: 'EXPENSE',
    2: 'CASH_DRAW',
    3: 'CASH_DEPOSIT',
    4: 'DEBT_COLLECT',
  };
  const category = typeof body?.category === 'number' ? catMap[body.category] || 'EXPENSE' : String(body?.category || 'EXPENSE');
  const amount = Math.max(0, Number(body?.amount || 0));
  const settings = list<any>('pos_cash_settings')[0] || { cashOutApprovalThreshold: 200000 };
  const threshold = Number(settings.cashOutApprovalThreshold ?? 200000);

  const needsApproval =
    movementType === 'OUT' && category === 'EXPENSE' && threshold > 0 && amount > threshold;

  const user = getCurrentDemoUser();
  const movement = {
    id: newId('mov'),
    shiftId: shift.id,
    branchId: shift.branchId,
    branchName: shift.branchName,
    movementType,
    category,
    amount,
    reason: String(body?.reason || '').trim(),
    createdByName: body?.createdByName || user?.fullName || 'Thu ngân POS',
    occurredAtUtc: new Date().toISOString(),
    status: needsApproval ? 'PendingApproval' : 'Recorded',
    approvedBy: null,
    approvedAtUtc: null,
    rejectionReason: null,
    isConfirmedByOwner: category !== 'CASH_DRAW',
    confirmedByOwnerAtUtc: null,
  };

  if (movement.status === 'Recorded') {
    if (movementType === 'IN') {
      shift.totalCashIn = Number(shift.totalCashIn || 0) + amount;
      shift.expectedCash = Number(shift.expectedCash || 0) + amount;
    } else {
      shift.totalCashOut = Number(shift.totalCashOut || 0) + amount;
      shift.expectedCash = Math.max(0, Number(shift.expectedCash || 0) - amount);
    }
  }

  shift.cashMovements = [movement, ...(shift.cashMovements || [])];
  list<any>('pos_cash_movements').unshift(movement);
  saveDb();

  return ok(movement, needsApproval ? 'Đã tạo phiếu chi chờ chủ cửa hàng duyệt.' : 'Đã ghi nhận phiếu thu/chi.');
});

function finalizeShiftClose(shift: any, body: any, status: 'Closed' | 'ForceClosed') {
  const actualCashCounted = Number(body?.actualCashCounted ?? shift.expectedCash ?? 0);
  const retainedFloatAmount = Number(body?.retainedFloatAmount ?? 0);
  const droppedToSafeAmount = Number(body?.droppedToSafeAmount ?? Math.max(0, actualCashCounted - retainedFloatAmount));

  shift.status = status;
  shift.closedAtUtc = new Date().toISOString();
  shift.actualCashCounted = actualCashCounted;
  shift.discrepancy = actualCashCounted - Number(shift.expectedCash ?? 0);
  shift.retainedFloatAmount = retainedFloatAmount;
  shift.droppedToSafeAmount = droppedToSafeAmount;
  if (body?.receiverUserId !== undefined) shift.receiverUserId = body.receiverUserId;
  if (body?.notes !== undefined) shift.notes = body.notes;
  if (body?.discrepancyReason !== undefined) shift.discrepancyReason = body.discrepancyReason;
  if (body?.reason) shift.forceCloseReason = body.reason;
  shift.handoverStatus = status === 'ForceClosed' ? 'CONFIRMED' : 'PENDING';

  // Create CASH_DRAW movement for dropped cash so owner cash-control tracks handover
  if (droppedToSafeAmount > 0 && status === 'Closed') {
    const alreadyHasDrop = (shift.cashMovements || []).some(
      (m: any) => m.category === 'CASH_DRAW' && m.amount === droppedToSafeAmount
    );
    if (!alreadyHasDrop) {
      const dropMov = {
        id: newId('mov-drop'),
        shiftId: shift.id,
        branchId: shift.branchId,
        branchName: shift.branchName,
        movementType: 'OUT',
        category: 'CASH_DRAW',
        amount: droppedToSafeAmount,
        reason: `Bàn giao tiền mặt cuối ca ${shift.shiftCode} về két sắt`,
        createdByName: shift.cashierName || 'Thu ngân POS',
        occurredAtUtc: shift.closedAtUtc,
        status: 'Recorded',
        approvedBy: null,
        approvedAtUtc: null,
        rejectionReason: null,
        isConfirmedByOwner: false,
        confirmedByOwnerAtUtc: null,
      };
      shift.cashMovements = [dropMov, ...(shift.cashMovements || [])];
      list<any>('pos_cash_movements').unshift(dropMov);
    }
  }

  saveDb();
  return shift;
}

register('POST', '/pos/shifts/:shiftId/close', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  return ok(finalizeShiftClose(shift, body, 'Closed'), 'Chốt ca làm việc thành công.');
});

register('POST', '/pos/shifts/:shiftId/confirm-close', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  return ok(finalizeShiftClose(shift, body, 'Closed'), 'Xác nhận đóng ca thành công.');
});

register('POST', '/pos/shifts/:shiftId/force-close', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  return ok(finalizeShiftClose(shift, body, 'ForceClosed'), 'Đóng ca cưỡng bức thành công.');
});

register('POST', '/pos/shifts/:shiftId/start-closing', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  const user = getCurrentDemoUser();
  shift.status = 'Closing';
  shift.closingStartedByUserId = user?.id || 'a1000000-0000-4000-8000-000000000002';
  shift.closingStartedAtUtc = new Date().toISOString();
  if (body?.notes) shift.notes = body.notes;
  saveDb();
  return ok(shift);
});

register('POST', '/pos/shifts/:shiftId/cancel-closing', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  shift.status = 'Open';
  shift.closingStartedAtUtc = null;
  if (body?.reason) shift.notes = body.reason;
  saveDb();
  return ok(shift);
});

register('PUT', '/pos/shifts/:shiftId/counted-cash', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  const counted = Number(body?.countedCash ?? 0);
  shift.actualCashCounted = counted;
  shift.discrepancy = counted - Number(shift.expectedCash ?? 0);
  if (body?.notes !== undefined) shift.notes = body.notes;
  saveDb();
  return ok(shift);
});

register('POST', '/pos/shifts/:shiftId/confirm-handover', ({ params, body }) => {
  const shift = list<any>('pos_shifts').find((s) => s.id === params.shiftId);
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');
  const isDisputed = body?.status === 3 || body?.status === 'DISPUTED';
  shift.handoverStatus = isDisputed ? 'DISPUTED' : 'CONFIRMED';
  if (body?.disputeReason) {
    shift.discrepancyReason = body.disputeReason;
  }
  if (!isDisputed) {
    for (const m of shift.cashMovements || []) {
      if (m.category === 'CASH_DRAW') {
        m.isConfirmedByOwner = true;
        m.confirmedByOwnerAtUtc = new Date().toISOString();
      }
    }
    for (const m of list<any>('pos_cash_movements')) {
      if (m.shiftId === shift.id && m.category === 'CASH_DRAW') {
        m.isConfirmedByOwner = true;
        m.confirmedByOwnerAtUtc = new Date().toISOString();
      }
    }
  }
  saveDb();
  return ok(shift, isDisputed ? 'Đã ghi nhận tranh chấp bàn giao ca.' : 'Đã xác nhận bàn giao ca.');
});

register('GET', '/pos/shifts/:shiftId/z-report', ({ params }) => {
  const shift = list<any>('pos_shifts').find(
    (s) => s.id === params.shiftId || s.shiftCode === params.shiftId
  );
  if (!shift) return fail(404, 'Không tìm thấy ca làm việc.', 'SHIFT_NOT_FOUND');

  const cashSales = Number(shift.totalCashSales ?? 0);
  const totalReturnRefunds = Number(shift.totalReturnRefunds ?? 0);
  return ok({
    shiftId: shift.id,
    shiftCode: shift.shiftCode,
    shiftName: shift.shiftName,
    branchId: shift.branchId,
    branchName: shift.branchName,
    tillId: shift.tillId,
    openedAtUtc: shift.openedAtUtc,
    closedAtUtc: shift.closedAtUtc || null,
    openingFloat: Number(shift.openingFloat || 0),
    cashSales,
    totalCashIn: Number(shift.totalCashIn || 0),
    totalCashOut: Number(shift.totalCashOut || 0),
    totalCashSales: cashSales,
    totalBankRevenue: Number(shift.totalBankRevenue || 0),
    totalOrdersCount: Number(shift.totalOrdersCount || 0),
    expectedCashInTill: Number(shift.expectedCash || 0),
    actualCashCounted: shift.actualCashCounted ?? null,
    discrepancy: shift.discrepancy ?? null,
    retainedFloatAmount: Number(shift.retainedFloatAmount || 0),
    droppedToSafeAmount: Number(shift.droppedToSafeAmount || 0),
    handoverStatus: shift.handoverStatus || 'PENDING',
    receiverUserId: shift.receiverUserId || null,
    notes: shift.notes || null,
    cashMovements: shift.cashMovements || [],
    totalReturnRefunds,
    netCashSalesAfterRefunds: cashSales - totalReturnRefunds,
  });
});

function syncMovementInShift(movement: any) {
  const shift = find<any>('pos_shifts', movement.shiftId);
  if (!shift) return;
  shift.cashMovements = (shift.cashMovements || []).map((m: any) =>
    m.id === movement.id ? { ...movement } : m
  );
}

register('POST', '/pos/cash-movements/:movementId/approve', ({ params }) => {
  const mov = list<any>('pos_cash_movements').find((m) => m.id === params.movementId);
  if (!mov) return fail(404, 'Không tìm thấy phiếu thu/chi.', 'MOVEMENT_NOT_FOUND');
  const user = getCurrentDemoUser();
  const wasPending = mov.status === 'PendingApproval' || mov.status === 2;
  mov.status = 'Recorded';
  mov.approvedBy = user?.id || 'a1000000-0000-4000-8000-000000000001';
  mov.approvedAtUtc = new Date().toISOString();

  if (wasPending) {
    const shift = find<any>('pos_shifts', mov.shiftId);
    if (shift) {
      if (mov.movementType === 'IN' || mov.movementType === 1) {
        shift.totalCashIn = Number(shift.totalCashIn || 0) + Number(mov.amount || 0);
        shift.expectedCash = Number(shift.expectedCash || 0) + Number(mov.amount || 0);
      } else {
        shift.totalCashOut = Number(shift.totalCashOut || 0) + Number(mov.amount || 0);
        shift.expectedCash = Math.max(0, Number(shift.expectedCash || 0) - Number(mov.amount || 0));
      }
    }
  }
  syncMovementInShift(mov);
  saveDb();
  return ok(mov, 'Đã phê duyệt phiếu chi.');
});

register('POST', '/pos/cash-movements/:movementId/reject', ({ params, body }) => {
  const mov = list<any>('pos_cash_movements').find((m) => m.id === params.movementId);
  if (!mov) return fail(404, 'Không tìm thấy phiếu thu/chi.', 'MOVEMENT_NOT_FOUND');
  mov.status = 'Rejected';
  mov.rejectionReason = body?.reason || 'Chủ cửa hàng từ chối';
  syncMovementInShift(mov);
  saveDb();
  return ok(mov, 'Đã từ chối phiếu chi.');
});

register('POST', '/pos/cash-movements/:movementId/cancel', ({ params }) => {
  const mov = list<any>('pos_cash_movements').find((m) => m.id === params.movementId);
  if (!mov) return fail(404, 'Không tìm thấy phiếu thu/chi.', 'MOVEMENT_NOT_FOUND');
  mov.status = 'Cancelled';
  syncMovementInShift(mov);
  saveDb();
  return ok(mov, 'Đã hủy yêu cầu chi.');
});

register('POST', '/pos/cash-movements/:movementId/confirm-drop', ({ params }) => {
  const mov = list<any>('pos_cash_movements').find((m) => m.id === params.movementId);
  if (!mov) return fail(404, 'Không tìm thấy phiếu rút két.', 'MOVEMENT_NOT_FOUND');
  mov.isConfirmedByOwner = true;
  mov.confirmedByOwnerAtUtc = new Date().toISOString();
  syncMovementInShift(mov);
  saveDb();
  return ok(mov, 'Đã xác nhận nhận đủ tiền rút két.');
});

register('GET', '/business-days/current', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId') || 'b1000000-0000-4000-8000-000000000001';
  return ok({
    branchId,
    businessDate: dateOnlyFromNow(0),
    businessDayStartTime: '06:00',
  });
});

register('GET', '/business-days/preview', ({ queryObject }) => {
  const branchId = getQueryParam(queryObject, 'branchId', 'BranchId') || 'b1000000-0000-4000-8000-000000000001';
  const businessDate = getQueryParam(queryObject, 'businessDate', 'BusinessDate') || dateOnlyFromNow(0);

  const shifts = list<any>('pos_shifts').filter(
    (s) => s.branchId === branchId && (s.businessDate === businessDate || String(s.openedAtUtc || '').startsWith(businessDate))
  );
  const orders = list<any>('pos_orders').filter(
    (o) =>
      o.branchId === branchId &&
      o.status === 'Completed' &&
      String(o.orderDate || '').startsWith(businessDate) &&
      !String(o.orderCode || '').startsWith('DT')
  );

  const totalCashSales = orders
    .filter((o) => o.paymentMethod === 'CASH')
    .reduce((s, o) => s + Number(o.finalAmount || 0), 0);
  const totalBankSales = orders
    .filter((o) => o.paymentMethod === 'BANK' || o.paymentMethod === 'VIETQR')
    .reduce((s, o) => s + Number(o.finalAmount || 0), 0);
  const totalCashIn = shifts.reduce((s, sh) => s + Number(sh.totalCashIn || 0), 0);
  const totalCashOut = shifts.reduce((s, sh) => s + Number(sh.totalCashOut || 0), 0);
  const totalRetainedFloat = shifts.reduce((s, sh) => s + Number(sh.retainedFloatAmount || 0), 0);
  const totalDroppedToSafe = shifts.reduce((s, sh) => s + Number(sh.droppedToSafeAmount || 0), 0);

  const blockers: any[] = [];
  for (const sh of shifts) {
    if (sh.status === 'Open' || sh.status === 1 || sh.status === 'Closing' || sh.status === 3) {
      blockers.push({
        code: 'OPEN_SHIFT',
        entityType: 'SHIFT',
        entityId: sh.id,
        displayName: `Ca chưa chốt: ${sh.shiftCode}`,
        amount: sh.expectedCash,
        status: sh.status,
        actionPath: '/pos/shifts',
      });
    } else if (sh.handoverStatus === 'PENDING' || sh.handoverStatus === 1) {
      blockers.push({
        code: 'PENDING_HANDOVER',
        entityType: 'SHIFT',
        entityId: sh.id,
        displayName: `Ca chờ duyệt bàn giao: ${sh.shiftCode}`,
        amount: sh.droppedToSafeAmount,
        status: 'PENDING',
        actionPath: '/pos/shifts',
      });
    }
  }

  return ok({
    branchId,
    businessDate,
    periodStartUtc: `${businessDate}T00:00:00.000Z`,
    periodEndUtc: `${businessDate}T23:59:59.999Z`,
    totalCashSales,
    totalBankSales,
    totalCashIn,
    totalCashOut,
    safeReturnRefunds: 0,
    shiftReturnRefunds: 0,
    totalRetainedFloat,
    totalDroppedToSafe,
    funds: [
      {
        fundId: `safe-${branchId}`,
        fundName: 'Két sắt chi nhánh',
        fundType: 'SAFE',
        expectedCash: totalDroppedToSafe + orders.filter((o) => !o.shiftId && o.paymentMethod === 'CASH').reduce((s, o) => s + Number(o.finalAmount || 0), 0),
        requiresPhysicalCount: true,
        isInTransit: false,
      },
    ],
    blockers,
    previewToken: `eod-token-${branchId}-${businessDate}`,
  });
});

register('POST', '/business-days/close', ({ body }) => {
  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const businessDate = body?.businessDate || dateOnlyFromNow(0);
  const closings = list<any>('pos_business_day_closings');
  const prevVersions = closings.filter((c) => c.branchId === branchId && c.businessDate === businessDate);
  prevVersions.forEach((c) => {
    c.isActive = false;
  });

  const orders = list<any>('pos_orders').filter(
    (o) => o.branchId === branchId && o.status === 'Completed' && String(o.orderDate || '').startsWith(businessDate)
  );
  const totalCashSales = orders
    .filter((o) => o.paymentMethod === 'CASH')
    .reduce((s, o) => s + Number(o.finalAmount || 0), 0);
  const totalBankSales = orders
    .filter((o) => o.paymentMethod === 'BANK' || o.paymentMethod === 'VIETQR')
    .reduce((s, o) => s + Number(o.finalAmount || 0), 0);

  const version = prevVersions.length + 1;
  const referenceCode = `EOD-${businessDate.replace(/-/g, '')}-V${version}`;
  const closing = {
    id: newId('eod'),
    branchId,
    businessDate,
    version,
    status: 'CLOSED',
    isActive: true,
    supersedesClosingId: prevVersions[0]?.id || null,
    referenceCode,
    totalCashSales,
    totalBankSales,
    totalCashIn: 0,
    totalCashOut: 0,
    totalDiscrepancy: 0,
    closedAtUtc: new Date().toISOString(),
    reopenedAtUtc: null,
    reopenedByUserId: null,
    reopenReason: null,
  };
  closings.unshift(closing);
  saveDb();

  return ok({
    id: closing.id,
    status: closing.status,
    totalCashSales,
    totalBankSales,
    cashDiscrepancy: 0,
    referenceCode,
  });
});

register('GET', '/business-days/:branchId/:businessDate/history', ({ params }) => {
  const items = list<any>('pos_business_day_closings').filter(
    (c) => c.branchId === params.branchId && c.businessDate === params.businessDate
  );
  return ok(items);
});

register('POST', '/business-days/:id/reopen', ({ params, body }) => {
  const closing = list<any>('pos_business_day_closings').find((c) => c.id === params.id);
  if (!closing) return fail(404, 'Không tìm thấy bản ghi chốt ngày.', 'EOD_NOT_FOUND');
  const user = getCurrentDemoUser();
  closing.status = 'REOPENED';
  closing.isActive = false;
  closing.reopenedAtUtc = new Date().toISOString();
  closing.reopenedByUserId = user?.id || 'a1000000-0000-4000-8000-000000000001';
  closing.reopenReason = body?.reason || 'Mở lại ngày kinh doanh';
  saveDb();
  return ok(closing);
});

// ============================================================================
// 4. VIETQR / SEPAY PAYMENT CONFIG & REALTIME POLLING
// ============================================================================

register('GET', '/payments/config', ({ headers }) => {
  const tenantId = getHeader(headers, 'X-Tenant-Id') || DEMO_TENANT_ID;
  const cfg = getOrCreatePaymentConfig(tenantId);
  return {
    tenantId: cfg.tenantId,
    tenantPrefix: cfg.tenantPrefix || 'MT01',
    bankCode: cfg.bankCode,
    bankName: cfg.bankName,
    bankAccountNumber: cfg.bankAccountNumber,
    bankAccountName: cfg.bankAccountName,
    sepayApiKeyMasked: cfg.sepayApiKeyMasked || '',
    hasApiKey: Boolean(cfg.hasApiKey),
    isEncryptedAtRest: true,
    webhookUrl: cfg.webhookUrl,
    isActive: cfg.isActive !== false,
    paymentAccounts: cfg.paymentAccounts || [],
  };
});

function handleSavePaymentConfig({ body, headers }: { body: any; headers: Record<string, any> }) {
  const tenantId = body?.tenantId || getHeader(headers, 'X-Tenant-Id') || DEMO_TENANT_ID;
  const cfg = getOrCreatePaymentConfig(tenantId);

  const bankCode = String(body?.bankCode || cfg.bankCode || 'MB').trim();
  const bankName = String(body?.bankName || cfg.bankName || bankCode).trim();
  const bankAccountNumber = String(body?.bankAccountNumber || cfg.bankAccountNumber || '').trim();
  const bankAccountName = String(body?.bankAccountName || cfg.bankAccountName || '').trim().toUpperCase();
  const branchIds: string[] = Array.isArray(body?.branchIds) ? body.branchIds : [];
  const isActive = body?.isActive !== false;

  cfg.bankCode = bankCode;
  cfg.bankName = bankName;
  cfg.bankAccountNumber = bankAccountNumber;
  cfg.bankAccountName = bankAccountName;
  cfg.isActive = isActive;
  if (body?.tenantPrefix) cfg.tenantPrefix = String(body.tenantPrefix).trim();

  if (body?.sepayApiKey && !String(body.sepayApiKey).includes('••••')) {
    cfg.sepayApiKey = String(body.sepayApiKey).trim();
    cfg.sepayApiKeyMasked = maskApiKey(cfg.sepayApiKey);
    cfg.hasApiKey = true;
  }

  // Ensure each branch has at most 1 active receiving account
  const accounts: any[] = Array.isArray(cfg.paymentAccounts) ? cfg.paymentAccounts : [];
  for (const acc of accounts) {
    acc.branchIds = (acc.branchIds || []).filter((id: string) => !branchIds.includes(id));
  }

  let targetAcc = accounts.find(
    (a) =>
      (body?.paymentAccountId && a.paymentAccountId === body.paymentAccountId) ||
      (a.bankCode === bankCode && a.bankAccountNumber === bankAccountNumber)
  );
  if (!targetAcc) {
    targetAcc = {
      paymentAccountId: body?.paymentAccountId || newId('pa'),
      bankCode,
      bankName,
      bankAccountNumber,
      bankAccountName,
      branchIds,
      isActive,
    };
    accounts.push(targetAcc);
  } else {
    targetAcc.bankName = bankName;
    targetAcc.bankAccountName = bankAccountName;
    targetAcc.branchIds = branchIds;
    targetAcc.isActive = isActive;
  }
  cfg.paymentAccounts = accounts;
  saveDb();

  return {
    success: true,
    message: 'Đã mã hóa AES-256 và lưu cấu hình tài khoản thanh toán thành công!',
    tenantId: cfg.tenantId,
    tenantPrefix: cfg.tenantPrefix || 'MT01',
    bankCode: cfg.bankCode,
    bankName: cfg.bankName,
    bankAccountNumber: cfg.bankAccountNumber,
    bankAccountName: cfg.bankAccountName,
    sepayApiKeyMasked: cfg.sepayApiKeyMasked,
    hasApiKey: Boolean(cfg.hasApiKey),
    webhookUrl: cfg.webhookUrl,
    isActive: cfg.isActive,
    paymentAccountId: targetAcc.paymentAccountId,
    branchIds,
  };
}

register('POST', '/payments/config', handleSavePaymentConfig);
register('PUT', '/payments/config', handleSavePaymentConfig);

register('GET', '/payments/sepay-bank-accounts', ({ headers }) => {
  const tenantId = getHeader(headers, 'X-Tenant-Id') || DEMO_TENANT_ID;
  const cfg = getOrCreatePaymentConfig(tenantId);
  if (!cfg.hasApiKey) {
    return fail(400, 'Chưa cấu hình SePay API Key để đồng bộ tài khoản.', 'SEPAY_KEY_MISSING');
  }
  return {
    success: true,
    message: 'Đã đồng bộ danh sách tài khoản ngân hàng liên kết từ SePay!',
    accounts: cfg.linkedAccounts || [],
  };
});

register('POST', '/payments/revoke-key', ({ headers }) => {
  const tenantId = getHeader(headers, 'X-Tenant-Id') || DEMO_TENANT_ID;
  const cfg = getOrCreatePaymentConfig(tenantId);
  cfg.sepayApiKey = '';
  cfg.sepayApiKeyMasked = '';
  cfg.hasApiKey = false;
  saveDb();
  return {
    success: true,
    message: 'Đã thu hồi khẩn cấp SePay API Key cũ thành công! Vui lòng nhập API Key mới.',
  };
});

register('GET', '/payments/public-qr-config', ({ queryObject, headers }) => {
  const tenantId = getQueryParam(queryObject, 'tenantId') || getHeader(headers, 'X-Tenant-Id') || DEMO_TENANT_ID;
  const branchId = getQueryParam(queryObject, 'branchId');
  const cfg = getOrCreatePaymentConfig(tenantId);

  const accounts: any[] = Array.isArray(cfg.paymentAccounts) ? cfg.paymentAccounts : [];
  const branchAccount =
    (branchId && accounts.find((a) => Array.isArray(a.branchIds) && a.branchIds.includes(branchId))) ||
    accounts[0];

  const isActive = branchAccount ? branchAccount.isActive !== false && cfg.isActive !== false : cfg.isActive !== false;

  return {
    paymentAccountId: branchAccount?.paymentAccountId || 'pa-mb-01',
    bankCode: branchAccount?.bankCode || cfg.bankCode,
    bankName: branchAccount?.bankName || cfg.bankName,
    bankAccountNumber: branchAccount?.bankAccountNumber || cfg.bankAccountNumber,
    bankAccountName: branchAccount?.bankAccountName || cfg.bankAccountName,
    tenantPrefix: cfg.tenantPrefix || 'MT01',
    isActive,
    isSepayEnabled: Boolean(cfg.hasApiKey),
    verificationMode: cfg.hasApiKey ? 'SEPAY_AUTO' : 'MANUAL',
  };
});

register('GET', '/payments/check-order/:orderCode', ({ params }) => {
  const orderCode = decodeURIComponent(params.orderCode || '').trim();
  const order = list<any>('pos_orders').find(
    (o) => String(o.orderCode || '').toLowerCase() === orderCode.toLowerCase()
  );

  if (!order) {
    return {
      orderCode,
      status: 'PendingPayment',
      paymentStatus: 'PENDING',
      isPaid: false,
      finalAmount: 0,
      depositAmount: 0,
      remainingAmount: 0,
    };
  }

  if (order.status === 'Completed' || order.paymentStatus === 'PAID') {
    return {
      orderCode: order.orderCode,
      status: 'Completed',
      paymentStatus: 'PAID',
      isPaid: true,
      finalAmount: Number(order.finalAmount || 0),
      depositAmount: Number(order.finalAmount || 0),
      remainingAmount: 0,
    };
  }

  // Demo auto-reconciliation simulation: after 4 polling checks (~10s) on a PendingPayment order
  // when SePay auto mode is enabled, simulate incoming VietQR webhook confirmation.
  const cfg = getOrCreatePaymentConfig(order.tenantId);
  if (order.status === 'PendingPayment' && cfg.hasApiKey) {
    order._qrPollCount = Number(order._qrPollCount || 0) + 1;
    if (order._qrPollCount >= 5) {
      order.status = 'Completed';
      order.paymentStatus = 'PAID';
      order.depositAmount = Number(order.finalAmount || 0);
      order.remainingAmount = 0;
      order.paidAtUtc = new Date().toISOString();
      applyPaidEffectsToOrderAndShift(order);
      saveDb();

      return {
        orderCode: order.orderCode,
        status: 'Completed',
        paymentStatus: 'PAID',
        isPaid: true,
        finalAmount: Number(order.finalAmount || 0),
        depositAmount: Number(order.finalAmount || 0),
        remainingAmount: 0,
      };
    }
    saveDb();
  }

  return {
    orderCode: order.orderCode,
    status: order.status,
    paymentStatus: order.paymentStatus || 'PENDING',
    isPaid: false,
    finalAmount: Number(order.finalAmount || 0),
    depositAmount: Number(order.depositAmount || 0),
    remainingAmount: Math.max(0, Number(order.finalAmount || 0) - Number(order.depositAmount || 0)),
  };
});
