import type { CSSProperties, FC, ReactNode } from 'react';
import type {
  PaymentMethod,
  PaymentTerm,
  PoLookupOption,
  UserRole,
} from '../../types/grn.types';
import { GrnSupplierCombobox, type GrnSupplierOption } from './GrnSupplierCombobox';
import { GrnDateTimePicker } from './GrnDateTimePicker';

export interface GrnBranchOption {
  id: string;
  label: string;
}

interface GrnFormHeaderCardProps {
  grnNo: string;
  branchId: string;
  poReference: string;
  availablePos: PoLookupOption[];
  branches?: GrnBranchOption[];
  suppliers?: GrnSupplierOption[];
  supplierId?: string;
  supplierName: string;
  supplierCode: string;
  receiptTime: string;
  invoiceNo: string;
  createdBy: string;
  paymentTerm: PaymentTerm;
  paymentMethod: PaymentMethod;
  role: UserRole;
  employeeBranchId?: string;
  readOnly?: boolean;
  onBranchChange: (branchId: string) => void;
  onPoChange: (poCode: string) => void;
  onSupplierSelect?: (supplier: GrnSupplierOption) => void;
  onOpenCreateSupplier?: () => void;
  onReceiptTimeChange?: (val: string) => void;
  onInvoiceNoChange: (val: string) => void;
  onPaymentTermChange: (val: PaymentTerm) => void;
  onPaymentMethodChange: (val: PaymentMethod) => void;
}

const fieldCol: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  gap: 4,
  minWidth: 0,
};

const labelStyle: CSSProperties = {
  fontSize: 11,
  fontWeight: 600,
  color: '#64748b',
  whiteSpace: 'nowrap',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
};

const controlBase: CSSProperties = {
  width: '100%',
  height: 32,
  padding: '0 8px',
  borderRadius: 6,
  border: '1px solid #cbd5e1',
  fontSize: 12,
  boxSizing: 'border-box',
  outline: 'none',
  minWidth: 0,
};

const FieldCol: FC<{ label: string; span?: number; children: ReactNode }> = ({
  label,
  span = 1,
  children,
}) => (
  <div style={{ ...fieldCol, gridColumn: span > 1 ? `span ${span}` : undefined }}>
    <span style={labelStyle} title={label}>
      {label}
    </span>
    {children}
  </div>
);

export const isValidCreditPaymentTerm = (raw: string): boolean => {
  const trimmed = String(raw || '').trim();
  if (!/^\d+$/.test(trimmed)) return false;
  const num = Number(trimmed);
  return Number.isInteger(num) && num > 1;
};

