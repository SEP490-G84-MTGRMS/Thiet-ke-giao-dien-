import * as XLSX from 'xlsx';

export interface SimpleTaxProfile {
  id: string;
  taxpayerName: string;
  taxCode: string;
  businessLocation: string;
  phoneNumber: string;
  taxAuthorityName: string;
  householdGroup: 1 | 2;
  businessSectorName: string;
  defaultInvoiceSymbol: string;
  signerName: string;
}

export interface TaxBranchInfo {
  id: string;
  code: string;
  name: string;
  address: string;
  branchType?: string;
  isMain?: boolean;
  isWarehouse?: boolean;
  isActive?: boolean;
}

export type EInvoiceSubmissionStatus = 'NotCreated' | 'Drafted' | 'Submitted';

export interface SimpleRevenueRow {
  id: string;
  orderCode: string;
  orderDate: string;
  branchId: string;
  branchName: string;
  customerName: string;
  customerTaxCode: string;
  paymentMethod: string;
  amount: number;
  vatTaxable?: boolean; // false => Không chịu thuế GTGT (vd: nông sản chưa sơ chế)
  vatRate: number;
  pitRate: number;
  invoiceSymbol: string;
  invoiceNumber: string;
  invoiceDate: string;
  taxAuthorityCode: string;
  nature: 'Original' | 'Adjusted' | 'Replaced';
  relatedInvoiceId?: string;
  relatedInvoiceNumber: string;
  relatedInvoiceSymbol: string;
  relatedInvoiceDate?: string;
  relatedInvoiceAmount?: number;
  declaredYear?: number | null;
  declaredQuarter?: number | null;
  adjustmentReason?: string;
  status: 'Pending' | 'Issued' | 'Excluded';
  submissionStatus?: EInvoiceSubmissionStatus;
  excludeReason: string;
}

export interface SimpleBranchTaxBreakdown {
  branchId: string;
  branchCode: string;
  branchName: string;
  branchAddress: string;
  transactionCount: number;
  pendingInvoiceCount: number;
  vatTaxableRevenue: number;
  vatNonTaxableRevenue: number;
  adjustmentDeltaRevenue: number;
  revenue: number;
  revenueSharePercent: number;
  vatAmount: number;
  pitDeductionApplied: number;
  pitTaxableRevenue: number;
  pitAmount: number;
  totalTax: number;
}

export interface SimpleTaxCalculation {
  year: number;
  quarter: number; // 0 = Cả năm, 1..4 = Quý
  periodLabel: string;
  deadline: string;
  formCode: '01/TKN-CNKD' | '01/CNKD';
  bookCode: 'S1a-HKD' | 'S2a-HKD';
  scopeBranchId: string; // 'ALL' or branchId
  scopeLabel: string;
  isConsolidated: boolean;
  branchCount: number;
  activeBranchCount: number;
  transactionCount: number;
  pendingInvoiceCount: number;
  vatTaxableRevenue: number;
  vatNonTaxableRevenue: number;
  adjustmentDeltaRevenue: number;
  attachedAdjustmentCount: number;
  periodRevenue: number;
  pitDeductionLimit: number;
  pitDeductionApplied: number;
  pitDeductionCarryOver: number;
  pitTaxableRevenue: number;
  standardVatRate: number;
  standardPitRate: number;
  vatAmount: number;
  pitAmount: number;
  totalTax: number;
  branchBreakdowns: SimpleBranchTaxBreakdown[];
}

export interface QuarterTaxSummaryRow {
  quarter: number;
  label: string;
  deadline: string;
  calc: SimpleTaxCalculation;
}

export interface QuarterDeadlineMeta {
  deadlineText: string;
  isCurrentOrFuture: boolean;
  isOverdue: boolean;
  overdueDays: number;
}

export const ANNUAL_PIT_EXEMPTION_LIMIT = 1_000_000_000;

/**
 * Returns true if a branch record represents a non-selling central warehouse.
 */
export function isWarehouseBranch(branch: TaxBranchInfo): boolean {
  if (branch.isWarehouse) return true;
  if (String(branch.branchType || '').toUpperCase() === 'WAREHOUSE') return true;
  return /^KHO[-_\s]/i.test(String(branch.code || '').trim());
}

/**
 * Resolves the effective offline e-invoice submission status for a row.
 */
export function resolveEInvoiceSubmissionStatus(row: SimpleRevenueRow): EInvoiceSubmissionStatus {
  if (row.submissionStatus) return row.submissionStatus;
  if (!row.invoiceNumber) return 'NotCreated';
  return row.taxAuthorityCode ? 'Submitted' : 'Drafted';
}

/**
 * Computes the net revenue delta contributed by an Adjusted or Replaced e-invoice
 * to its declared (original) tax period.
 */
