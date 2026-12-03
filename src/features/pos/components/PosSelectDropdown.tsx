import { useState, useRef, useEffect, useCallback } from 'react';
import type { FC, ReactNode, CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Check, Search, Plus } from 'lucide-react';

export interface PosSelectOption {
  value: string;
  label: string;
}

interface Props {
  value: string;
  options: PosSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  title?: string;
  ariaLabel?: string;
  variant?: 'underline' | 'pill' | 'box';
  minWidth?: number;
  width?: number | string;
  icon?: ReactNode;
  active?: boolean;
  searchable?: boolean;
  searchPlaceholder?: string;
  onAddNew?: (name: string) => void;
  addNewLabel?: string;
}

export const PosSelectDropdown: FC<Props> = ({
  value,
  options,
  onChange,
  placeholder = 'Chọn...',
  title,
  ariaLabel,
  variant = 'underline',
  minWidth = 140,
  width,
  icon,
  active = false,
  searchable = false,
  searchPlaceholder = 'Tìm kiếm...',
  onAddNew,
  addNewLabel = 'Thêm mới',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [menuStyle, setMenuStyle] = useState<CSSProperties | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const updateMenuPosition = useCallback(() => {
    const triggerEl = wrapRef.current;
    if (!triggerEl) return;
    const rect = triggerEl.getBoundingClientRect();
    const viewportW = window.innerWidth;
    const viewportH = window.innerHeight;
    const margin = 8;
    const gap = 4;
    const menuWidth = Math.max(minWidth, rect.width);
    const clampedLeft = Math.max(margin, Math.min(rect.left, viewportW - menuWidth - margin));
    const spaceBelow = viewportH - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const openUpward = spaceBelow < 180 && spaceAbove > spaceBelow;
    const availableHeight = Math.max(120, Math.min(260, (openUpward ? spaceAbove : spaceBelow) - gap));

    setMenuStyle({
      position: 'fixed',
      left: clampedLeft,
      top: openUpward ? 'auto' : rect.bottom + gap,
      bottom: openUpward ? viewportH - rect.top + gap : 'auto',
      minWidth: menuWidth,
      maxWidth: viewportW - margin * 2,
      maxHeight: availableHeight,
      zIndex: 10050,
    });
  }, [minWidth]);

  useEffect(() => {
    if (!isOpen) {
      setSearchTerm('');
      setMenuStyle(null);
      return;
    }
    updateMenuPosition();
    if (searchable) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        wrapRef.current &&
        !wrapRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };
    const handleReposition = () => updateMenuPosition();

    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    window.addEventListener('resize', handleReposition);
    window.addEventListener('scroll', handleReposition, true);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
      window.removeEventListener('resize', handleReposition);
      window.removeEventListener('scroll', handleReposition, true);
    };
  }, [isOpen, searchable, updateMenuPosition]);

  const selected = options.find((o) => o.value === value);
  const trimmedSearch = searchTerm.trim();
  const filteredOptions = searchable && trimmedSearch
    ? options.filter((o) => o.label.toLowerCase().includes(trimmedSearch.toLowerCase()))
    : options;
  const hasExactMatch = trimmedSearch
    ? options.some((o) => o.label.trim().toLowerCase() === trimmedSearch.toLowerCase())
    : false;

  const handleAddClick = () => {
    if (!onAddNew) return;
    if (trimmedSearch) {
      onAddNew(trimmedSearch);
      setIsOpen(false);
      setSearchTerm('');
    } else {
      searchInputRef.current?.focus();
    }
  };

  return (
    <div
      className={`pos-kv-select is-${variant} ${active ? 'is-active' : ''} ${isOpen ? 'is-open' : ''}`}
      ref={wrapRef}
      style={width !== undefined ? { width } : undefined}
    >
      <button
        type="button"
        className="pos-kv-select-trigger"
        onClick={() => setIsOpen((prev) => !prev)}
        title={title || selected?.label}
        aria-label={ariaLabel || title}
        aria-expanded={isOpen}
      >
        {icon && <span className="pos-kv-select-icon">{icon}</span>}
        <span className="pos-kv-select-label">{selected?.label || placeholder}</span>
        <ChevronDown size={13} className="pos-kv-select-caret" />
      </button>

      {isOpen &&
        menuStyle &&
        createPortal(
          <div
            ref={menuRef}
            className="pos-kv-dropdown-menu"
            role="listbox"
            style={menuStyle}
          >
            {(searchable || onAddNew) && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '6px 8px',
                  borderBottom: '1px solid #f1f5f9',
                  position: 'sticky',
                  top: 0,
                  background: '#ffffff',
                  zIndex: 1,
                }}
              >
                {searchable && (
                  <div
                    style={{
                      flex: 1,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                      height: 28,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: '1px solid #cbd5e1',
                      background: '#f8fafc',
                    }}
                  >
                    <Search size={12} color="#64748b" style={{ flexShrink: 0 }} />
                    <input
                      ref={searchInputRef}
                      type="text"
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && onAddNew && trimmedSearch && !hasExactMatch) {
                          e.preventDefault();
                          handleAddClick();
                        }
                      }}
                      placeholder={searchPlaceholder}
                      style={{
                        width: '100%',
                        border: 'none',
                        outline: 'none',
                        background: 'transparent',
                        fontSize: 12,
                        color: '#0f172a',
                      }}
                    />
                  </div>
                )}
                {onAddNew && (
                  <button
                    type="button"
                    onClick={handleAddClick}
                    title={trimmedSearch ? `${addNewLabel}: ${trimmedSearch}` : addNewLabel}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: 3,
                      height: 28,
                      padding: '0 8px',
                      borderRadius: 6,
                      border: '1px solid #0d7c66',
                      background: '#f0fdfa',
                      color: '#0d7c66',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      flexShrink: 0,
                    }}
                  >
                    <Plus size={12} />
                    <span>Thêm</span>
                  </button>
                )}
              </div>
            )}

            {filteredOptions.length > 0 ? (
              filteredOptions.map((opt) => {
                const isSelected = opt.value === value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`pos-kv-dropdown-option ${isSelected ? 'is-selected' : ''}`}
                    onClick={() => {
                      onChange(opt.value);
                      setIsOpen(false);
                    }}
                  >
                    <span className="pos-kv-dropdown-option-label">{opt.label}</span>
                    {isSelected && <Check size={13} className="pos-kv-dropdown-check" />}
                  </button>
                );
              })
            ) : (
              <div style={{ padding: '10px 12px', fontSize: 12, color: '#64748b', textAlign: 'center' }}>
                Không tìm thấy
              </div>
            )}
          </div>,
          document.body
        )}
    </div>
  );
};
