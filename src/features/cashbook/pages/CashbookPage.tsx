import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import type { FC } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Wallet,
  Plus,
  FileSpreadsheet,
  ArrowRightLeft,
  AlertTriangle,
  BarChart3,
  Loader2,
} from 'lucide-react';
import type {
  CashAccount,
  LedgerTransaction,
  CashbookFilterParams,
  CreateReceiptDTO,
  CreatePaymentDTO,
  FundTransferDTO,
} from '../types/cashbook.types';
import { cashbookService } from '../services/cashbookService';
import { CashbookFilterToolbar } from '../components/CashbookFilterToolbar';
import { CashbookLedgerTable } from '../components/CashbookLedgerTable';
import { CreateReceiptModal } from '../components/CreateReceiptModal';
import { CreatePaymentModal } from '../components/CreatePaymentModal';
import { InternalTransferModal } from '../components/InternalTransferModal';
import { CashbookExportModal } from '../components/CashbookExportModal';
import { PrintReceiptModal } from '../components/PrintReceiptModal';
import { ReverseTransactionModal } from '../components/ReverseTransactionModal';
import { TriageInboxModal } from '../components/TriageInboxModal';
import { AdminToast, type ToastState } from '../../admin/components/common/AdminToast';
import { employeeApi } from '../../employee/api/employeeApi';
import '../../purchase-order/purchase-order.css';
import '../../../styles/so-list-page.css';
import '../cashbook.css';
import { useAuthStore } from '../../../stores/useAuthStore';
import { PosShiftPage } from '../../pos/pages/PosShiftPage';

