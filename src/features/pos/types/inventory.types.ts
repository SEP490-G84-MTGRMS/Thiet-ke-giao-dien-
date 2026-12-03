/**
 * Data Transfer Objects (DTO) cho Nghiệp vụ Tra cứu Tồn kho & Lô FEFO và Quản lý Hóa đơn
 * Tương thích trực tiếp với Entity / DTO trong C# .NET Backend
 */

// ==========================================
// 1. TỒN KHO & LÔ HẠN DÙNG FEFO DTOs
// ==========================================

/**
 * C# Entity: BranchStock / StockOnHand
 */
export class BranchStockDTO {
  branchId: string = '';
  branchName: string = '';
  address: string = '';
  physicalStock: number = 0;       // Tồn kho vật lý
  onHoldStock: number = 0;          // Đang giữ đơn / Pre-order
  availableStock: number = 0;       // Tồn khả dụng bán = physicalStock - onHoldStock
  minSafetyThreshold: number = 0;   // Định mức an toàn tối thiểu
  unitName: string = 'Hộp';         // Đơn vị tính
  isCurrentBranch: boolean = false; // Chi nhánh người dùng đang thao tác
  status: 'sufficient' | 'low' | 'abundant' = 'sufficient';

  constructor(init?: Partial<BranchStockDTO>) {
    Object.assign(this, init);
    if (init && init.availableStock === undefined) {
      this.availableStock = Math.max(0, this.physicalStock - this.onHoldStock);
    }
  }
}

/**
 * C# Entity: ProductBatch / BatchExpiration
 * Quản lý lô hàng theo nguyên tắc FEFO (First Expired, First Out)
 */
export class FefoBatchDTO {
  batchId: string = '';             // UUID dòng BranchStock (hoặc mã lô với mock)
  batchCode?: string = '';          // Mã Lô hiển thị (LOT2026-09A)
  productId: string = '';
  productName: string = '';
  supplierName: string = '';        // Nhà cung cấp
  mfgDate: string = '';             // Ngày sản xuất (DD/MM/YYYY)
  expDate: string = '';             // Hạn sử dụng (DD/MM/YYYY)
  daysRemaining: number | null = 0; // Số ngày còn lại tới date (null = không giới hạn)
  quantityOnHand?: number = 0;      // Tồn kho thực tế trong lô
  reservedQty?: number = 0;         // Số lượng đang giữ đơn của lô
  availableQty: number = 0;         // Số lượng khả dụng của lô này
  unitName: string = 'Hộp';
  fefoPriorityRank: number = 1;     // Thứ hạng FEFO: 1, 2, 3...
  
  // Cảnh báo date:
  // < 7 ngày: urgent (đỏ)
  // 7 - 14 ngày: near_expiry (cam)
  // 15 - 30 ngày: clearance_priority (vàng)
  // > 30 ngày: safe (xanh lá)
  expiryRiskLevel: 'urgent' | 'near_expiry' | 'clearance_priority' | 'safe' = 'safe';
  
  // Chế độ xả hàng (nếu áp dụng chiết khấu cận date)
  isClearanceDiscountApplied: boolean = false;
  clearanceDiscountPercent: number = 0;

  constructor(init?: Partial<FefoBatchDTO>) {
    Object.assign(this, init);
  }
}

/**
 * C# DTO: ProductUnitPricingDTO
 */
export class ProductUnitPricingDTO {
  unitId: string = '';
  unitName: string = '';
  conversionFactor: number = 1;     // Hệ số quy đổi (Ví dụ: Thùng = 48 Hộp)
  retailPrice: number = 0;          // Giá bán lẻ niêm yết
  isBaseUnit: boolean = false;      // Đơn vị cơ bản (Hộp)

  constructor(init?: Partial<ProductUnitPricingDTO>) {
    Object.assign(this, init);
  }
}

/**
 * C# DTO: ProductStockLookupDTO
 * Tổng hợp thông tin tra cứu sản phẩm tại quầy
 */
export class ProductStockLookupDTO {
  productId: string = '';
  sku: string = '';
  barcode: string = '';
  name: string = '';
  categoryName: string = '';
  categoryCode: string = '';
  totalSystemStock: number = 0;     // Tổng tồn toàn hệ thống
  baseUnit: string = 'Hộp';
  prices: ProductUnitPricingDTO[] = [];
  branchStocks: BranchStockDTO[] = [];
  batches: FefoBatchDTO[] = [];

