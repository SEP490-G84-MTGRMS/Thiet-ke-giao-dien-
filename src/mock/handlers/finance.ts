import { register } from '../router';
import { fail, find, insert, list, ok, paginate, registerSeed, remove, saveDb, update } from '../db';
import { seedFinance } from '../seed/finance';
import { EXPENSE_CATEGORY_LABELS } from '../../features/service-expenses/types/expense.types';
import {
  AccountingBookType,
  HouseholdTaxGroup,
  TaxCalculationMethod,
  TaxPeriodType,
} from '../../features/tax-snapshot/types/taxSnapshot';

registerSeed(seedFinance);

function makeCode(prefix: string): string {
  const now = new Date();
  const yymmdd =
    String(now.getFullYear()).slice(-2) +
    String(now.getMonth() + 1).padStart(2, '0') +
    String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(100 + Math.random() * 900);
  return `${prefix}-${yymmdd}-${rand}`;
}

function makeHash(seedStr: string): string {
  let h = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    h ^= seedStr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const part = (h >>> 0).toString(16).padStart(8, '0');
  return `${part}${part}${part}${part}${part}${part}${part}${part}`;
}

function maskAccNum(num?: string | null): string | null {
  if (!num) return null;
  const trimmed = num.trim();
  if (trimmed.length <= 4) return trimmed;
  return `****${trimmed.slice(-4)}`;
}

function toCashbookAccountShape(acc: any) {
  return {
    id: acc.id,
    branchId: acc.branchId ?? null,
    branchName: acc.branchName || 'Toàn hệ thống',
    accountName: acc.accountName,
    accountType: acc.accountType === 'Bank' ? ('BANK' as const) : ('CASH' as const),
    bankName: acc.bankName || undefined,
    bankCode: acc.bankCode || undefined,
    accountHolderName: acc.accountHolderName || undefined,
    isDefaultForVietQr: Boolean(acc.isDefaultForVietQr),
    accountNumber: acc.accountNumber || undefined,
    currentBalance: Number(acc.currentBalance || 0),
    initialBalance: Number(acc.initialBalance || 0),
    isActive: Boolean(acc.isActive),
    currency: acc.currency || 'VND',
    isSafeDeposit: acc.accountType === 'Safe',
  };
}

function resolveBranchName(branchId?: string | null): string {
  if (!branchId || branchId === 'ALL') return 'Toàn hệ thống';
  const found = find<any>('branches', branchId);
  return found?.name || 'Chi nhánh';
}

function parseDateMs(val?: string | null): number | null {
  if (!val) return null;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : null;
}

function getDateSpanDays(fromDate?: string, toDate?: string): number {
  const fromMs = parseDateMs(fromDate);
  const toMs = parseDateMs(toDate);
  if (fromMs !== null && toMs !== null && toMs >= fromMs) {
    return Math.max(1, Math.round((toMs - fromMs) / 86_400_000));
  }
  return 30;
}

function getBranchScaleFactor(branchId?: string | null): number {
  if (!branchId || branchId === 'ALL') return 1;
  if (branchId === 'b1000000-0000-4000-8000-000000000001') return 0.62;
  if (branchId === 'b1000000-0000-4000-8000-000000000002') return 0.38;
  if (branchId === 'b1000000-0000-4000-8000-000000000003') return 0.05;
  return 0.45;
}

// ============================================================================
// 1. CASHBOOK ENDPOINTS (/cashbook/*)
// ============================================================================

register('GET', '/cashbook/accounts', ({ queryObject }) => {
  const branchId = queryObject.branchId;
  let accounts = list<any>('financeAccounts');
  if (branchId && branchId !== 'ALL') {
    accounts = accounts.filter((a) => a.branchId === branchId);
  }
  return ok(accounts.map(toCashbookAccountShape));
});

register('GET', '/cashbook/entries', ({ queryObject }) => {
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 10);
  const accountId = queryObject.accountId;
  const branchId = queryObject.branchId;
  const fromMs = parseDateMs(queryObject.fromDate);
  const toMs = parseDateMs(queryObject.toDate);
  const sourceType = queryObject.sourceType ? String(queryObject.sourceType).toUpperCase() : '';
  const entryType = queryObject.entryType ? String(queryObject.entryType).toUpperCase() : '';
  const status = queryObject.status ? String(queryObject.status).toUpperCase() : '';
  const keyword = queryObject.keyword ? String(queryObject.keyword).trim().toLowerCase() : '';
  const counterparty = queryObject.counterparty ? String(queryObject.counterparty).trim().toLowerCase() : '';
  const fundType = queryObject.fundType ? String(queryObject.fundType).toUpperCase() : 'ALL';
  const accountingMode = queryObject.accountingMode ? String(queryObject.accountingMode).toUpperCase() : 'ALL';

  let entries = [...list<any>('cashbookTransactions')];

  if (accountId && accountId !== 'ALL') {
    entries = entries.filter((e) => e.accountId === accountId);
  }
  if (fundType === 'CASH') {
    entries = entries.filter((e) => e.accountType === 'Till' || e.accountType === 'Safe');
  } else if (fundType === 'BANK') {
    entries = entries.filter((e) => e.accountType === 'Bank');
  }
  if (accountingMode === 'INCLUDED') {
    entries = entries.filter(
      (e) => e.taxTreatment === 'TaxableRevenue' || e.taxTreatment === 'DeductibleExpense'
    );
  } else if (accountingMode === 'EXCLUDED') {
    entries = entries.filter(
      (e) => e.taxTreatment !== 'TaxableRevenue' && e.taxTreatment !== 'DeductibleExpense'
    );
  }
  if (branchId && branchId !== 'ALL') {
    entries = entries.filter((e) => e.branchId === branchId);
  }
  if (fromMs !== null) {
    entries = entries.filter((e) => new Date(e.occurredAtUtc).getTime() >= fromMs);
  }
  if (toMs !== null) {
    entries = entries.filter((e) => new Date(e.occurredAtUtc).getTime() <= toMs);
  }
  if (sourceType) {
    entries = entries.filter((e) => String(e.sourceType || '').toUpperCase() === sourceType);
  }
  if (entryType && entryType !== 'ALL') {
    entries = entries.filter((e) => String(e.entryType || '').toUpperCase() === entryType);
  }
  if (status && status !== 'ALL') {
    if (status === 'VOIDED') {
      entries = entries.filter((e) => Boolean(e.isVoided));
    } else if (status === 'COMPENSATING') {
      entries = entries.filter((e) => e.sourceType === 'COMPENSATING' || e.sourceType === 'EXPENSE_REVERSAL');
    } else if (status === 'ACTIVE') {
      entries = entries.filter(
        (e) => !e.isVoided && e.sourceType !== 'COMPENSATING' && e.sourceType !== 'EXPENSE_REVERSAL'
      );
    }
  }
  if (keyword) {
    entries = entries.filter(
      (e) =>
        String(e.entryCode || '').toLowerCase().includes(keyword) ||
        String(e.description || '').toLowerCase().includes(keyword) ||
        String(e.referenceCode || '').toLowerCase().includes(keyword) ||
        String(e.categoryCode || '').toLowerCase().includes(keyword)
    );
  }
  if (counterparty) {
    entries = entries.filter(
      (e) =>
        String(e.referenceCode || '').toLowerCase().includes(counterparty) ||
        String(e.description || '').toLowerCase().includes(counterparty) ||
        String(e.sourceType || '').toLowerCase().includes(counterparty)
    );
  }

  entries.sort((a, b) => new Date(b.occurredAtUtc).getTime() - new Date(a.occurredAtUtc).getTime());

  const paged = paginate(entries, page, pageSize);
  return {
    success: true,
    data: paged.items,
    totalItems: paged.totalItems,
  };
});

register('POST', '/cashbook/receipts', ({ body }) => {
  const when = new Date(body?.occurredAtUtc ?? Date.now());
  if (!Number.isFinite(when.getTime())) return fail(400, 'Thời gian lập phiếu không hợp lệ.', 'INVALID_DATE');
  const collector = find<any>('users', localStorage.getItem('mtgrms_demo_session') || '');
  const amount = Number(body?.amount || 0);
  if (amount <= 0) {
    return fail(400, 'Số tiền thu phải lớn hơn 0.', 'INVALID_AMOUNT');
  }
  const acc = find<any>('financeAccounts', body?.accountId);
  if (!acc) {
    return fail(404, 'Không tìm thấy tài khoản quỹ đích.', 'ACCOUNT_NOT_FOUND');
  }
  if (!acc.isActive) {
    return fail(400, 'Tài khoản quỹ đang ngừng hoạt động.', 'ACCOUNT_INACTIVE');
  }

  const nextBalance = Number(acc.currentBalance || 0) + amount;
  update<any>('financeAccounts', acc.id, {
    currentBalance: nextBalance,
    hasTransactions: true,
  });

  const entryCode = body?.entryCode && String(body.entryCode).trim()
    ? String(body.entryCode).trim()
    : makeCode('PT');
  const entry = insert('cashbookTransactions', {
    id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entryCode,
    accountId: acc.id,
    accountType: acc.accountType,
    branchId: acc.branchId || null,
    entryType: 'RECEIPT',
    amount,
    balanceAfter: nextBalance,
    sourceType: body?.categoryCode === 'INTERNAL_TRANSFER' ? 'INTERNAL_TRANSFER' : 'MANUAL',
    sourceId: null,
    referenceCode: body?.referenceCode || entryCode,
    auditHash: makeHash(`${entryCode}-${amount}-${Date.now()}`),
    isVoided: false,
    description: body?.description || body?.category || 'Phiếu thu thủ công',
    occurredAtUtc: when.toISOString(),
    category: body?.category,
    counterpartyName: body?.counterpartyName,
    counterpartyType: body?.counterpartyType,
    createdBy: body?.performedBy || collector?.fullName,
    bankPaymentMethod: body?.bankPaymentMethod || null,
    categoryCode: body?.categoryCode || 'OTHER_INCOME',
    financialNature: 'OtherIncome',
    taxTreatment: body?.taxTreatment || 'ReviewRequired',
    taxTreatmentReason: body?.taxTreatmentReason || null,
  });

  saveDb();
  return ok(entry, 'Đã lập phiếu thu và ghi sổ quỹ thành công.');
});

register('POST', '/cashbook/payments', ({ body }) => {
  const when = new Date(body?.occurredAtUtc ?? Date.now());
  if (!Number.isFinite(when.getTime())) return fail(400, 'Thời gian lập phiếu không hợp lệ.', 'INVALID_DATE');
  const issuer = find<any>('users', localStorage.getItem('mtgrms_demo_session') || '');
  const amount = Number(body?.amount || 0);
  if (amount <= 0) {
    return fail(400, 'Số tiền chi phải lớn hơn 0.', 'INVALID_AMOUNT');
  }
  const acc = find<any>('financeAccounts', body?.accountId);
  if (!acc) {
    return fail(404, 'Không tìm thấy tài khoản quỹ xuất tiền.', 'ACCOUNT_NOT_FOUND');
  }
  if (!acc.isActive) {
    return fail(400, 'Tài khoản quỹ đang ngừng hoạt động.', 'ACCOUNT_INACTIVE');
  }
  if (Number(acc.currentBalance || 0) < amount) {
    return fail(
      400,
      `Số dư tài khoản "${acc.accountName}" (${Number(acc.currentBalance || 0).toLocaleString('vi-VN')}đ) không đủ để chi.`,
      'INSUFFICIENT_BALANCE'
    );
  }

  const nextBalance = Number(acc.currentBalance || 0) - amount;
  update<any>('financeAccounts', acc.id, {
    currentBalance: nextBalance,
    hasTransactions: true,
  });

  const entryCode = body?.entryCode && String(body.entryCode).trim()
    ? String(body.entryCode).trim()
    : makeCode('PC');
  const entry = insert('cashbookTransactions', {
    id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entryCode,
    accountId: acc.id,
    accountType: acc.accountType,
    branchId: acc.branchId || null,
    entryType: 'PAYMENT',
    amount,
    balanceAfter: nextBalance,
    sourceType: body?.categoryCode === 'INTERNAL_TRANSFER' ? 'INTERNAL_TRANSFER' : 'MANUAL',
    sourceId: null,
    referenceCode: body?.referenceCode || entryCode,
    auditHash: makeHash(`${entryCode}-${amount}-${Date.now()}`),
    isVoided: false,
    description: body?.description || body?.category || 'Phiếu chi thủ công',
    occurredAtUtc: when.toISOString(),
    category: body?.category,
    counterpartyName: body?.counterpartyName,
    counterpartyType: body?.counterpartyType,
    createdBy: body?.performedBy || issuer?.fullName,
    bankPaymentMethod: body?.bankPaymentMethod || null,
    categoryCode: body?.categoryCode || 'OTHER_PAYMENT',
    financialNature: 'OperatingExpense',
    taxTreatment: body?.taxTreatment || 'ReviewRequired',
    taxTreatmentReason: body?.taxTreatmentReason || null,
  });

  saveDb();
  return ok(entry, 'Đã lập phiếu chi và trừ số dư quỹ thành công.');
});

