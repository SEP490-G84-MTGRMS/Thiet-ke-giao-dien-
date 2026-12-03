import { useState, useEffect, useRef, useCallback } from 'react';
import type { FC } from 'react';
import {
  QrCode,
  Check,
  Copy,
  Download,
  RefreshCw,
  CheckCircle2,
  Clock,
  ShieldCheck,
  AlertTriangle,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import { useAuthStore } from '../../../../stores/useAuthStore';
import { httpClient } from '../../../../api/httpClient';
import {
  announcePaymentReceived,
  isPaymentVoiceEnabled,
  setPaymentVoiceEnabled,
  subscribePaymentVoiceSetting,
  unlockPaymentAudio,
} from '../../utils/paymentVoiceAlert';
import { resolveBankDisplayName } from '../../../../utils/vietQrHelper';

interface Props {
  isOpen: boolean;
  branchId: string;
  orderCode: string;
  amount: number;
  expiresAtMs?: number;
  onClose: () => void;
  onCancelOrder?: () => void;
  onConfirmAndPrint: () => void;
}

export const VietQrModal: FC<Props> = ({
  isOpen,
  branchId,
  orderCode,
  amount,
  expiresAtMs,
  onClose,
  onCancelOrder,
  onConfirmAndPrint,
}) => {
  const { user } = useAuthStore();
  const currentTenantId = user?.tenantId;

  const getRemainingSeconds = () => {
    if (!expiresAtMs) return 300;
    return Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000));
  };

  const [countdown, setCountdown] = useState<number>(() => getRemainingSeconds());
  const [isChecking, setIsChecking] = useState(false);
  const [isSuccessPaid, setIsSuccessPaid] = useState(false);
  const [copiedContent, setCopiedContent] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [isConfigLoading, setIsConfigLoading] = useState(true);
  const [configError, setConfigError] = useState<string | null>(null);
  const [partialPayment, setPartialPayment] = useState<{
    paidAmount: number;
    remainingAmount: number;
  } | null>(null);
  const [qrTemplate, setQrTemplate] = useState<'qr_only' | 'compact2'>('qr_only');
  const [isVoiceEnabled, setIsVoiceEnabled] = useState<boolean>(() => isPaymentVoiceEnabled());

  const onConfirmAndPrintRef = useRef(onConfirmAndPrint);
  const hasTriggeredConfirmRef = useRef(false);
  const confirmTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    onConfirmAndPrintRef.current = onConfirmAndPrint;
  }, [onConfirmAndPrint]);

  useEffect(() => {
    return () => {
      if (confirmTimeoutRef.current !== null) {
        window.clearTimeout(confirmTimeoutRef.current);
        confirmTimeoutRef.current = null;
      }
    };
  }, []);

  const scheduleConfirmAndPrint = useCallback(() => {
    if (hasTriggeredConfirmRef.current) return;
    hasTriggeredConfirmRef.current = true;
    setIsSuccessPaid(true);
    if (confirmTimeoutRef.current !== null) {
      window.clearTimeout(confirmTimeoutRef.current);
    }
    confirmTimeoutRef.current = window.setTimeout(() => {
      confirmTimeoutRef.current = null;
      onConfirmAndPrintRef.current();
    }, 1000);
  }, []);

  useEffect(() => subscribePaymentVoiceSetting(setIsVoiceEnabled), []);

  // Đọc cấu hình ngân hàng công khai của cửa hàng (Zero-Plaintext: Không chứa API Key)
  const [bankCode, setBankCode] = useState('');
  const [bankName, setBankName] = useState('');
  const [bankAccountNumber, setBankAccountNumber] = useState('');
  const [bankAccountName, setBankAccountName] = useState('');
  const [customTenantPrefix, setCustomTenantPrefix] = useState('');
  // Mặc định MANUAL cho tới khi API xác nhận SEPAY_AUTO để không khởi động SignalR ở frame 1 khi mở lại modal
  const [verificationMode, setVerificationMode] = useState<'SEPAY_AUTO' | 'MANUAL'>('MANUAL');
  const [checkNotice, setCheckNotice] = useState<{ tone: 'info' | 'error'; text: string } | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setIsConfigLoading(true);
      setVerificationMode('MANUAL');
      return;
    }

    unlockPaymentAudio();
    hasTriggeredConfirmRef.current = false;
    if (confirmTimeoutRef.current !== null) {
      window.clearTimeout(confirmTimeoutRef.current);
      confirmTimeoutRef.current = null;
    }
    setCountdown(expiresAtMs ? Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)) : 300);
    setIsSuccessPaid(false);
    setIsChecking(false);
    setCheckNotice(null);
    setIsConfigLoading(true);
    setConfigError(null);
    setPartialPayment(null);
    setBankCode('');
    setBankName('');
    setBankAccountNumber('');
    setBankAccountName('');
    setCustomTenantPrefix('');
    setVerificationMode('MANUAL');
    let cancelled = false;

    if (!currentTenantId || !branchId) {
      setConfigError('Không xác định được cửa hàng hoặc chi nhánh nhận tiền. Vui lòng đăng nhập lại.');
      setIsConfigLoading(false);
      return;
    }

    // Đồng bộ cấu hình QR công khai từ Backend (An toàn cho mọi nhân viên thu ngân, không lộ API Key)
    httpClient
      .get('/payments/public-qr-config', { params: { tenantId: currentTenantId, branchId, orderCode } })
      .then((res) => {
        if (cancelled) return;
        const data = res.data;
        if (!data?.paymentAccountId || !data.bankCode || !data.bankAccountNumber || data.isActive === false) {
          setConfigError('Chi nhánh chưa có tài khoản nhận chuyển khoản đang hoạt động. Vui lòng liên hệ chủ cửa hàng.');
          return;
        }
        if (data.bankCode) setBankCode(data.bankCode);
        if (data.bankName) setBankName(data.bankName);
        if (data.bankAccountNumber) setBankAccountNumber(data.bankAccountNumber);
        if (data.bankAccountName) setBankAccountName(data.bankAccountName);
        if (data.tenantPrefix) setCustomTenantPrefix(data.tenantPrefix);
        const resolvedMode =
          data.verificationMode === 'MANUAL' || data.isSepayEnabled === false
            ? 'MANUAL'
            : 'SEPAY_AUTO';
        setVerificationMode(resolvedMode);
      })
      .catch((error) => {
        if (cancelled) return;
        setConfigError(error?.response?.data?.message || 'Không thể tải tài khoản nhận tiền của chi nhánh. Không tạo mã QR để tránh chuyển nhầm tiền.');
      })
      .finally(() => {
        if (!cancelled) setIsConfigLoading(false);
      });

    return () => { cancelled = true; };
  }, [isOpen, currentTenantId, branchId, orderCode]);

  const isManualMode = verificationMode === 'MANUAL';

  // LỚP 6: Tự động Polling kiểm tra trạng thái gạch nợ mỗi 2.5 giây khi đang mở QR (Chỉ chạy ở chế độ SePay tự động)
  useEffect(() => {
    if (!isOpen || isSuccessPaid || !orderCode || isConfigLoading || configError || isManualMode) return;

    const pollTimer = setInterval(async () => {
      try {
        const res = await httpClient.get(`/payments/check-order/${encodeURIComponent(orderCode)}`);
        if (res.data?.isPaid) {
          announcePaymentReceived({
            orderCode,
            totalPaid: res.data.finalAmount || res.data.depositAmount || amount,
            remainingAmount: 0,
            isFullPayment: true,
          });
          scheduleConfirmAndPrint();
        } else if (res.data?.paymentStatus === 'PARTIALLY_PAID') {
          const paidSoFar = res.data.depositAmount || 0;
          const remainingAmt = res.data.remainingAmount || 0;
          announcePaymentReceived({
            orderCode,
            totalPaid: paidSoFar,
            remainingAmount: remainingAmt,
            isFullPayment: false,
          });
          setPartialPayment({
            paidAmount: paidSoFar,
            remainingAmount: remainingAmt,
          });
        }
      } catch {
        // Bỏ qua lỗi mạng tạm thời trong khi chờ khách quét QR
      }
    }, 2500);

    return () => clearInterval(pollTimer);
  }, [isOpen, isSuccessPaid, orderCode, amount, scheduleConfirmAndPrint, isConfigLoading, configError, isManualMode]);

  // Bộ đếm ngược đồng bộ theo mốc hết hạn thực tế (không reset lại 5 phút khi đóng/mở lại hoặc chuyển tab)
  useEffect(() => {
    if (!isOpen || isSuccessPaid) return;
    if (expiresAtMs) {
      const syncRemaining = () => {
        setCountdown(Math.max(0, Math.ceil((expiresAtMs - Date.now()) / 1000)));
      };
      syncRemaining();
      const interval = setInterval(syncRemaining, 1000);
      return () => clearInterval(interval);
    }
    const interval = setInterval(() => {
      setCountdown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, isSuccessPaid, expiresAtMs]);

  if (!isOpen) return null;

  if (configError) {
    return (
      <div className="pos-modal-overlay" role="dialog" aria-modal="true" onClick={(e) => e.target === e.currentTarget && onClose()}>
        <div className="pos-modal-dialog" style={{ maxWidth: 460, padding: 24, textAlign: 'center' }}>
          <ShieldCheck size={38} color="#b86712" style={{ margin: '0 auto 8px' }} />
          <h3 style={{ margin: '0 0 8px', fontSize: 17, fontWeight: 700, color: '#0f172a' }}>Chưa thể nhận VietQR</h3>
          <p style={{ color: '#64748b', fontSize: 13, margin: '0 0 14px' }}>{configError}</p>
          <button
            type="button"
            onClick={onClose}
            style={{ marginTop: 4, padding: '9px 18px', border: 0, borderRadius: 8, background: '#0f766e', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
          >
            Đóng
          </button>
        </div>
      </div>
    );
  }

  const minutes = Math.floor(countdown / 60);
  const seconds = countdown % 60;
  const timerText = `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

  // Tiền tố đơn hàng phân lập theo Tenant viết liền (VD: AN02HD1005) chống app ngân hàng tự động lọc bỏ dấu gạch dưới
  const cleanCode = orderCode.replace(/^HD/i, '');
  const transferContent = `${customTenantPrefix}HD${cleanCode}`;

  const currentPayAmount = partialPayment && partialPayment.remainingAmount > 0
    ? partialPayment.remainingAmount
    : amount;

  // Link mã VietQR động chuẩn Napas 247 (chỉ tạo khi đã có đủ bankCode và số tài khoản)
  const qrUrl =
    bankCode && bankAccountNumber
      ? `https://img.vietqr.io/image/${bankCode}-${bankAccountNumber}-${qrTemplate}.png?amount=${currentPayAmount}&addInfo=${encodeURIComponent(
          transferContent
        )}&accountName=${encodeURIComponent(bankAccountName)}`
      : '';

  // Thao tác kiểm tra thanh toán ngay
  const handleCheckPayment = async () => {
    unlockPaymentAudio();
    setIsChecking(true);
    setCheckNotice(null);
    try {
      const res = await httpClient.get(`/payments/check-order/${encodeURIComponent(orderCode)}`);
      if (res.data?.isPaid) {
        announcePaymentReceived({
          orderCode,
          totalPaid: res.data.finalAmount || res.data.depositAmount || amount,
          remainingAmount: 0,
          isFullPayment: true,
        });
        scheduleConfirmAndPrint();
        return;
      }
      if (res.data?.paymentStatus === 'PARTIALLY_PAID') {
        const paidSoFar = res.data.depositAmount || 0;
        const remainingAmt = res.data.remainingAmount || 0;
        announcePaymentReceived({
          orderCode,
          totalPaid: paidSoFar,
          remainingAmount: remainingAmt,
          isFullPayment: false,
        });
        setPartialPayment({
          paidAmount: paidSoFar,
          remainingAmount: remainingAmt,
        });
        return;
      }
      setCheckNotice({
        tone: 'info',
        text: 'Chưa ghi nhận tiền tự động từ SePay — nếu khách đã chuyển, hãy kiểm tra app ngân hàng và bấm "Xác Nhận Đã Nhận Tiền & In Bill".',
      });
    } catch {
      setCheckNotice({
        tone: 'error',
        text: 'Không kết nối được máy chủ đối soát — vui lòng kiểm tra app ngân hàng và bấm xác nhận thủ công.',
      });
    } finally {
      setIsChecking(false);
    }
  };

  const handleCopyContent = () => {
    navigator.clipboard?.writeText(transferContent);
    setCopiedContent(true);
    setTimeout(() => setCopiedContent(false), 2000);
  };

  return (
    <div className="pos-modal-overlay" onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div
        className="pos-modal-dialog"
        style={{
          maxWidth: 640,
          width: '95%',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          padding: 0,
          overflow: 'hidden',
          borderRadius: 12,
        }}
      >
        {/* Header theo mẫu thiết kế */}
        <div
          style={{
            padding: '12px 18px',
            backgroundColor: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <QrCode size={18} color="#0f766e" />
            <span style={{ fontSize: 15, fontWeight: 700, color: '#0f172a' }}>
              Thanh toán hóa đơn qua Dynamic VietQR
            </span>
            {!isConfigLoading && !configError && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 6,
                  backgroundColor: isManualMode ? '#eff6ff' : '#ecfdf5',
                  color: isManualMode ? '#1d4ed8' : '#047857',
                  border: isManualMode ? '1px solid #bfdbfe' : '1px solid #a7f3d0',
                }}
              >
                {isManualMode ? 'Xác nhận thủ công' : 'SePay tự động'}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                backgroundColor: countdown === 0 ? '#fef2f2' : '#f0fdfa',
                border: countdown === 0 ? '1px solid #fecaca' : '1px solid #ccfbf1',
                padding: '3px 9px',
                borderRadius: 6,
                fontSize: 12.5,
                color: countdown === 0 ? '#dc2626' : '#0f766e',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
              }}
            >
              <Clock size={13} />
              <span>{timerText}</span>
            </div>
            {!isManualMode && (
              <button
                type="button"
                onClick={() => {
                  const next = !isVoiceEnabled;
                  setPaymentVoiceEnabled(next);
                  setIsVoiceEnabled(next);
                  if (next) unlockPaymentAudio();
                }}
                title={
                  isVoiceEnabled
                    ? 'Đang bật loa đọc số tiền chuyển khoản (Bấm để tắt)'
                    : 'Đang tắt loa đọc số tiền chuyển khoản (Bấm để bật)'
                }
                aria-label={isVoiceEnabled ? 'Tắt loa thông báo' : 'Bật loa thông báo'}
                style={{
                  width: 30,
                  height: 30,
                  background: isVoiceEnabled ? '#f0fdfa' : '#ffffff',
                  border: isVoiceEnabled ? '1px solid #99f6e4' : '1px solid #cbd5e1',
                  borderRadius: 6,
                  color: isVoiceEnabled ? '#0f766e' : '#94a3b8',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                {isVoiceEnabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              title="Đóng tạm thời (giữ đơn chờ chuyển khoản)"
              style={{
                width: 30,
                height: 30,
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: 6,
                color: '#475569',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Thân Modal theo bố cục dọc chuẩn mẫu thiết kế */}
        <div style={{ padding: '12px 16px', overflowY: 'auto', flex: 1, backgroundColor: '#ffffff' }}>
          {isConfigLoading ? (
            <div style={{ padding: '36px 20px', textAlign: 'center', color: '#475569' }}>
              <RefreshCw size={28} className="animate-spin text-teal-600" style={{ margin: '0 auto 12px' }} />
              Đang tải tài khoản nhận tiền của chi nhánh...
            </div>
          ) : configError ? (
            <div style={{ padding: '24px 20px', textAlign: 'center', backgroundColor: '#fff7ed', border: '1px solid #fdba74', borderRadius: 8 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#9a3412' }}>Không thể tạo mã QR</div>
              <div style={{ fontSize: 13.5, color: '#7c2d12', marginTop: 8 }}>{configError}</div>
            </div>
          ) : isSuccessPaid ? (
            <div
              style={{
                padding: '30px 20px',
                textAlign: 'center',
                backgroundColor: '#ecfdf5',
                borderRadius: 8,
                border: '1px solid #a7f3d0',
              }}
            >
              <CheckCircle2 size={52} className="text-emerald-500" style={{ margin: '0 auto 12px' }} />
              <div style={{ fontSize: 18, fontWeight: 800, color: '#065f46' }}>
                THANH TOÁN THÀNH CÔNG
              </div>
              <div style={{ fontSize: 13.5, color: '#047857', marginTop: 6 }}>
                Đã ghi nhận chuyển khoản <b>{amount.toLocaleString('vi-VN')} VNĐ</b> cho đơn <b>{orderCode}</b>.
              </div>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 8 }}>
                Hệ thống đang tiến hành in hóa đơn bán lẻ cho khách...
              </div>
            </div>
          ) : (
            <div style={{ border: '1px solid #cbd5e1', borderRadius: 8, overflow: 'hidden' }}>
              {/* Cảnh báo khách chuyển thiếu tiền */}
              {partialPayment && partialPayment.remainingAmount > 0 && (
                <div
                  style={{
                    padding: '6px 12px',
                    backgroundColor: '#fffbeb',
                    borderBottom: '1px solid #fde68a',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, color: '#b45309', fontWeight: 700, fontSize: 12 }}>
                    <AlertTriangle size={14} />
                    <span>Khách chuyển thiếu tiền — Đã nhận: {partialPayment.paidAmount.toLocaleString('vi-VN')} VNĐ · Còn thiếu: {partialPayment.remainingAmount.toLocaleString('vi-VN')} VNĐ</span>
                  </div>
                </div>
              )}

              {/* Dòng 1: Tài khoản nhận tiền (gọn) */}
              <div style={{ display: 'grid', gridTemplateColumns: '152px 1fr', borderBottom: '1px solid #cbd5e1', alignItems: 'center' }}>
                <div style={{ padding: '6px 12px', fontSize: 12.5, color: '#475569', fontWeight: 500, borderRight: '1px solid #cbd5e1', backgroundColor: '#f8fafc', height: '100%', display: 'flex', alignItems: 'center' }}>
                  Tài khoản nhận tiền:
                </div>
                <div style={{ padding: '5px 10px' }}>
                  <div style={{ padding: '4px 8px', border: '1px solid #e2e8f0', borderRadius: 5, backgroundColor: '#ffffff', fontSize: 12.5, fontWeight: 700, color: '#0f172a' }}>
                    {resolveBankDisplayName(bankCode, bankName)} - {bankAccountNumber} - {bankAccountName}
                  </div>
                </div>
              </div>

              {/* Dòng 2: Số tiền thanh toán (gọn) */}
              <div style={{ display: 'grid', gridTemplateColumns: '152px 1fr', borderBottom: '1px solid #cbd5e1', alignItems: 'center' }}>
                <div style={{ padding: '6px 12px', fontSize: 12.5, color: '#475569', fontWeight: 500, borderRight: '1px solid #cbd5e1', backgroundColor: '#f8fafc', height: '100%', display: 'flex', alignItems: 'center' }}>
                  Số tiền thanh toán:
                </div>
                <div style={{ padding: '6px 12px', display: 'flex', alignItems: 'baseline', gap: 8 }}>
                  <span style={{ fontSize: 15.5, fontWeight: 800, color: '#0f172a', fontVariantNumeric: 'tabular-nums' }}>
                    {currentPayAmount.toLocaleString('vi-VN')} VNĐ
                  </span>
                  {partialPayment && (
                    <span style={{ fontSize: 11, color: '#64748b' }}>
                      (Tổng đơn gốc: {amount.toLocaleString('vi-VN')} VNĐ)
                    </span>
                  )}
                </div>
              </div>

              {/* Dòng 3: Nội dung chuyển khoản (gọn) */}
              <div style={{ display: 'grid', gridTemplateColumns: '152px 1fr', borderBottom: '1px solid #cbd5e1', alignItems: 'center' }}>
                <div style={{ padding: '6px 12px', fontSize: 12.5, color: '#475569', fontWeight: 500, borderRight: '1px solid #cbd5e1', backgroundColor: '#f8fafc', height: '100%', display: 'flex', alignItems: 'center' }}>
                  Nội dung chuyển khoản:
                </div>
                <div style={{ padding: '5px 12px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <b style={{ fontSize: 12.5, color: '#0f766e', letterSpacing: 0.3, fontFamily: 'var(--font-mono, monospace)' }}>
                    {transferContent}
                  </b>
                  <button
                    type="button"
                    onClick={handleCopyContent}
                    style={{
                      padding: '2px 7px',
                      borderRadius: 4,
                      border: copiedContent ? '1px solid #86efac' : '1px solid #cbd5e1',
                      backgroundColor: copiedContent ? '#f0fdf4' : '#f8fafc',
                      color: copiedContent ? '#15803d' : '#334155',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    {copiedContent ? <Check size={11} /> : <Copy size={11} />}
                    <span>{copiedContent ? 'Đã copy' : 'Copy'}</span>
                  </button>
                </div>
              </div>

              {/* Khung trung tâm hiển thị mã QR to rõ */}
              <div style={{ padding: '12px 16px', backgroundColor: '#f8fafc', textAlign: 'center', borderBottom: '1px solid #cbd5e1' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
                    {bankAccountName} &bull; {resolveBankDisplayName(bankCode, bankName)} - {bankAccountNumber}
                  </div>
                  <div style={{ display: 'inline-flex', gap: 5 }}>
                    <button
                      type="button"
                      onClick={() => setQrTemplate('qr_only')}
                      style={{
                        padding: '2px 9px',
                        borderRadius: 4,
                        border: qrTemplate === 'qr_only' ? '1.5px solid #0f766e' : '1px solid #cbd5e1',
                        backgroundColor: qrTemplate === 'qr_only' ? '#ccfbf1' : '#ffffff',
                        color: qrTemplate === 'qr_only' ? '#0f766e' : '#64748b',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Mã QR To
                    </button>
                    <button
                      type="button"
                      onClick={() => setQrTemplate('compact2')}
                      style={{
                        padding: '2px 9px',
                        borderRadius: 4,
                        border: qrTemplate === 'compact2' ? '1.5px solid #0f766e' : '1px solid #cbd5e1',
                        backgroundColor: qrTemplate === 'compact2' ? '#ccfbf1' : '#ffffff',
                        color: qrTemplate === 'compact2' ? '#0f766e' : '#64748b',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Thẻ Đầy Đủ
                    </button>
                  </div>
                </div>

                {/* Khung ảnh QR lớn, nổi bật */}
                <div
                  style={{
                    width: 280,
                    height: 280,
                    margin: '0 auto',
                    backgroundColor: '#ffffff',
                    border: '1px solid #cbd5e1',
                    borderRadius: 8,
                    padding: 6,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {qrUrl ? (
                    <img
                      src={qrUrl}
                      alt={`VietQR Napas 247 - ${amount} VND`}
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'contain',
                      }}
                      onError={(e) => {
                        (e.target as HTMLElement).style.display = 'none';
                      }}
                    />
                  ) : null}
                </div>

                {/* Số tiền đậm bên dưới QR giống mẫu */}
                <div style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>
                  {currentPayAmount.toLocaleString('vi-VN')} VNĐ
                </div>

                {/* Trạng thái chờ & tải ảnh */}
                {countdown === 0 ? (
                  <div
                    style={{
                      marginTop: 6,
                      padding: '5px 10px',
                      borderRadius: 6,
                      backgroundColor: '#fffbeb',
                      border: '1px solid #fde68a',
                      color: '#b45309',
                      fontSize: 11.5,
                      fontWeight: 600,
                    }}
                  >
                    {isManualMode
                      ? 'Đã hết thời gian chờ 5 phút. Đơn chưa thanh toán sẽ tự động hủy & hoàn tồn kho — bấm "Xác Nhận Đã Nhận Tiền & In Bill" nếu khách vừa chuyển hoặc "Hủy đơn chờ".'
                      : 'Đã hết thời gian chờ 5 phút. Đơn chưa thanh toán sẽ tự động hủy & hoàn tồn kho — bấm "Kiểm tra tiền về" nếu khách vừa chuyển hoặc "Hủy đơn chờ".'}
                  </div>
                ) : (
                  <div
                    style={{
                      marginTop: 5,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 10,
                      flexWrap: 'wrap',
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, color: isManualMode ? '#1d4ed8' : '#0f766e', fontSize: 12, fontWeight: 600 }}>
                      {isManualMode ? <QrCode size={12} /> : <RefreshCw size={12} className="animate-spin text-teal-600" />}
                      <span>{isManualMode ? 'Đang đợi khách quét mã (xác nhận thủ công)...' : 'Đang đợi khách quét mã...'}</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => window.open(qrUrl, '_blank')}
                      style={{
                        padding: '2px 8px',
                        fontSize: 11,
                        borderRadius: 4,
                        border: '1px solid #cbd5e1',
                        backgroundColor: '#ffffff',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: '#475569',
                      }}
                    >
                      <Download size={11} /> Tải ảnh
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(qrUrl);
                        setCopiedLink(true);
                        setTimeout(() => setCopiedLink(false), 2000);
                      }}
                      style={{
                        padding: '2px 8px',
                        fontSize: 11,
                        borderRadius: 4,
                        border: copiedLink ? '1px solid #86efac' : '1px solid #cbd5e1',
                        backgroundColor: copiedLink ? '#f0fdf4' : '#ffffff',
                        cursor: 'pointer',
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        color: copiedLink ? '#15803d' : '#475569',
                      }}
                    >
                      {copiedLink ? <Check size={11} /> : <Copy size={11} />} {copiedLink ? 'Đã copy link' : 'Copy link'}
                    </button>
                  </div>
                )}
              </div>

              {/* Ghi chú ngắn gọn */}
              <div style={{ padding: '7px 14px', fontSize: 12, color: '#64748b', backgroundColor: '#ffffff' }}>
                {checkNotice && (
                  <div
                    style={{
                      marginBottom: 6,
                      padding: '6px 10px',
                      borderRadius: 6,
                      fontSize: 11.5,
                      fontWeight: 600,
                      backgroundColor: checkNotice.tone === 'error' ? '#fef2f2' : '#fffbeb',
                      border: `1px solid ${checkNotice.tone === 'error' ? '#fecaca' : '#fde68a'}`,
                      color: checkNotice.tone === 'error' ? '#b91c1c' : '#92400e',
                    }}
                  >
                    {checkNotice.text}
                  </div>
                )}
                {isManualMode
                  ? 'Kiểm tra tiền đã vào tài khoản ngân hàng trước khi bấm xác nhận.'
                  : 'Hệ thống tự động xác nhận khi nhận tiền qua SePay.'}
              </div>
            </div>
          )}
        </div>

        {/* Footer hành động căn lề phải chuẩn mẫu thiết kế */}
        {!isConfigLoading && !configError && !isSuccessPaid && (
          <div
            style={{
              padding: '10px 16px',
              backgroundColor: '#f8fafc',
              borderTop: '1px solid #e2e8f0',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: 8,
              flexWrap: 'wrap',
              flexShrink: 0,
            }}
          >
            {!isManualMode && (
              <button
                type="button"
                onClick={handleCheckPayment}
                disabled={isChecking || isSuccessPaid}
                style={{
                  padding: '7px 11px',
                  backgroundColor: '#ffffff',
                  color: '#0f766e',
                  border: '1px solid #0f766e',
                  fontWeight: 600,
                  fontSize: 12.5,
                  borderRadius: 6,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <RefreshCw size={13} className={isChecking ? 'animate-spin' : ''} />
                <span>{isChecking ? 'Đang đối soát...' : 'Kiểm tra tiền về'}</span>
              </button>
            )}
            {onCancelOrder && (
              <button
                type="button"
                onClick={onCancelOrder}
                style={{
                  padding: '7px 11px',
                  backgroundColor: '#fef2f2',
                  color: '#dc2626',
                  border: '1px solid #fecaca',
                  fontWeight: 600,
                  fontSize: 12.5,
                  borderRadius: 6,
                  cursor: 'pointer',
                }}
                title="Hủy đơn chờ chuyển khoản và hoàn tồn kho"
              >
                Hủy đơn chờ
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '7px 14px',
                backgroundColor: '#ffffff',
                color: '#334155',
                border: '1px solid #cbd5e1',
                fontWeight: 600,
                fontSize: 12.5,
                borderRadius: 6,
                cursor: 'pointer',
              }}
              title="Đóng tạm thời để bán đơn khác (giữ nguyên đơn chờ chuyển khoản)"
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => {
                if (hasTriggeredConfirmRef.current) return;
                hasTriggeredConfirmRef.current = true;
                onConfirmAndPrintRef.current();
              }}
              style={{
                padding: '7px 14px',
                backgroundColor: '#0f766e',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: 12.5,
                borderRadius: 6,
                border: 'none',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Check size={14} />
              <span>Xác Nhận Đã Nhận Tiền &amp; In Bill</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
