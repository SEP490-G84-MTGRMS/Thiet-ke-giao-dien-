import { EXPENSE_CATEGORY_LABELS } from '../types/expense.types';
import { cashbookService } from '../../cashbook/services/cashbookService';
import { financeHttpClient } from '../../../api/financeHttpClient';
import { generateUuidV7 } from '../../../utils/uuid';
import type { ApiResponse, PagedResult } from '../../../api/types';
import type {
  CreateExpenseRequest,
  ExpenseFilterParams,
  ExpenseSummaryDto,
  PayExpenseRequest,
  ServiceExpenseDto,
} from '../types/expense.types';

function isGuid(val?: string): boolean {
  if (!val) return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val);
}

const TAX_BLACKLIST_KEYWORDS = [
  'phạt',
  'vi phạm',
  'cá nhân',
  'từ thiện',
  'phong bì',
  'không hóa đơn',
  'rút vốn',
  'tiếp khách không chứng từ',
];

/**
 * Checks whether an expense represents Store Owner or household family salary/compensation
 * (non-deductible per Art. 6(2)(c) Decree 68/2026, except mandatory insurance contributions).
 */
export function isExpenseOwnerOrFamilySalary(
  category?: string,
  vendorName?: string,
  note?: string
): boolean {
  const combined = `${category || ''} ${vendorName || ''} ${note || ''}`.toLowerCase();
  if (
    combined.includes('bảo hiểm bắt buộc') ||
    combined.includes('bhxh') ||
    combined.includes('bhyt') ||
    combined.includes('bhtn')
  ) {
    return false;
  }
  const hasSalary =
    combined.includes('lương') ||
    combined.includes('thù lao') ||
    combined.includes('tiền công') ||
    combined.includes('salary');
  const hasOwner =
    combined.includes('chủ hộ') ||
    combined.includes('chủ tiệm') ||
    combined.includes('chủ cửa hàng') ||
    combined.includes('thành viên hộ') ||
    combined.includes('owner');
  return hasSalary && hasOwner;
}

/**
 * Checks whether an expense item matches the non-deductible tax blacklist or owner salary exclusion
 */
export function isExpenseTaxBlacklisted(
  category?: string,
  vendorName?: string,
  note?: string
): boolean {
  const combined = `${category || ''} ${vendorName || ''} ${note || ''}`.toLowerCase();
  return (
    TAX_BLACKLIST_KEYWORDS.some((kw) => combined.includes(kw)) ||
    isExpenseOwnerOrFamilySalary(category, vendorName, note)
  );
}

/**
 * Maps Backend ExpenseVoucherResponse to Frontend ServiceExpenseDto
 */
function mapVoucherToExpenseDto(v: any): ServiceExpenseDto {
  const dateStr = v.expenseDate ? String(v.expenseDate).substring(0, 10) : new Date().toISOString().substring(0, 10);
  const statusStr: 'Pending' | 'Paid' | 'Cancelled' =
    v.status === 'Paid'
      ? 'Paid'
      : v.status === 'Cancelled' || v.status === 'Reversed'
      ? 'Cancelled'
      : 'Pending';

  const blacklisted = isExpenseTaxBlacklisted(v.category, v.beneficiaryName, v.note);
  const isTaxDeductible =
    typeof v.isTaxDeductible === 'boolean' ? v.isTaxDeductible : !blacklisted;

  return {
    expenseId: v.id || v.voucherCode,
    voucherCode: v.voucherCode || v.id,
    referenceCode: v.referenceCode || null,
    paymentSourceType: v.paymentSourceType || null,
    branchId: v.branchId || '',
    branchName: v.branchName || (v.branchId ? undefined : 'Toàn hệ thống'),
    category: v.category || 'Other',
    amount: Number(v.amount || 0),
    status: statusStr,
    approvalStatus: v.status || '',
    expenseDate: dateStr,
    dueDate: v.dueDate ? String(v.dueDate).substring(0, 10) : (v.paymentDueDate ? String(v.paymentDueDate).substring(0, 10) : ''),
    vendorName: v.beneficiaryName || 'Nhà cung cấp',
    cashBookId: v.paymentSourceAccountId || null,
    attachedBillUrl: v.evidenceAttachmentUrl || null,
    isRecurring: false,
    isTaxDeductible,
    invoiceNumber: v.invoiceNumber || null,
    sellerTaxCode: v.sellerTaxCode || null,
    isFlaggedAsSuspiciousSplit: Boolean(v.isFlaggedAsSuspiciousSplit),
    suspiciousReason: v.suspiciousReason || null,
    note: v.note || null,
    createdAt: v.expenseDate || new Date().toISOString(),
  };
}

