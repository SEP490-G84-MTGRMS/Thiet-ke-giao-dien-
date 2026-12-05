import React from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { useEmployeeList } from '../hooks/useEmployeeList';
import {
  EmployeeListToolbar,
  EmployeeListTable,
  EmployeeFormModal,
  EmployeeDetailModal,
  ImportEmployeeModal,
} from '../components/employee-list';
import { ApprovalRequestsModal } from '../components/approval-requests/ApprovalRequestsModal';
import { NotificationModal, ConfirmModal } from '../../../components/common';
import '../employee.css';

export const EmployeeListPage: React.FC = () => {
  const navigate = useNavigate();
  const state = useEmployeeList();

  return (
    <div className="emp-page-container">
      {/* ─── TITLE BAR ─── */}
      <div style={{ marginBottom: 16 }}>
        <h2 className="emp-header-title" style={{ margin: 0 }}>
          <span>Danh sách nhân viên</span>
        </h2>
      </div>

      {/* ─── TOP FILTER BAR ─── */}
      <EmployeeListToolbar
        searchTerm={state.searchTerm}
        onSearchTermChange={state.setSearchTerm}
        onSearchEnter={state.handleSearchEnter}
        onClearSearch={state.handleClearSearch}
        activeBranch={state.activeBranch}
        statusFilter={state.statusFilter}
        onStatusFilterChange={state.handleStatusFilterChange}
        onResetFilters={state.handleResetFilters}
        onCreateNew={state.handleCreateNew}
        onOpenApprovalModal={() => state.setShowApprovalModal(true)}
        pendingRequestCount={state.pendingRequestCount}
        showActionDropdown={state.showActionDropdown}
        onToggleActionDropdown={() => state.setShowActionDropdown(!state.showActionDropdown)}
        actionDropdownRef={state.actionDropdownRef}
        onExportExcel={state.handleExportExcel}
        onNavigateShiftConfig={() => {
          navigate('/store-owner/employees/shifts');
          state.setShowActionDropdown(false);
        }}
      />

      {/* Error Alert Banner if fetch fails */}
      {state.errorMessage && (
        <div
          style={{
            margin: '0 0 16px',
            padding: '12px 16px',
            backgroundColor: '#FEE2E2',
            border: '1px solid #FCA5A5',
            color: '#B91C1C',
            borderRadius: 8,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertTriangle size={18} />
            <span>{state.errorMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => state.fetchEmployees()}
            style={{
              background: '#FFFFFF',
              border: '1px solid #F87171',
              color: '#B91C1C',
              borderRadius: 6,
              padding: '4px 10px',
              fontSize: 12,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <RotateCw size={12} />
            Thử lại
          </button>
        </div>
      )}

      {/* ─── FULL-WIDTH TABLE CONTAINER ─── */}
      <EmployeeListTable
        employees={state.employees}
        isLoading={state.isLoading}
        selectedIds={state.selectedIds}
        onSelectAll={state.handleSelectAll}
        onToggleSelect={state.handleToggleSelect}
        onRowClick={(emp) => state.setSelectedDetailEmployee(emp)}
        onDeleteClick={(emp) => state.setEmployeeToDelete(emp)}
        page={state.page}
        pageSize={state.pageSize}
        totalItems={state.totalItems}
        onPageChange={(newPage) => state.setPage(newPage)}
        onPageSizeChange={(newSize) => {
          state.setPageSize(newSize);
          state.setPage(1);
        }}
      />

      {/* ─── MODALS ─── */}
      <EmployeeFormModal
        isOpen={state.showFormModal}
        onClose={() => {
          state.setShowFormModal(false);
          state.setEditingEmployee(null);
        }}
        employee={state.editingEmployee}
        onSave={state.handleSaveEmployee}
        branches={state.branches}
        existingEmployees={state.employees}
      />

      <EmployeeDetailModal
        isOpen={!!state.selectedDetailEmployee}
        onClose={() => state.setSelectedDetailEmployee(null)}
        employee={state.selectedDetailEmployee}
        onEdit={(emp) => {
          state.setSelectedDetailEmployee(null);
          state.handleEdit(emp);
        }}
        onToggleStatus={state.handleToggleEmployeeStatus}
        onDelete={(empId) => {
          const target =
            state.employees.find((e) => e.id === empId) || state.selectedDetailEmployee;
          if (target) {
            state.setEmployeeToDelete(target);
          }
        }}
      />

      <ApprovalRequestsModal
        isOpen={state.showApprovalModal}
        onClose={() => state.setShowApprovalModal(false)}
        branchId={
          state.activeBranch && state.activeBranch.id !== 'ALL'
            ? state.activeBranch.id
            : undefined
        }
        onSuccess={() => {
          state.fetchPendingApprovalCount();
          state.setNotification({
            isOpen: true,
            type: 'success',
            title: 'Đã xử lý yêu cầu',
            message: 'Trạng thái phiếu yêu cầu đã được cập nhật vào hệ thống.',
          });
        }}
      />

      <ImportEmployeeModal
        isOpen={state.showImportModal}
        onClose={() => state.setShowImportModal(false)}
        onImportSuccess={(count) => {
          state.fetchEmployees();
          state.setNotification({
            isOpen: true,
            type: 'success',
            title: 'Nhập dữ liệu thành công',
            message: `Đã nhập ${count} nhân viên và làm mới danh sách.`,
          });
        }}
      />

      <ConfirmModal
        isOpen={Boolean(state.employeeToDelete)}
        onClose={() => state.setEmployeeToDelete(null)}
        onConfirm={state.handleConfirmDeleteEmployee}
        title="Xác nhận xóa nhân viên"
        itemName={state.employeeToDelete?.fullName}
        itemCode={state.employeeToDelete?.employeeCode}
        message={
          <>
            <p style={{ margin: 0 }}>
              Bạn có chắc chắn muốn xóa nhân viên <b>"{state.employeeToDelete?.fullName}"</b> khỏi hệ thống? Thao tác này sẽ ẩn nhân viên khỏi danh sách làm việc.
            </p>
            <p style={{ margin: '10px 0 0', fontSize: 12.5, color: '#B45309', backgroundColor: '#FEF3C7', padding: '8px 12px', borderRadius: 6, lineHeight: 1.5 }}>
              ⚠️ <b>Lưu ý:</b> Nếu nhân viên đã phát sinh lịch làm việc hoặc phiếu lương, hệ thống sẽ <b>không xóa cứng</b> mà tự động chuyển trạng thái nhân viên sang <b>"Đã nghỉ" (Ngừng làm việc)</b> để bảo toàn lịch sử dữ liệu.
            </p>
          </>
        }
        isLoading={state.isDeleting}
        confirmText="Đồng ý xóa"
        cancelText="Hủy bỏ"
      />

      {state.notification && (
        <NotificationModal
          isOpen={state.notification.isOpen}
          onClose={() => state.setNotification(null)}
          type={state.notification.type}
          title={state.notification.title}
          message={state.notification.message}
          itemCode={state.notification.itemCode}
        />
      )}
    </div>
  );
};
