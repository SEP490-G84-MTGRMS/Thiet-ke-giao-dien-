import { useEffect, useState } from 'react';
import axios from 'axios';
import { Link, useLocation } from 'react-router-dom';
import { ArrowRight, Boxes, RefreshCw, Store, Wallet } from 'lucide-react';
import { useAuthStore } from '../../../stores/useAuthStore';
import { useBranchScope } from '../../../hooks/useBranchScope';
import { getStoreOwnerDashboard, type DashboardPeriod, type StoreOwnerDashboardData } from '../api/dashboardApi';
import { DashboardPnlCard } from '../components/DashboardPnlCard';
import './storeOwnerDashboard.css';

const periods: { value: DashboardPeriod; label: string }[] = [
  { value: 'today', label: 'Hôm nay' },
  { value: 'yesterday', label: 'Hôm qua' },
  { value: 'last7days', label: '7 ngày qua' },
  { value: 'thisMonth', label: 'Tháng này' },
];

const money = (value: number) =>
  new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value);
const number = (value: number) => new Intl.NumberFormat('vi-VN').format(value);
const shortDate = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', day: '2-digit', month: '2-digit' }).format(
    new Date(value),
  );
const hourLabel = (value: string) =>
  new Intl.DateTimeFormat('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(new Date(value));

function SectionTitle({ title, to, action = 'Xem chi tiết' }: { title: string; to: string; action?: string }) {
  return (
    <div className="owner-dash-section-heading">
      <h2>{title}</h2>
      <Link to={to}>
        {action}
        <ArrowRight size={15} />
      </Link>
    </div>
  );
}

/**
 * Store Owner Dashboard synchronized with the top-bar branch selector, arranged into three balanced bands:
 * live fund & inventory summary, revenue chart + 8-line KiotViet P&L, and top-selling products.
 */
export const StoreOwnerDashboardPage = () => {
  const location = useLocation();
  const user = useAuthStore((state) => state.user);
  const { scopedBranchId, topbarBranch } = useBranchScope('store_owner');
  const branchId = scopedBranchId || null;

  const [period, setPeriod] = useState<DashboardPeriod>('today');
  const [data, setData] = useState<StoreOwnerDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setError('');
    getStoreOwnerDashboard(period, branchId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setData(result);
        }
      })
      .catch((cause: unknown) => {
        if (controller.signal.aborted) return;
        const status = axios.isAxiosError(cause) ? cause.response?.status : undefined;
        setError(
          status === 403
            ? 'Bạn không có quyền xem dữ liệu tổng quan này.'
            : status === 404
              ? 'API tổng quan chưa có trên backend đang chạy. Vui lòng khởi động lại backend.'
              : 'Không tải được dữ liệu tổng quan. Vui lòng thử lại.',
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [period, branchId, reload]);

  useEffect(() => {
    if (!loading && data && location.hash === '#pnl') {
      document.getElementById('pnl')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [loading, data, location.hash]);

  const periodLabel = periods.find((option) => option.value === period)?.label ?? 'Hôm nay';
  const activeBranchName = data?.scope.branchName || topbarBranch.name || 'Toàn bộ chi nhánh';
  const hourlyTrend = period === 'today' || period === 'yesterday';
  const revenues = data?.sales.trend.map((point) => point.revenue) ?? [];
  const positiveExtent = Math.max(0, ...revenues);
  const negativeExtent = Math.abs(Math.min(0, ...revenues));
  const growthLabel =
    data?.sales.revenueGrowthPercent === null || data?.sales.revenueGrowthPercent === undefined
      ? null
      : `${data.sales.revenueGrowthPercent > 0 ? '+' : ''}${number(data.sales.revenueGrowthPercent)}% so với kỳ trước`;

  return (
    <main className="owner-dash">
      <header className="owner-dash-header">
        <div>
          <h1>Tình hình kinh doanh</h1>
          <p className="owner-dash-subtitle">
            {user?.tenantName || 'Hệ thống cửa hàng'} · {activeBranchName}
          </p>
        </div>
        <div className="owner-dash-controls">
          <label>
            <span>Thời gian</span>
            <select value={period} onChange={(event) => setPeriod(event.target.value as DashboardPeriod)}>
              {periods.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className="owner-dash-refresh"
            onClick={() => setReload((value) => value + 1)}
            aria-label="Làm mới dữ liệu"
          >
            <RefreshCw size={17} />
          </button>
          <Link to="/pos" className="owner-dash-pos-btn" title="Vào màn hình bán hàng POS">
            <Store size={17} />
            <span>Vào màn bán hàng</span>
          </Link>
        </div>
      </header>

      {loading && (
        <div className="owner-dash-loading" role="status">
          Đang tải dữ liệu tổng quan…
        </div>
      )}
      {!loading && error && (
        <div className="owner-dash-error" role="alert">
          <span>{error}</span>
          <button type="button" onClick={() => setReload((value) => value + 1)}>
            Thử lại
          </button>
        </div>
      )}

      {data && !loading && (
        <>
          <div className="owner-dash-summary-grid">
            <section className="owner-dash-summary-card" aria-label="Tồn quỹ hiện tại">
              <div className="owner-dash-summary-head">
                <div className="owner-dash-summary-title">
                  <span className="owner-dash-kpi-icon">
                    <Wallet size={17} />
                  </span>
                  <h2>Tồn quỹ hiện tại</h2>
                </div>
                <Link to="/store-owner/cashbook">
                  Mở sổ quỹ
                  <ArrowRight size={14} />
                </Link>
              </div>
              <div className="owner-dash-summary-metrics">
                <div className="owner-dash-summary-metric is-primary">
                  <span>Tổng tồn quỹ</span>
                  <strong>{money(data.finance.totalFundBalance)}</strong>
                </div>
                <div className="owner-dash-summary-metric">
                  <span>Tiền mặt</span>
                  <strong>{money(data.finance.cashBalance)}</strong>
                  <div className="owner-dash-cash-split">
                    <span>Két quầy: {money(data.finance.tillBalance ?? 0)}</span>
                    <span>Két sắt: {money(data.finance.safeBalance ?? 0)}</span>
                  </div>
                </div>
                <div className="owner-dash-summary-metric">
                  <span>Ngân hàng</span>
                  <strong>{money(data.finance.bankBalance)}</strong>
                </div>
              </div>
            </section>

            <section className="owner-dash-summary-card" aria-label="Tồn kho và hạn dùng">
              <div className="owner-dash-summary-head">
                <div className="owner-dash-summary-title">
                  <span className="owner-dash-kpi-icon">
                    <Boxes size={17} />
                  </span>
                  <h2>Tồn kho và hạn dùng</h2>
                </div>
                <Link to="/store-owner/inventory">
                  Xem kho
                  <ArrowRight size={14} />
                </Link>
              </div>
              <div className="owner-dash-summary-metrics">
                <Link
                  to="/store-owner/inventory"
                  className={`owner-dash-summary-metric is-link${data.inventory.lowStockCount > 0 ? ' is-warn' : ''}`}
                >
                  <span>Tồn thấp</span>
                  <strong>{number(data.inventory.lowStockCount)}</strong>
                </Link>
                <Link
                  to="/store-owner/inventory"
                  className={`owner-dash-summary-metric is-link${data.inventory.outOfStockCount > 0 ? ' is-danger' : ''}`}
                >
                  <span>Hết hàng</span>
                  <strong>{number(data.inventory.outOfStockCount)}</strong>
                </Link>
                <Link
                  to="/store-owner/batches"
                  className={`owner-dash-summary-metric is-link${data.inventory.expiryWarningCount > 0 ? ' is-warn' : ''}`}
                >
                  <span>Cận hạn</span>
                  <strong>{number(data.inventory.expiryWarningCount)}</strong>
                </Link>
              </div>
            </section>
          </div>

          <div className="owner-dash-primary-grid">
            <section className="owner-dash-card owner-dash-chart-card">
              <SectionTitle
                title={hourlyTrend ? 'Doanh thu theo giờ' : 'Doanh thu theo ngày'}
                to="/store-owner/invoices"
                action="Xem hóa đơn"
              />
              <p className="owner-dash-chart-meta">
                {number(data.sales.totalOrders)} hóa đơn · Trung bình {money(data.sales.averageOrderValue)} / đơn
                {growthLabel ? ` · ${growthLabel}` : ''}
              </p>
              {data.sales.trend.length === 0 || data.sales.trend.every((point) => point.revenue === 0) ? (
                <div className="owner-dash-empty">Chưa có doanh thu trong kỳ này.</div>
              ) : (
                <div
                  className="owner-dash-chart"
                  aria-label={hourlyTrend ? 'Biểu đồ doanh thu theo giờ' : 'Biểu đồ doanh thu theo ngày'}
                >
                  {data.sales.trend.map((point, index) => {
                    const isNegative = point.revenue < 0;
                    const extent = isNegative ? negativeExtent : positiveExtent;
                    return (
                      <div
                        className="owner-dash-bar-column"
                        key={`${point.date}-${index}`}
                        title={`${hourlyTrend ? hourLabel(point.date) : shortDate(point.date)}: ${money(point.revenue)}`}
                      >
                        <div
                          className="owner-dash-plot"
                          style={{
                            gridTemplateRows: `minmax(0, ${positiveExtent}fr) minmax(0, ${negativeExtent}fr)`,
                          }}
                        >
                          {point.revenue !== 0 && (
                            <span
                              className={`owner-dash-bar${isNegative ? ' owner-dash-bar--negative' : ''}`}
                              style={{ height: `${(Math.abs(point.revenue) / extent) * 100}%` }}
                            />
                          )}
                        </div>
                        <small>
                          {hourlyTrend ? (index % 3 === 0 ? hourLabel(point.date) : '') : shortDate(point.date)}
                        </small>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            <DashboardPnlCard
              finance={data.finance}
              periodLabel={periodLabel}
              branchName={activeBranchName}
            />
          </div>

          <section className="owner-dash-card owner-dash-products">
            <SectionTitle title="Sản phẩm bán chạy" to="/store-owner/products" action="Xem hàng hóa" />
            {data.sales.topProducts.length === 0 ? (
              <div className="owner-dash-empty">Chưa có sản phẩm bán ra trong kỳ này.</div>
            ) : (
              <div className="owner-dash-product-list">
                {data.sales.topProducts.map((item, index) => (
                  <div key={item.productId}>
                    <span className="owner-dash-rank">{index + 1}</span>
                    <span className="owner-dash-product-name">{item.productName}</span>
                    <span>{number(item.quantitySold)} đã bán</span>
                    <strong>{money(item.revenue)}</strong>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </main>
  );
};

export default StoreOwnerDashboardPage;