register('POST', '/cashbook/tax-payments', ({ body }) => {
  const when = new Date(body?.occurredAtUtc ?? Date.now());
  if (!Number.isFinite(when.getTime())) return fail(400, 'Thời gian lập phiếu không hợp lệ.', 'INVALID_DATE');
  const issuer = find<any>('users', localStorage.getItem('mtgrms_demo_session') || '');
  const amount = Number(body?.amount || 0);
  if (amount <= 0) {
    return fail(400, 'Số tiền nộp thuế phải lớn hơn 0.', 'INVALID_AMOUNT');
  }
  if (!body?.paymentReference || !String(body.paymentReference).trim()) {
    return fail(400, 'Bắt buộc nhập số giấy nộp tiền hoặc mã giao dịch ngân hàng.', 'MISSING_REFERENCE');
  }
  const acc = find<any>('financeAccounts', body?.sourceAccountId);
  if (!acc) {
    return fail(404, 'Không tìm thấy tài khoản nguồn nộp thuế.', 'ACCOUNT_NOT_FOUND');
  }
  if (Number(acc.currentBalance || 0) < amount) {
    return fail(400, 'Số dư tài khoản nguồn không đủ để nộp thuế.', 'INSUFFICIENT_BALANCE');
  }

  const nextBalance = Number(acc.currentBalance || 0) - amount;
  update<any>('financeAccounts', acc.id, {
    currentBalance: nextBalance,
    hasTransactions: true,
  });

  const entryCode = makeCode('PC-THUE');
  const entry = insert('cashbookTransactions', {
    id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entryCode,
    accountId: acc.id,
    accountType: acc.accountType,
    branchId: acc.branchId || null,
    entryType: 'PAYMENT',
    amount,
    balanceAfter: nextBalance,
    sourceType: 'TAX_PAYMENT',
    sourceId: body?.householdTaxSnapshotId || null,
    referenceCode: String(body.paymentReference).trim(),
    auditHash: makeHash(`${entryCode}-${amount}-${Date.now()}`),
    isVoided: false,
    description:
      body?.note ||
      `Nộp thuế vào ${body?.beneficiaryName || 'Kho bạc Nhà nước'} (${String(body.paymentReference).trim()})`,
    occurredAtUtc: when.toISOString(),
    counterpartyName: body?.beneficiaryName,
    counterpartyType: 'TAX_AUTHORITY',
    createdBy: issuer?.fullName,
    categoryCode: 'TAX_PAYMENT',
    financialNature: 'TaxPayment',
    taxTreatment: 'TaxPayment',
    taxTreatmentReason: 'Nộp nghĩa vụ thuế hộ kinh doanh',
  });

  if (body?.householdTaxSnapshotId) {
    update<any>('taxSnapshots', body.householdTaxSnapshotId, {
      status: 'Paid',
      paidAt: new Date().toISOString(),
    });
  }

  saveDb();
  return ok({ entry }, 'Đã ghi nhận phiếu chi nộp thuế thành công.');
});

register('POST', '/cashbook/entries/:id/void', ({ params, body }) => {
  const orig = find<any>('cashbookTransactions', params.id);
  if (!orig) {
    return fail(404, 'Không tìm thấy bút toán sổ quỹ.', 'NOT_FOUND');
  }
  if (orig.isVoided) {
    return fail(400, 'Bút toán này đã được gạch bỏ trước đó.', 'ALREADY_VOIDED');
  }
  const reason = String(body?.reason || '').trim();
  if (!reason) {
    return fail(400, 'Vui lòng nhập lý do gạch bỏ bút toán.', 'REASON_REQUIRED');
  }

  const acc = find<any>('financeAccounts', orig.accountId);
  if (!acc) {
    return fail(404, 'Không tìm thấy tài khoản quỹ của bút toán.', 'ACCOUNT_NOT_FOUND');
  }

  const isOrigReceipt = String(orig.entryType).toUpperCase() === 'RECEIPT';
  const amount = Math.abs(Number(orig.amount || 0));
  if (isOrigReceipt && Number(acc.currentBalance || 0) < amount) {
    return fail(400, 'Số dư tài khoản hiện tại không đủ để đảo hủy phiếu thu này.', 'INSUFFICIENT_BALANCE');
  }

  const nextBalance = isOrigReceipt
    ? Number(acc.currentBalance || 0) - amount
    : Number(acc.currentBalance || 0) + amount;

  update<any>('financeAccounts', acc.id, { currentBalance: nextBalance });
  update<any>('cashbookTransactions', orig.id, {
    isVoided: true,
    voidReason: reason,
  });

  const compCode = makeCode(isOrigReceipt ? 'PC-DAO' : 'PT-DAO');
  const compEntry = insert('cashbookTransactions', {
    id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entryCode: compCode,
    accountId: acc.id,
    accountType: acc.accountType,
    branchId: orig.branchId || acc.branchId || null,
    entryType: isOrigReceipt ? 'PAYMENT' : 'RECEIPT',
    amount,
    balanceAfter: nextBalance,
    sourceType: 'COMPENSATING',
    sourceId: orig.id,
    referenceCode: orig.entryCode,
    auditHash: makeHash(`${compCode}-${orig.id}-${Date.now()}`),
    isVoided: false,
    description: `Bút toán đảo hủy ${orig.entryCode}: ${reason}`,
    occurredAtUtc: new Date().toISOString(),
    categoryCode: 'COMPENSATING',
    financialNature: 'Adjustment',
    taxTreatment: 'NonTaxableReceipt',
  });

  saveDb();
  return ok(compEntry, 'Đã tạo bút toán đảo hủy thành công.');
});

register('POST', '/cashbook/transfers', ({ body }) => {
  const amount = Number(body?.amount || 0);
  if (amount <= 0) {
    return fail(400, 'Số tiền chuyển quỹ phải lớn hơn 0.', 'INVALID_AMOUNT');
  }
  const fromAcc = find<any>('financeAccounts', body?.fromAccountId);
  const toAcc = find<any>('financeAccounts', body?.toAccountId);
  if (!fromAcc || !toAcc) {
    return fail(404, 'Không tìm thấy tài khoản nguồn hoặc tài khoản đích.', 'ACCOUNT_NOT_FOUND');
  }
  if (fromAcc.id === toAcc.id) {
    return fail(400, 'Tài khoản nguồn và tài khoản đích không được trùng nhau.', 'SAME_ACCOUNT');
  }
  if (Number(fromAcc.currentBalance || 0) < amount) {
    return fail(400, 'Số dư tài khoản nguồn không đủ để chuyển quỹ.', 'INSUFFICIENT_BALANCE');
  }

  const fromNext = Number(fromAcc.currentBalance || 0) - amount;
  const toNext = Number(toAcc.currentBalance || 0) + amount;
  update<any>('financeAccounts', fromAcc.id, { currentBalance: fromNext, hasTransactions: true });
  update<any>('financeAccounts', toAcc.id, { currentBalance: toNext, hasTransactions: true });

  const transferRef = makeCode('TRF');
  const sourceType =
    fromAcc.accountType === 'Till' && toAcc.accountType === 'Safe'
      ? 'CASH_DROP'
      : toAcc.accountType === 'Bank'
      ? 'BANK_DEPOSIT'
      : 'INTERNAL_TRANSFER';
  const nowIso = new Date().toISOString();
  const noteText = body?.note ? ` (${body.note})` : '';

  const paymentId = `cb-${Date.now()}-p`;
  const receiptId = `cb-${Date.now()}-r`;

  const payment = insert('cashbookTransactions', {
    id: paymentId,
    entryCode: makeCode('PC-CQ'),
    accountId: fromAcc.id,
    accountType: fromAcc.accountType,
    branchId: fromAcc.branchId || null,
    entryType: 'PAYMENT',
    amount,
    balanceAfter: fromNext,
    sourceType,
    sourceId: receiptId,
    referenceCode: transferRef,
    auditHash: makeHash(`${transferRef}-p-${Date.now()}`),
    isVoided: false,
    description: `Chuyển quỹ sang ${toAcc.accountName}${noteText}`,
    occurredAtUtc: nowIso,
    categoryCode: sourceType,
    financialNature: 'InternalTransfer',
    taxTreatment: 'InternalTransfer',
  });

  const receipt = insert('cashbookTransactions', {
    id: receiptId,
    entryCode: makeCode('PT-CQ'),
    accountId: toAcc.id,
    accountType: toAcc.accountType,
    branchId: toAcc.branchId || null,
    entryType: 'RECEIPT',
    amount,
    balanceAfter: toNext,
    sourceType,
    sourceId: paymentId,
    referenceCode: transferRef,
    auditHash: makeHash(`${transferRef}-r-${Date.now()}`),
    isVoided: false,
    description: `Nhận tiền chuyển quỹ từ ${fromAcc.accountName}${noteText}`,
    occurredAtUtc: nowIso,
    categoryCode: sourceType,
    financialNature: 'InternalTransfer',
    taxTreatment: 'InternalTransfer',
  });

  saveDb();
  return ok({ payment, receipt }, 'Chuyển quỹ nội bộ thành công.');
});

register('GET', '/cashbook/summary', ({ queryObject }) => {
  const branchId = queryObject.branchId;
  const fundType = queryObject.fundType ? String(queryObject.fundType).toUpperCase() : 'ALL';
  const fromMs = parseDateMs(queryObject.fromDate);
  const toMs = parseDateMs(queryObject.toDate);
  let accounts = list<any>('financeAccounts').filter((a) => a.isActive);
  let entries = list<any>('cashbookTransactions');

  if (branchId && branchId !== 'ALL') {
    accounts = accounts.filter((a) => a.branchId === branchId);
    entries = entries.filter((e) => e.branchId === branchId);
  }
  if (fundType === 'CASH') {
    accounts = accounts.filter((a) => a.accountType === 'Till' || a.accountType === 'Safe');
    entries = entries.filter((e) => e.accountType === 'Till' || e.accountType === 'Safe');
  } else if (fundType === 'BANK') {
    accounts = accounts.filter((a) => a.accountType === 'Bank');
    entries = entries.filter((e) => e.accountType === 'Bank');
  }

  const totalCashInDrawers = accounts
    .filter((a) => a.accountType === 'Till')
    .reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
  const totalSafeDepositBalance = accounts
    .filter((a) => a.accountType === 'Safe')
    .reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
  const totalBankDeposits = accounts
    .filter((a) => a.accountType === 'Bank')
    .reduce((sum, a) => sum + Number(a.currentBalance || 0), 0);
  const currentFundClosing = totalCashInDrawers + totalSafeDepositBalance + totalBankDeposits;

  const isInternal = (e: any) =>
    e.sourceType === 'CASH_DROP' || e.sourceType === 'INTERNAL_TRANSFER' || e.sourceType === 'BANK_DEPOSIT';
  const isActive = (e: any) =>
    !e.isVoided && e.sourceType !== 'COMPENSATING' && e.sourceType !== 'EXPENSE_REVERSAL';

  const periodEntries = entries.filter((e) => {
    if (!isActive(e)) return false;
    if (fundType === 'ALL' && isInternal(e)) return false;
    const ms = new Date(e.occurredAtUtc).getTime();
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    return true;
  });

  const afterPeriodNet =
    toMs !== null
      ? entries
          .filter((e) => isActive(e) && new Date(e.occurredAtUtc).getTime() > toMs)
          .reduce(
            (sum, e) =>
              sum + (String(e.entryType).toUpperCase() === 'RECEIPT' ? Number(e.amount || 0) : -Number(e.amount || 0)),
            0
          )
      : 0;

  const totalReceipts = periodEntries
    .filter((e) => String(e.entryType).toUpperCase() === 'RECEIPT')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);
  const totalPayments = periodEntries
    .filter((e) => String(e.entryType).toUpperCase() === 'PAYMENT')
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const totalClosingBalance = Math.max(0, currentFundClosing - afterPeriodNet);
  const totalOpeningBalance = Math.max(0, totalClosingBalance - totalReceipts + totalPayments);

  return ok({
    totalOpeningBalance,
    totalReceipts,
    totalPayments,
    totalClosingBalance,
    totalCashInDrawers,
    totalBankDeposits,
    totalSafeDepositBalance,
  });
});

// ============================================================================
// 1B. LIGHT E-INVOICE & TAXPAYER PROFILE ENDPOINTS (/tax/einvoices, /tax/profile)
// ============================================================================

register('GET', '/tax/profile', () => {
  const profiles = list<any>('taxpayerProfiles');
  return ok(profiles[0] || null);
});

register('PUT', '/tax/profile', ({ body }) => {
  const profiles = list<any>('taxpayerProfiles');
  const current = profiles[0];
  if (current) {
    const updated = update<any>('taxpayerProfiles', current.id, {
      taxpayerName: body?.taxpayerName ?? current.taxpayerName,
      taxCode: body?.taxCode ?? current.taxCode,
      businessLocation: body?.businessLocation ?? current.businessLocation,
      phoneNumber: body?.phoneNumber ?? current.phoneNumber,
      taxAuthorityName: body?.taxAuthorityName ?? current.taxAuthorityName,
      householdGroup: Number(body?.householdGroup ?? current.householdGroup),
      businessSectorName: body?.businessSectorName ?? current.businessSectorName,
      defaultInvoiceSymbol: body?.defaultInvoiceSymbol ?? current.defaultInvoiceSymbol,
      signerName: body?.signerName ?? current.signerName,
    });
    saveDb();
    return ok(updated, 'Đã cập nhật thông tin hồ sơ thuế.');
  }
  const created = insert('taxpayerProfiles', { id: 'tax-profile-default', ...body });
  saveDb();
  return ok(created, 'Đã lưu thông tin hồ sơ thuế.');
});

register('GET', '/tax/einvoices', ({ queryObject }) => {
  const status = queryObject.status ? String(queryObject.status) : 'ALL';
  const keyword = queryObject.keyword ? String(queryObject.keyword).trim().toLowerCase() : '';
  const branchId = queryObject.branchId;
  let items = [...list<any>('eInvoiceRecords')];

  if (branchId && branchId !== 'ALL') {
    items = items.filter((i) => i.branchId === branchId);
  }
  if (status && status !== 'ALL') {
    if (status === 'AdjustedOrReplaced') {
      items = items.filter((i) => i.nature === 'Adjusted' || i.nature === 'Replaced');
    } else {
      items = items.filter((i) => i.status === status);
    }
  }
  if (keyword) {
    items = items.filter(
      (i) =>
        String(i.orderCode || '').toLowerCase().includes(keyword) ||
        String(i.invoiceNumber || '').toLowerCase().includes(keyword) ||
        String(i.invoiceSymbol || '').toLowerCase().includes(keyword) ||
        String(i.customerName || '').toLowerCase().includes(keyword)
    );
  }

  items.sort((a, b) => String(b.orderDate || '').localeCompare(String(a.orderDate || '')));
  return ok(items);
});