export function getAdjustmentRevenueDelta(row: SimpleRevenueRow): number {
  if (row.nature === 'Adjusted') {
    return Number(row.amount || 0);
  }
  if (row.nature === 'Replaced') {
    return Number(row.amount || 0) - Number(row.relatedInvoiceAmount || 0);
  }
  return 0;
}

/**
 * Parses an ISO date string (YYYY-MM-DD) into its calendar year and quarter (1..4).
 */
export function parseOrderYearQuarter(orderDate: string): { year: number; quarter: number } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(orderDate || '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isFinite(year) || month < 1 || month > 12) return null;
  return { year, quarter: Math.floor((month - 1) / 3) + 1 };
}

/**
 * Returns the statutory filing deadline label for a quarter (1..4) or full year (0).
 */
export function getPeriodDeadlineLabel(year: number, quarter: number): string {
  if (quarter === 1) return `30/04/${year}`;
  if (quarter === 2) return `31/07/${year}`;
  if (quarter === 3) return `31/10/${year}`;
  return `31/01/${year + 1}`;
}

/**
 * Computes deadline display status (current quarter vs. overdue days) like KiotViet.
 */
export function getQuarterDeadlineMeta(
  year: number,
  quarter: number,
  referenceDate: Date = new Date()
): QuarterDeadlineMeta {
  const refYear = referenceDate.getFullYear();
  const refQuarter = Math.floor(referenceDate.getMonth() / 3) + 1;

  if (quarter === 0) {
    const deadlineDate = new Date(year + 1, 0, 31);
    const isCurrentOrFuture = year >= refYear;
    const diffMs = referenceDate.getTime() - deadlineDate.getTime();
    const overdueDays = !isCurrentOrFuture && diffMs > 0 ? Math.floor(diffMs / 86_400_000) : 0;
    return {
      deadlineText: isCurrentOrFuture ? 'Chưa đến kỳ nộp tờ khai' : `31/01/${year + 1}`,
      isCurrentOrFuture,
      isOverdue: overdueDays > 0,
      overdueDays,
    };
  }

  const isCurrentOrFuture = year > refYear || (year === refYear && quarter >= refQuarter);
  if (isCurrentOrFuture) {
    return {
      deadlineText: 'Chưa đến kỳ nộp tờ khai',
      isCurrentOrFuture: true,
      isOverdue: false,
      overdueDays: 0,
    };
  }

  const deadlineDate =
    quarter === 1
      ? new Date(year, 3, 30)
      : quarter === 2
        ? new Date(year, 6, 31)
        : quarter === 3
          ? new Date(year, 9, 31)
          : new Date(year + 1, 0, 31);
  const diffMs = referenceDate.getTime() - deadlineDate.getTime();
  const overdueDays = diffMs > 0 ? Math.floor(diffMs / 86_400_000) : 0;

  return {
    deadlineText: getPeriodDeadlineLabel(year, quarter),
    isCurrentOrFuture: false,
    isOverdue: overdueDays > 0,
    overdueDays,
  };
}

/**
 * Filters revenue rows by year, quarter (0 = full year), branch ('ALL' or id), exclusion, and nature.
 * By default excludes Adjusted/Replaced records so they are only applied to their declared original period.
 */
export function filterRevenuesByScope(
  revenues: SimpleRevenueRow[],
  params: {
    year: number;
    quarter: number;
    branchId: string;
    includeExcluded?: boolean;
    includeAdjustments?: boolean;
  }
): SimpleRevenueRow[] {
  return revenues.filter((row) => {
    if (!params.includeExcluded && row.status === 'Excluded') return false;
    if (!params.includeAdjustments && row.nature !== 'Original') return false;
    if (params.branchId !== 'ALL' && row.branchId !== params.branchId) return false;
    const parsed = parseOrderYearQuarter(row.orderDate);
    if (!parsed || parsed.year !== params.year) return false;
    if (params.quarter !== 0 && parsed.quarter !== params.quarter) return false;
    return true;
  });
}

/**
 * Returns Adjusted/Replaced e-invoices explicitly attached to a specific (year, quarter, branch) declaration.
 */
export function getAttachedAdjustmentsForPeriod(
  revenues: SimpleRevenueRow[],
  params: { year: number; quarter: number; branchId: string }
): SimpleRevenueRow[] {
  return revenues.filter((row) => {
    if (row.status === 'Excluded' || row.nature === 'Original') return false;
    if (params.branchId !== 'ALL' && row.branchId !== params.branchId) return false;
    if (row.declaredYear !== params.year) return false;
    if (params.quarter !== 0 && row.declaredQuarter !== params.quarter) return false;
    return true;
  });
}

/**
 * Resolves the list of selling branches to display in a tax calculation scope.
 */
