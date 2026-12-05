import React from 'react';
import { User, AlertTriangle, RotateCw, Trash2 } from 'lucide-react';
import type { Employee } from '../../../types';
import { TablePagination } from '../../../../../components/common';

interface EmployeeListTableProps {
  employees: Employee[];
  isLoading: boolean;
  selectedIds: string[];
  onSelectAll: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onToggleSelect: (id: string, e: React.MouseEvent) => void;
  onRowClick: (emp: Employee) => void;
  onDeleteClick: (emp: Employee) => void;
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (newPage: number) => void;
  onPageSizeChange: (newSize: number) => void;
}

const formatVND = (num?: number) => {
  if (num === undefined || num === null) return '0';
  return num.toLocaleString('vi-VN');
};

export const EmployeeListTable: React.FC<EmployeeListTableProps> = ({
  employees,
  isLoading,
  selectedIds,
  onSelectAll,
  onToggleSelect,
  onRowClick,
  onDeleteClick,
  page,
  pageSize,
  totalItems,
  onPageChange,
  onPageSizeChange,
}) => {
  return (
    <div className="emp-table-container" style={{ width: '100%' }}>
      <div className="emp-table-scroll supplier-table-scroll-container">
        <table className="emp-table" style={{ width: '100%', minWidth: 1100, tableLayout: 'fixed' }}>
          <colgroup>
            <col style={{ width: '3.5%' }} />
            <col style={{ width: '4.5%' }} />
            <col style={{ width: '9%' }} />
            <col style={{ width: '18%' }} />
            <col style={{ width: '22%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '11%' }} />
            <col style={{ width: '12%' }} />
            <col style={{ width: '8%' }} />
          </colgroup>
          <thead>
            <tr>
              <th style={{ textAlign: 'center' }}>
                <input
                  type="checkbox"
                  onChange={onSelectAll}
                  checked={employees.length > 0 && selectedIds.length === employees.length}
                  style={{ accentColor: '#0F766E' }}
                />
              </th>
              <th style={{ textAlign: 'center' }}></th>
              <th>Mã NV</th>
              <th>Tên nhân viên</th>
              <th>Chi nhánh</th>
              <th>Số điện thoại</th>
              <th className="align-right">Nợ và tạm ứng</th>
              <th>Trạng thái</th>
              <th style={{ textAlign: 'center' }}>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', padding: 48, color: '#64748B' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
                    <RotateCw className="emp-spin-icon" size={18} />
                    <span>Đang tải danh sách nhân viên từ máy chủ...</span>
                  </div>
                </td>
              </tr>
            ) : employees.length ? (
              employees.map((emp) => (
                <tr
                  key={emp.id}
                  onClick={() => onRowClick(emp)}
                  title="Nhấn để xem chi tiết nhân viên 360 độ"
                >
                  <td
                    style={{ textAlign: 'center' }}
                    onClick={(e) => onToggleSelect(emp.id, e)}
                  >
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(emp.id)}
                      onChange={() => {}}
                      style={{ accentColor: '#0F766E' }}
                    />
                  </td>
                  <td style={{ textAlign: 'center' }}>
                    <div className="emp-avatar-cell">
                      {emp.avatarUrl ? (
                        <img src={emp.avatarUrl} alt={emp.fullName} />
                      ) : (
                        <User size={18} color="#64748B" />
                      )}
                    </div>
                  </td>
                  <td style={{ fontWeight: 600, color: '#0F766E' }}>{emp.employeeCode}</td>
                  <td>
                    <div className="emp-name-badge">
                      <span>{emp.fullName}</span>
                      {emp.hasFaceId && (
                        <span
                          style={{
                            marginLeft: 6,
                            padding: '2px 6px',
                            borderRadius: 4,
                            fontSize: 10.5,
                            fontWeight: 600,
                            backgroundColor: '#ECFDF5',
                            color: '#059669',
                            border: '1px solid #A7F3D0',
                          }}
                          title="Đã kích hoạt chấm công AI FaceID"
                        >
                          FaceID
                        </span>
                      )}
                      {emp.hasWarning && (
                        <span className="emp-warning-icon" title="Có cảnh báo">
                          <AlertTriangle size={14} color="#F59E0B" />
                        </span>
                      )}
                    </div>
                  </td>
                  <td style={{ color: '#475569', fontSize: 13 }}>{emp.salaryBranchName || 'Chưa gán'}</td>
                  <td style={{ color: '#334155' }}>{emp.phone}</td>
                  <td className="align-right">
                    <span className={`emp-debt-value ${emp.debtAmount === 0 ? 'zero' : ''}`}>
                      {formatVND(emp.debtAmount)}
                    </span>
                  </td>
                  <td>
                    <span
                      className={`emp-status-pill ${emp.status === 'active' ? 'active' : 'inactive'}`}
                    >
                      {emp.status === 'active' ? 'Đang làm việc' : 'Đã nghỉ'}
                    </span>
                  </td>
                  <td
                    style={{ textAlign: 'center' }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      style={{
                        background: 'transparent',
                        border: 'none',
                        color: '#EF4444',
                        cursor: 'pointer',
                        padding: 4,
                        borderRadius: 4,
                      }}
                      title={`Xóa nhân viên ${emp.fullName}`}
                      onClick={() => onDeleteClick(emp)}
                    >
                      <Trash2 size={16} />
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={9} style={{ textAlign: 'center', color: '#94A3B8', padding: 48 }}>
                  <p style={{ margin: 0, fontWeight: 500, color: '#475569' }}>
                    Không tìm thấy nhân viên nào phù hợp với bộ lọc hiện tại
                  </p>
                  <p style={{ margin: '6px 0 0', fontSize: 13, color: '#94A3B8' }}>
                    Thử thay đổi từ khóa tìm kiếm hoặc đặt lại bộ lọc chi nhánh / trạng thái.
                  </p>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Enterprise Standard TablePagination */}
      <TablePagination
        currentPage={page}
        pageSize={pageSize}
        totalItems={totalItems}
        pageSizeOptions={[10, 20, 50]}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
        itemLabel="nhân viên"
        isLoading={isLoading}
      />
    </div>
  );
};