register('POST', '/tax/einvoices', ({ body }) => {
  const newId = `einv-adj-${Date.now()}`;
  const record = insert<any>('eInvoiceRecords', {
    id: newId,
    orderCode: String(body?.orderCode || `DC-${String(Date.now()).slice(-6)}`),
    orderDate: String(body?.invoiceDate || body?.orderDate || new Date().toISOString().slice(0, 10)),
    branchId: String(body?.branchId || 'b1000000-0000-4000-8000-000000000001'),
    branchName: String(body?.branchName || 'Chi nhánh Quận 1 (Trung tâm)'),
    customerName: String(body?.customerName || 'Khách lẻ tại quầy'),
    customerTaxCode: String(body?.customerTaxCode || ''),
    paymentMethod: String(body?.paymentMethod || 'Chuyển khoản'),
    amount: Number(body?.amount || 0),
    vatTaxable: body?.vatTaxable !== false,
    vatRate: body?.vatTaxable === false ? 0 : 1.0,
    pitRate: 0.5,
    invoiceSymbol: String(body?.invoiceSymbol || ''),
    invoiceNumber: String(body?.invoiceNumber || ''),
    invoiceDate: String(body?.invoiceDate || new Date().toISOString().slice(0, 10)),
    taxAuthorityCode: String(body?.taxAuthorityCode || ''),
    nature: body?.nature === 'Replaced' ? 'Replaced' : body?.nature === 'Adjusted' ? 'Adjusted' : 'Original',
    relatedInvoiceId: String(body?.relatedInvoiceId || ''),
    relatedInvoiceSymbol: String(body?.relatedInvoiceSymbol || ''),
    relatedInvoiceNumber: String(body?.relatedInvoiceNumber || ''),
    relatedInvoiceDate: String(body?.relatedInvoiceDate || ''),
    relatedInvoiceAmount: Number(body?.relatedInvoiceAmount || 0),
    declaredYear: body?.declaredYear ?? null,
    declaredQuarter: body?.declaredQuarter ?? null,
    adjustmentReason: String(body?.adjustmentReason || ''),
    status: String(body?.status || 'Issued'),
    submissionStatus: String(body?.submissionStatus || 'Drafted'),
    excludeReason: '',
  });
  saveDb();
  return ok(record, 'Đã tạo bản ghi hóa đơn điện tử.');
});

register('PUT', '/tax/einvoices/:id', ({ params, body }) => {
  const existing = find<any>('eInvoiceRecords', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy bản ghi hóa đơn.', 'EINVOICE_NOT_FOUND');
  }
  const updated = update<any>('eInvoiceRecords', existing.id, {
    customerName: body?.customerName ?? existing.customerName,
    customerTaxCode: body?.customerTaxCode ?? existing.customerTaxCode,
    invoiceSymbol: body?.invoiceSymbol ?? existing.invoiceSymbol,
    invoiceNumber: body?.invoiceNumber ?? existing.invoiceNumber,
    invoiceDate: body?.invoiceDate ?? existing.invoiceDate,
    taxAuthorityCode: body?.taxAuthorityCode ?? existing.taxAuthorityCode,
    nature: body?.nature ?? existing.nature,
    relatedInvoiceId: body?.relatedInvoiceId ?? existing.relatedInvoiceId,
    relatedInvoiceNumber: body?.relatedInvoiceNumber ?? existing.relatedInvoiceNumber,
    relatedInvoiceSymbol: body?.relatedInvoiceSymbol ?? existing.relatedInvoiceSymbol,
    relatedInvoiceDate: body?.relatedInvoiceDate ?? existing.relatedInvoiceDate,
    relatedInvoiceAmount: body?.relatedInvoiceAmount ?? existing.relatedInvoiceAmount,
    declaredYear: body && 'declaredYear' in body ? body.declaredYear : existing.declaredYear,
    declaredQuarter: body && 'declaredQuarter' in body ? body.declaredQuarter : existing.declaredQuarter,
    adjustmentReason: body?.adjustmentReason ?? existing.adjustmentReason,
    vatTaxable: body && 'vatTaxable' in body ? body.vatTaxable : existing.vatTaxable,
    status: body?.status ?? existing.status,
    submissionStatus: body?.submissionStatus ?? existing.submissionStatus,
    excludeReason: body?.excludeReason ?? existing.excludeReason,
  });
  saveDb();
  return ok(updated, 'Đã cập nhật thông tin hóa đơn điện tử.');
});

register('POST', '/tax/einvoices/bulk-attach', ({ body }) => {
  const ids: string[] = Array.isArray(body?.ids) ? body.ids : [];
  const symbol = String(body?.invoiceSymbol || '').trim();
  const startNumber = Number(body?.startNumber || 1);
  const invoiceDate = String(body?.invoiceDate || new Date().toISOString().slice(0, 10));

  if (ids.length === 0 || !symbol) {
    return fail(400, 'Vui lòng chọn ít nhất 1 đơn hàng và nhập ký hiệu hóa đơn.', 'INVALID_BULK_ATTACH');
  }

  const updatedItems: any[] = [];
  ids.forEach((id, index) => {
    const existing = find<any>('eInvoiceRecords', id);
    if (!existing) return;
    const seqNumber = String(startNumber + index).padStart(8, '0');
    const updated = update<any>('eInvoiceRecords', id, {
      invoiceSymbol: symbol,
      invoiceNumber: seqNumber,
      invoiceDate,
      status: 'Issued',
      submissionStatus: 'Drafted',
      nature: existing.nature || 'Original',
      excludeReason: '',
    });
    if (updated) updatedItems.push(updated);
  });

  saveDb();
  return ok(updatedItems, `Đã lập số hóa đơn điện tử cho ${updatedItems.length} đơn hàng.`);
});

register('GET', '/cashbook/triage/pending', ({ queryObject }) => {
  const branchId = queryObject.branchId;
  let items = list<any>('cashbookTriageItems').filter((t) => !t.resolved);
  if (branchId && branchId !== 'ALL') {
    items = items.filter((t) => !t.branchId || t.branchId === branchId);
  }
  return ok(items);
});

register('POST', '/cashbook/triage/:id/resolve', ({ params, body }) => {
  const item = find<any>('cashbookTriageItems', params.id);
  if (!item) {
    return fail(404, 'Không tìm thấy khoản mục cần phân loại.', 'NOT_FOUND');
  }
  update<any>('cashbookTriageItems', item.id, {
    resolved: true,
    resolutionAction: body?.resolutionAction || 'CLASSIFY',
    resolutionNote: body?.resolutionNote || '',
    nature: body?.nature ?? item.nature,
    isTaxDeductible: Boolean(body?.isTaxDeductible),
    category: body?.category || item.category,
  });
  saveDb();
  return ok({ resolved: true, id: item.id }, 'Đã phân loại khoản mục thu/chi thành công.');
});

// ============================================================================
// 2. FINANCE ACCOUNTS & SEPAY ENDPOINTS (/finance-accounts/*)
// ============================================================================

register('GET', '/finance-accounts', () => {
  return ok(list<any>('financeAccounts'));
});

register('GET', '/finance-accounts/vietqr-default', ({ queryObject }) => {
  const branchId = queryObject.branchId;
  const banks = list<any>('financeAccounts').filter((a) => a.isActive && a.accountType === 'Bank');
  const chosen =
    (branchId && branchId !== 'ALL'
      ? banks.find((a) => a.branchId === branchId && a.isDefaultForVietQr) ||
        banks.find((a) => a.branchId === branchId)
      : undefined) ||
    banks.find((a) => a.isDefaultForVietQr) ||
    banks[0];

  if (!chosen) {
    return fail(404, 'Chưa cấu hình tài khoản ngân hàng VietQR.', 'VIETQR_NOT_CONFIGURED');
  }

  return ok({
    id: chosen.id,
    bankCode: chosen.bankCode || 'VCB',
    bankName: chosen.bankName || 'Vietcombank',
    accountNumber: chosen.accountNumber || '',
    accountHolderName: chosen.accountHolderName || chosen.accountName,
    isSepayEnabled: chosen.sepayConnectionStatus === 'Connected',
    verificationMode: chosen.sepayConnectionStatus === 'Connected' ? 'SEPAY_AUTO' : 'MANUAL',
  });
});

register('GET', '/finance-accounts/sepay/transactions', ({ queryObject }) => {
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 9);
  const branchId = queryObject.branchId;
  const financeAccountId = queryObject.financeAccountId;

  let items = [...list<any>('sepayTransactions')];
  if (branchId && branchId !== 'ALL') {
    items = items.filter((t) => t.branchId === branchId || t.accountBranchId === branchId);
  }
  if (financeAccountId) {
    items = items.filter((t) => t.financeAccountId === financeAccountId);
  }
  items.sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime());
  const paged = paginate(items, page, pageSize);
  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    page: paged.page,
    pageSize: paged.pageSize,
  });
});

register('GET', '/finance-accounts/:id/sepay/transactions', ({ params, queryObject }) => {
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 9);
  const items = list<any>('sepayTransactions')
    .filter((t) => t.financeAccountId === params.id)
    .sort((a, b) => new Date(b.transactionDate).getTime() - new Date(a.transactionDate).getTime());
  const paged = paginate(items, page, pageSize);
  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    page: paged.page,
    pageSize: paged.pageSize,
  });
});