export function resolveScopedBranches(
  allBranches: TaxBranchInfo[],
  revenues: SimpleRevenueRow[],
  scopeBranchId: string
): TaxBranchInfo[] {
  const map = new Map<string, TaxBranchInfo>();
  for (const branch of allBranches) {
    if (isWarehouseBranch(branch)) continue;
    if (scopeBranchId !== 'ALL' && branch.id !== scopeBranchId) continue;
    map.set(branch.id, branch);
  }
  for (const row of revenues) {
    if (scopeBranchId !== 'ALL' && row.branchId !== scopeBranchId) continue;
    if (!map.has(row.branchId)) {
      map.set(row.branchId, {
        id: row.branchId,
        code: row.branchId.slice(0, 6).toUpperCase(),
        name: row.branchName || 'Chi nhánh mặc định',
        address: '',
      });
    }
  }
  return Array.from(map.values());
}

/**
 * Computes exact multi-branch tax metrics for a single quarter (1..4), splitting VAT-taxable vs.
 * VAT-non-taxable goods and applying revenue deltas from attached Adjusted/Replaced e-invoices.
 */
export function computeQuarterTaxCalculation(params: {
  year: number;
  quarter: number;
  allRevenues: SimpleRevenueRow[];
  allBranches: TaxBranchInfo[];
  scopeBranchId: string;
  isExempt: boolean;
  pitDeductionByBranch: Record<string, number>;
  remainingAnnualPitLimit: number;
}): SimpleTaxCalculation {
  const {
    year,
    quarter,
    allRevenues,
    allBranches,
    scopeBranchId,
    isExempt,
    pitDeductionByBranch,
    remainingAnnualPitLimit,
  } = params;

  const baseRows = filterRevenuesByScope(allRevenues, {
    year,
    quarter,
    branchId: scopeBranchId,
    includeExcluded: false,
    includeAdjustments: false,
  });
  const attachedAdjustments = getAttachedAdjustmentsForPeriod(allRevenues, {
    year,
    quarter,
    branchId: scopeBranchId,
  });
  const scopedBranches = resolveScopedBranches(
    allBranches,
    [...baseRows, ...attachedAdjustments],
    scopeBranchId
  );

  const standardVatRate = isExempt ? 0 : 1.0;
  const standardPitRate = isExempt ? 0 : 0.5;

  // Precompute revenue per branch so revenue share percentages are exact
  const branchPreMetrics = scopedBranches.map((branch) => {
    const bBase = baseRows.filter((r) => r.branchId === branch.id);
    const bAdj = attachedAdjustments.filter((r) => r.branchId === branch.id);

    const baseTaxable = bBase
      .filter((r) => r.vatTaxable !== false)
      .reduce((s, r) => s + Number(r.amount || 0), 0);
    const baseNonTaxable = bBase
      .filter((r) => r.vatTaxable === false)
      .reduce((s, r) => s + Number(r.amount || 0), 0);

    const adjTaxableDelta = bAdj
      .filter((r) => r.vatTaxable !== false)
      .reduce((s, r) => s + getAdjustmentRevenueDelta(r), 0);
    const adjNonTaxableDelta = bAdj
      .filter((r) => r.vatTaxable === false)
      .reduce((s, r) => s + getAdjustmentRevenueDelta(r), 0);

    const vatTaxableRevenue = Math.max(0, baseTaxable + adjTaxableDelta);
    const vatNonTaxableRevenue = Math.max(0, baseNonTaxable + adjNonTaxableDelta);
    const adjustmentDeltaRevenue = adjTaxableDelta + adjNonTaxableDelta;
    const revenue = vatTaxableRevenue + vatNonTaxableRevenue;

    return {
      branch,
      transactionCount: bBase.length,
      pendingInvoiceCount: bBase.filter((r) => !r.invoiceNumber).length,
      vatTaxableRevenue,
      vatNonTaxableRevenue,
      adjustmentDeltaRevenue,
      revenue,
    };
  });

  const totalPeriodRevenue = branchPreMetrics.reduce((s, m) => s + m.revenue, 0);
  let remainingCap = Math.max(0, remainingAnnualPitLimit);

  const branchBreakdowns: SimpleBranchTaxBreakdown[] = branchPreMetrics.map((m) => {
    const requestedDeduction = Math.max(0, Number(pitDeductionByBranch[m.branch.id] || 0));
    const pitDeductionApplied = isExempt
      ? m.revenue
      : Math.min(m.revenue, remainingCap, requestedDeduction);
    if (!isExempt) {
      remainingCap = Math.max(0, remainingCap - pitDeductionApplied);
    }

    const pitTaxableRevenue = isExempt ? 0 : Math.max(0, m.revenue - pitDeductionApplied);
    const vatAmount = isExempt ? 0 : Math.round((m.vatTaxableRevenue * standardVatRate) / 100);
    const pitAmount = isExempt ? 0 : Math.round((pitTaxableRevenue * standardPitRate) / 100);

    return {
      branchId: m.branch.id,
      branchCode: m.branch.code,
      branchName: m.branch.name,
      branchAddress: m.branch.address,
      transactionCount: m.transactionCount,
      pendingInvoiceCount: m.pendingInvoiceCount,
      vatTaxableRevenue: m.vatTaxableRevenue,
      vatNonTaxableRevenue: m.vatNonTaxableRevenue,
      adjustmentDeltaRevenue: m.adjustmentDeltaRevenue,
      revenue: m.revenue,
      revenueSharePercent: totalPeriodRevenue > 0 ? (m.revenue / totalPeriodRevenue) * 100 : 0,
      vatAmount,
      pitDeductionApplied,
      pitTaxableRevenue,
      pitAmount,
      totalTax: vatAmount + pitAmount,
    };
  });

  const vatAmount = branchBreakdowns.reduce((s, b) => s + b.vatAmount, 0);
  const pitDeductionApplied = branchBreakdowns.reduce((s, b) => s + b.pitDeductionApplied, 0);
  const pitTaxableRevenue = branchBreakdowns.reduce((s, b) => s + b.pitTaxableRevenue, 0);
  const pitAmount = branchBreakdowns.reduce((s, b) => s + b.pitAmount, 0);
  const isConsolidated = scopeBranchId === 'ALL';
  const scopeLabel = isConsolidated
    ? `Toàn bộ chi nhánh (${scopedBranches.length} chi nhánh)`
    : scopedBranches[0]?.name || 'Chi nhánh đang chọn';

  return {
    year,
    quarter,
    periodLabel: `Quý ${quarter}/${year}`,
    deadline: getPeriodDeadlineLabel(year, quarter),
    formCode: isExempt ? '01/TKN-CNKD' : '01/CNKD',
    bookCode: isExempt ? 'S1a-HKD' : 'S2a-HKD',
    scopeBranchId,
    scopeLabel,
    isConsolidated,
    branchCount: scopedBranches.length,
    activeBranchCount: branchBreakdowns.filter((b) => b.revenue > 0).length,
    transactionCount: baseRows.length,
    pendingInvoiceCount: baseRows.filter((r) => !r.invoiceNumber).length,
    vatTaxableRevenue: branchBreakdowns.reduce((s, b) => s + b.vatTaxableRevenue, 0),
    vatNonTaxableRevenue: branchBreakdowns.reduce((s, b) => s + b.vatNonTaxableRevenue, 0),
    adjustmentDeltaRevenue: branchBreakdowns.reduce((s, b) => s + b.adjustmentDeltaRevenue, 0),
    attachedAdjustmentCount: attachedAdjustments.length,
    periodRevenue: totalPeriodRevenue,
    pitDeductionLimit: ANNUAL_PIT_EXEMPTION_LIMIT,
    pitDeductionApplied,
    pitDeductionCarryOver: isExempt ? 0 : Math.max(0, remainingAnnualPitLimit - pitDeductionApplied),
    pitTaxableRevenue,
    standardVatRate,
    standardPitRate,
    vatAmount,
    pitAmount,
    totalTax: vatAmount + pitAmount,
    branchBreakdowns,
  };
}

