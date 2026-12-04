import { describe, expect, it } from 'vitest';
import {
  ANNUAL_PIT_EXEMPTION_LIMIT,
  aggregateAnnualTaxCalculation,
  computeQuarterTaxCalculation,
  distributeAnnualDeductionsToQuarters,
  getAdjustmentRevenueDelta,
  type QuarterTaxSummaryRow,
  type SimpleRevenueRow,
  type TaxBranchInfo,
} from '../utils/simpleTaxExport';

const BRANCHES: TaxBranchInfo[] = [
  {
    id: 'b-q1',
    code: 'CN-Q1',
    name: 'Chi nhánh Quận 1',
    address: '45 Lê Duẩn, Q1',
    isMain: true,
    isWarehouse: false,
  },
  {
    id: 'b-q7',
    code: 'CN-Q7',
    name: 'Chi nhánh Quận 7',
    address: '128 Nguyễn Thị Thập, Q7',
    isMain: false,
    isWarehouse: false,
  },
  {
    id: 'b-kho',
    code: 'KHO-TT',
    name: 'Tổng kho Bình Chánh',
    address: 'KCN Vĩnh Lộc',
    isMain: false,
    isWarehouse: true,
  },
];

function makeRow(
  id: string,
  orderDate: string,
  branchId: string,
  amount: number,
  overrides: Partial<SimpleRevenueRow> = {}
): SimpleRevenueRow {
  const status = overrides.status || 'Issued';
  return {
    id,
    orderCode: `HD-${id}`,
    orderDate,
    branchId,
    branchName: branchId === 'b-q1' ? 'Chi nhánh Quận 1' : 'Chi nhánh Quận 7',
    customerName: 'Khách hàng mẫu',
    customerTaxCode: '',
    paymentMethod: 'Chuyển khoản',
    amount,
    vatTaxable: true,
    vatRate: 1.0,
    pitRate: 0.5,
    invoiceSymbol: status === 'Issued' ? '1C26TMT' : '',
    invoiceNumber: status === 'Issued' ? `00000${id}` : '',
    invoiceDate: status === 'Issued' ? orderDate : '',
    taxAuthorityCode: '',
    nature: 'Original',
    relatedInvoiceNumber: '',
    relatedInvoiceSymbol: '',
    status,
    excludeReason: '',
    ...overrides,
  };
}

