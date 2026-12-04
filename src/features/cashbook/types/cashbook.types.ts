/**
 * Cashbook & Cash Flow Management Types
 * Corresponding to Capability: cashbook
 */

export type CashAccountType = 'CASH' | 'BANK';

export type TransactionType = 'RECEIPT' | 'PAYMENT' | 'ADJUSTMENT';

export type CounterpartyType = 'CUSTOMER' | 'SUPPLIER' | 'EMPLOYEE' | 'TAX_AUTHORITY' | 'INTERNAL' | 'OTHER';
export type CashbookTaxTreatment =
  | 'ReviewRequired'
  | 'TaxableRevenue'
  | 'NonTaxableReceipt'
  | 'DeductibleExpense'
  | 'NonDeductibleExpense'
  | 'TaxPayment'
  | 'InternalTransfer';

export type ReferenceDocType =
  | 'POS_ORDER'
  | 'SERVICE_EXPENSE'
  | 'PURCHASE_ORDER'
  | 'DEBT_PAYMENT'
  | 'TAX_PAYMENT'
  | 'INTERNAL_TRANSFER'
  | 'MANUAL'
  | 'AUDIT'
  | 'CASH_TRANSIT'
  | 'COMPENSATING';

export type SourceModuleName =
  | 'POS'
  | 'POS_RETAIL'
  | 'CRM_DEBT'
  | 'SERVICE_OPEX'
  | 'TAX_SNAPSHOT'
  | 'INTERNAL_TRANSFER'
  | 'SUPPLIER_PO'
  | 'PAYROLL'
  | 'MANUAL'
  | 'CASHBOOK_MANUAL';

export interface CashAccount {
  id: string;
  branchId: string;
  branchName: string;
  accountName: string;
  accountType: CashAccountType;
  bankName?: string;
  bankCode?: string;
  accountHolderName?: string;
  accountNumber?: string;
  currentBalance: number;
  initialBalance: number;
  isActive: boolean;
  currency: string;
  isSafeDeposit?: boolean; // True for store owner's safe box
  isDefault?: boolean; // True for primary business bank account (VietQR)
}

export interface LedgerTransaction {
  id: string;
  transactionCode: string;
  accountId: string;
  accountName: string;
  branchId: string;
  transactionType: TransactionType;
  category: string;
  amount: number;
  balanceAfter: number;
  counterpartyType: CounterpartyType;
  counterpartyName: string;
  description: string;
  referenceDocType: ReferenceDocType;
  referenceDocId?: string;
  sourceId?: string | null;
  sourceModuleName?: SourceModuleName;
  sourceType?: string;
  categoryCode?: string;
  financialNature?: string;
  taxTreatment?: CashbookTaxTreatment;
  taxTreatmentReason?: string;
  linkedTransactionId?: string;
  isAutomated: boolean;
  createdBy: string;
  createdAt: string; // ISO string

  // Immutable Ledger Poka-yoke attributes
  isVoided?: boolean;
  isCompensating?: boolean;
  originalEntryId?: string;
  voidReason?: string;
}

export type CashFundTab = 'ALL' | 'CASH' | 'BANK';
export type CashbookAccountingMode = 'ALL' | 'INCLUDED' | 'EXCLUDED';

export interface CashbookFilterParams {
  branchId?: string;
  accountId?: string;
  fundType?: CashFundTab;
  accountingMode?: CashbookAccountingMode;
  transactionType?: TransactionType | 'ALL';
  sourceType?: string;
  datePeriod?: 'today' | 'last_7_days' | 'this_month' | 'last_month' | 'custom' | 'all';
  startDate?: string;
  endDate?: string;
  searchQuery?: string;
  counterpartyQuery?: string;
  status?: 'ALL' | 'ACTIVE' | 'VOIDED' | 'COMPENSATING';
}

export interface CreateReceiptDTO {
  entryCode?: string;
  occurredAtUtc?: string;
  performedBy?: string;
  bankPaymentMethod?: 'TRANSFER' | 'CARD';
  accountId: string;
  amount: number;
  category: string;
  counterpartyType: CounterpartyType;
  counterpartyName: string;
  description: string;
  categoryCode: string;
  taxTreatment?: CashbookTaxTreatment;
  taxTreatmentReason?: string;
  referenceDocType?: ReferenceDocType;
  referenceDocId?: string;
  sourceModuleName?: SourceModuleName;
  isAutomated?: boolean;
}

export interface CreatePaymentDTO {
  entryCode?: string;
  occurredAtUtc?: string;
  performedBy?: string;
  bankPaymentMethod?: 'TRANSFER' | 'CARD';
  accountId: string;
  amount: number;
  category: string;
  counterpartyType: CounterpartyType;
  counterpartyName: string;
  description: string;
  categoryCode: string;
  taxTreatment?: CashbookTaxTreatment;
  taxTreatmentReason?: string;
  referenceDocType?: ReferenceDocType;
  referenceDocId?: string;
  sourceModuleName?: SourceModuleName;
  isAutomated?: boolean;
  branchId?: string;
}

export interface FundTransferDTO {
  fromAccountId: string;
  toAccountId: string;
  amount: number;
  transferFee?: number;
  note?: string;
  performedBy?: string;
}

export interface CashbookSummaryKPI {
  totalOpeningBalance: number;
  totalReceipts: number;
  totalPayments: number;
  totalClosingBalance: number;
  totalCashInDrawers: number;
  totalBankDeposits: number;
  totalSafeDepositBalance?: number;
}

export interface TriageItem {
  id: string;
  voucherCode: string;
  referenceCode?: string;
  category: string;
  beneficiaryName?: string;
  description?: string;
  amount: number;
  status: string;
  paymentSourceType?: string;
  branchName?: string;
  nature: string | number;
  suspiciousReason?: string;
  isTaxDeductible?: boolean;
  createdBy?: string;
  note?: string;
  expenseDate: string;
}

export interface ResolveTriageDTO {
  nature: number;
  isTaxDeductible: boolean;
  category?: string;
  resolutionNote: string;
  resolutionAction?: 'CLASSIFY' | 'DISMISS_PERSONAL';
  receiptCategoryCode?: 'OFF_POS_SALE' | 'OWNER_DEPOSIT' | 'BANK_INTEREST' | 'INTERNAL_REIMBURSEMENT';
}