/**
 * Aggregates all 4 quarterly calculations into a reconciled full-year calculation so sum(Q1..Q4) === Annual.
 */
export function aggregateAnnualTaxCalculation(
  year: number,
  quarterRows: QuarterTaxSummaryRow[],
  isExempt: boolean
): SimpleTaxCalculation {
  const first = quarterRows[0]?.calc;
  const branchMap = new Map<string, SimpleBranchTaxBreakdown>();

  for (const row of quarterRows) {
    for (const b of row.calc.branchBreakdowns) {
      const existing = branchMap.get(b.branchId);
      if (!existing) {
        branchMap.set(b.branchId, { ...b });
      } else {
        existing.transactionCount += b.transactionCount;
        existing.pendingInvoiceCount += b.pendingInvoiceCount;
        existing.vatTaxableRevenue += b.vatTaxableRevenue;
        existing.vatNonTaxableRevenue += b.vatNonTaxableRevenue;
        existing.adjustmentDeltaRevenue += b.adjustmentDeltaRevenue;
        existing.revenue += b.revenue;
        existing.vatAmount += b.vatAmount;
        existing.pitDeductionApplied += b.pitDeductionApplied;
        existing.pitTaxableRevenue += b.pitTaxableRevenue;
        existing.pitAmount += b.pitAmount;
        existing.totalTax += b.totalTax;
      }
    }
  }

  const branchBreakdowns = Array.from(branchMap.values());
  const totalRevenue = branchBreakdowns.reduce((s, b) => s + b.revenue, 0);
  for (const b of branchBreakdowns) {
    b.revenueSharePercent = totalRevenue > 0 ? (b.revenue / totalRevenue) * 100 : 0;
  }

  const pitDeductionApplied = branchBreakdowns.reduce((s, b) => s + b.pitDeductionApplied, 0);
  const vatAmount = branchBreakdowns.reduce((s, b) => s + b.vatAmount, 0);
  const pitAmount = branchBreakdowns.reduce((s, b) => s + b.pitAmount, 0);

  return {
    year,
    quarter: 0,
    periodLabel: `Cả năm ${year}`,
    deadline: getPeriodDeadlineLabel(year, 0),
    formCode: isExempt ? '01/TKN-CNKD' : '01/CNKD',
    bookCode: isExempt ? 'S1a-HKD' : 'S2a-HKD',
    scopeBranchId: first?.scopeBranchId || 'ALL',
    scopeLabel: first?.scopeLabel || 'Toàn bộ chi nhánh',
    isConsolidated: first?.isConsolidated ?? true,
    branchCount: branchBreakdowns.length,
    activeBranchCount: branchBreakdowns.filter((b) => b.revenue > 0).length,
    transactionCount: branchBreakdowns.reduce((s, b) => s + b.transactionCount, 0),
    pendingInvoiceCount: branchBreakdowns.reduce((s, b) => s + b.pendingInvoiceCount, 0),
    vatTaxableRevenue: branchBreakdowns.reduce((s, b) => s + b.vatTaxableRevenue, 0),
    vatNonTaxableRevenue: branchBreakdowns.reduce((s, b) => s + b.vatNonTaxableRevenue, 0),
    adjustmentDeltaRevenue: branchBreakdowns.reduce((s, b) => s + b.adjustmentDeltaRevenue, 0),
    attachedAdjustmentCount: quarterRows.reduce((s, r) => s + r.calc.attachedAdjustmentCount, 0),
    periodRevenue: totalRevenue,
    pitDeductionLimit: ANNUAL_PIT_EXEMPTION_LIMIT,
    pitDeductionApplied,
    pitDeductionCarryOver: isExempt ? 0 : Math.max(0, ANNUAL_PIT_EXEMPTION_LIMIT - pitDeductionApplied),
    pitTaxableRevenue: branchBreakdowns.reduce((s, b) => s + b.pitTaxableRevenue, 0),
    standardVatRate: isExempt ? 0 : 1.0,
    standardPitRate: isExempt ? 0 : 0.5,
    vatAmount,
    pitAmount,
    totalTax: vatAmount + pitAmount,
    branchBreakdowns,
  };
}