describe('Multi-branch quarterly & annual tax calculations with adjustments and non-taxable VAT', () => {
  const sampleRevenues: SimpleRevenueRow[] = [
    // Q1 = 500M (Q1: 300M, Q7: 200M)
    makeRow('1', '2026-01-15', 'b-q1', 300_000_000),
    makeRow('2', '2026-02-20', 'b-q7', 200_000_000),
    // Q2 = 600M (Q1: 350M, Q7: 250M pending)
    makeRow('3', '2026-04-10', 'b-q1', 350_000_000),
    makeRow('4', '2026-05-12', 'b-q7', 250_000_000, { status: 'Pending' }),
    // Q3 = 500M (Q1: 300M, Q7: 200M)
    makeRow('5', '2026-08-05', 'b-q1', 300_000_000),
    makeRow('6', '2026-09-18', 'b-q7', 200_000_000),
    // Q4 = 400M (Q1: 250M incl. 50M VAT-exempt produce, Q7: 150M) + 1 excluded row
    makeRow('7', '2026-10-12', 'b-q1', 200_000_000),
    makeRow('7b', '2026-10-20', 'b-q1', 50_000_000, { vatTaxable: false }),
    makeRow('8', '2026-11-22', 'b-q7', 150_000_000),
    makeRow('9', '2026-11-25', 'b-q1', 50_000_000, { status: 'Excluded' }),
  ];

  it('reconciles 4 quarters to exact full year, handles VAT-non-taxable goods, and excludes warehouse', () => {
    const deductionsByQuarter: Record<number, Record<string, number>> = {
      1: { 'b-q1': 300_000_000, 'b-q7': 200_000_000 },
      2: { 'b-q1': 350_000_000, 'b-q7': 150_000_000 },
      3: { 'b-q1': 100_000_000 }, // capped at 0 remaining
      4: {},
    };

    const quarterRows: QuarterTaxSummaryRow[] = [];
    let usedAnnualPit = 0;
    for (let q = 1; q <= 4; q += 1) {
      const calc = computeQuarterTaxCalculation({
        year: 2026,
        quarter: q,
        allRevenues: sampleRevenues,
        allBranches: BRANCHES,
        scopeBranchId: 'ALL',
        isExempt: false,
        pitDeductionByBranch: deductionsByQuarter[q],
        remainingAnnualPitLimit: ANNUAL_PIT_EXEMPTION_LIMIT - usedAnnualPit,
      });
      usedAnnualPit += calc.pitDeductionApplied;
      quarterRows.push({ quarter: q, label: `Quý ${q}/2026`, deadline: '', calc });
    }

    const annual = aggregateAnnualTaxCalculation(2026, quarterRows, false);

    expect(annual.branchCount).toBe(2);
    expect(annual.periodRevenue).toBe(2_000_000_000);
    expect(annual.vatTaxableRevenue).toBe(1_950_000_000);
    expect(annual.vatNonTaxableRevenue).toBe(50_000_000);
    expect(annual.vatAmount).toBe(19_500_000); // 1% only on 1.95B
    expect(annual.pitDeductionApplied).toBe(1_000_000_000);
    expect(annual.pitTaxableRevenue).toBe(1_000_000_000);
    expect(annual.pitAmount).toBe(5_000_000); // standard 0.5% on 1B
    expect(annual.totalTax).toBe(24_500_000);
    expect(quarterRows[2].calc.pitDeductionApplied).toBe(0);

    // Exact sum of quarters === annual
    expect(quarterRows.reduce((s, r) => s + r.calc.periodRevenue, 0)).toBe(annual.periodRevenue);
    expect(quarterRows.reduce((s, r) => s + r.calc.vatAmount, 0)).toBe(annual.vatAmount);
    expect(quarterRows.reduce((s, r) => s + r.calc.pitAmount, 0)).toBe(annual.pitAmount);
    expect(quarterRows.reduce((s, r) => s + r.calc.totalTax, 0)).toBe(annual.totalTax);
  });

  it('applies cross-quarter Adjusted and Replaced e-invoice deltas strictly to their declared original quarter', () => {
    const withAdjustments: SimpleRevenueRow[] = [
      ...sampleRevenues,
      // Adjusted +5M issued in Q2 (2026-04-15), declared back to Q1 (original period)
      makeRow('adj1', '2026-04-15', 'b-q1', 5_000_000, {
        nature: 'Adjusted',
        relatedInvoiceNumber: '000001',
        relatedInvoiceAmount: 300_000_000,
        declaredYear: 2026,
        declaredQuarter: 1,
      }),
      // Replaced 360M (orig 350M => +10M delta) issued in Q3 (2026-07-10), declared back to Q2
      makeRow('rep1', '2026-07-10', 'b-q1', 360_000_000, {
        nature: 'Replaced',
        relatedInvoiceNumber: '000003',
        relatedInvoiceAmount: 350_000_000,
        declaredYear: 2026,
        declaredQuarter: 2,
      }),
      // Unattached adjustment issued in Q4 (-4M) => must NOT affect Q4 until attached
      makeRow('adj2', '2026-10-15', 'b-q7', -4_000_000, {
        nature: 'Adjusted',
        relatedInvoiceNumber: '000006',
        relatedInvoiceAmount: 200_000_000,
        declaredYear: null,
        declaredQuarter: null,
      }),
    ];

    expect(getAdjustmentRevenueDelta(withAdjustments[withAdjustments.length - 3])).toBe(5_000_000);
    expect(getAdjustmentRevenueDelta(withAdjustments[withAdjustments.length - 2])).toBe(10_000_000);
    expect(getAdjustmentRevenueDelta(withAdjustments[withAdjustments.length - 1])).toBe(-4_000_000);

    const q1 = computeQuarterTaxCalculation({
      year: 2026,
      quarter: 1,
      allRevenues: withAdjustments,
      allBranches: BRANCHES,
      scopeBranchId: 'ALL',
      isExempt: false,
      pitDeductionByBranch: {},
      remainingAnnualPitLimit: 0,
    });
    const q2 = computeQuarterTaxCalculation({
      year: 2026,
      quarter: 2,
      allRevenues: withAdjustments,
      allBranches: BRANCHES,
      scopeBranchId: 'ALL',
      isExempt: false,
      pitDeductionByBranch: {},
      remainingAnnualPitLimit: 0,
    });
    const q3 = computeQuarterTaxCalculation({
      year: 2026,
      quarter: 3,
      allRevenues: withAdjustments,
      allBranches: BRANCHES,
      scopeBranchId: 'ALL',
      isExempt: false,
      pitDeductionByBranch: {},
      remainingAnnualPitLimit: 0,
    });
    const q4 = computeQuarterTaxCalculation({
      year: 2026,
      quarter: 4,
      allRevenues: withAdjustments,
      allBranches: BRANCHES,
      scopeBranchId: 'ALL',
      isExempt: false,
      pitDeductionByBranch: {},
      remainingAnnualPitLimit: 0,
    });

    expect(q1.periodRevenue).toBe(505_000_000);
    expect(q1.adjustmentDeltaRevenue).toBe(5_000_000);
    expect(q2.periodRevenue).toBe(610_000_000);
    expect(q2.adjustmentDeltaRevenue).toBe(10_000_000);
    // Q3 and Q4 must NOT be polluted by cross-quarter adjustments issued in Q3/Q4
    expect(q3.periodRevenue).toBe(500_000_000);
    expect(q4.periodRevenue).toBe(400_000_000);
  });

  it('distributes annual per-branch PIT deduction targets across quarters cleanly', () => {
    const initialQuarters: QuarterTaxSummaryRow[] = [1, 2, 3, 4].map((q) => ({
      quarter: q,
      label: `Quý ${q}/2026`,
      deadline: '',
      calc: computeQuarterTaxCalculation({
        year: 2026,
        quarter: q,
        allRevenues: sampleRevenues,
        allBranches: BRANCHES,
        scopeBranchId: 'ALL',
        isExempt: false,
        pitDeductionByBranch: {},
        remainingAnnualPitLimit: ANNUAL_PIT_EXEMPTION_LIMIT,
      }),
    }));

    const distributed = distributeAnnualDeductionsToQuarters(
      { 'b-q1': 600_000_000, 'b-q7': 400_000_000 },
      initialQuarters
    );

    const totalQ1 = Object.values(distributed).reduce((s, m) => s + (m['b-q1'] || 0), 0);
    const totalQ7 = Object.values(distributed).reduce((s, m) => s + (m['b-q7'] || 0), 0);
    expect(totalQ1).toBe(600_000_000);
    expect(totalQ7).toBe(400_000_000);
  });
});
