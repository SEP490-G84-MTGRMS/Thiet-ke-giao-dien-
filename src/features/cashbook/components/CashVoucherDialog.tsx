import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { Info, X } from 'lucide-react';
import { financeHttpClient } from '../../../api/financeHttpClient';
import { useAuthStore } from '../../../stores/useAuthStore';
import { useCashbookSubmissionKey } from '../hooks/useCashbookSubmissionKey';
import type {
  CashAccount,
  CounterpartyType,
  CreateReceiptDTO,
  FundTransferDTO,
  LedgerTransaction,
} from '../types/cashbook.types';
import { VoucherKindPicker } from './VoucherKindPicker';
import type { VoucherFundType, VoucherKind, VoucherMode } from './voucherKinds';
import './receipt-voucher.css';

interface PartnerOption {
  id: string;
  name: string;
  subText?: string;
}

interface Props {
  mode: VoucherMode;
  fundType: VoucherFundType;
  accounts: CashAccount[];
  transactions: LedgerTransaction[];
  onSave: (dto: CreateReceiptDTO, key: string, print: boolean) => Promise<void>;
  onTransfer: (dto: FundTransferDTO, key: string, print: boolean) => Promise<void>;
  onClose: () => void;
}

const fold = (value: string) =>
  value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/đ/g, 'd').trim();

function unwrapList(payload: unknown): any[] {
  if (Array.isArray(payload)) return payload;
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    if (Array.isArray(obj.items)) return obj.items;
    if (Array.isArray(obj.data)) return obj.data;
  }
  return [];
}

/**
 * KiotViet-standard cash/bank receipt & payment voucher dialog.
 */
