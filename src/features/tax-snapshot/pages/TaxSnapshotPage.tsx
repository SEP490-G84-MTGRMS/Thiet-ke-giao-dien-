import { useCallback, useEffect, useMemo, useState } from 'react';
import type { FC } from 'react';
import {
  Building2,
  CheckSquare,
  Download,
  Eye,
  FileSpreadsheet,
  Landmark,
  Loader2,
  Settings2,
  Square,
} from 'lucide-react';
import { financeHttpClient } from '../../../api/financeHttpClient';
import {
  ACTIVE_BRANCH_STORAGE_KEY,
  BRANCH_CHANGED_EVENT,
  useBranchScope,
} from '../../../hooks/useBranchScope';
import { AdminToast, type ToastState } from '../../admin/components';
import {
  PitDeductionModal,
  SimpleInvoiceRefModal,
  SimpleTaxProfileModal,
} from '../components/SimpleTaxModals';
import {
  AttachAdjustmentModal,
  CreateAdjustmentInvoiceModal,
  EInvoicePrintPreviewModal,
  TaxDeclarationPrintPreviewModal,
  type CreateAdjustmentPayload,
} from '../components/TaxAdjustmentAndPreviewModals';
import { TaxDeclarationDetailView } from '../components/TaxDeclarationDetailView';
import { TaxEInvoiceTab } from '../components/TaxEInvoiceTab';
import { TaxRevenueBookTab } from '../components/TaxRevenueBookTab';
import {
  downloadEInvoiceBatchExcel,
  downloadEInvoiceXml,
  getNextEInvoiceNumber,
} from '../utils/eInvoiceExport';
import {
  ANNUAL_PIT_EXEMPTION_LIMIT,
  aggregateAnnualTaxCalculation,
  computeQuarterTaxCalculation,
  distributeAnnualDeductionsToQuarters,
  downloadHtkkDeclarationXml,
  downloadTaxAndRevenueBookExcel,
  filterRevenuesByScope,
  getAttachedAdjustmentsForPeriod,
  getPeriodDeadlineLabel,
  getQuarterDeadlineMeta,
  isWarehouseBranch,
  resolveEInvoiceSubmissionStatus,
  resolveScopedBranches,
  type EInvoiceSubmissionStatus,
  type QuarterTaxSummaryRow,
  type SimpleRevenueRow,
  type SimpleTaxProfile,
  type TaxBranchInfo,
} from '../utils/simpleTaxExport';
import '../../purchase-order/purchase-order.css';
import '../../../styles/so-list-page.css';

type MainTab = 'declaration' | 'book' | 'einvoice';
type FilingStatus = 'unsubmitted' | 'submitted';

const DEFAULT_PROFILE: SimpleTaxProfile = {
  id: 'tax-profile-default',
  taxpayerName: 'Hộ kinh doanh tạp hóa Minh Tâm (MT-Mart)',
  taxCode: '0316894521-001',
  businessLocation: '45 Lê Duẩn, P. Bến Nghé, Quận 1, TP. Hồ Chí Minh',
  phoneNumber: '0908 456 789',
  taxAuthorityName: 'Chi cục Thuế Quận 1 - TP. Hồ Chí Minh',
  householdGroup: 2,
  businessSectorName: 'Phân phối, cung cấp hàng hóa (bán lẻ tạp hóa)',
  defaultInvoiceSymbol: '1C26TMT',
  signerName: 'Trần Minh Chủ Tiệm',
};

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

/**
 * Computes default chronological FIFO allocation of the 1B VND annual PIT exemption
 * across Q1..Q4 and active branches (Decree 141/2026 & 68/2026).
 */
function buildDefaultPitDeductions(
  year: number,
  revenues: SimpleRevenueRow[],
  branches: TaxBranchInfo[],
  scopeBranchId: string
): Record<number, Record<string, number>> {
  const result: Record<number, Record<string, number>> = { 1: {}, 2: {}, 3: {}, 4: {} };
  let remaining = ANNUAL_PIT_EXEMPTION_LIMIT;

  for (let q = 1; q <= 4; q += 1) {
    const qCalc = computeQuarterTaxCalculation({
      year,
      quarter: q,
      allRevenues: revenues,
      allBranches: branches,
      scopeBranchId,
      isExempt: false,
      pitDeductionByBranch: {},
      remainingAnnualPitLimit: 0,
    });
    const scopedBranches = resolveScopedBranches(branches, [], scopeBranchId);
    const qAlloc: Record<string, number> = {};
    for (const branch of scopedBranches) {
      const bMetric = qCalc.branchBreakdowns.find((b) => b.branchId === branch.id);
      const rev = bMetric?.revenue || 0;
      const take = Math.min(rev, remaining);
      if (take > 0) {
        qAlloc[branch.id] = take;
        remaining = Math.max(0, remaining - take);
      }
    }
    result[q] = qAlloc;
  }

  return result;
}

/**
 * Unified Store Owner Tax, Revenue Book, and Offline E-Invoice workspace:
 * - Tab 1: Tờ khai thuế (KiotViet-style quarterly 01/CNKD for Group 2, annual 01/TKN-CNKD for Group 1, consolidated multi-branch)
 * - Tab 2: Sổ doanh thu (S1a-HKD / S2a-HKD)
 * - Tab 3: Hóa đơn điện tử (offline XML Decree 123/70 & Excel export, Adjustment/Replacement creation)
 */
