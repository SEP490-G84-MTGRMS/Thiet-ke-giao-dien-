import React from 'react';
import {
  Search,
  Plus,
  ClipboardCheck,
  MoreHorizontal,
  Download,
  RotateCw,
  Building2,
  Clock,
} from 'lucide-react';
import type { ActiveBranch } from '../../../hooks/useActiveBranch';

interface EmployeeListToolbarProps {
  searchTerm: string;
  onSearchTermChange: (value: string) => void;
  onSearchEnter: () => void;
  onClearSearch: () => void;
  activeBranch: ActiveBranch | null;
  statusFilter: 'all' | 'active' | 'inactive';
  onStatusFilterChange: (value: 'all' | 'active' | 'inactive') => void;
  onResetFilters: () => void;
  onCreateNew: () => void;
  onOpenApprovalModal: () => void;
  pendingRequestCount: number;
  showActionDropdown: boolean;
  onToggleActionDropdown: () => void;
  actionDropdownRef: React.RefObject<HTMLDivElement | null>;
  onExportExcel: () => void;
  onNavigateShiftConfig: () => void;
}

export const EmployeeListToolbar: React.FC<EmployeeListToolbarProps> = ({
  searchTerm,
  onSearchTermChange,
  onSearchEnter,
  onClearSearch,
  activeBranch,
  statusFilter,
  onStatusFilterChange,
  onResetFilters,
  onCreateNew,
  onOpenApprovalModal,
  pendingRequestCount,
  showActionDropdown,
  onToggleActionDropdown,
  actionDropdownRef,
  onExportExcel,
  onNavigateShiftConfig,
}) => {
  const hasActiveFilters = Boolean(searchTerm.trim()) || statusFilter !== 'all';

  return (
    <div
      style={{
        background: '#FFFFFF',
        borderRadius: 12,
        border: '1px solid #E2E8F0',
        padding: '12px 16px',
        marginBottom: 16,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 12,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', flex: 1 }}>
        {/* 1. Thanh tìm kiếm */}
        <div className="emp-search-box" style={{ width: 320, position: 'relative' }}>
          <span className="emp-search-icon">
            <Search size={16} />
          </span>
          <input
            type="text"
            placeholder="Tìm theo mã, tên, SĐT nhân viên..."
            value={searchTerm}
            onChange={(e) => onSearchTermChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                onSearchEnter();
              }
            }}
            style={{ paddingRight: searchTerm ? 36 : 16 }}
          />
          {searchTerm && (
            <button
              type="button"
              onClick={onClearSearch}
              style={{
                position: 'absolute',
                right: 12,
                top: '50%',
                transform: 'translateY(-50%)',
                background: 'none',
                border: 'none',
                color: '#94A3B8',
                cursor: 'pointer',
                padding: 2,
                fontSize: 18,
                lineHeight: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title="Xóa tìm kiếm"
            >
              &times;
            </button>
          )}
        </div>

        {/* 2. Hiển thị Chi nhánh đang áp dụng từ StoreOwnerLayout */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            height: 40,
            padding: '0 14px',
            borderRadius: 8,
            background: '#F0FDFA',
            border: '1px solid #99F6E4',
            color: '#0F766E',
            fontSize: 13,
            fontWeight: 500,
          }}
          title="Chi nhánh được đồng bộ trực tiếp từ bộ chọn chi nhánh của hệ thống ở thanh điều hướng trên cùng"
        >
          <Building2 size={16} color="#0F766E" />
          <span>
            Chi nhánh:{' '}
            <strong style={{ fontWeight: 600 }}>
              {activeBranch?.name || 'Tất cả chi nhánh'}
            </strong>
          </span>
        </div>

        {/* 3. Lọc Trạng thái (Dropdown) */}
        <div style={{ minWidth: 170 }}>
          <select
            className="emp-form-select"
            style={{ height: 40, padding: '0 12px', fontSize: 13, background: '#F8FAFC' }}
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value as 'all' | 'active' | 'inactive')}
          >
            <option value="all">Tất cả trạng thái</option>
            <option value="active">Đang làm việc</option>
            <option value="inactive">Đã nghỉ</option>
          </select>
        </div>

        {/* 4. Nút Đặt lại bộ lọc */}
        <button
          type="button"
          disabled={!hasActiveFilters}
          onClick={onResetFilters}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            height: 40,
            padding: '0 14px',
            fontSize: 13,
            fontWeight: 500,
            color: hasActiveFilters ? '#EF4444' : '#94A3B8',
            background: hasActiveFilters ? '#FEE2E2' : '#F8FAFC',
            border: `1px solid ${hasActiveFilters ? '#FECACA' : '#E2E8F0'}`,
            borderRadius: 8,
            cursor: hasActiveFilters ? 'pointer' : 'not-allowed',
            transition: 'all 0.15s ease',
          }}
          title="Xóa toàn bộ bộ lọc và từ khóa"
        >
          <RotateCw size={13} />
          <span>Đặt lại bộ lọc</span>
        </button>
      </div>

      {/* Actions */}
      <div className="emp-header-actions">
        <button type="button" className="emp-btn emp-btn-primary" onClick={onCreateNew}>
          <Plus size={16} />
          <span>Nhân viên</span>
        </button>

        <button
          type="button"
          className="emp-btn emp-btn-secondary emp-approval-btn"
          onClick={onOpenApprovalModal}
        >
          <ClipboardCheck size={16} />
          <span>Duyệt yêu cầu</span>
          {pendingRequestCount > 0 && (
            <span className="emp-pending-badge">{pendingRequestCount}</span>
          )}
        </button>

        {/* Dropdown Action Menu */}
        <div ref={actionDropdownRef} style={{ position: 'relative' }}>
          <button
            type="button"
            className="emp-btn emp-btn-secondary"
            style={{ width: 40, padding: 0, display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
            onClick={onToggleActionDropdown}
          >
            <MoreHorizontal size={18} />
          </button>

          {showActionDropdown && (
            <div
              style={{
                position: 'absolute',
                top: 46,
                right: 0,
                background: '#FFFFFF',
                borderRadius: 12,
                boxShadow: '0 8px 24px rgba(0,0,0,0.12)',
                border: '1px solid #E2E8F0',
                minWidth: 180,
                zIndex: 1000,
                overflow: 'hidden',
              }}
            >
              <button
                type="button"
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  textAlign: 'left',
                  background: 'transparent',
                  border: 'none',
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                }}
                onClick={onExportExcel}
              >
                <Download size={15} />
                <span>Xuất file Excel</span>
              </button>
              <button
                type="button"
                style={{
                  width: '100%',
                  padding: '10px 16px',
                  textAlign: 'left',
                  background: 'transparent',
                  border: 'none',
                  fontSize: 13,
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  borderTop: '1px solid #F1F5F9',
                }}
                onClick={onNavigateShiftConfig}
              >
                <Clock size={15} color="#0F766E" />
                <span>Cấu hình ca</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
