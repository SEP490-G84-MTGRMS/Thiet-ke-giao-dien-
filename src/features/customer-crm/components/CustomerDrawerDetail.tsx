import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FC } from 'react';
import {
  X,
  Phone,
  Mail,
  MapPin,
  Calendar,
  QrCode,
  Edit2,
  History,
} from 'lucide-react';
import type { CustomerDto } from '../types/customer.types';
import { customerApi } from '../api/customerApi';
import { sanitizeCustomerText } from '../utils/customerValidation';

interface CustomerDrawerDetailProps {
  customer: CustomerDto | null;
  onClose: () => void;
  onOpenEdit: (customer: CustomerDto) => void;
  onOpenCollect?: (customer: CustomerDto) => void;
  onViewLedger?: (customer: CustomerDto) => void;
}

const formatCurrency = (val?: number): string => {
  if (typeof val !== 'number') return '0 đ';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(val);
};

export const CustomerDrawerDetail: FC<CustomerDrawerDetailProps> = ({
  customer,
  onClose,
  onOpenEdit,
  onOpenCollect,
  onViewLedger,
}) => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState<'info' | 'invoices' | 'payments'>('info');
  const [detailCustomer, setDetailCustomer] = useState<CustomerDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetailCustomer(null);
    if (!customer?.id) return () => { cancelled = true; };

    const needsDetail = !Array.isArray(customer.invoices) || !Array.isArray(customer.payments);
    if (!needsDetail) return () => { cancelled = true; };

    customerApi.getCustomerById(customer.id).then((fetched) => {
      if (!cancelled && fetched) {
        setDetailCustomer(fetched);
      }
    }).catch(() => {
      // Ignore detail fetch failure and keep summary fields
    });

    return () => {
      cancelled = true;
    };
  }, [
    customer?.id,
    customer?.currentDebtAR,
    customer?.fullName,
    customer?.email,
    customer?.address,
    customer?.membershipTier,
    customer?.invoices,
    customer?.payments,
  ]);

  if (!customer) return null;

  const resolvedCustomer: CustomerDto = detailCustomer && detailCustomer.id === customer.id
    ? { ...customer, ...detailCustomer }
    : customer;

  const safeFullName = sanitizeCustomerText(resolvedCustomer.fullName, 'Khách hàng');
  const safeAddress = sanitizeCustomerText(resolvedCustomer.address, 'Chưa cập nhật');
  const safeDebt = Math.max(0, Number(resolvedCustomer.currentDebtAR) || 0);
  const hasDebt = safeDebt > 0;

  return (
    <div className="customer-drawer-backdrop" onClick={onClose}>
      <div className="customer-drawer-panel" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="customer-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="customer-drawer-avatar">
              {safeFullName.slice(0, 2).toUpperCase()}
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main, #111827)' }}>
                  {safeFullName}
                </h3>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.8rem', color: '#64748b', fontFamily: 'var(--font-mono, monospace)' }}>
                {resolvedCustomer.phoneNumber}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="action-icon-btn"
            title="Đóng drawer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial Widget Cards */}
        <div style={{ padding: '20px 24px 12px', borderBottom: '1px solid #F1F5F9', background: '#FAFCFC' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '14px' }}>
            {/* Công nợ */}
            <div style={{ background: '#ffffff', padding: '14px', borderRadius: '8px', border: '1px solid #e5edf8' }}>
              <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Công nợ hiện tại</span>
              <p
                style={{
                  margin: '4px 0 0',
                  fontSize: '1.2rem',
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono, monospace)',
                  color: hasDebt ? '#D97706' : '#059669',
                }}
              >
                {formatCurrency(resolvedCustomer.currentDebtAR)}
              </p>
              <div style={{ marginTop: '8px' }}>
                {onViewLedger && (
                  <button
                    type="button"
                    onClick={() => onViewLedger(resolvedCustomer)}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 10px',
                      borderRadius: '8px',
                      border: '1px solid #0F766E',
                      background: '#F0FDFA',
                      color: '#0F766E',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <History className="w-3.5 h-3.5" />
                    <span>Xem sổ công nợ chi tiết</span>
                  </button>
                )}
              </div>
            </div>

            {/* Điểm tích lũy & Chi tiêu */}
            <div style={{ background: '#ffffff', padding: '14px', borderRadius: '8px', border: '1px solid #e5edf8', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
              <div>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Điểm thưởng Loyalty</span>
                <p
                  style={{
                    margin: '4px 0 0',
                    fontSize: '1.2rem',
                    fontWeight: 800,
                    fontFamily: 'var(--font-mono, monospace)',
                    color: 'var(--blue-primary, #0F766E)',
                  }}
                >
                  {resolvedCustomer.loyaltyPoints.toLocaleString('vi-VN')} điểm
                </p>
              </div>
              <div style={{ paddingTop: '8px', borderTop: '1px solid #F1F5F9', display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', color: '#64748b' }}>
                <span>Tổng chi:</span>
                <span style={{ fontWeight: 700, color: 'var(--text-main, #111827)' }}>
                  {formatCurrency(resolvedCustomer.totalSpending)}
                </span>
              </div>
            </div>
          </div>

          {/* Navigation Tabs */}
          <div className="customer-drawer-tabs" style={{ background: 'transparent', padding: 0 }}>
            <button
              onClick={() => setActiveTab('info')}
              className={`customer-drawer-tab-btn ${activeTab === 'info' ? 'active' : ''}`}
            >
              Thông tin liên hệ
            </button>
            <button
              onClick={() => setActiveTab('invoices')}
              className={`customer-drawer-tab-btn ${activeTab === 'invoices' ? 'active' : ''}`}
            >
              Lịch sử mua hàng ({resolvedCustomer.invoices?.length || 0})
            </button>
            <button
              onClick={() => setActiveTab('payments')}
              className={`customer-drawer-tab-btn ${activeTab === 'payments' ? 'active' : ''}`}
            >
              Lịch sử thu nợ ({resolvedCustomer.payments?.length || 0})
            </button>
          </div>
        </div>

        {/* Tab Content Body */}
        <div className="customer-drawer-body">
          {activeTab === 'info' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px', fontSize: '0.84rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Phone className="w-4 h-4" style={{ color: '#94a3b8' }} />
                <span style={{ color: '#64748b', width: '110px' }}>Số điện thoại:</span>
                <span style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 700, color: '#334155' }}>
                  {resolvedCustomer.phoneNumber}
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Mail className="w-4 h-4" style={{ color: '#94a3b8' }} />
                <span style={{ color: '#64748b', width: '110px' }}>Email:</span>
                <span style={{ color: '#334155' }}>{resolvedCustomer.email || 'Chưa cập nhật'}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
                <MapPin className="w-4 h-4" style={{ color: '#94a3b8', marginTop: '2px' }} />
                <span style={{ color: '#64748b', width: '110px' }}>Địa chỉ:</span>
                <span style={{ flex: 1, color: '#334155' }}>{safeAddress}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <Calendar className="w-4 h-4" style={{ color: '#94a3b8' }} />
                <span style={{ color: '#64748b', width: '110px' }}>Ngày tạo hồ sơ:</span>
                <span style={{ color: '#334155' }}>{new Date(resolvedCustomer.createdAt).toLocaleDateString('vi-VN')}</span>
              </div>
            </div>
          )}

          {activeTab === 'invoices' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {resolvedCustomer.invoices && resolvedCustomer.invoices.length > 0 ? (
                resolvedCustomer.invoices.map((inv) => (
                  <div
                    key={inv.id}
                    style={{
                      padding: '12px 14px',
                      background: '#F8FAFC',
                      borderRadius: '14px',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.84rem',
                    }}
                  >
                    <div>
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          navigate('/store-owner/invoices?search=' + encodeURIComponent(inv.id));
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          fontWeight: 700,
                          color: '#0F766E',
                          cursor: 'pointer',
                          textAlign: 'left',
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '4px',
                          fontSize: '0.84rem',
                        }}
                        className="hover:underline"
                        title="Bấm để xem chi tiết hóa đơn/đơn hàng trên trang Quản lý Hóa đơn"
                      >
                        {inv.id} ↗
                      </button>
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8' }}>{inv.date}</div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono, monospace)', color: 'var(--text-main, #111827)' }}>
                        {formatCurrency(inv.amount)}
                      </div>
                      <span
                        style={{
                          display: 'inline-block',
                          padding: '2px 8px',
                          borderRadius: '6px',
                          fontSize: '0.7rem',
                          fontWeight: 600,
                          background: '#FEF3C7',
                          color: '#B45309',
                        }}
                      >
                        Bán nợ
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8', fontSize: '0.84rem' }}>
                  Chưa có đơn hàng nào
                </div>
              )}
            </div>
          )}

          {activeTab === 'payments' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {resolvedCustomer.payments && resolvedCustomer.payments.length > 0 ? (
                resolvedCustomer.payments.map((p) => (
                  <div
                    key={p.id}
                    style={{
                      padding: '12px 14px',
                      background: '#F8FAFC',
                      borderRadius: '14px',
                      border: '1px solid #E2E8F0',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      fontSize: '0.84rem',
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 700, color: 'var(--text-main, #111827)' }}>{p.id}</div>
                      <div style={{ fontSize: '0.74rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <span>{p.date}</span>
                        <span>•</span>
                        <span>{p.staffName || 'Thu ngân'}</span>
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div style={{ fontWeight: 700, fontFamily: 'var(--font-mono, monospace)', color: '#059669' }}>
                        +{formatCurrency(p.amount)}
                      </div>
                      <span style={{ fontSize: '0.74rem', color: 'var(--blue-primary, #0F766E)', fontWeight: 600 }}>
                        {p.method}
                      </span>
                    </div>
                  </div>
                ))
              ) : (
                <div style={{ textAlign: 'center', padding: '32px 0', color: '#94a3b8', fontSize: '0.84rem' }}>
                  Chưa có giao dịch thu nợ nào
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="customer-drawer-footer">
          <button
            onClick={() => onOpenEdit(resolvedCustomer)}
            className="btn-secondary-pill"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            <Edit2 className="w-4 h-4" />
            <span>Chỉnh sửa hồ sơ</span>
          </button>

          {hasDebt && onOpenCollect && (
            <button
              onClick={() => onOpenCollect(resolvedCustomer)}
              className="btn-primary-pill"
              style={{ flex: 1, justifyContent: 'center' }}
            >
              <QrCode className="w-4 h-4" />
              <span>Thu nợ & VietQR</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
