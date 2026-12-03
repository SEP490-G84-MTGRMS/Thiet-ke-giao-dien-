import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, ArrowDownToLine, Banknote, BookOpen, Building2, CheckCircle2, Landmark, Loader2, Pencil, Plus, RefreshCw, RotateCcw, Search, ShieldCheck, Trash2, WalletCards, X } from 'lucide-react';
import { branchManagementApi, type BranchItemResponse } from '../../../pages/store/api/branchManagementApi';
import { financeAccountsApi, type FinanceAccountItem, type FinanceAccountType, type SaveFinanceAccountPayload, type SepayTransactionPage } from '../api/financeAccountsApi';
import { SepayVisualGuide } from '../components/SepayVisualGuide';
import { TablePagination, SortableHeader, useTableSort } from '../../../components/common';
import { AdminToast, type ToastState } from '../../admin/components';
import {
  SEPAY_SUPPORTED_BANKS,
  VIETQR_BANKS,
  buildVietQrPreviewUrl,
  isSepaySupportedBank,
  isValidBankAccountNumber,
  normalizeAccountHolderName,
  resolveBankDisplayName,
  sanitizeBankAccountNumber,
} from '../../../utils/vietQrHelper';
import './finance-accounts-settings.css';

type TabKey = 'accounts' | 'drawers' | 'rules' | 'guide' | 'history';
type BankSetupMode = 'manual' | 'sepay';
const money = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 });

const createInitialForm = (type: FinanceAccountType, branchId: string | null): SaveFinanceAccountPayload =>
  type === 'Bank'
    ? {
        accountName: '',
        accountType: 'Bank',
        branchId,
        bankCode: 'VCB',
        bankName: 'Vietcombank',
        accountNumber: '',
        accountHolderName: '',
        isDefaultForVietQr: false,
        isActive: false,
      }
    : {
        accountName: '',
        accountType: type,
        branchId,
        bankCode: undefined,
        bankName: undefined,
        accountNumber: undefined,
        accountHolderName: undefined,
        isDefaultForVietQr: false,
        isActive: true,
      };

const formatVnDateTime = (dateStr: string | null | undefined): string => {
  if (!dateStr) return '—';
  const raw = String(dateStr).trim();
  // Nếu chuỗi ISO chưa có chỉ định múi giờ (không có 'Z' hay offset '+' / '-'), thêm 'Z' vì backend lưu theo UTC
  const normalized = raw.endsWith('Z') || raw.includes('+') || (raw.includes('-') && raw.lastIndexOf('-') > 10)
    ? raw
    : `${raw.replace(' ', 'T')}Z`;
  const d = new Date(normalized);
  if (isNaN(d.getTime())) return raw;
  return d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  });
};

