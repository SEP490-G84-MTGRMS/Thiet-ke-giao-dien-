import type { FC } from 'react';
import { Search, RotateCcw, Filter, Calendar } from 'lucide-react';
import type { GrnFilterState } from '../types/grn.types';

export interface GrnFilterOption {
  id: string;
  label: string;
}

interface GrnFilterBarProps {
  filterInputs: GrnFilterState;
  suppliers: GrnFilterOption[];
  onFilterChange: <K extends keyof GrnFilterState>(key: K, value: GrnFilterState[K]) => void;
  onSearch: () => void;
  onReset: () => void;
}

export const GrnFilterBar: FC<GrnFilterBarProps> = ({
  filterInputs,
  suppliers,
  onFilterChange,
  onSearch,
  onReset,
}) => {
  return (
    <div className="so-list-filter">
      <div className="so-list-filter-row">
        <div style={{ position: 'relative', width: 280, minWidth: 220, flex: '1 1 260px' }}>
          <Search
            size={14}
            color="#94a3b8"
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }}
          />
          <input
            type="text"
            className="so-list-filter-input"
            value={filterInputs.keyword}
            onChange={(e) => onFilterChange('keyword', e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') onSearch();
            }}
            placeholder="Tìm theo Mã GRN, Nhà cung cấp, Lô, Người nhận..."
            style={{ width: '100%', paddingLeft: 32 }}
          />
        </div>

        <div className="so-list-filter-field">
          <label className="so-list-filter-label">Nhà cung cấp:</label>
          <select
            className="so-list-filter-select"
            value={filterInputs.supplierId}
            onChange={(e) => onFilterChange('supplierId', e.target.value)}
            style={{
              borderColor: filterInputs.supplierId !== 'ALL' ? '#0d9488' : undefined,
              color: filterInputs.supplierId !== 'ALL' ? '#0f766e' : undefined,
              backgroundColor: filterInputs.supplierId !== 'ALL' ? '#f0fdfa' : undefined,
              minWidth: 180,
            }}
          >
            <option value="ALL">Tất cả nhà cung cấp</option>
            {suppliers.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        <div className="so-list-filter-field">
          <label className="so-list-filter-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <Filter size={12} color="#64748b" />
            <span>Trạng thái:</span>
          </label>
          <select
            className="so-list-filter-select"
            value={filterInputs.status}
            onChange={(e) => onFilterChange('status', e.target.value)}
            style={{
              borderColor: filterInputs.status !== 'ALL' ? '#0d9488' : undefined,
              color: filterInputs.status !== 'ALL' ? '#0f766e' : undefined,
              backgroundColor: filterInputs.status !== 'ALL' ? '#f0fdfa' : undefined,
            }}
          >
            <option value="ALL">Tất cả trạng thái</option>
            <option value="DRAFT">Bản nháp</option>
            <option value="CONFIRMED">Đã nhập kho</option>
            <option value="CANCELED">Đã hủy</option>
          </select>
        </div>
      </div>

      <div className="so-list-filter-row so-list-filter-row--footer">
        <div className="so-list-filter-field">
          <Calendar size={13} color="#64748b" />
          <span className="so-list-filter-label">Từ ngày:</span>
          <input
            type="date"
            className="so-list-filter-input"
            value={filterInputs.dateFrom}
            onChange={(e) => onFilterChange('dateFrom', e.target.value)}
          />
        </div>

        <div className="so-list-filter-field">
          <span className="so-list-filter-label">Đến ngày:</span>
          <input
            type="date"
            className="so-list-filter-input"
            value={filterInputs.dateTo}
            onChange={(e) => onFilterChange('dateTo', e.target.value)}
          />
        </div>

        <div className="so-list-filter-actions" style={{ marginLeft: 'auto' }}>
          <button type="button" className="so-list-filter-search" onClick={onSearch}>
            <Search size={14} />
            <span>Tìm kiếm</span>
          </button>

          <button type="button" className="so-list-filter-reset" onClick={onReset}>
            <RotateCcw size={13} />
            <span>Đặt lại</span>
          </button>
        </div>
      </div>
    </div>
  );
};
