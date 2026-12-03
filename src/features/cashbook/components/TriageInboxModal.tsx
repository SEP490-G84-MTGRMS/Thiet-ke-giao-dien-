import { useState, useEffect, useCallback } from 'react';
import type { FC } from 'react';
import { X, Inbox, CheckCircle, ShieldCheck, ArrowDownLeft, ArrowUpRight, Banknote } from 'lucide-react';
import type { TriageItem } from '../types/cashbook.types';
import { cashbookService } from '../services/cashbookService';
import { formatMoney } from '../../finance/utils/formatters';

interface TriageInboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  branchId?: string;
  onSuccess: (message: string) => void;
}

type TriageKind = 'BANK_IN' | 'BANK_OUT' | 'MANUAL_EXPENSE';

interface ParsedTriageInfo {
  kind: TriageKind;
  headline: string;
  sourceLabel: string;
  accountNumber?: string;
  isCashOver5m: boolean;
}

const EXPENSE_CATEGORY_OPTIONS = [
  'Thuê mặt bằng',
  'Thanh toán NCC / Nhập hàng',
  'Tiền điện',
  'Tiền nước',
  'Internet & Phần mềm',
  'Sửa chữa & Bảo dưỡng',
  'Vệ sinh môi trường',
  'Bao bì & Vật tư',
  'Chi phí khác',
] as const;

const CASH_TAX_THRESHOLD_VND = 5_000_000;

/**
 * Parses a raw Triage item into concise, human-readable display metadata.
 */
function parseTriageInfo(item: TriageItem): ParsedTriageInfo {
  const ref = (item.referenceCode || '').toUpperCase();
  const code = (item.voucherCode || '').toUpperCase();
  const isBankIn = ref.startsWith('SEPAY-IN-') || code.startsWith('BANK-IN-');
  const isBankOut = ref.startsWith('SEPAY-OUT-') || code.startsWith('BANK-OUT-');
  const kind: TriageKind = isBankIn ? 'BANK_IN' : isBankOut ? 'BANK_OUT' : 'MANUAL_EXPENSE';

  const rawNote = (item.note || '').trim();
  const stkMatch = rawNote.match(/STK\s+([0-9A-Za-z]+)/i);
  const contentMatch = rawNote.match(/Nội dung:\s*([^|]+)/i);
  const parsedContent = contentMatch ? contentMatch[1].trim() : rawNote;

  const isCash = (item.paymentSourceType || '').toLowerCase() === 'cash' || kind === 'MANUAL_EXPENSE';
  const isCashOver5m = isCash && !isBankIn && !isBankOut && item.amount >= CASH_TAX_THRESHOLD_VND;

  if (kind === 'BANK_IN' || kind === 'BANK_OUT') {
    const bankName = item.beneficiaryName || 'Ngân hàng';
    const stkPart = stkMatch ? `STK ${stkMatch[1]}` : '';
    const sourceLabel = [bankName, stkPart, item.voucherCode].filter(Boolean).join(' · ');
    return {
      kind,
      headline: parsedContent || item.category || item.voucherCode,
      sourceLabel,
      accountNumber: stkMatch?.[1],
      isCashOver5m: false,
    };
  }

  const methodLabel = (item.paymentSourceType || '').toLowerCase() === 'bank' ? 'Chuyển khoản' : 'Tiền mặt';
  const sourceLabel = [methodLabel, item.beneficiaryName, item.voucherCode].filter(Boolean).join(' · ');
  return {
    kind,
    headline: parsedContent || item.category || item.beneficiaryName || item.voucherCode,
    sourceLabel,
    isCashOver5m,
  };
}

/**
 * Picks the closest preset expense category based on transfer text or voucher details.
 */
function suggestExpenseCategory(item: TriageItem): string {
  const text = `${item.note || ''} ${item.category || ''} ${item.beneficiaryName || ''}`.toLowerCase();
  if (text.includes('thue') || text.includes('thuê') || text.includes('mat bang') || text.includes('mặt bằng')) {
    return 'Thuê mặt bằng';
  }
  if (text.includes('ncc') || text.includes('tien hang') || text.includes('nhap hang') || text.includes('nhập hàng')) {
    return 'Thanh toán NCC / Nhập hàng';
  }
  if (text.includes('tien dien') || text.includes('điện lực') || text.includes('evn')) {
    return 'Tiền điện';
  }
  if (text.includes('tien nuoc') || text.includes('cấp nước')) {
    return 'Tiền nước';
  }
  if (text.includes('internet') || text.includes('wifi') || text.includes('phan mem')) {
    return 'Internet & Phần mềm';
  }
  if (text.includes('sua') || text.includes('sửa') || text.includes('bao tri') || text.includes('bảo trì') || text.includes('tu mat') || text.includes('tủ mát')) {
    return 'Sửa chữa & Bảo dưỡng';
  }
  if (text.includes('ve sinh') || text.includes('vệ sinh')) {
    return 'Vệ sinh môi trường';
  }
  if (text.includes('bao bi') || text.includes('bao bì') || text.includes('vat tu') || text.includes('vật tư')) {
    return 'Bao bì & Vật tư';
  }
  return 'Chi phí khác';
}

