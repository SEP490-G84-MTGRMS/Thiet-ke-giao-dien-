export type SupplierType = 'Goods' | 'Service' | 'Both';

export type SupplierStatus = 'Active' | 'Inactive';

export interface SupplierSummary {
  id: string;
  code: string;
  name: string;
  tradeName?: string;
  supplierType: SupplierType;
  contactPerson: string;
  phone: string;
  email?: string;
  address?: string;
  paymentTermDays: number;
  creditLimit: number;
  currentDebt: number;
  overdueDebt: number;
  rating: number;
  status: SupplierStatus;
  linkedCustomerId?: string;
  taxCode?: string;
  companyName?: string;
  invoiceAddress?: string;
  bankName?: string;
  bankAccount?: string;
  accountHolder?: string;
  note?: string;
  createdAt: string;
}

export type APDocType = 'PurchaseInvoice' | 'ServiceInvoice' | 'PaymentVoucher' | 'ReturnAdjustment';

export type APPaymentMethod = 'CASH' | 'BANK_TRANSFER' | 'OTHER';

export interface APLedgerEntry {
  id: string;
  supplierId: string;
  transactionDate: string;
  docType: APDocType;
  docTypeName?: string;
  docNo: string;
  description: string;
  amount: number;
  direction: 1 | -1;
  balanceAfter: number;
  createdByName: string;
  idempotencyKey?: string;
  paymentMethod?: string | null;
  referenceNo?: string | null;
  createdAt?: string;
}

export interface SupplierApAging {
  current: number;
  days1To30: number;
  days31To60: number;
  days61To90: number;
  over90Days: number;
  totalOverdue: number;
  totalDebt: number;
}

export interface SupplierApSummary {
  supplierId: string;
  currentDebt: number;
  overdueDebt: number;
  creditLimit: number;
  paymentTermDays: number;
  openPurchaseOrderCount: number;
  aging: SupplierApAging;
}

export interface APLedgerQueryParams {
  fromDate?: string;
  toDate?: string;
  docType?: APDocType | '';
  pageIndex?: number;
  pageSize?: number;
}

/** Till=1, Safe=2, Bank=3 — khớp BE FinanceAccountType */
export type APPaymentSourceType = 1 | 2 | 3;

export interface RecordAPTransactionCommand {
  supplierId: string;
  transactionDate?: string;
  docType: APDocType;
  docNo?: string;
  description: string;
  amount: number;
  direction: 1 | -1;
  createdByName?: string;
  idempotencyKey: string;
  paymentMethod?: APPaymentMethod;
  referenceNo?: string;
  /** Tài khoản quỹ xuất chi — bắt buộc khi CASH / BANK_TRANSFER */
  paymentSourceAccountId?: string;
  paymentSourceType?: APPaymentSourceType;
}

export interface SupplierStats {
  totalDebt: number;
  overdueDebt: number;
  dueSoon7Days: number;
  totalActive: number;
}

export interface SearchTag {
  id: string;
  type: 'supplier' | 'product' | 'contact' | 'phone';
  value: string;
  label: string;
  subLabel?: string;
}

export interface SupplierSearchSuggestions {
  suppliers: Array<{ id: string; code: string; name: string }>;
  products: Array<{ id: string; sku: string; name: string; supplierId: string; supplierName: string }>;
  contactPersons: Array<{ name: string; supplierId: string; supplierName: string }>;
  phones: Array<{ phone: string; supplierId: string; supplierName: string }>;
}

export interface SupplierFilterState {
  searchTerm?: string;
  code?: string;
  name?: string;
  contactPerson?: string;
  phone?: string;
  supplierType: string;
  debtStatus: string;
  ratingFilter: string;
  status: string;
  supplierIds?: string[];
  productIds?: string[];
  codes?: string[];
  names?: string[];
  contactPersons?: string[];
  phones?: string[];
  tags?: SearchTag[];
  pageIndex: number;
  pageSize: number;
}

export interface CreateSupplierInput {
  code?: string;
  name: string;
  tradeName?: string;
  supplierType: SupplierType;
  contactPerson: string;
  phone: string;
  status?: SupplierStatus;
  email?: string;
  address?: string;
  paymentTermDays: number;
  creditLimit: number;
  taxCode?: string;
  companyName?: string;
  invoiceAddress?: string;
  bankName?: string;
  bankAccount?: string;
  accountHolder?: string;
  note?: string;
  linkedCustomerId?: string;
}

export interface UpdateBasicSupplierInput {
  id: string;
  name: string;
  contactPerson?: string;
  phone: string;
  email?: string;
  status: SupplierStatus;
  taxCode?: string;
  address?: string;
  note?: string;
}

export interface UpdateSupplierBankInput {
  bankName?: string;
  bankAccount?: string;
  accountHolder?: string;
}

export interface UpdateSupplierVatInput {
  companyName?: string;
  taxCode?: string;
  invoiceAddress?: string;
}

export type UpdateSupplierInput = Partial<CreateSupplierInput> & { id: string };

export interface HolidayDateRange {
  id: string;
  fromDate: string;
  toDate: string;
  reason: string;
}