export function CashVoucherDialog({
  mode,
  fundType,
  accounts,
  transactions,
  onSave,
  onTransfer,
  onClose,
}: Props) {
  const isPayment = mode === 'PAYMENT';
  const isBank = fundType === 'BANK';
  const action = isPayment ? 'chi' : 'thu';
  const partyVerb = isPayment ? 'nhận' : 'nộp';
  const user = useAuthStore((s) => s.user);
  const currentUserName = user?.fullName || user?.email || 'Chủ cửa hàng';

  const dialogRef = useRef<HTMLDialogElement>(null);
  const partnerInputRef = useRef<HTMLInputElement>(null);
  const partnerBoxRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);

  const eligibleAccounts = useMemo(
    () => accounts.filter((acc) => acc.isActive !== false && acc.accountType === fundType),
    [accounts, fundType]
  );

  // Store-owner manual cash vouchers default to Safe (Till is reserved for POS shift operations)
  const defaultAccount = useMemo(() => {
    if (!isBank) {
      return eligibleAccounts.find((acc) => acc.isSafeDeposit) || eligibleAccounts[0];
    }
    return eligibleAccounts.find((acc) => acc.isDefault) || eligibleAccounts[0];
  }, [eligibleAccounts, isBank]);

  const [entryCode, setEntryCode] = useState('');
  const [when, setWhen] = useState(() => {
    const now = new Date();
    return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  });
  const [kind, setKind] = useState<VoucherKind | null>(null);
  const [performedBy, setPerformedBy] = useState(currentUserName);
  const [party, setParty] = useState<CounterpartyType>('OTHER');
  const [selectedPartner, setSelectedPartner] = useState<PartnerOption | null>(null);
  const [partnerQuery, setPartnerQuery] = useState('');
  const [partnerMenuOpen, setPartnerMenuOpen] = useState(false);

  const [bankMethod, setBankMethod] = useState<'TRANSFER' | 'CARD'>('TRANSFER');
  const [accountId, setAccountId] = useState(() => defaultAccount?.id || '');
  const [counterAccountId, setCounterAccountId] = useState('');
  const [reference, setReference] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [includeInAccounting, setIncludeInAccounting] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // Dynamic directories loaded once from system endpoints
  const [staffNames, setStaffNames] = useState<string[]>([currentUserName]);
  const [customers, setCustomers] = useState<PartnerOption[]>([]);
  const [suppliers, setSuppliers] = useState<PartnerOption[]>([]);
  const [employees, setEmployees] = useState<PartnerOption[]>([]);

  const getKey = useCashbookSubmissionKey(true);
  const isTransferKind = kind?.code === 'INTERNAL_TRANSFER';
  const isTaxPayment = isPayment && kind?.code === 'TAX_PAYMENT';
  const effectivePartyType: CounterpartyType = isTaxPayment ? 'TAX_AUTHORITY' : party;
  const account =
    (!isBank && !isTransferKind
      ? defaultAccount
      : eligibleAccounts.find((item) => item.id === accountId) || defaultAccount);

  const counterAccounts = useMemo(
    () => accounts.filter((acc) => acc.isActive !== false && acc.id !== account?.id),
    [account?.id, accounts]
  );
  const counterAccount =
    counterAccounts.find((acc) => acc.id === counterAccountId) || counterAccounts[0];

  // Show modal natively
  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    el.showModal();
    return () => el.close();
  }, []);

  // Load real partners & staff for dropdowns/autocomplete
  useEffect(() => {
    let active = true;
    void Promise.allSettled([
      financeHttpClient.get('/employees', { params: { page: 1, pageSize: 50 } }),
      financeHttpClient.get('/customers'),
      financeHttpClient.get('/suppliers', { params: { page: 1, pageSize: 50 } }),
    ]).then(([empRes, custRes, supRes]) => {
      if (!active) return;

      if (empRes.status === 'fulfilled') {
        const list = unwrapList(empRes.value.data?.data ?? empRes.value.data);
        const mapped: PartnerOption[] = list
          .map((e) => ({
            id: String(e.id || e.employeeCode || e.fullName),
            name: String(e.fullName || e.name || '').trim(),
            subText: [e.employeeCode, e.phone].filter(Boolean).join(' · '),
          }))
          .filter((e) => e.name);
        setEmployees(mapped);
        setStaffNames(Array.from(new Set([currentUserName, ...mapped.map((m) => m.name)])));
      }

      if (custRes.status === 'fulfilled') {
        const list = unwrapList(custRes.value.data?.data ?? custRes.value.data);
        setCustomers(
          list
            .map((c) => ({
              id: String(c.id || c.customerCode || c.fullName),
              name: String(c.fullName || c.name || '').trim(),
              subText: [c.customerCode, c.phoneNumber || c.phone].filter(Boolean).join(' · '),
            }))
            .filter((c) => c.name)
        );
      }

      if (supRes.status === 'fulfilled') {
        const list = unwrapList(supRes.value.data?.data ?? supRes.value.data);
        setSuppliers(
          list
            .map((s) => ({
              id: String(s.id || s.code || s.name),
              name: String(s.name || '').trim(),
              subText: [s.code, s.phone].filter(Boolean).join(' · '),
            }))
            .filter((s) => s.name)
        );
      }
    });
    return () => {
      active = false;
    };
  }, [currentUserName]);

  // Close partner autocomplete on outside click
  useEffect(() => {
    if (!partnerMenuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!partnerBoxRef.current?.contains(e.target as Node)) {
        setPartnerMenuOpen(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [partnerMenuOpen]);

  const otherPartnerHistory = useMemo(() => {
    const names = Array.from(
      new Set(
        transactions
          .filter((tx) => tx.transactionType === mode && tx.counterpartyType === 'OTHER')
          .map((tx) => tx.counterpartyName)
          .filter(Boolean)
      )
    );
    return names.map((name) => ({ id: name, name }));
  }, [mode, transactions]);

  const partnerDirectory = useMemo<PartnerOption[]>(() => {
    if (effectivePartyType === 'CUSTOMER') return customers;
    if (effectivePartyType === 'SUPPLIER') return suppliers;
    if (effectivePartyType === 'EMPLOYEE') return employees;
    return otherPartnerHistory;
  }, [customers, effectivePartyType, employees, otherPartnerHistory, suppliers]);

  const filteredPartners = useMemo(() => {
    const q = fold(partnerQuery);
    if (!q) return partnerDirectory.slice(0, 8);
    return partnerDirectory
      .filter((p) => fold(p.name).includes(q) || (p.subText && fold(p.subText).includes(q)))
      .slice(0, 8);
  }, [partnerDirectory, partnerQuery]);

  // KiotViet dynamic rule: Customer/Supplier unchecks accounting; Other/Employee checks (unless non-accounting kind)
  function handlePartyChange(nextParty: CounterpartyType) {
    setParty(nextParty);
    setSelectedPartner(null);
    setPartnerQuery('');
    setPartnerMenuOpen(false);

    if (nextParty === 'CUSTOMER' || nextParty === 'SUPPLIER') {
      setIncludeInAccounting(false);
    } else if (!kind || kind.defaultCountInTax) {
      setIncludeInAccounting(true);
    }
  }

  function handleKindChange(option: VoucherKind) {
    setKind(option);
    setError('');
    if (option.code === 'TAX_PAYMENT') {
      setIncludeInAccounting(false);
      setSelectedPartner(null);
      setPartnerQuery('Kho bạc Nhà nước / Cơ quan thuế');
      return;
    }
    if (party === 'CUSTOMER' || party === 'SUPPLIER') {
      setIncludeInAccounting(false);
    } else {
      setIncludeInAccounting(option.defaultCountInTax);
    }
  }

  const effectivePartnerName = (selectedPartner?.name || partnerQuery).trim();

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current) return;
    setError('');

    if (!kind) {
      setError(`Vui lòng chọn loại ${action}.`);
      document.getElementById('rv-kind')?.focus();
      return;
    }
    if (!account) {
      setError(isBank ? 'Chưa có tài khoản ngân hàng khả dụng.' : 'Chưa có quỹ tiền mặt khả dụng.');
      return;
    }
    const numericAmount = Number(amount);
    if (!Number.isSafeInteger(numericAmount) || numericAmount <= 0) {
      setError('Vui lòng nhập số tiền hợp lệ lớn hơn 0.');
      return;
    }

    const shouldPrint =
      (event.nativeEvent as SubmitEvent).submitter?.getAttribute('value') === 'print';

    // KiotViet "Chuyển/Rút" -> atomic internal fund transfer between two accounts
    if (isTransferKind) {
      if (!counterAccount) {
        setError(
          isPayment
            ? 'Vui lòng chọn tài khoản nhận tiền chuyển quỹ.'
            : 'Vui lòng chọn tài khoản nộp tiền chuyển quỹ.'
        );
        return;
      }
      const fromAccount = isPayment ? account : counterAccount;
      const toAccount = isPayment ? counterAccount : account;
      if (numericAmount > fromAccount.currentBalance) {
        setError(
          `Số dư tài khoản nguồn "${fromAccount.accountName}" (${fromAccount.currentBalance.toLocaleString('vi-VN')} đ) không đủ để chuyển.`
        );
        return;
      }
      const transferDto: FundTransferDTO = {
        fromAccountId: fromAccount.id,
        toAccountId: toAccount.id,
        amount: numericAmount,
        note: note.trim() || `Chuyển/Rút quỹ từ ${fromAccount.accountName} sang ${toAccount.accountName}`,
        performedBy,
      };
      savingRef.current = true;
      setBusy(true);
      try {
        await onTransfer(transferDto, getKey(transferDto), shouldPrint);
        onClose();
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Không thể thực hiện chuyển quỹ nội bộ.');
        savingRef.current = false;
        setBusy(false);
      }
      return;
    }

    if (!effectivePartnerName) {
      setError(`Vui lòng nhập hoặc chọn tên người ${partyVerb}.`);
      partnerInputRef.current?.focus();
      return;
    }
    if (isPayment && numericAmount > account.currentBalance) {
      setError(
        !isBank
          ? `Số dư ${account.isSafeDeposit ? 'Két sắt' : 'quỹ tiền mặt'} (${account.accountName}: ${account.currentBalance.toLocaleString('vi-VN')} đ) không đủ để chi. Vui lòng bàn giao ca hoặc chuyển tiền từ Két quầy / Ngân hàng sang Két sắt.`
          : `Số tiền chi vượt quá số dư tài khoản (${account.currentBalance.toLocaleString('vi-VN')} đ).`
      );
      return;
    }
    if (isTaxPayment && !reference.trim()) {
      setError('Nộp thuế bắt buộc nhập số giấy nộp tiền hoặc mã giao dịch.');
      return;
    }

    const dto: CreateReceiptDTO = {
      entryCode: entryCode.trim() || undefined,
      occurredAtUtc: new Date(when).toISOString(),
      performedBy,
      bankPaymentMethod: isBank ? bankMethod : undefined,
      accountId: account.id,
      amount: numericAmount,
      category: kind.label,
      categoryCode: kind.code,
      counterpartyType: effectivePartyType,
      counterpartyName: effectivePartnerName,
      description: note.trim() || kind.label,
      referenceDocId: reference.trim() || undefined,
      taxTreatment: isTaxPayment
        ? 'TaxPayment'
        : isPayment
        ? includeInAccounting
          ? 'DeductibleExpense'
          : 'NonDeductibleExpense'
        : includeInAccounting
        ? 'TaxableRevenue'
        : 'NonTaxableReceipt',
      taxTreatmentReason: isTaxPayment
        ? 'Chứng từ nộp thuế nhà nước'
        : isPayment
        ? includeInAccounting
          ? 'Hạch toán vào báo cáo kết quả kinh doanh'
          : 'Không hạch toán vào kết quả kinh doanh'
        : includeInAccounting
        ? 'Hạch toán vào doanh thu & kết quả kinh doanh'
        : 'Không hạch toán vào kết quả kinh doanh',
    };

    savingRef.current = true;
    setBusy(true);
    try {
      await onSave(dto, getKey(dto), shouldPrint);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : `Không thể lưu phiếu ${action}.`);
      savingRef.current = false;
      setBusy(false);
    }
  }

  return (
    <dialog
      className="rv-dialog"
      ref={dialogRef}
      aria-labelledby="rv-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) onClose();
      }}
    >
      <header>
        <h2 id="rv-title">
          Tạo phiếu {action} {isBank ? 'ngân hàng' : 'tiền mặt'}
        </h2>
        <button type="button" aria-label="Đóng" disabled={busy} onClick={onClose}>
          <X size={18} />
        </button>
      </header>

      <form onSubmit={handleSubmit}>
        <button hidden type="submit" value="save" disabled={busy} />
        <div className="rv-body">
          {/* Row 1: Mã phiếu | Thời gian */}
          <label>
            Mã phiếu
            <input
              type="text"
              placeholder="Tự động"
              maxLength={40}
              value={entryCode}
              onChange={(e) => setEntryCode(e.target.value)}
            />
          </label>

          <label>
            Thời gian
            <input
              type="datetime-local"
              required
              value={when}
              onChange={(e) => setWhen(e.target.value)}
            />
          </label>

          {/* Row 2: Loại thu/chi | Người thu/chi */}
          <div>
            <label htmlFor="rv-kind">Loại {action}</label>
            <VoucherKindPicker
              mode={mode}
              tenant={user?.tenantId || user?.id || 'demo'}
              value={kind}
              onChange={handleKindChange}
            />
          </div>

          <label>
            Người {action}
            <select value={performedBy} onChange={(e) => setPerformedBy(e.target.value)}>
              {staffNames.map((staff) => (
                <option key={staff} value={staff}>
                  {staff}
                </option>
              ))}
            </select>
          </label>

          {/* Row 3: Chuyển/Rút -> chọn tài khoản chuyển/nhận | Ngược lại -> Đối tượng + Tên */}
          {isTransferKind ? (
            !isBank && eligibleAccounts.length > 1 ? (
              <>
                <label>
                  {isPayment ? 'Quỹ tiền mặt chuyển đi' : 'Tài khoản nộp'}
                  {isPayment ? (
                    <select
                      required
                      value={account?.id || ''}
                      onChange={(e) => setAccountId(e.target.value)}
                    >
                      {eligibleAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName} ({acc.currentBalance.toLocaleString('vi-VN')} đ)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      required
                      value={counterAccount?.id || ''}
                      onChange={(e) => setCounterAccountId(e.target.value)}
                    >
                      {!counterAccounts.length && <option value="">Không có tài khoản đối ứng</option>}
                      {counterAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountType === 'BANK' ? '[Ngân hàng]' : '[Tiền mặt]'} {acc.accountName} (
                          {acc.currentBalance.toLocaleString('vi-VN')} đ)
                        </option>
                      ))}
                    </select>
                  )}
                </label>

                <label>
                  {isPayment ? 'Tài khoản nhận' : 'Quỹ tiền mặt nhận'}
                  {isPayment ? (
                    <select
                      required
                      value={counterAccount?.id || ''}
                      onChange={(e) => setCounterAccountId(e.target.value)}
                    >
                      {!counterAccounts.length && <option value="">Không có tài khoản đối ứng</option>}
                      {counterAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountType === 'BANK' ? '[Ngân hàng]' : '[Tiền mặt]'} {acc.accountName} (
                          {acc.currentBalance.toLocaleString('vi-VN')} đ)
                        </option>
                      ))}
                    </select>
                  ) : (
                    <select
                      required
                      value={account?.id || ''}
                      onChange={(e) => setAccountId(e.target.value)}
                    >
                      {eligibleAccounts.map((acc) => (
                        <option key={acc.id} value={acc.id}>
                          {acc.accountName} ({acc.currentBalance.toLocaleString('vi-VN')} đ)
                        </option>
                      ))}
                    </select>
                  )}
                </label>
              </>
            ) : (
              <label className="rv-wide">
                {isPayment ? 'Tài khoản nhận' : 'Tài khoản nộp'}
                <select
                  required
                  value={counterAccount?.id || ''}
                  onChange={(e) => setCounterAccountId(e.target.value)}
                >
                  {!counterAccounts.length && <option value="">Không có tài khoản đối ứng</option>}
                  {counterAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountType === 'BANK' ? '[Ngân hàng]' : '[Tiền mặt]'} {acc.accountName} (
                      {acc.currentBalance.toLocaleString('vi-VN')} đ)
                    </option>
                  ))}
                </select>
              </label>
            )
          ) : (
            <>
              <label>
                Đối tượng {partyVerb}
                <select
                  disabled={isTaxPayment}
                  value={effectivePartyType}
                  onChange={(e) => handlePartyChange(e.target.value as CounterpartyType)}
                >
                  {isTaxPayment && <option value="TAX_AUTHORITY">Cơ quan thuế</option>}
                  <option value="OTHER">Khác</option>
                  <option value="CUSTOMER">Khách hàng</option>
                  <option value="SUPPLIER">Nhà cung cấp</option>
                  <option value="EMPLOYEE">Nhân viên</option>
                </select>
              </label>

              <div ref={partnerBoxRef} className="rv-partner-wrap">
                <div className="rv-line">
                  <label htmlFor="rv-partner">Tên người {partyVerb}</label>
                  {effectivePartyType === 'OTHER' && (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPartner(null);
                        setPartnerQuery('');
                        setPartnerMenuOpen(false);
                        partnerInputRef.current?.focus();
                      }}
                    >
                      Tạo mới
                    </button>
                  )}
                </div>

                {selectedPartner ? (
                  <div className="rv-selected-partner">
                    <span>
                      {selectedPartner.name}
                      {selectedPartner.subText ? ` (${selectedPartner.subText})` : ''}
                    </span>
                    <button
                      type="button"
                      aria-label="Xóa chọn đối tượng"
                      onClick={() => {
                        setSelectedPartner(null);
                        setPartnerQuery('');
                        setPartnerMenuOpen(true);
                        setTimeout(() => partnerInputRef.current?.focus(), 0);
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ) : (
                  <input
                    id="rv-partner"
                    ref={partnerInputRef}
                    type="text"
                    autoComplete="off"
                    placeholder={`Tìm người ${partyVerb}`}
                    value={partnerQuery}
                    onFocus={() => {
                      if (partnerDirectory.length > 0) setPartnerMenuOpen(true);
                    }}
                    onChange={(e) => {
                      setPartnerQuery(e.target.value);
                      setPartnerMenuOpen(true);
                    }}
                  />
                )}

                {partnerMenuOpen && !selectedPartner && filteredPartners.length > 0 && (
                  <div className="rv-partner-menu" role="listbox">
                    {filteredPartners.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          setSelectedPartner(item);
                          setPartnerQuery(item.name);
                          setPartnerMenuOpen(false);
                        }}
                      >
                        <span className="rv-partner-name">{item.name}</span>
                        {item.subText && <span className="rv-partner-sub">{item.subText}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}

          {/* Row 4 (Ngân hàng — y hệt KiotViet): Phương thức thanh toán | Tài khoản nhận/chi */}
          {isBank && (
            <>
              <label>
                Phương thức thanh toán
                <select
                  value={bankMethod}
                  onChange={(e) => setBankMethod(e.target.value as 'TRANSFER' | 'CARD')}
                >
                  <option value="TRANSFER">Chuyển khoản</option>
                  <option value="CARD">Thẻ</option>
                </select>
              </label>

              <label>
                {isPayment ? 'Tài khoản chi' : 'Tài khoản nhận'}
                <select
                  required
                  value={account?.id || ''}
                  onChange={(e) => setAccountId(e.target.value)}
                >
                  {!eligibleAccounts.length && <option value="">Chưa có tài khoản ngân hàng</option>}
                  {eligibleAccounts.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.accountName}
                      {acc.accountNumber ? ` (${acc.accountNumber})` : ''}
                      {isPayment ? ` — ${acc.currentBalance.toLocaleString('vi-VN')} đ` : ''}
                    </option>
                  ))}
                </select>
              </label>
            </>
          )}

          {/* Nếu là phiếu nộp thuế (Tiền mặt hoặc Ngân hàng) -> hiện ô mã chứng từ nộp thuế */}
          {isTaxPayment && (
            <label className="rv-wide">
              Số giấy nộp tiền / mã giao dịch *
              <input
                type="text"
                required
                placeholder="Nhập số giấy nộp tiền NSNN hoặc mã giao dịch..."
                value={reference}
                onChange={(e) => setReference(e.target.value)}
              />
            </label>
          )}

          {/* Row 5 (Full Width): Số tiền */}
          <label className="rv-wide">
            Số tiền
            <input
              required
              className="rv-amount"
              inputMode="numeric"
              placeholder="0"
              value={amount.replace(/\B(?=(\d{3})+(?!\d))/g, '.')}
              onChange={(e) =>
                setAmount(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, ''))
              }
            />
          </label>

          {/* Row 6 (Full Width): Ghi chú */}
          <label className="rv-wide">
            Ghi chú
            <textarea
              placeholder="Nhập ghi chú"
              rows={2}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>

          {/* Row 7 (Full Width): Hạch toán KQKD — ẩn khi là Chuyển/Rút hoặc Nộp thuế */}
          {!isTaxPayment && !isTransferKind && (
            <div className="rv-accounting rv-wide">
              <label>
                <input
                  type="checkbox"
                  checked={includeInAccounting}
                  onChange={(e) => setIncludeInAccounting(e.target.checked)}
                />
                <span>Hạch toán vào kết quả hoạt động kinh doanh</span>
                <span
                  className="rv-info-tip"
                  title={
                    isPayment
                      ? 'Chọn trong trường hợp đây là chi phí vận hành của cửa hàng (chi phí điện nước, mặt bằng, bảo trì,...). Không chọn trong trường hợp trả tiền hàng cho nhà cung cấp.'
                      : 'Chọn trong trường hợp đây là khoản thu nhập khác của cửa hàng. Không chọn trong trường hợp thu tiền hàng từ khách hoặc nhận tiền từ nhà cung cấp.'
                  }
                >
                  <Info size={14} />
                </span>
              </label>

              {includeInAccounting && (
                <div className="rv-accounting-bullets">
                  <div className="rv-accounting-heading">
                    {isPayment
                      ? 'Nếu hạch toán, chi phí này sẽ được ghi nhận vào:'
                      : 'Nếu hạch toán, khoản thu này sẽ được ghi nhận vào:'}
                  </div>
                  <ul>
                    <li>
                      Báo cáo kết quả kinh doanh.{' '}
                      <Link to="/store-owner/dashboard#pnl" onClick={onClose}>
                        Xem báo cáo
                      </Link>
                    </li>
                    {!isPayment && (
                      <li>
                        Sổ doanh thu bán hàng (S2a-HKD) để tính thuế GTGT, TNCN.{' '}
                        <Link to="/store-owner/tax-snapshots" onClick={onClose}>
                          Xem sổ
                        </Link>
                      </li>
                    )}
                  </ul>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="rv-error rv-wide" role="alert">
              {error}
            </div>
          )}
        </div>

        <footer>
          <button type="button" disabled={busy} className="po-btn po-btn-secondary" onClick={onClose}>
            Bỏ qua
          </button>
          <button type="submit" value="print" disabled={busy} className="po-btn po-btn-secondary">
            Lưu &amp; In
          </button>
          <button type="submit" value="save" disabled={busy} className="po-btn po-btn-primary">
            {busy ? 'Đang lưu…' : 'Lưu'}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