register('POST', '/finance-accounts', ({ body }) => {
  if (!body?.accountName?.trim()) {
    return fail(400, 'Vui lòng nhập tên tài khoản quỹ.', 'INVALID_PAYLOAD');
  }
  if (body?.isDefaultForVietQr) {
    list<any>('financeAccounts').forEach((a) => {
      if (a.isDefaultForVietQr) {
        update<any>('financeAccounts', a.id, { isDefaultForVietQr: false });
      }
    });
  }

  const branchId = body?.branchId || null;
  const created = insert('financeAccounts', {
    id: `acc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    branchId,
    branchName: resolveBranchName(branchId),
    accountName: body.accountName.trim(),
    accountType: body.accountType || 'Bank',
    bankCode: body.bankCode || null,
    bankName: body.bankName || null,
    accountNumber: body.accountNumber || null,
    maskedAccountNumber: maskAccNum(body.accountNumber),
    accountHolderName: body.accountHolderName || null,
    initialBalance: 0,
    currentBalance: 0,
    isActive: body.isActive !== false,
    isDefaultForVietQr: Boolean(body.isDefaultForVietQr),
    sepayConnectionStatus: 'NotConfigured',
    sepayLastVerifiedAtUtc: null,
    sepayLastError: null,
    currency: 'VND',
    hasTransactions: false,
    canEditIdentity: true,
    canDelete: true,
  });

  saveDb();
  return ok(created, 'Đã tạo tài khoản quỹ mới.');
});

register('PUT', '/finance-accounts/:id', ({ params, body }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản quỹ.', 'NOT_FOUND');
  }
  if (body?.isDefaultForVietQr) {
    list<any>('financeAccounts').forEach((a) => {
      if (a.id !== existing.id && a.isDefaultForVietQr) {
        update<any>('financeAccounts', a.id, { isDefaultForVietQr: false });
      }
    });
  }

  const nextBranchId = body?.branchId !== undefined ? body.branchId || null : existing.branchId;
  const nextAccNum = body?.accountNumber !== undefined ? body.accountNumber : existing.accountNumber;

  const updated = update<any>('financeAccounts', existing.id, {
    accountName: body?.accountName?.trim() || existing.accountName,
    accountType: body?.accountType || existing.accountType,
    branchId: nextBranchId,
    branchName: resolveBranchName(nextBranchId),
    bankCode: body?.bankCode !== undefined ? body.bankCode : existing.bankCode,
    bankName: body?.bankName !== undefined ? body.bankName : existing.bankName,
    accountNumber: nextAccNum,
    maskedAccountNumber: maskAccNum(nextAccNum),
    accountHolderName:
      body?.accountHolderName !== undefined ? body.accountHolderName : existing.accountHolderName,
    isDefaultForVietQr:
      typeof body?.isDefaultForVietQr === 'boolean'
        ? body.isDefaultForVietQr
        : existing.isDefaultForVietQr,
    isActive: typeof body?.isActive === 'boolean' ? body.isActive : existing.isActive,
  });

  saveDb();
  return ok(updated, 'Đã cập nhật thông tin tài khoản.');
});

register('DELETE', '/finance-accounts/:id', ({ params }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản quỹ.', 'NOT_FOUND');
  }
  if (existing.hasTransactions || existing.canDelete === false) {
    return fail(
      400,
      'Tài khoản đã phát sinh giao dịch hoặc là tài khoản mặc định hệ thống, vui lòng tắt kích hoạt thay vì xóa.',
      'CANNOT_DELETE_ACCOUNT'
    );
  }
  remove('financeAccounts', existing.id);
  saveDb();
  return ok({ deleted: true });
});

register('PATCH', '/finance-accounts/:id/status', ({ params, body }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản quỹ.', 'NOT_FOUND');
  }
  const updated = update<any>('financeAccounts', existing.id, {
    isActive: Boolean(body?.isActive),
  });
  saveDb();
  return ok(updated);
});

register('POST', '/finance-accounts/:id/sepay/connect', ({ params, body }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản ngân hàng.', 'NOT_FOUND');
  }
  if (!body?.apiToken || !String(body.apiToken).trim()) {
    return fail(400, 'Vui lòng nhập API Token SePay.', 'INVALID_TOKEN');
  }
  const now = new Date().toISOString();
  update<any>('financeAccounts', existing.id, {
    sepayConnectionStatus: 'Connected',
    sepayLastVerifiedAtUtc: now,
    sepayLastError: null,
  });
  saveDb();
  return ok({
    status: 'Connected',
    verifiedAtUtc: now,
    webhookUrl: 'https://demo.mtgrms.vn/api/webhooks/sepay',
    webhookAuthenticationKey: 'demo-sepay-auth-key-2026',
  });
});

register('DELETE', '/finance-accounts/:id/sepay', ({ params }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản ngân hàng.', 'NOT_FOUND');
  }
  update<any>('financeAccounts', existing.id, {
    sepayConnectionStatus: 'NotConfigured',
    sepayLastError: null,
  });
  saveDb();
  return ok({ disconnected: true });
});

register('POST', '/finance-accounts/:id/sepay/resume', ({ params }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản ngân hàng.', 'NOT_FOUND');
  }
  const now = new Date().toISOString();
  update<any>('financeAccounts', existing.id, {
    sepayConnectionStatus: 'Connected',
    sepayLastVerifiedAtUtc: now,
    sepayLastError: null,
  });
  saveDb();
  return ok({ status: 'Connected', verifiedAtUtc: now });
});

register('POST', '/finance-accounts/:id/sepay/verify', ({ params }) => {
  const existing = find<any>('financeAccounts', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy tài khoản ngân hàng.', 'NOT_FOUND');
  }
  const now = new Date().toISOString();
  const nextStatus =
    existing.sepayConnectionStatus === 'NotConfigured' ? 'Connected' : existing.sepayConnectionStatus;
  update<any>('financeAccounts', existing.id, {
    sepayConnectionStatus: nextStatus,
    sepayLastVerifiedAtUtc: now,
    sepayLastError: null,
  });
  saveDb();
  return ok({
    status: nextStatus,
    verifiedAtUtc: now,
    webhookUrl: 'https://demo.mtgrms.vn/api/webhooks/sepay',
  });
});

// ============================================================================
// 3. SERVICE EXPENSES ENDPOINTS (/expenses/*)
// ============================================================================

function filterExpenses(queryObject: Record<string, any>) {
  const branchId = queryObject.branchId;
  const fromMs = parseDateMs(queryObject.fromDate);
  const toMs = parseDateMs(queryObject.toDate);
  const keyword = queryObject.keyword ? String(queryObject.keyword).trim().toLowerCase() : '';
  const category = queryObject.category ? String(queryObject.category).trim() : '';
  const status = queryObject.status ? String(queryObject.status).trim() : '';
  const quickStatus = queryObject.quickStatus ? String(queryObject.quickStatus).trim() : '';
  const isTaxDeductible = queryObject.isTaxDeductible;

  let items = [...list<any>('serviceExpenses')];

  if (branchId && branchId !== 'ALL') {
    items = items.filter((e) => e.branchId === branchId);
  }
  if (fromMs !== null) {
    items = items.filter((e) => new Date(e.expenseDate).getTime() >= fromMs);
  }
  if (toMs !== null) {
    items = items.filter((e) => new Date(e.expenseDate).getTime() <= toMs);
  }
  if (keyword) {
    items = items.filter(
      (e) =>
        String(e.voucherCode || '').toLowerCase().includes(keyword) ||
        String(e.invoiceNumber || '').toLowerCase().includes(keyword) ||
        String(e.beneficiaryName || '').toLowerCase().includes(keyword) ||
        String(e.note || '').toLowerCase().includes(keyword) ||
        String(e.category || '').toLowerCase().includes(keyword)
    );
  }
  if (category) {
    const label =
      EXPENSE_CATEGORY_LABELS[category as keyof typeof EXPENSE_CATEGORY_LABELS] || category;
    items = items.filter((e) => e.category === category || e.category === label);
  }
  if (status) {
    if (status === 'Pending') {
      items = items.filter(
        (e) => e.status === 'Pending' || e.status === 'PendingApproval' || e.status === 'Approved' || e.status === 'Draft'
      );
    } else if (status === 'Cancelled') {
      items = items.filter((e) => e.status === 'Cancelled' || e.status === 'Rejected' || e.status === 'Reversed');
    } else {
      items = items.filter((e) => e.status === status);
    }
  }
  if (quickStatus && quickStatus !== 'ALL') {
    if (quickStatus === 'PENDING_APPROVAL') {
      items = items.filter(
        (e) =>
          e.status === 'PendingApproval' ||
          e.status === 'Draft' ||
          e.status === 'Unresolved' ||
          (e.status !== 'Paid' && e.status !== 'Cancelled' && Boolean(e.isFlaggedAsSuspiciousSplit))
      );
    } else if (quickStatus === 'PENDING_PAYMENT') {
      items = items.filter(
        (e) => e.status === 'Approved' || e.status === 'PendingApproval' || e.status === 'Pending'
      );
    } else if (quickStatus === 'PAID') {
      items = items.filter((e) => e.status === 'Paid');
    } else if (quickStatus === 'SUSPICIOUS') {
      items = items.filter((e) => Boolean(e.isFlaggedAsSuspiciousSplit));
    }
  }
  if (isTaxDeductible !== undefined && isTaxDeductible !== '') {
    const want = String(isTaxDeductible) === 'true';
    items = items.filter((e) => Boolean(e.isTaxDeductible) === want);
  }

  items.sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime());
  return items;
}

register('GET', '/expenses', ({ queryObject }) => {
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 20);
  const filtered = filterExpenses(queryObject);
  const paged = paginate(filtered, page, pageSize);
  return {
    success: true,
    data: paged.items,
    totalItems: paged.totalItems,
  };
});

register('GET', '/expenses/summary', ({ queryObject }) => {
  const filtered = filterExpenses({
    branchId: queryObject.branchId,
    fromDate: queryObject.fromDate,
    toDate: queryObject.toDate,
  }).filter((e) => e.status !== 'Cancelled' && e.status !== 'Rejected' && e.status !== 'Reversed');

  const todayYmd = new Date().toISOString().slice(0, 10);

  const totalAmount = filtered.reduce((s, e) => s + Number(e.amount || 0), 0);
  const paidAmount = filtered
    .filter((e) => e.status === 'Paid')
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const pendingApprovalAmount = filtered
    .filter((e) => e.status !== 'Paid')
    .reduce((s, e) => s + Number(e.amount || 0), 0);
  const overdueCount = filtered.filter(
    (e) => e.status !== 'Paid' && e.dueDate && String(e.dueDate).slice(0, 10) < todayYmd
  ).length;
  const suspiciousItems = filtered.filter((e) => Boolean(e.isFlaggedAsSuspiciousSplit));
  const suspiciousCount = suspiciousItems.length;
  const suspiciousAmount = suspiciousItems.reduce((s, e) => s + Number(e.amount || 0), 0);

  return ok({
    totalAmount,
    pendingApprovalAmount,
    paidAmount,
    overdueCount,
    suspiciousAmount,
    suspiciousCount,
  });
});

register('POST', '/expenses', ({ body }) => {
  const amount = Number(body?.amount || 0);
  if (amount <= 0) {
    return fail(400, 'Số tiền chi phí phải lớn hơn 0.', 'INVALID_AMOUNT');
  }
  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const suspicious = amount >= 4_500_000 && amount < 5_000_000 && !body?.invoiceNumber;
  const voucherCode = makeCode('EXP');

  const created = insert('serviceExpenses', {
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    voucherCode,
    referenceCode: null,
    paymentSourceType: body?.paymentSourceType === 3 || amount >= 5_000_000 ? 'Bank' : 'Till',
    paymentSourceAccountId: body?.paymentSourceAccountId || null,
    branchId,
    branchName: resolveBranchName(branchId),
    beneficiaryName: body?.beneficiaryName || 'Nhà cung cấp dịch vụ',
    category: body?.category || 'Chi phí khác',
    amount,
    status: suspicious ? 'PendingApproval' : 'Approved',
    expenseDate: body?.expenseDate || new Date().toISOString(),
    dueDate: body?.dueDate || new Date().toISOString().slice(0, 10),
    isTaxDeductible: typeof body?.isTaxDeductible === 'boolean' ? body.isTaxDeductible : true,
    invoiceNumber: body?.invoiceNumber || null,
    sellerTaxCode: body?.sellerTaxCode || null,
    evidenceAttachmentUrl: body?.evidenceAttachmentUrl || null,
    isFlaggedAsSuspiciousSplit: suspicious,
    suspiciousReason: suspicious
      ? 'Khoản chi cận ngưỡng 5.000.000đ và thiếu hóa đơn điện tử — cần chủ tiệm phê duyệt.'
      : null,
    note: body?.note || null,
  });

  saveDb();
  return ok(created, 'Đã tạo phiếu chi phí dịch vụ thành công.');
});

register('POST', '/expenses/:id/approve', ({ params, body }) => {
  const exp = find<any>('serviceExpenses', params.id);
  if (!exp) {
    return fail(404, 'Không tìm thấy phiếu chi phí.', 'NOT_FOUND');
  }
  const noteAppend = body?.note ? ` | Duyệt: ${body.note}` : '';
  const updated = update<any>('serviceExpenses', exp.id, {
    status: 'Approved',
    isFlaggedAsSuspiciousSplit: false,
    note: `${exp.note || ''}${noteAppend}`.trim() || null,
  });
  saveDb();
  return ok(updated, 'Đã phê duyệt phiếu chi phí.');
});

register('POST', '/expenses/:id/disburse', ({ params, body }) => {
  const exp = find<any>('serviceExpenses', params.id);
  if (!exp) {
    return fail(404, 'Không tìm thấy phiếu chi phí.', 'NOT_FOUND');
  }
  if (exp.status === 'Paid') {
    return fail(400, 'Phiếu chi này đã được thanh toán trước đó.', 'ALREADY_PAID');
  }
  if (exp.status === 'Cancelled' || exp.status === 'Rejected') {
    return fail(400, 'Không thể xuất quỹ cho phiếu chi đã hủy.', 'INVALID_STATUS');
  }

  const acc = find<any>('financeAccounts', body?.paymentSourceAccountId);
  if (!acc) {
    return fail(404, 'Không tìm thấy tài khoản quỹ xuất tiền.', 'ACCOUNT_NOT_FOUND');
  }
  const amount = Number(exp.amount || 0);
  if (Number(acc.currentBalance || 0) < amount) {
    return fail(
      400,
      `Tài khoản "${acc.accountName}" không đủ số dư để chi tiền.`,
      'INSUFFICIENT_BALANCE'
    );
  }

  const nextBalance = Number(acc.currentBalance || 0) - amount;
  update<any>('financeAccounts', acc.id, {
    currentBalance: nextBalance,
    hasTransactions: true,
  });

  const entryCode = makeCode('PC');
  insert('cashbookTransactions', {
    id: `cb-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    entryCode,
    accountId: acc.id,
    accountType: acc.accountType,
    branchId: exp.branchId || acc.branchId || null,
    entryType: 'PAYMENT',
    amount,
    balanceAfter: nextBalance,
    sourceType: 'EXPENSE',
    sourceId: exp.id,
    referenceCode: exp.voucherCode,
    auditHash: makeHash(`${entryCode}-${exp.id}-${Date.now()}`),
    isVoided: false,
    description: body?.note || exp.note || `Chi ${exp.category} - ${exp.beneficiaryName}`,
    occurredAtUtc: new Date().toISOString(),
    categoryCode: 'EXPENSE',
    financialNature: 'OperatingExpense',
    taxTreatment: exp.isTaxDeductible ? 'DeductibleExpense' : 'NonDeductibleExpense',
  });

  const updated = update<any>('serviceExpenses', exp.id, {
    status: 'Paid',
    paymentSourceAccountId: acc.id,
    paymentSourceType: acc.accountType,
    referenceCode: entryCode,
    isFlaggedAsSuspiciousSplit: false,
  });

  saveDb();
  return ok(updated, 'Đã xuất quỹ thanh toán chi phí và ghi nhận sổ quỹ.');
});

register('POST', '/expenses/:id/cancel', ({ params, body }) => {
  const exp = find<any>('serviceExpenses', params.id);
  if (!exp) {
    return fail(404, 'Không tìm thấy phiếu chi phí.', 'NOT_FOUND');
  }
  const updated = update<any>('serviceExpenses', exp.id, {
    status: 'Cancelled',
    note: `${exp.note || ''}${body?.reason ? ` | Hủy: ${body.reason}` : ''}`.trim() || null,
  });
  saveDb();
  return ok(updated, 'Đã hủy phiếu chi phí.');
});

register('POST', '/expenses/:id/reject', ({ params, body }) => {
  const exp = find<any>('serviceExpenses', params.id);
  if (!exp) {
    return fail(404, 'Không tìm thấy phiếu chi phí.', 'NOT_FOUND');
  }
  const updated = update<any>('serviceExpenses', exp.id, {
    status: 'Cancelled',
    note: `${exp.note || ''}${body?.reason ? ` | Từ chối: ${body.reason}` : ''}`.trim() || null,
  });
  saveDb();
  return ok(updated, 'Đã từ chối phê duyệt phiếu chi phí.');
});

register('PATCH', '/expenses/:id/tax-deductible', ({ params, body }) => {
  const exp = find<any>('serviceExpenses', params.id);
  if (!exp) {
    return fail(404, 'Không tìm thấy phiếu chi phí.', 'NOT_FOUND');
  }
  const updated = update<any>('serviceExpenses', exp.id, {
    isTaxDeductible: Boolean(body?.isTaxDeductible),
  });
  saveDb();
  return ok(updated, 'Đã cập nhật phân loại chi phí hợp lệ tính thuế.');
});

// ============================================================================
// 4. BRANCHES & FINANCE OVERVIEW & P&L REPORTS
// ============================================================================

register('GET', '/branches', () => {
  const branches = list<any>('branches');
  return ok({
    items: branches,
    totalItems: branches.length,
  });
});

