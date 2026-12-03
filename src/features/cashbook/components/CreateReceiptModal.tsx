import { isAxiosError } from 'axios';
import { mapProblemDetailsToVietnamese } from '../../../api/problemDetailsMapper';
import { useCashbookSubmissionKey } from '../hooks/useCashbookSubmissionKey';
import { useState, useEffect } from 'react';
import type { FC, FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, X } from 'lucide-react';
import type { CashAccount, CashbookTaxTreatment, CreateReceiptDTO, CounterpartyType } from '../types/cashbook.types';

interface CreateReceiptModalProps {
  isOpen: boolean;
  accounts: CashAccount[];
  onClose: () => void;
  onSubmit: (dto: CreateReceiptDTO, idempotencyKey: string) => Promise<void>;
  initialCategory?: string;
}

const MAX_DESCRIPTION_LENGTH = 255;
const RECEIPT_CATEGORIES = [
  { code: 'OWNER_DEPOSIT', label: 'Chủ nạp vốn / Nộp tiền vào két', treatment: 'NonTaxableReceipt' as const },
  { code: 'OFF_POS_SALE', label: 'Thu bán hàng ngoài POS', treatment: 'TaxableRevenue' as const },
  { code: 'INTERNAL_REIMBURSEMENT', label: 'Hoàn ứng nội bộ', treatment: 'NonTaxableReceipt' as const },
  { code: 'BANK_INTEREST', label: 'Thu lãi tiền gửi ngân hàng', treatment: 'TaxableRevenue' as const },
  { code: 'OTHER_INCOME', label: 'Thu nhập khác', treatment: null },
];

