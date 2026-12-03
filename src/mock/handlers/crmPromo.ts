import { register } from '../router';
import {
  fail,
  find,
  getDb,
  insert,
  list,
  ok,
  paginate,
  remove,
  registerSeed,
  saveDb,
  setCollection,
  update,
} from '../db';
import { DEMO_TENANT_ID } from '../seed/core';
import { seedCrmPromo, type CustomerDebtLogRecord } from '../seed/crmPromo';
import type {
  CustomerDto,
  CustomerDebtPaymentSummary,
  CustomerInvoiceSummary,
  MembershipTier,
} from '../../features/customer-crm/types/customer.types';
import type {
  CartGiftItemDto,
  CartItemDiscountDto,
  EvaluateCartRequest,
  EvaluateCartResponse,
  LoyaltyConfigDto,
  LoyaltyLedgerDto,
  PromotionDto,
  ValidateVoucherResponse,
  VoucherBatchDto,
  VoucherCodeDto,
} from '../../features/promotion/api/promotionApi';
import type { MembershipTierRule } from '../../features/promotion/types/promotion.types';
import type { NotificationItem } from '../../features/notifications/types';

registerSeed(seedCrmPromo);

// ============================================================================
// Helpers
// ============================================================================

function toLocalDateKey(raw?: string): string {
  if (!raw) return '';
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw)) {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    }
  }
  return raw.slice(0, 10);
}

function getTodayDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function normalizeTier(tier?: string): MembershipTier {
  const raw = (tier || '').trim();
  if (!raw) return 'Standard';
  const upper = raw.toUpperCase();
  if (upper === 'PLATINUM' || upper === 'VIP' || upper === 'DIAMOND') return 'VIP';
  if (upper === 'GOLD') return 'Gold';
  if (upper === 'SILVER') return 'Silver';
  return 'Standard';
}

function getCustomerDebt(c: any): number {
  return Math.max(0, Number(c?.currentDebtAR ?? c?.currentDebt ?? c?.debtAmount ?? 0));
}

function toCustomerDto(c: any, includeDetails = false): CustomerDto {
  const debt = getCustomerDebt(c);
  const dto: CustomerDto = {
    id: c.id,
    tenantId: c.tenantId || DEMO_TENANT_ID,
    customerCode: c.customerCode || c.code,
    phoneNumber: c.phoneNumber || c.phone || '',
    fullName: c.fullName || c.name || '',
    email: c.email || undefined,
    address: c.address || undefined,
    loyaltyPoints: Number(c.loyaltyPoints ?? 0),
    membershipTier: normalizeTier(c.membershipTier),
    currentDebtAR: debt,
    totalSpending: Number(c.totalSpending ?? c.totalSpent ?? 0),
    status: String(c.status || '').toUpperCase() === 'INACTIVE' ? 'Inactive' : 'Active',
    createdAt: c.createdAt || new Date().toISOString(),
  };

  if (includeDetails) {
    const logs = list<CustomerDebtLogRecord>('customerDebtLogs')
      .filter((l) => l.customerId === c.id)
      .sort((a, b) => (b.occurredAtUtc || '').localeCompare(a.occurredAtUtc || ''));

    const invoices: CustomerInvoiceSummary[] = logs
      .filter((l) => l.entryType === 'DebtIncurred')
      .map((l) => ({
        id: l.referenceCode || l.entryCode,
        date: l.occurredAtUtc ? new Date(l.occurredAtUtc).toLocaleDateString('vi-VN') : '',
        amount: l.amount,
        status: 'Debt' as const,
      }));

    const payments: CustomerDebtPaymentSummary[] = logs
      .filter((l) => l.entryType === 'DebtRepayment')
      .map((l) => ({
        id: l.referenceCode || l.entryCode,
        date: l.occurredAtUtc ? new Date(l.occurredAtUtc).toLocaleDateString('vi-VN') : '',
        amount: l.amount,
        method:
          (l.paymentMethod || '').toUpperCase().includes('QR') ||
          (l.paymentMethod || '').toUpperCase().includes('BANK')
            ? ('VietQR' as const)
            : ('Cash' as const),
        staffName: l.staffName || 'Thu ngân',
        note: l.description,
      }));

    dto.invoices = invoices;
    dto.payments = payments;
  }

  return dto;
}

function computePromotionStatus(promo: PromotionDto): 'ACTIVE' | 'UPCOMING' | 'PAUSED' | 'EXPIRED' {
  const today = getTodayDateKey();
  const start = toLocalDateKey(promo.startDate);
  const end = toLocalDateKey(promo.endDate);
  if (end && today > end) return 'EXPIRED';
  if (!promo.isActive) return 'PAUSED';
  if (start && today < start) return 'UPCOMING';
  return 'ACTIVE';
}

function parsePromotionTiers(promo: PromotionDto): any[] {
  if (promo.description && promo.description.includes('[TIERS_JSON]')) {
    const match = promo.description.match(/\[TIERS_JSON\]([\s\S]*?)\[\/TIERS_JSON\]/);
    if (match?.[1]) {
      try {
        const parsed = JSON.parse(match[1]);
        if (Array.isArray(parsed)) return parsed;
      } catch {
        // ignore malformed JSON
      }
    }
  }
  return [];
}

function formatMoneyVn(val: number): string {
  return `${Math.round(val).toLocaleString('vi-VN')} đ`;
}