export interface SupplierReturnPolicyCategoryCostShare {
  id?: string;
  categoryId: string;
  categoryName: string;
  storeCostSharePercent: number;
  supplierCostSharePercent: number;
}

export interface SupplierReturnPolicy {
  id: string;
  supplierId: string;
  allowReturn: boolean;
  allowedReturnTypes: string[];
  allowedResolutionTypes: string[];
  defaultResolutionType: string;
  nearExpiryMinDaysLeft?: number | null;
  requireEvidenceImage: boolean;
  maxReturnDaysAfterReceipt?: number | null;
  costShareEnabled: boolean;
  /** True = tỷ lệ theo nhóm SP; nhóm chưa cấu hình dùng % mặc định NCC. */
  costShareByCategoryEnabled: boolean;
  storeCostSharePercent?: number | null;
  supplierCostSharePercent?: number | null;
  costShareBase: string;
  requireStorePaymentBeforeReplacement: boolean;
  notes?: string | null;
  isActive: boolean;
  categoryCostShares: SupplierReturnPolicyCategoryCostShare[];
}

export interface SupplierDeliveryConfig {
  minOrderQuantity: number;
  activeDeliveryDays: number[]; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  /** Số ngày trước ngày giao để chốt đơn (0 = cùng ngày giao). Mặc định 1. */
  cutoffDayOffset: number;
  cutoffTime: string; // e.g. "14:00" or "16:00"
  allowStoreEdit: boolean;
  editWindowType: 'BEFORE_CUTOFF' | 'HOURS_BEFORE_DELIVERY' | 'HOURS_AFTER_ORDER';
  hoursBeforeDelivery?: number;
  hoursAfterOrder?: number;
  holidays: HolidayDateRange[];
}

export interface SupplierProductItem {
  id: string;
  supplierId: string;
  supplierCode?: string;
  supplierName?: string;
  productId: string;
  barcode: string;
  sku: string;
  name: string;
  categoryName?: string;
  deliveryUoM: string;
  baseUoM: string;
  agreedPrice: number;
  costPrice?: number;
  effectivePrice?: number;
  importPrice?: number; // alias cho backward compatibility
  unit?: string;        // alias cho backward compatibility
  moq: number;
  /** Số lượng thiếu hàng cho phép */
  allowedShortageQty: number;
  imageUrl?: string;
  isPrimary: boolean;
  supplierProductCode?: string;
  effectiveDate: string;
  status: 'Active' | 'Inactive';
  /** Trạng thái SP master — ngừng bán master không xóa dòng NCC–SP */
  masterProductStatus?: 'Active' | 'Inactive' | string;
  isMasterProductActive?: boolean;
}

export interface MasterProduct {
  id: string;
  barcode: string;
  sku: string;
  name: string;
  categoryName: string;
  baseUoM: string;
  defaultWholesalePrice: number;
  defaultMoq: number;
  imageUrl?: string;
  /** Active | Inactive — master Ngừng KD vẫn giữ dòng NCC–SP đã gán */
  status?: 'Active' | 'Inactive' | string;
  isActive?: boolean;
}

export interface AssignProductInput {
  supplierId: string;
  productId: string;
  deliveryUoM: string;
  agreedPrice: number;
  moq: number;
  allowedShortageQty?: number;
  isPrimary?: boolean;
  supplierProductCode?: string;
}

export interface EditSupplierProductInput {
  id: string;
  deliveryUoM: string;
  agreedPrice: number;
  moq: number;
  allowedShortageQty: number;
  isPrimary: boolean;
  supplierProductCode?: string;
  status: 'Active' | 'Inactive';
}

export interface PurchaseOrderItem {
  id: string;
  code: string;
  transactionType?: 'IMPORT' | 'RETURN';
  orderDate: string;
  deliveryDate?: string;
  branchName: string;
  totalAmount: number;
  status:
    | 'PENDING'
    | 'PENDING_APPROVAL'
    | 'APPROVED'
    | 'PENDING_SUPPLIER'
    | 'CONFIRMED'
    | 'PARTIALLY_RECEIVED'
    | 'COMPLETED'
    | 'CANCELLED'
    | string;
}

export interface SupplierBranchAssignmentItem {
  id: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  supplierType: SupplierType;
  branchId: string;
  branchCode: string;
  branchName: string;
  branchAddress: string;
  assignedAt: string;
  status: 'Active' | 'Inactive';
  inactiveReason?: string;
  /** Mon..Sun */
  deliveryDays?: string[];
  /** VD: T2, T4, T6 */
  deliveryDaysDisplay?: string;
}

export interface SupplierBranchFilterState {
  supplierCodes: string[];
  supplierNames: string[];
  branchCodes: string[];
  branchNames: string[];
  supplierId: string;
  branchId: string;
  status: string;
  pageIndex: number;
  pageSize: number;
}

export interface AssignSupplierToBranchesInput {
  supplierId: string;
  branchIds: string[];
}

export interface AssignSuppliersToBranchInput {
  branchId: string;
  supplierIds: string[];
  items?: Array<{
    supplierId: string;
    deliveryDays: string[];
  }>;
  /** Mặc định Active; Inactive cần inactiveReason */
  status?: 'Active' | 'Inactive';
  inactiveReason?: string;
}