export const CreateReceiptModal: FC<CreateReceiptModalProps> = ({
  isOpen,
  accounts,
  onClose,
  onSubmit,
  initialCategory,
}) => {
  const navigate = useNavigate();
  const [accountId, setAccountId] = useState(accounts[0]?.id || '');
  const [amountStr, setAmountStr] = useState('');
  const [category, setCategory] = useState(initialCategory || RECEIPT_CATEGORIES[0].label);
  const [taxTreatment, setTaxTreatment] = useState<CashbookTaxTreatment>('NonTaxableReceipt');
  const [taxTreatmentReason, setTaxTreatmentReason] = useState('');
  const [counterpartyType, setCounterpartyType] = useState<CounterpartyType>('CUSTOMER');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [description, setDescription] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const getSubmissionKey = useCashbookSubmissionKey(isOpen);

  const applyCategoryDefaults = (cat: string) => {
    setCategory(cat);
    const option = RECEIPT_CATEGORIES.find((item) => item.label === cat);
    setTaxTreatment(option?.treatment || 'ReviewRequired');
    setTaxTreatmentReason('');
    if (cat.includes('nạp vốn') || cat.includes('nạp thêm vốn')) {
      setCounterpartyType('OTHER');
      setCounterpartyName('Chủ hộ kinh doanh');
      setDescription('Bổ sung tiền mặt vào két sắt / quỹ cửa hàng');
      const safeOrBank = accounts.find((a) => a.isSafeDeposit) || accounts.find((a) => a.accountType === 'BANK') || accounts[0];
      if (safeOrBank) setAccountId(safeOrBank.id);
    } else if (cat.includes('bán hàng') || cat.includes('bán lẻ')) {
      setCounterpartyType('CUSTOMER');
      setCounterpartyName('');
      setDescription('Thu tiền bán hàng ngoài POS');
    } else if (cat.includes('Thu lãi')) {
      setCounterpartyType('OTHER');
      setCounterpartyName('Ngân hàng');
      setDescription('Thu lãi tiền gửi không kỳ hạn');
    } else {
      setCounterpartyType('CUSTOMER');
      setCounterpartyName('');
      setDescription('');
    }
  };

  useEffect(() => {
    if (isOpen) {
      setAmountStr('');
      setErrorMsg('');
      const targetCat = RECEIPT_CATEGORIES.some((item) => item.label === initialCategory)
        ? initialCategory!
        : RECEIPT_CATEGORIES[0].label;
      applyCategoryDefaults(targetCat);
    }
  }, [isOpen, initialCategory, accounts]);

  if (!isOpen) return null;

  const selectedCategory = RECEIPT_CATEGORIES.find((item) => item.label === category) || RECEIPT_CATEGORIES[0];
  const selectedAccount = accounts.find((a) => a.id === accountId) || accounts[0];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isSubmitting) return;
    setErrorMsg('');

    const parsedAmount = Number(amountStr.replace(/\D/g, ''));
    if (!parsedAmount || parsedAmount <= 0) {
      setErrorMsg('Vui lòng nhập số tiền thu lớn hơn 0');
      return;
    }
    if (!counterpartyName.trim()) {
      setErrorMsg('Vui lòng nhập tên người nộp tiền');
      return;
    }
    if (description.trim().length > MAX_DESCRIPTION_LENGTH) {
      setErrorMsg(`Diễn giải không được vượt quá ${MAX_DESCRIPTION_LENGTH} ký tự`);
      return;
    }
    if (selectedCategory.code === 'OTHER_INCOME' && taxTreatment === 'ReviewRequired') {
      setErrorMsg('Vui lòng chọn cách xử lý thuế cho khoản thu nhập khác');
      return;
    }
    if (taxTreatment === 'NonTaxableReceipt' && selectedCategory.code === 'OTHER_INCOME' && !taxTreatmentReason.trim()) {
      setErrorMsg('Khoản thu không tính thuế bắt buộc có lý do');
      return;
    }

    try {
      setIsSubmitting(true);
      const dto: CreateReceiptDTO = {
        accountId: selectedAccount?.id || accountId,
        amount: parsedAmount,
        category,
        counterpartyType,
        counterpartyName: counterpartyName.trim(),
        description: description.trim() || 'Thu tiền vào quỹ',
        categoryCode: selectedCategory.code,
        taxTreatment,
        taxTreatmentReason: taxTreatmentReason.trim() || undefined,
      };
      await onSubmit(dto, getSubmissionKey(dto));
      onClose();
    } catch (err: unknown) {
      setErrorMsg(isAxiosError(err) ? mapProblemDetailsToVietnamese(err) : err instanceof Error ? err.message : 'Lỗi khi lưu phiếu thu');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div className="cb-modal-container" onClick={(e) => e.stopPropagation()}>
        <div className="cb-modal-header cb-modal-header--receipt">
          <div className="cb-modal-heading">
            <span className="cb-modal-icon"><ArrowDownToLine size={18} /></span>
            <div>
              <h2 className="cb-modal-title">Lập phiếu thu</h2>
              <p className="cb-modal-subtitle">Ghi nhận tiền nộp vào quỹ tiền mặt hoặc tài khoản ngân hàng</p>
            </div>
          </div>
          <button type="button" className="cb-modal-close-btn" onClick={onClose} aria-label="Đóng">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="cb-modal-body">
            {errorMsg && (
              <div className="cb-overdraft-alert" role="alert">
                <AlertTriangle size={15} className="shrink-0" /> <span>{errorMsg}</span>
              </div>
            )}

            <div className="cb-form-group">
              <label className="cb-form-label">
                <span>Tài khoản nhận tiền <span style={{ color: '#dc2626' }}>*</span></span>
                {selectedAccount && (
                  <span style={{ fontSize: 12, color: '#0f766e', fontWeight: 700 }}>
                    Số dư: {selectedAccount.currentBalance.toLocaleString('vi-VN')} đ
                  </span>
                )}
              </label>
              <div className="cb-account-grid" role="radiogroup" aria-label="Tài khoản nhận tiền">
                {accounts.map((acc) => {
                  const active = (selectedAccount?.id || accountId) === acc.id;
                  return (
                    <button
                      key={acc.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`cb-account-card ${active ? 'is-selected' : ''}`}
                      onClick={() => setAccountId(acc.id)}
                    >
                      <div className="cb-account-card__top">
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {acc.accountName}
                        </span>
                      </div>
                      <div className="cb-account-card__meta">
                        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {acc.branchName || (acc.accountType === 'BANK' ? 'Ngân hàng' : 'Quỹ tiền mặt')}
                        </span>
                        <span className="cb-account-card__balance">
                          {acc.currentBalance.toLocaleString('vi-VN')} đ
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="cb-form-grid-2">
              <div className="cb-form-group">
                <label className="cb-form-label">
                  <span>Số tiền thu (VNĐ) <span style={{ color: '#dc2626' }}>*</span></span>
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  className="cb-form-input cb-amount-input"
                  placeholder="Ví dụ: 1.500.000"
                  value={amountStr ? Number(amountStr.replace(/\D/g, '')).toLocaleString('vi-VN') : ''}
                  onChange={(e) => setAmountStr(e.target.value)}
                  required
                />
              </div>

              <div className="cb-form-group">
                <label className="cb-form-label">
                  <span>Danh mục thu <span style={{ color: '#dc2626' }}>*</span></span>
                </label>
                <select
                  className="cb-form-select"
                  value={category}
                  onChange={(e) => applyCategoryDefaults(e.target.value)}
                >
                  {RECEIPT_CATEGORIES.map((item) => (
                    <option key={item.code} value={item.label}>
                      {item.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {selectedCategory.code === 'OTHER_INCOME' && (
              <div className="cb-tax-choice" role="group" aria-label="Xử lý thuế">
                <span className="cb-tax-choice__label">Phân loại doanh thu thuế *</span>
                <div style={{ display: 'flex', gap: 18, flexWrap: 'wrap' }}>
                  <label>
                    <input
                      type="radio"
                      name="receipt-tax"
                      checked={taxTreatment === 'TaxableRevenue'}
                      onChange={() => setTaxTreatment('TaxableRevenue')}
                    />
                    Tính vào doanh thu chịu thuế
                  </label>
                  <label>
                    <input
                      type="radio"
                      name="receipt-tax"
                      checked={taxTreatment === 'NonTaxableReceipt'}
                      onChange={() => setTaxTreatment('NonTaxableReceipt')}
                    />
                    Không tính thuế
                  </label>
                </div>
                {taxTreatment === 'NonTaxableReceipt' && (
                  <input
                    className="cb-form-input"
                    value={taxTreatmentReason}
                    maxLength={255}
                    onChange={(e) => setTaxTreatmentReason(e.target.value)}
                    placeholder="Lý do: tiền vay, thu hộ, hoàn tiền..."
                  />
                )}
              </div>
            )}

            <div className="cb-form-group">
              <label className="cb-form-label">
                <span>Đối tượng nộp tiền <span style={{ color: '#dc2626' }}>*</span></span>
              </label>
              <div className="cb-counterparty-fields">
                <select
                  className="cb-form-select"
                  value={counterpartyType}
                  onChange={(e) => setCounterpartyType(e.target.value as CounterpartyType)}
                >
                  <option value="CUSTOMER">Khách hàng</option>
                  <option value="OTHER">Chủ tiệm / Khác</option>
                  <option value="EMPLOYEE">Nhân viên</option>
                  <option value="SUPPLIER">Nhà cung cấp</option>
                </select>
                <input
                  type="text"
                  className="cb-form-input"
                  placeholder="Nhập họ tên / đơn vị nộp..."
                  value={counterpartyName}
                  onChange={(e) => setCounterpartyName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="cb-form-group">
              <label className="cb-form-label">
                <span>Diễn giải lý do thu</span>
                <span className="cb-character-count">{description.length}/{MAX_DESCRIPTION_LENGTH}</span>
              </label>
              <textarea
                className="cb-form-textarea"
                rows={2}
                maxLength={MAX_DESCRIPTION_LENGTH}
                placeholder="Ghi chú nội dung nộp tiền..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <button
              type="button"
              className="cb-context-link"
              onClick={() => {
                onClose();
                navigate('/store-owner/customers');
              }}
            >
              Thu nợ khách hàng? Thực hiện tại Sổ công nợ
            </button>
          </div>

          <div className="cb-modal-footer">
            <button type="button" className="po-btn po-btn-secondary cb-btn-outline" onClick={onClose}>
              Hủy
            </button>
            <button
              type="submit"
              className="po-btn po-btn-primary"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Đang lưu...' : 'Lưu phiếu thu'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
