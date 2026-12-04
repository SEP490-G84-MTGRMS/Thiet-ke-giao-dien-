import type { FC } from 'react';
import { Building2, ExternalLink } from 'lucide-react';
import type { SimpleTaxCalculation } from '../utils/simpleTaxExport';

interface TaxBranchBreakdownCardProps {
  sectionTitle: string;
  calc: SimpleTaxCalculation;
  isExempt?: boolean;
  onInspectBranchBook: (branchId: string) => void;
}

function formatVnd(value: number): string {
  return `${Math.round(value).toLocaleString('vi-VN')} đ`;
}

/**
 * Displays per-branch revenue, VAT, PIT, total tax, and unattached e-invoices
 * with a consolidated total footer matching the Form 01/CNKD declaration.
 */
export const TaxBranchBreakdownCard: FC<TaxBranchBreakdownCardProps> = ({
  sectionTitle,
  calc,
  isExempt = false,
  onInspectBranchBook,
}) => {
  return (
    <div style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 10, overflow: 'hidden' }}>
      <div
        style={{
          padding: '12px 16px',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 10,
          flexWrap: 'wrap',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Building2 size={16} color="#0f766e" />
          <h2 style={{ margin: 0, fontSize: 14.5, fontWeight: 700, color: '#0f172a' }}>
            {sectionTitle}
          </h2>
        </div>
        <span style={{ fontSize: 12, color: '#64748b' }}>
          {calc.activeBranchCount}/{calc.branchCount} chi nhánh có phát sinh doanh thu · {calc.transactionCount.toLocaleString('vi-VN')} giao dịch
        </span>
      </div>

      <div style={{ overflowX: 'auto' }}>
        <table className="po-branch-table" style={{ width: '100%', minWidth: 960, borderCollapse: 'collapse' }}>
          <colgroup>
            <col style={{ width: 88 }} />
            <col style={{ width: '25%' }} />
            <col style={{ width: 84 }} />
            <col style={{ width: 138 }} />
            <col style={{ width: 76 }} />
            <col style={{ width: 112 }} />
            <col style={{ width: 112 }} />
            <col style={{ width: 124 }} />
            <col style={{ width: 108 }} />
            <col style={{ width: 106 }} />
          </colgroup>
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Mã CN</th>
              <th style={{ textAlign: 'left' }}>Chi nhánh &amp; địa chỉ</th>
              <th style={{ textAlign: 'right' }}>Số GD</th>
              <th style={{ textAlign: 'right' }}>Doanh thu</th>
              <th style={{ textAlign: 'right' }}>Tỷ trọng</th>
              <th style={{ textAlign: 'right' }}>Thuế GTGT</th>
              <th style={{ textAlign: 'right' }}>Thuế TNCN</th>
              <th style={{ textAlign: 'right' }}>Tổng thuế</th>
              <th style={{ textAlign: 'center' }}>HĐĐT chờ gắn</th>
              <th style={{ textAlign: 'right' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {calc.branchBreakdowns.length === 0 ? (
              <tr>
                <td colSpan={10} style={{ textAlign: 'center', padding: 28, color: '#64748b' }}>
                  Không có dữ liệu chi nhánh trong kỳ này.
                </td>
              </tr>
            ) : (
              <>
                {calc.branchBreakdowns.map((branch) => (
                  <tr key={branch.branchId}>
                    <td style={{ whiteSpace: 'nowrap' }}>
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
                        {branch.branchCode}
                      </span>
                    </td>
                    <td>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{branch.branchName}</div>
                      {branch.branchAddress && (
                        <div style={{ fontSize: 11.5, color: '#64748b' }}>{branch.branchAddress}</div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {branch.transactionCount.toLocaleString('vi-VN')}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 600, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(branch.revenue)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#475569', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {branch.revenueSharePercent.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(branch.vatAmount)}
                    </td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      <div>{formatVnd(branch.pitAmount)}</div>
                      {branch.pitDeductionApplied > 0 && (
                        <div style={{ fontSize: 11, color: '#047857' }}>Trừ {formatVnd(branch.pitDeductionApplied)}</div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#0f766e', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                      {formatVnd(branch.totalTax)}
                    </td>
                    <td style={{ textAlign: 'center', whiteSpace: 'nowrap' }}>
                      {isExempt ? (
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: '#f1f5f9',
                            color: '#64748b',
                          }}
                        >
                          Không bắt buộc
                        </span>
                      ) : branch.pendingInvoiceCount > 0 ? (
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: '#fef3c7',
                            color: '#92400e',
                          }}
                        >
                          {branch.pendingInvoiceCount} đơn
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-block',
                            padding: '2px 8px',
                            borderRadius: 999,
                            fontSize: 11.5,
                            fontWeight: 600,
                            background: '#ecfdf5',
                            color: '#047857',
                          }}
                        >
                          Đủ HĐ
                        </span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="po-branch-btn-view"
                        onClick={() => onInspectBranchBook(branch.branchId)}
                      >
                        <ExternalLink size={12} />
                        <span>Xem sổ</span>
                      </button>
                    </td>
                  </tr>
                ))}

                <tr style={{ background: '#f8fafc' }}>
                  <td colSpan={2} style={{ fontWeight: 700, color: '#0f172a' }}>
                    {calc.isConsolidated ? 'Tổng hợp toàn bộ chi nhánh' : 'Tổng cộng chi nhánh'}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {calc.transactionCount.toLocaleString('vi-VN')}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatVnd(calc.periodRevenue)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {calc.periodRevenue > 0 ? '100,0%' : '0,0%'}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatVnd(calc.vatAmount)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 700, fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatVnd(calc.pitAmount)}
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, color: '#0f766e', fontVariantNumeric: 'tabular-nums', whiteSpace: 'nowrap' }}>
                    {formatVnd(calc.totalTax)}
                  </td>
                  <td
                    style={{
                      textAlign: 'center',
                      fontWeight: 700,
                      fontSize: 12,
                      color: isExempt ? '#64748b' : calc.pendingInvoiceCount > 0 ? '#92400e' : '#047857',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {isExempt
                      ? 'Không bắt buộc'
                      : calc.pendingInvoiceCount > 0
                        ? `${calc.pendingInvoiceCount} đơn`
                        : 'Đủ HĐ'}
                  </td>
                  <td />
                </tr>
              </>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
