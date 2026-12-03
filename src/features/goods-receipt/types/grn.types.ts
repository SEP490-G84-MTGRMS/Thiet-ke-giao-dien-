export type GrnStatus = 'DRAFT' | 'COMPLETED' | 'CANCELLED' | 'TODAY' | 'CONFIRMED' | 'MISMATCH' | 'CANCELED';

export type GrnType = 'FROM_PO' | 'TODAY_DELIVERY';

export type RejectionReason =
  | 'SHORT_DELIVERY'
  | 'DAMAGE'
  | 'EXPIRED'
  | 'NEAR_EXPIRY'
  | 'WRONG_SPEC'
  | 'WRONG_ITEM'
  | 'QUALITY_ISSUE'
  | 'OTHER';

export const REJECTION_REASON_LABELS: Record<RejectionReason, string> = {
  DAMAGE: 'Hàng hư hỏng / móp méo (Trả về NCC)',
  EXPIRED: 'Hàng đã hết hạn sử dụng (Trả về NCC)',
  NEAR_EXPIRY: 'Hàng cận hạn không đạt chuẩn (Trả về NCC)',
  WRONG_SPEC: 'Sai quy cách đóng gói (Trả về NCC)',
  WRONG_ITEM: 'Giao sai sản phẩm (Trả về NCC)',
  QUALITY_ISSUE: 'Chất lượng không đạt (Trả về NCC)',
  SHORT_DELIVERY: 'NCC giao thiếu so với PO (Từ chối phần thiếu)',
  OTHER: 'Lý do từ chối khác (Trả về NCC)',
};

export interface GrnBatchDetail {
  id: string;
  batchCode: string;
  manufactureDate?: string;
  expiryDate: string;
  acceptedQty: number;
  daysLeft?: number;
  isNearExpiry?: boolean;
}

export interface GrnItemDetail {
  id: string;
  productId?: string;
  purchaseOrderDetailId?: string;
  productCode: string;
  productName: string;
  unit: string;
  orderedQty: number; // Số lượng đặt theo PO
  receivedQty: number; // Số lượng thực nhận kiểm đếm từ NCC
  acceptedQty?: number; // Số lượng chấp nhận nhập kho
  rejectedQty?: number; // Số lượng bị từ chối = receivedQty - acceptedQty
  shortageQty?: number; // Số lượng giao thiếu = Math.max(0, orderedQty - receivedQty)
  differenceQty: number; // Chênh lệch thực tế nhập vs đặt = acceptedQty - orderedQty
  rejectionReason?: RejectionReason; // Lý do từ chối nếu có hàng hỏng
  rejectionNote?: string; // Ghi chú lý do từ chối nếu là OTHER
  hasBatches?: boolean; // Gợi ý từ Product catalog
  /** User tick trên phiếu: bật thì bắt buộc MFG + EXP */
  manageBatch?: boolean;
  /** Dòng tách lô từ dòng PO gốc — có thể xóa */
  isSplitLine?: boolean;
  batches?: GrnBatchDetail[];
  unitPrice: number;
  lineTotal: number;
  batchCode?: string;
  manufactureDate?: string;
  expiryDate?: string;
  note?: string;
}

export type GrnRemainingOption = 'cancel' | 'backorder';
export type PoStatusPreview = 'COMPLETED' | 'PARTIALLY_RECEIVED';

export interface GoodsReceiptListItem {
  id: string;
  code: string; // GRN-20261008-01 hoặc PO-20261009-001
  type: GrnType;
  typeLabel: string; // 'Từ PO' | 'Lịch hôm nay'
  receiveDate: string; // Chuỗi hiển thị: 09/10/2026 (Hôm nay 08:00)
  rawDate: string; // YYYY-MM-DD để lọc theo ngày
  branchId: string; // BR-01, BR-02, DC-01
  branchName: string; // BR-01 (CH Nguyễn Trãi)
  supplierId: string;
  supplierName: string; // TươiSạch (SUP-001)
  supplierCode: string; // SUP-001
  poReference: string; // PO-20261009-001
  lineCount: number;
  totalAmount: number; // VNĐ
  status: GrnStatus;
  receiverName: string; // Họ tên người nhận / kiểm đếm
  confirmedByName?: string; // Họ tên người xác nhận nhập kho
  cancelledByName?: string; // Họ tên người hủy phiếu
  hasMismatch?: boolean;
  items: GrnItemDetail[];
  notes?: string;
  cancelledReason?: string;
}

export type GrnFilterTab = 'ALL' | 'TODAY' | 'DRAFT' | 'COMPLETED' | 'MISMATCH' | 'CANCELLED';

export interface GrnFilterState {
  keyword: string;
  branchId: string; // 'ALL' hoặc 'BR-01' | 'BR-02' | 'DC-01'
  supplierId: string; // 'ALL' hoặc tên/mã NCC
  status: string; // 'ALL' hoặc GrnStatus
  dateFrom: string; // YYYY-MM-DD
  dateTo: string; // YYYY-MM-DD
  tab: GrnFilterTab;
  pageIndex: number;
  pageSize: number;
}

export type UserRole = 'store_owner' | 'employee';

export type PaymentTerm = string;

export type PaymentMethod = 'Credit' | 'Cash' | 'Bank';

export interface PoLookupOption {
  id: string;
  poCode: string;
  branchId: string;
  branchCode?: string;
  branchName: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  orderDate: string;
  expectedDeliveryDate: string;
  items: GrnItemDetail[];
  notes?: string;
}

export interface GrnCostSummary {
  goodsTotal: number;
  landedCost: number;
  discountAmount: number;
  vatPercent: number;
  vatAmount: number;
  grandTotal: number;
}

export interface GrnFormData {
  id?: string;
  grnNo: string;
  branchId: string;
  branchName: string;
  poReference: string;
  supplierId: string;
  supplierName: string;
  supplierCode: string;
  receiptTime: string;
  invoiceNo: string;
  createdBy: string;
  paymentTerm: PaymentTerm;
  paymentMethod: PaymentMethod;
  notes: string;
  items: GrnItemDetail[];
  costs: GrnCostSummary;
  status: GrnStatus;
}

export interface GrnDetailItem extends GrnItemDetail {
  landedCostPerUnit?: number;
  newUnitCost?: number;
  retailPrice?: number;
  marginPercent?: number;
  isCatchWeight?: boolean;
  isGift?: boolean;
  remainingOption?: GrnRemainingOption;
}

export interface GrnPostSettings {
  createApInvoice: boolean;
  printShelfLabels: boolean;
  attachmentName?: string;
  attachmentSize?: string;
}
