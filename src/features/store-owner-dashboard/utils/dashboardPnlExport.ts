import * as XLSX from 'xlsx';
import type { StoreOwnerDashboardData } from '../api/dashboardApi';

/**
 * Export the KiotViet-style 8-line P&L statement and current fund balance from Dashboard to an Excel workbook.
 */
export function exportDashboardPnlExcel(
  finance: StoreOwnerDashboardData['finance'],
  periodLabel: string,
  branchName: string,
): void {
  const rows: Array<Array<string | number>> = [
    ['BÁO CÁO KẾT QUẢ HOẠT ĐỘNG KINH DOANH'],
    [`Kỳ báo cáo: ${periodLabel} · Chi nhánh: ${branchName}`],
    [],
    ['Chỉ tiêu', 'Số tiền (VNĐ)'],
    ['(1) Doanh thu bán hàng', finance.grossSales],
    ['(2) Giảm trừ doanh thu', -finance.revenueDeductions],
    ['    2.1 Chiết khấu hóa đơn', -finance.discountAmount],
    ['    2.2 Hàng bán bị trả lại', -finance.returnAmount],
    ['(3) Doanh thu thuần (1 - 2)', finance.netRevenue],
    ['(4) Giá vốn hàng bán', -finance.cogs],
    ['(5) Lợi nhuận gộp (3 - 4)', finance.grossProfit],
    ['(6) Chi phí vận hành (từ Sổ quỹ)', -finance.operatingExpenses],
    ...finance.expenseBreakdown.map((item) => [`    · ${item.label}`, -item.amount]),
    ['(7) Thu nhập khác (từ Sổ quỹ)', finance.otherIncome],
    ['(8) Lợi nhuận thuần (5 - 6 + 7)', finance.netProfit],
    [],
    ['TỒN QUỸ HIỆN TẠI', finance.totalFundBalance],
    ['    Quỹ tiền mặt', finance.cashBalance],
    ['        · Két quầy (Till)', finance.tillBalance ?? 0],
    ['        · Két sắt (Safe)', finance.safeBalance ?? 0],
    ['    Tài khoản ngân hàng', finance.bankBalance],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet['!cols'] = [{ wch: 42 }, { wch: 22 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, 'KetQuaKinhDoanh');

  const stamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `BaoCao_KetQuaKinhDoanh_${stamp}.xlsx`);
}
