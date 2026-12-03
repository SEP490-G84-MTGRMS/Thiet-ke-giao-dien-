import { useState } from 'react';
import type { FC } from 'react';
import {
  ShieldCheck,
  ShieldAlert,
  Eye,
  FileSpreadsheet,
  Copy,
  Check,
  X,
  Plus,
  Loader2,
  FileCheck,
  Lock,
} from 'lucide-react';
import { formatTaxPeriodLabel, type HouseholdTaxSnapshotDto } from '../types/taxSnapshot';
import { taxSnapshotApi } from '../api/taxSnapshotApi';
import { formatMoney } from '../../finance/utils/formatters';

interface TaxSnapshotsHistoryViewProps {
  snapshots: HouseholdTaxSnapshotDto[];
  isLoading: boolean;
  onOpenSealWizard?: () => void;
  onViewDetail: (snapshot: HouseholdTaxSnapshotDto) => void;
  onExport?: (snapshot: HouseholdTaxSnapshotDto) => void;
}

export const TaxSnapshotsHistoryView: FC<TaxSnapshotsHistoryViewProps> = ({
  snapshots,
  isLoading,
  onOpenSealWizard,
  onViewDetail,
  onExport,
}) => {
  const [verifyingSnapshot, setVerifyingSnapshot] = useState<HouseholdTaxSnapshotDto | null>(null);
  const [isVerifying, setIsVerifying] = useState<boolean>(false);
  const [verificationResult, setVerificationResult] = useState<{
    isIntegrityValid: boolean;
    message: string;
  } | null>(null);
  const [isCopied, setIsCopied] = useState<boolean>(false);

  const handleOpenVerifyModal = async (snap: HouseholdTaxSnapshotDto) => {
    setVerifyingSnapshot(snap);
    setIsVerifying(true);
    setVerificationResult(null);
    setIsCopied(false);

    try {
      const res = await taxSnapshotApi.verifyIntegrity(snap.id);
      setVerificationResult({
        isIntegrityValid: res.isIntegrityValid,
        message: res.message,
      });
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Không thể kết nối máy chủ để kiểm tra tính toàn vẹn của bản chốt sổ.';
      setVerificationResult({
        isIntegrityValid: false,
        message: `Không thể kiểm tra tính toàn vẹn: ${errorMessage}`,
      });
    } finally {
      setIsVerifying(false);
    }
  };

  const handleCopyHash = (text: string) => {
    navigator.clipboard.writeText(text);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  if (isLoading) {
    return (
      <div className="tax-table-card" style={{ padding: 48, textAlign: 'center' }}>
        <p style={{ color: '#0F766E', fontWeight: 600 }}>Đang tải danh sách bản chụp chốt sổ...</p>
      </div>
    );
  }

  return (
    <div className="tax-table-card" style={{ borderRadius: 10, boxShadow: 'none', border: '1px solid #E2E8F0' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          padding: '12px 16px',
          borderBottom: '1px solid #E2E8F0',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <Lock size={15} color="#475569" />
          <h2 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: '#0F172A' }}>
            Bản chụp chốt sổ thuế
          </h2>
        </div>

        {onOpenSealWizard && (
          <button
            type="button"
            onClick={onOpenSealWizard}
            className="btn-primary-pill"
            style={{ fontSize: '0.8rem', padding: '7px 14px', borderRadius: 8, background: '#0F766E' }}
          >
            <Plus size={14} />
            <span>Chốt kỳ sổ mới</span>
          </button>
        )}
      </div>

      {snapshots.length === 0 ? (
        <div style={{ padding: 56, textAlign: 'center' }}>
          <FileCheck size={40} style={{ color: '#94A3B8', margin: '0 auto 12px auto', display: 'block' }} />
          <h3 style={{ fontSize: '0.96rem', fontWeight: 600, color: '#334155', margin: 0 }}>
            Chưa có kỳ tính thuế nào được chốt
          </h3>
        </div>
      ) : (
        <div className="tax-table-wrapper" style={{ overflowX: 'auto' }}>
          <table className="tax-table" style={{ width: '100%', minWidth: 820 }}>
            <thead>
              <tr>
                <th style={{ whiteSpace: 'nowrap' }}>Kỳ thuế</th>
                <th style={{ whiteSpace: 'nowrap' }}>Thời điểm chốt</th>
                <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Doanh thu</th>
                <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>GTGT</th>
                <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>TNCN</th>
                <th style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>Tổng thuế</th>
                <th style={{ whiteSpace: 'nowrap' }}>Mã niêm phong</th>
                <th style={{ whiteSpace: 'nowrap' }}>Trạng thái</th>
                <th style={{ textAlign: 'right', width: 112, whiteSpace: 'nowrap' }}>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {snapshots.map((s) => {
                const label = formatTaxPeriodLabel(s.periodType, s.periodNumber ?? (s as any).quarter, s.year);
                const sealedDate = s.finalizedAtUtc || (s as any).generatedAt || s.submittedAt;
                const dateStr = sealedDate ? new Date(sealedDate).toLocaleString('vi-VN', { dateStyle: 'short', timeStyle: 'short' }) : '—';
                const hash = s.auditSignatureHash || (s as any).hmacHash || '';
                const shortSeal = hash.includes(':') ? hash.split(':').pop() || hash : hash;
                const isSuperseded = String(s.status ?? '').toLowerCase() === 'superseded' || String(s.status ?? '') === '2';

                return (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap' }}>{label}</td>
                    <td style={{ fontSize: '0.78rem', color: '#64748B', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{dateStr}</td>
                    <td style={{ textAlign: 'right', fontWeight: 600, color: '#0F172A', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(s.taxableRevenueInPeriod ?? (s as any).taxableRevenue ?? (s as any).revenue ?? 0)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#334155', fontWeight: 500, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(s.vatAmount ?? (s as any).vat ?? 0)}
                    </td>
                    <td style={{ textAlign: 'right', color: '#334155', fontWeight: 500, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(s.pitAmount ?? (s as any).pit ?? 0)}
                    </td>
                    <td style={{ textAlign: 'right', fontWeight: 700, color: '#0F172A', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatMoney(s.totalTaxAmount ?? ((s as any).vat ?? 0) + ((s as any).pit ?? 0))}
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          fontSize: '0.76rem',
                          color: '#64748B',
                          fontFamily: 'var(--font-mono, monospace)',
                        }}
                        title={hash}
                      >
                        {shortSeal ? `${shortSeal.slice(0, 8)}…` : '—'}
                      </span>
                    </td>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: '0.78rem',
                          fontWeight: 500,
                          color: isSuperseded ? '#92400E' : '#0F766E',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: '50%',
                            background: isSuperseded ? '#D97706' : '#0F766E',
                            flexShrink: 0,
                          }}
                        />
                        <span>
                          {isSuperseded
                            ? `Đã thay thế${s.revisionNumber ? ` (Lần ${s.revisionNumber})` : ''}`
                            : `Đã niêm phong${s.revisionNumber && s.revisionNumber > 1 ? ` (Lần ${s.revisionNumber})` : ''}`}
                        </span>
                      </span>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'inline-flex', alignItems: 'center', flexWrap: 'nowrap', gap: 5 }}>
                        <button
                          type="button"
                          onClick={() => handleOpenVerifyModal(s)}
                          className="tax-action-btn"
                          style={{ color: '#0F766E' }}
                          title="Kiểm tra toàn vẹn dữ liệu chốt sổ"
                          aria-label="Kiểm tra toàn vẹn"
                        >
                          <ShieldCheck size={15} />
                        </button>

                        {onExport && (
                          <button
                            type="button"
                            onClick={() => onExport(s)}
                            className="tax-action-btn"
                            style={{ color: '#475569' }}
                            title="Tải biên bản / Xuất Excel"
                            aria-label="Tải biên bản / Xuất Excel"
                          >
                            <FileSpreadsheet size={15} />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => onViewDetail(s)}
                          className="tax-action-btn"
                          style={{ color: '#475569' }}
                          title="Xem chi tiết sổ sách kỳ chốt"
                          aria-label="Xem chi tiết sổ sách kỳ chốt"
                        >
                          <Eye size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* ────────────────────────────────────────────────────────────────
          MODAL KIỂM CHỨNG TOÀN VẸN CHỮ KÝ SỐ HMAC-SHA256
          (Tương thích prototype openSnapshotVerifyModal)
          ──────────────────────────────────────────────────────────────── */}
      {verifyingSnapshot && (
        <div className="tax-modal-backdrop tax-modal-backdrop--elevated">
          <div className="tax-modal-card" style={{ maxWidth: 540 }}>
            <div className="tax-modal-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 10,
                    background: '#ECFDF5',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ShieldCheck size={20} />
                </div>
                <h3 style={{ margin: 0, fontSize: '1.02rem', fontWeight: 800, color: '#0F172A' }}>
                  Kiểm chứng niêm phong {formatTaxPeriodLabel(verifyingSnapshot.periodType, verifyingSnapshot.periodNumber ?? (verifyingSnapshot as any).quarter, verifyingSnapshot.year)}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setVerifyingSnapshot(null)}
                className="tax-drawer-close-btn"
                title="Đóng"
              >
                <X size={18} />
              </button>
            </div>

            <div className="tax-modal-body">
              {isVerifying ? (
                <div style={{ padding: 32, textAlign: 'center' }}>
                  <Loader2 size={32} className="animate-spin text-teal" style={{ margin: '0 auto 12px auto' }} />
                  <p style={{ color: '#0F766E', fontWeight: 600, fontSize: '0.88rem' }}>
                    Đang đối soát chữ ký số với máy chủ...
                  </p>
                </div>
              ) : (
                <div className="stack" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div
                    className={`tax-threshold-alert ${verificationResult?.isIntegrityValid === true ? 'alert-teal' : 'alert-danger'}`}
                  >
                    {verificationResult?.isIntegrityValid === true ? (
                      <ShieldCheck size={20} className="flex-shrink-0 text-teal" style={{ marginTop: 2 }} />
                    ) : (
                      <ShieldAlert size={20} className="flex-shrink-0 text-red" style={{ marginTop: 2 }} />
                    )}
                    <div>
                      <strong
                        className={verificationResult?.isIntegrityValid === true ? 'text-teal' : 'text-red'}
                        style={{ fontSize: '0.86rem', display: 'block', marginBottom: 2 }}
                      >
                        {verificationResult?.isIntegrityValid === true
                          ? 'Dữ liệu chốt sổ nguyên vẹn'
                          : 'Phát hiện sai lệch dữ liệu chốt sổ'}
                      </strong>
                      <p style={{ margin: 0, fontSize: '0.8rem', lineHeight: 1.45 }}>
                        {verificationResult?.message ||
                          (verificationResult?.isIntegrityValid === true
                            ? `Dữ liệu 7 sổ kế toán kỳ ${formatTaxPeriodLabel(verifyingSnapshot.periodType, verifyingSnapshot.periodNumber ?? (verifyingSnapshot as any).quarter, verifyingSnapshot.year)} chưa bị chỉnh sửa sau khi chốt.`
                            : 'Không thể xác minh tính toàn vẹn dữ liệu. Vui lòng thử lại hoặc liên hệ quản trị viên.')}
                      </p>
                    </div>
                  </div>

                  <div
                    style={{
                      background: '#F8FAFC',
                      border: '1px solid #E2E8F0',
                      borderRadius: 10,
                      padding: '14px 16px',
                      fontSize: '0.84rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Thời điểm chốt sổ:</span>
                      <strong>
                        {verifyingSnapshot.finalizedAtUtc || (verifyingSnapshot as any).generatedAt
                          ? new Date(verifyingSnapshot.finalizedAtUtc || (verifyingSnapshot as any).generatedAt!).toLocaleString('vi-VN')
                          : '—'}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Doanh thu chốt sổ:</span>
                      <strong className="num text-teal">
                        {formatMoney(verifyingSnapshot.taxableRevenueInPeriod ?? (verifyingSnapshot as any).taxableRevenue ?? 0)}
                      </strong>
                    </div>

                    <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                      <span style={{ color: '#64748B' }}>Thuế GTGT + TNCN:</span>
                      <strong className="num text-orange">
                        {formatMoney(verifyingSnapshot.totalTaxAmount)}
                      </strong>
                    </div>

                    <div style={{ borderTop: '1px solid #E2E8F0', paddingTop: 8, marginTop: 4 }}>
                      <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: '#475569', marginBottom: 4 }}>
                        Mã niêm phong chống sửa đổi:
                      </label>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <input
                          type="text"
                          readOnly
                          value={verifyingSnapshot.auditSignatureHash || (verifyingSnapshot as any).hmacHash || 'Chưa có mã niêm phong'}
                          style={{
                            flex: 1,
                            fontFamily: 'monospace',
                            fontSize: '0.76rem',
                            padding: '6px 10px',
                            background: '#ffffff',
                            border: '1px solid #CBD5E1',
                            borderRadius: 6,
                            color: '#0F172A',
                          }}
                        />
                        <button
                          type="button"
                          onClick={() => handleCopyHash(verifyingSnapshot.auditSignatureHash || (verifyingSnapshot as any).hmacHash || '')}
                          className="btn-secondary-pill"
                          style={{ padding: '6px 10px', fontSize: '0.78rem' }}
                          title="Sao chép mã niêm phong"
                        >
                          {isCopied ? <Check size={14} className="text-teal" /> : <Copy size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 8 }}>
                    <button
                      type="button"
                      onClick={() => setVerifyingSnapshot(null)}
                      className="btn-primary-pill"
                      style={{ background: verificationResult?.isIntegrityValid === true ? '#0F766E' : '#475569' }}
                    >
                      {verificationResult?.isIntegrityValid === true ? 'Đã xác minh' : 'Đóng'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
