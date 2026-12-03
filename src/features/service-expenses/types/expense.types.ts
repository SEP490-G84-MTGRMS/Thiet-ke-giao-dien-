import { z } from 'zod';

/**
 * Expense payment status type
 */
export type ExpenseStatus = 'Pending' | 'Paid' | 'Cancelled';

/**
 * Service expense operational category
 */
export type ExpenseCategory =
  | 'Electricity'
  | 'Water'
  | 'Rent'
  | 'Internet'
  | 'Maintenance'
  | 'Sanitation'
  | 'Salary'
  | 'Other';

/**
 * Label mapping for operational expense categories
 */
export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  Electricity: 'Tiền điện',
  Water: 'Tiền nước',
  Rent: 'Thuê mặt bằng',
  Internet: 'Internet & Phần mềm',
  Maintenance: 'Sửa chữa & Bảo dưỡng',
  Sanitation: 'Vệ sinh môi trường',
  Salary: 'Chi lương nhân viên',
  Other: 'Chi phí khác',
};

/**
 * DTO representing a service expense item
 */
export interface ServiceExpenseDto {
  expenseId: string;
  voucherCode?: string;
  referenceCode?: string | null;
  paymentSourceType?: string | null;
  branchId: string;
  branchName?: string;
  category: ExpenseCategory;
  amount: number;
  status: ExpenseStatus;
  approvalStatus?: string;
  expenseDate: string;
  dueDate: string;
  vendorName: string;
  cashBookId?: string | null;
  attachedBillUrl?: string | null;
  isRecurring?: boolean;
  recurringCycle?: "Monthly" | "Quarterly" | "Yearly";
  recurringDayOfMonth?: number;
  isTaxDeductible?: boolean;
  invoiceNumber?: string | null;
  sellerTaxCode?: string | null;
  isFlaggedAsSuspiciousSplit?: boolean;
  suspiciousReason?: string | null;
  note?: string | null;
  createdAt: string;
}

export type ExpenseQuickStatus =
  | 'ALL'
  | 'PENDING_APPROVAL'
  | 'PENDING_PAYMENT'
  | 'PAID'
  | 'SUSPICIOUS';

/**
 * DTO for monthly KPI metrics summary
 */
export interface ExpenseSummaryDto {
  totalExpenseThisMonth: number;
  totalPendingAmount: number;
  totalPaidAmount: number;
  overdueCount: number;
  suspiciousAmount?: number;
  suspiciousCount?: number;
}

/**
 * Filter query parameters for querying service expenses
 */
export interface ExpenseFilterParams {
  page?: number;
  pageSize?: number;
  branchId?: string;
  category?: string;
  status?: ExpenseStatus | '';
  quickStatus?: ExpenseQuickStatus | '';
  taxDeductible?: 'ALL' | 'DEDUCTIBLE' | 'NON_DEDUCTIBLE';
  fromDate?: string;
  toDate?: string;
  keyword?: string;
}

/**
 * Zod validation schema for creating a service expense
 */
export const createExpenseSchema = z.object({
  branchId: z.string().min(1, 'Vui lòng chọn chi nhánh áp dụng'),
  category: z.enum(
    [
      'Electricity',
      'Water',
      'Rent',
      'Internet',
      'Maintenance',
      'Sanitation',
      'Other',
    ] as const,
    { message: 'Vui lòng chọn danh mục chi phí' }
  ),
  amount: z
    .number({ message: 'Vui lòng nhập số tiền hợp lệ' })
    .positive('Số tiền chi phí phải lớn hơn 0'),
  expenseDate: z.string().min(1, 'Vui lòng chọn ngày phát sinh chi phí'),
  dueDate: z.string().min(1, 'Vui lòng chọn hạn thanh toán'),
  attachedBillUrl: z
    .string()
    .refine(
      (val) =>
        !val ||
        val.startsWith('http://') ||
        val.startsWith('https://') ||
        val.startsWith('data:image/') ||
        val.startsWith('blob:'),
      { message: 'Chứng từ đính kèm phải là đường dẫn URL hoặc tệp ảnh hợp lệ' }
    )
    .optional()
    .or(z.literal('')),
  note: z.string().max(500, 'Ghi chú tối đa 500 ký tự').optional(),
  isRecurring: z.boolean().optional(),
  recurringCycle: z.enum(["Monthly", "Quarterly", "Yearly"]).optional(),
  recurringDayOfMonth: z.number().min(1).max(31).optional(),
});

export type CreateExpenseFormValues = z.infer<typeof createExpenseSchema>;

/**
 * Request payload for creating a service expense
 */
export interface CreateExpenseRequest {
  branchId: string;
  category: ExpenseCategory;
  amount: number;
  expenseDate: string;
  dueDate: string;
  vendorName: string;
  attachedBillUrl?: string;
  isRecurring?: boolean;
  recurringCycle?: "Monthly" | "Quarterly" | "Yearly";
  recurringDayOfMonth?: number;
  isTaxDeductible?: boolean;
  invoiceNumber?: string;
  sellerTaxCode?: string;
  note?: string;
}

/**
 * Zod validation schema for paying an expense
 */
export const payExpenseSchema = z.object({
  paymentMethod: z.enum(['Cash', 'BankTransfer'] as const, {
    message: 'Vui lòng chọn hình thức thanh toán',
  }),
  createCashBookEntry: z.boolean().default(true),
  paymentDate: z.string().min(1, 'Vui lòng chọn ngày thanh toán'),
  note: z.string().max(300, 'Ghi chú tối đa 300 ký tự').optional(),
});

export type PayExpenseFormValues = z.infer<typeof payExpenseSchema>;

/**
 * Request payload for paying an expense
 */
export interface PayExpenseRequest {
  paymentMethod: 'Cash' | 'BankTransfer';
  paidFromAccountId?: string;
  createCashBookEntry: boolean;
  paymentDate: string;
  note?: string;
  approvalNote?: string;
  currentStatus?: string;
}
