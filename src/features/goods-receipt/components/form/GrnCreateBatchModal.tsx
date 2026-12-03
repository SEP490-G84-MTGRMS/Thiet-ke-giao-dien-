import { useEffect, useState } from 'react';
import type { FC, FormEvent } from 'react';
import { Layers, X } from 'lucide-react';

interface GrnCreateBatchModalProps {
  isOpen: boolean;
  productCode: string;
  productName: string;
  existingCount: number;
  onClose: () => void;
  onSubmit: (batch: {
    batchCode: string;
    manufactureDate: string;
    expiryDate: string;
  }) => void;
}

const getTodayVn = (): string =>
  new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);

const suggestBatchCode = (productCode: string, existingCount: number): string => {
  const ymd = getTodayVn().replace(/-/g, '');
  const sku = (productCode || 'SKU').replace(/\s+/g, '').slice(0, 12).toUpperCase() || 'SKU';
  return existingCount > 0 ? `BAT-${sku}-${ymd}-${existingCount + 1}` : `BAT-${sku}-${ymd}`;
};

export const GrnCreateBatchModal: FC<GrnCreateBatchModalProps> = ({
  isOpen,
  productCode,
  productName,
  existingCount,
  onClose,
  onSubmit,
}) => {
  const [batchCode, setBatchCode] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setBatchCode(suggestBatchCode(productCode, existingCount));
    setExpiryDate('');
    setError(null);
  }, [isOpen, productCode, existingCount]);

  if (!isOpen) return null;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const code = batchCode.trim();
    if (!code) {
      setError('Vui lòng nhập mã lô.');
      return;
    }
    if (!expiryDate) {
      setError('Vui lòng chọn hạn sử dụng.');
      return;
    }

    setError(null);
    onSubmit({
      batchCode: code,
      manufactureDate: '',
      expiryDate,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="grn-create-batch-modal-title"
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1150,
        backgroundColor: 'rgba(15, 23, 42, 0.45)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 460,
          backgroundColor: '#FFFFFF',
          borderRadius: 10,
          border: '1px solid #EDF2F9',
          boxShadow: '0 20px 50px rgba(0, 30, 90, 0.18)',
          overflow: 'hidden',
        }}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '18px 22px 14px',
            borderBottom: '1px solid #EDF2F9',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div
              style={{
                width: 36,
                height: 36,
                borderRadius: 6,
                backgroundColor: '#F0F6FF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <Layers size={18} color="#0066FF" />
            </div>
            <div>
              <h3
                id="grn-create-batch-modal-title"
                style={{
                  margin: 0,
                  fontSize: 16,
                  fontWeight: 700,
                  color: '#0f172a',
                }}
              >
                Tạo lô mới
              </h3>
              <div
                style={{
                  fontSize: 12,
                  color: '#64748b',
                  marginTop: 2,
                }}
              >
                <span style={{ fontFamily: "'JetBrains Mono', Consolas, monospace", fontWeight: 600 }}>
                  {productCode}
                </span>{' '}
                — {productName}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng"
            style={{
              width: 32,
              height: 32,
              borderRadius: 6,
              border: '1px solid #E5EDF8',
              backgroundColor: '#F8FAFC',
              color: '#475569',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Body */}
        <form onSubmit={handleSubmit} style={{ padding: '18px 22px 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
              Mã lô <span style={{ color: '#FF3B30' }}>*</span>
            </label>
            <input
              type="text"
              value={batchCode}
              onChange={(e) => setBatchCode(e.target.value)}
              placeholder="VD: BAT-SKU-20261202"
              autoFocus
              style={{
                width: '100%',
                height: 38,
                padding: '0 12px',
                borderRadius: 10,
                border: '1px solid #CBD5E1',
                fontFamily: "'JetBrains Mono', Consolas, monospace",
                fontSize: 13,
                color: '#0f172a',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: '#334155' }}>
              Hạn sử dụng <span style={{ color: '#FF3B30' }}>*</span>
            </label>
            <input
              type="date"
              value={expiryDate}
              onChange={(e) => setExpiryDate(e.target.value)}
              style={{
                width: '100%',
                height: 38,
                padding: '0 10px',
                borderRadius: 10,
                border: '1px solid #CBD5E1',
                fontSize: 13,
                color: '#0f172a',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
          </div>

          {error && (
            <div
              role="alert"
              style={{
                padding: '8px 12px',
                borderRadius: 10,
                backgroundColor: '#FFF0F0',
                border: '1px solid #FFD6D6',
                color: '#FF3B30',
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {error}
            </div>
          )}

          {/* Modal Footer */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: 10,
              paddingTop: 6,
              borderTop: '1px solid #F1F5F9',
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                height: 36,
                padding: '0 18px',
                borderRadius: 6,
                border: '1px solid #CBD5E1',
                backgroundColor: '#FFFFFF',
                color: '#475569',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Hủy
            </button>
            <button
              type="submit"
              style={{
                height: 36,
                padding: '0 20px',
                borderRadius: 6,
                border: '1px solid #0066FF',
                backgroundColor: '#0066FF',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Tạo & thêm lô
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
