import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { PosPaymentPanel } from '../components/PosPaymentPanel';
import { PosCartTable } from '../components/PosCartTable';
import type { CartItem, Customer } from '../types/pos.types';

vi.mock('../../../stores/useAuthStore', () => ({
  useAuthStore: () => ({
    user: {
      id: 'owner-1',
      fullName: 'Trần Minh Chủ Tiệm',
      role: 'STORE_OWNER',
    },
  }),
}));

const sampleCustomer: Customer = {
  id: 'cust-1',
  code: 'KH001',
  name: 'Nguyễn Văn Hưng',
  phone: '0901234567',
  loyaltyPoints: 0,
  membershipTier: 'Standard',
  debtCount: 0,
  totalDebtPurchased: 0,
  currentDebt: 0,
};

describe('PosPaymentPanel — Split Payment & Clean Debt Ledger', () => {
  it('opens 3-dots menu and activates split payment mode', () => {
    const onPaymentMethodChange = vi.fn();
    const onSplitPaymentChange = vi.fn();

    render(
      <PosPaymentPanel
        customer={sampleCustomer}
        onSelectCustomer={vi.fn()}
        onOpenAddCustomerModal={vi.fn()}
        totalItemAmount={150000}
        totalItemQuantity={2}
        orderDiscountPercent={0}
        couponCode=""
        onCouponCodeChange={vi.fn()}
        usePoints={false}
        onToggleUsePoints={vi.fn()}
        paymentMethod="cash"
        onPaymentMethodChange={onPaymentMethodChange}
        cashTendered={100000}
        onCashTenderedChange={vi.fn()}
        onSplitPaymentChange={onSplitPaymentChange}
        onOpenVietQrModal={vi.fn()}
        onSubmitCheckout={vi.fn()}
        customerSearchList={[sampleCustomer]}
      />
    );

    const moreBtn = screen.getByRole('button', { name: 'Tùy chọn thanh toán kết hợp' });
    fireEvent.click(moreBtn);
    const splitOption = screen.getByRole('menuitem', { name: /Thanh toán kết hợp/i });
    fireEvent.click(splitOption);

    expect(onPaymentMethodChange).toHaveBeenCalledWith('mixed');
    expect(onSplitPaymentChange).toHaveBeenCalledWith({
      cashAmount: 100000,
      bankAmount: 50000,
      debtAmount: 0,
    });
  });

  it('renders split payment allocation inputs and clean debt ledger when debt is used', () => {
    render(
      <PosPaymentPanel
        customer={sampleCustomer}
        onSelectCustomer={vi.fn()}
        onOpenAddCustomerModal={vi.fn()}
        totalItemAmount={122000}
        totalItemQuantity={1}
        orderDiscountPercent={0}
        couponCode=""
        onCouponCodeChange={vi.fn()}
        usePoints={false}
        onToggleUsePoints={vi.fn()}
        paymentMethod="mixed"
        onPaymentMethodChange={vi.fn()}
        cashTendered={0}
        onCashTenderedChange={vi.fn()}
        splitPayment={{ cashAmount: 100000, bankAmount: 0, debtAmount: 22000 }}
        onSplitPaymentChange={vi.fn()}
        onOpenVietQrModal={vi.fn()}
        onSubmitCheckout={vi.fn()}
        customerSearchList={[sampleCustomer]}
      />
    );

    expect(screen.getByLabelText('Số tiền mặt')).toHaveValue('100.000');
    expect(screen.getByLabelText('Số tiền ghi nợ')).toHaveValue('22.000');
    expect(screen.getByText('Đã đủ')).toBeInTheDocument();
    expect(screen.getByText('Nợ hiện tại')).toBeInTheDocument();
    expect(screen.getByText('Tổng nợ sau đơn')).toBeInTheDocument();
    expect(screen.getByText('22.000 đ')).toBeInTheDocument();
  });
});

describe('PosCartTable — Manual Item Batch Expiry Field', () => {
  it('shows expiry date input only when product hasBatches is enabled', () => {
    const manualItemNoBatch: CartItem = {
      id: 'manual-1',
      product: {
        id: 'manual-1',
        sku: 'SP001',
        barcode: 'SP001',
        name: 'Nước rửa chén',
        category: 'Khác',
        baseUnit: 'Chai',
        basePrice: 30000,
        costPrice: 20000,
        quantityOnHand: 10,
        hasBatches: false,
      },
      unit: 'Chai',
      quantity: 1,
      unitPrice: 30000,
      discountPerItem: 0,
      discountType: 'vnd',
      actualPrice: 30000,
      totalAmount: 30000,
    };

    const { rerender } = render(
      <PosCartTable
        cart={[manualItemNoBatch]}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onUpdateItemDiscount={vi.fn()}
        onOpenBelowCostWarning={vi.fn()}
        onUpdateManualItem={vi.fn()}
        orderNote=""
        onOrderNoteChange={vi.fn()}
      />
    );

    expect(screen.queryByLabelText('Hạn sử dụng')).not.toBeInTheDocument();

    const manualItemWithBatch: CartItem = {
      ...manualItemNoBatch,
      expiryDate: '2026-12-31',
      product: { ...manualItemNoBatch.product, hasBatches: true },
    };

    rerender(
      <PosCartTable
        cart={[manualItemWithBatch]}
        onUpdateQuantity={vi.fn()}
        onRemoveItem={vi.fn()}
        onUpdateItemDiscount={vi.fn()}
        onOpenBelowCostWarning={vi.fn()}
        onUpdateManualItem={vi.fn()}
        orderNote=""
        onOrderNoteChange={vi.fn()}
      />
    );

    expect(screen.getByLabelText('Hạn sử dụng')).toHaveValue('2026-12-31');
  });
});
