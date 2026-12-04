export type VoucherMode = 'RECEIPT' | 'PAYMENT';
export type VoucherFundType = 'CASH' | 'BANK';

export interface VoucherKind {
  code: string;
  label: string;
  defaultCountInTax: boolean;
}

/**
 * Default KiotViet-aligned receipt categories (users can add custom categories via "+ Tạo mới").
 */
export const RECEIPT_OPTIONS: VoucherKind[] = [
  { code: 'OTHER_INCOME', label: 'Thu nhập khác', defaultCountInTax: true },
  { code: 'INTERNAL_TRANSFER', label: 'Chuyển/Rút', defaultCountInTax: false },
];

/**
 * Default KiotViet-aligned payment categories tailored for household grocery retail.
 */
export const PAYMENT_OPTIONS: VoucherKind[] = [
  { code: 'OTHER_PAYMENT', label: 'Chi phí khác', defaultCountInTax: true },
  { code: 'INTERNAL_TRANSFER', label: 'Chuyển/Rút', defaultCountInTax: false },
  { code: 'OTHER_PAYMENT', label: 'Chi phí điện', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí nước', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí thuê kho bãi, mặt bằng kinh doanh', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí nhân công', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí sửa chữa, bảo dưỡng', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí viễn thông', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí văn phòng phẩm, công cụ dụng cụ', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Chi phí quảng cáo', defaultCountInTax: true },
  { code: 'OTHER_PAYMENT', label: 'Phí dịch vụ thanh toán', defaultCountInTax: true },
  { code: 'TAX_PAYMENT', label: 'Nộp thuế GTGT', defaultCountInTax: false },
  { code: 'TAX_PAYMENT', label: 'Nộp thuế TNCN', defaultCountInTax: false },
  { code: 'TAX_PAYMENT', label: 'Nộp thuế khác', defaultCountInTax: false },
];
