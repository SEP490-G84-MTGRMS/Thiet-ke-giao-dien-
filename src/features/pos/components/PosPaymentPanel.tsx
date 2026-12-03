import { useState, useEffect } from 'react';
import type { FC } from 'react';
import {
  Gift,
  AlertTriangle,
  BookOpen,
  User,
  QrCode,
  Ticket,
} from 'lucide-react';
import type { Customer } from '../types/pos.types';
import { useAuthStore } from '../../../stores/useAuthStore';
import { PosCustomerPicker } from './PosCustomerPicker';

interface Props {
  customer: Customer | null;
  onSelectCustomer: (cust: Customer | null) => void;
  onOpenAddCustomerModal: () => void;
  totalItemAmount: number;
  totalItemQuantity?: number;
  orderDiscountPercent: number;
  orderDiscountAmount?: number;
  couponCode: string;
  onCouponCodeChange: (code: string) => void;
  couponDiscountAmount?: number;
  onValidateCoupon?: () => void;
  isValidatingCoupon?: boolean;
  couponStatusText?: string;
  usePoints: boolean;
  onToggleUsePoints: (use: boolean) => void;
  pointsDeduction?: number;
  pointsToRedeem?: number;
  maxPointsCanUse?: number;
  maxRedemptionPercent?: number;
  onPointsToRedeemChange?: (points: number) => void;
  isCustomPointsBelowMin?: boolean;
  minPointsRequired?: number;
  isPointsBlockedByPromo?: boolean;
  isLoyaltyEnabled?: boolean;
  appliedPromotions?: string[];
  giftItems?: { productName: string; quantity: number; unitName?: string; equivalentValue?: number; reason?: string }[];
  paymentMethod: 'cash' | 'vietqr' | 'debt';
  onPaymentMethodChange: (method: 'cash' | 'vietqr' | 'debt') => void;
  cashTendered: number;
  onCashTenderedChange: (val: number) => void;
  onOpenVietQrModal: () => void;
  onSubmitCheckout: () => void;
  customerSearchList: Customer[];
  isCheckoutDisabled?: boolean;
  disabledReason?: string;
  disabledTooltip?: string;
}

const FIXED_CASH_DENOMINATIONS = [50_000, 100_000, 200_000, 500_000];

function buildQuickCashOptions(finalAmount: number): Array<{ key: string; label: string; value: number; disabled?: boolean }> {
  const exact = Number.isFinite(finalAmount) && finalAmount > 0 ? Math.round(finalAmount) : 0;
  return [
    { key: 'exact', label: 'Đủ tiền', value: exact, disabled: exact <= 0 },
    ...FIXED_CASH_DENOMINATIONS.map((value) => ({
      key: String(value),
      label: value.toLocaleString('vi-VN'),
      value,
    })),
  ];
}

function formatNowShort(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, '0');
  const mi = String(now.getMinutes()).padStart(2, '0');
  return `${dd}/${mm}/${yyyy}  ${hh}:${mi}`;
}