register('GET', '/finance/overview', ({ queryObject }) => {
  const branchId = queryObject.branchId && queryObject.branchId !== 'ALL' ? queryObject.branchId : null;
  const fromUtc = queryObject.fromDate || new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString();
  const toUtc = queryObject.toDate || new Date().toISOString();
  const nowIso = new Date().toISOString();

  const allBranches = list<any>('branches').filter((b) => !b.isWarehouse);
  const scopedBranches = branchId ? allBranches.filter((b) => b.id === branchId) : allBranches;
  const accounts = list<any>('financeAccounts').filter((a) => a.isActive);
  const txList = list<any>('cashbookTransactions').filter(
    (e) => !e.isVoided && e.sourceType !== 'COMPENSATING' && e.sourceType !== 'EXPENSE_REVERSAL'
  );
  const fromMs = parseDateMs(fromUtc);
  const toMs = parseDateMs(toUtc);
  const periodTx = txList.filter((e) => {
    const ms = new Date(e.occurredAtUtc).getTime();
    if (fromMs !== null && ms < fromMs) return false;
    if (toMs !== null && ms > toMs) return false;
    return true;
  });

  const customers = list<any>('customers');
  const suppliers = list<any>('suppliers');
  const pendingExpenses = list<any>('serviceExpenses').filter(
    (e) => e.status === 'Approved' || e.status === 'PendingApproval' || e.status === 'Pending'
  );

  const branchRows = scopedBranches.map((b, idx) => {
    const bAccounts = accounts.filter((a) => a.branchId === b.id);
    const cashAtRegisters = bAccounts
      .filter((a) => a.accountType === 'Till')
      .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
    const safeDeposit = bAccounts
      .filter((a) => a.accountType === 'Safe')
      .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
    const bankBalanceBranch = bAccounts
      .filter((a) => a.accountType === 'Bank')
      .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
    const closingBalance = cashAtRegisters + safeDeposit + bankBalanceBranch;

    const bTx = (periodTx.length > 0 ? periodTx : txList).filter((t) => t.branchId === b.id);
    const cashIn = bTx
      .filter((t) => t.entryType === 'RECEIPT' && t.financialNature !== 'InternalTransfer')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const cashOut = bTx
      .filter((t) => t.entryType === 'PAYMENT' && t.financialNature !== 'InternalTransfer')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const internalIn = bTx
      .filter((t) => t.entryType === 'RECEIPT' && t.financialNature === 'InternalTransfer')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const internalOut = bTx
      .filter((t) => t.entryType === 'PAYMENT' && t.financialNature === 'InternalTransfer')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const internalTransferNet = internalIn - internalOut;
    const netCashFlow = cashIn - cashOut;
    const openingBalance = Math.max(0, closingBalance - netCashFlow - internalTransferNet);

    const branchExpPending = pendingExpenses.filter((e) => e.branchId === b.id);
    const branchRec =
      idx === 0
        ? customers.reduce((s, c) => s + Number(c.currentDebt || 0), 0) * 0.65
        : customers.reduce((s, c) => s + Number(c.currentDebt || 0), 0) * 0.35;
    const branchSupplierDebt =
      idx === 0
        ? suppliers.reduce((s, sup) => s + Number(sup.currentDebt || 0), 0) * 0.7
        : suppliers.reduce((s, sup) => s + Number(sup.currentDebt || 0), 0) * 0.3;
    const pendingPayableAmount =
      Math.round(branchSupplierDebt) + branchExpPending.reduce((s, e) => s + Number(e.amount || 0), 0);
    const pendingPayableCount = branchExpPending.length + (branchSupplierDebt > 0 ? 1 : 0);

    return {
      branchId: b.id,
      branchCode: b.code || `CN-0${idx + 1}`,
      branchName: b.name,
      openingBalance,
      cashIn,
      cashOut,
      netCashFlow,
      internalTransferNet,
      closingBalance,
      cashAtRegisters,
      safeDeposit,
      cashInTransit: 0,
      receivableAmount: Math.round(branchRec),
      pendingPayableAmount,
      pendingPayableCount,
      status: pendingPayableCount > 2 ? ('ATTENTION' as const) : ('HEALTHY' as const),
    };
  });

  const cashAtRegisters = accounts
    .filter((a) => (!branchId || a.branchId === branchId) && a.accountType === 'Till')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const safeDeposit = accounts
    .filter((a) => (!branchId || a.branchId === branchId) && a.accountType === 'Safe')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const bankBalance = accounts
    .filter((a) => (!branchId || a.branchId === branchId) && a.accountType === 'Bank')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const unallocatedBankBalance = branchId
    ? 0
    : accounts
        .filter((a) => !a.branchId && a.accountType === 'Bank')
        .reduce((s, a) => s + Number(a.currentBalance || 0), 0);

  const cashIn = branchRows.reduce((s, r) => s + r.cashIn, 0);
  const cashOut = branchRows.reduce((s, r) => s + r.cashOut, 0);
  const internalTransferNet = branchRows.reduce((s, r) => s + r.internalTransferNet, 0);
  const closingBalance = cashAtRegisters + safeDeposit + bankBalance;
  const netCashFlow = cashIn - cashOut;
  const openingBalance = Math.max(0, closingBalance - netCashFlow - internalTransferNet);

  const totalDebtors = customers.filter((c) => Number(c.currentDebt || 0) > 0);
  const receivableAmount = branchId
    ? branchRows.reduce((s, r) => s + r.receivableAmount, 0)
    : totalDebtors.reduce((s, c) => s + Number(c.currentDebt || 0), 0);
  const pendingPayableAmount = branchRows.reduce((s, r) => s + r.pendingPayableAmount, 0);
  const pendingPayableCount = branchRows.reduce((s, r) => s + r.pendingPayableCount, 0);

  return ok({
    scope: {
      branchId,
      branchName: branchId ? resolveBranchName(branchId) : 'Toàn hệ thống (Tất cả chi nhánh)',
      branchCount: scopedBranches.length,
    },
    period: {
      fromUtc,
      toUtc,
      timeZone: 'Asia/Ho_Chi_Minh',
    },
    positionAsOfUtc: nowIso,
    generatedAtUtc: nowIso,
    totals: {
      openingBalance,
      cashIn,
      cashOut,
      netCashFlow,
      internalTransferNet,
      closingBalance,
      availableCash: cashAtRegisters + bankBalance,
      cashAtRegisters,
      safeDeposit,
      bankBalance,
      unallocatedBankBalance,
      cashInTransit: 0,
    },
    attention: {
      receivableAmount,
      debtorCount: totalDebtors.length,
      pendingPayableAmount,
      pendingPayableCount,
      cashInTransit: 0,
      pendingCashMovementCount: list<any>('cashbookTriageItems').filter((t) => !t.resolved).length,
      isCurrentSnapshot: true,
    },
    branches: branchRows,
  });
});

function computePnlMetrics(branchId?: string | null, fromDate?: string, toDate?: string) {
  const days = getDateSpanDays(fromDate, toDate);
  const scale = getBranchScaleFactor(branchId);

  // Realistic daily retail grocery revenue ~18.5M VND across all branches
  const dailyGross = 18_650_000 * scale;
  const effectiveDays = Math.min(days, 365);
  const grossRevenue = Math.round(dailyGross * effectiveDays);
  const discounts = Math.round(grossRevenue * 0.024);
  const salesReturns = Math.round(grossRevenue * 0.007);
  const netRevenue = grossRevenue - discounts - salesReturns;

  const cogs = Math.round(netRevenue * 0.715);
  const grossProfit = netRevenue - cogs;
  const grossMarginPercentage = netRevenue > 0 ? Math.round((grossProfit / netRevenue) * 1000) / 10 : 0;

  const baseRent = Math.round(25_000_000 * scale * Math.max(0.15, effectiveDays / 30));
  const baseSalary = Math.round(32_000_000 * scale * Math.max(0.15, effectiveDays / 30));
  const baseUtility = Math.round(6_800_000 * scale * Math.max(0.15, effectiveDays / 30));
  const baseOther = Math.round(3_400_000 * scale * Math.max(0.15, effectiveDays / 30));

  const categories = [
    { category: 'Chi lương nhân viên', amount: baseSalary, percentageOfRevenue: Math.round((baseSalary / Math.max(1, netRevenue)) * 1000) / 10 },
    { category: 'Thuê mặt bằng', amount: baseRent, percentageOfRevenue: Math.round((baseRent / Math.max(1, netRevenue)) * 1000) / 10 },
    { category: 'Tiền điện, nước & Internet', amount: baseUtility, percentageOfRevenue: Math.round((baseUtility / Math.max(1, netRevenue)) * 1000) / 10 },
    { category: 'Bảo trì & Chi phí khác', amount: baseOther, percentageOfRevenue: Math.round((baseOther / Math.max(1, netRevenue)) * 1000) / 10 },
  ];
  const operatingExpensesTotal = categories.reduce((s, c) => s + c.amount, 0);
  const shrinkageLoss = Math.round(netRevenue * 0.008);
  const netProfit = grossProfit - operatingExpensesTotal - shrinkageLoss;
  const netMarginPercentage = netRevenue > 0 ? Math.round((netProfit / netRevenue) * 1000) / 10 : 0;

  // Estimate household tax (1% VAT + 0.35% effective PIT)
  const estimatedTaxAmount = Math.round(netRevenue * 0.0135);
  const totalOrders = Math.max(1, Math.round(netRevenue / 215_000));
  const averageOrderValue = Math.round(netRevenue / totalOrders);

  const fefoCogs = Math.round(cogs * 1.008);
  const products = list<any>('products');
  const weights = [0.22, 0.18, 0.15, 0.13, 0.11, 0.09, 0.07, 0.05];
  const topProducts = products.slice(0, 8).map((p, idx) => {
    const rev = Math.round(netRevenue * weights[idx] * 0.48);
    const qty = Math.max(1, Math.round(rev / Math.max(1000, Number(p.retailPrice || 20000))));
    const itemCogs = Math.round(qty * Number(p.costPrice || Number(p.retailPrice || 20000) * 0.75));
    const profit = rev - itemCogs;
    return {
      productId: p.id,
      productCode: p.sku || `SP-${idx + 1}`,
      productName: p.name,
      quantitySold: qty,
      revenue: rev,
      cogs: itemCogs,
      profit,
      marginPct: rev > 0 ? Math.round((profit / rev) * 1000) / 10 : 0,
    };
  });

  return {
    grossRevenue,
    discounts,
    salesReturns,
    netRevenue,
    cogs,
    grossProfit,
    grossMarginPercentage,
    operatingExpenses: {
      totalAmount: operatingExpensesTotal,
      categories,
    },
    shrinkageLoss,
    netProfit,
    netMarginPercentage,
    estimatedTaxAmount,
    totalOrders,
    averageOrderValue,
    cogsSource: 'ACTUAL' as const,
    cogsEstimatedPercentage: 0,
    cogsWarningNotice: null,
    cogsComparison: {
      weightedAverageCogs: cogs,
      fefoSpecificCogs: fefoCogs,
      cogsVariance: fefoCogs - cogs,
      weightedAverageGrossProfit: grossProfit,
      fefoSpecificGrossProfit: netRevenue - fefoCogs,
      weightedAverageGrossMarginPct: grossMarginPercentage,
      fefoSpecificGrossMarginPct: netRevenue > 0 ? Math.round(((netRevenue - fefoCogs) / netRevenue) * 1000) / 10 : 0,
      weightedAverageNetProfit: netProfit,
      fefoSpecificNetProfit: netRevenue - fefoCogs - operatingExpensesTotal - shrinkageLoss,
      appliedTaxMethod: 'WEIGHTED_AVERAGE_TT152',
    },
    topProducts,
  };
}

register('GET', '/finance/reports/pnl/summary', ({ queryObject }) => {
  return ok(computePnlMetrics(queryObject.branchId, queryObject.fromDate, queryObject.toDate));
});

register('GET', '/finance/reports/pnl/trend', ({ queryObject }) => {
  const days = Math.min(30, getDateSpanDays(queryObject.fromDate, queryObject.toDate));
  const pointsCount = Math.max(1, days);
  const scale = getBranchScaleFactor(queryObject.branchId);
  const endDate = queryObject.toDate ? new Date(queryObject.toDate) : new Date();
  const points: any[] = [];

  for (let i = pointsCount - 1; i >= 0; i--) {
    const d = new Date(endDate);
    d.setDate(d.getDate() - i);
    const wave = 0.85 + ((i * 7) % 5) * 0.08;
    const rev = Math.round(18_100_000 * scale * wave);
    const cogs = Math.round(rev * 0.715);
    const expenses = Math.round(rev * 0.13);
    points.push({
      date: d.toISOString(),
      revenue: rev,
      cogs,
      expenses,
      netProfit: rev - cogs - expenses,
    });
  }

  return ok(points);
});

register('GET', '/finance/reports/pnl/comparison', ({ queryObject }) => {
  const current = computePnlMetrics(queryObject.branchId, queryObject.fromDate, queryObject.toDate);
  const prevOpex = Math.round(current.operatingExpenses.totalAmount * 1.035);
  const prevOrders = Math.max(1, Math.round(current.totalOrders * 0.91));
  const prevAov = Math.round(current.averageOrderValue * 0.96);

  return ok({
    revenueGrowthPercentage: 11.4,
    grossProfitGrowthPercentage: 12.9,
    netProfitGrowthPercentage: 16.2,
    previousPeriod: {
      operatingExpenses: {
        totalAmount: prevOpex,
      },
      totalOrders: prevOrders,
      averageOrderValue: prevAov,
    },
  });
});

// ============================================================================
// 5. TAX SNAPSHOT ENDPOINTS (/tax/household/*)
// ============================================================================

function parsePeriodTypeNum(val: any): TaxPeriodType {
  if (val === 'Month' || Number(val) === 1) return TaxPeriodType.Month;
  if (val === 'Year' || Number(val) === 3) return TaxPeriodType.Year;
  return TaxPeriodType.Quarter;
}

function parseCalcMethodNum(val: any): TaxCalculationMethod {
  if (val === 'Exempt' || Number(val) === 0) return TaxCalculationMethod.Exempt;
  if (val === 'DeclarationBased' || Number(val) === 2) return TaxCalculationMethod.DeclarationBased;
  return TaxCalculationMethod.RevenuePercentage;
}