export function FinanceAccountsSettingsPage() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const subtabParam = searchParams.get('subtab');
  const [tab, setTab] = useState<TabKey>(subtabParam === 'guide' ? 'guide' : subtabParam === 'history' ? 'history' : 'accounts');
  const [activeBranch, setActiveBranch] = useState<{ id: string; name: string }>(() => {
    try {
      const stored = localStorage.getItem('mtgrms_active_branch');
      if (stored) {
        const parsed = JSON.parse(stored);
        return { id: parsed.id || 'ALL', name: parsed.name || 'Toàn hệ thống' };
      }
    } catch {
      // ignore
    }
    return { id: 'ALL', name: 'Toàn hệ thống' };
  });

  const [historyAccountId, setHistoryAccountId] = useState('');
  const [onlyActiveFilter, setOnlyActiveFilter] = useState(false);
  const [draftHistorySearchTerm, setDraftHistorySearchTerm] = useState('');
  const [historySearchTerm, setHistorySearchTerm] = useState('');
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(9);
  const [transactionPage, setTransactionPage] = useState<SepayTransactionPage | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState('');
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [accounts, setAccounts] = useState<FinanceAccountItem[]>([]);
  const [branches, setBranches] = useState<BranchItemResponse[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<FinanceAccountItem | null>(null);
  const [deletingItem, setDeletingItem] = useState<FinanceAccountItem | null>(null);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [bankSetupMode, setBankSetupMode] = useState<BankSetupMode>('manual');
  const [manualAccountVerified, setManualAccountVerified] = useState(false);
  const [debouncedPreviewInput, setDebouncedPreviewInput] = useState<{
    bankCode?: string;
    accountNumber: string;
    accountHolderName: string;
  } | null>(null);
  const [form, setForm] = useState<SaveFinanceAccountPayload>(() => createInitialForm('Bank', null));
  const [saving, setSaving] = useState(false);
  const [connecting, setConnecting] = useState<FinanceAccountItem | null>(null);
  const [apiToken, setApiToken] = useState('');
  const [webhookKey, setWebhookKey] = useState('');
  const [webhookUrl, setWebhookUrl] = useState('');

  // Lắng nghe sự kiện đổi chi nhánh từ thanh điều hướng trên cùng (Topbar)
  useEffect(() => {
    const handleBranchChanged = (e: Event) => {
      const detail = (e as CustomEvent<{ id: string; name: string }>).detail;
      if (detail) {
        setActiveBranch({ id: detail.id || 'ALL', name: detail.name || 'Toàn hệ thống' });
        setHistoryAccountId('');
        setHistoryPage(1);
      }
    };
    const handleStorage = (e: StorageEvent) => {
      if (e.key === 'mtgrms_active_branch' && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setActiveBranch({ id: parsed.id || 'ALL', name: parsed.name || 'Toàn hệ thống' });
          setHistoryAccountId('');
          setHistoryPage(1);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('mtgrms:branch-changed', handleBranchChanged);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener('mtgrms:branch-changed', handleBranchChanged);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const notify = (message: string, type: ToastState['type'] = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: String(Date.now()), message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), type === 'error' ? 4200 : 3200);
  };
  const load = useCallback(async () => {
    setLoading(true); setError('');
    try {
      const [items, branchResponse] = await Promise.all([financeAccountsApi.list(), branchManagementApi.getBranches({ status: 'all', pageIndex: 1, pageSize: 100 })]);
      setAccounts(items); setBranches(branchResponse.data?.items ?? []);
    } catch (caught) {
      setError((caught as { vietnameseMessage?: string }).vietnameseMessage || 'Không tải được danh sách tài khoản và két quỹ.');
    } finally { setLoading(false); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const activeBranchId = activeBranch.id !== 'ALL' ? activeBranch.id : '';
  const banks = useMemo(() => accounts.filter((x) => x.accountType === 'Bank'), [accounts]);
  const filteredBanks = useMemo(() => {
    if (!activeBranchId) return banks;
    return banks.filter((b) => !b.branchId || b.branchId === activeBranchId);
  }, [banks, activeBranchId]);

  const groupedBankAccounts = useMemo(() => {
    const listToGroup = activeBranchId
      ? banks.filter((b) => !b.branchId || b.branchId === activeBranchId)
      : banks;

    const systemBanks = listToGroup.filter((b) => !b.branchId);
    const groups: { groupName: string; items: FinanceAccountItem[] }[] = [];

    if (systemBanks.length > 0) {
      groups.push({ groupName: 'Toàn hệ thống', items: systemBanks });
    }

    branches.forEach((branch) => {
      const branchBanks = listToGroup.filter((b) => b.branchId === branch.id);
      if (branchBanks.length > 0) {
        groups.push({ groupName: branch.name, items: branchBanks });
      }
    });

    return groups;
  }, [banks, branches, activeBranchId]);

  const fetchHistory = useCallback(async () => {
    if (tab !== 'history') return;
    setHistoryLoading(true);
    setHistoryError('');
    try {
      const result = await financeAccountsApi.getSepayTransactions({
        branchId: activeBranchId || undefined,
        financeAccountId: historyAccountId || undefined,
        page: historyPage,
        pageSize: historyPageSize,
      });
      setTransactionPage(result);
    } catch {
      setTransactionPage(null);
      setHistoryError('Không tải được lịch sử chuyển khoản SePay.');
    } finally {
      setHistoryLoading(false);
    }
  }, [tab, activeBranchId, historyAccountId, historyPage, historyPageSize]);

  useEffect(() => {
    void fetchHistory();
  }, [fetchHistory]);

  const filteredHistoryItems = useMemo(() => {
    const items = transactionPage?.items ?? [];
    const q = historySearchTerm.trim().toLowerCase();
    if (!q) return items;
    return items.filter((tx) =>
      (tx.bankTransactionId || '').toLowerCase().includes(q) ||
      (tx.orderCode || '').toLowerCase().includes(q) ||
      (tx.transactionContent || '').toLowerCase().includes(q) ||
      (tx.branchName || '').toLowerCase().includes(q) ||
      (tx.accountName || '').toLowerCase().includes(q)
    );
  }, [transactionPage, historySearchTerm]);

  const { sort: txSort, handleSort: handleTxSort, sortedItems: sortedHistoryItems } = useTableSort(filteredHistoryItems, {
    transactionDate: (tx) => tx.transactionDate || '',
    bankTransactionId: (tx) => tx.bankTransactionId || '',
    orderCode: (tx) => tx.orderCode || '',
    branchName: (tx) => tx.branchName || '',
    bankName: (tx) => tx.bankName || tx.gateway || '',
    accountBranchName: (tx) => tx.accountBranchName || '',
    amountIn: (tx) => tx.amountIn ?? 0,
  });

  const drawers = useMemo(() => accounts.filter((x) => x.accountType !== 'Bank'), [accounts]);
  const availableFormBanks = bankSetupMode === 'sepay' ? SEPAY_SUPPORTED_BANKS : VIETQR_BANKS;
  const effectiveListBranchId = activeBranchId;

  const displayBanks = useMemo(() => {
    return banks
      .filter((b) => (!effectiveListBranchId || !b.branchId || b.branchId === effectiveListBranchId))
      .filter((b) => (!onlyActiveFilter || b.isActive))
      .sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0));
  }, [banks, effectiveListBranchId, onlyActiveFilter]);

  const groupedDrawers = useMemo(
    () =>
      branches
        .filter((branch) => !effectiveListBranchId || branch.id === effectiveListBranchId)
        .map((branch) => {
          const branchDrawers = drawers
            .filter((x) => x.branchId === branch.id)
            .filter((x) => !onlyActiveFilter || x.isActive);
          const safes = branchDrawers
            .filter((x) => x.accountType === 'Safe')
            .sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0));
          const tills = branchDrawers
            .filter((x) => x.accountType === 'Till')
            .sort((a, b) => (b.isActive ? 1 : 0) - (a.isActive ? 1 : 0));
          const others = branchDrawers.filter((x) => x.accountType !== 'Safe' && x.accountType !== 'Till');
          const activeSafes = safes.filter((x) => x.isActive);
          const activeTills = tills.filter((x) => x.isActive);
          return {
            branch,
            items: branchDrawers,
            safes,
            tills,
            others,
            activeSafes,
            activeTills,
          };
        })
        .filter((x) => x.items.length > 0),
    [branches, drawers, effectiveListBranchId, onlyActiveFilter]
  );

  const visibleDrawerCount = useMemo(
    () => groupedDrawers.reduce((sum, g) => sum + g.items.length, 0),
    [groupedDrawers]
  );
  const visibleAccountCount = tab === 'accounts' ? displayBanks.length : visibleDrawerCount;

  const openCreate = (type: FinanceAccountType) => {
    setEditingItem(null);
    setBankSetupMode('manual');
    setManualAccountVerified(false);
    setForm(createInitialForm(type, branches[0]?.id ?? null));
    setFormOpen(true);
  };
  const openEdit = (item: FinanceAccountItem) => {
    setEditingItem(item);
    const normalizedCode = (item.bankCode ?? 'VCB').trim().toUpperCase() === 'CTG'
      ? 'ICB'
      : (item.bankCode ?? 'VCB').trim().toUpperCase();
    const matchedBank = VIETQR_BANKS.find((b) => b.code.toUpperCase() === normalizedCode);
    setBankSetupMode('manual');
    setManualAccountVerified(true);
    setForm({
      accountName: item.accountName,
      accountType: item.accountType,
      branchId: item.branchId ?? branches[0]?.id ?? null,
      bankCode: item.accountType === 'Bank' ? (matchedBank?.code ?? normalizedCode) : undefined,
      bankName: item.accountType === 'Bank' ? (matchedBank?.shortName ?? resolveBankDisplayName(item.bankCode, item.bankName)) : undefined,
      accountNumber: item.accountType === 'Bank' ? (item.accountNumber ?? '') : undefined,
      accountHolderName: item.accountType === 'Bank' ? (item.accountHolderName ?? '') : undefined,
      isDefaultForVietQr: item.isDefaultForVietQr,
      isActive: item.isActive,
    });
    setFormOpen(true);
  };
  const isEditingLockedIdentity = Boolean(editingItem && editingItem.hasTransactions);
  const handleSelectBankSetupMode = (mode: BankSetupMode) => {
    setBankSetupMode(mode);
    setManualAccountVerified(false);
    if (mode === 'sepay' && !isSepaySupportedBank(form.bankCode)) {
      const fallback = SEPAY_SUPPORTED_BANKS[0];
      setForm((prev) => ({ ...prev, bankCode: fallback.code, bankName: fallback.shortName }));
    }
  };
  const cleanedAccountNumber = sanitizeBankAccountNumber(form.accountNumber ?? '');
  const accountNumberError =
    form.accountType === 'Bank' && !isEditingLockedIdentity && cleanedAccountNumber.length > 0 && !isValidBankAccountNumber(cleanedAccountNumber)
      ? 'Số tài khoản chỉ gồm 6–19 chữ số (không nhập chữ cái, khoảng trắng hoặc ký tự đặc biệt).'
      : '';
  const cleanedHolderName = (form.accountHolderName ?? '').trim();
  const holderNameError =
    form.accountType === 'Bank' && cleanedHolderName.length > 0 && cleanedHolderName.length < 2
      ? 'Tên chủ tài khoản tối thiểu 2 ký tự.'
      : '';
  const existingActiveBankForBranch =
    form.accountType === 'Bank' && form.branchId
      ? banks.find((b) => b.branchId === form.branchId && b.isActive && b.id !== editingItem?.id)
      : undefined;

  useEffect(() => {
    if (!formOpen || form.accountType !== 'Bank' || bankSetupMode !== 'manual' || isEditingLockedIdentity) {
      setDebouncedPreviewInput(null);
      return;
    }
    if (!isValidBankAccountNumber(cleanedAccountNumber) || cleanedHolderName.length < 2) {
      setDebouncedPreviewInput(null);
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedPreviewInput({
        bankCode: form.bankCode,
        accountNumber: cleanedAccountNumber,
        accountHolderName: cleanedHolderName,
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [formOpen, form.accountType, form.bankCode, bankSetupMode, cleanedAccountNumber, cleanedHolderName, isEditingLockedIdentity]);

  const previewQrUrl = debouncedPreviewInput
    ? buildVietQrPreviewUrl(debouncedPreviewInput)
    : null;
  const isBankSubmitDisabled =
    form.accountType === 'Bank' &&
    !isEditingLockedIdentity &&
    (!isValidBankAccountNumber(cleanedAccountNumber) ||
      cleanedHolderName.length < 2 ||
      (!editingItem && bankSetupMode === 'manual' && !manualAccountVerified));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (form.accountType === 'Bank' && !isEditingLockedIdentity) {
      if (!isValidBankAccountNumber(cleanedAccountNumber)) {
        notify('Số tài khoản ngân hàng chỉ được gồm 6 đến 19 chữ số.', 'error');
        return;
      }
      if (cleanedHolderName.length < 2) {
        notify('Tên chủ tài khoản phải từ 2 ký tự trở lên.', 'error');
        return;
      }
      if (!editingItem && bankSetupMode === 'manual' && !manualAccountVerified) {
        notify('Vui lòng kiểm tra / quét thử mã QR xem trước và tick xác nhận đúng số tài khoản.', 'error');
        return;
      }
    }
    setSaving(true);
    try {
      const isManualBank = form.accountType === 'Bank' && bankSetupMode === 'manual';
      if (editingItem) {
        const updatePayload: SaveFinanceAccountPayload = form.accountType === 'Bank'
          ? {
              ...form,
              accountType: editingItem.accountType,
              bankCode: isEditingLockedIdentity ? (editingItem.bankCode ?? form.bankCode) : form.bankCode,
              bankName: isEditingLockedIdentity ? (editingItem.bankName ?? form.bankName) : form.bankName,
              accountNumber: isEditingLockedIdentity ? (editingItem.accountNumber ?? cleanedAccountNumber) : cleanedAccountNumber,
              accountHolderName: normalizeAccountHolderName(cleanedHolderName).trim(),
              branchId: isEditingLockedIdentity ? editingItem.branchId : form.branchId,
              isDefaultForVietQr: editingItem.isDefaultForVietQr,
              isActive: editingItem.isActive,
            }
          : {
              accountName: form.accountName,
              accountType: editingItem.accountType,
              branchId: isEditingLockedIdentity ? editingItem.branchId : form.branchId,
              isDefaultForVietQr: false,
              isActive: editingItem.isActive,
            };
        const updated = await financeAccountsApi.update(editingItem.id, updatePayload);
        setFormOpen(false);
        setEditingItem(null);
        await load();
        notify(`Đã cập nhật "${updated.accountName}".`);
      } else {
        const payload: SaveFinanceAccountPayload = form.accountType === 'Bank'
          ? {
              ...form,
              accountNumber: cleanedAccountNumber,
              accountHolderName: normalizeAccountHolderName(cleanedHolderName).trim(),
              isDefaultForVietQr: isManualBank,
              isActive: isManualBank,
            }
          : {
              accountName: form.accountName,
              accountType: form.accountType,
              branchId: form.branchId,
              isDefaultForVietQr: false,
              isActive: form.isActive,
            };
        const created = await financeAccountsApi.create(payload);
        setFormOpen(false); await load();
        if (created.accountType === 'Bank') {
          if (isManualBank) {
            notify(`Đã lưu và kích hoạt "${created.accountName}" ở chế độ VietQR xác nhận thủ công.`);
          } else {
            setConnecting(created);
            notify('Đã lưu tài khoản. Nhập API Token SePay để kích hoạt gạch nợ tự động.');
          }
        }
        else notify(`Đã thêm két "${created.accountName}". Két cũ cùng loại của chi nhánh đã tự động tắt.`);
      }
    } catch (caught) { notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể lưu tài khoản/két quỹ.', 'error'); }
    finally { setSaving(false); }
  };
  const confirmDelete = async () => {
    if (!deletingItem) return;
    setSaving(true);
    try {
      await financeAccountsApi.remove(deletingItem.id);
      const removedName = deletingItem.accountName;
      setDeletingItem(null);
      await load();
      notify(`Đã xóa "${removedName}".`);
    } catch (caught) {
      notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể xóa tài khoản/két quỹ.', 'error');
    } finally {
      setSaving(false);
    }
  };
  const verifySepay = async (item: FinanceAccountItem) => {
    setVerifyingId(item.id);
    try {
      await financeAccountsApi.verifySepay(item.id);
      await load();
      notify(`Kết nối SePay của "${item.accountName}" đang hoạt động bình thường.`);
    } catch (caught) {
      await load();
      const errMsg = (caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Kết nối SePay đang bị gián đoạn.';
      notify(errMsg, 'error');
    } finally {
      setVerifyingId(null);
    }
  };
  const connect = async (event: FormEvent) => {
    event.preventDefault(); if (!connecting) return; setSaving(true);
    try { const result = await financeAccountsApi.connectSepay(connecting.id, apiToken); setWebhookKey(result.webhookAuthenticationKey ?? ''); setWebhookUrl(result.webhookUrl ?? ''); setApiToken(''); await load(); notify('Kết nối SePay thành công.'); }
    catch (caught) { notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể xác minh SePay.', 'error'); }
    finally { setSaving(false); }
  };
  const disconnectSepay = async (item: FinanceAccountItem) => {
    try {
      await financeAccountsApi.disconnectSepay(item.id);
      await load();
      notify(`Đã chuyển "${item.accountName}" sang VietQR thủ công. Cấu hình SePay vẫn được lưu để bật lại bất cứ lúc nào.`);
    } catch (caught) {
      notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể chuyển sang chế độ thủ công.', 'error');
    }
  };
  const resumeSepay = async (item: FinanceAccountItem) => {
    try {
      await financeAccountsApi.resumeSepay(item.id);
      await load();
      notify(`Đã bật lại chế độ SePay tự động cho "${item.accountName}".`);
    } catch (caught) {
      await load();
      const errCode = (caught as { response?: { data?: { errorCode?: string } } }).response?.data?.errorCode;
      if (errCode === 'SEPAY_TOKEN_REQUIRED' || errCode === 'SEPAY_VERIFICATION_FAILED') {
        setConnecting(item);
        setWebhookKey('');
        const msg = (caught as { response?: { data?: { message?: string } } }).response?.data?.message;
        notify(msg || 'Không thể xác minh lại SePay bằng token đã lưu. Vui lòng nhập lại API Token để kết nối.', 'warning');
        return;
      }
      notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể bật lại SePay.', 'error');
    }
  };
  const toggle = async (item: FinanceAccountItem) => {
    try {
      const willActivate = !item.isActive;
      await financeAccountsApi.setStatus(item.id, willActivate);
      await load();
      if (willActivate && (item.accountType === 'Safe' || item.accountType === 'Till')) {
        notify(`Đã đổi sang két "${item.accountName}". Két cũ cùng loại của chi nhánh đã tự động tắt.`);
      } else if (willActivate && item.accountType === 'Bank') {
        notify(
          item.sepayConnectionStatus === 'Connected'
            ? `Đã kích hoạt "${item.accountName}" làm tài khoản nhận VietQR tự động (SePay) của chi nhánh.`
            : `Đã kích hoạt "${item.accountName}" làm tài khoản nhận VietQR xác nhận thủ công của chi nhánh.`
        );
      } else {
        notify(willActivate ? 'Đã kích hoạt tài khoản.' : 'Đã tạm ngưng hoạt động.');
      }
    } catch (caught) {
      notify((caught as { vietnameseMessage?: string; response?: { data?: { message?: string } } }).vietnameseMessage || (caught as { response?: { data?: { message?: string } } }).response?.data?.message || 'Không thể đổi trạng thái.', 'error');
    }
  };

  return <div className="fa-settings">
    <div className="so-list-header" style={{ marginBottom: 12 }}>
      <h1 className="so-list-title">Tài khoản &amp; Két quỹ</h1>
      <div className="so-list-header-actions">
        <button className="fa-primary" onClick={() => openCreate(tab === 'drawers' ? 'Till' : 'Bank')}><Plus size={17} /> Thêm tài khoản / két</button>
      </div>
    </div>
    <nav className="fa-tabs" aria-label="Cấu hình tài chính">{([['accounts', 'Tài khoản & kết nối'], ['drawers', 'Két theo chi nhánh'], ['history', 'Lịch sử chuyển khoản'], ['guide', 'Hướng dẫn SePay']] as [TabKey, string][]).map(([key, label]) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>{label}</button>)}</nav>
    {tab === 'history' && (
      <section className="fa-card fa-transaction-history">
        <header className="fa-history-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h2>Lịch sử chuyển khoản SePay &amp; VietQR</h2>
            <span className="fa-branch-chip">
              <Building2 size={13} /> {activeBranch.name}
            </span>
          </div>
          <button type="button" className="fa-refresh-btn" onClick={() => void fetchHistory()} title="Tải lại giao dịch">
            <RotateCcw size={15} /> Làm mới
          </button>
        </header>

        <div className="so-list-filter" style={{ margin: '0 0 12px 0' }}>
          <div className="so-list-filter-row">
            <div className="so-list-filter-field">
              <label className="so-list-filter-label">Mã GD / Đơn hàng:</label>
              <div style={{ position: 'relative', flex: '1 1 0%', minWidth: 0 }}>
                <input
                  type="text"
                  value={draftHistorySearchTerm}
                  onChange={(e) => setDraftHistorySearchTerm(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      setHistorySearchTerm(draftHistorySearchTerm);
                      setHistoryPage(1);
                    }
                  }}
                  placeholder="Tìm mã GD, mã đơn, nội dung CK..."
                  className="so-list-filter-input"
                  style={{ width: '100%', minWidth: 0, boxSizing: 'border-box', paddingLeft: 28, paddingRight: draftHistorySearchTerm ? 26 : 10 }}
                />
                <Search size={14} style={{ position: 'absolute', left: 9, top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }} />
                {draftHistorySearchTerm && (
                  <button
                    type="button"
                    onClick={() => setDraftHistorySearchTerm('')}
                    style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', border: 'none', background: 'transparent', cursor: 'pointer', color: '#94a3b8', display: 'flex', padding: 2 }}
                    title="Xóa tìm kiếm"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            <div className="so-list-filter-field">
              <label className="so-list-filter-label">Tài khoản:</label>
              <select
                className={`so-list-filter-select ${historyAccountId ? 'so-list-filter-select--active' : ''}`}
                style={{ flex: '1 1 0%', minWidth: 0, width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden', textOverflow: 'ellipsis' }}
                value={historyAccountId}
                onChange={(e) => {
                  setHistoryAccountId(e.target.value);
                  setHistoryPage(1);
                }}
              >
                <option value="">
                  {activeBranchId
                    ? `-- Toàn bộ tài khoản của ${activeBranch.name} (${filteredBanks.length} TK) --`
                    : `-- Toàn bộ tài khoản ngân hàng (${banks.length} TK) --`}
                </option>
                {groupedBankAccounts.map(({ groupName, items }) => (
                  <optgroup key={groupName} label={`Chi nhánh: ${groupName}`}>
                    {items.map((bank) => (
                      <option key={bank.id} value={bank.id}>
                        {bank.accountName} · {bank.maskedAccountNumber || bank.bankName} (TK: {bank.branchName || 'Toàn hệ thống'})
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="so-list-filter-actions" style={{ marginLeft: 'auto', display: 'flex', gap: 8 }}>
              <button
                type="button"
                className="so-list-filter-search"
                onClick={() => {
                  setHistorySearchTerm(draftHistorySearchTerm);
                  setHistoryPage(1);
                  void fetchHistory();
                }}
              >
                <Search size={13} /> Tìm kiếm
              </button>
              <button
                type="button"
                className="so-list-filter-reset"
                disabled={!historyAccountId && !historySearchTerm && !draftHistorySearchTerm}
                onClick={() => {
                  setHistoryAccountId('');
                  setDraftHistorySearchTerm('');
                  setHistorySearchTerm('');
                  setHistoryPage(1);
                }}
              >
                <RotateCcw size={13} /> Đặt lại
              </button>
            </div>
          </div>
        </div>

        <div className="fa-table-container">
          <table className="fa-table">
            <thead>
              <tr>
                <th style={{ width: 140 }}>
                  <SortableHeader label="Thời gian" active={txSort.key === 'transactionDate'} direction={txSort.direction} onClick={() => handleTxSort('transactionDate')} />
                </th>
                <th style={{ width: 145 }}>
                  <SortableHeader label="Mã GD Ngân hàng" active={txSort.key === 'bankTransactionId'} direction={txSort.direction} onClick={() => handleTxSort('bankTransactionId')} />
                </th>
                <th style={{ width: 125 }}>
                  <SortableHeader label="Đơn hàng" active={txSort.key === 'orderCode'} direction={txSort.direction} onClick={() => handleTxSort('orderCode')} />
                </th>
                <th style={{ width: 135 }}>
                  <SortableHeader label="Điểm bán" active={txSort.key === 'branchName'} direction={txSort.direction} onClick={() => handleTxSort('branchName')} />
                </th>
                <th style={{ width: 185 }}>
                  <SortableHeader label="Tài khoản nhận" active={txSort.key === 'bankName'} direction={txSort.direction} onClick={() => handleTxSort('bankName')} />
                </th>
                <th style={{ width: 135 }}>
                  <SortableHeader label="Chi nhánh TK" active={txSort.key === 'accountBranchName'} direction={txSort.direction} onClick={() => handleTxSort('accountBranchName')} />
                </th>
                <th>Nội dung chuyển khoản</th>
                <th style={{ width: 125, textAlign: 'right' }}>
                  <SortableHeader label="Số tiền vào" align="right" active={txSort.key === 'amountIn'} direction={txSort.direction} onClick={() => handleTxSort('amountIn')} />
                </th>
                <th style={{ width: 100, textAlign: 'center' }}>Đối soát</th>
              </tr>
            </thead>
            <tbody>
              {historyLoading ? (
                <tr>
                  <td colSpan={9} className="fa-table-state">
                    <Loader2 className="spin" size={20} /> Đang tải danh sách giao dịch...
                  </td>
                </tr>
              ) : historyError ? (
                <tr>
                  <td colSpan={9} className="fa-table-state error">
                    <AlertTriangle size={18} /> {historyError}
                  </td>
                </tr>
              ) : sortedHistoryItems.length > 0 ? (
                sortedHistoryItems.map((tx) => (
                  <tr key={tx.id}>
                    <td>
                      <span className="fa-tx-date">
                        {formatVnDateTime(tx.transactionDate)}
                      </span>
                    </td>
                    <td>
                      <span className="fa-tx-code" title={tx.bankTransactionId}>
                        {tx.bankTransactionId}
                      </span>
                    </td>
                    <td>
                      {tx.orderCode ? (
                        <span className="fa-order-badge" title={`Đơn hàng: ${tx.orderCode}`}>
                          {tx.orderCode}
                        </span>
                      ) : (
                        <span className="fa-muted-dash">—</span>
                      )}
                    </td>
                    <td style={{ fontSize: 12.5, color: '#334155', fontWeight: 500 }}>
                      {tx.branchName || 'Toàn hệ thống'}
                    </td>
                    <td>
                      <div className="fa-acc-cell">
                        <div className="fa-acc-title">
                          <strong>{tx.bankName || tx.gateway || 'Ngân hàng'}</strong>
                          <span className="fa-acc-number">{tx.accountNumber ? `•••• ${tx.accountNumber.slice(-4)}` : (tx.accountName || '')}</span>
                        </div>
                        {tx.accountHolderName && (
                          <span className="fa-acc-holder">{tx.accountHolderName}</span>
                        )}
                      </div>
                    </td>
                    <td style={{ fontSize: 12.5, color: '#475569' }}>
                      {tx.accountBranchName || 'Toàn hệ thống'}
                    </td>
                    <td>
                      <div className="fa-content-cell" title={tx.transactionContent}>
                        {tx.transactionContent}
                      </div>
                    </td>
                    <td style={{ textAlign: 'right', fontFamily: 'var(--font-mono, monospace)' }}>
                      <span className="fa-amount-cell">+{money.format(tx.amountIn)}</span>
                    </td>
                    <td style={{ textAlign: 'center' }}>
                      <span className="fa-status-pill">
                        <CheckCircle2 size={12} /> SePay
                      </span>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={9} className="fa-table-state">
                    <div style={{ display: 'inline-flex', flexDirection: 'column', alignItems: 'center', gap: 6 }}>
                      <WalletCards size={24} style={{ margin: 0 }} />
                      <span>Chưa có giao dịch SePay nào cho bộ lọc này.</span>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <TablePagination
          currentPage={historyPage}
          pageSize={historyPageSize}
          totalItems={historySearchTerm.trim() ? filteredHistoryItems.length : (transactionPage?.totalCount ?? 0)}
          pageSizeOptions={[9, 18, 27, 45]}
          onPageChange={(page) => setHistoryPage(page)}
          onPageSizeChange={(size) => {
            setHistoryPageSize(size);
            setHistoryPage(1);
          }}
          itemLabel="giao dịch"
          isLoading={historyLoading}
        />
      </section>
    )}
    {loading ? <div className="fa-state"><Loader2 className="spin" /> Đang tải cấu hình...</div> : error ? <div className="fa-state error"><AlertTriangle /> <span>{error}</span><button onClick={() => void load()}>Thử lại</button></div> : tab === 'guide' ? <section className="fa-card" style={{ padding: '20px 24px' }}><SepayVisualGuide /></section> : tab === 'history' ? null : <div className="fa-layout"><section className="fa-card"><header><div><h2>{tab === 'accounts' ? `Tài khoản ngân hàng (${displayBanks.length})` : `Két quỹ theo chi nhánh (${visibleDrawerCount})`}</h2><p>{tab === 'accounts' ? 'Mỗi chi nhánh sử dụng 01 tài khoản ngân hàng hoạt động để nhận VietQR.' : 'Mỗi chi nhánh duy trì 01 Két quầy và 01 Két sắt đang hoạt động.'}</p></div><button onClick={() => openCreate(tab === 'accounts' ? 'Bank' : 'Till')}><Plus size={15} /> Thêm</button></header><div className="fa-inline-filter"><span className="fa-active-branch-pill"><Building2 size={13} /><span>{activeBranchId ? (branches.find((b) => b.id === activeBranchId)?.name || 'Chi nhánh đang chọn') : 'Toàn hệ thống'}</span></span><label className="fa-inline-filter-check"><input type="checkbox" checked={onlyActiveFilter} onChange={(e) => setOnlyActiveFilter(e.target.checked)} /><span>Chỉ hiện đang hoạt động</span></label></div>{visibleAccountCount === 0 ? <div className="fa-empty"><WalletCards /><b>Chưa có dữ liệu phù hợp</b><span>{onlyActiveFilter ? 'Thử bỏ lọc để xem cả các mục đang tạm ngưng.' : `Thêm ${tab === 'accounts' ? 'tài khoản ngân hàng' : 'két quỹ'} đầu tiên để bắt đầu.`}</span></div> : tab === 'accounts' ? <div className="fa-list fa-list--scrollable">{displayBanks.map((item) => <AccountRow key={item.id} item={item} isVerifyingSepay={verifyingId === item.id} onConnect={() => { setConnecting(item); setWebhookKey('') }} onDisconnectSepay={() => void disconnectSepay(item)} onResumeSepay={() => void resumeSepay(item)} onVerifySepay={() => void verifySepay(item)} onEdit={!item.hasTransactions ? () => openEdit(item) : undefined} onDelete={item.canDelete ? () => setDeletingItem(item) : undefined} onToggle={() => void toggle(item)} />)}</div> : <div className="fa-list fa-list--scrollable">{groupedDrawers.map(({ branch, safes, tills, others, activeSafes, activeTills }) => <div className="fa-branch" key={branch.id} style={{ marginBottom: 14 }}><h3><Building2 size={14} />{branch.name}<span style={{ fontSize: 11, fontWeight: 600 }}>{activeSafes.length > 0 ? '01 Két sắt' : 'Chưa có két sắt'} · {activeTills.length > 0 ? '01 Két quầy' : 'Chưa có két quầy'}</span></h3>{(activeSafes.length > 1 || activeTills.length > 1) && <div style={{ padding: '6px 14px', backgroundColor: '#fffbeb', borderBottom: '1px solid #fef3c7', fontSize: 11.5, color: '#92400e', display: 'flex', alignItems: 'center', gap: 6 }}><AlertTriangle size={13} className="shrink-0 text-amber-600" /><span>Chi nhánh đang có nhiều hơn 01 két cùng loại hoạt động. Bấm "Đổi sang két này" để hệ thống tự tắt két còn lại.</span></div>}<div className="fa-list">{safes.length > 0 && <><div className="fa-drawer-section-title safe"><ShieldCheck size={13} /><span>Két sắt chi nhánh</span></div>{safes.map((item) => <AccountRow key={item.id} item={item} onConnect={() => { }} onEdit={!item.hasTransactions ? () => openEdit(item) : undefined} onDelete={item.canDelete ? () => setDeletingItem(item) : undefined} onToggle={() => void toggle(item)} onDeposit={() => navigate('/cashbook')} />)}</>}{tills.length > 0 && <><div className="fa-drawer-section-title till"><Banknote size={13} /><span>Két quầy bán hàng</span></div>{tills.map((item) => <AccountRow key={item.id} item={item} onConnect={() => { }} onEdit={!item.hasTransactions ? () => openEdit(item) : undefined} onDelete={item.canDelete ? () => setDeletingItem(item) : undefined} onToggle={() => void toggle(item)} />)}</>}{others.length > 0 && others.map((item) => <AccountRow key={item.id} item={item} onConnect={() => { }} onEdit={!item.hasTransactions ? () => openEdit(item) : undefined} onDelete={item.canDelete ? () => setDeletingItem(item) : undefined} onToggle={() => void toggle(item)} />)}</div></div>)}</div>}</section><aside className="fa-card fa-guide"><h2>{tab === 'accounts' ? 'Lưu ý' : 'Lưu ý két'}</h2>{tab === 'accounts' ? <><ol><li><b>VietQR thủ công</b><span>Dùng ngay. Kiểm tra tiền về rồi bấm xác nhận trên POS.</span></li><li><b>SePay tự động</b><span>Kết nối API Token để tự gạch nợ và phát loa.</span></li><li><b>Sửa / Xóa</b><span>Chỉ sửa hoặc xóa khi tài khoản chưa phát sinh giao dịch.</span></li></ol><button type="button" onClick={() => setGuideModalOpen(true)} className="fa-guide-btn"><BookOpen size={13} /><span>Hướng dẫn SePay</span></button></> : <p>Két chưa phát sinh giao dịch có thể sửa hoặc xóa. Két đã có giao dịch chỉ được tạm ngưng; không thể tắt két đang có ca POS mở.</p>}</aside></div>}
    {formOpen && <Modal title={editingItem ? (form.accountType === 'Bank' ? 'Sửa tài khoản ngân hàng' : 'Sửa két quỹ') : (form.accountType === 'Bank' ? 'Thêm tài khoản ngân hàng' : 'Thêm két quỹ')} onClose={() => { setFormOpen(false); setEditingItem(null); }}><form onSubmit={submit} className="fa-form">{isEditingLockedIdentity && <div className="fa-branch-replace-note wide"><AlertTriangle size={15} /><span>Tài khoản/két này đã phát sinh giao dịch nên chỉ cho phép sửa tên nhận diện{form.accountType === 'Bank' ? ' và tên chủ tài khoản' : ''}.</span></div>}<label>Tên nhận diện<input required value={form.accountName} onChange={e => setForm({ ...form, accountName: e.target.value })} /></label><label>Loại<select disabled={Boolean(editingItem)} value={form.accountType} onChange={e => { const nextType = e.target.value as FinanceAccountType; const nextBase = createInitialForm(nextType, form.branchId ?? branches[0]?.id ?? null); setForm({ ...nextBase, accountName: form.accountName }); }}><option value="Bank">Tài khoản ngân hàng</option><option value="Till">Két quầy (Bán hàng POS)</option><option value="Safe">Két sắt (Bảo mật chi nhánh)</option></select></label>{form.accountType === 'Bank' ? <>{!editingItem && <div className="fa-mode-picker wide"><span className="fa-mode-picker-label">Hình thức xác nhận</span><div className="fa-mode-picker-grid"><button type="button" className={`fa-mode-option ${bankSetupMode === 'manual' ? 'active' : ''}`} onClick={() => handleSelectBankSetupMode('manual')}><b>VietQR thủ công</b><small>Tự xác nhận khi nhận tiền</small></button><button type="button" className={`fa-mode-option ${bankSetupMode === 'sepay' ? 'active' : ''}`} onClick={() => handleSelectBankSetupMode('sepay')}><b>SePay tự động</b><small>Tự gạch nợ qua SePay ({SEPAY_SUPPORTED_BANKS.length} ngân hàng)</small></button></div></div>}<label>Ngân hàng<select disabled={isEditingLockedIdentity} value={form.bankCode ?? 'VCB'} onChange={e => { const b = availableFormBanks.find(x => x.code === e.target.value); setManualAccountVerified(false); setForm({ ...form, bankCode: b?.code, bankName: b?.shortName }) }}>{availableFormBanks.map(b => <option key={b.code} value={b.code}>{b.shortName.toUpperCase() === b.code.toUpperCase() ? b.shortName : `${b.shortName} (${b.code})`}</option>)}</select></label><label>Số tài khoản<input required disabled={isEditingLockedIdentity} inputMode="numeric" maxLength={19} placeholder="6–19 chữ số" value={form.accountNumber ?? ''} onChange={e => { setManualAccountVerified(false); setForm({ ...form, accountNumber: sanitizeBankAccountNumber(e.target.value) }) }} />{accountNumberError && <span className="fa-field-error">{accountNumberError}</span>}</label><label className="wide">Chủ tài khoản<input required maxLength={100} placeholder="NGUYEN VAN A" value={form.accountHolderName ?? ''} onChange={e => { setManualAccountVerified(false); setForm({ ...form, accountHolderName: normalizeAccountHolderName(e.target.value) }) }} />{holderNameError && <span className="fa-field-error">{holderNameError}</span>}</label><label className="wide">Chi nhánh<select required disabled={isEditingLockedIdentity} value={form.branchId ?? ''} onChange={e => setForm({ ...form, branchId: e.target.value || null })}>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>{!editingItem && existingActiveBankForBranch && <div className="fa-branch-replace-note wide"><AlertTriangle size={15} /><span>Chi nhánh này đang dùng <b>{existingActiveBankForBranch.accountName}</b> ({resolveBankDisplayName(existingActiveBankForBranch.bankCode, existingActiveBankForBranch.bankName)} · {existingActiveBankForBranch.maskedAccountNumber}). Kích hoạt tài khoản mới sẽ tự tạm ngưng tài khoản cũ.</span></div>}{!editingItem && bankSetupMode === 'manual' && previewQrUrl && <div className="fa-qr-preview-box wide"><img src={previewQrUrl} alt="VietQR xem trước" className="fa-qr-preview-img" /><div className="fa-qr-preview-info"><b>Quét thử mã QR</b><p>Mở app ngân hàng quét thử để kiểm tra đúng tên chủ tài khoản <b>{cleanedHolderName}</b>.</p><label className="fa-qr-confirm-check"><input type="checkbox" checked={manualAccountVerified} onChange={e => setManualAccountVerified(e.target.checked)} /><span>Xác nhận đúng số tài khoản</span></label></div></div>}</> : <label>Chi nhánh<select required disabled={isEditingLockedIdentity} value={form.branchId ?? ''} onChange={e => setForm({ ...form, branchId: e.target.value })}>{branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}</select></label>}{form.accountType === 'Bank' ? null : form.accountType === 'Safe' ? <div className="fa-form-note wide"><ShieldCheck size={17} /> <b>Két sắt:</b> Cất giữ tiền nộp ca, chốt doanh thu và chi đổi trả/nhập hàng.</div> : <div className="fa-form-note wide"><Banknote size={17} /> <b>Két quầy:</b> Dùng cho nhân viên mở ca và thu tiền mặt tại quầy POS.</div>}<footer className="wide"><button type="button" onClick={() => { setFormOpen(false); setEditingItem(null); }}>Hủy</button><button className="fa-primary" disabled={saving || isBankSubmitDisabled}>{saving ? <Loader2 className="spin" size={16} /> : null} {editingItem ? 'Lưu thay đổi' : form.accountType === 'Bank' ? (bankSetupMode === 'manual' ? 'Lưu tài khoản' : 'Lưu & kết nối SePay') : 'Lưu'}</button></footer></form></Modal>}
    {deletingItem && <Modal title="Xác nhận xóa tài khoản / két quỹ" onClose={() => setDeletingItem(null)}><div style={{ padding: '16px 20px', display: 'flex', flexDirection: 'column', gap: 16 }}><p style={{ margin: 0, fontSize: 13.5, color: '#334155', lineHeight: 1.55 }}>Bạn có chắc muốn xóa <b>{deletingItem.accountName}</b>{deletingItem.accountType === 'Bank' ? ` (${resolveBankDisplayName(deletingItem.bankCode, deletingItem.bankName)} · ${deletingItem.maskedAccountNumber ?? ''})` : ''} không? Tài khoản này chưa phát sinh giao dịch nào.</p><div className="fa-confirm-footer"><button type="button" className="fa-btn-cancel" onClick={() => setDeletingItem(null)} disabled={saving}>Hủy</button><button type="button" className="fa-btn-danger" onClick={() => void confirmDelete()} disabled={saving}>{saving ? <Loader2 className="spin" size={14} /> : <Trash2 size={14} />} Xóa tài khoản</button></div></div></Modal>}
    {connecting && <Modal title="Kết nối SePay" onClose={() => { setConnecting(null); setWebhookKey(''); setWebhookUrl('') }}>{webhookKey ? <div className="fa-success"><CheckCircle2 /><h3>Kết nối thành công</h3><p>Tạo Webhook kiểu “Có tiền vào”, xác thực API Key bằng thông tin dưới đây. Khóa chỉ hiển thị trong lần kết nối này.</p><small>Webhook URL</small><code>{webhookUrl}</code><small>Authentication API Key</small><code>{webhookKey}</code><button className="fa-primary" onClick={() => { void navigator.clipboard.writeText(`${webhookUrl}\n${webhookKey}`); notify('Đã sao chép cấu hình webhook.') }}>Sao chép cấu hình</button></div> : <form className="fa-connect" onSubmit={connect}><p>Tài khoản: <b>{connecting.accountName}</b> · {connecting.maskedAccountNumber}</p><div><div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4 }}><label style={{ margin: 0 }}>API Token SePay</label><button type="button" onClick={() => setGuideModalOpen(true)} style={{ border: 0, background: 'none', color: '#087e78', fontSize: 10, fontWeight: 600, cursor: 'pointer', textDecoration: 'underline' }}>Xem ảnh hướng dẫn lấy token →</button></div><input type="password" required autoFocus value={apiToken} onChange={e => setApiToken(e.target.value)} placeholder="Nhập API Token từ SePay" /></div><div className="fa-form-note"><ShieldCheck size={17} /> Token được gửi tới backend để kiểm tra. Webhook nhận tiền: <b>https://thviet.store/api/payments/sepay-webhook</b></div><footer><button type="button" onClick={() => setConnecting(null)}>Hủy</button><button className="fa-primary" disabled={saving}>{saving ? <Loader2 className="spin" size={16} /> : null} Kiểm tra & kết nối</button></footer></form>}</Modal>}
    {guideModalOpen && <Modal title="Cẩm nang hướng dẫn kết nối SePay" wide onClose={() => setGuideModalOpen(false)}><div style={{ padding: '16px 20px', maxHeight: '75vh', overflowY: 'auto' }}><SepayVisualGuide compact /></div></Modal>}
    {toast && (
      <AdminToast
        toast={toast}
        onClose={() => {
          if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
          setToast(null);
        }}
      />
    )}
  </div>;
}

function AccountRow({
  item,
  isVerifyingSepay,
  onConnect,
  onDisconnectSepay,
  onResumeSepay,
  onVerifySepay,
  onEdit,
  onDelete,
  onToggle,
  onDeposit,
}: {
  item: FinanceAccountItem;
  isVerifyingSepay?: boolean;
  onConnect: () => void;
  onDisconnectSepay?: () => void;
  onResumeSepay?: () => void;
  onVerifySepay?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onToggle: () => void;
  onDeposit?: () => void;
}) {
  const isBank = item.accountType === 'Bank';
  const isSafe = item.accountType === 'Safe';
  const isTill = item.accountType === 'Till';
  const isSepayConnected = item.sepayConnectionStatus === 'Connected';
  const isSepayPaused = item.sepayConnectionStatus === 'Paused';
  const isSepayError = item.sepayConnectionStatus === 'Error';
  const canConnectSepay = isBank && !isSepayConnected && !isSepayPaused && isSepaySupportedBank(item.bankCode);
  const displayBankName = isBank ? resolveBankDisplayName(item.bankCode, item.bankName) : '';

  return (
    <article className={`fa-row ${isBank ? 'fa-row--bank' : 'fa-row--drawer'} ${!item.isActive ? 'fa-row--inactive' : ''}`}>
      <div className={`fa-icon ${isBank ? 'bank' : isSafe ? 'safe' : 'till'}`}>
        {isBank ? <Landmark /> : isSafe ? <ShieldCheck /> : <Banknote />}
      </div>
      <div className="fa-row-main">
        <div className="fa-row-title">
          <b>{item.accountName}</b>
          {isBank ? (
            <span className={`fa-status ${isSepayConnected ? 'ok' : isSepayError ? 'err' : item.isActive ? 'manual' : 'wait'}`}>
              {isSepayConnected ? 'SePay tự động' : isSepayError ? 'Lỗi SePay' : item.isActive ? 'VietQR thủ công' : 'Tạm ngưng'}
            </span>
          ) : item.isActive ? (
            <span className="fa-status-pill-active">Đang hoạt động</span>
          ) : (
            <span className="fa-status-pill-inactive">Tạm ngưng</span>
          )}
        </div>
        {isBank ? (
          <div className="fa-row-meta">
            {!item.accountName.toLowerCase().includes(displayBankName.toLowerCase()) && (
              <span>{displayBankName}</span>
            )}
            <span>{item.maskedAccountNumber ?? 'Chưa có STK'}</span>
            {item.accountHolderName && <span>{item.accountHolderName}</span>}
          </div>
        ) : (
          <div className="fa-account-subtext">
            {isSafe && 'Tiền nộp ca, chốt doanh thu & chi đổi trả/nhập hàng.'}
            {isTill && 'Nhân viên mở ca & thu tiền mặt tại quầy POS.'}
          </div>
        )}
        {isBank && isSepayError && (
          <div style={{ fontSize: 11.5, color: '#dc2626', marginTop: 3, display: 'flex', alignItems: 'center', gap: 4 }}>
            <AlertTriangle size={12} />
            <span>Không kết nối được SePay</span>
          </div>
        )}
      </div>
      {isBank && (
        <div className="fa-row-col fa-row-col--branch">
          <span className="fa-row-col-label">Chi nhánh</span>
          <span className="fa-row-col-value" title={item.branchName || 'Toàn hệ thống'}>
            {item.branchName || 'Toàn hệ thống'}
          </span>
        </div>
      )}
      <div className="fa-row-col fa-row-col--balance">
        <span className="fa-row-col-label">Số dư</span>
        <strong className="fa-row-col-amount">{money.format(item.currentBalance)}</strong>
      </div>
      <div className="fa-row-actions">
        {canConnectSepay && (
          <button type="button" className="fa-primary" onClick={onConnect}>{isSepayError ? 'Kết nối lại SePay' : 'Kết nối SePay'}</button>
        )}
        {isBank && isSepayPaused && onResumeSepay && (
          <button
            type="button"
            className="fa-primary"
            onClick={onResumeSepay}
            title="Xác minh lại token với SePay và bật lại chế độ tự động"
          >
            Bật lại SePay
          </button>
        )}
        {isBank && isSepayConnected && onVerifySepay && (
          <button
            type="button"
            className="fa-icon-btn"
            disabled={isVerifyingSepay}
            onClick={onVerifySepay}
            title="Kiểm tra nhanh kết nối SePay"
            aria-label="Kiểm tra kết nối SePay"
          >
            <RefreshCw size={13} className={isVerifyingSepay ? 'spin' : ''} />
          </button>
        )}
        {isBank && isSepayConnected && onDisconnectSepay && (
          <button
            type="button"
            className="subtle"
            onClick={onDisconnectSepay}
            title="Chuyển sang VietQR thủ công — cấu hình SePay vẫn được lưu để bật lại bằng 1 click"
          >
            Chuyển thủ công
          </button>
        )}
        {isSafe && item.isActive && onDeposit && (
          <button
            type="button"
            className="subtle"
            onClick={onDeposit}
            title="Mở Sổ Quỹ để lập phiếu nạp thêm tiền/bổ sung vốn vào két sắt"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <ArrowDownToLine size={13} />
            <span>Nạp tiền két</span>
          </button>
        )}
        <button
          type="button"
          className={item.isActive ? 'subtle' : 'fa-btn-switch'}
          onClick={onToggle}
          title={
            item.isActive
              ? (isBank ? 'Tạm ngưng tài khoản ngân hàng này' : 'Tạm ngưng két này')
              : isBank
              ? 'Kích hoạt tài khoản này làm tài khoản nhận VietQR chính của chi nhánh (tài khoản Bank khác cùng chi nhánh sẽ tự tắt)'
              : 'Bấm để đổi sang két này (két cùng loại đang hoạt động sẽ tự động tắt)'
          }
        >
          {item.isActive ? 'Tạm ngưng' : isBank ? 'Kích hoạt' : 'Đổi sang két này'}
        </button>
        {onEdit && (
          <button
            type="button"
            className="fa-icon-btn"
            onClick={onEdit}
            title={item.hasTransactions ? 'Sửa tên nhận diện (đã phát sinh giao dịch)' : 'Sửa thông tin tài khoản / két quỹ'}
            aria-label="Sửa"
          >
            <Pencil size={13} />
          </button>
        )}
        {onDelete && (
          <button
            type="button"
            className="fa-icon-btn danger"
            onClick={onDelete}
            title="Xóa tài khoản/két quỹ chưa phát sinh giao dịch"
            aria-label="Xóa"
          >
            <Trash2 size={13} />
          </button>
        )}
      </div>
    </article>
  );
}
function Modal({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) { return <div className="fa-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}><section className="fa-modal" role="dialog" aria-modal="true" style={wide ? { width: 'min(880px, 96vw)' } : undefined}><header><h2>{title}</h2><button onClick={onClose} aria-label="Đóng"><X /></button></header>{children}</section></div> }