export const PosPaymentPanel: FC<Props> = ({
  customer,
  onSelectCustomer,
  onOpenAddCustomerModal,
  totalItemAmount,
  totalItemQuantity = 0,
  orderDiscountPercent,
  orderDiscountAmount: externalOrderDiscount,
  couponCode,
  onCouponCodeChange,
  couponDiscountAmount: externalCouponDiscount,
  onValidateCoupon,
  isValidatingCoupon,
  couponStatusText,
  usePoints,
  onToggleUsePoints,
  pointsDeduction: externalPointsDeduction,
  pointsToRedeem = 0,
  maxPointsCanUse: externalMaxPointsCanUse,
  maxRedemptionPercent: _maxRedemptionPercent = 50,
  onPointsToRedeemChange,
  isCustomPointsBelowMin = false,
  minPointsRequired = 20,
  isPointsBlockedByPromo = false,
  isLoyaltyEnabled = true,
  appliedPromotions = [],
  giftItems = [],
  paymentMethod,
  onPaymentMethodChange,
  cashTendered,
  onCashTenderedChange,
  onOpenVietQrModal,
  onSubmitCheckout,
  customerSearchList,
  isCheckoutDisabled = false,
  disabledReason,
  disabledTooltip,
}) => {
  const { user } = useAuthStore();
  const isStoreOwner = user?.role === 'STORE_OWNER' || user?.role === 'ADMIN';
  const cashierDisplayName = (user?.fullName || (isStoreOwner ? 'Chủ cửa hàng' : 'Thu ngân'))
    .replace(/\s*\([^)]*\)/g, '')
    .trim();

  const [clockText, setClockText] = useState(formatNowShort);
  const [showVoucherInput, setShowVoucherInput] = useState(Boolean(couponCode));

  useEffect(() => {
    const timer = setInterval(() => setClockText(formatNowShort()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isStoreOwner && paymentMethod === 'debt') {
      onPaymentMethodChange('cash');
    }
  }, [isStoreOwner, paymentMethod, onPaymentMethodChange]);

  const isWalkIn =
    !customer ||
    customer.code === 'KHACHLE' ||
    customer.name.trim().toLowerCase() === 'khách lẻ' ||
    customer.name.trim().toLowerCase() === 'khách hàng lẻ';

  const orderDiscountAmount =
    externalOrderDiscount !== undefined
      ? externalOrderDiscount
      : Math.round((totalItemAmount * orderDiscountPercent) / 100);
  const couponDiscountAmount =
    externalCouponDiscount !== undefined
      ? externalCouponDiscount
      : couponCode.trim().toUpperCase() === 'VIP10'
      ? 20000
      : 0;
  const totalDiscount = orderDiscountAmount + couponDiscountAmount;
  const subTotalBeforePoints = Math.max(0, totalItemAmount - totalDiscount);

  const pointsDeduction = isPointsBlockedByPromo
    ? 0
    : externalPointsDeduction !== undefined
    ? externalPointsDeduction
    : usePoints && customer
    ? Math.min(customer.loyaltyPoints * 1000, subTotalBeforePoints)
    : 0;

  const finalAmount = Math.max(0, subTotalBeforePoints - pointsDeduction);
  const changeAmount = Math.max(0, cashTendered - finalAmount);

  const quickCashOptions = buildQuickCashOptions(finalAmount);

  return (
    <div className="pos-kv-pay-panel">
      <div className="pos-kv-pay-scroll">
        {/* 1. Hàng trên cùng: Thu ngân & Thời gian */}
        <div className="pos-kv-pay-meta">
          <div className="pos-kv-pay-cashier">
            <User size={14} />
            <span>{cashierDisplayName}</span>
          </div>
          <span className="pos-kv-pay-clock">{clockText}</span>
        </div>

        {/* 2. Ô tìm khách hàng (F4) */}
        <PosCustomerPicker
          customer={customer}
          onSelectCustomer={onSelectCustomer}
          onOpenAddCustomerModal={onOpenAddCustomerModal}
          customerSearchList={customerSearchList}
          inputId="customer_search"
        />

        {/* 3. Bảng tổng hợp tiền phẳng, tối giản */}
        <div className="pos-kv-summary">
          <div className="pos-kv-sum-row">
            <span className="pos-kv-sum-label">
              Tổng tiền hàng
              {totalItemQuantity > 0 && (
                <span className="pos-kv-sum-qty">{totalItemQuantity}</span>
              )}
            </span>
            <span className="pos-kv-sum-val">{totalItemAmount.toLocaleString('vi-VN')}</span>
          </div>

          <div className="pos-kv-sum-row">
            <span className="pos-kv-sum-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span>Giảm giá</span>
              {onValidateCoupon && (
                <button
                  type="button"
                  className="pos-kv-voucher-toggle"
                  onClick={() => setShowVoucherInput((prev) => !prev)}
                  title="Nhập mã voucher"
                >
                  <Ticket size={12} />
                  <span>Voucher</span>
                </button>
              )}
            </span>
            <span
              className="pos-kv-sum-val pos-kv-sum-underline"
              style={{ color: totalDiscount > 0 ? '#dc2626' : '#0f172a' }}
            >
              {totalDiscount > 0 ? `-${totalDiscount.toLocaleString('vi-VN')}` : '0'}
            </span>
          </div>

          {/* Nhập mã voucher gọn gàng khi mở */}
          {(showVoucherInput || couponCode) && (
            <div className="pos-kv-voucher-row">
              <input
                type="text"
                value={couponCode}
                onChange={(e) => onCouponCodeChange(e.target.value)}
                placeholder="Nhập mã voucher..."
                className="pos-kv-voucher-input"
              />
              {onValidateCoupon && (
                <button
                  type="button"
                  className="pos-kv-voucher-apply"
                  onClick={onValidateCoupon}
                  disabled={!couponCode.trim() || isValidatingCoupon}
                >
                  {isValidatingCoupon ? '...' : 'Áp dụng'}
                </button>
              )}
            </div>
          )}
          {couponStatusText && (
            <div style={{ fontSize: 11.5, color: couponDiscountAmount > 0 ? '#16a34a' : '#dc2626', textAlign: 'right', marginTop: -4 }}>
              {couponStatusText}
            </div>
          )}

          {appliedPromotions && appliedPromotions.length > 0 && (
            <div className="pos-kv-promo-mini">
              {appliedPromotions.map((p, idx) => (
                <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                  <Gift size={12} style={{ flexShrink: 0 }} />
                  <span>{p}</span>
                </div>
              ))}
            </div>
          )}

          {giftItems && giftItems.length > 0 && (
            <div className="pos-kv-gift-box">
              <div style={{ fontSize: 12, fontWeight: 600, color: '#15803d', display: 'flex', alignItems: 'center', gap: 4 }}>
                <Gift size={12} /> Quà tặng kèm:
              </div>
              {giftItems.map((g, idx) => (
                <div key={idx} style={{ fontSize: 11.5, color: '#166534', display: 'flex', justifyContent: 'space-between' }}>
                  <span>{g.productName} (x{g.quantity}{g.unitName ? ` ${g.unitName}` : ''})</span>
                  <b>0 đ</b>
                </div>
              ))}
            </div>
          )}

          {/* Dùng điểm: chỉ hiển thị khi đã chọn khách thành viên */}
          {!isWalkIn && customer && isLoyaltyEnabled !== false && (
            <div className="pos-kv-sum-row">
              <label
                className="pos-kv-sum-label"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: isPointsBlockedByPromo ? 'not-allowed' : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={usePoints && !isPointsBlockedByPromo}
                  disabled={
                    customer.loyaltyPoints < minPointsRequired ||
                    (externalMaxPointsCanUse !== undefined && externalMaxPointsCanUse < minPointsRequired) ||
                    isPointsBlockedByPromo
                  }
                  onChange={(e) => onToggleUsePoints(e.target.checked)}
                />
                <span>
                  Dùng điểm
                  <span style={{ fontSize: 11.5, color: '#64748b', marginLeft: 4 }}>
                    ({externalMaxPointsCanUse ?? pointsToRedeem})
                  </span>
                </span>
              </label>
              <span className="pos-kv-sum-val" style={{ color: '#16a34a' }}>
                {pointsDeduction > 0 ? `-${pointsDeduction.toLocaleString('vi-VN')}` : '0'}
              </span>
            </div>
          )}

          {usePoints && !isPointsBlockedByPromo && isLoyaltyEnabled !== false && !isWalkIn && customer && onPointsToRedeemChange && (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, marginTop: -2 }}>
              <input
                type="number"
                aria-label="Số điểm muốn đổi"
                min={0}
                max={externalMaxPointsCanUse ?? pointsToRedeem}
                step={1}
                value={pointsToRedeem ?? 0}
                onChange={(e) => {
                  const raw = Math.floor(Number(e.target.value) || 0);
                  const cap = externalMaxPointsCanUse ?? pointsToRedeem;
                  onPointsToRedeemChange(Math.max(0, Math.min(raw, cap)));
                }}
                className="pos-kv-voucher-input"
                style={{ width: 80, textAlign: 'right', fontWeight: 700 }}
              />
              <button
                type="button"
                className="pos-kv-voucher-apply"
                onClick={() => onPointsToRedeemChange(externalMaxPointsCanUse ?? pointsToRedeem)}
              >
                Tối đa
              </button>
              {isCustomPointsBelowMin && (
                <span style={{ fontSize: 11, color: '#dc2626' }}>Min {minPointsRequired}</span>
              )}
            </div>
          )}

          {/* Khách cần trả */}
          <div className="pos-kv-sum-row pos-kv-sum-due">
            <span className="pos-kv-sum-due-label">Khách cần trả</span>
            <span className="pos-kv-sum-due-val">{finalAmount.toLocaleString('vi-VN')}</span>
          </div>

          {/* Khách thanh toán */}
          <div className="pos-kv-sum-row">
            <span className="pos-kv-sum-label" style={{ fontWeight: 600, color: '#0f172a' }}>
              Khách thanh toán
            </span>
            {paymentMethod === 'cash' ? (
              <input
                type="text"
                inputMode="numeric"
                value={cashTendered > 0 ? cashTendered.toLocaleString('vi-VN') : ''}
                placeholder={finalAmount > 0 ? finalAmount.toLocaleString('vi-VN') : '0'}
                onChange={(e) => {
                  const digits = e.target.value.replace(/\D/g, '');
                  onCashTenderedChange(digits ? Number(digits) : 0);
                }}
                className="pos-kv-pay-input"
              />
            ) : (
              <span className="pos-kv-sum-val pos-kv-sum-underline" style={{ fontWeight: 700 }}>
                {finalAmount.toLocaleString('vi-VN')}
              </span>
            )}
          </div>
        </div>

        {/* 4. Phương thức thanh toán 1 hàng ngang */}
        <div className="pos-kv-pay-methods">
          <label className="pos-kv-radio-label">
            <input
              type="radio"
              name="pay_method"
              checked={paymentMethod === 'cash'}
              onChange={() => onPaymentMethodChange('cash')}
            />
            <span>Tiền mặt</span>
          </label>
          <label className="pos-kv-radio-label">
            <input
              type="radio"
              name="pay_method"
              checked={paymentMethod === 'vietqr'}
              onChange={() => onPaymentMethodChange('vietqr')}
            />
            <span>Chuyển khoản</span>
          </label>
          {isStoreOwner && (
            <label className="pos-kv-radio-label">
              <input
                type="radio"
                name="pay_method"
                checked={paymentMethod === 'debt'}
                onChange={() => onPaymentMethodChange('debt')}
              />
              <span style={{ color: paymentMethod === 'debt' ? '#d97706' : undefined, fontWeight: paymentMethod === 'debt' ? 600 : 400 }}>
                Ghi nợ
              </span>
            </label>
          )}
        </div>

        {/* Chi tiết theo phương thức thanh toán */}
        {paymentMethod === 'cash' && (
          <div className="pos-kv-cash-box">
            <div className="pos-kv-quick-cash-grid">
              {quickCashOptions.map((opt) => {
                const isSelected = !opt.disabled && cashTendered === opt.value;
                return (
                  <button
                    key={opt.key}
                    type="button"
                    disabled={opt.disabled}
                    onClick={() => onCashTenderedChange(opt.value)}
                    className={`pos-kv-cash-chip ${isSelected ? 'active' : ''}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            {cashTendered > 0 && (
              <div className="pos-kv-change-row">
                <span>Tiền thừa trả khách</span>
                <b>{changeAmount.toLocaleString('vi-VN')} đ</b>
              </div>
            )}
          </div>
        )}

        {paymentMethod === 'vietqr' && (
          <div className="pos-kv-qr-box">
            <QrCode size={16} color="#0f766e" style={{ flexShrink: 0 }} />
            <span>VIETQR — Tự động tạo mã QR khớp số tiền khi bấm Thanh toán</span>
          </div>
        )}

        {isStoreOwner && paymentMethod === 'debt' && (
          <div className="pos-kv-debt-box">
            {!customer ? (
              <div style={{ color: '#b45309', display: 'flex', alignItems: 'center', gap: 6 }}>
                <AlertTriangle size={14} style={{ flexShrink: 0 }} />
                <span>Chọn khách hàng để ghi nợ.</span>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                <div style={{ fontWeight: 700, color: '#92400e', display: 'flex', alignItems: 'center', gap: 5 }}>
                  <BookOpen size={13} /> Sổ nợ: {customer.name}
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', color: '#475569' }}>
                  <span>Đang nợ ({customer.debtCount || 0} lần)</span>
                  <strong style={{ color: customer.currentDebt > 0 ? '#dc2626' : '#16a34a' }}>
                    {customer.currentDebt.toLocaleString('vi-VN')} đ
                  </strong>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: '1px dashed #fcd34d', paddingTop: 4, color: '#1e293b' }}>
                  <span>Nợ sau đơn</span>
                  <strong style={{ color: '#b45309' }}>
                    {(customer.currentDebt + finalAmount).toLocaleString('vi-VN')} đ
                  </strong>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Nút THANH TOÁN cố định đáy */}
      <button
        type="button"
        disabled={isCheckoutDisabled}
        className={`pos-kv-checkout-btn ${paymentMethod === 'debt' ? 'is-debt' : ''}`}
        title={disabledTooltip || disabledReason}
        onClick={() => {
          if (isCheckoutDisabled) return;
          if (paymentMethod === 'vietqr') {
            onOpenVietQrModal();
          } else {
            onSubmitCheckout();
          }
        }}
      >
        {isCheckoutDisabled && disabledReason
          ? disabledReason
          : paymentMethod === 'debt'
          ? 'GHI NỢ'
          : 'THANH TOÁN'}
      </button>
    </div>
  );
};
