import { useState } from 'react';
import type { FC } from 'react';
import type { SupplierSummary } from '../../types/supplier.types';
import { Copy, Check, Edit3 } from 'lucide-react';

interface Props {
  supplier: SupplierSummary;
  canEdit?: boolean;
  onLinkCustomer?: (supplierId: string, customerId: string) => void;
  onEditGeneral?: () => void;
  // Legacy optional props kept for backwards compatibility
  onEditBank?: () => void;
  onEditVat?: () => void;
  onEdit?: (tab?: 'basic' | 'terms' | 'bank') => void;
}

export const SupplierGeneralProfileTab: FC<Props> = ({
  supplier,
  canEdit = true,
  onEditGeneral,
  onEdit,
}) => {
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const handleCopy = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedField(label);
    setTimeout(() => setCopiedField(null), 2000);
  };

  const handleTriggerEditGeneral = () => {
    if (onEditGeneral) {
      onEditGeneral();
    } else if (onEdit) {
      onEdit('basic');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Card 1: Thông tin chung */}
      <div className="supplier-detail-card" data-testid="general-info-card">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 className="supplier-detail-card-title" data-testid="general-info-card-title" style={{ margin: 0 }}>
            Thông tin chung
          </h2>
          {canEdit && (onEditGeneral || onEdit) && (
            <button
              type="button"
              onClick={handleTriggerEditGeneral}
              className="admin-btn admin-btn-secondary"
              data-testid="btn-edit-general-info"
              style={{ height: 28, fontSize: 11.5, padding: '0 10px', gap: 4 }}
            >
              <Edit3 size={12} />
              <span>Sửa thông tin chung</span>
            </button>
          )}
        </div>

        <div className="supplier-contact-grid">
          {/* Số điện thoại */}
          <div className="supplier-contact-field">
            <span className="supplier-contact-label">Số điện thoại</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="supplier-contact-value" data-testid="field-phone" style={{ fontFamily: 'var(--font-mono)' }}>
                {supplier.phone || '—'}
              </span>
              {supplier.phone && (
                <button
                  type="button"
                  onClick={() => handleCopy(supplier.phone, 'SĐT')}
                  className="supplier-copy-btn"
                  data-testid="btn-copy-phone"
                  title="Sao chép số điện thoại"
                >
                  {copiedField === 'SĐT' ? <Check size={14} color="#00c853" /> : <Copy size={14} />}
                </button>
              )}
            </div>
          </div>

          {/* Email */}
          <div className="supplier-contact-field">
            <span className="supplier-contact-label">Email</span>
            <span className="supplier-contact-value" data-testid="field-email" style={{ fontFamily: 'var(--font-mono)' }}>
              {supplier.email || '—'}
            </span>
          </div>

          {/* Trạng thái (R2: Moved from header into General Info card) */}
          <div className="supplier-contact-field" data-testid="field-status-container">
            <span className="supplier-contact-label">Trạng thái</span>
            <div style={{ display: 'flex', alignItems: 'center' }}>
              <span
                data-testid="field-status-badge"
                className={`admin-badge ${supplier.status === 'Active' ? 'admin-badge-active' : 'admin-badge-inactive'}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  padding: '4px 10px',
                  fontSize: '12px',
                  fontWeight: 600,
                  borderRadius: 'var(--radius-pill, 9999px)',
                  backgroundColor: supplier.status === 'Active' ? '#e6f4ea' : '#fef2f2',
                  color: supplier.status === 'Active' ? '#008800' : '#dc2626',
                  border: `1px solid ${supplier.status === 'Active' ? '#008800' : '#fecaca'}`,
                }}
              >
                {supplier.status === 'Active' ? 'Đang hoạt động' : 'Ngưng hoạt động'}
              </span>
            </div>
          </div>

          {/* Mã số thuế */}
          <div className="supplier-contact-field">
            <span className="supplier-contact-label">Mã số thuế</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="supplier-contact-value" data-testid="field-tax-code" style={{ fontFamily: 'var(--font-mono)' }}>
                {supplier.taxCode || '—'}
              </span>
              {supplier.taxCode && (
                <button
                  type="button"
                  onClick={() => handleCopy(supplier.taxCode!, 'MST')}
                  className="supplier-copy-btn"
                  data-testid="btn-copy-tax-code"
                  title="Sao chép mã số thuế"
                >
                  {copiedField === 'MST' ? <Check size={14} color="#00c853" /> : <Copy size={14} />}
                </button>
              )}
            </div>
          </div>

          {/* Địa chỉ kho/cửa hàng (spans full width on desktop) */}
          <div className="supplier-contact-field supplier-contact-field--full">
            <span className="supplier-contact-label">Địa chỉ kho/cửa hàng</span>
            <span
              className="supplier-contact-value"
              data-testid="field-address"
              style={{ wordBreak: 'break-word', whiteSpace: 'normal', lineHeight: 1.5 }}
            >
              {supplier.address || '—'}
            </span>
          </div>

          {/* Ghi chú nhanh (spans full width on desktop) */}
          <div className="supplier-contact-field supplier-contact-field--full">
            <span className="supplier-contact-label">Ghi chú nhanh</span>
            <span
              className="supplier-contact-value"
              data-testid="field-note"
              style={{
                fontWeight: 400,
                color: supplier.note ? '#111827' : '#9ca3af',
                lineHeight: 1.5,
                wordBreak: 'break-word',
                whiteSpace: 'normal',
              }}
            >
              {supplier.note || '—'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
};
