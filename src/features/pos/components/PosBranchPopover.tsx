import { useState, useRef, useEffect } from 'react';
import type { FC } from 'react';
import { MapPin, ChevronDown, Search, Check } from 'lucide-react';

interface BranchItem {
  id: string;
  name: string;
}

interface Props {
  branches: BranchItem[];
  selectedBranchId: string;
  activeBranchName: string;
  canSwitch: boolean;
  onSelectBranch: (branchId: string) => void;
}

export const PosBranchPopover: FC<Props> = ({
  branches,
  selectedBranchId,
  activeBranchName,
  canSwitch,
  onSelectBranch,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    setTimeout(() => inputRef.current?.focus(), 0);

    const handleClickOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setIsOpen(false);
        setQuery('');
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen]);

  if (!canSwitch || branches.length === 0) {
    return (
      <div className="pos-kv-footer-branch">
        <MapPin size={14} />
        <span>{activeBranchName}</span>
      </div>
    );
  }

  const trimmed = query.trim().toLowerCase();
  const filtered = trimmed
    ? branches.filter((b) => b.name.toLowerCase().includes(trimmed))
    : branches;

  return (
    <div className="pos-kv-branch-wrap" ref={wrapRef}>
      <button
        type="button"
        className={`pos-kv-branch-trigger ${isOpen ? 'active' : ''}`}
        onClick={() => setIsOpen((prev) => !prev)}
        title="Chọn chi nhánh bán hàng"
      >
        <MapPin size={14} />
        <span className="pos-kv-branch-trigger-label">{activeBranchName}</span>
        <ChevronDown size={14} style={{ transform: isOpen ? 'rotate(180deg)' : undefined, transition: 'transform 0.15s ease' }} />
      </button>

      {isOpen && (
        <div className="pos-kv-branch-popover" role="listbox" aria-label="Danh sách chi nhánh">
          <div className="pos-kv-branch-search">
            <Search size={13} className="pos-kv-branch-search-icon" />
            <input
              ref={inputRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm chi nhánh..."
              className="pos-kv-branch-search-input"
            />
          </div>

          <div className="pos-kv-branch-list">
            {filtered.length > 0 ? (
              filtered.map((b) => {
                const isSelected = b.id === selectedBranchId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    className={`pos-kv-branch-option ${isSelected ? 'selected' : ''}`}
                    onClick={() => {
                      onSelectBranch(b.id);
                      setIsOpen(false);
                      setQuery('');
                    }}
                  >
                    <span className="pos-kv-branch-option-name">{b.name}</span>
                    {isSelected && <Check size={14} />}
                  </button>
                );
              })
            ) : (
              <div className="pos-kv-branch-empty">Không tìm thấy chi nhánh</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
