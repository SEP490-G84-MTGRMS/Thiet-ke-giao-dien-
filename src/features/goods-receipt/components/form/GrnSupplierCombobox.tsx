import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, FC } from 'react';
import { Check, ChevronDown, Plus, Search } from 'lucide-react';

export interface GrnSupplierOption {
  id: string;
  code: string;
  name: string;
  phone?: string;
}

interface GrnSupplierComboboxProps {
  suppliers: GrnSupplierOption[];
  selectedId: string;
  selectedName: string;
  readOnly?: boolean;
  onSelect: (supplier: GrnSupplierOption) => void;
  onOpenCreateSupplier?: () => void;
}

const triggerBase: CSSProperties = {
  width: '100%',
  height: 32,
  padding: '0 8px',
  borderRadius: 6,
  border: '1px solid #cbd5e1',
  fontSize: 12,
  boxSizing: 'border-box',
  outline: 'none',
  minWidth: 0,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 6,
  backgroundColor: '#ffffff',
  cursor: 'pointer',
  textAlign: 'left',
};

export const GrnSupplierCombobox: FC<GrnSupplierComboboxProps> = ({
  suppliers,
  selectedId,
  selectedName,
  readOnly = false,
  onSelect,
  onOpenCreateSupplier,
}) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return suppliers;
    return suppliers.filter((s) =>
      `${s.name} ${s.code} ${s.phone || ''}`.toLowerCase().includes(q)
    );
  }, [suppliers, query]);

  if (readOnly) {
    return (
      <div
        style={{
          ...triggerBase,
          backgroundColor: '#f8fafc',
          color: '#0f172a',
          fontWeight: 600,
          cursor: 'default',
        }}
        title={selectedName || undefined}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedName || '— Chưa chọn nhà cung cấp —'}
        </span>
      </div>
    );
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', width: '100%' }}>
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setQuery('');
        }}
        style={{
          ...triggerBase,
          color: selectedName ? '#0f172a' : '#64748b',
          fontWeight: selectedName ? 600 : 500,
          borderColor: open ? '#0066FF' : '#cbd5e1',
        }}
        title={selectedName || 'Tìm hoặc chọn nhà cung cấp'}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {selectedName || '— Tìm hoặc chọn nhà cung cấp —'}
        </span>
        <ChevronDown size={14} color="#64748b" style={{ flexShrink: 0 }} />
      </button>

      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            minWidth: 280,
            zIndex: 600,
            backgroundColor: '#ffffff',
            border: '1px solid #dbe9fe',
            borderRadius: 14,
            boxShadow: '0 14px 34px rgba(0, 30, 90, 0.14)',
            overflow: 'hidden',
          }}
        >
          <div style={{ padding: 8, borderBottom: '1px solid #edf2f9' }}>
            <div style={{ position: 'relative' }}>
              <Search
                size={13}
                color="#64748b"
                style={{
                  position: 'absolute',
                  left: 10,
                  top: '50%',
                  transform: 'translateY(-50%)',
                }}
              />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm tên, mã hoặc SĐT NCC..."
                autoFocus
                style={{
                  width: '100%',
                  height: 30,
                  paddingLeft: 30,
                  paddingRight: 10,
                  borderRadius: 6,
                  border: '1px solid #cbd5e1',
                  fontSize: 12,
                  outline: 'none',
                  boxSizing: 'border-box',
                }}
              />
            </div>
          </div>

          <div style={{ maxHeight: 200, overflowY: 'auto', padding: 4 }}>
            {filtered.length === 0 ? (
              <div style={{ padding: '12px 10px', textAlign: 'center', fontSize: 12, color: '#64748b' }}>
                Không tìm thấy nhà cung cấp
              </div>
            ) : (
              filtered.map((s) => {
                const active = s.id === selectedId;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelect(s);
                      setOpen(false);
                    }}
                    style={{
                      width: '100%',
                      padding: '7px 10px',
                      borderRadius: 8,
                      border: 'none',
                      backgroundColor: active ? '#f0f6ff' : 'transparent',
                      color: active ? '#0066FF' : '#0f172a',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 8,
                      cursor: 'pointer',
                      textAlign: 'left',
                      fontSize: 12,
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontWeight: active ? 700 : 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {s.name}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b' }}>
                        {s.code}{s.phone ? ` · ${s.phone}` : ''}
                      </div>
                    </div>
                    {active && <Check size={14} color="#0066FF" strokeWidth={2.3} style={{ flexShrink: 0 }} />}
                  </button>
                );
              })
            )}
          </div>

          {onOpenCreateSupplier && (
            <div style={{ padding: 6, borderTop: '1px solid #edf2f9', backgroundColor: '#f7faff' }}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  onOpenCreateSupplier();
                }}
                style={{
                  width: '100%',
                  height: 30,
                  borderRadius: 6,
                  border: '1px solid #dbe9fe',
                  backgroundColor: '#ffffff',
                  color: '#0066FF',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 5,
                }}
              >
                <Plus size={13} strokeWidth={2.2} />
                <span>Thêm nhà cung cấp mới</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
