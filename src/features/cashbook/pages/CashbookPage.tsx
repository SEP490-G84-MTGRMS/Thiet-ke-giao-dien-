import { useCallback, useEffect, useRef, useState } from 'react';
import type { FC } from 'react';
import {
  Ban,
  Banknote,
  Calendar,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  Info,
  Landmark,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Search,
  Wallet,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import type {
  CashAccount,
  CashbookAccountingMode,
  CashbookFilterParams,
  CashbookSummaryKPI,
  CashFundTab,
  CreatePaymentDTO,
  CreateReceiptDTO,
  FundTransferDTO,
  LedgerTransaction,
} from '../types/cashbook.types';
import { cashbookService } from '../services/cashbookService';
import { CashVoucherDialog } from '../components/CashVoucherDialog';
import { PrintReceiptModal } from '../components/PrintReceiptModal';
import { AdminToast, type ToastState } from '../../admin/components/common/AdminToast';
import '../../purchase-order/purchase-order.css';
import '../../../styles/so-list-page.css';

interface DraftCashFilters {
  keyword: string;
  transactionType: 'ALL' | 'RECEIPT' | 'PAYMENT';
  accountingMode: CashbookAccountingMode;
  startDate: string;
  endDate: string;
}

function getDefaultMonthRange(): { startDate: string; endDate: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = now.getMonth();
  const lastDay = new Date(y, m + 1, 0).getDate();
  return {
    startDate: `${y}-${String(m + 1).padStart(2, '0')}-01`,
    endDate: `${y}-${String(m + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`,
  };
}

function isIncludedInTax(tx: LedgerTransaction): boolean {
  return tx.taxTreatment === 'TaxableRevenue' || tx.taxTreatment === 'DeductibleExpense';
}

function formatVnd(amount: number): string {
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * Simplified Cashbook page tailored for small teams and clean tax-book linkage (S2e-HKD).
 */
export const CashbookPage: FC = () => {
  const defaultRange = getDefaultMonthRange();
  const [activeFund, setActiveFund] = useState<CashFundTab>('ALL');
  const [branchId, setBranchId] = useState<string>(() => {
    try {
      const stored = localStorage.getItem('mtgrms_active_branch');
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed?.id) return parsed.id;
      }
    } catch {
      // Ignore invalid stored branch
    }
    return 'ALL';
  });

  const [draftFilters, setDraftFilters] = useState<DraftCashFilters>({
    keyword: '',
    transactionType: 'ALL',
    accountingMode: 'ALL',
    startDate: defaultRange.startDate,
    endDate: defaultRange.endDate,
  });

  const [appliedFilters, setAppliedFilters] = useState<DraftCashFilters>({
    keyword: '',
    transactionType: 'ALL',
    accountingMode: 'ALL',
    startDate: defaultRange.startDate,
    endDate: defaultRange.endDate,
  });

  const [accounts, setAccounts] = useState<CashAccount[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [summary, setSummary] = useState<CashbookSummaryKPI>({
    totalOpeningBalance: 0,
    totalReceipts: 0,
    totalPayments: 0,
    totalClosingBalance: 0,
    totalCashInDrawers: 0,
    totalBankDeposits: 0,
    totalSafeDepositBalance: 0,
  });

  const [pageIndex, setPageIndex] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [isLoading, setIsLoading] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [voucherDialog, setVoucherDialog] = useState<{
    mode: 'RECEIPT' | 'PAYMENT';
    fundType: 'CASH' | 'BANK';
  } | null>(null);
  const [openFundMenu, setOpenFundMenu] = useState<'RECEIPT' | 'PAYMENT' | null>(null);
  const actionsWrapRef = useRef<HTMLDivElement>(null);
  const [printTx, setPrintTx] = useState<LedgerTransaction | null>(null);
  const [detailTx, setDetailTx] = useState<LedgerTransaction | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const [isVoiding, setIsVoiding] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  useEffect(() => {
    if (!openFundMenu) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!actionsWrapRef.current?.contains(e.target as Node)) setOpenFundMenu(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenFundMenu(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [openFundMenu]);

  const handleOpenVoucher = (mode: 'RECEIPT' | 'PAYMENT') => {
    if (activeFund === 'ALL') {
      setOpenFundMenu((prev) => (prev === mode ? null : mode));
      return;
    }
    setOpenFundMenu(null);
    setVoucherDialog({ mode, fundType: activeFund });
  };

  useEffect(() => {
    const onBranchChange = (event: Event) => {
      const next = (event as CustomEvent<{ id?: string }>).detail;
      if (next?.id) {
        setBranchId(next.id);
        setPageIndex(1);
      }
    };
    window.addEventListener('mtgrms:branch-changed', onBranchChange);
    return () => window.removeEventListener('mtgrms:branch-changed', onBranchChange);
  }, []);

  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
      setToast({ id: `cb-${Date.now()}`, message, type });
    },
    []
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const branchParam = branchId !== 'ALL' ? branchId : undefined;
      const filterParams: CashbookFilterParams = {
        branchId,
        fundType: activeFund,
        accountingMode: appliedFilters.accountingMode,
        transactionType: appliedFilters.transactionType,
        searchQuery: appliedFilters.keyword,
        startDate: appliedFilters.startDate || undefined,
        endDate: appliedFilters.endDate || undefined,
      };

      const [accs, kpi] = await Promise.all([
        cashbookService.getCashAccounts(branchParam),
        cashbookService.getSummaryKPI(branchParam, {
          fundType: activeFund,
          startDate: appliedFilters.startDate || undefined,
          endDate: appliedFilters.endDate || undefined,
        }),
      ]);

      const txRes = await cashbookService.getTransactions(filterParams, pageIndex, pageSize, accs);
      setAccounts(accs);
      setSummary(kpi);
      setTransactions(txRes.items);
      setTotalItems(txRes.totalItems);
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Không tải được dữ liệu sổ quỹ.');
    } finally {
      setIsLoading(false);
    }
  }, [activeFund, appliedFilters, branchId, pageIndex, pageSize]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSearch = () => {
    setAppliedFilters({ ...draftFilters });
    setPageIndex(1);
  };

  const handleReset = () => {
    const resetState: DraftCashFilters = {
      keyword: '',
      transactionType: 'ALL',
      accountingMode: 'ALL',
      startDate: defaultRange.startDate,
      endDate: defaultRange.endDate,
    };
    setDraftFilters(resetState);
    setAppliedFilters(resetState);
    setPageIndex(1);
  };

  const handleCreateReceipt = async (dto: CreateReceiptDTO, key: string, print = false) => {
    const created = await cashbookService.createReceipt(dto, key);
    if (print) setPrintTx(created);
    showToast(`Đã lập phiếu thu ${created.transactionCode}.`);
    void loadData();
  };

  const handleCreatePayment = async (dto: CreatePaymentDTO, key: string, print = false) => {
    const created = await cashbookService.createPayment(dto, key);
    if (print) setPrintTx(created);
    showToast(`Đã lập phiếu chi ${created.transactionCode}.`);
    void loadData();
  };

  const handleInternalTransfer = async (dto: FundTransferDTO, key: string, print = false) => {
    const { payment } = await cashbookService.transferFunds(dto, key);
    if (print) setPrintTx(payment);
    showToast(`Đã chuyển quỹ ${dto.amount.toLocaleString('vi-VN')} đ thành công.`);
    void loadData();
  };

  const handleVoidSelected = async () => {
    if (!detailTx) return;
    if (!voidReason.trim()) {
      showToast('Vui lòng nhập lý do hủy phiếu.', 'warning');
      return;
    }
    try {
      setIsVoiding(true);
      await cashbookService.voidTransaction(detailTx.id, voidReason.trim());
      showToast(`Đã hủy phiếu ${detailTx.transactionCode} và tạo bút toán đảo.`);
      setDetailTx(null);
      setVoidReason('');
      void loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Không thể hủy phiếu.', 'error');
    } finally {
      setIsVoiding(false);
    }
  };

  const handleExportExcel = () => {
    const rows = transactions.map((tx) => ({
      'Mã phiếu': tx.transactionCode,
      'Thời gian': formatDateTime(tx.createdAt),
      'Quỹ / tài khoản': tx.accountName,
      'Loại phiếu': tx.transactionType === 'RECEIPT' ? 'Phiếu thu' : 'Phiếu chi',
      'Loại thu chi': tx.category,
      'Diễn giải': tx.description,
      'Hạch toán KQKD': isIncludedInTax(tx) ? 'Có' : 'Không',
      'Thu (VNĐ)': tx.transactionType === 'RECEIPT' ? tx.amount : 0,
      'Chi (VNĐ)': tx.transactionType === 'PAYMENT' ? tx.amount : 0,
      'Tồn sau GD (VNĐ)': tx.balanceAfter,
      'Trạng thái': tx.isVoided ? 'Đã hủy' : 'Đã thanh toán',
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'SoQuy_S2e');
    XLSX.writeFile(wb, `SoQuy_${activeFund}_${appliedFilters.startDate || 'all'}.xlsx`);
    showToast('Đã xuất sổ quỹ Excel (.xlsx).');
  };

  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const startItem = totalItems === 0 ? 0 : (pageIndex - 1) * pageSize + 1;
  const endItem = Math.min(totalItems, pageIndex * pageSize);

  return (
    <div
      className="po-matrix-container"
      style={{
        width: '100%',
        display: 'flex',
        flexDirection: 'column',
        gap: 10,
        minHeight: 0,
      }}
    >
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      {/* 1. Header — Sentence case chuẩn Enterprise */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <Wallet size={21} color="#0f766e" />
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0f172a' }}>Sổ quỹ thu chi</h1>
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              color: '#0f766e',
              background: '#ccfbf1',
              padding: '2px 9px',
              borderRadius: 999,
            }}
          >
            {totalItems} phiếu
          </span>
          {isLoading && <Loader2 size={15} className="animate-spin" color="#0f766e" />}
        </div>

        <div ref={actionsWrapRef} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button type="button" className="po-btn po-btn-secondary" onClick={handleExportExcel}>
            <Download size={14} />
            <span>Xuất Excel</span>
          </button>

          <div className="cb-fund-menu-wrap">
            <button
              type="button"
              className="po-btn po-btn-secondary"
              style={{ color: '#dc2626', borderColor: '#fecaca' }}
              aria-haspopup={activeFund === 'ALL' ? 'menu' : undefined}
              aria-expanded={activeFund === 'ALL' ? openFundMenu === 'PAYMENT' : undefined}
              onClick={() => handleOpenVoucher('PAYMENT')}
            >
              <Minus size={14} />
              <span>Lập phiếu chi</span>
              {activeFund === 'ALL' && <ChevronDown size={13} />}
            </button>
            {activeFund === 'ALL' && openFundMenu === 'PAYMENT' && (
              <div className="cb-fund-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenFundMenu(null);
                    setVoucherDialog({ mode: 'PAYMENT', fundType: 'CASH' });
                  }}
                >
                  <Banknote size={14} color="#dc2626" />
                  <span>Tiền mặt</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenFundMenu(null);
                    setVoucherDialog({ mode: 'PAYMENT', fundType: 'BANK' });
                  }}
                >
                  <Landmark size={14} color="#dc2626" />
                  <span>Ngân hàng</span>
                </button>
              </div>
            )}
          </div>

          <div className="cb-fund-menu-wrap">
            <button
              type="button"
              className="po-btn po-btn-primary"
              aria-haspopup={activeFund === 'ALL' ? 'menu' : undefined}
              aria-expanded={activeFund === 'ALL' ? openFundMenu === 'RECEIPT' : undefined}
              onClick={() => handleOpenVoucher('RECEIPT')}
            >
              <Plus size={14} />
              <span>Lập phiếu thu</span>
              {activeFund === 'ALL' && <ChevronDown size={13} />}
            </button>
            {activeFund === 'ALL' && openFundMenu === 'RECEIPT' && (
              <div className="cb-fund-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenFundMenu(null);
                    setVoucherDialog({ mode: 'RECEIPT', fundType: 'CASH' });
                  }}
                >
                  <Banknote size={14} color="#0f766e" />
                  <span>Tiền mặt</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setOpenFundMenu(null);
                    setVoucherDialog({ mode: 'RECEIPT', fundType: 'BANK' });
                  }}
                >
                  <Landmark size={14} color="#0f766e" />
                  <span>Ngân hàng</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 145px), 1fr))',
          gap: 8,
        }}
      >
        <label style={{ display: 'grid', alignContent: 'center', gap: 4, minWidth: 0 }}>
          <span style={{ fontSize: 11.5, fontWeight: 600, color: '#64748b' }}>Chọn quỹ tiền</span>
          <select
            className="po-ctrl-select"
            style={{ width: '100%', minWidth: 0 }}
            value={activeFund}
            onChange={(event) => {
              setActiveFund(event.currentTarget.value as CashFundTab);
              setPageIndex(1);
            }}
          >
            <option value="ALL">Tổng quỹ</option>
            <option value="CASH">Tiền mặt</option>
            <option value="BANK">Ngân hàng</option>
          </select>
        </label>
        {[
          { label: 'Quỹ đầu kỳ', value: formatVnd(summary.totalOpeningBalance), color: '#334155', note: null },
          {
            label: 'Tổng thu trong kỳ',
            value: `+${formatVnd(summary.totalReceipts)}`,
            color: '#0369a1',
            note: activeFund === 'ALL' ? 'Đã loại trừ chuyển quỹ nội bộ' : null,
          },
          {
            label: 'Tổng chi trong kỳ',
            value: `−${formatVnd(summary.totalPayments)}`,
            color: '#dc2626',
            note: null,
          },
          {
            label: 'Tồn quỹ cuối kỳ',
            value: formatVnd(summary.totalClosingBalance),
            color: '#0f766e',
            note: '= Đầu kỳ + Thu − Chi',
          },
        ].map((item) => (
          <div
            key={item.label}
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '9px 12px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              minWidth: 0,
            }}
          >
            <div style={{ fontSize: 11.5, color: '#64748b', fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
              <span>{item.label}</span>
              {item.note && (
                <span title={item.note} style={{ display: 'inline-flex', color: '#94a3b8' }}>
                  <Info size={12} />
                </span>
              )}
            </div>
            <div
              style={{
                fontSize: 15.5,
                fontWeight: 800,
                color: item.color,
                fontVariantNumeric: 'tabular-nums',
                whiteSpace: 'nowrap',
                marginTop: 2,
              }}
            >
              {item.value}
            </div>
          </div>
        ))}
      </div>

      {/* 3. Thanh công cụ lọc chuẩn (Draft -> Applied, tự xuống dòng khi màn hẹp) */}
      <div className="po-unified-bar" style={{ height: 'auto', minHeight: 48, flexWrap: 'wrap', padding: '8px 10px', gap: 8 }}>
        <div className="po-ctrl-search" style={{ width: 205, flex: '0 0 205px' }}>
          <Search size={14} className="po-ctrl-search-icon" />
          <input
            type="text"
            className="po-ctrl-search-input"
            placeholder="Mã phiếu, diễn giải..."
            value={draftFilters.keyword}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleSearch();
            }}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, keyword: e.target.value }))}
          />
        </div>

        <div className="po-bar-divider" />

        <div className="po-bar-group">
          <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Loại:</label>
          <select
            className="po-ctrl-select"
            style={{ minWidth: 110 }}
            value={draftFilters.transactionType}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                transactionType: e.target.value as DraftCashFilters['transactionType'],
              }))
            }
          >
            <option value="ALL">Tất cả</option>
            <option value="RECEIPT">Phiếu thu</option>
            <option value="PAYMENT">Phiếu chi</option>
          </select>
        </div>

        <div className="po-bar-divider" />

        <div className="po-bar-group">
          <label style={{ fontSize: 12, fontWeight: 600, color: '#475569' }}>Hạch toán thuế:</label>
          <select
            className="po-ctrl-select"
            style={{ minWidth: 140 }}
            value={draftFilters.accountingMode}
            onChange={(e) =>
              setDraftFilters((prev) => ({
                ...prev,
                accountingMode: e.target.value as CashbookAccountingMode,
              }))
            }
          >
            <option value="ALL">Tất cả</option>
            <option value="INCLUDED">Có hạch toán</option>
            <option value="EXCLUDED">Không hạch toán</option>
          </select>
        </div>

        <div className="po-bar-divider" />

        <div className="po-bar-group">
          <Calendar size={13} color="#64748b" />
          <input
            type="date"
            className="po-ctrl-date"
            style={{ width: 128 }}
            value={draftFilters.startDate}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, startDate: e.target.value }))}
          />
          <span style={{ color: '#94a3b8' }}>—</span>
          <input
            type="date"
            className="po-ctrl-date"
            style={{ width: 128 }}
            value={draftFilters.endDate}
            onChange={(e) => setDraftFilters((prev) => ({ ...prev, endDate: e.target.value }))}
          />
        </div>

        <div style={{ marginLeft: 'auto', display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
          <button type="button" className="po-btn po-btn-primary" style={{ height: 32 }} onClick={handleSearch}>
            <Search size={14} />
            <span>Tìm kiếm</span>
          </button>
          <button type="button" className="po-btn po-btn-secondary" style={{ height: 32 }} onClick={handleReset}>
            <RotateCcw size={13} />
            <span>Đặt lại</span>
          </button>
        </div>
      </div>

      {loadError && (
        <div
          role="alert"
          style={{
            padding: '10px 14px',
            borderRadius: 8,
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#b91c1c',
            fontSize: 13,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <span>{loadError}</span>
          <button type="button" className="po-btn po-btn-secondary" onClick={() => void loadData()}>
            Thử lại
          </button>
        </div>
      )}

      {/* 4. Single Semantic Table + Pagination Footer */}
      <div className="po-branch-container" style={{ background: '#ffffff', borderRadius: 10, border: '1px solid #e2e8f0', overflow: 'hidden' }}>
        <div className="po-branch-table-wrapper" style={{ overflowX: 'auto', maxHeight: 'calc(100vh - 300px)' }}>
          <table className="po-branch-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <colgroup>
              <col style={{ width: '13%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '25%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: 140 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Mã phiếu</th>
                <th style={{ textAlign: 'center' }}>Thời gian</th>
                <th style={{ textAlign: 'left' }}>Quỹ / tài khoản</th>
                <th style={{ textAlign: 'left' }}>Loại thu chi &amp; diễn giải</th>
                <th style={{ textAlign: 'center' }}>Hạch toán KQKD</th>
                <th style={{ textAlign: 'right' }}>Giá trị</th>
                <th style={{ textAlign: 'right' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {transactions.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: 36, color: '#64748b', fontSize: 13 }}>
                    {isLoading ? 'Đang tải danh sách phiếu thu chi...' : 'Không có phiếu thu chi nào trong kỳ lọc.'}
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => {
                  const isReceipt = tx.transactionType === 'RECEIPT';
                  const countedInTax = isIncludedInTax(tx);
                  return (
                    <tr key={tx.id} style={tx.isVoided ? { opacity: 0.55 } : undefined}>
                      <td>
                        <span
                          style={{
                            display: 'inline-block',
                            fontFamily: 'monospace',
                            fontSize: 12,
                            fontWeight: 700,
                            background: '#e0f2fe',
                            color: '#0369a1',
                            padding: '2px 7px',
                            borderRadius: 4,
                          }}
                        >
                          {tx.transactionCode}
                        </span>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>
                          {tx.isVoided ? 'Đã hủy' : tx.isAutomated ? 'Sinh tự động' : 'Lập thủ công'}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center', fontSize: 12, color: '#475569', whiteSpace: 'nowrap' }}>
                        {formatDateTime(tx.createdAt)}
                      </td>
                      <td>
                        <div style={{ fontSize: 12.5, fontWeight: 600, color: '#0f172a' }}>{tx.accountName}</div>
                        {tx.referenceDocId && (
                          <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                            Chứng từ: {tx.referenceDocId}
                          </div>
                        )}
                      </td>
                      <td>
                        <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{tx.category}</div>
                        <div
                          title={tx.description}
                          style={{
                            fontSize: 11.5,
                            color: '#64748b',
                            marginTop: 2,
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            maxWidth: 320,
                          }}
                        >
                          {tx.description}
                        </div>
                      </td>
                      <td style={{ textAlign: 'center' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            padding: '3px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: countedInTax ? '#ecfdf5' : '#f1f5f9',
                            color: countedInTax ? '#047857' : '#64748b',
                            border: `1px solid ${countedInTax ? '#a7f3d0' : '#e2e8f0'}`,
                          }}
                        >
                          {countedInTax ? 'Có hạch toán' : 'Không hạch toán'}
                        </span>
                      </td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                        <div
                          style={{
                            fontSize: 13.5,
                            fontWeight: 700,
                            color: isReceipt ? '#047857' : '#dc2626',
                          }}
                        >
                          {isReceipt ? '+' : '−'}
                          {formatVnd(Math.abs(tx.amount))}
                        </div>
                        <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                          Tồn: {formatVnd(tx.balanceAfter)}
                        </div>
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="po-branch-btn-view"
                          onClick={() => {
                            setDetailTx(tx);
                            setVoidReason('');
                          }}
                        >
                          <Eye size={12} />
                          <span>Chi tiết</span>
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '9px 16px',
            borderTop: '1px solid #e2e8f0',
            background: '#ffffff',
            fontSize: 12.5,
          }}
        >
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 14, color: '#475569' }}>
            <span>
              Hiển thị <strong>{startItem}</strong> - <strong>{endItem}</strong> trên <strong>{totalItems}</strong> phiếu
            </span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <span style={{ color: '#64748b' }}>Bản ghi/trang:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPageIndex(1);
                }}
                style={{
                  height: 28,
                  padding: '0 8px',
                  borderRadius: 5,
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  fontSize: 12,
                  fontWeight: 600,
                }}
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={30}>30</option>
                <option value={50}>50</option>
              </select>
            </div>
          </div>

          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
            <button
              type="button"
              disabled={pageIndex <= 1}
              onClick={() => setPageIndex((p) => Math.max(1, p - 1))}
              style={{
                height: 28,
                padding: '0 8px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: pageIndex <= 1 ? 'not-allowed' : 'pointer',
                opacity: pageIndex <= 1 ? 0.5 : 1,
              }}
            >
              <ChevronLeft size={13} />
              <span>Trước</span>
            </button>
            <span style={{ color: '#334155', fontWeight: 600 }}>
              Trang {pageIndex} / {totalPages}
            </span>
            <button
              type="button"
              disabled={pageIndex >= totalPages}
              onClick={() => setPageIndex((p) => Math.min(totalPages, p + 1))}
              style={{
                height: 28,
                padding: '0 8px',
                borderRadius: 6,
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                cursor: pageIndex >= totalPages ? 'not-allowed' : 'pointer',
                opacity: pageIndex >= totalPages ? 0.5 : 1,
              }}
            >
              <span>Sau</span>
              <ChevronRight size={13} />
            </button>
          </div>
        </div>
      </div>

      {/* Modal lập phiếu thu / phiếu chi chuẩn KiotViet */}
      {voucherDialog && (
        <CashVoucherDialog
          mode={voucherDialog.mode}
          fundType={voucherDialog.fundType}
          accounts={accounts}
          transactions={transactions}
          onClose={() => setVoucherDialog(null)}
          onSave={voucherDialog.mode === 'PAYMENT' ? handleCreatePayment : handleCreateReceipt}
          onTransfer={handleInternalTransfer}
        />
      )}
      <PrintReceiptModal isOpen={!!printTx} transaction={printTx} onClose={() => setPrintTx(null)} />
      {/* Modal chi tiết phiếu & hủy phiếu */}
      {detailTx && (
        <div
          role="presentation"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setDetailTx(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.45)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1200,
            padding: 16,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Chi tiết phiếu thu chi"
            style={{
              width: '100%',
              maxWidth: 480,
              background: '#ffffff',
              borderRadius: 12,
              boxShadow: '0 20px 50px rgba(15, 23, 42, 0.22)',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                padding: '14px 18px',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <div>
                <h2 style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: '#0f172a' }}>
                  {detailTx.transactionType === 'RECEIPT' ? 'Phiếu thu' : 'Phiếu chi'} {detailTx.transactionCode}
                </h2>
                <span style={{ fontSize: 12, color: '#64748b' }}>{formatDateTime(detailTx.createdAt)}</span>
              </div>
              <button
                type="button"
                onClick={() => setDetailTx(null)}
                style={{ border: 'none', background: 'transparent', cursor: 'pointer', color: '#64748b' }}
              >
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '130px 1fr', gap: 8 }}>
                <span style={{ color: '#64748b' }}>Quỹ tiền:</span>
                <strong>{detailTx.accountName}</strong>
                <span style={{ color: '#64748b' }}>Loại thu chi:</span>
                <span>{detailTx.category}</span>
                <span style={{ color: '#64748b' }}>Giá trị:</span>
                <strong style={{ color: detailTx.transactionType === 'RECEIPT' ? '#047857' : '#dc2626' }}>
                  {detailTx.transactionType === 'RECEIPT' ? '+' : '−'}
                  {formatVnd(Math.abs(detailTx.amount))}
                </strong>
                <span style={{ color: '#64748b' }}>Chứng từ gốc:</span>
                <span>{detailTx.referenceDocId || 'Không có'}</span>
                <span style={{ color: '#64748b' }}>Hạch toán KQKD:</span>
                <span>{isIncludedInTax(detailTx) ? 'Có tính vào sổ thuế' : 'Không hạch toán vào KQKD'}</span>
                <span style={{ color: '#64748b' }}>Diễn giải:</span>
                <span>{detailTx.description}</span>
              </div>

              {!detailTx.isVoided && !detailTx.isCompensating && !detailTx.isAutomated && (
                <div
                  style={{
                    marginTop: 8,
                    padding: 12,
                    borderRadius: 8,
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                  }}
                >
                  <label style={{ display: 'block', fontSize: 12, fontWeight: 600, color: '#991b1b', marginBottom: 6 }}>
                    Hủy phiếu (tạo bút toán đảo tự động)
                  </label>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <input
                      type="text"
                      placeholder="Nhập lý do hủy phiếu..."
                      value={voidReason}
                      onChange={(e) => setVoidReason(e.target.value)}
                      style={{
                        flex: 1,
                        height: 32,
                        padding: '0 10px',
                        borderRadius: 6,
                        border: '1px solid #fca5a5',
                        fontSize: 12.5,
                      }}
                    />
                    <button
                      type="button"
                      disabled={isVoiding}
                      onClick={() => void handleVoidSelected()}
                      className="po-btn po-btn-secondary"
                      style={{ height: 32, color: '#dc2626', borderColor: '#fca5a5' }}
                    >
                      <Ban size={13} />
                      <span>{isVoiding ? 'Đang hủy...' : 'Hủy phiếu'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div
              style={{
                padding: '12px 18px',
                borderTop: '1px solid #e2e8f0',
                display: 'flex',
                justifyContent: 'flex-end',
              }}
            >
              <button type="button" className="po-btn po-btn-secondary" onClick={() => setDetailTx(null)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
