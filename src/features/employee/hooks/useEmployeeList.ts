import React, { useState, useEffect, useCallback, useRef } from 'react';
import type { Employee, Branch, EmployeeStatus } from '../types';
import { employeeApi } from '../api/employeeApi';
import { scheduleApprovalApi } from '../api/scheduleApprovalApi';
import { matchesAnyVietnameseSearch } from '../lib/vietnamTime';
import { exportEmployeesToExcel } from '../lib/employeeExcelExporter';
import { useActiveBranch } from './useActiveBranch';

export interface EmployeeNotificationState {
  isOpen: boolean;
  type?: 'success' | 'error' | 'warning' | 'info';
  title: string;
  message: string | React.ReactNode;
  itemCode?: string;
}

export function useEmployeeList() {
  // State data
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [pendingRequestCount, setPendingRequestCount] = useState<number>(0);
  const [totalItems, setTotalItems] = useState<number>(0);
  const [page, setPage] = useState<number>(1);
  const [pageSize, setPageSize] = useState<number>(10);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Modals confirmation & notification
  const [employeeToDelete, setEmployeeToDelete] = useState<Employee | null>(null);
  const [isDeleting, setIsDeleting] = useState<boolean>(false);
  const [notification, setNotification] = useState<EmployeeNotificationState | null>(null);

  // Search input & Debounced filters
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const activeBranch = useActiveBranch(() => setPage(1));

  // Debounce search input
  const [debouncedKeyword, setDebouncedKeyword] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedKeyword(searchTerm);
      setPage(1);
    }, 350);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  // Load branches
  useEffect(() => {
    let isMounted = true;
    employeeApi.getBranches().then((bList) => {
      if (isMounted && bList && bList.length > 0) {
        setBranches(bList);
      }
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch employees
  const fetchEmployees = useCallback(async () => {
    try {
      setIsLoading(true);
      setErrorMessage(null);

      // Chi nhánh được lấy từ StoreOwnerLayout (activeBranch)
      const currentBranchId =
        activeBranch && activeBranch.id && activeBranch.id !== 'ALL'
          ? activeBranch.id
          : undefined;

      const trimmedKeyword = debouncedKeyword.trim();
      const res = await employeeApi.getEmployeesPaged({
        branchId: currentBranchId,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        page: trimmedKeyword ? 1 : page,
        pageSize: trimmedKeyword ? 1000 : pageSize,
      });

      const filteredItems = trimmedKeyword
        ? res.items.filter((emp) =>
            matchesAnyVietnameseSearch(
              [emp.fullName, emp.employeeCode, emp.phone, emp.citizenId, emp.email],
              trimmedKeyword
            )
          )
        : res.items;

      // Thứ tự Active trước / CreatedAt giảm dần đã được sắp xếp từ SQL (EmployeeRepository.GetPagedListAsync)
      if (trimmedKeyword) {
        const startIdx = (page - 1) * pageSize;
        setEmployees(filteredItems.slice(startIdx, startIdx + pageSize));
        setTotalItems(filteredItems.length);
      } else {
        setEmployees(filteredItems);
        setTotalItems(res.totalItems);
      }
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Không thể tải danh sách nhân viên.';
      setErrorMessage(msg);
    } finally {
      setIsLoading(false);
    }
  }, [debouncedKeyword, activeBranch, statusFilter, page, pageSize]);

  useEffect(() => {
    fetchEmployees();
  }, [fetchEmployees]);

  // Modals state
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [selectedDetailEmployee, setSelectedDetailEmployee] = useState<Employee | null>(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [showActionDropdown, setShowActionDropdown] = useState(false);
  const actionDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (actionDropdownRef.current && !actionDropdownRef.current.contains(event.target as Node)) {
        setShowActionDropdown(false);
      }
    };
    if (showActionDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showActionDropdown]);

  // Selection
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const handleSelectAll = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.checked) {
      setSelectedIds(employees.map((item) => item.id));
    } else {
      setSelectedIds([]);
    }
  };

  const handleToggleSelect = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((item) => item !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  // Actions
  const handleCreateNew = () => {
    setEditingEmployee(null);
    setShowFormModal(true);
  };

  const handleEdit = async (emp: Employee) => {
    setEditingEmployee(emp);
    setShowFormModal(true);
    try {
      const fullDetail = await employeeApi.getEmployeeById(emp.id);
      setEditingEmployee(fullDetail);
    } catch (err) {
      console.warn('Lỗi khi tải thông tin chi tiết nhân viên để sửa:', err);
    }
  };

  const handleSaveEmployee = (savedEmp: Employee, isAddNew: boolean = false, warning?: string) => {
    fetchEmployees();

    if (selectedDetailEmployee?.id === savedEmp.id) {
      setSelectedDetailEmployee(savedEmp);
    }

    if (!isAddNew) {
      setShowFormModal(false);
      setEditingEmployee(null);
    }

    if (warning) {
      setNotification({
        isOpen: true,
        type: 'warning',
        title: 'Đã lưu nhân viên nhưng chưa cấp được tài khoản',
        message: `Hồ sơ nhân viên "${savedEmp.fullName}" đã được lưu vào hệ thống, nhưng tự động cấp tài khoản đăng nhập thất bại: ${warning} Vui lòng mở chi tiết nhân viên để cấp lại tài khoản.`,
        itemCode: savedEmp.employeeCode,
      });
      return;
    }

    if (!isAddNew) {
      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Cập nhật nhân viên thành công',
        message: `Thông tin nhân viên "${savedEmp.fullName}" đã được cập nhật thành công vào hệ thống.`,
        itemCode: savedEmp.employeeCode,
      });
    } else {
      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Thêm mới nhân viên thành công',
        message: `Hồ sơ nhân viên "${savedEmp.fullName}" đã được tạo mới thành công.`,
        itemCode: savedEmp.employeeCode,
      });
    }
  };

  const handleToggleEmployeeStatus = async (employeeId: string) => {
    const currentEmp = employees.find((e) => e.id === employeeId) || selectedDetailEmployee;
    if (!currentEmp) return;
    const newStatus: EmployeeStatus = currentEmp.status === 'active' ? 'inactive' : 'active';
    try {
      await employeeApi.updateEmployeeStatus(employeeId, newStatus);
      setEmployees((prev) =>
        prev.map((e) => (e.id === employeeId ? { ...e, status: newStatus } : e))
      );
      if (selectedDetailEmployee?.id === employeeId) {
        setSelectedDetailEmployee({ ...selectedDetailEmployee, status: newStatus });
      }
      const lockAccountNote = currentEmp.userId
        ? newStatus === 'inactive'
          ? ' Tài khoản đăng nhập liên kết đã bị khóa.'
          : ' Tài khoản đăng nhập liên kết đã được mở khóa.'
        : '';
      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Cập nhật trạng thái thành công',
        message: `Trạng thái của nhân viên "${currentEmp.fullName}" đã chuyển sang ${newStatus === 'active' ? 'Đang làm việc' : 'Tạm dừng hoạt động'}.${lockAccountNote}`,
        itemCode: currentEmp.employeeCode,
      });
    } catch (err: any) {
      setNotification({
        isOpen: true,
        type: 'error',
        title: 'Cập nhật trạng thái thất bại',
        message: err?.response?.data?.message || err?.message || 'Cập nhật trạng thái nhân viên thất bại.',
      });
    }
  };

  const handleConfirmDeleteEmployee = async () => {
    if (!employeeToDelete) return;
    setIsDeleting(true);
    const target = employeeToDelete;
    try {
      const result = await employeeApi.deleteEmployee(target.id);
      setEmployeeToDelete(null);

      if (result.action === 'deactivated') {
        setEmployees((prev) =>
          prev.map((e) => (e.id === target.id ? { ...e, status: 'inactive' } : e))
        );
        if (selectedDetailEmployee?.id === target.id) {
          setSelectedDetailEmployee({ ...selectedDetailEmployee, status: 'inactive' });
        }
        await fetchEmployees();
        setNotification({
          isOpen: true,
          type: 'warning',
          title: 'Đã chuyển sang trạng thái Đã nghỉ',
          message:
            result.message ||
            `Nhân viên "${target.fullName}" đã có dữ liệu lịch làm việc hoặc phiếu lương nên hệ thống không xóa cứng, mà đã chuyển sang trạng thái "Đã nghỉ" (Ngừng làm việc).`,
          itemCode: target.employeeCode,
        });
      } else {
        setEmployees((prev) => prev.filter((e) => e.id !== target.id));
        setTotalItems((prev) => Math.max(0, prev - 1));
        setSelectedIds((prev) => prev.filter((id) => id !== target.id));
        if (selectedDetailEmployee?.id === target.id) {
          setSelectedDetailEmployee(null);
        }
        await fetchEmployees();
        setNotification({
          isOpen: true,
          type: 'success',
          title: 'Xóa nhân viên thành công',
          message: `Đã xóa nhân viên "${target.fullName}" khỏi hệ thống thành công.`,
          itemCode: target.employeeCode,
        });
      }
    } catch (err: any) {
      const errCode = err?.response?.data?.errorCode;
      if (errCode === 'EMPLOYEE_HAS_WORK_HISTORY') {
        setEmployeeToDelete(null);
        setEmployees((prev) =>
          prev.map((e) => (e.id === target.id ? { ...e, status: 'inactive' } : e))
        );
        if (selectedDetailEmployee?.id === target.id) {
          setSelectedDetailEmployee({ ...selectedDetailEmployee, status: 'inactive' });
        }
        await fetchEmployees();
        setNotification({
          isOpen: true,
          type: 'warning',
          title: 'Đã chuyển sang trạng thái Đã nghỉ',
          message:
            err?.response?.data?.message ||
            `Nhân viên "${target.fullName}" đã có dữ liệu lịch làm việc hoặc phiếu lương nên đã được chuyển sang trạng thái "Đã nghỉ".`,
          itemCode: target.employeeCode,
        });
      } else {
        setNotification({
          isOpen: true,
          type: 'error',
          title: 'Xóa nhân viên thất bại',
          message: err?.response?.data?.message || err?.message || 'Có lỗi xảy ra khi xóa nhân viên.',
        });
      }
    } finally {
      setIsDeleting(false);
    }
  };

  // Approval requests (đồng bộ từ Backend qua scheduleApprovalApi)
  const fetchPendingApprovalCount = useCallback(async () => {
    try {
      const branchParam = activeBranch && activeBranch.id !== 'ALL' ? activeBranch.id : undefined;
      const res = await scheduleApprovalApi.getPendingRequests(branchParam);
      setPendingRequestCount(res.total ?? res.items.length);
    } catch {
      // Giữ nguyên số lượng hiện tại nếu lỗi mạng tạm thời
    }
  }, [activeBranch]);

  useEffect(() => {
    fetchPendingApprovalCount();
  }, [fetchPendingApprovalCount]);

  const handleExportExcel = async () => {
    setShowActionDropdown(false);
    try {
      const currentBranchId =
        activeBranch && activeBranch.id && activeBranch.id !== 'ALL'
          ? activeBranch.id
          : undefined;

      const trimmedKeyword = (searchTerm || debouncedKeyword).trim();
      const res = await employeeApi.getEmployeesPaged({
        branchId: currentBranchId,
        status: statusFilter !== 'all' ? statusFilter : undefined,
        page: 1,
        pageSize: 10000,
      });

      const filteredItems = trimmedKeyword
        ? res.items.filter((emp) =>
            matchesAnyVietnameseSearch(
              [emp.fullName, emp.employeeCode, emp.phone, emp.citizenId, emp.email],
              trimmedKeyword
            )
          )
        : res.items;

      const sortedItems = [...filteredItems].sort((a, b) => {
        const aActive = a.status === 'active' ? 0 : 1;
        const bActive = b.status === 'active' ? 0 : 1;
        return aActive - bActive;
      });

      if (sortedItems.length === 0) {
        setNotification({
          isOpen: true,
          type: 'warning',
          title: 'Không có dữ liệu',
          message: 'Không có nhân viên nào phù hợp với bộ lọc hiện tại để xuất file Excel.',
        });
        return;
      }

      const statusLabel =
        statusFilter === 'active'
          ? 'Đang làm việc'
          : statusFilter === 'inactive'
            ? 'Đã nghỉ việc'
            : 'Tất cả trạng thái';

      await exportEmployeesToExcel(sortedItems, {
        branchName: activeBranch?.name,
        statusLabel,
      });

      setNotification({
        isOpen: true,
        type: 'success',
        title: 'Xuất Excel thành công',
        message: `Đã xuất danh sách ${sortedItems.length} nhân viên ra file Excel (.xlsx).`,
      });
    } catch (err: any) {
      setNotification({
        isOpen: true,
        type: 'error',
        title: 'Xuất Excel thất bại',
        message: err?.response?.data?.message || err?.message || 'Không thể xuất file Excel danh sách nhân viên.',
      });
    }
  };

  const handleSearchEnter = () => {
    setDebouncedKeyword(searchTerm);
    setPage(1);
  };

  const handleClearSearch = () => {
    setSearchTerm('');
    setDebouncedKeyword('');
    setPage(1);
  };

  const handleStatusFilterChange = (nextStatus: 'all' | 'active' | 'inactive') => {
    setStatusFilter(nextStatus);
    setPage(1);
  };

  const handleResetFilters = () => {
    setSearchTerm('');
    setDebouncedKeyword('');
    setStatusFilter('all');
    setPage(1);
  };

  return {
    employees,
    branches,
    pendingRequestCount,
    totalItems,
    page,
    setPage,
    pageSize,
    setPageSize,
    isLoading,
    errorMessage,
    employeeToDelete,
    setEmployeeToDelete,
    isDeleting,
    notification,
    setNotification,
    searchTerm,
    setSearchTerm,
    statusFilter,
    activeBranch,
    showFormModal,
    setShowFormModal,
    editingEmployee,
    setEditingEmployee,
    selectedDetailEmployee,
    setSelectedDetailEmployee,
    showApprovalModal,
    setShowApprovalModal,
    showImportModal,
    setShowImportModal,
    showActionDropdown,
    setShowActionDropdown,
    actionDropdownRef,
    selectedIds,
    fetchEmployees,
    fetchPendingApprovalCount,
    handleSelectAll,
    handleToggleSelect,
    handleCreateNew,
    handleEdit,
    handleSaveEmployee,
    handleToggleEmployeeStatus,
    handleConfirmDeleteEmployee,
    handleExportExcel,
    handleSearchEnter,
    handleClearSearch,
    handleStatusFilterChange,
    handleResetFilters,
  };
}
