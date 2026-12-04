import * as XLSX from 'xlsx';
import {
  getAdjustmentRevenueDelta,
  resolveEInvoiceSubmissionStatus,
  type SimpleRevenueRow,
  type SimpleTaxProfile,
} from './simpleTaxExport';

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
 * Computes the next sequential 8-digit e-invoice number based on existing invoice records.
 */
export function getNextEInvoiceNumber(rows: SimpleRevenueRow[]): string {
  let maxNum = 0;
  for (const r of rows) {
    const num = Number(String(r.invoiceNumber || '').replace(/\D/g, ''));
    if (Number.isFinite(num) && num > maxNum) {
      maxNum = num;
    }
  }
  return String(maxNum + 1).padStart(8, '0');
}

function buildSingleEInvoiceXmlBlock(profile: SimpleTaxProfile, row: SimpleRevenueRow): string {
  const invoiceDate = row.invoiceDate || row.orderDate || new Date().toISOString().slice(0, 10);
  const symbol = row.invoiceSymbol || profile.defaultInvoiceSymbol || '2C26TMT';
  const number = row.invoiceNumber || '00000000';
  const natureCode = row.nature === 'Replaced' ? '1' : row.nature === 'Adjusted' ? '2' : '';
  const relatedBlock =
    row.nature !== 'Original' && row.relatedInvoiceNumber
      ? `      <TTHDLQuan>
        <TCHDon>${natureCode}</TCHDon>
        <LHDCLQuan>1</LHDCLQuan>
        <KHMSHDCLQuan>2</KHMSHDCLQuan>
        <KHHDCLQuan>${escapeXml(row.relatedInvoiceSymbol || symbol)}</KHHDCLQuan>
        <SHDCLQuan>${escapeXml(row.relatedInvoiceNumber)}</SHDCLQuan>
        <NLHDCLQuan>${escapeXml(row.relatedInvoiceDate || '')}</NLHDCLQuan>
        <GChu>${escapeXml(row.adjustmentReason || (row.nature === 'Replaced' ? 'Hoa don thay the' : 'Hoa don dieu chinh'))}</GChu>
      </TTHDLQuan>\n`
      : '';

  const lineName =
    row.nature === 'Adjusted'
      ? `Dieu chinh doanh thu cho HD ${row.relatedInvoiceNumber || ''} (${row.adjustmentReason || row.customerName})`
      : row.nature === 'Replaced'
        ? `Thay the HD ${row.relatedInvoiceNumber || ''} (${row.customerName})`
        : `${profile.businessSectorName} — ${row.orderCode}`;

  return `  <HDon>
    <DLHDon Id="HD_${escapeXml(row.id)}">
      <TTChung>
        <PBan>2.0.1</PBan>
        <THDon>HOA DON BAN HANG (HO KINH DOANH)</THDon>
        <KHMSHDon>2</KHMSHDon>
        <KHHDon>${escapeXml(symbol)}</KHHDon>
        <SHDon>${escapeXml(number)}</SHDon>
        <NLap>${escapeXml(invoiceDate)}</NLap>
        <DVTTe>VND</DVTTe>
        <TGia>1</TGia>
        <HTTToan>${escapeXml(row.paymentMethod || 'Tien mat/Chuyen khoan')}</HTTToan>
${relatedBlock}      </TTChung>
      <NDHDon>
        <NBan>
          <Ten>${escapeXml(profile.taxpayerName)}</Ten>
          <MST>${escapeXml(profile.taxCode)}</MST>
          <DChi>${escapeXml(profile.businessLocation)}</DChi>
          <DThoai>${escapeXml(profile.phoneNumber)}</DThoai>
          <TTKhac>
            <TTin>
              <TTruong>ChiNhanh</TTruong>
              <DLieu>${escapeXml(row.branchName)}</DLieu>
            </TTin>
          </TTKhac>
        </NBan>
        <NMua>
          <Ten>${escapeXml(row.customerName || 'Khach le khong lay hoa don')}</Ten>
          <MST>${escapeXml(row.customerTaxCode || '')}</MST>
        </NMua>
        <DSHHDVu>
          <HHDVu>
            <TChat>${row.nature === 'Adjusted' ? '4' : '1'}</TChat>
            <STT>1</STT>
            <THHDVu>${escapeXml(lineName)}</THHDVu>
            <DVTinh>Goi</DVTinh>
            <SLuong>1</SLuong>
            <DGia>${Math.round(row.amount)}</DGia>
            <ThTien>${Math.round(row.amount)}</ThTien>
          </HHDVu>
        </DSHHDVu>
        <TToan>
          <TgTTTBSo>${Math.round(row.amount)}</TgTTTBSo>
          <TTKhac>
            <TTin>
              <TTruong>TinhChatHoaDon</TTruong>
              <DLieu>${row.nature}</DLieu>
            </TTin>
            <TTin>
              <TTruong>ChiuThueGTGT</TTruong>
              <DLieu>${row.vatTaxable === false ? 'KHONG' : 'CO'}</DLieu>
            </TTin>
          </TTKhac>
        </TToan>
      </NDHDon>
    </DLHDon>
  </HDon>`;
}