function buildComputedTaxSummary(query: Record<string, any>) {
  const nowYear = new Date().getFullYear();
  const year = Number(query.year || nowYear);
  const periodType = parsePeriodTypeNum(query.periodType);
  const periodNumber = Number(query.periodNumber || 1);
  const branchId = query.branchId && query.branchId !== 'ALL' ? String(query.branchId) : undefined;
  const calculationMethod = parseCalcMethodNum(query.calculationMethod ?? query.method);
  const tier2Method: 'REVENUE_EXCESS' | 'PROFIT_15' =
    query.tier2Method === 'PROFIT_15' ? 'PROFIT_15' : 'REVENUE_EXCESS';
  const applyVatReduction =
    (String(query.applyVatReduction) === 'true' || Boolean(query.applyVatReduction2026)) && year <= 2026;
  const vatReductionPercentage =
    query.vatReductionPercentage != null && !Number.isNaN(Number(query.vatReductionPercentage))
      ? Number(query.vatReductionPercentage)
      : 20;
  const applyPitReduction =
    query.applyPitReduction !== 'false' && query.applyPitReduction !== false && year >= 2026 && year <= 2027;

  const scale = getBranchScaleFactor(branchId);
  let periodGross = Math.round(585_000_000 * scale);
  let priorAccumulated = Math.round(1_107_500_000 * scale);

  if (periodType === TaxPeriodType.Month) {
    periodGross = Math.round(195_000_000 * scale);
    priorAccumulated = Math.round(periodGross * Math.max(0, periodNumber - 1));
  } else if (periodType === TaxPeriodType.Year) {
    priorAccumulated = 0;
    periodGross = Math.round(2_280_000_000 * scale);
  } else {
    if (periodNumber === 1) {
      priorAccumulated = 0;
      periodGross = Math.round(512_000_000 * scale);
    } else if (periodNumber === 2) {
      priorAccumulated = Math.round(512_000_000 * scale);
      periodGross = Math.round(573_000_000 * scale);
    } else if (periodNumber === 3) {
      priorAccumulated = Math.round(1_085_000_000 * scale);
      periodGross = Math.round(607_500_000 * scale);
    } else {
      priorAccumulated = Math.round(1_692_500_000 * scale);
      periodGross = Math.round(587_500_000 * scale);
    }
  }

  const discountAmountInPeriod = Math.round(periodGross * 0.02);
  const returnAmountInPeriod = Math.round(periodGross * 0.005);
  const taxableRevenueInPeriod = periodGross - discountAmountInPeriod - returnAmountInPeriod;
  const annualAccumulatedRevenue = priorAccumulated + taxableRevenueInPeriod;

  const exemptionThreshold = 1_000_000_000;
  const isTaxExempt = annualAccumulatedRevenue <= exemptionThreshold;

  let householdGroup: HouseholdTaxGroup = HouseholdTaxGroup.Group1_Under1B;
  let householdGroupName = 'Nhóm 1: Doanh thu ≤ 1 tỷ/năm (Miễn thuế GTGT & TNCN)';
  if (annualAccumulatedRevenue > 50_000_000_000) {
    householdGroup = HouseholdTaxGroup.Group4_Over50B;
    householdGroupName = 'Nhóm 4: Doanh thu > 50 tỷ/năm (Kê khai quy mô lớn)';
  } else if (annualAccumulatedRevenue > 3_000_000_000) {
    householdGroup = HouseholdTaxGroup.Group3_3BTo50B;
    householdGroupName = 'Nhóm 3: Doanh thu 3 - 50 tỷ/năm (Bắt buộc kê khai)';
  } else if (annualAccumulatedRevenue > 1_000_000_000) {
    householdGroup = HouseholdTaxGroup.Group2_1BTo3B;
    householdGroupName = 'Nhóm 2: Doanh thu 1 - 3 tỷ/năm (Nghị định 68/2026)';
  }

  const originalVatRate =
    query.customVatRate != null && !Number.isNaN(Number(query.customVatRate))
      ? Number(query.customVatRate)
      : 1.0;
  const vatRate = applyVatReduction
    ? Math.round(originalVatRate * (1 - vatReductionPercentage / 100) * 10000) / 10000
    : originalVatRate;

  const vatTaxableRevenue = isTaxExempt ? 0 : taxableRevenueInPeriod;
  const vatAmount = isTaxExempt ? 0 : Math.round(vatTaxableRevenue * (vatRate / 100));

  const customPitRate =
    query.customPitRate != null && !Number.isNaN(Number(query.customPitRate))
      ? Number(query.customPitRate)
      : calculationMethod === TaxCalculationMethod.DeclarationBased || tier2Method === 'PROFIT_15'
      ? 15.0
      : 0.5;

  const cogsAmount = Math.round(taxableRevenueInPeriod * 0.71);
  const opexAmount = Math.round(taxableRevenueInPeriod * 0.125);
  const deductibleExpensesInPeriod = cogsAmount + opexAmount;

  let pitTaxableRevenue = 0;
  let pitBeforeReduction = 0;
  if (!isTaxExempt) {
    if (calculationMethod === TaxCalculationMethod.DeclarationBased || tier2Method === 'PROFIT_15') {
      pitTaxableRevenue = Math.max(0, taxableRevenueInPeriod - deductibleExpensesInPeriod);
      pitBeforeReduction = Math.round(pitTaxableRevenue * (customPitRate / 100));
    } else {
      const prevExcess = Math.max(0, priorAccumulated - exemptionThreshold);
      const currExcess = Math.max(0, annualAccumulatedRevenue - exemptionThreshold);
      pitTaxableRevenue = Math.max(0, currExcess - prevExcess);
      pitBeforeReduction = Math.round(pitTaxableRevenue * (customPitRate / 100));
    }
  }

  const pitReductionPercentage = applyPitReduction && !isTaxExempt ? 30 : 0;
  const pitReductionAmount = Math.round(pitBeforeReduction * (pitReductionPercentage / 100));
  const pitAmount = Math.max(0, pitBeforeReduction - pitReductionAmount);
  const totalTaxAmount = vatAmount + pitAmount;

  const activeSnap = list<any>('taxSnapshots').find(
    (s) =>
      s.year === year &&
      s.periodType === periodType &&
      s.periodNumber === periodNumber &&
      (s.branchId || undefined) === branchId &&
      s.status !== 'Superseded' &&
      s.status !== 'superseded'
  );

  const isCrossedMidYear =
    priorAccumulated <= exemptionThreshold && annualAccumulatedRevenue > exemptionThreshold;

  return {
    year,
    periodType,
    periodNumber,
    branchId,
    branchName: branchId ? resolveBranchName(branchId) : 'Siêu thị Mini MT-Mart (Toàn hệ thống)',
    filingDeadlineLocal: `20/${String(Math.min(12, periodNumber * 3 + 1)).padStart(2, '0')}/${year}`,
    filingDeadlineNote: 'Hạn nộp chậm nhất ngày cuối cùng của tháng đầu quý tiếp theo (NĐ 68/2026).',
    annualAccumulatedRevenue,
    priorPeriodsAccumulatedRevenue: priorAccumulated,
    householdGroup,
    householdGroupName,
    calculationMethod,
    tier2Method,
    isTaxExempt,
    taxExemptionThreshold: exemptionThreshold,
    isThresholdCrossedMidYear: isCrossedMidYear,
    thresholdExceededNote: isCrossedMidYear
      ? 'Doanh thu lũy kế năm đã vượt ngưỡng 1 tỷ đồng trong kỳ này. Hệ thống tự động áp dụng tính thuế GTGT và TNCN theo quy định.'
      : undefined,
    periodNetRevenue: taxableRevenueInPeriod,
    grossRevenueInPeriod: periodGross,
    discountAmountInPeriod,
    returnAmountInPeriod,
    taxableRevenueInPeriod,
    vatRate,
    originalVatRate,
    vatReductionPercentage: applyVatReduction ? vatReductionPercentage : null,
    isVatReduced: applyVatReduction,
    isVatReductionPolicyActive: year <= 2026,
    vatTaxableRevenue,
    vatAmount,
    customVatRate: query.customVatRate != null ? Number(query.customVatRate) : null,
    customPitRate: query.customPitRate != null ? Number(query.customPitRate) : null,
    pitRate: customPitRate,
    pitTaxableRevenue,
    pitBeforeReduction,
    pitReductionPercentage,
    pitReductionAmount,
    isPitReduced: applyPitReduction && !isTaxExempt,
    requiresPitReductionAdjustmentForm03: false,
    pitReductionFormCode: applyPitReduction ? 'NĐ 398/2026' : null,
    pitAmount,
    isCogsEstimated: false,
    estimatedCogsWarningAmount: 0,
    cogsAmount,
    opexAmount,
    deductibleExpensesInPeriod,
    ytdRevenue: annualAccumulatedRevenue,
    ytdExpenses: Math.round(annualAccumulatedRevenue * 0.83),
    taxableIncomeYtd: Math.round(annualAccumulatedRevenue * 0.17),
    taxDueYtdBeforeReduction: pitBeforeReduction,
    pitReductionYtd: pitReductionAmount,
    taxDueYtd: pitAmount,
    priorDeclaredPitTax: 0,
    overpaidTaxCarry: 0,
    taxableIncomeDeclaration: Math.max(0, taxableRevenueInPeriod - deductibleExpensesInPeriod),
    declarationPitAmount: pitAmount,
    excludedCashExpensesAmount: 920_000,
    excludedCashExpensesCount: 1,
    excludedOwnerSalaryAmount: 0,
    excludedOwnerSalaryCount: 0,
    riskyGoodsReceipts: [],
    totalTaxAmount,
    booksSummary: {
      primaryBookCode: isTaxExempt ? 'S1a-HKD' : 'S2a-HKD',
      totalRecordedRevenue: taxableRevenueInPeriod,
      totalRecordedExpenses: deductibleExpensesInPeriod,
      totalCashAndBankReceipts: taxableRevenueInPeriod,
      totalCashAndBankDisbursements: deductibleExpensesInPeriod,
      totalTaxObligationsAccrued: totalTaxAmount,
      totalTaxPaidToState: activeSnap ? activeSnap.totalTaxAmount : 0,
    },
    isFinalized: Boolean(activeSnap),
    snapshotId: activeSnap?.id,
    finalizedAtUtc: activeSnap?.finalizedAtUtc,
    finalizedBy: activeSnap?.finalizedBy,
  };
}

register('GET', '/tax/household/summary', ({ queryObject }) => {
  return ok(buildComputedTaxSummary(queryObject));
});

register('GET', '/tax/household/declarations/01-cnkd/preview', ({ queryObject }) => {
  const s = buildComputedTaxSummary(queryObject);
  const periodLabel =
    s.periodType === TaxPeriodType.Month
      ? `Tháng ${String(s.periodNumber).padStart(2, '0')}/${s.year}`
      : s.periodType === TaxPeriodType.Year
      ? `Năm ${s.year}`
      : `Quý ${s.periodNumber}/${s.year}`;

  return ok({
    formCode: '01/CNKD',
    formTitle: 'TỜ KHAI THUẾ ĐỐI VỚI HỘ KINH DOANH, CÁ NHÂN KINH DOANH',
    legalBasis: 'Thông tư 152/2025/TT-BTC, Nghị định 68/2026/NĐ-CP & Nghị định 398/2026/NĐ-CP',
    isFinalized: s.isFinalized,
    snapshotId: s.snapshotId,
    revisionNumber: 1,
    generatedAtUtc: new Date().toISOString(),
    year: s.year,
    periodType: s.periodType,
    periodNumber: s.periodNumber,
    periodLabel,
    filingDeadlineLocal: s.filingDeadlineLocal || `20/01/${s.year + 1}`,
    isFirstDeclaration: true,
    isSupplementaryDeclaration: false,
    taxpayer: {
      taxpayerName: 'Hộ Kinh Doanh Siêu Thị Mini MT-Mart',
      taxCode: '0316899012-001',
      businessLocation: '45 Lê Duẩn, Bến Nghé, Quận 1, TP.HCM',
      phoneNumber: '0902000002',
      taxAuthorityName: 'Chi cục Thuế Quận 1 - TP. Hồ Chí Minh',
    },
    lines: [
      {
        sequence: 1,
        businessSector: 'Phân phối, cung cấp hàng hóa (Bán lẻ tạp hóa, thực phẩm)',
        taxCode: '4711',
        totalRevenue: s.taxableRevenueInPeriod,
        vatNonTaxableRevenue: s.isTaxExempt ? s.taxableRevenueInPeriod : 0,
        vatTaxableRevenue: s.vatTaxableRevenue,
        vatZeroRateRevenue: 0,
        vatRate: s.vatRate,
        vatAmount: s.vatAmount,
        pitTaxableRevenue: s.pitTaxableRevenue,
        pitRevenueDeduction: s.isTaxExempt ? s.taxableRevenueInPeriod : Math.max(0, s.taxableRevenueInPeriod - s.pitTaxableRevenue),
        pitRate: s.pitRate,
        pitAmount: s.pitAmount,
      },
    ],
    totalVatAmount: s.vatAmount,
    totalPitAmount: s.pitAmount,
    pitBeforeReduction: s.pitBeforeReduction,
    pitReductionPercentage: s.pitReductionPercentage,
    pitReductionAmount: s.pitReductionAmount,
    isPitReduced: s.isPitReduced,
    pitReductionFormCode: s.pitReductionFormCode,
    pitReductionNote: s.isPitReduced ? 'Đã áp dụng giảm 30% thuế TNCN theo NĐ 398/2026/NĐ-CP.' : null,
    isProvisionalPitPeriod: false,
    estimatedAnnualSettlementPit: s.pitAmount,
    totalTaxAmount: s.totalTaxAmount,
    requiresBusinessActivityAppendix: s.calculationMethod === TaxCalculationMethod.DeclarationBased,
    appendixCode: '01-2/BK-HDKD',
    appendixRevenue: s.taxableRevenueInPeriod,
    appendixCogs: s.cogsAmount || 0,
    appendixOpex: s.opexAmount || 0,
    appendixTaxableIncome: s.taxableIncomeDeclaration,
    isProfileComplete: true,
    missingProfileFields: [],
    dataNotice: 'Số liệu tổng hợp tự động từ hóa đơn POS, phiếu nhập kho và sổ chi phí dịch vụ.',
  });
});