/**
 * Fetch paged list of service expenses from live Backend API
 * @param params Filter criteria
 * @returns Promise with paged items
 */
export const getServiceExpenses = async (
  params?: ExpenseFilterParams
): Promise<PagedResult<ServiceExpenseDto>> => {
  const queryParams: Record<string, any> = {
    page: params?.page || 1,
    pageSize: params?.pageSize || 20,
  };
  if (params?.branchId && isGuid(params.branchId)) queryParams.branchId = params.branchId;
  if (params?.fromDate) queryParams.fromDate = `${params.fromDate}T00:00:00+07:00`;
  if (params?.toDate) queryParams.toDate = `${params.toDate}T23:59:59+07:00`;
  if (params?.keyword?.trim()) queryParams.keyword = params.keyword.trim();
  if (params?.category) queryParams.category = params.category;
  if (params?.status) queryParams.status = params.status;
  if (params?.quickStatus && params.quickStatus !== 'ALL') queryParams.quickStatus = params.quickStatus;
  if (params?.taxDeductible === 'DEDUCTIBLE') queryParams.isTaxDeductible = true;
  if (params?.taxDeductible === 'NON_DEDUCTIBLE') queryParams.isTaxDeductible = false;

  const res = await financeHttpClient.get<ApiResponse<any[]> & { totalItems?: number }>('/expenses', {
    params: queryParams,
  });

  if (res.data?.data && Array.isArray(res.data.data)) {
    const hasServerTotal = typeof res.data.totalItems === 'number';
    let items = res.data.data.map(mapVoucherToExpenseDto);
    if (!hasServerTotal) {
      if (params?.keyword) {
        const q = params.keyword.trim().toLowerCase();
        items = items.filter(
          (i) =>
            (i.voucherCode && i.voucherCode.toLowerCase().includes(q)) ||
            (i.invoiceNumber && i.invoiceNumber.toLowerCase().includes(q)) ||
            i.expenseId.toLowerCase().includes(q) ||
            i.vendorName.toLowerCase().includes(q) ||
            (i.note && i.note.toLowerCase().includes(q))
        );
      }
      if (params?.category) {
        const catLabel =
          EXPENSE_CATEGORY_LABELS[params.category as keyof typeof EXPENSE_CATEGORY_LABELS] ||
          params.category;
        items = items.filter((i) => i.category === params.category || i.category === catLabel);
      }
      if (params?.status) {
        items = items.filter((i) => i.status === params.status);
      }
      if (params?.quickStatus && params.quickStatus !== 'ALL') {
        if (params.quickStatus === 'PENDING_APPROVAL') {
          items = items.filter(
            (i) =>
              i.approvalStatus === 'PendingApproval' ||
              i.approvalStatus === 'Draft' ||
              i.approvalStatus === 'Unresolved' ||
              (i.status === 'Pending' && Boolean(i.isFlaggedAsSuspiciousSplit))
          );
        } else if (params.quickStatus === 'PENDING_PAYMENT') {
          items = items.filter((i) => i.status === 'Pending');
        } else if (params.quickStatus === 'PAID') {
          items = items.filter((i) => i.status === 'Paid');
        } else if (params.quickStatus === 'SUSPICIOUS') {
          items = items.filter((i) => Boolean(i.isFlaggedAsSuspiciousSplit));
        }
      }
    }
    return {
      items,
      page: params?.page || 1,
      pageSize: params?.pageSize || 20,
      totalItems: hasServerTotal ? (res.data.totalItems as number) : items.length,
    };
  }

  return {
    items: [],
    page: 1,
    pageSize: 20,
    totalItems: 0,
  };
};

/**
 * Fetch monthly KPI summary metrics from live Backend API
 * @param branchId Optional branch filter
 * @param fromDate Optional start date
 * @param toDate Optional end date
 * @returns Promise with summary numbers
 */