export const GrnFormHeaderCard: FC<GrnFormHeaderCardProps> = ({
  grnNo,
  branchId: _branchId,
  poReference,
  availablePos: _availablePos = [],
  branches: _branches = [],
  suppliers = [],
  supplierId = '',
  supplierName,
  supplierCode: _supplierCode,
  receiptTime,
  invoiceNo,
  createdBy: _createdBy,
  paymentTerm,
  paymentMethod,
  role: _role,
  employeeBranchId: _employeeBranchId = '',
  readOnly = false,
  onBranchChange: _onBranchChange,
  onPoChange: _onPoChange,
  onSupplierSelect,
  onOpenCreateSupplier,
  onReceiptTimeChange,
  onInvoiceNoChange,
  onPaymentTermChange,
  onPaymentMethodChange,
}) => {
  const paymentTermInvalid =
    paymentMethod === 'Credit' && !isValidCreditPaymentTerm(paymentTerm);

  const readOnlyBox: CSSProperties = {
    ...controlBase,
    backgroundColor: '#f8fafc',
    color: '#0f172a',
    fontWeight: 600,
    display: 'flex',
    alignItems: 'center',
    overflow: 'hidden',
  };

  return (
    <div
      style={{
        padding: '12px 14px',
        border: '1px solid #e2e8f0',
        borderRadius: 8,
        backgroundColor: '#ffffff',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          fontSize: 12,
          fontWeight: 700,
          color: '#0f172a',
          marginBottom: 10,
        }}
      >
        Thông tin phiếu nhập hàng
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(6, minmax(0, 1fr))',
          gap: '10px 12px',
        }}
      >
        {/* Hàng 1 — 6 cột */}
        <FieldCol label="Mã phiếu nhập kho">
          <input
            type="text"
            value={grnNo}
            readOnly
            style={{
              ...controlBase,
              fontFamily: 'monospace',
              fontWeight: 700,
              color: '#0f766e',
              backgroundColor: '#f8fafc',
            }}
          />
        </FieldCol>

        <FieldCol label="Đơn mua hàng">
          <div
            style={{
              ...readOnlyBox,
              fontFamily: 'monospace',
              fontWeight: 700,
              color: poReference ? '#0284c7' : '#94a3b8',
            }}
            title="Đơn mua hàng gốc cố định theo đơn được chọn để nhập kho"
          >
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              {poReference || '—'}
            </span>
          </div>
        </FieldCol>

        <FieldCol label="Nhà cung cấp" span={2}>
          <GrnSupplierCombobox
            suppliers={suppliers}
            selectedId={supplierId}
            selectedName={supplierName}
            readOnly={readOnly}
            onSelect={(sup) => onSupplierSelect?.(sup)}
            onOpenCreateSupplier={onOpenCreateSupplier}
          />
        </FieldCol>

        <FieldCol label="Ngày / giờ nhập" span={2}>
          <GrnDateTimePicker
            value={receiptTime}
            onChange={(next) => onReceiptTimeChange?.(next)}
            disabled={readOnly}
          />
        </FieldCol>

        {/* Hàng 2 */}
        <FieldCol label="Hóa đơn đầu vào" span={2}>
          <input
            type="text"
            value={invoiceNo}
            onChange={(e) => onInvoiceNoChange(e.target.value)}
            disabled={readOnly}
            placeholder="VD: HD-998822"
            style={{
              ...controlBase,
              color: '#0f172a',
              backgroundColor: readOnly ? '#f8fafc' : '#ffffff',
            }}
          />
        </FieldCol>

        <FieldCol label="Hình thức thanh toán" span={2}>
          <select
            value={paymentMethod}
            onChange={(e) => onPaymentMethodChange(e.target.value as PaymentMethod)}
            disabled={readOnly}
            style={{
              ...controlBase,
              fontWeight: 500,
              backgroundColor: readOnly ? '#f8fafc' : '#ffffff',
              cursor: readOnly ? 'default' : 'pointer',
            }}
          >
            <option value="Credit">Công nợ</option>
            <option value="Cash">Tiền mặt</option>
            <option value="Bank">Chuyển khoản</option>
          </select>
        </FieldCol>

        {paymentMethod === 'Credit' && (
          <FieldCol label="Hạn thanh toán (ngày)" span={2}>
            <div style={{ position: 'relative' }}>
              <input
                type="number"
                min={2}
                step={1}
                inputMode="numeric"
                value={paymentTerm}
                onChange={(e) => onPaymentTermChange(e.target.value)}
                disabled={readOnly}
                placeholder="Nhập số ngày (> 1)"
                aria-invalid={paymentTermInvalid}
                style={{
                  ...controlBase,
                  paddingRight: 44,
                  fontWeight: 600,
                  color: '#0f172a',
                  borderColor: paymentTermInvalid ? '#dc2626' : '#cbd5e1',
                  backgroundColor: readOnly ? '#f8fafc' : '#ffffff',
                }}
              />
              <span
                style={{
                  position: 'absolute',
                  right: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                  fontSize: 11,
                  color: '#64748b',
                  pointerEvents: 'none',
                }}
              >
                ngày
              </span>
            </div>
            {paymentTermInvalid && (
              <span style={{ fontSize: 11, color: '#dc2626', fontWeight: 500 }}>
                Hạn thanh toán phải là số nguyên lớn hơn 1.
              </span>
            )}
          </FieldCol>
        )}
      </div>
    </div>
  );
};