export const CashbookPage: FC = () => {
  const { user } = useAuthStore();
  const isEmployee = user?.role !== 'STORE_OWNER';
  const [closingBranch, setClosingBranch] = useState<{ id: string; name: string } | null>(null);
  const [operationBranch, setOperationBranch] = useState<{ id: string; code?: string; name: string }>(() => {
    try {
      const stored = localStorage.getItem('mtgrms_active_branch');
      if (stored) return JSON.parse(stored);
    } catch {
      // Fallback về toàn hệ thống nếu dữ liệu lưu không hợp lệ.
    }
    return { id: 'ALL', code: 'ALL', name: 'Toàn hệ thống' };
  });

  useEffect(() => {
    const handleBranchChange = (event: Event) => {
      const branch = (event as CustomEvent).detail;
      if (branch?.id) setOperationBranch(branch);
    };
    window.addEventListener('mtgrms:branch-changed', handleBranchChange);
    return () => window.removeEventListener('mtgrms:branch-changed', handleBranchChange);
  }, []);

  const [searchParams, setSearchParams] = useSearchParams();
  const urlSearch = searchParams.get('search') || searchParams.get('keyword') || '';
  const urlAccountId = searchParams.get('accountId') || 'ALL';
  const urlBranchId = searchParams.get('branchId');

  const [accounts, setAccounts] = useState<CashAccount[]>([]);
  const [transactions, setTransactions] = useState<LedgerTransaction[]>([]);
  const [totalItems, setTotalItems] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [isLoading, setIsLoading] = useState(false);
  const [branches, setBranches] = useState<{ id: string; name: string }[]>([]);

  // Tải danh sách chi nhánh để hiển thị trong bộ lọc
  useEffect(() => {
    let isMounted = true;
    employeeApi
      .getBranches()
      .then((list) => {
        if (isMounted && list && list.length > 0) {
          setBranches(list);
        }
      })
      .catch((err) => console.warn('Could not load branches in Cashbook:', err));
    return () => {
      isMounted = false;
    };
  }, []);

  const getInitialPeriod = (): { datePeriod: CashbookFilterParams['datePeriod']; startDate?: string; endDate?: string } => {
    if (urlSearch) {
      return { datePeriod: 'all', startDate: undefined, endDate: undefined };
    }
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const lastDay = new Date(year, month + 1, 0);
    const startStr = `${year}-${String(month + 1).padStart(2, '0')}-01`;
    const endStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(lastDay.getDate()).padStart(2, '0')}`;
    return {
      datePeriod: 'this_month',
      startDate: startStr,
      endDate: endStr,
    };
  };

  const [filters, setFilters] = useState<CashbookFilterParams>(() => {
    const period = getInitialPeriod();
    return {
      branchId: urlBranchId || 'ALL',
      accountId: urlAccountId,
      transactionType: 'ALL',
      datePeriod: period.datePeriod,
      startDate: period.startDate,
      endDate: period.endDate,
      searchQuery: urlSearch,
      status: 'ALL',
    };
  });

  useEffect(() => {
    // A direct account link keeps its branch; otherwise follow the active branch.
    if (urlBranchId) return;
    try {
      const stored = localStorage.getItem('mtgrms_active_branch');
      if (stored) {
        const b = JSON.parse(stored);
        if (b?.id) {
          setFilters((prev) => ({ ...prev, branchId: b.id }));
          setCurrentPage(1);
        }
      }
    } catch {}

    const handleGlobalBranchChange = (e: Event) => {
      const customEvent = e as CustomEvent<{ id?: string }>;
      const branch = customEvent.detail;
      if (branch?.id) {
        setFilters((prev) => ({
          ...prev,
          branchId: branch.id,
        }));
        setCurrentPage(1);
      }
    };

    window.addEventListener('mtgrms:branch-changed', handleGlobalBranchChange);
    return () => {
      window.removeEventListener('mtgrms:branch-changed', handleGlobalBranchChange);
    };
  }, [urlBranchId]);

  useEffect(() => {
    if (urlSearch) {
      setFilters((prev) => ({
        ...prev,
        searchQuery: urlSearch,
        ...(urlBranchId ? { branchId: urlBranchId } : {}),
        ...(urlAccountId !== 'ALL' ? { accountId: urlAccountId, transactionType: 'ALL', status: 'ALL' } : {}),
        datePeriod: 'all',
        startDate: undefined,
        endDate: undefined,
      }));
      setCurrentPage(1);
    }
  }, [urlSearch, urlAccountId, urlBranchId]);

  const handleFilterChange = (updated: Partial<CashbookFilterParams>) => {
    if (updated.searchQuery !== undefined) {
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (updated.searchQuery) {
            next.set('search', updated.searchQuery);
          } else {
            next.delete('search');
            next.delete('keyword');
          }
          return next;
        },
        { replace: true }
      );
    }
    setFilters((prev) => ({ ...prev, ...updated }));
    setCurrentPage(1);
  };

  const handleResetFilters = () => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete('search');
        next.delete('keyword');
        return next;
      },
      { replace: true }
    );
    const period = getInitialPeriod();
    setFilters({
      branchId: 'ALL',
      accountId: 'ALL',
      transactionType: 'ALL',
      sourceType: undefined,
      datePeriod: period.datePeriod,
      startDate: period.startDate,
      endDate: period.endDate,
      searchQuery: '',
      counterpartyQuery: '',
      status: 'ALL',
    });
    setCurrentPage(1);
  };

  // Modal States
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false);
  const [isTransferModalOpen, setIsTransferModalOpen] = useState(false);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [paymentInitialCategory, setPaymentInitialCategory] = useState<string | undefined>(undefined);
  const [receiptInitialCategory, setReceiptInitialCategory] = useState<string | undefined>(undefined);
  const [isTriageModalOpen, setIsTriageModalOpen] = useState(false);
  const [triagePendingCount, setTriagePendingCount] = useState(0);
  const [printingTx, setPrintingTx] = useState<LedgerTransaction | null>(null);
  const [voidingTx, setVoidingTx] = useState<LedgerTransaction | null>(null);

  // Toast Notification
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
      setToast({
        id: `toast-${Date.now()}`,
        message,
        type,
      });
    },
    []
  );

  const closeToast = useCallback(() => {
    setToast(null);
  }, []);

  const loadVersion = useRef(0);
  const [loadError, setLoadError] = useState('');

  // Load Data
  const loadData = useCallback(async () => {
    const version = ++loadVersion.current;
    setIsLoading(true);
    setLoadError('');
    try {
      const branchParam = filters.branchId !== 'ALL' ? filters.branchId : undefined;
      const accs = await cashbookService.getCashAccounts(branchParam);
      if (version !== loadVersion.current) return;
      const txResult = await cashbookService.getTransactions(filters, currentPage, pageSize, accs);

      if (version !== loadVersion.current) return;
      setAccounts(accs);
      setTransactions(txResult.items);
      setTotalItems(txResult.totalItems);

      try {
        const triageItems = await cashbookService.getPendingTriage(branchParam);
        if (version === loadVersion.current) setTriagePendingCount(triageItems.length);
      } catch {
        if (version === loadVersion.current) setTriagePendingCount(0);
      }
    } catch {
      if (version !== loadVersion.current) return;
      setAccounts([]);
      setTransactions([]);
      setTotalItems(0);
      setTriagePendingCount(0);
      setLoadError('Không tải được dữ liệu sổ quỹ.');
    } finally {
      if (version === loadVersion.current) setIsLoading(false);
    }
  }, [filters, currentPage, pageSize]);

  useEffect(() => {
    void loadData();
    return () => { loadVersion.current++; };
  }, [loadData]);

  // Create Receipt Handler
  const handleCreateReceipt = async (dto: CreateReceiptDTO, idempotencyKey: string) => {
    const newTx = await cashbookService.createReceipt(dto, idempotencyKey);
    showToast(`Đã ghi nhận Phiếu thu [${newTx.transactionCode}] thành công!`, 'success');

    void loadData();
  };

  // Create Payment Handler
  const handleCreatePayment = async (dto: CreatePaymentDTO, idempotencyKey: string) => {
    const newTx = await cashbookService.createPayment(dto, idempotencyKey);
    showToast(`Đã ghi nhận Phiếu chi [${newTx.transactionCode}] thành công!`, 'success');

    void loadData();
  };

  // Internal Fund Transfer Handler
  const handleTransfer = async (dto: FundTransferDTO, idempotencyKey: string) => {
    const result = await cashbookService.transferFunds(dto, idempotencyKey);
    showToast(
      `Đã tạo lệnh chuyển ${result.payment.amount.toLocaleString('vi-VN')} đ sang két sắt!`,
      'success'
    );

    void loadData();
  };

  // Void Transaction Handler (Immutable Ledger)
  const handleConfirmVoid = async (reason: string) => {
    if (!voidingTx) return;
    try {
      const comp = await cashbookService.voidTransaction(voidingTx.id, reason);
      showToast(
        `Đã gạch bỏ phiếu ${voidingTx.transactionCode}. Bút toán bù trừ ${comp.transactionCode} đã được tạo tự động!`,
        'success'
      );
      setVoidingTx(null);
      void loadData();
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Lỗi khi gạch bỏ phiếu', 'error');
      throw err;
    }
  };

  const selectedAccountObj = useMemo(
    () => accounts.find((a) => a.id === filters.accountId),
    [accounts, filters.accountId]
  );

  const openOwnerDailySettlement = () => {
    if (operationBranch.id === 'ALL') {
      showToast('“Toàn hệ thống” chỉ dùng để xem báo cáo. Hãy chọn một chi nhánh cụ thể để chốt doanh thu.', 'warning');
      return;
    }
    setClosingBranch(operationBranch);
  };

  return (
    <div
      className="po-matrix-container"
      style={{
        width: '100%',
        height: '100%',
        maxHeight: '100%',
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
        overflow: 'hidden',
      }}
    >
      <AdminToast toast={toast} onClose={closeToast} />

      {/* ── Header: Fixed Height ~44px Standard Store-Owner Header ── */}
      <div className="so-list-header" style={{ minHeight: 44 }}>
        <div>
          <h1 className="so-list-title">
            <Wallet size={22} color="var(--blue-primary, #0f766e)" />
            <span>Sổ Quỹ Thu Chi</span>
            <span className="so-list-filter-badge">{totalItems} giao dịch</span>
            {isLoading && (
              <Loader2 size={16} className="animate-spin" style={{ color: 'var(--blue-primary, #0f766e)' }} />
            )}
          </h1>
        </div>

        <div className="so-list-header-actions">
          <button
            type="button"
            id="btn-internal-transfer"
            className="po-btn po-btn-secondary"
            onClick={() => setIsTransferModalOpen(true)}
            title="Chuyển quỹ nội bộ đối ứng giữa các két và tài khoản ngân hàng"
          >
            <ArrowRightLeft size={14} />
            <span>Chuyển quỹ nội bộ</span>
          </button>

          <button
            type="button"
            id="btn-create-payment"
            className="po-btn po-btn-secondary"
            style={{ color: '#dc2626', borderColor: '#fecaca' }}
            onClick={() => {
              setPaymentInitialCategory(undefined);
              setIsPaymentModalOpen(true);
            }}
            title="Lập phiếu chi tiền"
          >
            <span style={{ fontSize: '15px', fontWeight: 900, lineHeight: 1 }}>−</span>
            <span>Chi tiền</span>
          </button>

          <button
            type="button"
            id="btn-create-receipt"
            className="po-btn po-btn-primary"
            onClick={() => {
              setReceiptInitialCategory(undefined);
              setIsReceiptModalOpen(true);
            }}
            title="Lập phiếu thu tiền"
          >
            <Plus size={14} />
            <span>Thu tiền</span>
          </button>
          <details className="cb-more-actions" onClick={(event) => {
            if (event.target instanceof Element && event.target.closest('button, a')) event.currentTarget.open = false;
          }}>
            <summary
              className="po-btn po-btn-secondary"
              style={
                triagePendingCount > 0
                  ? { display: 'inline-flex', alignItems: 'center', gap: 6, borderColor: '#fcd34d', background: '#fffbeb', color: '#92400e' }
                  : undefined
              }
              title={
                triagePendingCount > 0
                  ? `Có ${triagePendingCount} giao dịch chờ phân loại`
                  : undefined
              }
            >
              <span>Thao tác khác</span>
              {triagePendingCount > 0 && (
                <span
                  aria-label={`${triagePendingCount} giao dịch chờ phân loại`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minWidth: 18,
                    height: 18,
                    padding: '0 5px',
                    borderRadius: 6,
                    background: '#d97706',
                    color: '#ffffff',
                    fontSize: 11,
                    fontWeight: 700,
                    lineHeight: 1,
                  }}
                >
                  {triagePendingCount}
                </span>
              )}
            </summary>
            <div className="cb-more-actions-menu">
              <button
                type="button"
                className="cb-menu-item"
                onClick={() => setIsExportModalOpen(true)}
                title="Xuất sổ kế toán Excel"
              >
                <FileSpreadsheet size={14} />
                <span>Xuất Excel</span>
              </button>

              {!isEmployee && operationBranch.id !== 'ALL' && (
                <button
                  type="button"
                  className="cb-menu-item"
                  onClick={openOwnerDailySettlement}
                  title={`Chốt doanh thu ${operationBranch.name}`}
                >
                  <Wallet size={14} />
                  <span>Chốt doanh thu ngày</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsTriageModalOpen(true)}
                className={triagePendingCount > 0 ? 'cb-menu-item cb-menu-item--warning' : 'cb-menu-item'}
                title="Phân loại giao dịch chưa rõ"
              >
                <AlertTriangle size={14} />
                <span>
                  {triagePendingCount > 0
                    ? `Hộp phân loại (${triagePendingCount})`
                    : 'Hộp phân loại'}
                </span>
              </button>

              <Link
                to="/store-owner/finance?tab=overview"
                className="cb-menu-item"
                title="Xem Báo cáo Tổng quan Dòng tiền"
              >
                <BarChart3 size={14} />
                <span>Báo cáo dòng tiền</span>
              </Link>
            </div>
          </details>
        </div>
      </div>

      {loadError && (
        <div role="alert" className="cb-load-error">
          {loadError} <button type="button" className="po-btn po-btn-secondary" onClick={() => void loadData()}>Thử lại</button>
        </div>
      )}

      {/* ── Filter Toolbar: CSS Grid 4 columns x 2 rows ~86px ── */}
      <div style={{ flexShrink: 0, marginBottom: 8 }}>
        <CashbookFilterToolbar
          filters={filters}
          accounts={accounts}
          branches={branches}
          onChangeFilter={handleFilterChange}
          onResetFilter={handleResetFilters}
        />
      </div>

      {/* ── Table Card: Fixed Head, Scrollable Body, Pinned TablePagination ── */}
      <CashbookLedgerTable
        transactions={transactions}
        totalItems={totalItems}
        currentPage={currentPage}
        pageSize={pageSize}
        isLoading={isLoading}
        onPageChange={setCurrentPage}
        onPageSizeChange={(newSize) => {
          setPageSize(newSize);
          setCurrentPage(1);
        }}
        onVoidTransaction={(tx) => setVoidingTx(tx)}
        onPrintTransaction={(tx) => setPrintingTx(tx)}
      />

      {/* ── Modals ── */}
      {!isEmployee && closingBranch && (
        <PosShiftPage
          dailyClosing={{
            branchId: closingBranch.id,
            branchName: closingBranch.name,
            onClose: () => setClosingBranch(null),
            onChange: loadData,
          }}
        />
      )}

      <CreateReceiptModal
        isOpen={isReceiptModalOpen}
        onClose={() => {
          setIsReceiptModalOpen(false);
          setReceiptInitialCategory(undefined);
        }}
        accounts={accounts}
        initialCategory={receiptInitialCategory}
        onSubmit={handleCreateReceipt}
      />

      <CreatePaymentModal
        isOpen={isPaymentModalOpen}
        onClose={() => {
          setIsPaymentModalOpen(false);
          setPaymentInitialCategory(undefined);
        }}
        accounts={accounts}
        initialCategory={paymentInitialCategory}
        onSubmit={handleCreatePayment}
      />

      <InternalTransferModal
        isOpen={isTransferModalOpen}
        onClose={() => setIsTransferModalOpen(false)}
        accounts={accounts}
        onSubmit={handleTransfer}
      />

      <CashbookExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        transactions={transactions}
        selectedAccount={selectedAccountObj}
        onShowToast={showToast}
      />

      <PrintReceiptModal
        isOpen={Boolean(printingTx)}
        onClose={() => setPrintingTx(null)}
        transaction={printingTx}
      />

      <ReverseTransactionModal
        isOpen={Boolean(voidingTx)}
        onClose={() => setVoidingTx(null)}
        transaction={voidingTx}
        onConfirm={handleConfirmVoid}
      />

      <TriageInboxModal
        isOpen={isTriageModalOpen}
        onClose={() => setIsTriageModalOpen(false)}
        branchId={filters.branchId !== 'ALL' ? filters.branchId : undefined}
        onSuccess={(msg) => {
          showToast(msg, 'success');
          void loadData();
        }}
      />
    </div>
  );
};