export const getExpenseSummary = async (
  branchId?: string,
  fromDate?: string,
  toDate?: string
): Promise<ExpenseSummaryDto> => {
  const queryParams: Record<string, any> = {};
  if (branchId && isGuid(branchId)) queryParams.branchId = branchId;
  if (fromDate) queryParams.fromDate = `${fromDate}T00:00:00+07:00`;
  if (toDate) queryParams.toDate = `${toDate}T23:59:59+07:00`;

  try {
    const res = await financeHttpClient.get<ApiResponse<any>>('/expenses/summary', {
      params: queryParams,
    });

    if (res.data?.data) {
      const s = res.data.data;
      return {
        totalExpenseThisMonth: Number(s.totalAmount || 0),
        totalPendingAmount: Number(s.pendingApprovalAmount || 0),
        totalPaidAmount: Number(s.paidAmount || 0),
        overdueCount: Number(s.overdueCount || 0),
        suspiciousAmount: Number(s.suspiciousAmount || 0),
        suspiciousCount: Number(s.suspiciousCount || 0),
      };
    }
  } catch {
    // Fallback to zero summary if user role is restricted (e.g. Employee)
  }

  return {
    totalExpenseThisMonth: 0,
    totalPendingAmount: 0,
    totalPaidAmount: 0,
    overdueCount: 0,
    suspiciousAmount: 0,
    suspiciousCount: 0,
  };
};

/**
 * Create a new service expense entry via live Backend API
 * @param data New expense payload
 * @returns Promise with created record
 */
export const createServiceExpense = async (
  data: CreateExpenseRequest
): Promise<ServiceExpenseDto> => {
  const idempotencyKey = typeof generateUuidV7 === 'function' ? generateUuidV7() : ('idemp-' + Date.now());
  const categoryLabel = EXPENSE_CATEGORY_LABELS[data.category] || data.category;
  const blacklisted = isExpenseTaxBlacklisted(categoryLabel, data.vendorName, data.note);
  const isTaxDeductible =
    typeof data.isTaxDeductible === 'boolean' ? data.isTaxDeductible : !blacklisted;

  const payload = {
    branchId: isGuid(data.branchId) ? data.branchId : null,
    beneficiaryName: data.vendorName,
    category: categoryLabel,
    amount: data.amount,
    // Điều 6 NĐ 68/2026: khoản chi >= 5 triệu mặc định định tuyến qua Ngân hàng (Bank = 3) để giữ quyền khấu trừ đến lúc xuất quỹ
    paymentSourceType: data.amount >= 5_000_000 ? 3 : 1,
    paymentSourceAccountId: null,
    isTaxDeductible,
    invoiceNumber: data.invoiceNumber || null,
    sellerTaxCode: data.sellerTaxCode || null,
    evidenceAttachmentUrl: data.attachedBillUrl || null,
    note: data.note || null,
    expenseDate: data.expenseDate ? `${data.expenseDate}T00:00:00+07:00` : null,
    dueDate: data.dueDate || null,
  };

  const res = await financeHttpClient.post<ApiResponse<any>>('/expenses', payload, {
    headers: {
      'Idempotency-Key': idempotencyKey,
    },
  });

  if (res.data?.data) {
    return mapVoucherToExpenseDto(res.data.data);
  }

  throw new Error(res.data?.message || 'Không thể tạo phiếu chi phí dịch vụ');
};

/**
 * Phê duyệt phiếu chi vận hành qua live Backend API
 * @param expenseId Mã định danh phiếu chi
 * @param note Ghi chú / giải trình phê duyệt (bắt buộc với phiếu nghi vấn)
 * @returns Promise chứa phiếu chi đã phê duyệt
 */
export const approveServiceExpense = async (
  expenseId: string,
  note?: string
): Promise<ServiceExpenseDto> => {
  try {
    const res = await financeHttpClient.post<ApiResponse<any>>(`/expenses/${expenseId}/approve`, {
      expenseId,
      note: note?.trim() || undefined,
    });

    if (res.data?.data) {
      return mapVoucherToExpenseDto(res.data.data);
    }

    throw new Error(res.data?.message || 'Lỗi khi phê duyệt phiếu chi');
  } catch (err: any) {
    const errMsg = err?.response?.data?.message || err?.message || 'Lỗi khi phê duyệt phiếu chi';
    throw new Error(errMsg);
  }
};

/**
 * Confirm payment for a service expense via live Backend API
 * @param expenseId Target ID
 * @param data Payment payload
 * @returns Promise with updated record
 */
