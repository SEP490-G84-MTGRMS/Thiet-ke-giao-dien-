import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ChevronDown, ChevronRight, Download } from 'lucide-react';
import type { StoreOwnerDashboardData } from '../api/dashboardApi';
import { exportDashboardPnlExcel } from '../utils/dashboardPnlExport';

interface DashboardPnlCardProps {
  finance: StoreOwnerDashboardData['finance'];
  periodLabel: string;
  branchName: string;
}

const formatVnd = (value: number) =>
  new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(value);

const formatDeduction = (value: number) =>
  value > 0 ? `−${formatVnd(value)}` : formatVnd(0);

/**
 * Compact KiotViet-style 8-line P&L statement integrated directly into the Store Owner Dashboard.
 */
export function DashboardPnlCard({
  finance,
  periodLabel,
  branchName,
}: DashboardPnlCardProps) {
  const [showDeductions, setShowDeductions] = useState(false);
  const [showExpenses, setShowExpenses] = useState(false);

  const hasDeductionDetail = finance.discountAmount > 0 || finance.returnAmount > 0;
  const hasExpenseDetail = finance.expenseBreakdown.length > 0;

  return (
    <section className="owner-dash-card owner-dash-pnl-card" id="pnl">
      <div className="owner-dash-section-heading">
        <h2>Kết quả kinh doanh</h2>
        <div className="owner-dash-pnl-actions">
          <button
            type="button"
            className="owner-dash-export-btn"
            onClick={() => exportDashboardPnlExcel(finance, periodLabel, branchName)}
          >
            <Download size={14} />
            <span>Xuất Excel</span>
          </button>
          <Link to="/store-owner/cashbook">
            Sổ quỹ
            <ArrowRight size={14} />
          </Link>
        </div>
      </div>

      <table className="owner-dash-pnl-table" aria-label="Báo cáo kết quả hoạt động kinh doanh">
        <colgroup>
          <col />
          <col style={{ width: '156px' }} />
        </colgroup>
        <tbody>
          <tr>
            <td>(1) Doanh thu bán hàng</td>
            <td className="num">{formatVnd(finance.grossSales)}</td>
          </tr>

          <tr>
            <td>
              {hasDeductionDetail ? (
                <button
                  type="button"
                  className="owner-dash-pnl-toggle"
                  onClick={() => setShowDeductions((v) => !v)}
                  aria-expanded={showDeductions}
                >
                  {showDeductions ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span>(2) Giảm trừ doanh thu</span>
                </button>
              ) : (
                '(2) Giảm trừ doanh thu'
              )}
            </td>
            <td className="num muted">{formatDeduction(finance.revenueDeductions)}</td>
          </tr>

          {showDeductions && hasDeductionDetail && (
            <>
              <tr className="owner-dash-pnl-sub">
                <td>2.1 Chiết khấu hóa đơn</td>
                <td className="num muted">{formatDeduction(finance.discountAmount)}</td>
              </tr>
              <tr className="owner-dash-pnl-sub">
                <td>2.2 Hàng bán bị trả lại</td>
                <td className="num muted">{formatDeduction(finance.returnAmount)}</td>
              </tr>
            </>
          )}

          <tr className="owner-dash-pnl-subtotal">
            <td>(3) Doanh thu thuần</td>
            <td className="num">{formatVnd(finance.netRevenue)}</td>
          </tr>

          <tr>
            <td>(4) Giá vốn hàng bán</td>
            <td className="num muted">{formatDeduction(finance.cogs)}</td>
          </tr>

          <tr className="owner-dash-pnl-subtotal">
            <td>(5) Lợi nhuận gộp</td>
            <td className="num">{formatVnd(finance.grossProfit)}</td>
          </tr>

          <tr>
            <td>
              {hasExpenseDetail ? (
                <button
                  type="button"
                  className="owner-dash-pnl-toggle"
                  onClick={() => setShowExpenses((v) => !v)}
                  aria-expanded={showExpenses}
                >
                  {showExpenses ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                  <span>(6) Chi phí vận hành</span>
                </button>
              ) : (
                '(6) Chi phí vận hành'
              )}
            </td>
            <td className="num muted">{formatDeduction(finance.operatingExpenses)}</td>
          </tr>

          {showExpenses &&
            finance.expenseBreakdown.map((item) => (
              <tr key={item.label} className="owner-dash-pnl-sub">
                <td>{item.label}</td>
                <td className="num muted">{formatDeduction(item.amount)}</td>
              </tr>
            ))}

          <tr>
            <td>(7) Thu nhập khác</td>
            <td className="num">
              {finance.otherIncome > 0 ? `+${formatVnd(finance.otherIncome)}` : formatVnd(0)}
            </td>
          </tr>

          <tr className={`owner-dash-pnl-total${finance.netProfit < 0 ? ' is-negative' : ''}`}>
            <td>(8) Lợi nhuận thuần</td>
            <td className="num">{formatVnd(finance.netProfit)}</td>
          </tr>
        </tbody>
      </table>

      {finance.cogsWarningNotice && (
        <p className="owner-dash-note">{finance.cogsWarningNotice}</p>
      )}
    </section>
  );
}