register('GET', '/tax/household/books', ({ queryObject }) => {
  const s = buildComputedTaxSummary(queryObject);
  const bookType = queryObject.bookType ? Number(queryObject.bookType) : undefined;
  const year = s.year;
  const nowIso = new Date().toISOString();
  const rev = s.taxableRevenueInPeriod;

  const entries: any[] = [
    // S1a
    {
      voucherNumber: `HD-${year}-01`,
      voucherDate: nowIso,
      description: 'Doanh thu bán lẻ quầy thu ngân POS (Nhóm 1 dưới ngưỡng)',
      amount: rev,
      category: 'Doanh thu bán lẻ',
      bookType: AccountingBookType.S1a_RevenueGroup1,
      bookCode: 'S1a-HKD',
      beneficiaryName: 'Khách hàng bán lẻ',
      invoiceNumber: `BK-POS-${year}`,
      sectionGroup: 'Doanh thu bán hàng hóa, dịch vụ',
    },
    // S2a
    {
      voucherNumber: `BK-${year}-S2A-01`,
      voucherDate: nowIso,
      description: 'Doanh thu bán lẻ hàng tiêu dùng chịu thuế GTGT 1% & TNCN 0.5%',
      amount: Math.round(rev * 0.65),
      category: 'Phân phối hàng hóa',
      bookType: AccountingBookType.S2a_RevenueGroup2,
      bookCode: 'S2a-HKD',
      beneficiaryName: 'Khách hàng tiền mặt POS',
      invoiceNumber: `BK-TM-${year}`,
      sectionGroup: '1. Phân phối, cung cấp hàng hóa (GTGT 1%, TNCN 0.5%)',
      taxRate: s.vatRate,
      taxAmount: Math.round(rev * 0.65 * (s.vatRate / 100)),
    },
    {
      voucherNumber: `BK-${year}-S2A-02`,
      voucherDate: nowIso,
      description: 'Doanh thu chuyển khoản VietQR tự động SePay tại quầy',
      amount: Math.round(rev * 0.35),
      category: 'Phân phối hàng hóa',
      bookType: AccountingBookType.S2a_RevenueGroup2,
      bookCode: 'S2a-HKD',
      beneficiaryName: 'Khách hàng thanh toán VietQR',
      invoiceNumber: `BK-QR-${year}`,
      sectionGroup: '1. Phân phối, cung cấp hàng hóa (GTGT 1%, TNCN 0.5%)',
      taxRate: s.vatRate,
      taxAmount: Math.round(rev * 0.35 * (s.vatRate / 100)),
    },
    // S2b
    {
      voucherNumber: `HD-KK-${year}-01`,
      voucherDate: nowIso,
      description: 'Doanh thu bán hàng hóa kê khai tính thuế GTGT',
      amount: rev,
      category: 'Doanh thu bán hàng',
      bookType: AccountingBookType.S2b_RevenueDeclaration,
      bookCode: 'S2b-HKD',
      beneficiaryName: 'Khách hàng bán lẻ',
      invoiceNumber: `BK-KK-${year}`,
      sectionGroup: '1. Phân phối, cung cấp hàng hóa',
      taxRate: s.vatRate,
      taxAmount: s.vatAmount,
    },
    // S2c (chi phí từ serviceExpenses + nhân công)
    ...list<any>('serviceExpenses')
      .filter((e) => e.isTaxDeductible && e.status !== 'Cancelled')
      .slice(0, 5)
      .map((e, idx) => ({
        voucherNumber: e.voucherCode || `PC-EXP-${idx + 1}`,
        voucherDate: e.expenseDate || nowIso,
        description: e.note || e.category,
        amount: Number(e.amount || 0),
        category: e.category,
        bookType: AccountingBookType.S2c_RevenueAndExpense,
        bookCode: 'S2c-HKD',
        beneficiaryName: e.beneficiaryName,
        invoiceNumber: e.invoiceNumber || e.voucherCode,
        sectionGroup: '2. Chi phí sản xuất kinh doanh hợp lý (Thông tư 152)',
      })),
    // S2d (hàng hóa từ products)
    ...list<any>('products')
      .slice(0, 6)
      .map((p, idx) => {
        const qtyIn = Number(p.stockQuantity || 50) + 40;
        const qtyOut = 40;
        const balQty = Number(p.stockQuantity || 50);
        const unitCost = Number(p.costPrice || 20000);
        return {
          voucherNumber: `PNK-${year}-${String(idx + 1).padStart(2, '0')}`,
          voucherDate: nowIso,
          description: p.name,
          amount: qtyIn * unitCost,
          category: p.categoryName || 'Hàng hóa',
          bookType: AccountingBookType.S2d_MaterialsAndGoods,
          bookCode: 'S2d-HKD',
          beneficiaryName: 'Nhà cung cấp chính',
          invoiceNumber: `HD-NCC-${idx + 101}`,
          unit: p.baseUnit || 'Cái',
          unitPrice: unitCost,
          inQuantity: qtyIn,
          inAmount: qtyIn * unitCost,
          outQuantity: qtyOut,
          outAmount: qtyOut * unitCost,
          balanceQuantity: balQty,
          balanceAmount: balQty * unitCost,
        };
      }),
    // S2e (tiền mặt & ngân hàng từ cashbookTransactions)
    ...list<any>('cashbookTransactions')
      .filter((t) => !t.isVoided)
      .slice(0, 8)
      .map((t) => {
        const isReceipt = String(t.entryType).toUpperCase() === 'RECEIPT';
        const isBank = t.accountType === 'Bank';
        return {
          voucherNumber: t.entryCode,
          voucherDate: t.occurredAtUtc,
          description: t.description,
          amount: Number(t.amount || 0),
          inAmount: isReceipt ? Number(t.amount || 0) : 0,
          outAmount: isReceipt ? 0 : Number(t.amount || 0),
          category: isBank ? 'Tiền gửi ngân hàng' : 'Quỹ tiền mặt',
          sectionGroup: isBank ? 'Khối II: Tiền gửi Ngân hàng' : 'Khối I: Quỹ Tiền mặt',
          bookType: AccountingBookType.S2e_CashAndBank,
          bookCode: 'S2e-HKD',
          beneficiaryName: t.referenceCode || t.sourceType,
          invoiceNumber: t.referenceCode || t.entryCode,
        };
      }),
    // S3a
    {
      voucherNumber: `CT-GTGT-${year}`,
      voucherDate: nowIso,
      description: `Nghĩa vụ thuế GTGT phát sinh trong kỳ (${s.vatRate}%)`,
      amount: s.vatAmount,
      category: 'Thuế GTGT phải nộp',
      bookType: AccountingBookType.S3a_TaxObligation,
      bookCode: 'S3a-HKD',
      beneficiaryName: 'Ngân sách Nhà nước (Kho bạc)',
      invoiceNumber: `TK-GTGT-${s.periodNumber}`,
      sectionGroup: 'Thuế Giá trị gia tăng (GTGT)',
      taxRate: s.vatRate,
      taxAmount: s.vatAmount,
      inAmount: s.vatAmount,
      outAmount: 0,
    },
    {
      voucherNumber: `CT-TNCN-${year}`,
      voucherDate: nowIso,
      description: `Nghĩa vụ thuế TNCN phát sinh trong kỳ (${s.pitRate}%)`,
      amount: s.pitAmount,
      category: 'Thuế TNCN phải nộp',
      bookType: AccountingBookType.S3a_TaxObligation,
      bookCode: 'S3a-HKD',
      beneficiaryName: 'Ngân sách Nhà nước (Kho bạc)',
      invoiceNumber: `TK-TNCN-${s.periodNumber}`,
      sectionGroup: 'Thuế Thu nhập cá nhân (TNCN)',
      taxRate: s.pitRate,
      taxAmount: s.pitAmount,
      inAmount: s.pitAmount,
      outAmount: 0,
    },
  ];

  const result = bookType ? entries.filter((e) => e.bookType === bookType) : entries;
  return ok(result);
});

register('GET', '/tax/household/snapshots', ({ queryObject }) => {
  const year = queryObject.year ? Number(queryObject.year) : undefined;
  const branchId = queryObject.branchId && queryObject.branchId !== 'ALL' ? queryObject.branchId : undefined;

  let snapshots = [...list<any>('taxSnapshots')];
  if (year) {
    snapshots = snapshots.filter((s) => Number(s.year) === year);
  }
  if (branchId) {
    snapshots = snapshots.filter((s) => s.branchId === branchId);
  }
  snapshots.sort((a, b) => new Date(b.finalizedAtUtc).getTime() - new Date(a.finalizedAtUtc).getTime());
  return ok(snapshots);
});

register('GET', '/tax/household/snapshots/:id', ({ params }) => {
  const snap = find<any>('taxSnapshots', params.id);
  if (!snap) {
    return fail(404, 'Không tìm thấy hồ sơ chốt kỳ thuế.', 'NOT_FOUND');
  }
  return ok(snap);
});

register('POST', '/tax/household/snapshots', ({ body }) => {
  const year = Number(body?.year || new Date().getFullYear());
  const periodType = parsePeriodTypeNum(body?.periodType);
  const periodNumber = Number(body?.periodNumber || 1);
  const branchId = body?.branchId || null;

  const activeExisting = list<any>('taxSnapshots').find(
    (s) =>
      s.year === year &&
      s.periodType === periodType &&
      s.periodNumber === periodNumber &&
      (s.branchId || null) === branchId &&
      s.status !== 'Superseded' &&
      s.status !== 'superseded'
  );

  if (activeExisting && !body?.allowSupersedeExisting) {
    return fail(
      409,
      'Kỳ tính thuế này đã được chốt sổ và khóa dữ liệu. Vui lòng chọn lập tờ khai bổ sung nếu cần điều chỉnh.',
      'SNAPSHOT_EXISTS'
    );
  }

  let revisionNumber = 1;
  let supersededSnapshotId: string | null = null;
  if (activeExisting && body?.allowSupersedeExisting) {
    revisionNumber = Number(activeExisting.revisionNumber || 1) + 1;
    supersededSnapshotId = activeExisting.id;
    update<any>('taxSnapshots', activeExisting.id, { status: 'Superseded' });
  }

  const summary = buildComputedTaxSummary({
    year,
    periodType,
    periodNumber,
    branchId,
    calculationMethod: body?.calculationMethod,
    tier2Method: body?.tier2Method,
    applyVatReduction2026: body?.applyVatReduction2026,
    vatReductionPercentage: body?.vatReductionPercentage,
    applyPitReduction: body?.applyPitReduction,
    customVatRate: body?.customVatRate,
    customPitRate: body?.customPitRate,
  });

  const id = `snap-${year}-p${periodType}-${periodNumber}-r${revisionNumber}-${Date.now().toString(36)}`;
  const nowIso = new Date().toISOString();
  const created = insert('taxSnapshots', {
    id,
    branchId,
    periodType,
    year,
    periodNumber,
    annualAccumulatedRevenue: summary.annualAccumulatedRevenue,
    householdGroup: summary.householdGroup,
    calculationMethod: summary.calculationMethod,
    tier2Method: summary.tier2Method,
    applyVatReduction2026: Boolean(body?.applyVatReduction2026),
    isTaxExempt: summary.isTaxExempt,
    taxableRevenueInPeriod: summary.taxableRevenueInPeriod,
    vatRate: summary.vatRate,
    originalVatRate: summary.originalVatRate,
    vatReductionPercentage: summary.vatReductionPercentage,
    vatAmount: summary.vatAmount,
    customVatRate: summary.customVatRate,
    customPitRate: summary.customPitRate,
    pitRate: summary.pitRate,
    pitAmount: summary.pitAmount,
    totalTaxAmount: summary.totalTaxAmount,
    isCogsEstimated: false,
    auditSignatureHash: makeHash(`${id}-${summary.totalTaxAmount}-${nowIso}`),
    isIntegrityValid: true,
    finalizedBy: 'Trần Minh Chủ Tiệm',
    finalizedAtUtc: nowIso,
    filingConfirmedAtUtc: null,
    status: 'Finalized',
    revisionNumber,
    supersededSnapshotId,
    rectificationReason: body?.rectificationReason || null,
    notes: body?.notes || `Chốt kỳ tính thuế lần ${revisionNumber}`,
  });

  saveDb();
  return ok(created, 'Đã chốt kỳ tính thuế và ký số HMAC-SHA256 thành công.');
});

register('GET', '/tax/household/snapshots/:id/filing-confirmation', ({ params }) => {
  const snap = find<any>('taxSnapshots', params.id);
  if (!snap) {
    return fail(404, 'Không tìm thấy hồ sơ chốt kỳ.', 'NOT_FOUND');
  }
  return ok({ confirmedAtUtc: snap.filingConfirmedAtUtc ?? null });
});

register('PUT', '/tax/household/snapshots/:id/filing-confirmation', ({ params }) => {
  const snap = find<any>('taxSnapshots', params.id);
  if (!snap) {
    return fail(404, 'Không tìm thấy hồ sơ chốt kỳ.', 'NOT_FOUND');
  }
  const nowIso = new Date().toISOString();
  update<any>('taxSnapshots', snap.id, {
    filingConfirmedAtUtc: nowIso,
    status: 'Submitted',
  });
  saveDb();
  return ok({ confirmedAtUtc: nowIso }, 'Đã xác nhận nộp tờ khai thuế thành công.');
});

register('GET', '/tax/household/snapshots/:id/verify-integrity', ({ params }) => {
  const snap = find<any>('taxSnapshots', params.id);
  if (!snap) {
    return fail(404, 'Không tìm thấy hồ sơ chốt kỳ.', 'NOT_FOUND');
  }
  return ok(
    {
      snapshotId: snap.id,
      isIntegrityValid: snap.isIntegrityValid !== false,
    },
    'Chữ ký số HMAC-SHA256 hợp lệ. Hồ sơ chốt kỳ không bị chỉnh sửa.'
  );
});

