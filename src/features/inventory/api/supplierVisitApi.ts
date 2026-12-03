import { httpClient } from '../../../api/httpClient';

export interface SupplierVisitUnitOption {
  unitName: string;
  conversionRate: number;
  isBaseUnit: boolean;
}

export interface SupplierVisitSupplierOption {
  id: string;
  code: string;
  name: string;
  phone?: string | null;
  currentDebt: number;
  paymentTermDays: number;
}

export interface SupplierVisitBranchOption {
  id: string;
  code: string;
  name: string;
}

export interface SupplierVisitEligibility {
  isSingleBranchTenant: boolean;
  isEligible?: boolean;
  activeBranchCount: number;
  singleBranchId?: string | null;
  singleBranchCode: string;
  singleBranchName: string;
  suppliers: SupplierVisitSupplierOption[];
  branches?: SupplierVisitBranchOption[];
}

export interface SupplierVisitRestockCandidate {
  productId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  hasBatches: boolean;
  availableQty: number;
  minStock: number;
  maxStock: number;
  agreedUnitPrice: number;
  suggestedRestockQty: number;
  isLowStock: boolean;
  defaultReturnBranchStockId?: string | null;
  defaultReturnBatchCode?: string | null;
  defaultReturnExpiryDate?: string | null;
  maxReturnableQty?: number;
  unitOptions?: SupplierVisitUnitOption[];
}

export interface SupplierVisitNearExpiryBatch {
  branchStockId: string;
  productId: string;
  productCode: string;
  productName: string;
  baseUnit: string;
  hasBatches: boolean;
  batchCode: string;
  expiryDate: string | null;
  daysLeft: number;
  quantityOnHand: number;
  maxReturnableQty: number;
  landedCostPerUnit: number;
  agreedUnitPrice: number;
  hasMultipleSuppliers: boolean;
  unitOptions?: SupplierVisitUnitOption[];
  nearExpiryThresholdDays?: number;
}

export interface SupplierVisitScope {
  branchId: string;
  branchCode: string;
  branchName: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  currentDebt: number;
  paymentTermDays: number;
  lowStockItems: SupplierVisitRestockCandidate[];
  otherSupplierProducts: SupplierVisitRestockCandidate[];
  nearExpiryBatches: SupplierVisitNearExpiryBatch[];
  otherReturnableBatches?: SupplierVisitNearExpiryBatch[];
}

export interface SupplierVisitLineInput {
  rowNumber: number;
  lineType: 'RESTOCK' | 'EXCHANGE';
  productId?: string | null;
  productCode: string;
  branchStockId?: string | null;
  oldBatchCode?: string | null;
  restockQty: number;
  importUnitPrice: number;
  newExpiryDate?: string | null;
  returnQty: number;
  exchangeReceivedQty: number;
  exchangeNewExpiryDate?: string | null;
  exchangeFeeOrDiff: number;
  note?: string | null;
  unitOptions?: SupplierVisitUnitOption[];
  selectedUnitName?: string | null;
  selectedConversionRate?: number;
}

export interface SupplierVisitPreviewRow {
  rowNumber: number;
  level: 'OK' | 'WARNING' | 'ERROR';
  lineType: 'RESTOCK' | 'EXCHANGE' | string;
  productId?: string | null;
  productCode: string;
  productName: string;
  baseUnit: string;
  hasBatches: boolean;
  branchStockId?: string | null;
  oldBatchCode?: string | null;
  oldExpiryDate?: string | null;
  maxReturnableQty: number;
  agreedUnitPrice: number;
  restockQty: number;
  importUnitPrice: number;
  newExpiryDate?: string | null;
  returnQty: number;
  exchangeReceivedQty: number;
  exchangeNewExpiryDate?: string | null;
  exchangeFeeOrDiff: number;
  restockAmount: number;
  netLinePayable: number;
  note?: string | null;
  messages: string[];
  unitOptions?: SupplierVisitUnitOption[];
}

export interface SupplierVisitFinancialSummary {
  totalRestockQty: number;
  totalReturnQty: number;
  totalExchangeReceivedQty: number;
  totalRestockAmount: number;
  totalExchangeAdjustment: number;
  netPayableAmount: number;
  currentSupplierDebt: number;
  projectedDebtIfCredit: number;
}