export const payServiceExpense = async (
  expenseId: string,
  data: PayExpenseRequest
): Promise<ServiceExpenseDto> => {
  const idempotencyKey = typeof generateUuidV7 === 'function' ? generateUuidV7() : ('idemp-' + Date.now());

  // Kết hợp lý do giải trình phê duyệt và ghi chú thanh toán để bảo toàn dữ liệu kiểm toán
  const effectiveDisburseNote = [data.approvalNote, data.note]
    .filter(Boolean)
    .join(' | ') || 'Xuất quỹ chi tiền qua hệ thống';

  // Xác định PaymentSourceType chuẩn enum Backend FinanceAccountType (Till = 1, Safe = 2, Bank = 3)
  let paymentSourceType = data.paymentMethod === 'Cash' ? 1 : 3;
  let paymentSourceAccountId = data.paidFromAccountId;

  if (paymentSourceAccountId) {
    const accounts = await cashbookService.getCashAccounts();
    const matched = accounts.find((a) => a.id === paymentSourceAccountId);
    if (matched) {
      if (matched.isSafeDeposit) {
        paymentSourceType = 2; // FinanceAccountType.Safe = 2
      } else if (matched.accountType === 'BANK') {
        paymentSourceType = 3; // FinanceAccountType.Bank = 3
      } else {
        paymentSourceType = 1; // FinanceAccountType.Till = 1
      }
    }
  } else {
    // Tự động gán tài khoản hợp lệ nếu chưa chọn
    const accounts = await cashbookService.getCashAccounts();
    const fallback = accounts.find((a) =>
      data.paymentMethod === 'Cash' ? a.accountType === 'CASH' : a.accountType === 'BANK'
    );
    if (fallback) {
      paymentSourceAccountId = fallback.id;
      paymentSourceType = fallback.isSafeDeposit ? 2 : fallback.accountType === 'BANK' ? 3 : 1;
    }
  }

  if (!paymentSourceAccountId) {
    throw new Error('Không tìm thấy tài khoản quỹ (tiền mặt / ngân hàng) khả dụng để xuất quỹ.');
  }

  // Disburse xuất quỹ chi tiền trên Backend (auto-approves + updates Cashbook atomically)
  try {
    const res = await financeHttpClient.post<ApiResponse<any>>(
      `/expenses/${expenseId}/disburse`,
      {
        expenseId,
        paymentSourceType,
        paymentSourceAccountId,
        note: effectiveDisburseNote,
      },
      {
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
      }
    );

    if (res.data?.data) {
      return mapVoucherToExpenseDto(res.data.data);
    }

    throw new Error(res.data?.message || 'Lỗi khi xuất quỹ thanh toán chi phí');
  } catch (err: any) {
    const errMsg = err?.response?.data?.message || err?.message || 'Lỗi khi xuất quỹ thanh toán chi phí';
    throw new Error(errMsg);
  }
};

/**
 * Cancel a pending service expense via live Backend API
 * @param expenseId Target ID
 * @param reason Cancellation note
 * @returns Promise with boolean confirmation
 */
export const cancelServiceExpense = async (
  expenseId: string,
  reason: string
): Promise<boolean> => {
  const res = await financeHttpClient.post<ApiResponse<any>>(`/expenses/${expenseId}/cancel`, {
    expenseId,
    reason,
  });
  return !!res.data?.success;
};

/**
 * Reject a pending service expense approval via live Backend API
 * @param expenseId Target ID
 * @param reason Rejection note
 * @returns Promise with boolean confirmation
 */
export const rejectServiceExpense = async (
  expenseId: string,
  reason: string
): Promise<boolean> => {
  const res = await financeHttpClient.post<ApiResponse<any>>(`/expenses/${expenseId}/reject`, {
    expenseId,
    reason,
  });
  return !!res.data?.success;
};

/**
 * Updates tax deductibility classification of an expense voucher (Store Owner decision).
 */
export const updateExpenseTaxDeductibility = async (
  expenseId: string,
  isTaxDeductible: boolean
): Promise<ServiceExpenseDto> => {
  try {
    const res = await financeHttpClient.patch<ApiResponse<any>>(`/expenses/${expenseId}/tax-deductible`, {
      isTaxDeductible,
    });
    if (res.data?.data) {
      return mapVoucherToExpenseDto(res.data.data);
    }
    throw new Error(res.data?.message || 'Không thể cập nhật trạng thái trừ thuế.');
  } catch (err: any) {
    const errMsg = err?.response?.data?.message || err?.message || 'Không thể cập nhật trạng thái trừ thuế.';
    throw new Error(errMsg);
  }
};
