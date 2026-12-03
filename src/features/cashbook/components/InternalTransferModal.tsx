import { isAxiosError } from 'axios';
import { mapProblemDetailsToVietnamese } from '../../../api/problemDetailsMapper';
import { useCashbookSubmissionKey } from '../hooks/useCashbookSubmissionKey';
import { useState, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import type { CashAccount, FundTransferDTO } from '../types/cashbook.types';
import { AlertTriangle, ArrowRightLeft, X } from 'lucide-react';

interface InternalTransferModalProps {
  isOpen: boolean;
  accounts: CashAccount[];
  onClose: () => void;
  onSubmit: (dto: FundTransferDTO, idempotencyKey: string) => Promise<void>;
}

const MAX_NOTE_LENGTH = 255;

export const InternalTransferModal: FC<InternalTransferModalProps> = ({
  isOpen,
  accounts,
  onClose,
  onSubmit,
}) => {
  const [fromAccountId, setFromAccountId] = useState('');
  const [toAccountId, setToAccountId] = useState('');
  const [amount, setAmount] = useState<number | ''>('');
  const [note, setNote] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const getSubmissionKey = useCashbookSubmissionKey(isOpen);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      const activeAccounts = accounts.filter((a) => a.isActive);
      if (activeAccounts.length >= 2) {
        setFromAccountId(activeAccounts[0].id);
        setToAccountId(activeAccounts[1].id);
      } else if (activeAccounts.length === 1) {
        setFromAccountId(activeAccounts[0].id);
        setToAccountId('');
      }
      setAmount('');
      setNote('Chuyển tiền nội bộ giữa các tài khoản quỹ');
      setErrorMessage(null);
    }
  }, [isOpen, accounts]);

  if (!isOpen) return null;

  const selectedFromAccount = accounts.find((a) => a.id === fromAccountId);
  const selectedToAccount = accounts.find((a) => a.id === toAccountId);
  const availableBalance = selectedFromAccount ? selectedFromAccount.currentBalance : 0;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMessage(null);

    const numAmount = Number(amount);
    if (!fromAccountId || !toAccountId) {
      setErrorMessage('Vui lòng chọn cả tài khoản nguồn và tài khoản đích');
      return;
    }
    if (fromAccountId === toAccountId) {
      setErrorMessage('Tài khoản nguồn và tài khoản đích không được trùng nhau');
      return;
    }
    if (!numAmount || numAmount <= 0) {
      setErrorMessage('Số tiền chuyển quỹ phải lớn hơn 0');
      return;
    }
    if (numAmount > availableBalance) {
      setErrorMessage(
        `Số dư tài khoản nguồn không đủ (${availableBalance.toLocaleString('vi-VN')} đ < ${numAmount.toLocaleString('vi-VN')} đ)`
      );
      return;
    }
    if (note.trim().length > MAX_NOTE_LENGTH) {
      setErrorMessage(`Ghi chú không được vượt quá ${MAX_NOTE_LENGTH} ký tự`);
      return;
    }

    try {
      setIsSubmitting(true);
      const dto: FundTransferDTO = {
        fromAccountId,
        toAccountId,
        amount: numAmount,
        transferFee: 0,
        note: note.trim() || 'Chuyển tiền nội bộ',
      };
      await onSubmit(dto, getSubmissionKey(dto));
      onClose();
    } catch (err: unknown) {
      setErrorMessage(isAxiosError(err) ? mapProblemDetailsToVietnamese(err) : err instanceof Error ? err.message : 'Lỗi khi thực hiện chuyển quỹ');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header cb-modal-header--transfer">
          <div className="cb-modal-heading">
            <span className="cb-modal-icon"><ArrowRightLeft size={18} /></span>
            <h2 className="cb-modal-title">Chuyển quỹ nội bộ</h2>
          </div>
          <button type="button" className="cb-modal-close-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        {errorMessage && (
          <div
            style={{
              margin: '14px 22px 0',
              padding: '10px 14px',
              backgroundColor: '#FEF2F2',
              color: '#DC2626',
              borderRadius: '8px',
              fontSize: '13px',
              border: '1px solid #FEE2E2',
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            <AlertTriangle size={15} className="shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="cb-modal-body cb-transfer-form">
          <div className="cb-form-grid-2">
            {/* Nguồn tiền */}
            <div className="cb-form-group">
              <label className="cb-form-label">
                <span>Từ tài khoản <span style={{ color: '#dc2626' }}>*</span></span>
              </label>
              <select
                className="cb-form-select"
                value={fromAccountId}
                onChange={(e) => {
                  const nextFrom = e.target.value;
                  setFromAccountId(nextFrom);
                  if (nextFrom === toAccountId) {
                    const fallbackDest =
                      accounts.find((a) => a.id !== nextFrom && a.isActive) ||
                      accounts.find((a) => a.id !== nextFrom);
                    setToAccountId(fallbackDest ? fallbackDest.id : '');
                  }
                }}
                required
              >
                {accounts.map((acc) => (
                  <option key={acc.id} value={acc.id}>
                    {acc.accountName}{acc.branchName && acc.branchName !== 'Toàn hệ thống' ? ` — ${acc.branchName}` : ''}
                  </option>
                ))}
              </select>
              {selectedFromAccount && (
                <div className="cb-select-meta">
                  <span>{selectedFromAccount.branchName || 'Toàn hệ thống'}</span>
                  <span>
                    Khả dụng:{' '}
                    <strong style={{ color: availableBalance <= 0 ? '#dc2626' : '#0f766e' }}>
                      {availableBalance.toLocaleString('vi-VN')} đ
                    </strong>
                  </span>
                </div>
              )}
            </div>

            {/* Đích đến */}
            <div className="cb-form-group">
              <label className="cb-form-label">
                <span>Đến tài khoản <span style={{ color: '#dc2626' }}>*</span></span>
              </label>
              <select
                className="cb-form-select"
                value={toAccountId}
                onChange={(e) => setToAccountId(e.target.value)}
                required
              >
                {accounts
                  .filter((a) => a.id !== fromAccountId)
                  .map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName}{acc.branchName && acc.branchName !== 'Toàn hệ thống' ? ` — ${acc.branchName}` : ''}
                    </option>
                  ))}
              </select>
              {selectedToAccount && (
                <div className="cb-select-meta">
                  <span>{selectedToAccount.branchName || 'Toàn hệ thống'}</span>
                  <span>
                    Số dư: <strong>{selectedToAccount.currentBalance.toLocaleString('vi-VN')} đ</strong>
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Số tiền */}
          <div className="cb-form-group">
            <label className="cb-form-label">
              <span>Số tiền chuyển (VNĐ) <span style={{ color: '#dc2626' }}>*</span></span>
              {availableBalance > 0 && (
                <button
                  type="button"
                  className="cb-context-link"
                  style={{ fontSize: '11.5px' }}
                  onClick={() => setAmount(availableBalance)}
                >
                  Chuyển tối đa ({availableBalance.toLocaleString('vi-VN')} đ)
                </button>
              )}
            </label>
            <input
              type="text"
              inputMode="numeric"
              className="cb-form-input cb-amount-input"
              placeholder="Ví dụ: 1.000.000"
              value={amount === '' ? '' : Number(amount).toLocaleString('vi-VN')}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, '');
                setAmount(raw === '' ? '' : Number(raw));
              }}
              required
            />
          </div>

          {/* Ghi chú */}
          <div className="cb-form-group">
            <label className="cb-form-label">
              <span>Ghi chú</span>
              <span className="cb-character-count">{note.length}/{MAX_NOTE_LENGTH}</span>
            </label>
            <textarea
              className="cb-form-textarea"
              rows={2}
              maxLength={MAX_NOTE_LENGTH}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Nộp tiền mặt cuối ca vào tài khoản ngân hàng..."
            />
          </div>

          <div className="cb-modal-footer">
            <button
              type="button"
              className="po-btn po-btn-secondary cb-btn-outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Hủy
            </button>
            <button
              type="submit"
              className="po-btn po-btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Đang chuyển...' : 'Xác nhận chuyển'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
