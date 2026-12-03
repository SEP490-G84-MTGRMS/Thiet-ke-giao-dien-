import { useState } from 'react';
import { useEffect, useRef, type FC } from 'react';
import { X, FileCheck, CheckCircle2, Download, Receipt, ArrowRight, Layers, Calendar, Hash, ShieldCheck, ShieldAlert, Loader2 } from 'lucide-react';
import { formatTaxPeriodLabel, type TaxSnapshot, type TaxSnapshotStatus } from '../types/taxSnapshot';
import { TaxSnapshotStatusBadge } from './TaxSnapshotStatusBadge';
// Mock pool removed - using real snapshot order count
import { TablePagination } from '../../../components/common/TablePagination';
import { useAuthStore } from '../../../stores/useAuthStore';
import { taxSnapshotApi } from '../api/taxSnapshotApi';

interface Props {
  snapshot: TaxSnapshot | null;
  isOpen: boolean;
  onClose: () => void;
  onUpdateStatus?: (id: string, status: TaxSnapshotStatus) => Promise<void>;
  onStatusChange?: (id: string, status: TaxSnapshotStatus) => Promise<void>;
  onOpenExportModal?: (snapshot: TaxSnapshot) => void;
  onExport?: (snapshot: TaxSnapshot) => void;
}

const formatVND = (value: number) => {
  return new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND' }).format(value);
};

