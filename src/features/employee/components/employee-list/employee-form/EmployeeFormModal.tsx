import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type { Employee, Branch } from '../../../types';
import { CreateUserModal } from '../identity-account/CreateUserModal';
import { CreateAllowanceModal } from './CreateAllowanceModal';
import { useEmployeeForm } from './useEmployeeForm';
import { EmployeeBasicInfoSection } from './EmployeeBasicInfoSection';
import { EmployeeSalarySection } from './EmployeeSalarySection';

interface EmployeeFormModalProps {
  isOpen: boolean;
  onClose: () => void;
  employee?: Employee | null;
  onSave: (employee: Employee, isAddNew?: boolean, warning?: string) => void;
  branches: Branch[];
  existingEmployees?: Employee[];
}

export const EmployeeFormModal: React.FC<EmployeeFormModalProps> = ({
  isOpen,
  onClose,
  employee,
  onSave,
  branches,
  existingEmployees = [],
}) => {
  const form = useEmployeeForm({
    isOpen,
    onClose,
    employee,
    onSave,
    branches,
    existingEmployees,
  });

  if (!isOpen) return null;

  return (
    <>
      <div className="emp-modal-overlay">
        <div className="emp-modal-card">
          {/* Header */}
          <div className="emp-modal-header">
            <h3>{employee ? `Cập nhật nhân viên: ${employee.fullName}` : 'Thêm mới nhân viên'}</h3>
            <button
              type="button"
              className="emp-modal-close-btn"
              onClick={onClose}
              disabled={form.isSubmitting}
            >
              &times;
            </button>
          </div>

          {form.formError && (
            <div
              style={{
                margin: '12px 24px 0',
                padding: '10px 14px',
                backgroundColor: '#FEE2E2',
                border: '1px solid #FCA5A5',
                color: '#B91C1C',
                borderRadius: 6,
                fontSize: 13,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
              }}
            >
              <AlertTriangle size={16} />
              <span>{form.formError}</span>
            </div>
          )}

          {/* Tabs */}
          <div className="emp-modal-tabs">
            <button
              type="button"
              className={`emp-modal-tab-btn ${form.activeTab === 'info' ? 'active' : ''}`}
              onClick={() => form.setActiveTab('info')}
            >
              Thông tin
            </button>
            <button
              type="button"
              className={`emp-modal-tab-btn ${form.activeTab === 'salary' ? 'active' : ''}`}
              onClick={() => form.setActiveTab('salary')}
            >
              Thiết lập lương
            </button>
          </div>

          {/* Body */}
          <div className="emp-modal-body">
            {form.activeTab === 'info' && (
              <EmployeeBasicInfoSection form={form} employee={employee} branches={branches} />
            )}

            {form.activeTab === 'salary' && <EmployeeSalarySection form={form} />}
          </div>

          {/* Footer */}
          <div className="emp-modal-footer">
            <button
              type="button"
              className="emp-btn emp-btn-secondary"
              onClick={onClose}
              disabled={form.isSubmitting || form.isUploadingAvatar}
            >
              Bỏ qua
            </button>
            {!employee && (
              <button
                type="button"
                className="emp-btn emp-btn-outline-teal"
                onClick={() => form.handleSave(true)}
                disabled={form.isSubmitting || form.isUploadingAvatar}
              >
                {form.isSubmitting ? 'Đang lưu...' : 'Lưu & Thêm mới'}
              </button>
            )}
            <button
              type="button"
              className="emp-btn emp-btn-primary"
              onClick={() => form.handleSave(false)}
              disabled={form.isSubmitting || form.isUploadingAvatar}
            >
              {form.isSubmitting ? 'Đang lưu...' : 'Lưu thông tin'}
            </button>
          </div>
        </div>
      </div>

      {/* Sub-modals */}
      <CreateUserModal
        isOpen={form.showCreateUser}
        onClose={() => form.setShowCreateUser(false)}
        employeeId={employee?.id}
        employeeName={employee?.fullName || form.fullName}
        employeeCode={employee?.employeeCode}
        phone={form.phone}
        initialUsername={form.userName}
        branchName={branches.find((b) => b.id === form.workingBranchId)?.name}
        deferSave={true}
        onSuccess={form.handleCreateUserSuccess}
      />
      <CreateAllowanceModal
        isOpen={form.showCreateAllowance}
        onClose={() => form.setShowCreateAllowance(false)}
        existingAllowances={form.allowances}
        onSuccess={form.handleAddAllowanceSuccess}
      />
    </>
  );
};
