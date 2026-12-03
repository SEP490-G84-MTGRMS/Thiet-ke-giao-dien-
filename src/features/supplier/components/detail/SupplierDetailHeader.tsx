import type { FC } from 'react';
import type { SupplierSummary } from '../../types/supplier.types';
import { ArrowLeft, Building2, Phone, Mail } from 'lucide-react';

interface Props {
  supplier: SupplierSummary;
  onBack: () => void;
  onEdit?: () => void;
}

export const SupplierDetailHeader: FC<Props> = ({ supplier, onBack }) => {
  return (
    <div className="supplier-detail-header-card" data-testid="supplier-detail-header">
      <div className="supplier-detail-header-main">
        {/* Left: Clean icon + Title + Code pill + Contact meta */}
        <div className="supplier-detail-profile-info" style={{ gap: 14 }}>
          <div className="supplier-detail-avatar" data-testid="supplier-detail-avatar">
            <Building2 size={20} color="var(--blue-primary)" />
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <h1 className="supplier-detail-title" data-testid="supplier-detail-title">
                {supplier.name}
              </h1>
              <span
                className="supplier-detail-code"
                data-testid="supplier-detail-code"
                style={{
                  fontSize: 12,
                  padding: '2px 8px',
                  borderRadius: 5,
                  backgroundColor: '#f0fdfa',
                  border: '1px solid #ccfbf1',
                  lineHeight: 1.4,
                }}
              >
                {supplier.code}
              </span>
            </div>

            {(supplier.phone || supplier.email) && (
              <div
                className="supplier-detail-meta"
                data-testid="supplier-detail-meta"
                style={{ marginTop: 4, gap: 12, fontSize: 12.5, color: '#64748b' }}
              >
                {supplier.phone && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: 'var(--font-mono)' }}>
                    <Phone size={12.5} color="#94a3b8" />
                    <span>{supplier.phone}</span>
                  </span>
                )}
                {supplier.phone && supplier.email && (
                  <span className="supplier-detail-dot">·</span>
                )}
                {supplier.email && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <Mail size={12.5} color="#94a3b8" />
                    <span>{supplier.email}</span>
                  </span>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Right: Back Button */}
        <div className="supplier-detail-actions">
          <button
            type="button"
            onClick={onBack}
            className="admin-btn admin-btn-secondary"
            title="Quay lại danh sách nhà cung cấp"
            data-testid="supplier-header-back-btn"
            style={{ height: 34, padding: '0 14px', fontSize: 12.5, gap: 6, borderRadius: 7 }}
          >
            <ArrowLeft size={15} />
            <span>Quay lại</span>
          </button>
        </div>
      </div>
    </div>
  );
};
