import ExcelJS from 'exceljs';
import {
  EXPENSE_CATEGORY_LABELS,
  type ExpenseCategory,
  type ServiceExpenseDto,
} from '../types/expense.types';

export interface ExportServiceExpensesExcelInput {
  items: ServiceExpenseDto[];
  tenantName?: string;
  fromDate?: string;
  toDate?: string;
}

function sanitizeCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/**
 * Generates and downloads a formatted Excel (.xlsx) report of operating expenses.
 */
export async function exportServiceExpensesExcel({
  items,
  tenantName,
  fromDate,
  toDate,
}: ExportServiceExpensesExcelInput): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MT-GRMS';
  wb.created = new Date();

  const ws = wb.addWorksheet('Chi phi van hanh', {
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  const numFmt = '#,##0';
  const periodLabel = fromDate || toDate
    ? `${fromDate || 'Đầu kỳ'} đến ${toDate || 'Hiện tại'}`
    : 'Toàn bộ kỳ lọc';
  const exportedAt = new Date().toLocaleString('vi-VN');

  const totalAmount = items.reduce((sum, x) => sum + Number(x.amount || 0), 0);
  const deductibleAmount = items
    .filter((x) => x.isTaxDeductible !== false)
    .reduce((sum, x) => sum + Number(x.amount || 0), 0);
  const nonDeductibleAmount = totalAmount - deductibleAmount;

  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'BẢNG KÊ CHI PHÍ VẬN HÀNH & DỊCH VỤ NGOÀI';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F766E' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  ws.getCell('A2').value = 'Đơn vị:';
  ws.mergeCells('B2:C2');
  ws.getCell('B2').value = tenantName || 'Hộ kinh doanh';
  ws.getCell('D2').value = 'Kỳ báo cáo:';
  ws.mergeCells('E2:F2');
  ws.getCell('E2').value = periodLabel;
  ws.getCell('G2').value = 'Ngày xuất:';
  ws.mergeCells('H2:I2');
  ws.getCell('H2').value = exportedAt;

  ws.getCell('A3').value = 'Tổng khoản chi:';
  ws.getCell('B3').value = totalAmount;
  ws.getCell('B3').numFmt = numFmt;
  ws.getCell('B3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };

  ws.getCell('D3').value = 'Hợp lệ trừ thuế:';
  ws.getCell('E3').value = deductibleAmount;
  ws.getCell('E3').numFmt = numFmt;
  ws.getCell('E3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F766E' } };

  ws.getCell('G3').value = 'Loại trừ thuế:';
  ws.getCell('H3').value = nonDeductibleAmount;
  ws.getCell('H3').numFmt = numFmt;
  ws.getCell('H3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFB45309' } };

  for (const r of [2, 3]) {
    for (const c of ['A', 'D', 'G']) {
      ws.getCell(`${c}${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF475569' } };
    }
  }

  const headers = [
    'STT',
    'Mã Phiếu Chi',
    'Ngày Chi',
    'Danh Mục Chi Phí',
    'Chi Nhánh',
    'Nhà Cung Cấp / Đơn Vị',
    'Diễn Giải',
    'Số Tiền (VNĐ)',
    'Phân Loại Thuế / Trạng Thái',
  ];

  const headerRow = ws.getRow(5);
  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = {
      horizontal: idx === 0 ? 'center' : idx === 7 ? 'right' : 'left',
      vertical: 'middle',
      wrapText: true,
    };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF0D9488' } },
      bottom: { style: 'thin', color: { argb: 'FF0D9488' } },
      left: { style: 'thin', color: { argb: 'FF0D9488' } },
      right: { style: 'thin', color: { argb: 'FF0D9488' } },
    };
  });
  headerRow.height = 24;

  items.forEach((item, index) => {
    const rowIdx = 6 + index;
    const row = ws.getRow(rowIdx);
    const catLabel = EXPENSE_CATEGORY_LABELS[item.category as ExpenseCategory] || item.category;
    const statusLabel = item.status === 'Paid' ? 'Đã chi' : item.status === 'Pending' ? 'Chờ chi' : 'Đã hủy';
    const taxLabel = item.isTaxDeductible === false ? 'Loại trừ thuế' : 'Hợp lệ thuế';

    const values: Array<string | number> = [
      index + 1,
      sanitizeCell(item.voucherCode || item.expenseId),
      sanitizeCell(item.expenseDate || ''),
      sanitizeCell(catLabel),
      sanitizeCell(item.branchName || ''),
      sanitizeCell(item.vendorName || ''),
      sanitizeCell(item.note || ''),
      Number(item.amount || 0),
      `${taxLabel} • ${statusLabel}`,
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colIdx === 7,
        color: {
          argb: colIdx === 8 && item.isTaxDeductible === false ? 'FFB45309' : 'FF1E293B',
        },
      };
      if (colIdx === 7) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (colIdx === 0 || colIdx === 2) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: colIdx === 6 };
      }
      if (index % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        left: { style: 'thin', color: { argb: 'FFE2E8F0' } },
        right: { style: 'thin', color: { argb: 'FFE2E8F0' } },
      };
    });
    row.height = 20;
  });

  const totalRowIdx = 6 + items.length;
  ws.mergeCells(`A${totalRowIdx}:G${totalRowIdx}`);
  const totalRow = ws.getRow(totalRowIdx);
  totalRow.getCell(1).value = `TỔNG CỘNG (${items.length} KHOẢN CHI)`;
  totalRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(8).value = totalAmount;
  totalRow.getCell(8).numFmt = numFmt;
  totalRow.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(9).value = '';
  for (let c = 1; c <= 9; c++) {
    const cell = totalRow.getCell(c);
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FF0F766E' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF0FDFA' } };
    cell.border = {
      top: { style: 'medium', color: { argb: 'FF0F766E' } },
      bottom: { style: 'medium', color: { argb: 'FF0F766E' } },
      left: { style: 'thin', color: { argb: 'FF99F6E4' } },
      right: { style: 'thin', color: { argb: 'FF99F6E4' } },
    };
  }
  totalRow.height = 24;

  ws.columns = [
    { width: 7 },
    { width: 22 },
    { width: 13 },
    { width: 22 },
    { width: 24 },
    { width: 26 },
    { width: 34 },
    { width: 18 },
    { width: 24 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  anchor.href = url;
  anchor.download = `ChiPhi_VanHanh_${dateStr}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