register('GET', '/tax/household/snapshots/:id/declaration-xml', ({ params }) => {
  const snap = find<any>('taxSnapshots', params.id);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HSoThueDTu>
  <TTinChung>
    <maTKhai>01/CNKD</maTKhai>
    <tenTKhai>Tờ khai thuế hộ kinh doanh (Demo)</tenTKhai>
    <snapshotId>${snap?.id || params.id}</snapshotId>
    <nam>${snap?.year || new Date().getFullYear()}</nam>
    <doanhThuTinhThue>${snap?.taxableRevenueInPeriod || 0}</doanhThuTinhThue>
    <thueGTGT>${snap?.vatAmount || 0}</thueGTGT>
    <thueTNCN>${snap?.pitAmount || 0}</thueTNCN>
    <tongThue>${snap?.totalTaxAmount || 0}</tongThue>
  </TTinChung>
</HSoThueDTu>`;
  return {
    status: 200,
    data: new Blob([xml], { type: 'application/xml;charset=utf-8' }),
    headers: { 'content-type': 'application/xml;charset=utf-8' },
  };
});

register('GET', '/tax/household/export-excel', ({ queryObject }) => {
  const s = buildComputedTaxSummary(queryObject);
  const csv = [
    '\uFEFF"Báo cáo thuế hộ kinh doanh Thông tư 152/2025/TT-BTC"',
    `"Kỳ tính thuế","${s.periodType === 1 ? 'Tháng' : s.periodType === 3 ? 'Năm' : 'Quý'} ${s.periodNumber}/${s.year}"`,
    `"Doanh thu tính thuế (VND)",${s.taxableRevenueInPeriod}`,
    `"Thuế GTGT (${s.vatRate}%)",${s.vatAmount}`,
    `"Thuế TNCN (${s.pitRate}%)",${s.pitAmount}`,
    `"Tổng nghĩa vụ thuế (VND)",${s.totalTaxAmount}`,
  ].join('\r\n');
  return {
    status: 200,
    data: new Blob([csv], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    headers: { 'content-type': 'application/vnd.ms-excel;charset=utf-8' },
  };
});

// ============================================================================
// 6. STORE OWNER DASHBOARD ENDPOINT (/store-owner/dashboard)
// ============================================================================

register('GET', '/store-owner/dashboard', ({ queryObject }) => {
  const period = (queryObject.period || 'today') as 'today' | 'yesterday' | 'last7days' | 'thisMonth';
  const branchId = queryObject.branchId && queryObject.branchId !== '' ? String(queryObject.branchId) : null;

  const allBranches = list<any>('branches').filter((b) => !b.isWarehouse);
  const scale = getBranchScaleFactor(branchId);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0);

  let fromDate = new Date(todayStart);
  let toDate = new Date(now);
  let periodDays = 1;

  if (period === 'yesterday') {
    fromDate = new Date(todayStart);
    fromDate.setDate(fromDate.getDate() - 1);
    toDate = new Date(todayStart.getTime() - 1000);
    periodDays = 1;
  } else if (period === 'last7days') {
    fromDate = new Date(todayStart);
    fromDate.setDate(fromDate.getDate() - 6);
    periodDays = 7;
  } else if (period === 'thisMonth') {
    fromDate = new Date(now.getFullYear(), now.getMonth(), 1);
    periodDays = Math.max(1, now.getDate());
  }

  const trend: Array<{ date: string; revenue: number; cogs?: number; expenses?: number; netProfit?: number }> = [];
  if (period === 'today' || period === 'yesterday') {
    const hourlyWeights = [0.04, 0.07, 0.1, 0.11, 0.09, 0.06, 0.05, 0.07, 0.08, 0.11, 0.12, 0.06, 0.04];
    const baseDayRev = (period === 'yesterday' ? 19_200_000 : 14_850_000) * scale;
    hourlyWeights.forEach((w, idx) => {
      const pointDate = new Date(fromDate);
      pointDate.setHours(7 + idx, 0, 0, 0);
      const rev = Math.round(baseDayRev * w);
      const cogs = Math.round(rev * 0.71);
      const exp = Math.round(rev * 0.12);
      trend.push({
        date: pointDate.toISOString(),
        revenue: rev,
        cogs,
        expenses: exp,
        netProfit: rev - cogs - exp,
      });
    });
  } else {
    const count = period === 'last7days' ? 7 : Math.max(7, periodDays);
    for (let i = count - 1; i >= 0; i--) {
      const d = new Date(todayStart);
      d.setDate(d.getDate() - i);
      const wave = 0.85 + ((i * 3) % 5) * 0.075;
      const rev = Math.round(18_400_000 * scale * wave);
      const cogs = Math.round(rev * 0.715);
      const exp = Math.round(rev * 0.125);
      trend.push({
        date: d.toISOString(),
        revenue: rev,
        cogs,
        expenses: exp,
        netProfit: rev - cogs - exp,
      });
    }
  }

  const netRevenue = trend.reduce((s, t) => s + t.revenue, 0);
  const discountAmount = Math.round(netRevenue * 0.028);
  const returnAmount = Math.round(netRevenue * 0.012);
  const revenueDeductions = discountAmount + returnAmount;
  const grossSales = netRevenue + revenueDeductions;
  const cogsTotal = trend.reduce((s, t) => s + (t.cogs || 0), 0);
  const grossProfit = netRevenue - cogsTotal;

  // Pull LIVE operating expenses & other income from Cashbook entries marked "Hạch toán KQKD"
  const fromMs = fromDate.getTime();
  const toMs = toDate.getTime();
  const scopedCashEntries = list<any>('cashbookTransactions').filter((e) => {
    if (e.isVoided || e.sourceType === 'COMPENSATING' || e.sourceType === 'EXPENSE_REVERSAL') return false;
    if (branchId && e.branchId && e.branchId !== branchId) return false;
    const ms = new Date(e.occurredAtUtc).getTime();
    return Number.isFinite(ms) && ms >= fromMs && ms <= toMs;
  });

  const expenseMap = new Map<string, number>();
  for (const e of scopedCashEntries) {
    if (
      String(e.entryType).toUpperCase() === 'PAYMENT' &&
      e.taxTreatment === 'DeductibleExpense' &&
      e.sourceType !== 'SUPPLIER_PAYMENT' &&
      e.sourceType !== 'AP_PAYMENT'
    ) {
      const label =
        e.category ||
        (e.description?.includes('điện')
          ? 'Chi phí điện'
          : e.description?.includes('mặt bằng')
          ? 'Chi phí thuê mặt bằng'
          : e.sourceType === 'SHIFT_EXPENSE'
          ? 'Chi phí vật tư, bao bì'
          : 'Chi phí khác');
      expenseMap.set(label, (expenseMap.get(label) || 0) + Number(e.amount || 0));
    }
  }

  let expenseBreakdown = Array.from(expenseMap.entries())
    .map(([label, amount]) => ({ label, amount: Math.round(amount) }))
    .sort((a, b) => b.amount - a.amount);

  if (expenseBreakdown.length === 0) {
    const fallbackExp = Math.round(netRevenue * 0.115);
    expenseBreakdown = [
      { label: 'Chi phí thuê mặt bằng', amount: Math.round(fallbackExp * 0.55) },
      { label: 'Chi phí điện, nước', amount: Math.round(fallbackExp * 0.25) },
      { label: 'Chi phí vật tư, khác', amount: fallbackExp - Math.round(fallbackExp * 0.8) },
    ].filter((x) => x.amount > 0);
  }

  const operatingExpenses = expenseBreakdown.reduce((s, item) => s + item.amount, 0);

  const otherIncome = scopedCashEntries
    .filter(
      (e) =>
        String(e.entryType).toUpperCase() === 'RECEIPT' &&
        e.sourceType === 'MANUAL' &&
        e.taxTreatment === 'TaxableRevenue'
    )
    .reduce((s, e) => s + Number(e.amount || 0), 0);

  const netProfit = grossProfit - operatingExpenses + otherIncome;

  const activeAccounts = list<any>('financeAccounts').filter(
    (a) => a.isActive && (!branchId || !a.branchId || a.branchId === branchId)
  );
  const tillBalance = activeAccounts
    .filter((a) => a.accountType === 'Till')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const safeBalance = activeAccounts
    .filter((a) => a.accountType === 'Safe')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const cashBalance = tillBalance + safeBalance;
  const bankBalance = activeAccounts
    .filter((a) => a.accountType === 'Bank')
    .reduce((s, a) => s + Number(a.currentBalance || 0), 0);
  const totalFundBalance = cashBalance + bankBalance;

  const avgOrder = 195_000;
  const totalOrders = Math.max(1, Math.round(netRevenue / avgOrder));
  const averageOrderValue = Math.round(netRevenue / totalOrders);

  const products = list<any>('products');
  const topWeights = [0.21, 0.17, 0.14, 0.12, 0.1];
  const topProducts = products.slice(0, 5).map((p, idx) => {
    const rev = Math.round(netRevenue * topWeights[idx]);
    const qty = Math.max(1, Math.round(rev / Math.max(1000, Number(p.retailPrice || 20000))));
    return {
      productId: p.id,
      productName: p.name,
      quantitySold: qty,
      revenue: rev,
    };
  });

  // Inventory metrics from core seed
  const lowStockItems: any[] = [];
  let lowStockCount = 0;
  let outOfStockCount = 0;

  for (const p of products) {
    const stocks: any[] = Array.isArray(p.branchStocks) ? p.branchStocks : [];
    const targetStocks = branchId
      ? stocks.filter((s) => s.branchId === branchId)
      : stocks.filter((s) => s.branchId !== 'b1000000-0000-4000-8000-000000000003');

    for (const bs of targetStocks) {
      const avail = Number(bs.available ?? bs.quantity ?? 0);
      const minStock = Number(p.minStockThreshold || 30);
      if (avail <= 0) {
        outOfStockCount++;
      } else if (avail <= minStock + 10) {
        lowStockCount++;
        lowStockItems.push({
          productId: p.id,
          branchId: bs.branchId,
          productName: p.name,
          branchName: bs.branchName || resolveBranchName(bs.branchId),
          availableQty: avail,
          minStock: minStock + 15,
          unit: p.baseUnit || 'Đơn vị',
        });
      }
    }
  }

  const batches = list<any>('batches');
  const expiringBatches = batches
    .filter((b) => (!branchId || b.branchId === branchId) && Number(b.daysRemaining ?? 999) <= 15)
    .sort((a, b) => Number(a.daysRemaining ?? 999) - Number(b.daysRemaining ?? 999))
    .map((b) => ({
      productId: b.productId,
      branchId: b.branchId,
      productName: b.productName,
      branchName: b.branchName || resolveBranchName(b.branchId),
      batchCode: b.batchCode || b.batchNumber || null,
      expiryDate: b.expiryDate,
      quantityOnHand: Number(b.remainingQuantity ?? b.quantity ?? 0),
    }));

  const employees = list<any>('employees').filter((e) => !branchId || e.branchId === branchId);
  const activeEmployees = employees.filter((e) => e.isActive !== false && e.status === 'ACTIVE');

  const purchaseOrders = list<any>('purchaseOrders');
  const scopedPOs = branchId ? purchaseOrders.filter((po) => po.branchId === branchId) : purchaseOrders;
  const pendingApprovalCount =
    scopedPOs.length > 0
      ? scopedPOs.filter((po) => po.status === 'PendingApproval' || po.status === 'PENDING_APPROVAL').length
      : 2;
  const awaitingReceiptCount =
    scopedPOs.length > 0
      ? scopedPOs.filter((po) => po.status === 'Approved' || po.status === 'ORDERED').length
      : 3;
  const receivedAmountInPeriod =
    scopedPOs.length > 0
      ? scopedPOs
          .filter((po) => po.status === 'Received' || po.status === 'COMPLETED')
          .reduce((s, po) => s + Number(po.totalAmount || po.grandTotal || 0), 0)
      : Math.round(28_500_000 * scale * Math.max(1, periodDays * 0.4));

  const tasks: Array<{ title: string; code: string; actionUrl: string }> = [];
  if (expiringBatches.length > 0) {
    tasks.push({
      title: `${expiringBatches.length} lô hàng cận hạn sử dụng (FEFO ≤ 15 ngày)`,
      code: 'KHO FEFO',
      actionUrl: '/store-owner/inventory',
    });
  }

  return ok({
    scope: {
      fromUtc: fromDate.toISOString(),
      toUtc: toDate.toISOString(),
      asOfUtc: now.toISOString(),
      branchId,
      branchName: branchId ? resolveBranchName(branchId) : 'Toàn bộ chi nhánh',
    },
    branches: allBranches.map((b) => ({ id: b.id, name: b.name })),
    sales: {
      netRevenue,
      totalOrders,
      averageOrderValue,
      revenueGrowthPercent: period === 'today' ? 8.4 : period === 'yesterday' ? 5.2 : 11.4,
      trend,
      topProducts,
    },
    finance: {
      grossSales,
      discountAmount,
      returnAmount,
      revenueDeductions,
      netRevenue,
      cogs: cogsTotal,
      grossProfit,
      operatingExpenses,
      expenseBreakdown,
      otherIncome,
      netProfit,
      cashBalance,
      tillBalance,
      safeBalance,
      bankBalance,
      totalFundBalance,
      cogsSource: 'ACTUAL',
      cogsWarningNotice: null,
    },
    procurement: {
      pendingApprovalCount,
      awaitingReceiptCount,
      receivedAmountInPeriod,
    },
    inventory: {
      lowStockCount,
      outOfStockCount,
      expiryWarningCount: expiringBatches.length,
      lowStockItems: lowStockItems.slice(0, 5),
      expiringBatches: expiringBatches.slice(0, 5),
    },
    employees: {
      totalCount: employees.length,
      activeCount: activeEmployees.length,
    },
    tasks,
  });
});