export interface SupplierVisitPreviewResult {
  branchId: string;
  branchCode: string;
  branchName: string;
  supplierId: string;
  supplierCode: string;
  supplierName: string;
  canConfirm: boolean;
  errorCount: number;
  warningCount: number;
  validActiveLineCount: number;
  globalErrors: string[];
  rows: SupplierVisitPreviewRow[];
  summary: SupplierVisitFinancialSummary;
}

export interface ConfirmSupplierVisitPayload {
  supplierId: string;
  branchId?: string | null;
  paymentMethod: 'AP' | 'CASH' | 'BANK';
  paidAmount?: number;
  paymentSourceAccountId?: string;
  paymentSourceType?: 1 | 2 | 3;
  referenceNo?: string;
  attachmentUrl?: string;
  note?: string;
  idempotencyKey?: string;
  lines: SupplierVisitLineInput[];
}

export interface ConfirmSupplierVisitResult {
  goodsReceiptId?: string | null;
  goodsReceiptCode?: string | null;
  supplierReturnId?: string | null;
  supplierReturnCode?: string | null;
  totalRestockAmount: number;
  totalExchangeAdjustment: number;
  netPayableAmount: number;
  paymentMethod: string;
  supplierDebtAfter: number;
  settledAmount?: number;
}

function extractErrorMessage(err: unknown, fallback: string): string {
  const anyErr = err as {
    response?: { data?: { message?: string; detail?: string; title?: string } };
    message?: string;
  };
  return (
    anyErr?.response?.data?.message ||
    anyErr?.response?.data?.detail ||
    anyErr?.response?.data?.title ||
    anyErr?.message ||
    fallback
  );
}

export const supplierVisitApi = {
  async getEligibility(): Promise<SupplierVisitEligibility> {
    try {
      const res = await httpClient.get('/inventory/supplier-visits/eligibility');
      return res.data?.data as SupplierVisitEligibility;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không kiểm tra được điều kiện cửa hàng 1 chi nhánh.'));
    }
  },

  async getScope(supplierId: string, branchId?: string): Promise<SupplierVisitScope> {
    try {
      const res = await httpClient.get('/inventory/supplier-visits/scope', {
        params: { supplierId, branchId: branchId || undefined },
      });
      return res.data?.data as SupplierVisitScope;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không tải được phạm vi sản phẩm và lô của nhà cung cấp.'));
    }
  },

  async exportExcel(payload: {
    supplierId: string;
    branchId?: string;
    restockProductIds: string[];
    exchangeBranchStockIds: string[];
  }): Promise<{ blob: Blob; fileName: string }> {
    try {
      const res = await httpClient.post('/inventory/supplier-visits/export-excel', payload, {
        responseType: 'blob',
      });
      const disposition = String(res.headers['content-disposition'] || '');
      const utf8Match = disposition.match(/filename\*=UTF-8''([^;]+)/i);
      const plainMatch = disposition.match(/filename="?([^";]+)"?/i);
      const fileName = utf8Match
        ? decodeURIComponent(utf8Match[1])
        : plainMatch
          ? plainMatch[1]
          : `Sales_NCC_${new Date().toISOString().slice(0, 10)}.xlsx`;
      return { blob: res.data as Blob, fileName };
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không xuất được file Excel cho Sales NCC.'));
    }
  },

  async importPreview(
    supplierId: string,
    file: File,
    branchId?: string
  ): Promise<SupplierVisitPreviewResult> {
    try {
      const form = new FormData();
      form.append('supplierId', supplierId);
      if (branchId) form.append('branchId', branchId);
      form.append('file', file);

      const res = await httpClient.post('/inventory/supplier-visits/import-preview', form, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data?.data as SupplierVisitPreviewResult;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không đọc hoặc kiểm tra được file Excel tải lên.'));
    }
  },

  async previewLines(payload: {
    supplierId: string;
    branchId?: string;
    lines: SupplierVisitLineInput[];
  }): Promise<SupplierVisitPreviewResult> {
    try {
      const res = await httpClient.post('/inventory/supplier-visits/preview-lines', payload);
      return res.data?.data as SupplierVisitPreviewResult;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không kiểm tra được dữ liệu bảng đối soát.'));
    }
  },

  async confirm(payload: ConfirmSupplierVisitPayload): Promise<ConfirmSupplierVisitResult> {
    try {
      const res = await httpClient.post('/inventory/supplier-visits/confirm', payload);
      return res.data?.data as ConfirmSupplierVisitResult;
    } catch (err) {
      throw new Error(extractErrorMessage(err, 'Không thể xác nhận hoàn tất giao dịch Sales NCC.'));
    }
  },
};