/**
 * Distributes annual per-branch PIT deduction targets across Q1..Q4 chronologically by branch revenue.
 */
export function distributeAnnualDeductionsToQuarters(
  targetByBranch: Record<string, number>,
  quarterRows: QuarterTaxSummaryRow[]
): Record<number, Record<string, number>> {
  const result: Record<number, Record<string, number>> = { 1: {}, 2: {}, 3: {}, 4: {} };
  const remainingTarget: Record<string, number> = {};
  for (const [branchId, val] of Object.entries(targetByBranch)) {
    remainingTarget[branchId] = Math.max(0, Number(val || 0));
  }

  for (const qRow of quarterRows) {
    const qMap: Record<string, number> = {};
    for (const branch of qRow.calc.branchBreakdowns) {
      const rem = remainingTarget[branch.branchId] || 0;
      const alloc = Math.min(branch.revenue, rem);
      if (alloc > 0) {
        qMap[branch.branchId] = alloc;
        remainingTarget[branch.branchId] = Math.max(0, rem - alloc);
      }
    }
    result[qRow.quarter] = qMap;
  }
  return result;
}

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Generates an HTKK-compatible XML declaration (Form 01/CNKD or 01/TKN-CNKD) with multi-branch breakdown.
 */
export function downloadHtkkDeclarationXml(
  profile: SimpleTaxProfile,
  calc: SimpleTaxCalculation
): void {
  const kyKKhai = calc.quarter === 0 ? `${calc.year}` : `Q${calc.quarter}/${calc.year}`;
  const loaiKy = calc.quarter === 0 ? 'N' : 'Q';
  const today = new Date().toISOString().slice(0, 10);
  const formTitle =
    calc.formCode === '01/TKN-CNKD'
      ? 'Thong bao doanh thu thuc te nam doi voi ho kinh doanh (doanh thu den 1 ty/nam)'
      : 'To khai thue doi voi ho kinh doanh, ca nhan kinh doanh (hop nhat toan bo chi nhanh)';

  const branchNodes = calc.branchBreakdowns
    .map(
      (b) => `      <DiaDiemKinhDoanh>
        <maChiNhanh>${escapeXml(b.branchCode)}</maChiNhanh>
        <tenChiNhanh>${escapeXml(b.branchName)}</tenChiNhanh>
        <diaChi>${escapeXml(b.branchAddress)}</diaChi>
        <soGiaoDich>${b.transactionCount}</soGiaoDich>
        <doanhThuChiuGTGT>${Math.round(b.vatTaxableRevenue)}</doanhThuChiuGTGT>
        <doanhThuKhongChiuGTGT>${Math.round(b.vatNonTaxableRevenue)}</doanhThuKhongChiuGTGT>
        <chenhLechDieuChinhHD>${Math.round(b.adjustmentDeltaRevenue)}</chenhLechDieuChinhHD>
        <doanhThu>${Math.round(b.revenue)}</doanhThu>
        <thueGTGT>${Math.round(b.vatAmount)}</thueGTGT>
        <doanhThuDuocTruTNCN>${Math.round(b.pitDeductionApplied)}</doanhThuDuocTruTNCN>
        <thueTNCN>${Math.round(b.pitAmount)}</thueTNCN>
        <tongThue>${Math.round(b.totalTax)}</tongThue>
      </DiaDiemKinhDoanh>`
    )
    .join('\n');

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<HSoThueDTu xmlns="http://kekhaithue.gdt.gov.vn/TKhaiThue">
  <HSoKhaiThue>
    <TTinChung>
      <TTinDVu>
        <maDVu>MT_GRMS</maDVu>
        <tenDVu>Phan mem quan ly ban hang THViet / MT-GRMS (xuat ho so tu nop)</tenDVu>
        <pbanDVu>2.1</pbanDVu>
      </TTinDVu>
      <TTinTKhaiThue>
        <TKhaiThue>
          <maTKhai>${calc.formCode}</maTKhai>
          <tenTKhai>${formTitle}</tenTKhai>
          <ngayLapTKhai>${today}</ngayLapTKhai>
          <KyKKhaiThue>
            <kieuKy>${loaiKy}</kieuKy>
            <kyKKhai>${escapeXml(kyKKhai)}</kyKKhai>
          </KyKKhaiThue>
          <phamVi>${escapeXml(calc.scopeLabel)}</phamVi>
          <soLan>0</soLan>
          <maCQTNoiNop>${escapeXml(profile.taxAuthorityName)}</maCQTNoiNop>
        </TKhaiThue>
        <NNT>
          <mst>${escapeXml(profile.taxCode)}</mst>
          <tenNNT>${escapeXml(profile.taxpayerName)}</tenNNT>
          <dchiNNT>${escapeXml(profile.businessLocation)}</dchiNNT>
          <dthoaiNNT>${escapeXml(profile.phoneNumber)}</dthoaiNNT>
        </NNT>
      </TTinTKhaiThue>
    </TTinChung>
    <CTieuTKhaiChinh>
      <NhomNganhNghe>
        <maNganh>01</maNganh>
        <tenNganh>${escapeXml(profile.businessSectorName)}</tenNganh>
        <ct28_doanhThuChiuGTGT>${Math.round(calc.vatTaxableRevenue)}</ct28_doanhThuChiuGTGT>
        <ct28_doanhThuKhongChiuGTGT>${Math.round(calc.vatNonTaxableRevenue)}</ct28_doanhThuKhongChiuGTGT>
        <ct28_chenhLechHoaDonDieuChinh>${Math.round(calc.adjustmentDeltaRevenue)}</ct28_chenhLechHoaDonDieuChinh>
        <ct28_thueSuatGTGT>${calc.standardVatRate}</ct28_thueSuatGTGT>
        <ct28_thueGTGTPhaiNop>${Math.round(calc.vatAmount)}</ct28_thueGTGTPhaiNop>
        <ct28_doanhThuTruocGiamTruTNCN>${Math.round(calc.periodRevenue)}</ct28_doanhThuTruocGiamTruTNCN>
        <ct28_doanhThuDuocTru1Ty>${Math.round(calc.pitDeductionApplied)}</ct28_doanhThuDuocTru1Ty>
        <ct28_doanhThuTinhThueTNCN>${Math.round(calc.pitTaxableRevenue)}</ct28_doanhThuTinhThueTNCN>
        <ct28_thueSuatTNCN>${calc.standardPitRate}</ct28_thueSuatTNCN>
        <ct28_thueTNCNPhaiNop>${Math.round(calc.pitAmount)}</ct28_thueTNCNPhaiNop>
      </NhomNganhNghe>
      <ct32_tongThueGTGT>${Math.round(calc.vatAmount)}</ct32_tongThueGTGT>
      <ct32_tongThueTNCN>${Math.round(calc.pitAmount)}</ct32_tongThueTNCN>
      <tongSoThuePhaiNop>${Math.round(calc.totalTax)}</tongSoThuePhaiNop>
      <nguoiKy>${escapeXml(profile.signerName)}</nguoiKy>
    </CTieuTKhaiChinh>
    <DanhSachDiaDiemKinhDoanh>
${branchNodes}
    </DanhSachDiaDiemKinhDoanh>
  </HSoKhaiThue>
</HSoThueDTu>`;

  const fileTag = calc.quarter === 0 ? `Nam_${calc.year}` : `Q${calc.quarter}_${calc.year}`;
  const scopeTag = calc.isConsolidated ? 'ToanChuoi' : 'ChiNhanh';
  const formTag = calc.formCode.replace('/', '');
  downloadBlob(
    new Blob([xml], { type: 'application/xml;charset=utf-8' }),
    `ToKhai_${formTag}_${scopeTag}_${fileTag}.xml`
  );
}

/**
 * Exports consolidated declaration, per-branch breakdown, quarterly reconciliation (for annual), and revenue book to Excel (.xlsx).
 */
export function downloadTaxAndRevenueBookExcel(
  profile: SimpleTaxProfile,
  calc: SimpleTaxCalculation,
  revenues: SimpleRevenueRow[],
  target: 'ALL' | 'BOOK' | 'DECLARATION' = 'ALL',
  quarterRows?: QuarterTaxSummaryRow[]
): void {
  const wb = XLSX.utils.book_new();
  const activeRevenues = revenues.filter((r) => r.status !== 'Excluded' && r.nature === 'Original');

  if (target === 'ALL' || target === 'DECLARATION') {
    const declarationSheetData: Array<Array<string | number>> = [
      [`TỜ KHAI THUẾ HỘ KINH DOANH (${calc.formCode}) — ${calc.periodLabel.toUpperCase()}`],
      [`Phạm vi dữ liệu: ${calc.scopeLabel} · Hạn nộp: ${calc.deadline}`],
      [],
      ['Người nộp thuế', profile.taxpayerName, 'Mã số thuế', profile.taxCode],
      ['Trụ sở chính', profile.businessLocation, 'Cơ quan thuế', profile.taxAuthorityName],
      ['Kỳ kê khai', calc.periodLabel, 'Nhóm doanh thu', profile.householdGroup === 1 ? 'Nhóm 1 (≤ 1 tỷ/năm)' : 'Nhóm 2 (1 – 10 tỷ/năm)'],
      ['Người ký', profile.signerName, 'Biểu thuế áp dụng', 'GTGT 1% · TNCN 0,5% (vượt 1 tỷ/năm)'],
      [],
      ['Chỉ tiêu', 'Giá trị (VNĐ)', 'Ghi chú'],
      ['1. Doanh thu chịu thuế GTGT', Math.round(calc.vatTaxableRevenue), profile.businessSectorName],
      ['2. Doanh thu không chịu thuế GTGT', Math.round(calc.vatNonTaxableRevenue), 'Nông sản chưa sơ chế / hàng không chịu GTGT'],
      ['3. Trong đó: chênh lệch từ HĐ điều chỉnh/thay thế', Math.round(calc.adjustmentDeltaRevenue), `${calc.attachedAdjustmentCount} hóa đơn điều chỉnh/thay thế`],
      ['4. Tổng doanh thu tính thuế trong kỳ', Math.round(calc.periodRevenue), `${calc.activeBranchCount}/${calc.branchCount} chi nhánh phát sinh`],
      ['5. Thuế GTGT phải nộp (1%)', Math.round(calc.vatAmount), 'Tính trên doanh thu chịu thuế GTGT'],
      ['6. Doanh thu được trừ miễn thuế TNCN (ngưỡng 1 tỷ/năm)', Math.round(calc.pitDeductionApplied), `Hạn mức chuyển kỳ sau: ${Math.round(calc.pitDeductionCarryOver).toLocaleString('vi-VN')} đ`],
      ['7. Doanh thu tính thuế TNCN', Math.round(calc.pitTaxableRevenue), '= max(0, (4) - (6))'],
      ['8. Thuế TNCN phải nộp (0,5%)', Math.round(calc.pitAmount), 'Tính trên doanh thu sau trừ ngưỡng miễn'],
      ['9. TỔNG THUẾ PHẢI NỘP KỲ NÀY', Math.round(calc.totalTax), '= (5) + (8)'],
    ];

    if (calc.quarter === 0 && quarterRows && quarterRows.length > 0) {
      declarationSheetData.push([], ['ĐỐI CHIẾU TỔNG HỢP 4 QUÝ TRONG NĂM'], [
        'Kỳ kê khai',
        'Hạn nộp',
        'Số giao dịch',
        'Doanh thu (VNĐ)',
        'Thuế GTGT (VNĐ)',
        'Thuế TNCN (VNĐ)',
        'Tổng thuế (VNĐ)',
      ]);
      for (const q of quarterRows) {
        declarationSheetData.push([
          q.label,
          q.deadline,
          q.calc.transactionCount,
          Math.round(q.calc.periodRevenue),
          Math.round(q.calc.vatAmount),
          Math.round(q.calc.pitAmount),
          Math.round(q.calc.totalTax),
        ]);
      }
      declarationSheetData.push([
        `Tổng cả năm ${calc.year}`,
        calc.deadline,
        calc.transactionCount,
        Math.round(calc.periodRevenue),
        Math.round(calc.vatAmount),
        Math.round(calc.pitAmount),
        Math.round(calc.totalTax),
      ]);
    }

    const wsDecl = XLSX.utils.aoa_to_sheet(declarationSheetData);
    XLSX.utils.book_append_sheet(wb, wsDecl, 'ToKhai_Thue');

    const branchRows = calc.branchBreakdowns.map((b, idx) => ({
      STT: idx + 1,
      'Mã CN': b.branchCode,
      'Chi nhánh': b.branchName,
      'Địa chỉ kinh doanh': b.branchAddress,
      'Số giao dịch': b.transactionCount,
      'DT chịu GTGT (VNĐ)': Math.round(b.vatTaxableRevenue),
      'DT không chịu GTGT (VNĐ)': Math.round(b.vatNonTaxableRevenue),
      'Chênh lệch HĐ ĐC/TT (VNĐ)': Math.round(b.adjustmentDeltaRevenue),
      'Tổng doanh thu (VNĐ)': Math.round(b.revenue),
      'Tỷ trọng (%)': Number(b.revenueSharePercent.toFixed(1)),
      'Thuế GTGT (VNĐ)': Math.round(b.vatAmount),
      'DT miễn TNCN (VNĐ)': Math.round(b.pitDeductionApplied),
      'Thuế TNCN (VNĐ)': Math.round(b.pitAmount),
      'Tổng thuế (VNĐ)': Math.round(b.totalTax),
      'HĐĐT chưa lập': b.pendingInvoiceCount,
    }));
    branchRows.push({
      STT: calc.branchBreakdowns.length + 1,
      'Mã CN': 'TỔNG',
      'Chi nhánh': calc.scopeLabel,
      'Địa chỉ kinh doanh': '',
      'Số giao dịch': calc.transactionCount,
      'DT chịu GTGT (VNĐ)': Math.round(calc.vatTaxableRevenue),
      'DT không chịu GTGT (VNĐ)': Math.round(calc.vatNonTaxableRevenue),
      'Chênh lệch HĐ ĐC/TT (VNĐ)': Math.round(calc.adjustmentDeltaRevenue),
      'Tổng doanh thu (VNĐ)': Math.round(calc.periodRevenue),
      'Tỷ trọng (%)': 100,
      'Thuế GTGT (VNĐ)': Math.round(calc.vatAmount),
      'DT miễn TNCN (VNĐ)': Math.round(calc.pitDeductionApplied),
      'Thuế TNCN (VNĐ)': Math.round(calc.pitAmount),
      'Tổng thuế (VNĐ)': Math.round(calc.totalTax),
      'HĐĐT chưa lập': calc.pendingInvoiceCount,
    });
    const wsBranch = XLSX.utils.json_to_sheet(branchRows);
    XLSX.utils.book_append_sheet(wb, wsBranch, 'PhanBo_ChiNhanh');
  }

  if (target === 'ALL' || target === 'BOOK') {
    const bookRows = activeRevenues.map((r, idx) => ({
      STT: idx + 1,
      'Ngày tháng': r.orderDate,
      'Mã giao dịch': r.orderCode,
      'Chi nhánh': r.branchName,
      'Diễn giải / khách hàng': r.customerName,
      'Phương thức': r.paymentMethod,
      'Phân loại GTGT': r.vatTaxable === false ? 'Không chịu thuế GTGT' : 'Chịu thuế GTGT',
      'Số HĐĐT': r.invoiceNumber || '',
      'Ký hiệu HĐ': r.invoiceSymbol || '',
      'Doanh thu (VNĐ)': Math.round(r.amount),
      'Thuế GTGT chuẩn (VNĐ)': profile.householdGroup === 1 || r.vatTaxable === false ? 0 : Math.round((r.amount * 1) / 100),
      'Thuế TNCN chuẩn 0,5% (VNĐ)': profile.householdGroup === 1 ? 0 : Math.round((r.amount * 0.5) / 100),
    }));
    const wsBook = XLSX.utils.json_to_sheet(bookRows);
    XLSX.utils.book_append_sheet(wb, wsBook, calc.bookCode === 'S1a-HKD' ? 'S1a_SoDoanhThu' : 'S2a_SoDoanhThu');
  }

  const fileTag = calc.quarter === 0 ? `Nam_${calc.year}` : `Q${calc.quarter}_${calc.year}`;
  const scopeTag = calc.isConsolidated ? 'ToanChuoi' : 'ChiNhanh';
  const prefix =
    target === 'BOOK'
      ? `SoDoanhThu_${calc.bookCode}`
      : target === 'DECLARATION'
        ? `ToKhai_${calc.formCode.replace('/', '')}`
        : `HoSoThue_${calc.formCode.replace('/', '')}`;
  XLSX.writeFile(wb, `${prefix}_${scopeTag}_${fileTag}.xlsx`);
}
