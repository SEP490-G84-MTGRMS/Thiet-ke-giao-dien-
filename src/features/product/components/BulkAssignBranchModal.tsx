import { useEffect, useState } from 'react';
import type { FC } from 'react';
import { Store, X } from 'lucide-react';

export interface BulkBranchOption {
  id: string;
  code: string;
  name: string;
}

interface BulkAssignBranchModalProps {
  isOpen: boolean;
  selectedProductCount: number;
  branches: BulkBranchOption[];
  isSubmitting?: boolean;
  onClose: () => void;
  onConfirm: (branchIds: string[]) => void;
}

export const BulkAssignBranchModal: FC<BulkAssignBranchModalProps> = ({
  isOpen,
  selectedProductCount,
  branches,
  isSubmitting = false,
  onClose,
  onConfirm,
}) => {
  const [selectedBranchIds, setSelectedBranchIds] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedBranchIds([]);
  }, [isOpen]);

  if (!isOpen) return null;

  const allSelected = branches.length > 0 && selectedBranchIds.length === branches.length;

  const toggleBranch = (id: string) => {
    setSelectedBranchIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleAll = () => {
    if (allSelected) setSelectedBranchIds([]);
    else setSelectedBranchIds(branches.map((b) => b.id));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="bulk-assign-branch-title"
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
          maxWidth: 480,
          backgroundColor: '#FFFFFF',
          borderRadius: 10,
          border: '1px solid #EDF2F9',
          boxShadow: '0 20px 50px rgba(0, 30, 90, 0.18)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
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
              <Store size={18} color="#0066FF" />
            </div>
            <div>
              <h3
                id="bulk-assign-branch-title"
                style={{ margin: 0, fontSize: 15.5, fontWeight: 700, color: '#0f172a' }}
              >
                Gán sản phẩm theo chi nhánh
              </h3>
              <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                Áp dụng cho <strong style={{ color: '#0066FF' }}>{selectedProductCount}</strong> sản phẩm đã chọn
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

        {/* Body */}
        <div style={{ padding: '16px 22px', display: 'flex', flexDirection: 'column', gap: 10 }}>
          {branches.length > 0 && (
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 10,
                padding: '8px 12px',
                borderRadius: 12,
                backgroundColor: '#F8FAFC',
                border: '1px solid #E2E8F0',
                cursor: 'pointer',
                fontSize: 12.5,
                fontWeight: 700,
                color: '#334155',
              }}
            >
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleAll}
                style={{ width: 16, height: 16, accentColor: '#0066FF', cursor: 'pointer' }}
              />
              <span>Chọn tất cả chi nhánh ({branches.length})</span>
            </label>
          )}

          <div
            style={{
              maxHeight: 240,
              overflowY: 'auto',
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            {branches.length === 0 ? (
              <div style={{ padding: '20px 12px', textAlign: 'center', color: '#64748b', fontSize: 13 }}>
                Chưa có chi nhánh nào đang hoạt động.
              </div>
            ) : (
              branches.map((b) => {
                const checked = selectedBranchIds.includes(b.id);
                return (
                  <label
                    key={b.id}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: 10,
                      padding: '10px 12px',
                      borderRadius: 12,
                      backgroundColor: checked ? '#F0F6FF' : '#FFFFFF',
                      border: checked ? '1.5px solid #0066FF' : '1px solid #E5EDF8',
                      cursor: 'pointer',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleBranch(b.id)}
                      style={{ width: 16, height: 16, accentColor: '#0066FF', cursor: 'pointer' }}
                    />
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontSize: 13, fontWeight: 600, color: '#0f172a' }}>{b.name}</div>
                      {b.code && (
                        <div
                          style={{
                            fontSize: 11,
                            color: '#64748b',
                            fontFamily: "'JetBrains Mono', Consolas, monospace",
                          }}
                        >
                          {b.code}
                        </div>
                      )}
                    </div>
                  </label>
                );
              })
            )}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 22px 16px',
            borderTop: '1px solid #EDF2F9',
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
          }}
        >
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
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
            type="button"
            disabled={isSubmitting || selectedBranchIds.length === 0}
            onClick={() => onConfirm(selectedBranchIds)}
            style={{
              height: 36,
              padding: '0 20px',
              borderRadius: 6,
              border:
                selectedBranchIds.length > 0 ? '1px solid #0066FF' : '1px solid #CBD5E1',
              backgroundColor: selectedBranchIds.length > 0 ? '#0066FF' : '#E2E8F0',
              color: selectedBranchIds.length > 0 ? '#FFFFFF' : '#94A3B8',
              fontSize: 13,
              fontWeight: 600,
              cursor:
                isSubmitting || selectedBranchIds.length === 0 ? 'not-allowed' : 'pointer',
            }}
          >
            {isSubmitting ? 'Đang gán...' : `Xác nhận gán (${selectedBranchIds.length} CN)`}
          </button>
        </div>
      </div>
    </div>
  );
};