function randomCodeSuffix(len = 5): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function generateVoucherCodesForBatch(batchId: string, prefix: string, quantity: number): VoucherCodeDto[] {
  const existingCodes = new Set(list<VoucherCodeDto>('voucherCodes').map((c) => c.code.toUpperCase()));
  const cleanPrefix = (prefix || 'VC').trim().toUpperCase();
  const now = new Date().toISOString();
  const created: VoucherCodeDto[] = [];

  for (let i = 0; i < quantity; i++) {
    let code = `${cleanPrefix}-${randomCodeSuffix(5)}`;
    let guard = 0;
    while (existingCodes.has(code.toUpperCase()) && guard < 20) {
      code = `${cleanPrefix}-${randomCodeSuffix(6)}`;
      guard++;
    }
    existingCodes.add(code.toUpperCase());
    created.push({
      id: `vc-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
      promotionId: batchId,
      code,
      status: 'UNUSED',
      createdAt: now,
    });
  }
  return created;
}

function evaluateVoucherAgainstCart(
  codeRaw: string,
  cartTotal: number,
  hasOtherPromotions?: boolean
): ValidateVoucherResponse {
  const code = (codeRaw || '').trim().toUpperCase();
  if (!code) {
    return { isValid: false, message: 'Vui lòng nhập mã voucher', discountAmount: 0 };
  }

  const vc = list<VoucherCodeDto>('voucherCodes').find((c) => c.code.toUpperCase() === code);
  if (!vc) {
    return { isValid: false, message: 'Mã voucher không tồn tại', discountAmount: 0 };
  }

  if (vc.status === 'USED') {
    return { isValid: false, message: 'Mã voucher đã được sử dụng', discountAmount: 0, code: vc.code };
  }
  if (vc.status === 'EXPIRED') {
    return { isValid: false, message: 'Mã voucher đã hết hạn sử dụng', discountAmount: 0, code: vc.code };
  }
  if (vc.status === 'LOCKED') {
    return { isValid: false, message: 'Mã voucher đang bị khóa', discountAmount: 0, code: vc.code };
  }

  const batch = find<VoucherBatchDto>('voucherBatches', vc.promotionId);
  if (!batch) {
    return { isValid: false, message: 'Đợt phát hành voucher không tồn tại', discountAmount: 0, code: vc.code };
  }

  const today = getTodayDateKey();
  const start = toLocalDateKey(batch.startDate);
  const end = toLocalDateKey(batch.endDate);

  if (batch.status === 'PAUSED') {
    return { isValid: false, message: 'Đợt voucher đang tạm dừng lưu hành', discountAmount: 0, code: vc.code };
  }
  if (batch.status === 'EXPIRED' || (end && today > end)) {
    return { isValid: false, message: 'Mã voucher đã hết hạn sử dụng', discountAmount: 0, code: vc.code };
  }
  if (start && today < start) {
    return { isValid: false, message: 'Mã voucher chưa đến thời gian áp dụng', discountAmount: 0, code: vc.code };
  }
  if (hasOtherPromotions && batch.allowWithPromotions === false) {
    return {
      isValid: false,
      message: 'Mã voucher này không áp dụng đồng thời với chương trình khuyến mãi khác',
      discountAmount: 0,
      code: vc.code,
      allowWithPromotions: false,
    };
  }
  if (cartTotal < (batch.minOrderValue || 0)) {
    return {
      isValid: false,
      message: `Đơn hàng cần tối thiểu ${formatMoneyVn(batch.minOrderValue)} để áp dụng mã này`,
      discountAmount: 0,
      code: vc.code,
    };
  }

  let discountAmount = 0;
  if (batch.discountType === 'PERCENT') {
    discountAmount = Math.round((cartTotal * batch.discountValue) / 100);
    if (batch.maxDiscountAmount && batch.maxDiscountAmount > 0) {
      discountAmount = Math.min(discountAmount, batch.maxDiscountAmount);
    }
  } else {
    discountAmount = batch.discountValue;
  }
  discountAmount = Math.max(0, Math.min(cartTotal, Math.round(discountAmount)));

  return {
    isValid: true,
    message: 'Mã voucher hợp lệ',
    discountAmount,
    code: vc.code,
    promotionId: batch.id,
    promotionName: batch.name,
    discountType: batch.discountType,
    discountValue: batch.discountValue,
    allowWithPromotions: batch.allowWithPromotions ?? true,
  };
}

// ============================================================================
// 1. Customer CRM & Debt Endpoints (customerApi.ts)
// ============================================================================

// GET /customers
register('GET', '/customers', ({ queryObject }) => {
  const search = String(queryObject.search || '').trim().toLowerCase();
  const tier = String(queryObject.tier || '').trim();
  const debtStatus = String(queryObject.debtStatus || '').trim().toUpperCase();

  let items = list<any>('customers').map((c) => toCustomerDto(c));

  if (search) {
    items = items.filter(
      (c) =>
        c.fullName.toLowerCase().includes(search) ||
        c.phoneNumber.toLowerCase().includes(search) ||
        (c.customerCode || '').toLowerCase().includes(search) ||
        (c.email || '').toLowerCase().includes(search) ||
        (c.address || '').toLowerCase().includes(search)
    );
  }

  if (tier && tier !== 'ALL') {
    const targetTier = normalizeTier(tier);
    items = items.filter((c) => c.membershipTier === targetTier || c.membershipTier.toLowerCase() === tier.toLowerCase());
  }

  if (debtStatus === 'DEBT') {
    items = items.filter((c) => c.currentDebtAR > 0);
  } else if (debtStatus === 'NO_DEBT') {
    items = items.filter((c) => c.currentDebtAR <= 0);
  }

  return ok(items);
});

// GET /customers/debts/summary
register('GET', '/customers/debts/summary', () => {
  const customers = list<any>('customers');
  const totalCustomers = customers.length;
  let totalDebtAR = 0;
  let debtorCount = 0;
  let totalLoyaltyPoints = 0;

  for (const c of customers) {
    const debt = getCustomerDebt(c);
    totalDebtAR += debt;
    if (debt > 0) debtorCount += 1;
    totalLoyaltyPoints += Number(c.loyaltyPoints ?? 0);
  }

  return ok({
    totalCustomers,
    totalDebtAR,
    debtorCount,
    totalLoyaltyPoints,
  });
});

// GET /customers/debt/ledger/:customerId
register('GET', '/customers/debt/ledger/:customerId', ({ params }) => {
  const customerId = params.customerId;
  const customer = find<any>('customers', customerId);
  const logs = list<CustomerDebtLogRecord>('customerDebtLogs')
    .filter((l) => l.customerId === customerId)
    .sort((a, b) => (b.occurredAtUtc || '').localeCompare(a.occurredAtUtc || ''));

  const totalIncreased = logs
    .filter((l) => l.entryType === 'DebtIncurred')
    .reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const totalDecreased = logs
    .filter((l) => l.entryType === 'DebtRepayment' || l.entryType === 'GoodsReturnOffset')
    .reduce((sum, l) => sum + Number(l.amount || 0), 0);
  const currentBalance = customer ? getCustomerDebt(customer) : Math.max(0, totalIncreased - totalDecreased);
  const totalCount = logs.length;

  const result = logs.map((l) => ({
    ...l,
    totalIncreased,
    totalDecreased,
    currentBalance,
    totalCount,
  }));

  return ok(result);
});

// POST /customers/debt/repay
register('POST', '/customers/debt/repay', ({ body, headers }) => {
  const idempotencyKey =
    headers?.['Idempotency-Key'] ||
    headers?.['idempotency-key'] ||
    undefined;

  if (idempotencyKey) {
    const existing = list<CustomerDebtLogRecord>('customerDebtLogs').find(
      (l) => l.idempotencyKey && l.idempotencyKey === idempotencyKey
    );
    if (existing) {
      return ok({
        debtEntryId: existing.id,
        remainingDebt: existing.balanceAfter,
      });
    }
  }

  const customerId = body?.customerId;
  const amount = Number(body?.amount || 0);
  const customer = find<any>('customers', customerId);

  if (!customer) {
    return fail(404, 'Không tìm thấy khách hàng.', 'CUSTOMER_NOT_FOUND');
  }
  if (!Number.isFinite(amount) || amount <= 0) {
    return fail(400, 'Số tiền thu nợ phải lớn hơn 0 VNĐ.', 'INVALID_AMOUNT');
  }

  const currentDebt = getCustomerDebt(customer);
  if (amount > currentDebt) {
    return fail(400, 'Số tiền thu vượt quá dư nợ hiện tại của khách hàng.', 'AMOUNT_EXCEEDS_DEBT');
  }

  const remainingDebt = Math.max(0, currentDebt - amount);
  const isCash = Number(body?.paymentSourceType) === 1;
  const paymentMethod = isCash ? 'Cash' : 'VietQR';
  const entryCode = `CDE-${Date.now().toString().slice(-6)}`;
  const refCode = body?.referenceCode || `PTN-${Date.now().toString().slice(-6)}`;

  update<any>('customers', customer.id, {
    currentDebtAR: remainingDebt,
    currentDebt: remainingDebt,
    debtAmount: remainingDebt,
  });

  const newLog = insert<CustomerDebtLogRecord>('customerDebtLogs', {
    id: `cdl-${Date.now()}`,
    entryCode,
    customerId: customer.id,
    entryType: 'DebtRepayment',
    amount,
    balanceBefore: currentDebt,
    balanceAfter: remainingDebt,
    referenceCode: refCode,
    description: body?.notes || `Thu hồi công nợ khách hàng (${paymentMethod})`,
    occurredAtUtc: new Date().toISOString(),
    paymentMethod,
    staffName: 'Thu ngân',
    idempotencyKey,
  });

  saveDb();

  return ok({
    debtEntryId: newLog.id,
    remainingDebt,
  });
});

// GET /customers/:id
register('GET', '/customers/:id', ({ params }) => {
  const customer = find<any>('customers', params.id);
  if (!customer) {
    return fail(404, 'Không tìm thấy khách hàng.', 'NOT_FOUND');
  }
  return ok(toCustomerDto(customer, true));
});

// POST /customers
register('POST', '/customers', ({ body }) => {
  const phoneNumber = String(body?.phoneNumber || body?.phone || '').trim();
  const fullName = String(body?.fullName || body?.name || '').trim();

  if (!fullName || !phoneNumber) {
    return fail(400, 'Vui lòng nhập đầy đủ họ tên và số điện thoại khách hàng.', 'VALIDATION_ERROR');
  }

  const existing = list<any>('customers').find(
    (c) => String(c.phoneNumber || c.phone || '').trim() === phoneNumber
  );
  if (existing) {
    return fail(400, `Số điện thoại ${phoneNumber} đã tồn tại trên hệ thống.`, 'DUPLICATE_PHONE');
  }

  const nextIndex = list<any>('customers').length + 1;
  const code = `KH-${String(nextIndex).padStart(4, '0')}`;
  const tier = normalizeTier(body?.membershipTier);

  const created = insert<any>('customers', {
    id: `cust-${Date.now()}`,
    tenantId: DEMO_TENANT_ID,
    code,
    customerCode: code,
    name: fullName,
    fullName,
    phone: phoneNumber,
    phoneNumber,
    email: body?.email ? String(body.email).trim() : null,
    address: body?.address ? String(body.address).trim() : null,
    group: 'Khách hàng mới',
    loyaltyPoints: 0,
    membershipTier: tier,
    totalSpent: 0,
    totalSpending: 0,
    totalOrders: 0,
    currentDebt: 0,
    debtAmount: 0,
    currentDebtAR: 0,
    debtLimit: 2000000,
    status: 'ACTIVE',
    createdAt: new Date().toISOString(),
  });

  return ok(toCustomerDto(created));
});

// PUT /customers/:id
register('PUT', '/customers/:id', ({ params, body }) => {
  const existing = find<any>('customers', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy khách hàng.', 'NOT_FOUND');
  }

  const patch: Record<string, any> = {};
  if (body?.fullName !== undefined) {
    const cleanName = String(body.fullName).trim();
    patch.fullName = cleanName;
    patch.name = cleanName;
  }
  if (body?.email !== undefined) {
    patch.email = body.email ? String(body.email).trim() : null;
  }
  if (body?.address !== undefined) {
    patch.address = body.address ? String(body.address).trim() : null;
  }
  if (body?.membershipTier !== undefined) {
    patch.membershipTier = normalizeTier(body.membershipTier);
  }

  const updated = update<any>('customers', params.id, patch);
  return ok(toCustomerDto(updated || existing));
});

// ============================================================================
// 2. Promotion Endpoints (promotionApi.ts)
// ============================================================================

// GET /promotions
register('GET', '/promotions', ({ queryObject }) => {
  const searchTerm = String(queryObject.searchTerm || '').trim().toLowerCase();
  const type = String(queryObject.type || '').trim();
  const status = String(queryObject.status || '').trim();
  const pageIndex = Number(queryObject.pageIndex) || 1;
  const pageSize = Number(queryObject.pageSize) || 50;

  let items = list<PromotionDto>('promotions');

  if (searchTerm) {
    items = items.filter(
      (p) =>
        p.promotionCode.toLowerCase().includes(searchTerm) ||
        p.promotionName.toLowerCase().includes(searchTerm)
    );
  }

  if (type && type !== 'ALL') {
    items = items.filter((p) => p.type === type);
  }

  if (status && status !== 'ALL') {
    items = items.filter((p) => computePromotionStatus(p) === status);
  }

  return ok(paginate(items, pageIndex, pageSize));
});

// POST /promotions/evaluate-cart
register('POST', '/promotions/evaluate-cart', ({ body }) => {
  const req = (body || {}) as EvaluateCartRequest;
  const items = Array.isArray(req.items) ? req.items : [];
  const subTotal = Math.max(0, Number(req.subTotal) || 0);
  const branchId = (req.branchId || '').trim().toLowerCase();

  const today = getTodayDateKey();
  const activePromos = list<PromotionDto>('promotions').filter((p) => {
    if (!p.isActive) return false;
    const start = toLocalDateKey(p.startDate);
    const end = toLocalDateKey(p.endDate);
    if (start && today < start) return false;
    if (end && today > end) return false;
    if (p.budgetLimit && p.totalDiscountGiven >= p.budgetLimit) return false;
    if (branchId && p.targetBranches && !p.targetBranches.toUpperCase().includes('ALL')) {
      const allowed = p.targetBranches.split(',').map((b) => b.trim().toLowerCase());
      if (!allowed.includes(branchId)) return false;
    }
    return true;
  });

  let bestOrderDiscount = 0;
  let bestOrderPromo: PromotionDto | null = null;
  const appliedPromotions: string[] = [];
  const giftItems: CartGiftItemDto[] = [];
  const itemDiscounts: CartItemDiscountDto[] = [];
  let itemDiscountTotal = 0;

  for (const promo of activePromos) {
    if (promo.type === 'ORDER_DISCOUNT' || promo.type === 'PERCENT' || promo.type === 'FIXED_AMOUNT') {
      const tiers = parsePromotionTiers(promo);
      let promoDiscount = 0;

      if (tiers.length > 0) {
        const qualifyingTiers = tiers.filter((t) => subTotal >= Number(t.minOrderValue || 0));
        if (qualifyingTiers.length > 0) {
          const topTier = qualifyingTiers.sort(
            (a, b) => Number(b.minOrderValue || 0) - Number(a.minOrderValue || 0)
          )[0];
          const val = Number(topTier.discountValue || 0);
          if (topTier.discountType === 'FIXED_AMOUNT') {
            promoDiscount = val;
          } else {
            promoDiscount = Math.round((subTotal * val) / 100);
            if (topTier.maxDiscount && Number(topTier.maxDiscount) > 0) {
              promoDiscount = Math.min(promoDiscount, Number(topTier.maxDiscount));
            }
          }
        }
      } else if (subTotal >= (promo.minOrderValue || 0)) {
        if (promo.type === 'FIXED_AMOUNT') {
          promoDiscount = promo.discountValue;
        } else {
          promoDiscount = Math.round((subTotal * promo.discountValue) / 100);
          if (promo.maxDiscountAmount && promo.maxDiscountAmount > 0) {
            promoDiscount = Math.min(promoDiscount, promo.maxDiscountAmount);
          }
        }
      }

      promoDiscount = Math.min(subTotal, Math.max(0, promoDiscount));
      if (promoDiscount > bestOrderDiscount) {
        bestOrderDiscount = promoDiscount;
        bestOrderPromo = promo;
      }
    } else if (promo.type === 'PRODUCT_DISCOUNT') {
      const tiers = parsePromotionTiers(promo);
      let matchedAny = false;
      for (const cartItem of items) {
        const cond = promo.conditions?.find(
          (c) => c.productRole === 'DISCOUNT' && c.productId === cartItem.productId
        );
        const tier = tiers.find((t) => t.buyProductId === cartItem.productId);
        if (cond || tier) {
          const isPercent =
            (tier?.discountType || cond?.note) === 'PERCENT';
          const val = Number(tier?.discountValue ?? cond?.discountValue ?? promo.discountValue ?? 0);
          const perUnitDisc = isPercent
            ? Math.round((cartItem.unitPrice * val) / 100)
            : val;
          const totalLineDisc = Math.min(
            cartItem.unitPrice * cartItem.quantity,
            Math.max(0, perUnitDisc * cartItem.quantity)
          );
          if (totalLineDisc > 0) {
            matchedAny = true;
            itemDiscountTotal += totalLineDisc;
            itemDiscounts.push({
              productId: cartItem.productId,
              discountAmount: totalLineDisc,
            });
          }
        }
      }
      if (matchedAny) {
        appliedPromotions.push(promo.promotionName);
      }
    } else if (promo.type === 'BUY_X_GET_Y') {
      const tiers = parsePromotionTiers(promo);
      if (tiers.length > 0) {
        // Group matching items or pick best qualifying tier
        const sortedTiers = [...tiers].sort(
          (a, b) => Number(b.requiredQty || 1) - Number(a.requiredQty || 1)
        );
        let appliedThisPromo = false;
        for (const t of sortedTiers) {
          const reqQty = Math.max(1, Number(t.requiredQty || 1));
          const buyQty = t.buyProductId
            ? items
                .filter((i) => i.productId === t.buyProductId)
                .reduce((s, i) => s + Number(i.quantity || 0) * Number(i.conversionRate || 1), 0)
            : items.reduce((s, i) => s + Number(i.quantity || 0), 0);
          if (buyQty >= reqQty && t.giftProductId) {
            const giftQty = Math.max(1, Number(t.giftQty || 1)) * Math.floor(buyQty / reqQty);
            giftItems.push({
              productId: t.giftProductId,
              productName: t.giftProductName || 'Quà tặng khuyến mãi',
              quantity: giftQty,
              reason: promo.promotionName,
              promotionId: promo.id,
              unitName: t.giftUnit || 'Cái',
            });
            appliedThisPromo = true;
            break;
          }
        }
        if (appliedThisPromo) {
          appliedPromotions.push(promo.promotionName);
        }
      } else if (promo.conditions?.length) {
        const buyCond = promo.conditions.find((c) => c.productRole === 'BUY');
        const giftCond = promo.conditions.find((c) => c.productRole === 'GIFT');
        if (giftCond) {
          const reqQty = Math.max(1, Number(buyCond?.minQty || 1));
          const buyQty = buyCond?.productId
            ? items
                .filter((i) => i.productId === buyCond.productId)
                .reduce((s, i) => s + Number(i.quantity || 0) * Number(i.conversionRate || 1), 0)
            : items.reduce((s, i) => s + Number(i.quantity || 0), 0);
          if (buyQty >= reqQty) {
            const giftQty = Math.max(1, Number(giftCond.minQty || 1)) * Math.floor(buyQty / reqQty);
            giftItems.push({
              productId: giftCond.productId,
              productName: giftCond.productName || 'Quà tặng khuyến mãi',
              quantity: giftQty,
              reason: promo.promotionName,
              promotionId: promo.id,
              unitName: giftCond.note?.replace('ĐVT: ', '').trim() || 'Cái',
            });
            appliedPromotions.push(promo.promotionName);
          }
        }
      }
    }
  }

  if (bestOrderPromo && bestOrderDiscount > 0) {
    appliedPromotions.unshift(bestOrderPromo.promotionName);
  }

  const autoDiscount = bestOrderDiscount + itemDiscountTotal;
  let voucherResult: ValidateVoucherResponse | null = null;
  let voucherDiscount = 0;

  if (req.couponCode && req.couponCode.trim()) {
    voucherResult = evaluateVoucherAgainstCart(req.couponCode, subTotal, autoDiscount > 0);
    if (voucherResult.isValid) {
      voucherDiscount = voucherResult.discountAmount;
      appliedPromotions.push(`Voucher [${voucherResult.code}]`);
    }
  }

  const totalDiscountAmount = Math.min(subTotal, autoDiscount + voucherDiscount);
  const finalAmount = Math.max(0, subTotal - totalDiscountAmount);

  const response: EvaluateCartResponse = {
    subTotal,
    totalDiscountAmount,
    finalAmount,
    appliedPromotions,
    giftItems,
    voucherResult,
    itemDiscounts,
    appliedPromotionId: bestOrderPromo?.id ?? null,
  };

  return ok(response);
});

// POST /promotions/seed-sample-data
register('POST', '/promotions/seed-sample-data', () => {
  const existing = list<PromotionDto>('promotions');
  const existingCodes = new Set(existing.map((p) => p.promotionCode.toUpperCase()));
  const samplePromos = (seedCrmPromo().promotions || []) as PromotionDto[];
  let added = 0;

  for (const sample of samplePromos) {
    if (!existingCodes.has(sample.promotionCode.toUpperCase())) {
      existing.push(sample);
      added++;
    }
  }

  if (added > 0) saveDb();
  return ok(added);
});

// GET /promotions/:id
register('GET', '/promotions/:id', ({ params }) => {
  const promo = find<PromotionDto>('promotions', params.id);
  if (!promo) {
    return fail(404, 'Không tìm thấy chương trình khuyến mãi.', 'NOT_FOUND');
  }
  return ok(promo);
});

// POST /promotions
register('POST', '/promotions', ({ body }) => {
  const code = String(body?.promotionCode || '').trim().toUpperCase();
  if (!code || !body?.promotionName) {
    return fail(400, 'Mã và tên chương trình khuyến mãi là bắt buộc.', 'VALIDATION_ERROR');
  }

  const duplicate = list<PromotionDto>('promotions').find(
    (p) => p.promotionCode.toUpperCase() === code
  );
  if (duplicate) {
    return fail(400, `Mã chương trình ${code} đã tồn tại.`, 'DUPLICATE_CODE');
  }

  const created = insert<PromotionDto>('promotions', {
    id: `promo-${Date.now()}`,
    promotionCode: code,
    promotionName: String(body.promotionName).trim(),
    type: body.type || 'ORDER_DISCOUNT',
    discountValue: Number(body.discountValue ?? 0),
    minOrderValue: Number(body.minOrderValue ?? 0),
    maxDiscountAmount: body.maxDiscountAmount !== undefined ? Number(body.maxDiscountAmount) : undefined,
    usageLimit: body.usageLimit !== undefined ? Number(body.usageLimit) : undefined,
    usedCount: 0,
    startDate: body.startDate || new Date().toISOString(),
    endDate: body.endDate || new Date().toISOString(),
    isActive: body.isActive ?? true,
    description: body.description || '',
    targetBranches: body.targetBranches || 'ALL',
    budgetLimit: body.budgetLimit !== undefined ? Number(body.budgetLimit) : undefined,
    totalDiscountGiven: 0,
    createdAt: new Date().toISOString(),
    conditions: Array.isArray(body.conditions) ? body.conditions : [],
  });

  return ok(created);
});

// PUT /promotions/:id
register('PUT', '/promotions/:id', ({ params, body }) => {
  const existing = find<PromotionDto>('promotions', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy chương trình khuyến mãi.', 'NOT_FOUND');
  }

  const updated = update<PromotionDto>('promotions', params.id, {
    promotionName: body?.promotionName ?? existing.promotionName,
    type: body?.type ?? existing.type,
    discountValue: body?.discountValue !== undefined ? Number(body.discountValue) : existing.discountValue,
    minOrderValue: body?.minOrderValue !== undefined ? Number(body.minOrderValue) : existing.minOrderValue,
    maxDiscountAmount:
      body?.maxDiscountAmount !== undefined ? Number(body.maxDiscountAmount) : existing.maxDiscountAmount,
    usageLimit: body?.usageLimit !== undefined ? Number(body.usageLimit) : existing.usageLimit,
    startDate: body?.startDate ?? existing.startDate,
    endDate: body?.endDate ?? existing.endDate,
    isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
    description: body?.description !== undefined ? body.description : existing.description,
    targetBranches: body?.targetBranches !== undefined ? body.targetBranches : existing.targetBranches,
    budgetLimit: body?.budgetLimit !== undefined ? Number(body.budgetLimit) : existing.budgetLimit,
    conditions: body?.conditions !== undefined ? body.conditions : existing.conditions,
  });

  return ok(updated || existing);
});

// PATCH /promotions/:id/status
register('PATCH', '/promotions/:id/status', ({ params }) => {
  const existing = find<PromotionDto>('promotions', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy chương trình khuyến mãi.', 'NOT_FOUND');
  }
  const nextActive = !existing.isActive;
  update<PromotionDto>('promotions', params.id, { isActive: nextActive });
  return ok(nextActive);
});

// DELETE /promotions/:id
register('DELETE', '/promotions/:id', ({ params }) => {
  const removed = remove('promotions', params.id);
  if (!removed) {
    return fail(404, 'Không tìm thấy chương trình khuyến mãi.', 'NOT_FOUND');
  }
  return ok(true);
});

// ============================================================================
// 3. Voucher Endpoints (promotionApi.ts)
// ============================================================================

// GET /vouchers
register('GET', '/vouchers', ({ queryObject }) => {
  const searchTerm = String(queryObject.searchTerm || '').trim().toLowerCase();
  const status = String(queryObject.status || '').trim();
  const pageIndex = Number(queryObject.pageIndex) || 1;
  const pageSize = Number(queryObject.pageSize) || 50;

  let items = list<VoucherBatchDto>('voucherBatches');

  if (searchTerm) {
    items = items.filter(
      (b) =>
        b.batchCode.toLowerCase().includes(searchTerm) ||
        b.name.toLowerCase().includes(searchTerm) ||
        b.prefix.toLowerCase().includes(searchTerm)
    );
  }

  if (status && status !== 'ALL') {
    items = items.filter((b) => b.status === status);
  }

  return ok(paginate(items, pageIndex, pageSize));
});

// POST /vouchers/validate
register('POST', '/vouchers/validate', ({ body }) => {
  const result = evaluateVoucherAgainstCart(
    String(body?.code || ''),
    Number(body?.cartTotal || 0),
    Boolean(body?.hasOtherPromotions)
  );
  return ok(result);
});

// POST /vouchers/redeem
register('POST', '/vouchers/redeem', ({ body }) => {
  const code = String(body?.code || '').trim().toUpperCase();
  const codes = list<VoucherCodeDto>('voucherCodes');
  const vc = codes.find((c) => c.code.toUpperCase() === code);

  if (!vc) {
    return fail(404, 'Mã voucher không tồn tại.', 'VOUCHER_NOT_FOUND');
  }
  if (vc.status !== 'UNUSED') {
    return fail(400, `Mã voucher ${vc.code} không ở trạng thái khả dụng (${vc.status}).`, 'VOUCHER_UNAVAILABLE');
  }

  const now = new Date().toISOString();
  update<VoucherCodeDto>('voucherCodes', vc.id, {
    status: 'USED',
    orderId: body?.orderId,
    orderCode: body?.orderCode,
    customerId: body?.customerId,
    customerName: body?.customerName,
    customerPhone: body?.customerPhone,
    usedAt: now,
  });

  const batch = find<VoucherBatchDto>('voucherBatches', vc.promotionId);
  if (batch) {
    const nextUsed = (batch.usedQuantity || 0) + 1;
    update<VoucherBatchDto>('voucherBatches', batch.id, {
      usedQuantity: nextUsed,
      status: nextUsed >= batch.totalQuantity ? 'DEPLETED' : batch.status,
    });
  }

  saveDb();

  return ok({
    success: true,
    message: `Đã áp dụng và gạch nợ mã voucher ${vc.code}.`,
    code: vc.code,
  });
});

// POST /vouchers/print
register('POST', '/vouchers/print', ({ body }) => {
  const voucherCode = String(body?.voucherCode || '').trim();
  return ok({
    success: true,
    message: `Đã gửi lệnh in phiếu voucher [${voucherCode}] qua máy in POS-58 (Demo).`,
  });
});

// GET /vouchers/:id
register('GET', '/vouchers/:id', ({ params }) => {
  const batch = find<VoucherBatchDto>('voucherBatches', params.id);
  if (!batch) {
    return fail(404, 'Không tìm thấy đợt voucher.', 'NOT_FOUND');
  }
  return ok(batch);
});

// POST /vouchers
register('POST', '/vouchers', ({ body }) => {
  const batchCode = String(body?.batchCode || '').trim().toUpperCase();
  if (!batchCode || !body?.name) {
    return fail(400, 'Mã đợt và tên đợt phát hành là bắt buộc.', 'VALIDATION_ERROR');
  }

  const dup = list<VoucherBatchDto>('voucherBatches').find(
    (b) => b.batchCode.toUpperCase() === batchCode
  );
  if (dup) {
    return fail(400, `Mã đợt voucher ${batchCode} đã tồn tại.`, 'DUPLICATE_CODE');
  }

  const totalQuantity = Math.max(0, Number(body.totalQuantity || 0));
  const prefix = String(body.prefix || batchCode).trim().toUpperCase();
  const batchId = `batch-${Date.now()}`;

  const created = insert<VoucherBatchDto>('voucherBatches', {
    id: batchId,
    batchCode,
    name: String(body.name).trim(),
    discountType: body.discountType || 'FIXED_AMOUNT',
    discountValue: Number(body.discountValue || 0),
    minOrderValue: Number(body.minOrderValue || 0),
    maxDiscountAmount: body.maxDiscountAmount !== undefined ? Number(body.maxDiscountAmount) : undefined,
    totalQuantity,
    usedQuantity: 0,
    startDate: body.startDate || new Date().toISOString(),
    endDate: body.endDate || new Date().toISOString(),
    status: 'ACTIVE',
    prefix,
    description: body.description || '',
    createdAt: new Date().toISOString(),
    allowWithPromotions: body.allowWithPromotions ?? true,
  });

  if (totalQuantity > 0) {
    const initialCount = Math.min(totalQuantity, 500);
    const newCodes = generateVoucherCodesForBatch(batchId, prefix, initialCount);
    const allCodes = list<VoucherCodeDto>('voucherCodes');
    allCodes.unshift(...newCodes);
    saveDb();
  }

  return ok(created);
});

// PUT /vouchers/:id
register('PUT', '/vouchers/:id', ({ params, body }) => {
  const existing = find<VoucherBatchDto>('voucherBatches', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy đợt voucher.', 'NOT_FOUND');
  }

  const updated = update<VoucherBatchDto>('voucherBatches', params.id, {
    name: body?.name ?? existing.name,
    discountType: body?.discountType ?? existing.discountType,
    discountValue: body?.discountValue !== undefined ? Number(body.discountValue) : existing.discountValue,
    minOrderValue: body?.minOrderValue !== undefined ? Number(body.minOrderValue) : existing.minOrderValue,
    maxDiscountAmount:
      body?.maxDiscountAmount !== undefined ? Number(body.maxDiscountAmount) : existing.maxDiscountAmount,
    startDate: body?.startDate ?? existing.startDate,
    endDate: body?.endDate ?? existing.endDate,
    description: body?.description !== undefined ? body.description : existing.description,
    allowWithPromotions:
      body?.allowWithPromotions !== undefined ? Boolean(body.allowWithPromotions) : existing.allowWithPromotions,
  });

  return ok(updated || existing);
});

// POST /vouchers/:id/generate-codes
register('POST', '/vouchers/:id/generate-codes', ({ params, body }) => {
  const batch = find<VoucherBatchDto>('voucherBatches', params.id);
  if (!batch) {
    return fail(404, 'Không tìm thấy đợt voucher.', 'NOT_FOUND');
  }

  const quantity = Math.max(1, Math.min(500, Number(body?.quantity || 0)));
  const prefix = String(body?.prefix || batch.prefix || 'VC').trim();
  const newCodes = generateVoucherCodesForBatch(batch.id, prefix, quantity);

  const allCodes = list<VoucherCodeDto>('voucherCodes');
  allCodes.unshift(...newCodes);

  update<VoucherBatchDto>('voucherBatches', batch.id, {
    totalQuantity: (batch.totalQuantity || 0) + quantity,
    status: batch.status === 'DEPLETED' ? 'ACTIVE' : batch.status,
  });

  saveDb();
  return ok(newCodes.length);
});

// GET /vouchers/:id/codes
register('GET', '/vouchers/:id/codes', ({ params, queryObject }) => {
  const batchId = params.id;
  const pageIndex = Number(queryObject.pageIndex) || 1;
  const pageSize = Number(queryObject.pageSize) || 50;
  const status = String(queryObject.status || '').trim();

  let items = list<VoucherCodeDto>('voucherCodes').filter((c) => c.promotionId === batchId);

  if (status && status !== 'ALL') {
    items = items.filter((c) => c.status === status);
  }

  return ok(paginate(items, pageIndex, pageSize));
});

// DELETE /vouchers/:id
register('DELETE', '/vouchers/:id', ({ params }) => {
  const removed = remove('voucherBatches', params.id);
  if (!removed) {
    return fail(404, 'Không tìm thấy đợt voucher.', 'NOT_FOUND');
  }
  const remainingCodes = list<VoucherCodeDto>('voucherCodes').filter(
    (c) => c.promotionId !== params.id
  );
  setCollection('voucherCodes', remainingCodes);
  return ok(true);
});

// PATCH /vouchers/:id/status
register('PATCH', '/vouchers/:id/status', ({ params }) => {
  const batch = find<VoucherBatchDto>('voucherBatches', params.id);
  if (!batch) {
    return fail(404, 'Không tìm thấy đợt voucher.', 'NOT_FOUND');
  }
  const nextStatus = batch.status === 'ACTIVE' ? 'PAUSED' : 'ACTIVE';
  update<VoucherBatchDto>('voucherBatches', batch.id, { status: nextStatus });
  return ok(true);
});

// ============================================================================
// 4. Loyalty Configuration & Ledger Endpoints (promotionApi.ts)
// ============================================================================

// GET /loyalty-config
register('GET', '/loyalty-config', () => {
  const configs = list<LoyaltyConfigDto>('loyaltyConfigs');
  const tiers = list<MembershipTierRule>('loyaltyTiers');
  const config = configs[0] || {
    isEnabled: true,
    earningRateAmount: 10000,
    earningPoints: 1,
    redemptionRatePoints: 1,
    redemptionRateAmount: 1000,
    minRedemptionPoints: 20,
    allowPointsWithPromotions: false,
    pointsExpiryMonths: 12,
    maxRedemptionPercent: 50,
  };
  return ok({ ...config, tiers });
});

// PUT /loyalty-config
register('PUT', '/loyalty-config', ({ body }) => {
  const db = getDb();
  const current = list<LoyaltyConfigDto>('loyaltyConfigs')[0] || ({} as LoyaltyConfigDto);
  const updated: LoyaltyConfigDto = {
    isEnabled: body?.isEnabled !== undefined ? Boolean(body.isEnabled) : current.isEnabled ?? true,
    earningRateAmount: Number(body?.earningRateAmount ?? current.earningRateAmount ?? 10000),
    earningPoints: Number(body?.earningPoints ?? current.earningPoints ?? 1),
    redemptionRatePoints: Number(body?.redemptionRatePoints ?? current.redemptionRatePoints ?? 1),
    redemptionRateAmount: Number(body?.redemptionRateAmount ?? current.redemptionRateAmount ?? 1000),
    minRedemptionPoints: Number(body?.minRedemptionPoints ?? current.minRedemptionPoints ?? 20),
    allowPointsWithPromotions:
      body?.allowPointsWithPromotions !== undefined
        ? Boolean(body.allowPointsWithPromotions)
        : current.allowPointsWithPromotions ?? false,
    pointsExpiryMonths:
      body?.pointsExpiryMonths !== undefined ? Number(body.pointsExpiryMonths) : current.pointsExpiryMonths ?? 12,
    maxRedemptionPercent:
      body?.maxRedemptionPercent !== undefined
        ? Number(body.maxRedemptionPercent)
        : current.maxRedemptionPercent ?? 50,
  };

  db.loyaltyConfigs = [updated];
  if (Array.isArray(body?.tiers)) {
    db.loyaltyTiers = body.tiers;
  }
  saveDb();

  return ok({ ...updated, tiers: list<MembershipTierRule>('loyaltyTiers') });
});

// GET /loyalty-config/ledger
register('GET', '/loyalty-config/ledger', () => {
  const ledger = [...list<LoyaltyLedgerDto>('loyaltyLedger')].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  return ok(ledger);
});

// POST /loyalty-config/adjustments
register('POST', '/loyalty-config/adjustments', ({ body }) => {
  const phone = String(body?.customerPhone || '').trim();
  const adjustmentType = body?.adjustmentType === 'SUB' ? 'SUB' : 'ADD';
  const points = Number(body?.points || 0);
  const reason = String(body?.reason || '').trim();

  if (!phone || !Number.isInteger(points) || points <= 0 || !reason) {
    return fail(400, 'Thông tin điều chỉnh điểm không hợp lệ.', 'VALIDATION_ERROR');
  }

  const customer = list<any>('customers').find(
    (c) => String(c.phoneNumber || c.phone || '').trim() === phone
  );
  if (!customer) {
    return fail(404, `Không tìm thấy khách hàng có số điện thoại ${phone}.`, 'CUSTOMER_NOT_FOUND');
  }

  const currentPoints = Number(customer.loyaltyPoints ?? 0);
  if (adjustmentType === 'SUB' && currentPoints < points) {
    return fail(
      400,
      `Số dư điểm hiện tại (${currentPoints} điểm) không đủ để trừ ${points} điểm.`,
      'INSUFFICIENT_POINTS'
    );
  }

  const nextPoints = adjustmentType === 'ADD' ? currentPoints + points : currentPoints - points;
  update<any>('customers', customer.id, { loyaltyPoints: nextPoints });

  const entry = insert<LoyaltyLedgerDto>('loyaltyLedger', {
    id: `pl-${Date.now()}`,
    transactionCode: `TX-POINT-${Date.now().toString().slice(-6)}`,
    customerId: customer.id,
    customerName: customer.fullName || customer.name || 'Khách hàng',
    customerPhone: phone,
    type: adjustmentType === 'ADD' ? 'MANUAL_ADJUST_ADD' : 'MANUAL_ADJUST_SUB',
    pointsChanged: adjustmentType === 'ADD' ? points : -points,
    balanceAfter: nextPoints,
    reason,
    createdAt: new Date().toISOString(),
    createdBy: 'Chủ cửa hàng',
  });

  saveDb();
  return ok(entry);
});

// ============================================================================
// 5. Notification Endpoints (notificationApi.ts)
// ============================================================================

// GET /notifications
register('GET', '/notifications', ({ queryObject }) => {
  const limit = Math.max(1, Number(queryObject.limit) || 20);
  const all = [...list<NotificationItem>('notifications')].sort((a, b) =>
    (b.createdAt || '').localeCompare(a.createdAt || '')
  );
  const unreadCount = all.filter((n) => !n.isRead).length;
  const items = all.slice(0, limit);

  return ok({ items, unreadCount });
});

// PATCH /notifications/read-all
register('PATCH', '/notifications/read-all', () => {
  const items = list<NotificationItem>('notifications');
  let count = 0;
  for (const item of items) {
    if (!item.isRead) {
      item.isRead = true;
      count++;
    }
  }
  if (count > 0) saveDb();
  return ok(count);
});

// PATCH /notifications/:id/read
register('PATCH', '/notifications/:id/read', ({ params }) => {
  const existing = find<NotificationItem>('notifications', params.id);
  if (!existing) {
    return ok(false);
  }
  if (!existing.isRead) {
    update<NotificationItem>('notifications', params.id, { isRead: true });
  }
  return ok(true);
});
