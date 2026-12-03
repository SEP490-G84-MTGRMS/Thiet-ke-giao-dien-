import ExcelJS from 'exceljs';
import type { CustomerDto } from '../types/customer.types';
import { sanitizeCustomerText } from './customerValidation';

export interface ExportCustomersExcelInput {
  items: CustomerDto[];
  tenantName?: string;
  filterSummary?: string;
}

function sanitizeCell(raw: string | number | null | undefined): string {
  const str = String(raw ?? '');
  return /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
}

/**
 * Generates and downloads a formatted Excel (.xlsx) workbook of customers and accounts receivable.
 */
export async function exportCustomersExcel({
  items,
  tenantName,
  filterSummary,
}: ExportCustomersExcelInput): Promise<void> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MT-GRMS';
  wb.created = new Date();

  const ws = wb.addWorksheet('Khach hang & Cong no', {
    views: [{ state: 'frozen', ySplit: 5 }],
  });

  const numFmt = '#,##0';
  const exportedAt = new Date().toLocaleString('vi-VN');

  const totalDebt = items.reduce(
    (sum, item) => sum + Math.max(0, Number(item.currentDebtAR) || 0),
    0
  );
  const debtorCount = items.filter((item) => Math.max(0, Number(item.currentDebtAR) || 0) > 0).length;
  const totalPoints = items.reduce((sum, item) => sum + (Number(item.loyaltyPoints) || 0), 0);

  // Row 1: Title banner
  ws.mergeCells('A1:I1');
  const titleCell = ws.getCell('A1');
  titleCell.value = 'DANH SÁCH KHÁCH HÀNG & CÔNG NỢ PHẢI THU';
  titleCell.font = { name: 'Calibri', size: 14, bold: true, color: { argb: 'FF0F766E' } };
  titleCell.alignment = { horizontal: 'center', vertical: 'middle' };
  ws.getRow(1).height = 28;

  // Row 2: Metadata
  ws.getCell('A2').value = 'Đơn vị:';
  ws.mergeCells('B2:C2');
  ws.getCell('B2').value = sanitizeCell(tenantName || 'Cửa hàng');
  ws.getCell('D2').value = 'Phạm vi lọc:';
  ws.mergeCells('E2:F2');
  ws.getCell('E2').value = sanitizeCell(filterSummary || 'Toàn bộ khách hàng');
  ws.getCell('G2').value = 'Ngày xuất:';
  ws.mergeCells('H2:I2');
  ws.getCell('H2').value = exportedAt;

  // Row 3: KPI summary
  ws.getCell('A3').value = 'Tổng khách hàng:';
  ws.getCell('B3').value = items.length;
  ws.getCell('B3').numFmt = numFmt;
  ws.getCell('B3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F172A' } };

  ws.getCell('D3').value = 'Khách có công nợ:';
  ws.getCell('E3').value = debtorCount;
  ws.getCell('E3').numFmt = numFmt;
  ws.getCell('E3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FFB45309' } };

  ws.getCell('G3').value = 'Tổng công nợ (VNĐ):';
  ws.mergeCells('H3:I3');
  ws.getCell('H3').value = totalDebt;
  ws.getCell('H3').numFmt = numFmt;
  ws.getCell('H3').font = { name: 'Calibri', size: 11, bold: true, color: { argb: 'FF0F766E' } };

  for (const r of [2, 3]) {
    ws.getRow(r).height = 20;
    for (const c of ['A', 'D', 'G']) {
      ws.getCell(`${c}${r}`).font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF475569' } };
    }
  }

  // Row 5: Table headers
  const headers = [
    'STT',
    'Mã Khách Hàng',
    'Họ và Tên',
    'Số Điện Thoại',
    'Email',
    'Địa Chỉ',
    'Công Nợ Hiện Tại (VNĐ)',
    'Điểm Tích Lũy',
    'Trạng Thái',
  ];

  const headerRow = ws.getRow(5);
  headers.forEach((text, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = text;
    cell.font = { name: 'Calibri', size: 10.5, bold: true, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } };
    cell.alignment = {
      horizontal: idx === 0 || idx === 1 || idx === 3 || idx === 8 ? 'center' : idx === 6 || idx === 7 ? 'right' : 'left',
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
  headerRow.height = 26;

  // Data rows
  items.forEach((c, index) => {
    const rowIdx = 6 + index;
    const row = ws.getRow(rowIdx);
    const code = c.customerCode || c.id.slice(0, 8).toUpperCase();
    const debt = Math.max(0, Number(c.currentDebtAR) || 0);
    const points = Number(c.loyaltyPoints) || 0;
    const statusLabel = c.status === 'Active' ? 'Hoạt động' : 'Tạm ngừng';

    const values: Array<string | number> = [
      index + 1,
      sanitizeCell(code),
      sanitizeCell(sanitizeCustomerText(c.fullName, 'Khách hàng')),
      sanitizeCell(c.phoneNumber || ''),
      sanitizeCell(c.email || ''),
      sanitizeCell(sanitizeCustomerText(c.address, '')),
      debt,
      points,
      statusLabel,
    ];

    values.forEach((val, colIdx) => {
      const cell = row.getCell(colIdx + 1);
      cell.value = val;
      cell.font = {
        name: 'Calibri',
        size: 10,
        bold: colIdx === 6 || colIdx === 2,
        color: {
          argb:
            colIdx === 6
              ? debt > 0
                ? 'FFB45309'
                : 'FF0F766E'
              : colIdx === 8 && c.status !== 'Active'
              ? 'FF64748B'
              : 'FF1E293B',
        },
      };

      if (colIdx === 6 || colIdx === 7) {
        cell.numFmt = numFmt;
        cell.alignment = { horizontal: 'right', vertical: 'middle' };
      } else if (colIdx === 0 || colIdx === 1 || colIdx === 3 || colIdx === 8) {
        cell.alignment = { horizontal: 'center', vertical: 'middle' };
      } else {
        cell.alignment = { horizontal: 'left', vertical: 'middle', wrapText: colIdx === 5 };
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

    row.height = 21;
  });

  // Footer total row
  const totalRowIdx = 6 + items.length;
  ws.mergeCells(`A${totalRowIdx}:F${totalRowIdx}`);
  const totalRow = ws.getRow(totalRowIdx);
  totalRow.getCell(1).value = `TỔNG CỘNG (${items.length} KHÁCH HÀNG)`;
  totalRow.getCell(1).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(7).value = totalDebt;
  totalRow.getCell(7).numFmt = numFmt;
  totalRow.getCell(7).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(8).value = totalPoints;
  totalRow.getCell(8).numFmt = numFmt;
  totalRow.getCell(8).alignment = { horizontal: 'right', vertical: 'middle' };
  totalRow.getCell(9).value = '';

  for (let col = 1; col <= 9; col++) {
    const cell = totalRow.getCell(col);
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
    { width: 16 },
    { width: 26 },
    { width: 15 },
    { width: 24 },
    { width: 32 },
    { width: 22 },
    { width: 15 },
    { width: 14 },
  ];

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  anchor.href = url;
  anchor.download = `KhachHang_CongNo_${dateStr}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
