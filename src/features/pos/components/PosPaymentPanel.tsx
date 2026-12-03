import { useState, useEffect, useRef } from 'react';
import type { FC } from 'react';
import {
  Gift,
  User,
  QrCode,
  Ticket,
  MoreVertical,
  Split,
  RotateCcw,
} from 'lucide-react';
import type { Customer, PaymentMethod, SplitPaymentState } from '../types/pos.types';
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
  paymentMethod: PaymentMethod;
  onPaymentMethodChange: (method: PaymentMethod) => void;
  cashTendered: number;
  onCashTenderedChange: (val: number) => void;
  splitPayment?: SplitPaymentState;
  onSplitPaymentChange?: (next: SplitPaymentState) => void;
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
  splitPayment,
  onSplitPaymentChange,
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
  const [isMoreMenuOpen, setIsMoreMenuOpen] = useState(false);
  const moreMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setClockText(formatNowShort()), 30_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!isMoreMenuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(e.target as Node)) {
        setIsMoreMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isMoreMenuOpen]);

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

  const splitCash = Math.max(0, splitPayment?.cashAmount ?? 0);
  const splitBank = Math.max(0, splitPayment?.bankAmount ?? 0);
  const splitDebt = isStoreOwner ? Math.max(0, splitPayment?.debtAmount ?? 0) : 0;
  const splitAllocatedTotal = splitCash + splitBank + splitDebt;
  const splitRemaining = Math.max(0, finalAmount - splitAllocatedTotal);
  const splitNonCashTotal = splitBank + splitDebt;
  const splitNonCashExceeds = splitNonCashTotal > finalAmount;
  const splitCashChange =
    !splitNonCashExceeds && splitCash > 0 ? Math.max(0, splitAllocatedTotal - finalAmount) : 0;

  const updateSplit = (patch: Partial<SplitPaymentState>) => {
    onSplitPaymentChange?.({
      cashAmount: patch.cashAmount !== undefined ? Math.max(0, patch.cashAmount) : splitCash,
      bankAmount: patch.bankAmount !== undefined ? Math.max(0, patch.bankAmount) : splitBank,
      debtAmount: isStoreOwner
        ? patch.debtAmount !== undefined
          ? Math.max(0, patch.debtAmount)
          : splitDebt
        : 0,
    });
  };

  const handleActivateSplitPayment = () => {
    setIsMoreMenuOpen(false);
    if (paymentMethod !== 'mixed') {
      if (paymentMethod === 'cash' && cashTendered > 0 && cashTendered < finalAmount) {
        onSplitPaymentChange?.({
          cashAmount: cashTendered,
          bankAmount: Math.max(0, finalAmount - cashTendered),
          debtAmount: 0,
        });
      } else if (!splitPayment || splitAllocatedTotal === 0) {
        onSplitPaymentChange?.({ cashAmount: 0, bankAmount: 0, debtAmount: 0 });
      }
      onPaymentMethodChange('mixed');
    }
  };

  const focusCustomerInput = () => {
    const el = document.getElementById('customer_search') as HTMLInputElement | null;
    el?.focus();
  };

  const renderCustomerDebtLedger = (debtAddAmount: number) => {
    if (!customer || isWalkIn) {
      return (
        <div className="pos-kv-debt-empty">
          <span>Chưa chọn khách hàng để ghi nợ</span>
          <button type="button" className="pos-kv-debt-pick-btn" onClick={focusCustomerInput}>
            Chọn khách (F4)
          </button>
        </div>
      );
    }

    const currentDebt = Math.max(0, customer.currentDebt || 0);
    const nextDebt = currentDebt + Math.max(0, debtAddAmount);
    const debtCount = customer.debtCount || 0;

    return (
      <div className="pos-kv-debt-ledger">
        <div className="pos-kv-debt-ledger-head">
          <span className="pos-kv-debt-ledger-name">{customer.name}</span>
          <span className="pos-kv-debt-ledger-meta">
            {debtCount > 0 ? `${debtCount} đơn nợ` : 'Chưa phát sinh nợ'}
          </span>
        </div>
        <div className="pos-kv-debt-ledger-rows">
          <div className="pos-kv-debt-ledger-row">
            <span>Nợ hiện tại</span>
            <span className={`pos-kv-debt-val ${currentDebt > 0 ? 'has-debt' : ''}`}>
              {currentDebt.toLocaleString('vi-VN')} đ
            </span>
          </div>
          <div className="pos-kv-debt-ledger-row">
            <span>Ghi nợ đơn này</span>
            <span className="pos-kv-debt-val">+{debtAddAmount.toLocaleString('vi-VN')} đ</span>
          </div>
          <div className="pos-kv-debt-ledger-total">
            <span>Tổng nợ sau đơn</span>
            <strong>{nextDebt.toLocaleString('vi-VN')} đ</strong>
          </div>
        </div>
      </div>
    );
  };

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
            ) : paymentMethod === 'mixed' ? (
              <span className="pos-kv-sum-val pos-kv-sum-underline" style={{ fontWeight: 700 }}>
                {splitAllocatedTotal.toLocaleString('vi-VN')}
              </span>
            ) : (
              <span className="pos-kv-sum-val pos-kv-sum-underline" style={{ fontWeight: 700 }}>
                {finalAmount.toLocaleString('vi-VN')}
              </span>
            )}
          </div>
        </div>

        {/* 4. Phương thức thanh toán 1 hàng ngang + Nút 3 chấm dọc cho Thanh toán kết hợp */}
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
              <span style={{ fontWeight: paymentMethod === 'debt' ? 600 : 400 }}>
                Ghi nợ
              </span>
            </label>
          )}

          <div className="pos-kv-pay-more-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className={`pos-kv-pay-more-btn ${paymentMethod === 'mixed' || isMoreMenuOpen ? 'active' : ''}`}
              onClick={() => setIsMoreMenuOpen((prev) => !prev)}
              title="Thanh toán kết hợp (nhiều phương thức)"
              aria-label="Tùy chọn thanh toán kết hợp"
              aria-expanded={isMoreMenuOpen}
            >
              <MoreVertical size={16} />
            </button>

            {isMoreMenuOpen && (
              <div className="pos-kv-pay-more-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  className={`pos-kv-pay-more-item ${paymentMethod === 'mixed' ? 'is-selected' : ''}`}
                  onClick={handleActivateSplitPayment}
                >
                  <Split size={14} />
                  <div>
                    <div className="pos-kv-pay-more-title">Thanh toán kết hợp</div>
                    <div className="pos-kv-pay-more-desc">
                      {isStoreOwner
                        ? 'Chia tiền mặt, chuyển khoản, ghi nợ'
                        : 'Chia tiền mặt và chuyển khoản'}
                    </div>
                  </div>
                </button>
                {paymentMethod === 'mixed' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="pos-kv-pay-more-item"
                    onClick={() => {
                      setIsMoreMenuOpen(false);
                      onPaymentMethodChange('cash');
                    }}
                  >
                    <RotateCcw size={14} />
                    <div>
                      <div className="pos-kv-pay-more-title">Quay lại 1 phương thức</div>
                    </div>
                  </button>
                )}
              </div>
            )}
          </div>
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

        {isStoreOwner && paymentMethod === 'debt' && renderCustomerDebtLedger(finalAmount)}

        {paymentMethod === 'mixed' && (
          <div className="pos-kv-split-box">
            <div className="pos-kv-split-header">
              <span>Thanh toán kết hợp</span>
              <button
                type="button"
                className="pos-kv-split-reset"
                onClick={() => onPaymentMethodChange('cash')}
              >
                Đóng
              </button>
            </div>

            <div className="pos-kv-split-rows">
              {/* Tiền mặt */}
              <div className="pos-kv-split-row">
                <span className="pos-kv-split-label">Tiền mặt</span>
                <div className="pos-kv-split-input-wrap">
                  {splitRemaining > 0 && (
                    <button
                      type="button"
                      className="pos-kv-split-fill-btn"
                      onClick={() => updateSplit({ cashAmount: splitCash + splitRemaining })}
                      title="Điền phần còn thiếu vào tiền mặt"
                    >
                      Còn lại
                    </button>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    value={splitCash > 0 ? splitCash.toLocaleString('vi-VN') : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      updateSplit({ cashAmount: digits ? Number(digits) : 0 });
                    }}
                    className="pos-kv-split-input"
                    aria-label="Số tiền mặt"
                  />
                </div>
              </div>

              {/* Chuyển khoản */}
              <div className="pos-kv-split-row">
                <span className="pos-kv-split-label">Chuyển khoản</span>
                <div className="pos-kv-split-input-wrap">
                  {splitRemaining > 0 && (
                    <button
                      type="button"
                      className="pos-kv-split-fill-btn"
                      onClick={() => updateSplit({ bankAmount: splitBank + splitRemaining })}
                      title="Điền phần còn thiếu vào chuyển khoản"
                    >
                      Còn lại
                    </button>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    value={splitBank > 0 ? splitBank.toLocaleString('vi-VN') : ''}
                    placeholder="0"
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      updateSplit({ bankAmount: digits ? Number(digits) : 0 });
                    }}
                    className="pos-kv-split-input"
                    aria-label="Số tiền chuyển khoản"
                  />
                </div>
              </div>

              {/* Ghi nợ (Chủ cửa hàng) */}
              {isStoreOwner && (
                <div className="pos-kv-split-row">
                  <span className="pos-kv-split-label">Ghi nợ</span>
                  <div className="pos-kv-split-input-wrap">
                    {!customer || isWalkIn ? (
                      <button
                        type="button"
                        className="pos-kv-debt-pick-btn"
                        onClick={focusCustomerInput}
                      >
                        Chọn khách
                      </button>
                    ) : (
                      splitRemaining > 0 && (
                        <button
                          type="button"
                          className="pos-kv-split-fill-btn"
                          onClick={() => updateSplit({ debtAmount: splitDebt + splitRemaining })}
                          title="Điền phần còn thiếu vào ghi nợ"
                        >
                          Còn lại
                        </button>
                      )
                    )}
                    <input
                      type="text"
                      inputMode="numeric"
                      disabled={!customer || isWalkIn}
                      value={splitDebt > 0 ? splitDebt.toLocaleString('vi-VN') : ''}
                      placeholder="0"
                      onChange={(e) => {
                        const digits = e.target.value.replace(/\D/g, '');
                        updateSplit({ debtAmount: digits ? Number(digits) : 0 });
                      }}
                      className="pos-kv-split-input"
                      aria-label="Số tiền ghi nợ"
                    />
                  </div>
                </div>
              )}
            </div>

            <div className="pos-kv-split-footer">
              {splitNonCashExceeds ? (
                <>
                  <span style={{ color: '#dc2626' }}>Chuyển khoản + Ghi nợ vượt quá cần trả</span>
                  <strong style={{ color: '#dc2626' }}>
                    +{(splitNonCashTotal - finalAmount).toLocaleString('vi-VN')} đ
                  </strong>
                </>
              ) : splitRemaining > 0 ? (
                <>
                  <span>Còn thiếu</span>
                  <strong style={{ color: '#dc2626' }}>
                    {splitRemaining.toLocaleString('vi-VN')} đ
                  </strong>
                </>
              ) : splitCashChange > 0 ? (
                <>
                  <span>Tiền thừa trả khách</span>
                  <strong style={{ color: '#15803d' }}>
                    {splitCashChange.toLocaleString('vi-VN')} đ
                  </strong>
                </>
              ) : (
                <>
                  <span>Trạng thái phân bổ</span>
                  <strong style={{ color: '#0d7c66' }}>
                    {finalAmount > 0 ? 'Đã đủ' : '0 đ'}
                  </strong>
                </>
              )}
            </div>

            {splitBank > 0 && (
              <div className="pos-kv-split-qr-hint">
                <QrCode size={13} color="#0f766e" style={{ flexShrink: 0 }} />
                <span>Sẽ tạo mã VietQR cho phần chuyển khoản {splitBank.toLocaleString('vi-VN')} đ</span>
              </div>
            )}

            {isStoreOwner && splitDebt > 0 && renderCustomerDebtLedger(splitDebt)}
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
          : paymentMethod === 'mixed' && splitBank > 0
          ? 'THANH TOÁN & TẠO QR'
          : 'THANH TOÁN'}
      </button>
    </div>
  );
};
