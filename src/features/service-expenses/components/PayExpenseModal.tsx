import { cashbookService } from '../../cashbook/services/cashbookService';
import type { CashAccount } from '../../cashbook/types/cashbook.types';
import { type FC, useState, useEffect } from 'react';
import { CloseIcon, TrendingUpIcon, AlertTriangleIcon } from '../../admin/components';
import {
  EXPENSE_CATEGORY_LABELS,
  type PayExpenseRequest,
  type ServiceExpenseDto,
} from '../types/expense.types';

interface PayExpenseModalProps {
  item: ServiceExpenseDto | null;
  isOpen: boolean;
  onClose: () => void;
  onSubmit: (expenseId: string, data: PayExpenseRequest) => Promise<void>;
  isSubmitting?: boolean;
}

const formatCurrency = (val?: number): string => {
  if (typeof val !== 'number') return '0 ₫';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(val);
};

export const PayExpenseModal: FC<PayExpenseModalProps> = ({
  item,
  isOpen,
  onClose,
  onSubmit,
  isSubmitting = false,
}) => {
  const [paymentMethod, setPaymentMethod] = useState<'Cash' | 'BankTransfer'>('Cash');
  const createCashBookEntry = true;
  const [paymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [note, setNote] = useState('');
  const [approvalReason, setApprovalReason] = useState('');
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    let isMounted = true;
    setErrorMessage(null);
    setApprovalReason('');
    setPaymentMethod(
      (item?.amount ?? 0) >= 5_000_000 && item?.isTaxDeductible !== false ? 'BankTransfer' : 'Cash'
    );
    setIsLoadingAccounts(true);
    cashbookService
      .getCashAccounts()
      .then((accounts) => {
        if (!isMounted) return;
        setCashAccounts(accounts);
      })
      .catch(() => {
        if (!isMounted) return;
        setCashAccounts([]);
        setErrorMessage('Không thể tải danh sách tài khoản quỹ. Vui lòng thử lại.');
      })
      .finally(() => {
        if (isMounted) setIsLoadingAccounts(false);
      });
    return () => {
      isMounted = false;
    };
  }, [isOpen, item?.amount, item?.isTaxDeductible]);

  const matchingAccounts = cashAccounts.filter((a) =>
    paymentMethod === 'Cash' ? a.accountType === 'CASH' : a.accountType === 'BANK'
  );

  useEffect(() => {
    if (!isOpen || isLoadingAccounts) return;
    if (matchingAccounts.length === 0) {
      setSelectedAccountId('');
      return;
    }
    const currentStillValid = matchingAccounts.some((a) => a.id === selectedAccountId);
    if (!currentStillValid) {
      const sameBranch = item?.branchId
        ? matchingAccounts.find((a) => a.branchId === item.branchId && a.currentBalance >= (item.amount || 0)) ||
          matchingAccounts.find((a) => a.branchId === item.branchId)
        : undefined;
      const sufficient = matchingAccounts.find((a) => a.currentBalance >= (item?.amount || 0));
      setSelectedAccountId((sameBranch || sufficient || matchingAccounts[0]).id);
    }
  }, [isOpen, isLoadingAccounts, paymentMethod, cashAccounts, item?.branchId, item?.amount, selectedAccountId]);

  if (!isOpen || !item) return null;

  const selectedAccount =
    matchingAccounts.find((a) => a.id === selectedAccountId) ||
    (matchingAccounts.length > 0 ? matchingAccounts[0] : null);

  const isInsufficientBalance =
    !isLoadingAccounts && (item?.amount || 0) > (selectedAccount?.currentBalance || 0);
  const isApprovalReasonMissing = Boolean(
    item?.isFlaggedAsSuspiciousSplit && !approvalReason.trim()
  );
  const isCashOver5MTaxRisk =
    paymentMethod === 'Cash' && (item?.amount || 0) >= 5_000_000 && Boolean(item?.isTaxDeductible);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (isApprovalReasonMissing) {
      setErrorMessage('Bắt buộc nhập lý do giải trình phê duyệt trước khi xuất quỹ.');
      return;
    }

    if (isInsufficientBalance) {
      setErrorMessage(
        `Số tiền chi (${formatCurrency(item.amount)}) vượt quá số dư khả dụng (${formatCurrency(selectedAccount?.currentBalance || 0)}).`
      );
      return;
    }

    try {
      setErrorMessage(null);
      await onSubmit(item.expenseId, {
        paymentMethod,
        paidFromAccountId: selectedAccountId || undefined,
        createCashBookEntry,
        paymentDate,
        note: note.trim() || undefined,
        approvalNote: item.isFlaggedAsSuspiciousSplit ? approvalReason.trim() : (note.trim() || undefined),
        currentStatus: item.approvalStatus,
      });
      onClose();
    } catch (err: unknown) {
      const errObj = err as { response?: { data?: { message?: string } }; message?: string };
      const serverMsg =
        errObj?.response?.data?.message ||
        errObj?.message ||
        'Không thể thực hiện xuất quỹ chi trả. Vui lòng kiểm tra lại.';
      setErrorMessage(serverMsg);
    }
  };

  return (
    <div className="expense-modal-backdrop" onClick={onClose}>
      <div
        className="expense-modal-dialog"
        style={{ maxWidth: '620px' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="expense-modal-header">
          <div className="expense-modal-title">
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: '10px',
                background: '#F0FDFA',
                border: '1px solid #CCFBF1',
                color: '#0F766E',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <TrendingUpIcon size={16} color="#0F766E" />
            </div>
            <h3>Xác nhận thanh toán chi phí</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="modal-close-btn"
            title="Đóng cửa sổ"
          >
            <CloseIcon size={16} color="currentColor" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="expense-modal-body">
            <div
              style={{
                padding: '12px 16px',
                background: '#F8FAFC',
                borderRadius: '10px',
                border: '1px solid #E2E8F0',
                display: 'grid',
                gridTemplateColumns: '1fr auto',
                alignItems: 'center',
                gap: '8px 16px',
              }}
            >
              <div>
                <div style={{ fontSize: '0.78rem', color: '#64748B' }}>
                  {item.voucherCode || item.expenseId} • {EXPENSE_CATEGORY_LABELS[item.category] || item.category}
                </div>
                <div style={{ fontSize: '0.92rem', fontWeight: 700, color: '#0F172A', marginTop: 2 }}>
                  {item.vendorName}
                </div>
              </div>
              <div style={{ textAlign: 'right' }}>
                <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Số tiền xuất chi</div>
                <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#0F766E' }}>
                  {formatCurrency(item.amount)}
                </div>
              </div>
            </div>

            {item.isFlaggedAsSuspiciousSplit && (
              <div
                style={{
                  padding: '10px 14px',
                  background: '#FFF7ED',
                  borderRadius: '8px',
                  border: '1px solid #FED7AA',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                  color: '#9A3412',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                }}
              >
                <div style={{ flexShrink: 0, marginTop: '2px' }}>
                  <AlertTriangleIcon size={15} color="#EA580C" />
                </div>
                <div>
                  <strong>Cảnh báo nghi vấn Anti-Splitting:</strong>{' '}
                  {item.suspiciousReason || 'Phát hiện dấu hiệu chia nhỏ hóa đơn.'} Vui lòng nhập lý do giải trình bên dưới.
                </div>
              </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
              <div className="form-group">
                <label className="form-label">
                  Phương thức thanh toán <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('Cash')}
                    style={{
                      height: '38px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: paymentMethod === 'Cash' ? '1.5px solid #0F766E' : '1px solid #CBD5E1',
                      background: paymentMethod === 'Cash' ? '#F0FDFA' : '#FFFFFF',
                      color: paymentMethod === 'Cash' ? '#0F766E' : '#475569',
                    }}
                  >
                    Tiền mặt
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('BankTransfer')}
                    style={{
                      height: '38px',
                      borderRadius: '8px',
                      fontSize: '0.82rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: paymentMethod === 'BankTransfer' ? '1.5px solid #0F766E' : '1px solid #CBD5E1',
                      background: paymentMethod === 'BankTransfer' ? '#F0FDFA' : '#FFFFFF',
                      color: paymentMethod === 'BankTransfer' ? '#0F766E' : '#475569',
                    }}
                  >
                    Chuyển khoản NH
                  </button>
                </div>
              </div>

              <div className="form-group">
                <label className="form-label">Thời điểm ghi sổ chi</label>
                <div
                  className="form-input"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    background: '#F8FAFC',
                    color: '#475569',
                    fontSize: '0.82rem',
                  }}
                >
                  Tự động ghi nhận theo thời gian thực khi bấm Chi tiền
                </div>
              </div>
            </div>

            {isCashOver5MTaxRisk && (
              <div
                role="alert"
                style={{
                  padding: '8px 12px',
                  background: '#FEF2F2',
                  borderRadius: '8px',
                  border: '1px solid #FCA5A5',
                  color: '#991B1B',
                  fontSize: '0.78rem',
                  lineHeight: 1.45,
                }}
              >
                Khoản chi <strong>{formatCurrency(item.amount)}</strong> (≥ 5.000.000 đ) trả bằng Tiền mặt sẽ tự động chuyển sang <strong>Loại trừ thuế</strong> (Điều 6 NĐ 68/2026). Chọn <strong>Chuyển khoản NH</strong> để giữ quyền khấu trừ.
              </div>
            )}

            <div className="form-group">
              <label className="form-label">
                Tài khoản nguồn chi tiền <span style={{ color: '#ef4444' }}>*</span>
              </label>
              {isLoadingAccounts ? (
                <div className="form-input" style={{ display: 'flex', alignItems: 'center', color: '#64748B' }}>
                  Đang tải danh sách tài khoản quỹ...
                </div>
              ) : matchingAccounts.length === 0 ? (
                <div className="form-input" style={{ display: 'flex', alignItems: 'center', color: '#DC2626' }}>
                  Không có tài khoản quỹ khả dụng
                </div>
              ) : (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 8 }}>
                  {matchingAccounts.map((acc) => {
                    const active = (selectedAccount?.id || selectedAccountId) === acc.id;
                    return (
                      <button
                        key={acc.id}
                        type="button"
                        onClick={() => setSelectedAccountId(acc.id)}
                        style={{
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 3,
                          padding: '9px 12px',
                          borderRadius: 8,
                          border: active ? '1.5px solid #0F766E' : '1px solid #CBD5E1',
                          background: active ? '#F0FDFA' : '#FFFFFF',
                          textAlign: 'left',
                          cursor: 'pointer',
                        }}
                      >
                        <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#0F172A' }}>
                          {acc.accountName}
                        </span>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748B' }}>
                          <span>{acc.branchName || (acc.accountType === 'BANK' ? 'Ngân hàng' : 'Quỹ tiền mặt')}</span>
                          <strong style={{ color: acc.currentBalance >= item.amount ? '#0F766E' : '#DC2626' }}>
                            {acc.currentBalance.toLocaleString('vi-VN')} đ
                          </strong>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {isInsufficientBalance && selectedAccount && (
              <div
                style={{
                  padding: '9px 12px',
                  background: '#FEF2F2',
                  borderRadius: '8px',
                  border: '1px solid #FECACA',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  color: '#991B1B',
                  fontSize: '0.8rem',
                }}
              >
                <AlertTriangleIcon size={15} color="#DC2626" />
                <span>
                  Số dư khả dụng ({formatCurrency(selectedAccount.currentBalance)}) không đủ để chi {formatCurrency(item.amount)}.
                </span>
              </div>
            )}

            {errorMessage && (
              <div
                style={{
                  padding: '9px 12px',
                  background: '#FEF2F2',
                  borderRadius: '8px',
                  border: '1px solid #FECACA',
                  color: '#B91C1C',
                  fontSize: '0.8rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                }}
              >
                <AlertTriangleIcon size={14} color="#DC2626" />
                <span>{errorMessage}</span>
              </div>
            )}

            <div className="form-group">
              <label className="form-label">Ghi chú thanh toán</label>
              <input
                type="text"
                placeholder="Nhập mã giao dịch ngân hàng hoặc ghi chú..."
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="form-input"
              />
            </div>

            {item.isFlaggedAsSuspiciousSplit && (
              <div className="form-group">
                <label className="form-label" style={{ color: '#9A3412' }}>
                  Lý do giải trình phê duyệt <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <textarea
                  rows={2}
                  placeholder="Nhập lý do xác nhận khoản chi hợp lệ..."
                  value={approvalReason}
                  onChange={(e) => {
                    setApprovalReason(e.target.value);
                    if (errorMessage) setErrorMessage(null);
                  }}
                  className="form-textarea"
                  style={{
                    borderColor: !approvalReason.trim() ? '#FB923C' : '#CBD5E1',
                  }}
                  required
                />
              </div>
            )}
          </div>

          <div className="expense-modal-footer">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="po-btn po-btn-secondary"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={isSubmitting || isLoadingAccounts || !selectedAccount || isInsufficientBalance || isApprovalReasonMissing}
              className="po-btn po-btn-primary"
            >
              <span>{isSubmitting ? 'Đang xử lý...' : 'Xác nhận thanh toán'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