/**
 * Exports one or multiple e-invoices to Decree 123/2020 & 70/2025 compatible XML for manual upload.
 */
export function downloadEInvoiceXml(
  profile: SimpleTaxProfile,
  rows: SimpleRevenueRow[]
): void {
  if (rows.length === 0) return;

  if (rows.length === 1) {
    const single = rows[0];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${buildSingleEInvoiceXmlBlock(profile, single).trim()}`;
    const numTag = single.invoiceNumber || single.orderCode;
    downloadBlob(
      new Blob([xml], { type: 'application/xml;charset=utf-8' }),
      `HDDT_${single.invoiceSymbol || profile.defaultInvoiceSymbol}_${numTag}.xml`
    );
    return;
  }

  const blocks = rows.map((r) => buildSingleEInvoiceXmlBlock(profile, r)).join('\n');
  const today = new Date().toISOString().slice(0, 10);
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<DSHDon xmlns="urn:thviet:einvoice:nd123-70" ngayXuat="${today}" soLuong="${rows.length}">
${blocks}
</DSHDon>`;

  downloadBlob(
    new Blob([xml], { type: 'application/xml;charset=utf-8' }),
    `BangKe_HDDT_${rows.length}HD_${today}.xml`
  );
}

/**
 * Exports an Excel workbook formatted for quick import into external e-invoice providers or CQT portal.
 */
export function downloadEInvoiceBatchExcel(
  profile: SimpleTaxProfile,
  rows: SimpleRevenueRow[],
  periodTag: string
): void {
  const wb = XLSX.utils.book_new();
  const data = rows.map((r, idx) => {
    const subStatus = resolveEInvoiceSubmissionStatus(r);
    const subLabel =
      subStatus === 'Submitted'
        ? 'Đã gửi CQT'
        : subStatus === 'Drafted'
          ? 'Đã lập (chờ gửi CQT)'
          : 'Chờ lập HĐ';
    const natureLabel =
      r.nature === 'Adjusted' ? 'Điều chỉnh' : r.nature === 'Replaced' ? 'Thay thế' : 'Hóa đơn gốc';

    return {
      STT: idx + 1,
      'Ngày hóa đơn': r.invoiceDate || r.orderDate,
      'Ký hiệu': r.invoiceSymbol || profile.defaultInvoiceSymbol,
      'Số HĐ': r.invoiceNumber || '',
      'Mã giao dịch': r.orderCode,
      'Chi nhánh': r.branchName,
      'Tính chất': natureLabel,
      'Số HĐ gốc liên quan': r.relatedInvoiceNumber || '',
      'Ngày HĐ gốc': r.relatedInvoiceDate || '',
      'Tên khách hàng': r.customerName,
      'MST khách hàng': r.customerTaxCode || '',
      'Hình thức TT': r.paymentMethod,
      'Phân loại GTGT': r.vatTaxable === false ? 'Không chịu GTGT' : 'Chịu GTGT',
      'Giá trị HĐ (VNĐ)': Math.round(r.amount),
      'Chênh lệch ĐC/TT (VNĐ)': r.nature === 'Original' ? 0 : Math.round(getAdjustmentRevenueDelta(r)),
      'Kỳ kê khai': r.declaredQuarter && r.declaredYear ? `Quý ${r.declaredQuarter}/${r.declaredYear}` : '',
      'Trạng thái nộp CQT': subLabel,
      'Mã CQT': r.taxAuthorityCode || '',
      'Lý do điều chỉnh/thay thế': r.adjustmentReason || '',
    };
  });

  const ws = XLSX.utils.json_to_sheet(data);
  XLSX.utils.book_append_sheet(wb, ws, 'DanhSach_HDDT');
  XLSX.writeFile(wb, `BangKe_HDDT_${periodTag}.xlsx`);
}
