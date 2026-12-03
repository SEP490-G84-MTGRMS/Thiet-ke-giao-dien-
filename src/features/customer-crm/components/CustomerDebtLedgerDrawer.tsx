import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import type { FC } from 'react';
import {
  X,
  History,
  QrCode,
  ArrowUpRight,
  ArrowDownLeft,
  FileText,
  Building2,
  Receipt,
} from 'lucide-react';
import type { CustomerDto, CustomerDebtLedgerDto } from '../types/customer.types';
import { customerApi } from '../api/customerApi';
import { sanitizeCustomerText } from '../utils/customerValidation';

interface CustomerDebtLedgerDrawerProps {
  customer: CustomerDto | null;
  isOpen: boolean;
  onClose: () => void;
  onOpenCollect: (customer: CustomerDto) => void;
}

const formatCurrency = (val?: number): string => {
  if (typeof val !== 'number') return '0 đ';
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(val);
};

export const CustomerDebtLedgerDrawer: FC<CustomerDebtLedgerDrawerProps> = ({
  customer,
  isOpen,
  onClose,
  onOpenCollect,
}) => {
  const navigate = useNavigate();
  const [filterType, setFilterType] = useState<'ALL' | 'INCREASE' | 'DECREASE'>('ALL');

  const [ledgers, setLedgers] = useState<CustomerDebtLedgerDto[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!isOpen || !customer) {
      setLedgers([]);
      setIsLoading(false);
      return;
    }
    let isMounted = true;
    setIsLoading(true);
    customerApi
      .getCustomerDebtLedger(customer.id)
      .then((data) => {
        if (isMounted) setLedgers(data);
      })
      .catch(() => {
        if (isMounted) setLedgers([]);
      })
      .finally(() => {
        if (isMounted) setIsLoading(false);
      });
    return () => {
      isMounted = false;
    };
  }, [customer?.id, customer?.currentDebtAR, isOpen]);

  if (!isOpen || !customer) return null;

  const filteredLedgers = ledgers.filter((l) => {
    if (filterType === 'INCREASE') return l.transactionType === 'DEBT_INCREASE';
    if (filterType === 'DECREASE') return l.transactionType === 'DEBT_DECREASE';
    return true;
  });

  const summarySource = ledgers[0];
  const totalIncreased =
    typeof summarySource?.totalIncreased === 'number'
      ? summarySource.totalIncreased
      : ledgers
          .filter((l) => l.transactionType === 'DEBT_INCREASE')
          .reduce((sum, l) => sum + l.amount, 0);

  const totalDecreased =
    typeof summarySource?.totalDecreased === 'number'
      ? summarySource.totalDecreased
      : ledgers
          .filter((l) => l.transactionType === 'DEBT_DECREASE')
          .reduce((sum, l) => sum + l.amount, 0);

  const displayedCurrentBalance =
    typeof summarySource?.currentBalance === 'number'
      ? summarySource.currentBalance
      : customer.currentDebtAR;

  const totalLedgerCount =
    typeof summarySource?.totalCount === 'number'
      ? summarySource.totalCount
      : ledgers.length;

  const safeFullName = sanitizeCustomerText(customer.fullName, 'Khách hàng');
  const hasDebt = displayedCurrentBalance > 0;

  return (
    <div className="customer-drawer-backdrop" onClick={onClose}>
      <div className="customer-drawer-panel" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '620px' }}>
        {/* Header */}
        <div className="customer-drawer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '46px',
                height: '46px',
                borderRadius: '14px',
                background: 'linear-gradient(135deg, #0F766E, #115E59)',
                color: '#ffffff',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                boxShadow: '0 4px 12px rgba(15, 118, 110, 0.25)',
              }}
            >
              <History className="w-6 h-6" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-main, #111827)' }}>
                  Sổ Biến Động Công Nợ
                </h3>
              </div>
              <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                Khách hàng: <strong>{safeFullName}</strong> ({customer.phoneNumber})
              </p>
            </div>
          </div>
          <button onClick={onClose} className="action-icon-btn" title="Đóng sổ nợ">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Financial KPI Summary Bar */}
        <div style={{ padding: '16px 24px', background: '#FAFCFC', borderBottom: '1px solid #E2E8F0' }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '10px' }}>
            {/* Dư nợ hiện tại */}
            <div
              style={{
                background: '#ffffff',
                padding: '12px 14px',
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>DƯ NỢ HIỆN TẠI</div>
              <div
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono, monospace)',
                  color: hasDebt ? '#D97706' : '#059669',
                  marginTop: '4px',
                }}
              >
                {formatCurrency(displayedCurrentBalance)}
              </div>
            </div>

            {/* Tổng phát sinh tăng */}
            <div
              style={{
                background: '#ffffff',
                padding: '12px 14px',
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>TỔNG MUA NỢ (+)</div>
              <div
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono, monospace)',
                  color: '#DC2626',
                  marginTop: '4px',
                }}
              >
                +{formatCurrency(totalIncreased)}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '2px' }}>
                Từ đơn bán lẻ POS
              </div>
            </div>

            {/* Tổng phát sinh giảm */}
            <div
              style={{
                background: '#ffffff',
                padding: '12px 14px',
                borderRadius: '12px',
                border: '1px solid #E2E8F0',
                boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
              }}
            >
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ĐÃ THANH TOÁN (-)</div>
              <div
                style={{
                  fontSize: '1.05rem',
                  fontWeight: 800,
                  fontFamily: 'var(--font-mono, monospace)',
                  color: '#059669',
                  marginTop: '4px',
                }}
              >
                -{formatCurrency(totalDecreased)}
              </div>
              <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '2px' }}>
                Tiền mặt &amp; VietQR
              </div>
            </div>
          </div>

          {/* Các đơn đã phát sinh bán nợ */}
          {customer.invoices && customer.invoices.length > 0 && (
            <div style={{ marginTop: '12px', padding: '10px 12px', background: '#F0FDFA', borderRadius: '10px', border: '1px solid #99F6E4' }}>
              <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#0F766E', marginBottom: '6px' }}>
                CÁC ĐƠN BÁN NỢ GẦN ĐÂY:
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {customer.invoices.map((inv) => (
                    <span
                      key={inv.id}
                      className="badge badge-teal"
                      style={{ fontSize: '0.74rem', padding: '3px 8px' }}
                    >
                      {inv.id}: {formatCurrency(inv.amount)} (Bán nợ)
                    </span>
                  ))}
              </div>
            </div>
          )}

          {/* Filter Segmented Control */}
          <div style={{ display: 'flex', gap: '8px', marginTop: '14px' }}>
            <button
              type="button"
              onClick={() => setFilterType('ALL')}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'ALL' ? '#0F766E' : '#E2E8F0',
                color: filterType === 'ALL' ? '#ffffff' : '#475569',
                transition: 'all 0.15s ease',
              }}
            >
              Tất cả ({totalLedgerCount})
            </button>
            <button
              type="button"
              onClick={() => setFilterType('INCREASE')}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'INCREASE' ? '#DC2626' : '#E2E8F0',
                color: filterType === 'INCREASE' ? '#ffffff' : '#475569',
                transition: 'all 0.15s ease',
              }}
            >
              Phát sinh nợ (+)
            </button>
            <button
              type="button"
              onClick={() => setFilterType('DECREASE')}
              style={{
                padding: '6px 14px',
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 600,
                border: 'none',
                cursor: 'pointer',
                background: filterType === 'DECREASE' ? '#059669' : '#E2E8F0',
                color: filterType === 'DECREASE' ? '#ffffff' : '#475569',
                transition: 'all 0.15s ease',
              }}
            >
              Thanh toán nợ (-)
            </button>
          </div>
        </div>

        {/* Timeline / Ledger Items Body */}
        <div className="customer-drawer-body" style={{ padding: '20px 24px', flex: 1, overflowY: 'auto' }}>
          {isLoading ? (
            <div style={{ textAlign: 'center', padding: '48px 0', color: '#64748b' }}>
              <div style={{ fontSize: '0.9rem', fontWeight: 600 }}>
                Đang tải lịch sử biến động công nợ...
              </div>
            </div>
          ) : filteredLedgers.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '48px 0', color: '#94a3b8' }}>
              <Receipt className="w-12 h-12" style={{ margin: '0 auto 12px', opacity: 0.4 }} />
              <div style={{ fontSize: '0.95rem', fontWeight: 600, color: '#64748b' }}>
                Không có giao dịch công nợ nào
              </div>
              <p style={{ fontSize: '0.8rem', margin: '4px 0 0' }}>
                Khách hàng chưa có lịch sử mua nợ hoặc chưa thanh toán nợ theo bộ lọc đã chọn.
              </p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {filteredLedgers.map((item) => {
                const isIncrease = item.transactionType === 'DEBT_INCREASE';
                const isReturnOffset =
                  item.entryType === 'GoodsReturnOffset' ||
                  item.entryType === 'RETURN_OFFSET';
                const hasBalanceTrail =
                  typeof item.balanceBefore === 'number' ||
                  typeof item.balanceAfter === 'number';

                return (
                  <div
                    key={item.id}
                    style={{
                      padding: '14px 16px',
                      background: '#ffffff',
                      borderRadius: '14px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 1px 3px rgba(0,0,0,0.02)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '8px',
                    }}
                  >
                    {/* Top Row: Type badge, Date, Amount */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        {isIncrease ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: '#FEE2E2',
                              color: '#DC2626',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                            }}
                          >
                            <ArrowUpRight className="w-3.5 h-3.5" /> Ghi nợ (Mua hàng)
                          </span>
                        ) : isReturnOffset ? (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: '#EEF2FF',
                              color: '#4338CA',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                            }}
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" /> Trả hàng trừ nợ
                          </span>
                        ) : (
                          <span
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              padding: '3px 8px',
                              borderRadius: '6px',
                              background: '#ECFDF5',
                              color: '#059669',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                            }}
                          >
                            <ArrowDownLeft className="w-3.5 h-3.5" /> Thu nợ
                          </span>
                        )}

                        {item.paymentMethod && (
                          <span
                            style={{
                              padding: '2px 8px',
                              borderRadius: '6px',
                              background: '#F1F5F9',
                              color: '#475569',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                            }}
                          >
                            {item.paymentMethod === 'VietQR' ? '💳 VietQR' : '💵 Tiền mặt'}
                          </span>
                        )}
                      </div>

                      {/* Số tiền phát sinh */}
                      <div
                        style={{
                          fontSize: '1rem',
                          fontWeight: 800,
                          fontFamily: 'var(--font-mono, monospace)',
                          color: isIncrease ? '#DC2626' : '#059669',
                        }}
                      >
                        {isIncrease ? '+' : '-'}
                        {formatCurrency(item.amount)}
                      </div>
                    </div>

                    {/* Middle Row: Note & Balance Trail */}
                    <div style={{ fontSize: '0.82rem', color: '#334155', fontWeight: 500 }}>
                      {item.note || (isIncrease ? 'Đơn hàng mua nợ tại POS' : isReturnOffset ? 'Trả hàng trừ công nợ' : 'Khách trả nợ')}
                    </div>

                    {hasBalanceTrail && (
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '6px 10px',
                          background: '#F8FAFC',
                          borderRadius: '8px',
                          border: '1px solid #E2E8F0',
                          fontSize: '0.74rem',
                          color: '#475569',
                        }}
                      >
                        <span style={{ fontWeight: 600 }}>Số dư trước → Số dư sau:</span>
                        <span style={{ fontFamily: 'var(--font-mono, monospace)', fontWeight: 700, color: '#0F172A' }}>
                          {formatCurrency(item.balanceBefore)} → {formatCurrency(item.balanceAfter)}
                        </span>
                      </div>
                    )}

                    {/* Bottom Row: Doc links & Balance after */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        borderTop: '1px dashed #F1F5F9',
                        paddingTop: '8px',
                        fontSize: '0.74rem',
                        color: '#64748b',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        {item.referenceDocId && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              navigate('/store-owner/invoices?search=' + encodeURIComponent(item.referenceDocId || ''));
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              color: '#2563EB',
                              background: '#EFF6FF',
                              border: '1px solid #DBEAFE',
                              padding: '2px 8px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              fontSize: '0.75rem',
                            }}
                            title="Bấm để xem chi tiết hóa đơn/đơn hàng trên trang Quản lý Hóa đơn"
                          >
                            <FileText className="w-3 h-3 text-blue-500" />
                            <span>Đơn: {item.referenceDocId} ↗</span>
                          </button>
                        )}
                        {item.cashTransactionCode && (
                          <button
                            type="button"
                            onClick={() => {
                              onClose();
                              navigate('/store-owner/cashbook?search=' + encodeURIComponent(item.cashTransactionCode || ''));
                            }}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              color: '#0F766E',
                              background: '#F0FDFA',
                              border: '1px solid #CCFBF1',
                              padding: '2px 8px',
                              borderRadius: '6px',
                              fontWeight: 700,
                              cursor: 'pointer',
                              fontSize: '0.75rem',
                            }}
                            title="Bấm để truy vết đối soát giao dịch dòng tiền trong Sổ quỹ"
                          >
                            <Building2 className="w-3 h-3" />
                            <span>Sổ quỹ: {item.cashTransactionCode} ↗</span>
                          </button>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ color: '#94a3b8' }}>
                          {new Date(item.createdAt).toLocaleDateString('vi-VN')} {new Date(item.createdAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="customer-drawer-footer" style={{ borderTop: '1px solid #E2E8F0', padding: '16px 24px', background: '#FAFCFC' }}>
          <button
            type="button"
            onClick={onClose}
            className="btn-secondary-pill"
            style={{ flex: 1, justifyContent: 'center' }}
          >
            Đóng sổ nợ
          </button>

          {hasDebt && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCollect(customer);
              }}
              className="btn-primary-pill"
              style={{ flex: 1, justifyContent: 'center', gap: '6px' }}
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