/**
 * Builds the default resolution note sent to Backend when the owner leaves the optional note blank.
 */
function buildDefaultResolutionNote(
  info: ParsedTriageInfo,
  action: 'CLASSIFY' | 'DISMISS_PERSONAL',
  nature: number,
  receiptCode: 'OFF_POS_SALE' | 'OWNER_DEPOSIT',
  selectedCategory: string
): string {
  if (action === 'DISMISS_PERSONAL') {
    return 'Giao dịch cá nhân, không thuộc cửa hàng';
  }
  if (info.kind === 'BANK_IN') {
    return receiptCode === 'OFF_POS_SALE'
      ? `Tiền bán hàng ngoài POS: ${info.headline}`
      : `Chủ nạp thêm vốn: ${info.headline}`;
  }
  if (nature === 5) {
    return `Chủ rút tiền về: ${info.headline}`;
  }
  return `${selectedCategory}: ${info.headline}`;
}

export const TriageInboxModal: FC<TriageInboxModalProps> = ({
  isOpen,
  onClose,
  branchId,
  onSuccess,
}) => {
  const [items, setItems] = useState<TriageItem[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [selectedItem, setSelectedItem] = useState<TriageItem | null>(null);

  // Resolution form state (Backend FinancialNature: 1 = OperatingExpense, 4 = OtherIncome, 5 = OwnerDraw)
  const [nature, setNature] = useState<number>(1);
  const [isTaxDeductible, setIsTaxDeductible] = useState<boolean>(true);
  const [resolutionAction, setResolutionAction] = useState<'CLASSIFY' | 'DISMISS_PERSONAL'>('CLASSIFY');
  const [receiptCategoryCode, setReceiptCategoryCode] = useState<'OFF_POS_SALE' | 'OWNER_DEPOSIT'>('OFF_POS_SALE');
  const [selectedCategory, setSelectedCategory] = useState<string>('Chi phí khác');
  const [customCategory, setCustomCategory] = useState<string>('');
  const [resolutionNote, setResolutionNote] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadTriageItems = useCallback(async () => {
    setIsLoading(true);
    try {
      const data = await cashbookService.getPendingTriage(branchId);
      setItems(data);
    } catch (err) {
      console.error('Failed to load triage inbox:', err);
    } finally {
      setIsLoading(false);
    }
  }, [branchId]);

  useEffect(() => {
    if (isOpen) {
      loadTriageItems();
      setSelectedItem(null);
      setError(null);
    }
  }, [isOpen, loadTriageItems]);

  const handleSelectItem = (item: TriageItem) => {
    const info = parseTriageInfo(item);
    setSelectedItem(item);
    setResolutionAction('CLASSIFY');
    setResolutionNote('');
    setCustomCategory('');
    setError(null);

    if (info.kind === 'BANK_IN') {
      setNature(4);
      setReceiptCategoryCode('OFF_POS_SALE');
      setIsTaxDeductible(true);
      setSelectedCategory('Tiền bán hàng');
    } else {
      setNature(1);
      setIsTaxDeductible(!info.isCashOver5m);
      setSelectedCategory(suggestExpenseCategory(item));
    }
  };

  const handleResolve = async () => {
    if (!selectedItem) return;
    const info = parseTriageInfo(selectedItem);
    const effectiveCategory =
      info.kind === 'BANK_IN'
        ? receiptCategoryCode === 'OFF_POS_SALE'
          ? 'Tiền bán hàng ngoài POS'
          : 'Chủ nạp thêm vốn'
        : nature === 5
        ? 'Chủ rút tiền về'
        : selectedCategory === 'Chi phí khác' && customCategory.trim()
        ? customCategory.trim()
        : selectedCategory;

    const effectiveTaxDeductible =
      resolutionAction === 'CLASSIFY' && info.kind !== 'BANK_IN' && nature === 1
        ? info.isCashOver5m
          ? false
          : isTaxDeductible
        : info.kind === 'BANK_IN' && resolutionAction === 'CLASSIFY' && receiptCategoryCode === 'OFF_POS_SALE';

    const finalNote =
      resolutionNote.trim() ||
      buildDefaultResolutionNote(info, resolutionAction, nature, receiptCategoryCode, effectiveCategory);

    setIsSubmitting(true);
    setError(null);
    try {
      await cashbookService.resolveTriage(selectedItem.id, {
        nature,
        isTaxDeductible: effectiveTaxDeductible,
        category: effectiveCategory,
        resolutionNote: finalNote,
        resolutionAction,
        receiptCategoryCode: info.kind === 'BANK_IN' ? receiptCategoryCode : undefined,
      });

      const successText =
        resolutionAction === 'DISMISS_PERSONAL'
          ? `Đã bỏ qua giao dịch cá nhân ${selectedItem.voucherCode}`
          : `Đã lưu phân loại cho ${selectedItem.voucherCode}`;
      onSuccess(successText);
      setSelectedItem(null);
      await loadTriageItems();
    } catch (err: any) {
      setError(err?.response?.data?.message || err?.message || 'Không thể lưu phân loại, vui lòng thử lại.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (!isOpen) return null;

  const selectedInfo = selectedItem ? parseTriageInfo(selectedItem) : null;
  const showExpenseCategoryPicker =
    selectedInfo !== null &&
    resolutionAction === 'CLASSIFY' &&
    selectedInfo.kind !== 'BANK_IN' &&
    nature === 1;

  return (
    <div className="cb-modal-backdrop" onClick={onClose}>
      <div
        className="cb-modal-container"
        style={{ maxWidth: 640, maxHeight: '88vh', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="cb-modal-header"
          style={{ background: '#FFFBEB', borderBottom: '1px solid #FDE68A' }}
        >
          <div className="cb-modal-heading">
            <span className="cb-modal-icon" style={{ background: '#F59E0B', color: '#FFFFFF' }}>
              <Inbox size={20} />
            </span>
            <div>
              <h3 className="cb-modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span>Phân loại giao dịch</span>
                {items.length > 0 && (
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#92400E', background: '#FEF3C7', padding: '2px 8px', borderRadius: 6 }}>
                    {items.length} chờ xử lý
                  </span>
                )}
              </h3>
              <p className="cb-modal-subtitle">
                Chọn đúng loại cho giao dịch chưa rõ để ghi vào sổ hoặc bỏ qua nếu là việc cá nhân.
              </p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="cb-modal-close-btn" aria-label="Đóng">
            <X size={20} />
          </button>
        </div>

        {/* Body */}
        <div className="cb-modal-body" style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 14 }}>
          {isLoading && (
            <div style={{ padding: '40px 0', textAlign: 'center', color: '#94A3B8', fontSize: 14 }}>
              Đang tải danh sách...
            </div>
          )}

          {!isLoading && items.length === 0 && (
            <div style={{ padding: '44px 16px', textAlign: 'center', border: '1.5px dashed #E2E8F0', borderRadius: 14 }}>
              <ShieldCheck style={{ margin: '0 auto 8px', color: '#10B981' }} size={34} />
              <p style={{ fontWeight: 700, color: '#1E293B', fontSize: 14, margin: '0 0 4px' }}>
                Đã phân loại xong
              </p>
              <p style={{ fontSize: 12.5, color: '#64748B', margin: 0 }}>
                Hiện không còn giao dịch nào chờ xử lý.
              </p>
            </div>
          )}

          {/* Selected Item Resolution Panel */}
          {selectedItem && selectedInfo && (
            <div style={{ padding: 16, borderRadius: 12, border: '1.5px solid #F59E0B', background: '#FFFDF5', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                    <DirectionBadge kind={selectedInfo.kind} />
                    <span style={{ fontSize: 16, fontWeight: 800, color: selectedInfo.kind === 'BANK_IN' ? '#047857' : '#0F172A' }}>
                      {selectedInfo.kind === 'BANK_IN' ? '+' : '-'}{formatMoney(selectedItem.amount)}
                    </span>
                  </div>
                  <p style={{ fontSize: 13.5, fontWeight: 600, color: '#0F172A', margin: '6px 0 2px', wordBreak: 'break-word' }}>
                    {selectedInfo.headline}
                  </p>
                  <p style={{ fontSize: 12, color: '#64748B', margin: 0 }}>
                    {selectedInfo.sourceLabel}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className="cb-btn cb-btn-outline"
                  style={{ padding: '4px 10px', fontSize: 12, flexShrink: 0 }}
                >
                  Đóng
                </button>
              </div>

              {error && (
                <div role="alert" style={{ padding: '8px 12px', borderRadius: 8, background: '#FFF1F2', border: '1px solid #FECDD3', color: '#BE123C', fontSize: 12 }}>
                  {error}
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, paddingTop: 10, borderTop: '1px solid #FDE68A' }}>
                <div>
                  <label className="cb-form-label" style={{ marginBottom: 6 }}>1. Giao dịch này là gì?</label>
                  {selectedInfo.kind === 'BANK_IN' ? (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                      <ChoiceCard
                        active={resolutionAction === 'CLASSIFY' && receiptCategoryCode === 'OFF_POS_SALE'}
                        accent="#0F766E"
                        activeBg="#F0FDFA"
                        title="Tiền bán hàng"
                        subtitle="Khách chuyển ngoài POS"
                        onClick={() => {
                          setResolutionAction('CLASSIFY');
                          setNature(4);
                          setReceiptCategoryCode('OFF_POS_SALE');
                        }}
                      />
                      <ChoiceCard
                        active={resolutionAction === 'CLASSIFY' && receiptCategoryCode === 'OWNER_DEPOSIT'}
                        accent="#4F46E5"
                        activeBg="#EEF2FF"
                        title="Nạp thêm vốn"
                        subtitle="Không tính doanh thu"
                        onClick={() => {
                          setResolutionAction('CLASSIFY');
                          setNature(4);
                          setReceiptCategoryCode('OWNER_DEPOSIT');
                        }}
                      />
                      <ChoiceCard
                        active={resolutionAction === 'DISMISS_PERSONAL'}
                        accent="#64748B"
                        activeBg="#F1F5F9"
                        title="Tiền cá nhân"
                        subtitle="Bỏ qua, không ghi sổ"
                        onClick={() => setResolutionAction('DISMISS_PERSONAL')}
                      />
                    </div>
                  ) : (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                      <ChoiceCard
                        active={resolutionAction === 'CLASSIFY' && nature === 1}
                        accent="#0F766E"
                        activeBg="#F0FDFA"
                        title="Chi phí cửa hàng"
                        subtitle="Ghi chi phí & sổ quỹ"
                        onClick={() => {
                          setResolutionAction('CLASSIFY');
                          setNature(1);
                          setIsTaxDeductible(!selectedInfo.isCashOver5m);
                        }}
                      />
                      <ChoiceCard
                        active={resolutionAction === 'CLASSIFY' && nature === 5}
                        accent="#4F46E5"
                        activeBg="#EEF2FF"
                        title="Chủ rút tiền về"
                        subtitle="Không tính chi phí"
                        onClick={() => {
                          setResolutionAction('CLASSIFY');
                          setNature(5);
                          setIsTaxDeductible(false);
                        }}
                      />
                      <ChoiceCard
                        active={resolutionAction === 'DISMISS_PERSONAL'}
                        accent="#64748B"
                        activeBg="#F1F5F9"
                        title="Chi cá nhân"
                        subtitle="Bỏ qua, không ghi sổ"
                        onClick={() => {
                          setResolutionAction('DISMISS_PERSONAL');
                          setIsTaxDeductible(false);
                        }}
                      />
                    </div>
                  )}
                </div>

                {showExpenseCategoryPicker && (
                  <>
                    <div className="cb-form-group" style={{ marginBottom: 0 }}>
                      <label className="cb-form-label" htmlFor="triage-expense-category">
                        2. Loại chi phí
                      </label>
                      <select
                        id="triage-expense-category"
                        value={selectedCategory}
                        onChange={(e) => setSelectedCategory(e.target.value)}
                        className="cb-form-input"
                      >
                        {EXPENSE_CATEGORY_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                      {selectedCategory === 'Chi phí khác' && (
                        <input
                          type="text"
                          value={customCategory}
                          onChange={(e) => setCustomCategory(e.target.value)}
                          placeholder="Nhập tên khoản chi (không bắt buộc)..."
                          className="cb-form-input"
                          style={{ marginTop: 8 }}
                        />
                      )}
                    </div>

                    {selectedInfo.isCashOver5m ? (
                      <div style={{ padding: '8px 10px', borderRadius: 8, background: '#FEF3C7', color: '#92400E', fontSize: 12 }}>
                        Chi tiền mặt từ 5.000.000đ trở lên không được trừ thuế (chỉ trừ thuế khi chuyển khoản).
                      </div>
                    ) : (
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5, color: '#334155', cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={isTaxDeductible}
                          onChange={(e) => setIsTaxDeductible(e.target.checked)}
                        />
                        <span>Tính vào chi phí được trừ thuế</span>
                      </label>
                    )}
                  </>
                )}

                <div className="cb-form-group" style={{ marginBottom: 0 }}>
                  <label className="cb-form-label" htmlFor="triage-note-input">
                    Ghi chú (không bắt buộc)
                  </label>
                  <input
                    id="triage-note-input"
                    type="text"
                    value={resolutionNote}
                    onChange={(e) => setResolutionNote(e.target.value)}
                    placeholder="Thêm ghi chú nếu cần..."
                    className="cb-form-input"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleResolve}
                  disabled={isSubmitting}
                  className="cb-btn cb-btn-primary"
                  style={{
                    width: '100%',
                    justifyContent: 'center',
                    background: resolutionAction === 'DISMISS_PERSONAL' ? '#475569' : '#D97706',
                    borderColor: resolutionAction === 'DISMISS_PERSONAL' ? '#475569' : '#D97706',
                    color: '#FFFFFF',
                  }}
                >
                  <CheckCircle size={16} />
                  <span>
                    {isSubmitting
                      ? 'Đang lưu...'
                      : resolutionAction === 'DISMISS_PERSONAL'
                      ? 'Bỏ qua giao dịch này'
                      : 'Lưu vào sổ'}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* List of pending items */}
          {!isLoading && items.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {items.map((item) => {
                const info = parseTriageInfo(item);
                const isSelected = selectedItem?.id === item.id;
                return (
                  <div
                    key={item.id}
                    onClick={() => handleSelectItem(item)}
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      border: isSelected ? '1.5px solid #F59E0B' : '1px solid #E2E8F0',
                      background: isSelected ? '#FFFBEB' : '#FFFFFF',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                        <DirectionBadge kind={info.kind} />
                        <span style={{ fontSize: 12, color: '#64748B', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {info.sourceLabel}
                        </span>
                      </div>
                      <p style={{ fontSize: 13.5, fontWeight: 600, color: '#0F172A', margin: 0, wordBreak: 'break-word' }}>
                        {info.headline}
                      </p>
                    </div>

                    <div style={{ textAlign: 'right', flexShrink: 0, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 6 }}>
                      <span
                        style={{
                          fontSize: 14.5,
                          fontWeight: 800,
                          color: info.kind === 'BANK_IN' ? '#047857' : '#0F172A',
                        }}
                      >
                        {info.kind === 'BANK_IN' ? '+' : '-'}{formatMoney(item.amount)}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSelectItem(item);
                        }}
                        className={isSelected ? 'cb-btn cb-btn-outline' : 'cb-btn cb-btn-primary'}
                        style={
                          isSelected
                            ? { padding: '4px 10px', fontSize: 12 }
                            : { padding: '4px 12px', fontSize: 12, background: '#F59E0B', borderColor: '#F59E0B', color: '#FFFFFF' }
                        }
                      >
                        {isSelected ? 'Đang chọn' : 'Phân loại'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

interface DirectionBadgeProps {
  kind: TriageKind;
}

const DirectionBadge: FC<DirectionBadgeProps> = ({ kind }) => {
  if (kind === 'BANK_IN') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#047857', background: '#ECFDF5', padding: '2px 7px', borderRadius: 6, flexShrink: 0 }}>
        <ArrowDownLeft size={12} />
        Tiền vào
      </span>
    );
  }
  if (kind === 'BANK_OUT') {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#B45309', background: '#FEF3C7', padding: '2px 7px', borderRadius: 6, flexShrink: 0 }}>
        <ArrowUpRight size={12} />
        Tiền ra
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, fontWeight: 700, color: '#475569', background: '#F1F5F9', padding: '2px 7px', borderRadius: 6, flexShrink: 0 }}>
      <Banknote size={12} />
      Phiếu chi
    </span>
  );
};

interface ChoiceCardProps {
  active: boolean;
  accent: string;
  activeBg: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}

const ChoiceCard: FC<ChoiceCardProps> = ({ active, accent, activeBg, title, subtitle, onClick }) => (
  <button
    type="button"
    onClick={onClick}
    style={{
      padding: '9px 10px',
      borderRadius: 9,
      border: active ? `2px solid ${accent}` : '1px solid #E2E8F0',
      background: active ? activeBg : '#FFFFFF',
      color: '#0F172A',
      textAlign: 'left',
      cursor: 'pointer',
      fontWeight: active ? 700 : 500,
      fontSize: 12.5,
    }}
  >
    {title}
    <span style={{ display: 'block', fontSize: 11, color: '#64748B', marginTop: 2, fontWeight: 400 }}>
      {subtitle}
    </span>
  </button>
);