export const TaxSnapshotDetailDrawer: FC<Props> = ({
  snapshot,
  isOpen,
  onClose,
  onUpdateStatus,
  onStatusChange,
  onOpenExportModal,
  onExport,
}) => {
  const [activeTab, setActiveTab] = useState<'summary' | 'orders' | 'invoices'>('summary');
  const [isUpdating, setIsUpdating] = useState<boolean>(false);
  const [isVerifyingIntegrity, setIsVerifyingIntegrity] = useState<boolean>(false);
  const [integrityCheckResult, setIntegrityCheckResult] = useState<{
    isIntegrityValid: boolean;
    message: string;
  } | null>(null);
  const [orderPage, setOrderPage] = useState<number>(1);
  const [orderPageSize, setOrderPageSize] = useState<number>(5);

  const { user } = useAuthStore();
  const canManageTax = user?.role === 'STORE_OWNER';
  const filingStatus = String(snapshot?.status ?? '').toLowerCase();
  const filingId = isOpen && canManageTax && (filingStatus === 'finalized' || filingStatus === '1') ? snapshot?.id : undefined;
  const filingRequest = useRef<AbortController | null>(null);
  const [filing, setFiling] = useState<{ id: string; confirmedAt?: string | null; error?: string; saving?: boolean }>();

  useEffect(() => {
    if (!filingId) return;
    const controller = new AbortController();
    filingRequest.current = controller;
    setFiling({ id: filingId });
    void taxSnapshotApi.getFilingConfirmation(filingId, controller.signal).then((confirmedAt) => {
      if (!controller.signal.aborted) setFiling({ id: filingId, confirmedAt });
    }).catch(() => {
      if (!controller.signal.aborted) setFiling({ id: filingId, error: 'Không tải được trạng thái nộp hồ sơ.' });
    });
    return () => controller.abort();
  }, [filingId]);

  const confirmFiling = async () => {
    if (!filingId || !filingRequest.current) return;
    const { signal } = filingRequest.current;
    setFiling({ id: filingId, saving: true });
    try {
      const confirmedAt = await taxSnapshotApi.confirmFiling(filingId, signal);
      if (!signal.aborted) setFiling({ id: filingId, confirmedAt });
    } catch {
      if (!signal.aborted) setFiling({ id: filingId, error: 'Không thể ghi nhận đã nộp hồ sơ. Vui lòng thử lại.' });
    }
  };

  const filingState = filing?.id === filingId ? filing : undefined;

  if (!isOpen || !snapshot) return null;

  const handleVerifySnapshotIntegrity = async () => {
    try {
      setIsVerifyingIntegrity(true);
      const res = await taxSnapshotApi.verifyIntegrity(snapshot.id);
      setIntegrityCheckResult(res);
    } catch (err: unknown) {
      setIntegrityCheckResult({
        isIntegrityValid: false,
        message: err instanceof Error ? err.message : 'Không thể kiểm tra tính toàn vẹn của bản chốt thuế.',
      });
    } finally {
      setIsVerifyingIntegrity(false);
    }
  };

  const handleUpdate = onUpdateStatus || onStatusChange || (async () => {});
  const handleExport = onOpenExportModal || onExport || (() => {});

  const handleStatusChangeInternal = async (nextStatus: TaxSnapshotStatus) => {
    setIsUpdating(true);
    try {
      await handleUpdate(snapshot.id, nextStatus);
    } finally {
      setIsUpdating(false);
    }
  };

  const ytdRev = snapshot.annualAccumulatedRevenue ?? snapshot.ytdRevenue ?? 0;
  const threshold = snapshot.taxExemptionThreshold || 1000000000;
  const taxableExcess = snapshot.taxableRevenueInExcess ?? Math.max(0, ytdRev - threshold);
  const periodTitle = formatTaxPeriodLabel(snapshot.periodType, snapshot.periodNumber ?? snapshot.quarter, snapshot.year);

  // In production, real orders are parsed from BookDataJson or fetched via API
  const ordersList: any[] = [];
  const paginatedOrders = ordersList.slice(
    (orderPage - 1) * orderPageSize,
    orderPage * orderPageSize
  );

  return (
    <div className="tax-drawer-backdrop" onClick={onClose}>
      <div className="tax-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="tax-drawer-header">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0F172A', margin: 0, letterSpacing: '-0.02em' }}>
                Kỳ tính thuế {periodTitle}
              </h2>
              <TaxSnapshotStatusBadge status={snapshot.status || (snapshot.finalizedAtUtc ? 'Finalized' : 'draft')} />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.78rem', color: '#64748B', marginTop: 4 }}>
              <Hash size={13} />
              <span>Mã tham chiếu:</span>
              <code style={{ background: '#F1F5F9', padding: '2px 6px', borderRadius: 6, color: '#0F766E', fontWeight: 700 }}>
                {snapshot.id}
              </code>
            </div>
          </div>

          <button onClick={onClose} className="tax-drawer-close-btn" title="Đóng cửa sổ">
            <X size={18} />
          </button>
        </div>

        {/* Tab Navigation */}
        <div className="tax-drawer-tabs">
          <button
            onClick={() => setActiveTab('summary')}
            className={'tax-drawer-tab-btn ' + (activeTab === 'summary' ? 'active' : '')}
          >
            <Receipt size={16} />
            <span>Tổng quan nghĩa vụ thuế</span>
          </button>

          <button
            onClick={() => setActiveTab('invoices')}
            className={'tax-drawer-tab-btn ' + (activeTab === 'invoices' || activeTab === 'orders' ? 'active' : '')}
          >
            <Layers size={16} />
            <span>Bảng kê hóa đơn ({snapshot.ordersCount ?? 0})</span>
          </button>
        </div>

        {/* Content Body */}
        <div className="tax-drawer-body">
          {activeTab === 'summary' ? (
            <>
              {/* Formula Policy Box */}
              <div className="tax-info-box-teal">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem', fontWeight: 800, textTransform: 'uppercase', color: '#0F766E' }}>
                  <Receipt size={16} />
                  <span>Cơ sở tính thuế: Quy định quản lý thuế HKD hiện hành</span>
                </div>
                <div style={{ fontSize: '0.82rem', marginTop: 8, lineHeight: 1.6, color: '#134E4A' }}>
                  Hạn mức miễn thuế theo năm: <strong>1.000.000.000 VNĐ</strong> (cấp Hộ kinh doanh).
                  <br />
                  Doanh thu lũy kế YTD: <strong>{formatVND(ytdRev)}</strong> | Phần vượt chịu thuế: <strong>{formatVND(taxableExcess)}</strong>
                  <br />
                  Thuế GTGT: <strong style={{ color: '#0F766E' }}>{snapshot.isTaxExempt && snapshot.vatRate <= 0 ? 'Miễn thuế (≤ 1 tỷ)' : `${snapshot.vatRate}%`}</strong>
                  <br />
                  Thuế TNCN: <strong style={{ color: '#8B5CF6' }}>{snapshot.isTaxExempt && snapshot.pitRate <= 0 ? 'Miễn thuế (≤ 1 tỷ)' : `${snapshot.pitRate}%`}</strong>
                </div>
              </div>

              {/* Number Details Calculation Card */}
              <div className="tax-calc-card">
                <div className="tax-calc-row bordered-bottom">
                  <span style={{ color: '#475569', fontWeight: 600 }}>Doanh thu phát sinh trong kỳ</span>
                  <span style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0F172A' }}>
                    {formatVND(snapshot.taxableRevenue ?? snapshot.taxableRevenueInPeriod ?? 0)}
                  </span>
                </div>

                <div className="tax-calc-row">
                  <span style={{ color: '#64748B' }}>Doanh thu chịu thuế vượt hạn mức</span>
                  <span style={{ fontWeight: 800, color: '#D97706', fontSize: '1rem' }}>
                    {formatVND(taxableExcess)}
                  </span>
                </div>

                <div className="tax-calc-row">
                  <span style={{ color: '#64748B' }}>
                    {snapshot.isTaxExempt && snapshot.vatRate <= 0 ? 'Thuế GTGT phải nộp (Miễn thuế)' : `Thuế GTGT phải nộp (${snapshot.vatRate}%)`}
                  </span>
                  <span style={{ fontWeight: 700, color: '#0D9488', fontSize: '0.98rem' }}>
                    {formatVND(snapshot.vatAmount)}
                  </span>
                </div>

                <div className="tax-calc-row">
                  <span style={{ color: '#64748B' }}>
                    {snapshot.isTaxExempt && snapshot.pitRate <= 0 ? 'Thuế TNCN phải nộp (Miễn thuế)' : `Thuế TNCN phải nộp (${snapshot.pitRate}%)`}
                  </span>
                  <span style={{ fontWeight: 700, color: '#8B5CF6', fontSize: '0.98rem' }}>
                    {formatVND(snapshot.pitAmount)}
                  </span>
                </div>

                <div className="tax-calc-row bordered-top">
                  <div>
                    <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#0F172A' }}>
                      Tổng tiền thuế phải nộp {periodTitle}
                    </span>
                    <div style={{ fontSize: '0.74rem', color: '#64748B' }}>Đã tính theo cơ chế lũy kế năm</div>
                  </div>
                  <span style={{ fontSize: '1.35rem', fontWeight: 900, color: '#0F766E' }}>
                    {formatVND(snapshot.totalTaxAmount)}
                  </span>
                </div>
              </div>

              {/* Timestamps & Audit Trail */}
              <div className="tax-audit-card">
                <div className="tax-audit-row">
                  <span style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Calendar size={13} />
                    <span>Ngày chốt số liệu:</span>
                  </span>
                  <strong style={{ color: '#0F172A' }}>
                    {snapshot.generatedAt || snapshot.finalizedAtUtc ? new Date(snapshot.generatedAt || snapshot.finalizedAtUtc!).toLocaleString('vi-VN') : '—'}
                  </strong>
                </div>

                {snapshot.submittedAt && (
                  <div className="tax-audit-row">
                    <span>Ngày nộp tờ khai:</span>
                    <strong style={{ color: '#0F172A' }}>
                      {new Date(snapshot.submittedAt).toLocaleString('vi-VN')}
                    </strong>
                  </div>
                )}

                {snapshot.paidAt && (
                  <div className="tax-audit-row">
                    <span>Ngày hoàn tất nộp thuế:</span>
                    <strong style={{ color: '#059669' }}>
                      {new Date(snapshot.paidAt).toLocaleString('vi-VN')}
                    </strong>
                  </div>
                )}

                <div className="tax-audit-row" style={{ flexDirection: 'column', alignItems: 'flex-start', gap: 6 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: 8, flexWrap: 'wrap' }}>
                    <span style={{ fontSize: '0.78rem', color: '#64748B' }}>
                      Mã niêm phong đối chiếu toàn vẹn dữ liệu:
                    </span>
                    <button
                      type="button"
                      onClick={handleVerifySnapshotIntegrity}
                      disabled={isVerifyingIntegrity}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 10px',
                        borderRadius: 6,
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        background: '#F0FDFA',
                        border: '1px solid #99F6E4',
                        color: '#0F766E',
                        cursor: isVerifyingIntegrity ? 'not-allowed' : 'pointer',
                      }}
                    >
                      {isVerifyingIntegrity ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <ShieldCheck size={13} />
                      )}
                      <span>{isVerifyingIntegrity ? 'Đang xác minh...' : 'Kiểm tra tính toàn vẹn'}</span>
                    </button>
                  </div>
                  {snapshot.auditSignatureHash && (
                    <code style={{ fontSize: '0.72rem', background: '#F8FAFC', padding: '4px 8px', borderRadius: 6, wordBreak: 'break-all', color: '#0F766E', width: '100%', boxSizing: 'border-box' }}>
                      {snapshot.auditSignatureHash}
                    </code>
                  )}
                  {integrityCheckResult && (
                    <div
                      style={{
                        width: '100%',
                        boxSizing: 'border-box',
                        padding: '8px 12px',
                        borderRadius: 8,
                        fontSize: '0.78rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        background: integrityCheckResult.isIntegrityValid ? '#ECFDF5' : '#FEF2F2',
                        border: integrityCheckResult.isIntegrityValid ? '1px solid #A7F3D0' : '1px solid #FECACA',
                        color: integrityCheckResult.isIntegrityValid ? '#065F46' : '#991B1B',
                      }}
                    >
                      {integrityCheckResult.isIntegrityValid ? (
                        <ShieldCheck size={15} />
                      ) : (
                        <ShieldAlert size={15} />
                      )}
                      <span>{integrityCheckResult.message}</span>
                    </div>
                  )}
                </div>

                {(snapshot.note || snapshot.notes) && (
                  <div style={{ paddingTop: 8, borderTop: '1px solid #E2E8F0', marginTop: 2 }}>
                    <span style={{ fontWeight: 600, color: '#334155' }}>Ghi chú:</span> {snapshot.note || snapshot.notes}
                  </div>
                )}
              </div>
            </>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ fontSize: '0.82rem', color: '#64748B' }}>
                Hiển thị các hóa đơn bán lẻ POS cấu thành doanh thu {periodTitle}:
              </div>

              {/* Thông tin giải thích lưu trữ dữ liệu chuyên nghiệp */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 12,
                  padding: '12px 16px',
                  borderRadius: 10,
                  backgroundColor: '#F0FDFA',
                  border: '1px solid #99F6E4',
                  color: '#0F766E',
                  fontSize: '0.82rem',
                  lineHeight: 1.5,
                }}
              >
                <ShieldCheck size={18} style={{ flexShrink: 0, marginTop: 2, color: '#0D9488' }} />
                <div>
                  Dữ liệu bảng kê chi tiết từng hóa đơn được lưu trong hồ sơ điện tử của kỳ chốt thuế. File XML Mẫu 01/CNKD chỉ do máy chủ tạo từ bản chốt hợp lệ; cần đối chiếu XSD của cổng thuế trước khi nộp.
                </div>
              </div>

              {(snapshot.ordersCount ?? 0) === 0 && paginatedOrders.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '40px 16px', background: '#F8FAFC', borderRadius: 12, border: '1px dashed #CBD5E1', color: '#64748B' }}>
                  <Receipt size={32} style={{ margin: '0 auto 8px', color: '#94A3B8' }} />
                  <p style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', color: '#334155' }}>Không có hóa đơn bán lẻ trong kỳ</p>
                  <p style={{ margin: '4px 0 0', fontSize: '0.78rem' }}>Kỳ tính thuế này không ghi nhận đơn hàng chịu thuế phát sinh.</p>
                </div>
              ) : (
                <>
                  <div className="tax-table-wrapper">
                    <table className="tax-table">
                      <thead>
                        <tr>
                          <th>MÃ HÓA ĐƠN</th>
                          <th>THỜI GIAN</th>
                          <th>KHÁCH HÀNG</th>
                          <th>PTTT</th>
                          <th style={{ textAlign: 'right' }}>SỐ TIỀN</th>
                        </tr>
                      </thead>
                      <tbody>
                        {paginatedOrders.length > 0 ? (
                          paginatedOrders.map((ord: any) => (
                            <tr key={ord.orderId}>
                              <td style={{ fontWeight: 700, color: '#0F766E' }}>{ord.orderCode}</td>
                              <td style={{ color: '#64748B', fontSize: '0.78rem' }}>{ord.orderDate}</td>
                              <td style={{ fontWeight: 600, color: '#1E293B' }}>{ord.customerName}</td>
                              <td>
                                <span style={{ display: 'inline-block', padding: '2px 8px', borderRadius: 6, background: '#F1F5F9', fontSize: '0.72rem', fontWeight: 600, color: '#475569' }}>
                                  {ord.paymentMethod}
                                </span>
                              </td>
                              <td style={{ textAlign: 'right', fontWeight: 800, color: '#0F172A' }}>
                                {formatVND(ord.finalAmount)}
                              </td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td colSpan={5} style={{ textAlign: 'center', padding: '36px 16px', color: '#64748B' }}>
                              <Receipt size={28} style={{ margin: '0 auto 8px', color: '#0F766E' }} />
                              <p style={{ margin: 0, fontWeight: 700, fontSize: '0.88rem', color: '#0F172A' }}>
                                Đã chốt số liệu gồm {snapshot.ordersCount ?? 0} hóa đơn trong kỳ
                              </p>
                              <p style={{ margin: '6px 0 0', fontSize: '0.8rem', color: '#475569', maxWidth: 520, marginLeft: 'auto', marginRight: 'auto', lineHeight: 1.5 }}>
                                Dữ liệu bảng kê chi tiết từng hóa đơn được lưu trong hồ sơ điện tử của kỳ chốt thuế. File XML Mẫu 01/CNKD chỉ do máy chủ tạo từ bản chốt hợp lệ; cần đối chiếu XSD của cổng thuế trước khi nộp.
                              </p>
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>

                  <TablePagination
                    currentPage={orderPage}
                    pageSize={orderPageSize}
                    totalItems={snapshot.ordersCount ?? paginatedOrders.length}
                    pageSizeOptions={[5, 10, 20]}
                    onPageChange={setOrderPage}
                    onPageSizeChange={(newSize) => {
                      setOrderPageSize(newSize);
                      setOrderPage(1);
                    }}
                    itemLabel="hóa đơn"
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions dành riêng cho STORE_OWNER */}
        {canManageTax && (
          <div className="tax-drawer-footer">
            <button
              onClick={() => handleExport(snapshot)}
              className="btn-secondary-pill"
            >
              <Download size={16} />
              <span>Xuất tờ khai Form 01</span>
            </button>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              {snapshot.status === 'Draft' && (
                <button
                  disabled={isUpdating}
                  onClick={() => handleStatusChangeInternal('Finalized')}
                  className="btn-primary-pill"
                >
                  <FileCheck size={16} />
                  <span>Chốt số liệu</span>
                </button>
              )}

              {filingId && (filingState?.confirmedAt ? (
                <span title={new Date(filingState.confirmedAt).toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' })}>
                  Đã ghi nhận nộp hồ sơ
                </span>
              ) : (
                <div>
                  <button
                    disabled={!filingState || (filingState.confirmedAt === undefined && !filingState.error) || filingState.saving}
                    onClick={() => void confirmFiling()}
                    className="btn-primary-pill"
                  >
                    <span>{filingState?.saving ? 'Đang ghi nhận…' : 'Đánh dấu đã nộp hồ sơ'}</span>
                    <ArrowRight size={16} />
                  </button>
                  {filingState?.error && <div role="alert">{filingState.error}</div>}
                </div>
              ))}

              {snapshot.status === 'Submitted' && (
                <button
                  disabled={isUpdating}
                  onClick={() => handleStatusChangeInternal('Paid')}
                  className="btn-primary-pill"
                  style={{ background: 'linear-gradient(135deg, #059669 0%, #047857 100%)' }}
                >
                  <CheckCircle2 size={16} />
                  <span>Xác nhận Đã nộp thuế xong</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
