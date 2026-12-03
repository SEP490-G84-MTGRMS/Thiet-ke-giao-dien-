import { useState, useEffect, useRef, useMemo } from 'react';
import type { FC, FormEvent, CSSProperties } from 'react';
import {
  X,
  Banknote,
  Building2,
  AlertTriangle,
  CheckCircle2,
  Copy,
  Check,
  QrCode,
  Mail,
  Loader2,
} from 'lucide-react';
import type {
  SupplierSummary,
  RecordAPTransactionCommand,
  APPaymentMethod,
  APPaymentSourceType,
} from '../../types/supplier.types';
import { MoneyInput } from '../../../../components/common/MoneyInput';
import { formatMoney, numberToWordsVietnamese } from '../../../finance/utils/formatters';
import { cashbookService } from '../../../cashbook/services/cashbookService';
import type { CashAccount } from '../../../cashbook/types/cashbook.types';
import { getVietQrUrl, VIETNAM_BANKS } from '../../lib/vietQrHelper';

interface Props {
  isOpen: boolean;
  supplier: SupplierSummary;
  currentDebt: number;
  actorName: string;
  isSubmitting: boolean;
  onClose: () => void;
  onConfirm: (command: RecordAPTransactionCommand) => Promise<void>;
}

function generateIdempotencyKey(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `ap-pay-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function resolvePaymentSourceType(account: CashAccount): APPaymentSourceType {
  if (account.accountType === 'BANK') return 3;
  if (account.isSafeDeposit) return 2;
  return 1;
}

const fieldLabelStyle: CSSProperties = {
  display: 'block',
  fontSize: 12.5,
  fontWeight: 700,
  color: '#334155',
  marginBottom: 6,
};

const inputStyle: CSSProperties = {
  width: '100%',
  height: 40,
  padding: '0 12px',
  fontSize: 13,
  color: '#0f172a',
  background: '#ffffff',
  border: '1px solid #cbd5e1',
  borderRadius: 10,
  outline: 'none',
  boxSizing: 'border-box',
};

export const SupplierPayablePaymentModal: FC<Props> = ({
  isOpen,
  supplier,
  currentDebt,
  actorName,
  isSubmitting,
  onClose,
  onConfirm,
}) => {
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<APPaymentMethod>('BANK_TRANSFER');
  const [referenceNo, setReferenceNo] = useState<string>('');
  const [description, setDescription] = useState<string>('');
  const [errorMsg, setErrorMsg] = useState<string>('');
  const [copiedAccount, setCopiedAccount] = useState<boolean>(false);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [qrLoaded, setQrLoaded] = useState(false);
  const [customBankCode, setCustomBankCode] = useState('MB');
  const [customBankAccount, setCustomBankAccount] = useState('');

  // Giữ idempotencyKey ổn định cho cùng 1 lần nhập liệu để chống double-submit / retry trùng
  const idempotencyKeyRef = useRef<string>(generateIdempotencyKey());

  const supplierBankAccount =
    supplier.bankAccount ||
    (supplier as SupplierSummary & { bankAccountNumber?: string }).bankAccountNumber ||
    '';
  const supplierAccountHolder =
    supplier.accountHolder ||
    (supplier as SupplierSummary & { bankAccountHolder?: string }).bankAccountHolder ||
    '';

  useEffect(() => {
    if (!isOpen) return;
    setAmount(currentDebt > 0 ? Math.round(currentDebt) : 0);
    setPaymentMethod(supplierBankAccount ? 'BANK_TRANSFER' : 'CASH');
    setReferenceNo('');
    setDescription(`Thanh toán công nợ ${supplier.name}`);
    setErrorMsg('');
    setCopiedAccount(false);
    setSelectedAccountId('');
    setQrLoaded(false);
    setCustomBankCode('MB');
    setCustomBankAccount('');
    idempotencyKeyRef.current = generateIdempotencyKey();

    let mounted = true;
    setIsLoadingAccounts(true);
    cashbookService
      .getCashAccounts()
      .then((accounts) => {
        if (!mounted) return;
        setCashAccounts(accounts);
      })
      .catch(() => {
        if (!mounted) return;
        setCashAccounts([]);
        setErrorMsg('Không thể tải danh sách tài khoản quỹ.');
      })
      .finally(() => {
        if (mounted) setIsLoadingAccounts(false);
      });

    return () => {
      mounted = false;
    };
  }, [isOpen, supplier.id, supplier.name, supplierBankAccount, currentDebt]);

  const matchingAccounts = useMemo(
    () =>
      cashAccounts.filter((a) =>
        paymentMethod === 'CASH' ? a.accountType === 'CASH' : a.accountType === 'BANK'
      ),
    [cashAccounts, paymentMethod]
  );

  useEffect(() => {
    if (!isOpen || isLoadingAccounts) return;
    if (matchingAccounts.length === 0) {
      setSelectedAccountId('');
      return;
    }
    const stillValid = matchingAccounts.some((a) => a.id === selectedAccountId);
    if (!stillValid) {
      const sufficient =
        matchingAccounts.find((a) => a.currentBalance >= amount) || matchingAccounts[0];
      setSelectedAccountId(sufficient.id);
    }
  }, [isOpen, isLoadingAccounts, matchingAccounts, selectedAccountId, amount]);

  const effectiveBankName = supplierBankAccount ? supplier.bankName : customBankCode;
  const effectiveBankAccount = supplierBankAccount || customBankAccount.trim();

  const vietQrUrl = useMemo(() => {
    if (paymentMethod !== 'BANK_TRANSFER' || !effectiveBankAccount) return '';
    return getVietQrUrl({
      bankName: effectiveBankName,
      accountNo: effectiveBankAccount,
      accountHolder: supplierAccountHolder || supplier.name,
      amount: amount > 0 ? amount : undefined,
      description: description.trim() || `TT cong no ${supplier.code}`,
      template: 'compact2',
    });
  }, [
    paymentMethod,
    effectiveBankName,
    effectiveBankAccount,
    supplier.code,
    supplier.name,
    supplierAccountHolder,
    amount,
    description,
  ]);

  useEffect(() => {
    setQrLoaded(false);
  }, [vietQrUrl]);

  if (!isOpen) return null;

  const isOverpaying = amount > currentDebt;
  const remainingAfter = Math.max(0, currentDebt - amount);
  const selectedAccount =
    matchingAccounts.find((a) => a.id === selectedAccountId) || matchingAccounts[0] || null;
  const isInsufficientBalance =
    !isLoadingAccounts &&
    !!selectedAccount &&
    amount > 0 &&
    selectedAccount.currentBalance < amount;
  const showQrPanel = paymentMethod === 'BANK_TRANSFER';

  const handleQuickAmount = (ratio: number) => {
    setAmount(Math.round(currentDebt * ratio));
    setErrorMsg('');
  };

  const handleCopyAccount = () => {
    if (!effectiveBankAccount) return;
    navigator.clipboard?.writeText(effectiveBankAccount).catch(() => {});
    setCopiedAccount(true);
    setTimeout(() => setCopiedAccount(false), 1800);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (currentDebt <= 0) {
      setErrorMsg('Nhà cung cấp không còn dư nợ.');
      return;
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      setErrorMsg('Vui lòng nhập số tiền lớn hơn 0đ.');
      return;
    }
    if (isOverpaying) {
      setErrorMsg(`Số tiền không được vượt quá dư nợ hiện tại (${formatMoney(currentDebt)}).`);
      return;
    }
    if (referenceNo.trim().length > 100) {
      setErrorMsg('Mã tham chiếu tối đa 100 ký tự.');
      return;
    }
    if (description.trim().length > 500) {
      setErrorMsg('Nội dung tối đa 500 ký tự.');
      return;
    }
    if (!selectedAccount) {
      setErrorMsg(
        paymentMethod === 'BANK_TRANSFER'
          ? 'Chưa có tài khoản ngân hàng xuất chi.'
          : 'Chưa có quỹ tiền mặt xuất chi.'
      );
      return;
    }
    if (isInsufficientBalance) {
      setErrorMsg(
        `Số dư (${formatMoney(selectedAccount.currentBalance)}) không đủ chi ${formatMoney(amount)}.`
      );
      return;
    }

    setErrorMsg('');
    try {
      await onConfirm({
        supplierId: supplier.id,
        docType: 'PaymentVoucher',
        docNo: '',
        amount,
        direction: -1,
        paymentMethod,
        referenceNo: referenceNo.trim() || undefined,
        description: description.trim() || `Thanh toán công nợ ${supplier.name}`,
        createdByName: actorName || 'Chủ cửa hàng',
        idempotencyKey: idempotencyKeyRef.current,
        paymentSourceAccountId: selectedAccount.id,
        paymentSourceType: resolvePaymentSourceType(selectedAccount),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Không thể ghi nhận thanh toán.');
    }
  };

  const isSubmitDisabled =
    isSubmitting ||
    amount <= 0 ||
    isOverpaying ||
    currentDebt <= 0 ||
    isLoadingAccounts ||
    !selectedAccount ||
    isInsufficientBalance;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="ap-payment-modal-title"
      data-testid="supplier-ap-payment-modal"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9990,
        backgroundColor: 'rgba(15, 23, 42, 0.55)',
        backdropFilter: 'blur(2px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: 8,
          width: '100%',
          maxWidth: showQrPanel ? 820 : 520,
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 56px rgba(15, 23, 42, 0.28)',
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          transition: 'max-width 0.18s ease',
        }}
      >
        {/* Header tối giản */}
        <div
          style={{
            padding: '16px 22px',
            borderBottom: '1px solid #e2e8f0',
            background: '#f0fdf4',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0 }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                background: '#059669',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Banknote size={20} />
            </div>
            <div style={{ minWidth: 0 }}>
              <h3
                id="ap-payment-modal-title"
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 800,
                  color: '#064e3b',
                  lineHeight: 1.25,
                }}
              >
                Thanh toán công nợ
              </h3>
              <div
                style={{
                  fontSize: 12.5,
                  color: '#047857',
                  marginTop: 2,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {supplier.name}{' '}
                <span style={{ fontFamily: 'monospace', opacity: 0.85 }}>· {supplier.code}</span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Đóng"
            style={{
              width: 34,
              height: 34,
              borderRadius: 9,
              border: 'none',
              background: 'rgba(6, 78, 59, 0.08)',
              color: '#065f46',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isSubmitting ? 'not-allowed' : 'pointer',
              flexShrink: 0,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form */}
        <form
          onSubmit={handleSubmit}
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: 1,
            minHeight: 0,
            margin: 0,
          }}
        >
          <div
            style={{
              flex: 1,
              minHeight: 0,
              overflowY: 'auto',
              padding: '20px 22px',
            }}
          >
            {errorMsg && (
              <div
                role="alert"
                style={{
                  marginBottom: 14,
                  padding: '10px 12px',
                  borderRadius: 10,
                  background: '#fef2f2',
                  border: '1px solid #fecaca',
                  color: '#b91c1c',
                  fontSize: 12.5,
                  fontWeight: 600,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMsg}</span>
              </div>
            )}

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: showQrPanel ? 'minmax(0, 1fr) 268px' : 'minmax(0, 1fr)',
                gap: 20,
                alignItems: 'start',
              }}
            >
              {/* Cột trái: Form nhập liệu gọn */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                {/* Thanh tóm tắt dư nợ */}
                <div
                  style={{
                    padding: '12px 14px',
                    borderRadius: 12,
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>
                      Dư nợ hiện tại
                    </div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 800,
                        color: '#0f172a',
                        marginTop: 2,
                        fontVariantNumeric: 'tabular-nums',
                      }}
                    >
                      {formatMoney(currentDebt)}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>
                      Sau thanh toán
                    </div>
                    <div
                      style={{
                        fontSize: 15,
                        fontWeight: 800,
                        marginTop: 2,
                        fontVariantNumeric: 'tabular-nums',
                        color: remainingAfter === 0 && !isOverpaying ? '#059669' : '#334155',
                      }}
                    >
                      {formatMoney(remainingAfter)}
                    </div>
                  </div>
                </div>

                {/* Số tiền + Quick chips gọn cùng hàng */}
                <div data-testid="ap-payment-amount-wrap">
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      marginBottom: 6,
                    }}
                  >
                    <label style={{ ...fieldLabelStyle, marginBottom: 0 }}>
                      Số tiền thanh toán <span style={{ color: '#ef4444' }}>*</span>
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => handleQuickAmount(0.5)}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 7,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#334155',
                          fontSize: 11.5,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        50%
                      </button>
                      <button
                        type="button"
                        onClick={() => handleQuickAmount(1)}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 7,
                          border: '1px solid #a7f3d0',
                          background: '#ecfdf5',
                          color: '#047857',
                          fontSize: 11.5,
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        Trả hết
                      </button>
                    </div>
                  </div>

                  <MoneyInput
                    value={amount}
                    showWords={false}
                    onChange={(val) => {
                      setAmount(val);
                      setErrorMsg('');
                    }}
                    placeholder="0"
                  />

                  {amount > 0 && !isOverpaying && (
                    <div
                      style={{
                        marginTop: 5,
                        fontSize: 11.5,
                        color: '#64748b',
                        fontStyle: 'italic',
                      }}
                    >
                      {numberToWordsVietnamese(amount)}
                    </div>
                  )}

                  {isOverpaying && (
                    <div
                      role="alert"
                      style={{
                        marginTop: 6,
                        padding: '7px 10px',
                        borderRadius: 8,
                        background: '#fef2f2',
                        border: '1px solid #fecaca',
                        color: '#dc2626',
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                      <span>Không được vượt quá dư nợ hiện tại ({formatMoney(currentDebt)}).</span>
                    </div>
                  )}
                </div>

                {/* Phương thức thanh toán */}
                <div>
                  <label style={fieldLabelStyle}>Phương thức</label>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <button
                      type="button"
                      data-testid="btn-ap-method-bank"
                      onClick={() => setPaymentMethod('BANK_TRANSFER')}
                      style={{
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 10,
                        border:
                          paymentMethod === 'BANK_TRANSFER'
                            ? '1.5px solid #059669'
                            : '1px solid #cbd5e1',
                        background: paymentMethod === 'BANK_TRANSFER' ? '#ecfdf5' : '#ffffff',
                        color: paymentMethod === 'BANK_TRANSFER' ? '#065f46' : '#475569',
                        fontSize: 13,
                        fontWeight: paymentMethod === 'BANK_TRANSFER' ? 700 : 600,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <Building2 size={16} />
                      <span>Chuyển khoản</span>
                    </button>

                    <button
                      type="button"
                      data-testid="btn-ap-method-cash"
                      onClick={() => setPaymentMethod('CASH')}
                      style={{
                        height: 42,
                        padding: '0 12px',
                        borderRadius: 10,
                        border:
                          paymentMethod === 'CASH' ? '1.5px solid #059669' : '1px solid #cbd5e1',
                        background: paymentMethod === 'CASH' ? '#ecfdf5' : '#ffffff',
                        color: paymentMethod === 'CASH' ? '#065f46' : '#475569',
                        fontSize: 13,
                        fontWeight: paymentMethod === 'CASH' ? 700 : 600,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 8,
                        cursor: 'pointer',
                      }}
                    >
                      <Banknote size={16} />
                      <span>Tiền mặt</span>
                    </button>
                  </div>
                </div>

                {/* Nguồn chi */}
                <div data-testid="ap-payment-source-wrap">
                  <label htmlFor="ap-payment-source" style={fieldLabelStyle}>
                    Nguồn chi <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <select
                    id="ap-payment-source"
                    data-testid="select-ap-payment-source"
                    value={selectedAccountId}
                    onChange={(e) => {
                      setSelectedAccountId(e.target.value);
                      setErrorMsg('');
                    }}
                    disabled={isLoadingAccounts || matchingAccounts.length === 0}
                    style={{
                      ...inputStyle,
                      fontWeight: 600,
                      cursor: isLoadingAccounts ? 'wait' : 'pointer',
                    }}
                  >
                    {isLoadingAccounts && <option value="">Đang tải quỹ...</option>}
                    {!isLoadingAccounts && matchingAccounts.length === 0 && (
                      <option value="">
                        {paymentMethod === 'BANK_TRANSFER'
                          ? 'Chưa có tài khoản ngân hàng'
                          : 'Chưa có quỹ tiền mặt'}
                      </option>
                    )}
                    {!isLoadingAccounts &&
                      matchingAccounts.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.accountName}
                          {a.bankName ? ` · ${a.bankName}` : ''} — {formatMoney(a.currentBalance)}
                        </option>
                      ))}
                  </select>
                  {isInsufficientBalance && selectedAccount && (
                    <div
                      role="alert"
                      style={{
                        marginTop: 6,
                        padding: '7px 10px',
                        borderRadius: 8,
                        background: '#fffbeb',
                        border: '1px solid #fde68a',
                        color: '#b45309',
                        fontSize: 12,
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 6,
                      }}
                    >
                      <AlertTriangle size={13} style={{ flexShrink: 0 }} />
                      <span>
                        Số dư không đủ (thiếu {formatMoney(amount - selectedAccount.currentBalance)})
                      </span>
                    </div>
                  )}
                </div>

                {/* Mã giao dịch & Ghi chú */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                  <div>
                    <label htmlFor="ap-payment-ref" style={fieldLabelStyle}>
                      Mã giao dịch
                    </label>
                    <input
                      id="ap-payment-ref"
                      data-testid="input-ap-payment-ref"
                      type="text"
                      maxLength={100}
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      placeholder={paymentMethod === 'BANK_TRANSFER' ? 'VD: FT...' : 'VD: PC-001'}
                      style={inputStyle}
                    />
                  </div>

                  <div>
                    <label htmlFor="ap-payment-desc" style={fieldLabelStyle}>
                      Ghi chú
                    </label>
                    <input
                      id="ap-payment-desc"
                      data-testid="input-ap-payment-desc"
                      type="text"
                      maxLength={500}
                      value={description}
                      onChange={(e) => setDescription(e.target.value)}
                      placeholder="Nội dung thanh toán..."
                      style={inputStyle}
                    />
                  </div>
                </div>
              </div>

              {/* Cột phải: Thẻ mã VietQR khi chọn Chuyển khoản */}
              {showQrPanel && (
                <div
                  data-testid="ap-payment-vietqr-panel"
                  style={{
                    borderRadius: 14,
                    border: '1px solid #a7f3d0',
                    background: '#f0fdf4',
                    padding: 14,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      fontSize: 11.5,
                      fontWeight: 800,
                      color: '#047857',
                      textTransform: 'uppercase',
                      letterSpacing: '0.03em',
                      marginBottom: 10,
                    }}
                  >
                    <QrCode size={14} />
                    <span>Quét VietQR thanh toán</span>
                  </div>

                  {!supplierBankAccount && (
                    <div
                      style={{
                        width: '100%',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        marginBottom: 10,
                      }}
                    >
                      <select
                        value={customBankCode}
                        onChange={(e) => setCustomBankCode(e.target.value)}
                        style={{
                          width: '100%',
                          height: 34,
                          padding: '0 8px',
                          fontSize: 12,
                          fontWeight: 600,
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          outline: 'none',
                        }}
                      >
                        {VIETNAM_BANKS.map((b) => (
                          <option key={b.code} value={b.code}>
                            {b.shortName} ({b.code})
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={customBankAccount}
                        onChange={(e) => setCustomBankAccount(e.target.value)}
                        placeholder="Nhập STK nhận của NCC..."
                        style={{
                          width: '100%',
                          height: 34,
                          padding: '0 10px',
                          fontSize: 12.5,
                          fontFamily: 'monospace',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          background: '#ffffff',
                          color: '#0f172a',
                          outline: 'none',
                          boxSizing: 'border-box',
                        }}
                      />
                    </div>
                  )}

                  {vietQrUrl ? (
                    <>
                      <div
                        style={{
                          width: '100%',
                          background: '#ffffff',
                          borderRadius: 12,
                          border: '1px solid #e2e8f0',
                          padding: 8,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: 220,
                          position: 'relative',
                          boxSizing: 'border-box',
                        }}
                      >
                        {!qrLoaded && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              flexDirection: 'column',
                              alignItems: 'center',
                              justifyContent: 'center',
                              gap: 6,
                              color: '#64748b',
                              fontSize: 12,
                            }}
                          >
                            <Loader2 size={18} className="animate-spin" color="#059669" />
                            <span>Đang tạo QR...</span>
                          </div>
                        )}
                        <img
                          src={vietQrUrl}
                          alt={`VietQR ${supplier.name}`}
                          onLoad={() => setQrLoaded(true)}
                          style={{
                            width: '100%',
                            maxWidth: 220,
                            borderRadius: 8,
                            opacity: qrLoaded ? 1 : 0,
                            transition: 'opacity 0.2s ease',
                          }}
                        />
                      </div>

                      <div
                        style={{
                          width: '100%',
                          marginTop: 10,
                          background: '#ffffff',
                          borderRadius: 10,
                          border: '1px solid #e2e8f0',
                          padding: '8px 10px',
                          textAlign: 'left',
                          boxSizing: 'border-box',
                        }}
                      >
                        <div style={{ fontSize: 11, color: '#64748b' }}>
                          {supplierBankAccount
                            ? supplier.bankName || 'Ngân hàng'
                            : VIETNAM_BANKS.find((b) => b.code === customBankCode)?.shortName ||
                              customBankCode}
                        </div>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                            marginTop: 2,
                          }}
                        >
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: 13,
                              fontWeight: 800,
                              color: '#0f172a',
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                            }}
                          >
                            {effectiveBankAccount}
                          </span>
                          <button
                            type="button"
                            onClick={handleCopyAccount}
                            style={{
                              padding: '3px 7px',
                              borderRadius: 6,
                              border: '1px solid #cbd5e1',
                              background: '#f8fafc',
                              color: '#334155',
                              fontSize: 11,
                              fontWeight: 600,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 4,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            {copiedAccount ? (
                              <Check size={11} color="#059669" />
                            ) : (
                              <Copy size={11} />
                            )}
                            <span>{copiedAccount ? 'Đã chép' : 'Chép'}</span>
                          </button>
                        </div>
                        <div
                          style={{
                            fontSize: 11,
                            fontWeight: 700,
                            color: '#475569',
                            textTransform: 'uppercase',
                            marginTop: 3,
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                          }}
                        >
                          {supplierAccountHolder || supplier.name}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div
                      style={{
                        width: '100%',
                        background: '#ffffff',
                        borderRadius: 12,
                        border: '1px dashed #cbd5e1',
                        padding: '34px 14px',
                        fontSize: 12,
                        color: '#64748b',
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        gap: 8,
                        boxSizing: 'border-box',
                      }}
                    >
                      <QrCode size={32} color="#cbd5e1" />
                      <span>
                        {supplierBankAccount
                          ? `Không nhận diện được ngân hàng "${supplier.bankName || '—'}"`
                          : 'Nhập STK nhận phía trên để tạo mã VietQR'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Footer */}
          <div
            style={{
              padding: '14px 22px',
              borderTop: '1px solid #e2e8f0',
              background: '#f8fafc',
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
              flexShrink: 0,
            }}
          >
            <div
              style={{
                fontSize: 12,
                color: '#64748b',
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minWidth: 0,
              }}
            >
              {supplier.email && (
                <>
                  <Mail size={14} color="#059669" style={{ flexShrink: 0 }} />
                  <span
                    style={{
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    Gửi xác nhận tới {supplier.email}
                  </span>
                </>
              )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginLeft: 'auto' }}>
              <button
                type="button"
                onClick={onClose}
                disabled={isSubmitting}
                className="admin-btn admin-btn-secondary"
                style={{ height: 38, padding: '0 16px', borderRadius: 9 }}
              >
                Hủy
              </button>
              <button
                type="submit"
                data-testid="btn-ap-payment-submit"
                disabled={isSubmitDisabled}
                className="admin-btn admin-btn-primary"
                style={{
                  height: 38,
                  padding: '0 18px',
                  borderRadius: 9,
                  gap: 6,
                  backgroundColor: '#059669',
                  borderColor: '#059669',
                  opacity: isSubmitDisabled ? 0.55 : 1,
                  cursor: isSubmitDisabled ? 'not-allowed' : 'pointer',
                }}
              >
                <CheckCircle2 size={15} />
                <span>{isSubmitting ? 'Đang xử lý...' : 'Xác nhận thanh toán'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