  constructor(init?: Partial<ProductStockLookupDTO>) {
    Object.assign(this, init);
  }
}

/**
 * C# DTO: StockTransferRequestDTO
 * Yêu cầu điều chuyển kho nội bộ giữa các chi nhánh
 */
export class StockTransferRequestDTO {
  requestId: string = '';
  fromBranchId: string = '';
  fromBranchName: string = '';
  toBranchId: string = '';
  toBranchName: string = '';
  productId: string = '';
  productName: string = '';
  requestedQty: number = 0;
  unitName: string = '';
  requestedBy: string = '';
  notes: string = '';
  status: 'PENDING' | 'APPROVED' | 'IN_TRANSIT' | 'COMPLETED' = 'PENDING';
  createdAt: string = '';

  constructor(init?: Partial<StockTransferRequestDTO>) {
    Object.assign(this, init);
  }
}

// ==========================================
// 2. QUẢN LÝ HÓA ĐƠN & ĐƠN ĐẶT TRƯỚC DTOs
// ==========================================

/**
 * C# Entity: InvoiceItem / OrderDetail
 */
export class InvoiceItemDTO {
  itemId: string = '';
  productId: string = '';
  productName: string = '';
  sku: string = '';
  batchId?: string = '';
  stockAllocations?: Array<{ branchStockId: string; batchCode?: string; quantityBase: number; returnedBase: number; costPerBase?: number }> = [];
  unitName: string = 'Hộp';
  quantity: number = 1;
  unitPrice: number = 0;
  actualPrice?: number;
  discountAmount: number = 0;
  totalAmount: number = 0;          // = quantity * unitPrice - discountAmount
  isGift?: boolean = false;
  promotionId?: string | null = null;

  constructor(init?: Partial<InvoiceItemDTO>) {
    Object.assign(this, init);
    if (init && init.totalAmount === undefined) {
      this.totalAmount = this.isGift ? 0 : Math.max(0, this.quantity * this.unitPrice - this.discountAmount);
    }
  }
}

/**
 * C# DTO: DebtPaymentRecordDTO
 * Lịch sử các lần thanh toán nợ / thu tiền nợ cho hóa đơn bán nợ
 */
export class DebtPaymentRecordDTO {
  paymentId: string = '';
  paidAt: string = '';
  amount: number = 0;
  paymentMethod: 'CASH' | 'VIETQR' = 'CASH';
  paymentMethodLabel: string = 'Tiền mặt';
  cashierName: string = '';
  note?: string = '';

  constructor(init?: Partial<DebtPaymentRecordDTO>) {
    Object.assign(this, init);
  }
}

/**
 * C# Entity: Invoice / RetailOrder
 * Hóa đơn bán lẻ tại quầy POS (hỗ trợ Tiền mặt, Chuyển khoản VietQR, và Ghi nợ / Bán nợ)
 */
export class InvoiceDTO {
  orderUuid?: string = '';          // Guid gốc trên Backend
  invoiceId: string = '';           // HD000041
  isOutsideShift?: boolean;
  createdAt: string = '';           // DD/MM/YYYY HH:mm
  createdAtIso?: string = '';       // ISO datetime gốc để lọc/sắp xếp chuẩn xác
  branchId: string = '';
  branchName: string = '';
  cashierId: string = '';
  cashierName: string = '';
  customerId?: string = '';
  customerName: string = 'Khách lẻ';
  customerPhone?: string = '';
  note?: string = '';
  
  // Tổng tiền
  totalMerchandiseAmount: number = 0;  // Tổng tiền hàng
  totalDiscount: number = 0;           // Tổng giảm giá
  finalPaidAmount: number = 0;         // Tiền khách đã trả (thực tế nhận)

  // Phân rã Khuyến mãi / Voucher / Điểm tích lũy (REQ-ORD-PROMO-01)
  appliedPromotionId?: string | null = null;
  appliedPromotionSummary?: string | null = null;
  promotionDiscountAmount?: number = 0;
  appliedVoucherCode?: string | null = null;
  voucherDiscountAmount?: number = 0;
  pointsRedeemed?: number = 0;
  pointsDiscountAmount?: number = 0;
  
  // Quản lý công nợ hóa đơn
  debtAmount: number = 0;              // Số tiền còn nợ (0 = không nợ / đã trả hết)
  paidDebtAmount: number = 0;          // Số tiền nợ đã thu được qua các đợt
  debtPaymentRecords: DebtPaymentRecordDTO[] = []; // Lịch sử các đợt thu nợ
  