export const TaxSnapshotPage: FC = () => {
  const currentYear = new Date().getFullYear();
  const { topbarBranch, scopedBranchId } = useBranchScope('store_owner');

  const [activeTab, setActiveTab] = useState<MainTab>('declaration');
  const [year, setYear] = useState<number>(currentYear);
  // Default to consolidated all-branches scope; single-branch filter follows Topbar menu bar
  const [useAllBranches, setUseAllBranches] = useState<boolean>(true);
  const [selectedPeriodQuarter, setSelectedPeriodQuarter] = useState<number | null>(null);
  const [bookInitialQuarter, setBookInitialQuarter] = useState<number>(0);

  // When Store Owner actively switches branch on the Topbar menu bar, follow that branch
  useEffect(() => {
    const onTopbarBranchChanged = () => {
      setUseAllBranches(false);
    };
    window.addEventListener(BRANCH_CHANGED_EVENT, onTopbarBranchChanged);
    return () => window.removeEventListener(BRANCH_CHANGED_EVENT, onTopbarBranchChanged);
  }, []);

  const scopeBranchId = useAllBranches || !scopedBranchId ? 'ALL' : scopedBranchId;

  // PIT deduction allocation & filing status state
  const [customPitByScope, setCustomPitByScope] = useState<
    Record<string, Record<number, Record<string, number>>>
  >({});
  const [filingStatusByKey, setFilingStatusByKey] = useState<Record<string, FilingStatus>>({
    [`${currentYear}_1`]: 'submitted',
    [`${currentYear}_2`]: 'submitted',
    [`${currentYear - 1}_1`]: 'submitted',
    [`${currentYear - 1}_2`]: 'submitted',
    [`${currentYear - 1}_3`]: 'submitted',
    [`${currentYear - 1}_4`]: 'submitted',
  });

  // Data
  const [profile, setProfile] = useState<SimpleTaxProfile>(DEFAULT_PROFILE);
  const [revenues, setRevenues] = useState<SimpleRevenueRow[]>([]);
  const [branches, setBranches] = useState<TaxBranchInfo[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  // Modals & Toast
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [isPitDeductionOpen, setIsPitDeductionOpen] = useState(false);
  const [isDeclarationPreviewOpen, setIsDeclarationPreviewOpen] = useState(false);
  const [isAttachAdjustmentOpen, setIsAttachAdjustmentOpen] = useState(false);
  const [isCreateAdjustmentOpen, setIsCreateAdjustmentOpen] = useState(false);
  const [adjustmentPreselectedOriginal, setAdjustmentPreselectedOriginal] =
    useState<SimpleRevenueRow | null>(null);
  const [editingInvoiceRow, setEditingInvoiceRow] = useState<SimpleRevenueRow | null>(null);
  const [previewEInvoiceRow, setPreviewEInvoiceRow] = useState<SimpleRevenueRow | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = useCallback(
    (message: string, type: 'success' | 'info' | 'warning' | 'error' = 'success') => {
      setToast({ id: `tax-${Date.now()}`, message, type });
    },
    []
  );

  const loadData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [profileRes, einvRes, branchRes] = await Promise.all([
        financeHttpClient.get<{ data: SimpleTaxProfile | null }>('/tax/profile'),
        financeHttpClient.get<{ data: SimpleRevenueRow[] }>('/tax/einvoices'),
        financeHttpClient.get<{ data: { items?: TaxBranchInfo[] } | TaxBranchInfo[] }>('/branches'),
      ]);
      if (profileRes.data?.data) {
        const raw = profileRes.data.data;
        setProfile({ ...raw, householdGroup: raw.householdGroup === 1 ? 1 : 2 });
      }
      setRevenues(Array.isArray(einvRes.data?.data) ? einvRes.data.data : []);
      const rawBranches = branchRes.data?.data;
      const list = Array.isArray(rawBranches)
        ? rawBranches
        : Array.isArray(rawBranches?.items)
          ? rawBranches.items
          : [];
      setBranches(list);
    } catch {
      showToast('Không thể tải dữ liệu thuế.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const sellingBranches = useMemo(
    () => branches.filter((b) => !isWarehouseBranch(b)),
    [branches]
  );

  const isExempt = profile.householdGroup === 1;
  const bookCode: 'S1a-HKD' | 'S2a-HKD' = isExempt ? 'S1a-HKD' : 'S2a-HKD';
  const scopeKey = `${year}__${scopeBranchId}`;

  const effectivePitByQuarter = useMemo(() => {
    if (customPitByScope[scopeKey]) return customPitByScope[scopeKey];
    return buildDefaultPitDeductions(year, revenues, branches, scopeBranchId);
  }, [branches, customPitByScope, revenues, scopeBranchId, scopeKey, year]);

  // Q1..Q4 computed chronologically with shared 1B annual PIT cap
  const quarterRows: QuarterTaxSummaryRow[] = useMemo(() => {
    const rows: QuarterTaxSummaryRow[] = [];
    let usedAnnualPit = 0;

    for (let q = 1; q <= 4; q += 1) {
      const remainingCap = Math.max(0, ANNUAL_PIT_EXEMPTION_LIMIT - usedAnnualPit);
      const calc = computeQuarterTaxCalculation({
        year,
        quarter: q,
        allRevenues: revenues,
        allBranches: branches,
        scopeBranchId,
        isExempt,
        pitDeductionByBranch: effectivePitByQuarter[q] || {},
        remainingAnnualPitLimit: remainingCap,
      });
      if (!isExempt) {
        usedAnnualPit += calc.pitDeductionApplied;
      }
      rows.push({
        quarter: q,
        label: `Quý ${q}/${year}`,
        deadline: getPeriodDeadlineLabel(year, q),
        calc,
      });
    }

    return rows;
  }, [
    branches,
    effectivePitByQuarter,
    isExempt,
    revenues,
    scopeBranchId,
    year,
  ]);

  // Display Q4 -> Q1 descending (matching KiotViet)
  const quarterRowsDescending = useMemo(() => [...quarterRows].reverse(), [quarterRows]);

  const annualCalc = useMemo(
    () => aggregateAnnualTaxCalculation(year, quarterRows, isExempt),
    [isExempt, quarterRows, year]
  );

  const activeDetailCalc = useMemo(() => {
    if (selectedPeriodQuarter === 0) return annualCalc;
    if (selectedPeriodQuarter !== null) {
      return quarterRows.find((q) => q.quarter === selectedPeriodQuarter)?.calc ?? annualCalc;
    }
    return annualCalc;
  }, [annualCalc, quarterRows, selectedPeriodQuarter]);

  const activePeriodRevenues = useMemo(
    () =>
      filterRevenuesByScope(revenues, {
        year,
        quarter: activeDetailCalc.quarter,
        branchId: scopeBranchId,
        includeExcluded: false,
        includeAdjustments: false,
      }),
    [activeDetailCalc.quarter, revenues, scopeBranchId, year]
  );

  const attachedAdjustmentsInPeriod = useMemo(
    () =>
      getAttachedAdjustmentsForPeriod(revenues, {
        year,
        quarter: activeDetailCalc.quarter,
        branchId: scopeBranchId,
      }),
    [activeDetailCalc.quarter, revenues, scopeBranchId, year]
  );

  const unattachedAdjustments = useMemo(
    () =>
      revenues.filter(
        (r) =>
          r.status !== 'Excluded' &&
          r.nature !== 'Original' &&
          (scopeBranchId === 'ALL' || r.branchId === scopeBranchId) &&
          !(r.declaredYear === year && r.declaredQuarter === activeDetailCalc.quarter) &&
          r.declaredQuarter == null
      ),
    [activeDetailCalc.quarter, revenues, scopeBranchId, year]
  );

  const pendingEInvoiceCount = useMemo(
    () =>
      revenues.filter(
        (r) =>
          r.status !== 'Excluded' &&
          r.nature === 'Original' &&
          resolveEInvoiceSubmissionStatus(r) === 'NotCreated'
      ).length,
    [revenues]
  );

  const usedInOtherQuarters = useMemo(() => {
    if (activeDetailCalc.quarter === 0) return 0;
    return quarterRows
      .filter((q) => q.quarter !== activeDetailCalc.quarter)
      .reduce((s, q) => s + q.calc.pitDeductionApplied, 0);
  }, [activeDetailCalc.quarter, quarterRows]);

  const selectedBranchObj = useMemo(
    () => sellingBranches.find((b) => b.id === scopeBranchId) || null,
    [scopeBranchId, sellingBranches]
  );

  const handleSaveProfile = async (nextProfile: SimpleTaxProfile) => {
    await financeHttpClient.put('/tax/profile', nextProfile);
    setProfile(nextProfile);
    setSelectedPeriodQuarter(null);
    showToast('Đã lưu hồ sơ thuế hộ kinh doanh.');
  };

  const handleUpdateInvoiceRef = async (id: string, patch: Partial<SimpleRevenueRow>) => {
    await financeHttpClient.put(`/tax/einvoices/${encodeURIComponent(id)}`, patch);
    setRevenues((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
    showToast('Đã lưu thông tin hóa đơn điện tử.');
  };

  const handleBulkDraftInvoices = async (ids: string[]) => {
    const startNumber = Number(getNextEInvoiceNumber(revenues));
    const res = await financeHttpClient.post<{ data: SimpleRevenueRow[] }>('/tax/einvoices/bulk-attach', {
      ids,
      invoiceSymbol: profile.defaultInvoiceSymbol || `1C${String(year).slice(-2)}TMT`,
      startNumber,
      invoiceDate: new Date().toISOString().slice(0, 10),
    });
    const updatedList = Array.isArray(res.data?.data) ? res.data.data : [];
    const byId = new Map(updatedList.map((u) => [u.id, u]));
    setRevenues((prev) => prev.map((r) => byId.get(r.id) || r));
    showToast(`Đã lập số HĐĐT cho ${updatedList.length} giao dịch (sẵn sàng xuất XML/Excel).`);
  };

  const handleUpdateSubmissionStatus = async (
    row: SimpleRevenueRow,
    nextStatus: EInvoiceSubmissionStatus
  ) => {
    await financeHttpClient.put(`/tax/einvoices/${encodeURIComponent(row.id)}`, {
      submissionStatus: nextStatus,
    });
    setRevenues((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, submissionStatus: nextStatus } : r))
    );
    showToast(
      nextStatus === 'Submitted'
        ? `Đã đánh dấu ${row.invoiceNumber} đã gửi CQT.`
        : `Đã chuyển ${row.invoiceNumber} về chờ gửi CQT.`,
      'info'
    );
  };

  const handleCreateAdjustmentInvoice = async (payload: CreateAdjustmentPayload) => {
    const res = await financeHttpClient.post<{ data: SimpleRevenueRow }>('/tax/einvoices', payload);
    const created = res.data?.data;
    if (created) {
      setRevenues((prev) => [created, ...prev]);
    }
    showToast(
      payload.declaredQuarter
        ? `Đã lập HĐ ${payload.nature === 'Adjusted' ? 'điều chỉnh' : 'thay thế'} ${payload.invoiceNumber} và cập nhật Quý ${payload.declaredQuarter}/${payload.declaredYear}.`
        : `Đã lập HĐ ${payload.nature === 'Adjusted' ? 'điều chỉnh' : 'thay thế'} ${payload.invoiceNumber} (sẵn sàng xuất XML và gắn vào tờ khai).`
    );
  };

  const handleAttachAdjustments = async (invoiceIds: string[]) => {
    const targetQ = activeDetailCalc.quarter;
    await Promise.all(
      invoiceIds.map((id) =>
        financeHttpClient.put(`/tax/einvoices/${encodeURIComponent(id)}`, {
          declaredYear: year,
          declaredQuarter: targetQ,
        })
      )
    );
    setRevenues((prev) =>
      prev.map((r) =>
        invoiceIds.includes(r.id) ? { ...r, declaredYear: year, declaredQuarter: targetQ } : r
      )
    );
    showToast(`Đã đưa ${invoiceIds.length} hóa đơn điều chỉnh/thay thế vào tờ khai ${activeDetailCalc.periodLabel}.`);
  };

  const handleDetachAdjustment = async (row: SimpleRevenueRow) => {
    await financeHttpClient.put(`/tax/einvoices/${encodeURIComponent(row.id)}`, {
      declaredYear: null,
      declaredQuarter: null,
    });
    setRevenues((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, declaredYear: null, declaredQuarter: null } : r))
    );
    showToast(`Đã gỡ HĐ ${row.invoiceNumber} khỏi tờ khai ${activeDetailCalc.periodLabel}.`, 'info');
  };

  const handleToggleExclude = async (row: SimpleRevenueRow) => {
    const wasExcluded = row.status === 'Excluded';
    const nextStatus = wasExcluded ? (row.invoiceNumber ? 'Issued' : 'Pending') : 'Excluded';
    const reason = wasExcluded ? '' : 'Loại bỏ khỏi sổ doanh thu';
    await financeHttpClient.put(`/tax/einvoices/${encodeURIComponent(row.id)}`, {
      status: nextStatus,
      excludeReason: reason,
    });
    setRevenues((prev) =>
      prev.map((r) => (r.id === row.id ? { ...r, status: nextStatus, excludeReason: reason } : r))
    );
    showToast(
      wasExcluded ? `Đã khôi phục ${row.orderCode}.` : `Đã loại bỏ ${row.orderCode}.`,
      'info'
    );
  };

  const handleSavePitDeductions = (nextByBranch: Record<string, number>) => {
    if (activeDetailCalc.quarter === 0) {
      const distributed = distributeAnnualDeductionsToQuarters(nextByBranch, quarterRows);
      setCustomPitByScope((prev) => ({ ...prev, [scopeKey]: distributed }));
    } else {
      setCustomPitByScope((prev) => ({
        ...prev,
        [scopeKey]: {
          ...effectivePitByQuarter,
          [activeDetailCalc.quarter]: nextByBranch,
        },
      }));
    }
    showToast(`Đã lưu phân bổ doanh thu miễn TNCN cho ${activeDetailCalc.periodLabel}.`);
  };

  const handleInspectBranchBook = (branchId: string) => {
    const targetBranch = sellingBranches.find((b) => b.id === branchId);
    if (targetBranch) {
      const info = { id: targetBranch.id, code: targetBranch.code, name: targetBranch.name };
      try {
        localStorage.setItem(ACTIVE_BRANCH_STORAGE_KEY, JSON.stringify(info));
        window.dispatchEvent(new CustomEvent(BRANCH_CHANGED_EVENT, { detail: info }));
      } catch {
        // ignore storage errors
      }
      setUseAllBranches(false);
    }
    setBookInitialQuarter(activeDetailCalc.quarter);
    setActiveTab('book');
  };

  const handleOpenDraftInvoice = (row: SimpleRevenueRow) => {
    if (!row.invoiceNumber) {
      setEditingInvoiceRow({
        ...row,
        invoiceSymbol: row.invoiceSymbol || profile.defaultInvoiceSymbol || `1C${String(year).slice(-2)}TMT`,
        invoiceNumber: getNextEInvoiceNumber(revenues),
        invoiceDate: row.invoiceDate || row.orderDate || new Date().toISOString().slice(0, 10),
      });
    } else {
      setEditingInvoiceRow(row);
    }
  };

  const handleDownloadBookExcel = (quarter: number, branchId: string, rows: SimpleRevenueRow[]) => {
    const targetCalc =
      quarter === 0
        ? annualCalc
        : computeQuarterTaxCalculation({
            year,
            quarter,
            allRevenues: revenues,
            allBranches: branches,
            scopeBranchId: branchId,
            isExempt,
            pitDeductionByBranch: effectivePitByQuarter[quarter] || {},
            remainingAnnualPitLimit: ANNUAL_PIT_EXEMPTION_LIMIT,
          });
    downloadTaxAndRevenueBookExcel(profile, targetCalc, rows, 'BOOK');
    showToast(`Đã tải sổ ${bookCode} (${quarter === 0 ? `Cả năm ${year}` : `Quý ${quarter}/${year}`}).`);
  };

  const handleDownloadAnnualExcelSummary = () => {
    const yearOriginals = filterRevenuesByScope(revenues, {
      year,
      quarter: 0,
      branchId: scopeBranchId,
      includeExcluded: false,
      includeAdjustments: false,
    });
    downloadTaxAndRevenueBookExcel(profile, annualCalc, yearOriginals, 'ALL', quarterRows);
    showToast(`Đã tải báo cáo tổng hợp cả năm ${year} (kèm đối chiếu 4 quý & từng chi nhánh).`);
  };

  const isConsolidated = scopeBranchId === 'ALL';
  const annualDeadlineMeta = getQuarterDeadlineMeta(year, 0);

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: 12, paddingBottom: 28 }}>
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      {/* 1. Header 1 dòng gọn chuẩn Enterprise Sentence case */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <Landmark size={20} color="#0f766e" />
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 800, color: '#0f172a' }}>Thuế &amp; sổ sách</h1>
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              padding: '3px 9px',
              borderRadius: 999,
              fontSize: 12,
              fontWeight: 600,
              background: isConsolidated ? '#f0fdfa' : '#fef3c7',
              color: isConsolidated ? '#0f766e' : '#92400e',
              border: `1px solid ${isConsolidated ? '#99f6e4' : '#fde68a'}`,
            }}
          >
            <Building2 size={12} />
            <span>
              {isConsolidated
                ? `Hợp nhất toàn bộ (${sellingBranches.length || annualCalc.branchCount} chi nhánh)`
                : `Theo menu: ${selectedBranchObj?.name || topbarBranch.name || 'Chi nhánh đang chọn'}`}
            </span>
          </span>
          {isLoading && <Loader2 size={15} className="animate-spin" color="#0f766e" />}
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            aria-pressed={isConsolidated}
            title="Bật để hợp nhất toàn bộ chi nhánh; tắt để lọc theo chi nhánh đang chọn trên thanh menu trên cùng"
            onClick={() => setUseAllBranches((prev) => !prev)}
            style={{
              height: 34,
              padding: '0 12px',
              borderRadius: 8,
              border: `1px solid ${isConsolidated ? '#0f766e' : '#cbd5e1'}`,
              background: isConsolidated ? '#f0fdfa' : '#ffffff',
              color: isConsolidated ? '#0f766e' : '#334155',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12.5,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {isConsolidated ? <CheckSquare size={15} color="#0f766e" /> : <Square size={15} color="#64748b" />}
            <span>
              Toàn bộ chi nhánh{sellingBranches.length > 0 ? ` (${sellingBranches.length} CN)` : ''}
            </span>
          </button>

          <select
            aria-label="Chọn năm tính thuế"
            className="po-ctrl-select"
            style={{ height: 34, minWidth: 102, fontWeight: 600 }}
            value={year}
            onChange={(e) => {
              setYear(Number(e.target.value));
              setSelectedPeriodQuarter(null);
            }}
          >
            {[currentYear, currentYear - 1].map((y) => (
              <option key={y} value={y}>
                Năm {y}
              </option>
            ))}
          </select>

          <button type="button" className="po-btn po-btn-secondary" style={{ height: 34 }} onClick={() => setIsProfileOpen(true)}>
            <Settings2 size={14} />
            <span>Hồ sơ thuế</span>
          </button>
        </div>
      </div>

      {/* Thông báo gọn khi đang lọc xem 1 chi nhánh từ menu bar */}
      {!isConsolidated && (
        <div
          style={{
            background: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: 8,
            padding: '7px 12px',
            fontSize: 12.5,
            color: '#92400e',
          }}
        >
          Đang xem riêng <strong>{selectedBranchObj?.name || topbarBranch.name}</strong>. Tờ khai nộp thuế cần gộp toàn bộ chi nhánh.
        </div>
      )}

      {/* 2. Thanh 3 Tab gạch chân: Tờ khai thuế | Sổ doanh thu | Hóa đơn điện tử */}
      <div
        role="tablist"
        aria-label="Chuyển mục thuế và hóa đơn điện tử"
        style={{ display: 'flex', gap: 24, borderBottom: '1px solid #e2e8f0' }}
      >
        {(
          [
            { id: 'declaration', label: 'Tờ khai thuế' },
            { id: 'book', label: `Sổ doanh thu (${bookCode})` },
            { id: 'einvoice', label: 'Hóa đơn điện tử', badge: isExempt ? 0 : pendingEInvoiceCount },
          ] as const
        ).map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                background: 'transparent',
                border: 'none',
                borderBottom: active ? '2px solid #0f766e' : '2px solid transparent',
                padding: '8px 2px 10px',
                marginBottom: -1,
                fontSize: 14,
                fontWeight: active ? 700 : 500,
                color: active ? '#0f766e' : '#64748b',
                cursor: 'pointer',
              }}
            >
              <span>{tab.label}</span>
              {'badge' in tab && tab.badge > 0 && (
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '1px 6px',
                    borderRadius: 999,
                    background: '#fef3c7',
                    color: '#92400e',
                  }}
                >
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ==================================================================== */}
      {/* TAB 1A: TRANG TỔNG QUAN THUẾ (CHUẨN KIOTVIET + HỢP NHẤT CHI NHÁNH)   */}
      {/* ==================================================================== */}
      {activeTab === 'declaration' && selectedPeriodQuarter === null && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          {/* Card tổng lũy kế năm toàn chuỗi */}
          <div
            style={{
              background: '#ffffff',
              border: '1px solid #e2e8f0',
              borderRadius: 10,
              padding: '14px 20px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 20,
              flexWrap: 'wrap',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 28, flexWrap: 'wrap' }}>
              <div>
                <div style={{ fontSize: 12, color: '#64748b' }}>Tổng doanh thu lũy kế tính thuế năm {year}</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                  {formatVnd(annualCalc.periodRevenue)}
                </div>
              </div>
              <div style={{ width: 1, height: 34, background: '#e2e8f0' }} />
              <div>
                <div style={{ fontSize: 12, color: '#64748b' }}>Thuế GTGT lũy kế</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#0369a1', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                  {formatVnd(annualCalc.vatAmount)}
                </div>
              </div>
              <div style={{ width: 1, height: 34, background: '#e2e8f0' }} />
              <div>
                <div style={{ fontSize: 12, color: '#64748b' }}>Thuế TNCN lũy kế</div>
                <div style={{ fontSize: 16, fontWeight: 700, color: '#b45309', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                  {formatVnd(annualCalc.pitAmount)}
                </div>
              </div>
              <div style={{ width: 1, height: 34, background: '#e2e8f0' }} />
              <div>
                <div style={{ fontSize: 12, color: '#64748b' }}>Tổng tiền thuế lũy kế phải nộp</div>
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0f766e', fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
                  {formatVnd(annualCalc.totalTax)}
                </div>
              </div>
            </div>

            <button
              type="button"
              className="po-btn po-btn-secondary"
              style={{ height: 34, flexShrink: 0 }}
              onClick={handleDownloadAnnualExcelSummary}
            >
              <FileSpreadsheet size={14} color="#059669" />
              <span>Tải tổng hợp năm {year} (.xlsx)</span>
            </button>
          </div>

          {/* Bảng kỳ kê khai: Nhóm 2 = 4 Quý (Q4 -> Q1 chuẩn KiotViet), Nhóm 1 = Thông báo năm */}
          <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table className="po-branch-table" style={{ width: '100%', minWidth: 980, borderCollapse: 'collapse' }}>
                <colgroup>
                  <col style={{ width: 52 }} />
                  <col style={{ width: 126 }} />
                  <col style={{ width: 178 }} />
                  <col style={{ width: 112 }} />
                  <col style={{ width: 148 }} />
                  <col style={{ width: 92 }} />
                  <col style={{ width: 142 }} />
                  <col style={{ width: 210 }} />
                </colgroup>
                <thead>
                  <tr>
                    <th style={{ textAlign: 'center' }}>STT</th>
                    <th style={{ textAlign: 'left' }}>Kỳ kê khai</th>
                    <th style={{ textAlign: 'left' }}>Hạn nộp</th>
                    <th style={{ textAlign: 'center' }}>Lần kê khai</th>
                    <th style={{ textAlign: 'center' }}>Trạng thái tờ khai</th>
                    <th style={{ textAlign: 'center' }}>Chi nhánh</th>
                    <th style={{ textAlign: 'right' }}>Số tiền thuế</th>
                    <th style={{ textAlign: 'right' }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {isExempt ? (
                    <tr>
                      <td style={{ textAlign: 'center', color: '#64748b' }}>1</td>
                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>Cả năm {year}</div>
                        <div style={{ fontSize: 11.5, color: '#0f766e' }}>Mẫu 01/TKN-CNKD</div>
                      </td>
                      <td>
                        <div style={{ fontSize: 12.5, color: '#334155' }}>{annualDeadlineMeta.deadlineText}</div>
                        {annualDeadlineMeta.isOverdue && (
                          <div style={{ fontSize: 11.5, color: '#c2410c', fontStyle: 'italic' }}>
                            Quá hạn nộp {annualDeadlineMeta.overdueDays} ngày
                          </div>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: 12.5, color: '#334155' }}>Lần đầu</td>
                      <td style={{ textAlign: 'center' }}>
                        {annualDeadlineMeta.isCurrentOrFuture ? (
                          <span style={{ padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, background: '#fef3c7', color: '#92400e' }}>
                            Đang cập nhật
                          </span>
                        ) : (
                          <select
                            aria-label={`Trạng thái tờ khai năm ${year}`}
                            value={filingStatusByKey[`${year}_0`] || 'unsubmitted'}
                            onChange={(e) =>
                              setFilingStatusByKey((p) => ({
                                ...p,
                                [`${year}_0`]: e.target.value as FilingStatus,
                              }))
                            }
                            style={{ height: 28, padding: '0 8px', borderRadius: 6, border: '1px solid #cbd5e1', background: '#ffffff', fontSize: 12, fontWeight: 600, cursor: 'pointer' }}
                          >
                            <option value="unsubmitted">Chưa nộp</option>
                            <option value="submitted">Đã nộp</option>
                          </select>
                        )}
                      </td>
                      <td style={{ textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#047857' }}>
                        {annualCalc.activeBranchCount}/{annualCalc.branchCount} CN
                      </td>
                      <td style={{ textAlign: 'right', fontWeight: 700, color: '#0f766e', fontVariantNumeric: 'tabular-nums' }}>
                        0 đ
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button type="button" className="po-branch-btn-view" onClick={() => setSelectedPeriodQuarter(0)}>
                            <Eye size={12} />
                            <span>Xem chi tiết</span>
                          </button>
                          <button type="button" className="po-branch-btn-order" onClick={handleDownloadAnnualExcelSummary}>
                            <Download size={12} />
                            <span>Tải Excel</span>
                          </button>
                        </div>
                      </td>
                    </tr>
                  ) : (
                    quarterRowsDescending.map((row, idx) => {
                      const deadlineMeta = getQuarterDeadlineMeta(year, row.quarter);
                      const statusKey = `${year}_${row.quarter}`;
                      const filingStatus = filingStatusByKey[statusKey] || 'unsubmitted';
                      const isSubmitted = filingStatus === 'submitted';
                      const hasAdjAfterSubmit = isSubmitted && row.calc.attachedAdjustmentCount > 0;

                      return (
                        <tr key={row.quarter}>
                          <td style={{ textAlign: 'center', color: '#64748b' }}>{idx + 1}</td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap' }}>
                              Quý {row.quarter}/{year}
                            </div>
                            <div style={{ fontSize: 11.5, color: '#64748b', fontVariantNumeric: 'tabular-nums' }}>
                              DT: {formatVnd(row.calc.periodRevenue)}
                            </div>
                          </td>
                          <td>
                            <div style={{ fontSize: 12.5, color: '#334155' }}>{deadlineMeta.deadlineText}</div>
                            {deadlineMeta.isOverdue && !isSubmitted && (
                              <div style={{ fontSize: 11.5, color: '#c2410c', fontStyle: 'italic' }}>
                                Quá hạn nộp {deadlineMeta.overdueDays} ngày
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'center', fontSize: 12.5, color: '#334155', whiteSpace: 'nowrap' }}>
                            {hasAdjAfterSubmit ? 'Bổ sung (1)' : 'Lần đầu'}
                          </td>
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                            {deadlineMeta.isCurrentOrFuture ? (
                              <span style={{ display: 'inline-block', padding: '3px 10px', borderRadius: 999, fontSize: 12, fontWeight: 600, background: '#fef3c7', color: '#92400e' }}>
                                Đang cập nhật
                              </span>
                            ) : (
                              <select
                                aria-label={`Trạng thái tờ khai Quý ${row.quarter}/${year}`}
                                value={filingStatus}
                                onChange={(e) => {
                                  const next = e.target.value as FilingStatus;
                                  setFilingStatusByKey((p) => ({ ...p, [statusKey]: next }));
                                  showToast(
                                    next === 'submitted'
                                      ? `Đã đánh dấu Quý ${row.quarter}/${year} là Đã nộp.`
                                      : `Đã chuyển Quý ${row.quarter}/${year} về Chưa nộp.`,
                                    'info'
                                  );
                                }}
                                style={{
                                  height: 28,
                                  padding: '0 8px',
                                  borderRadius: 6,
                                  border: `1px solid ${isSubmitted ? '#86efac' : '#cbd5e1'}`,
                                  background: isSubmitted ? '#ecfdf5' : '#ffffff',
                                  color: isSubmitted ? '#047857' : '#334155',
                                  fontSize: 12,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                  outline: 'none',
                                }}
                              >
                                <option value="unsubmitted">Chưa nộp</option>
                                <option value="submitted">Đã nộp</option>
                              </select>
                            )}
                          </td>
                          <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                            <span
                              style={{
                                display: 'inline-block',
                                padding: '2px 8px',
                                borderRadius: 999,
                                fontSize: 11.5,
                                fontWeight: 600,
                                background: row.calc.activeBranchCount > 0 ? '#ecfdf5' : '#f1f5f9',
                                color: row.calc.activeBranchCount > 0 ? '#047857' : '#64748b',
                              }}
                            >
                              {row.calc.activeBranchCount}/{row.calc.branchCount} CN
                            </span>
                          </td>
                          <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                            <div style={{ fontWeight: 700, color: '#0f766e' }}>{formatVnd(row.calc.totalTax)}</div>
                            {row.calc.attachedAdjustmentCount > 0 && (
                              <div style={{ fontSize: 11, color: '#1d4ed8' }}>
                                {row.calc.attachedAdjustmentCount} HĐ ĐC/TT
                              </div>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', gap: 6, flexShrink: 0 }}>
                              <button
                                type="button"
                                className="po-branch-btn-view"
                                onClick={() => setSelectedPeriodQuarter(row.quarter)}
                              >
                                <Eye size={12} />
                                <span>Xem chi tiết</span>
                              </button>
                              <button
                                type="button"
                                className="po-branch-btn-order"
                                onClick={() => {
                                  const qRevs = filterRevenuesByScope(revenues, {
                                    year,
                                    quarter: row.quarter,
                                    branchId: scopeBranchId,
                                  });
                                  downloadTaxAndRevenueBookExcel(profile, row.calc, qRevs, 'ALL');
                                  showToast(`Đã tải hồ sơ thuế ${row.label} (.xlsx).`);
                                }}
                              >
                                <Download size={12} />
                                <span>Tải Excel</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ==================================================================== */}
      {/* TAB 1B: CHI TIẾT TỜ KHAI QUÝ (MẪU 01/CNKD TINH GỌN + HĐ ĐC/TT)       */}
      {/* ==================================================================== */}
      {activeTab === 'declaration' && selectedPeriodQuarter !== null && (
        <TaxDeclarationDetailView
          profile={profile}
          calc={activeDetailCalc}
          attachedAdjustments={attachedAdjustmentsInPeriod}
          unattachedAdjustmentCount={unattachedAdjustments.length}
          isExempt={isExempt}
          onBackToOverview={() => setSelectedPeriodQuarter(null)}
          onOpenProfile={() => setIsProfileOpen(true)}
          onOpenPreview={() => setIsDeclarationPreviewOpen(true)}
          onOpenPitDeduction={() => setIsPitDeductionOpen(true)}
          onOpenAttachAdjustment={() => setIsAttachAdjustmentOpen(true)}
          onDetachAdjustment={(row) => void handleDetachAdjustment(row)}
          onDownloadXml={() => {
            downloadHtkkDeclarationXml(profile, activeDetailCalc);
            showToast(`Đã tải tệp XML (HTKK) — ${activeDetailCalc.periodLabel}.`);
          }}
          onDownloadExcel={() => {
            downloadTaxAndRevenueBookExcel(
              profile,
              activeDetailCalc,
              activePeriodRevenues,
              'ALL',
              activeDetailCalc.quarter === 0 ? quarterRows : undefined
            );
            showToast(`Đã tải file Excel tổng hợp — ${activeDetailCalc.periodLabel}.`);
          }}
          onInspectBranchBook={handleInspectBranchBook}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 2: SỔ DOANH THU (S1a-HKD / S2a-HKD)                              */}
      {/* ==================================================================== */}
      {activeTab === 'book' && (
        <TaxRevenueBookTab
          year={year}
          bookCode={bookCode}
          isExempt={isExempt}
          branches={branches}
          revenues={revenues}
          scopeBranchId={scopeBranchId}
          initialQuarter={bookInitialQuarter}
          onEditInvoice={handleOpenDraftInvoice}
          onToggleExclude={(row) => void handleToggleExclude(row)}
          onDownloadBookExcel={handleDownloadBookExcel}
        />
      )}

      {/* ==================================================================== */}
      {/* TAB 3: HÓA ĐƠN ĐIỆN TỬ (XUẤT FILE XML/EXCEL TỰ NỘP CQT)              */}
      {/* ==================================================================== */}
      {activeTab === 'einvoice' && (
        <TaxEInvoiceTab
          year={year}
          isExempt={isExempt}
          branches={branches}
          revenues={revenues}
          scopeBranchId={scopeBranchId}
          onDraftOrEditInvoice={handleOpenDraftInvoice}
          onBulkDraftInvoices={handleBulkDraftInvoices}
          onUpdateSubmissionStatus={handleUpdateSubmissionStatus}
          onCreateAdjustmentFrom={(orig) => {
            setAdjustmentPreselectedOriginal(orig || null);
            setIsCreateAdjustmentOpen(true);
          }}
          onPreviewInvoice={setPreviewEInvoiceRow}
          onDownloadXml={(rows) => {
            downloadEInvoiceXml(profile, rows);
            showToast(`Đã xuất file XML HĐĐT (${rows.length} hóa đơn) để tự nộp Cổng HĐĐT.`);
          }}
          onDownloadExcel={(rows, tag) => {
            downloadEInvoiceBatchExcel(profile, rows, tag);
            showToast(`Đã tải bảng kê Excel HĐĐT (${rows.length} chứng từ).`);
          }}
        />
      )}

      {/* Modals */}
      <SimpleTaxProfileModal
        isOpen={isProfileOpen}
        profile={profile}
        onClose={() => setIsProfileOpen(false)}
        onSave={handleSaveProfile}
      />

      <PitDeductionModal
        isOpen={isPitDeductionOpen}
        periodLabel={activeDetailCalc.periodLabel}
        branchBreakdowns={activeDetailCalc.branchBreakdowns}
        annualLimit={ANNUAL_PIT_EXEMPTION_LIMIT}
        usedInOtherQuarters={usedInOtherQuarters}
        onClose={() => setIsPitDeductionOpen(false)}
        onSave={handleSavePitDeductions}
      />

      <SimpleInvoiceRefModal
        row={editingInvoiceRow}
        defaultSymbol={profile.defaultInvoiceSymbol}
        onClose={() => setEditingInvoiceRow(null)}
        onSave={handleUpdateInvoiceRef}
      />

      <CreateAdjustmentInvoiceModal
        isOpen={isCreateAdjustmentOpen}
        allRevenues={revenues}
        preselectedOriginal={adjustmentPreselectedOriginal}
        defaultSymbol={profile.defaultInvoiceSymbol}
        defaultAttachToQuarter={
          activeTab === 'declaration' && selectedPeriodQuarter && selectedPeriodQuarter > 0
            ? { year, quarter: selectedPeriodQuarter }
            : null
        }
        onClose={() => {
          setIsCreateAdjustmentOpen(false);
          setAdjustmentPreselectedOriginal(null);
        }}
        onCreate={handleCreateAdjustmentInvoice}
      />

      <AttachAdjustmentModal
        isOpen={isAttachAdjustmentOpen}
        periodLabel={activeDetailCalc.periodLabel}
        availableInvoices={unattachedAdjustments}
        onClose={() => setIsAttachAdjustmentOpen(false)}
        onAttach={handleAttachAdjustments}
      />

      <TaxDeclarationPrintPreviewModal
        isOpen={isDeclarationPreviewOpen}
        profile={profile}
        calc={activeDetailCalc}
        onClose={() => setIsDeclarationPreviewOpen(false)}
        onDownloadXml={() => {
          downloadHtkkDeclarationXml(profile, activeDetailCalc);
          showToast(`Đã tải tệp XML (HTKK) — ${activeDetailCalc.periodLabel}.`);
        }}
      />

      <EInvoicePrintPreviewModal
        row={previewEInvoiceRow}
        profile={profile}
        onClose={() => setPreviewEInvoiceRow(null)}
        onDownloadXml={(row) => {
          downloadEInvoiceXml(profile, [row]);
          showToast(`Đã xuất file XML HĐĐT ${row.invoiceNumber || row.orderCode}.`);
        }}
      />
    </div>
  );
};