  // Phương thức thanh toán
  paymentMethod: 'VIETQR' | 'BANK' | 'CASH' | 'DEBT' | 'CREDIT' | 'MIXED' = 'VIETQR';
  paymentMethodLabel: string = 'VietQR (MBBank)';
  paymentSplits?: Array<{ method: 'CASH' | 'BANK' | 'VIETQR' | 'CREDIT' | 'DEBT'; amount: number }> = [];
  referenceCode?: string = '';         // Mã tham chiếu giao dịch ngân hàng
  
  // Trạng thái hóa đơn
  status: 'COMPLETED' | 'CANCELLED' | 'RETURNED' | 'DEBT' | 'PENDING_PAYMENT' = 'COMPLETED';
  statusLabel: string = 'Hoàn thành';
  
  // Nguồn gốc đơn hàng
  isPreOrder?: boolean = false;
  orderOrigin?: 'RETAIL' | 'PRE_ORDER' = 'RETAIL';
  
  // Danh sách dòng hàng
  items: InvoiceItemDTO[] = [];

  constructor(init?: Partial<InvoiceDTO>) {
    Object.assign(this, init);
  }
}

/**
 * C# Entity: PreOrder / ReservationOrder
 * Đơn đặt trước và giữ kho tại quầy (Store pickup)
 */
export class PreOrderDTO {
  orderUuid?: string = '';          // Guid gốc trên Backend
  preOrderId: string = '';          // PRE-2026-008
  createdAt: string = '';           // Ngày tạo
  createdAtIso?: string = '';       // ISO datetime gốc
  branchId: string = 'BR-01';
  branchName: string = 'Chi nhánh Cầu Giấy (Trung tâm)';
  cashierName: string = '';         // Người lập đơn cọc
  fulfilledByCashierName?: string;  // Người giao hàng & hoàn tất
  fulfilledAt?: string;             // Thời gian giao hàng
  expectedPickupDate?: string | null = null; // ISO datetime hẹn nhận từ DB
  pickupAppointment: string = '';   // Thời gian hẹn đến quầy lấy hàng
  fulfillmentNote?: string | null = null; // Ghi chú xuất hàng / bàn giao
  notes?: string | null = null;     // Ghi chú đơn hàng khác
  paymentMethod?: 'VIETQR' | 'BANK' | 'CASH' | 'DEBT' | 'CREDIT' = 'CASH';
  paymentMethodLabel?: string = 'Tiền mặt';
  customerName: string = '';
  customerPhone: string = '';
  
  // Tiền đặt cọc & Thanh toán
  totalMerchandiseAmount?: number = 0;
  discountAmount?: number = 0;
  appliedPromotionSummary?: string | null = null;
  totalOrderAmount: number = 0;
  depositAmount: number = 0;        // Tiền cọc trước
  remainingAmount: number = 0;      // Tiền còn phải thu khi nhận
  
  // Trạng thái giữ hàng & Đơn
  stockAllocated: boolean = true;   // Đã trích xuất & giữ kho lô FEFO
  status: 'RESERVED' | 'READY_FOR_PICKUP' | 'COMPLETED' | 'CANCELLED' = 'RESERVED';
  statusLabel: string = 'Đang giữ hàng tại quầy';
  
  items: InvoiceItemDTO[] = [];

  constructor(init?: Partial<PreOrderDTO>) {
    Object.assign(this, init);
    if (init && init.remainingAmount === undefined) {
      this.remainingAmount = Math.max(0, this.totalOrderAmount - this.depositAmount);
    }
  }
}

/**
 * Filter State cho Màn hình Quản lý Hóa đơn
 */
export class InvoiceFilterStateDTO {
  branchName: string = 'Chi nhánh trung tâm';
  timePreset: 'today' | 'yesterday' | 'week' | 'month' | 'custom' = 'today';
  customDateStart?: string = '';
  customDateEnd?: string = '';
  status: 'ALL' | 'COMPLETED' | 'CANCELLED' | 'DEBT' = 'ALL';
  paymentMethod: 'ALL' | 'VIETQR' | 'CASH' | 'DEBT' = 'ALL';
  searchQuery: string = '';

  constructor(init?: Partial<InvoiceFilterStateDTO>) {
    Object.assign(this, init);
  }
}

export type DebtPaymentRecord = DebtPaymentRecordDTO;
export type Invoice = InvoiceDTO;
export type InvoiceItem = InvoiceItemDTO;
export type PreOrder = PreOrderDTO;

