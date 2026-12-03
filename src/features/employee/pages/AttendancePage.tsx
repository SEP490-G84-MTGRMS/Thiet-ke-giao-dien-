import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Search,
  ClipboardCheck,
  Check,
  Clock,
  RefreshCw,
  RotateCw,
  AlertCircle,
  Building2,
  Eye,
  Edit3,
  History,
  LogIn,
  LogOut,
  Camera,
  Store,
} from 'lucide-react';
import type { AttendanceRecord, Branch } from '../types';
import { scheduleApi, getShiftColor, type ScheduleResponse } from '../api/scheduleApi';
import { scheduleApprovalApi } from '../api/scheduleApprovalApi';
import { shiftConfigApi, type ShiftConfigDto } from '../api/shiftConfigApi';
import { attendancePolicyApi, type AttendancePolicyDto } from '../api/attendancePolicyApi';
import { employeeApi } from '../api/employeeApi';
import { AttendanceDetailModal } from '../components/attendance/AttendanceDetailModal';
import { ApprovalRequestsModal } from '../components/approval-requests/ApprovalRequestsModal';
import { CreateScheduleRequestModal } from '../components/approval-requests/CreateScheduleRequestModal';
import { ScheduleRequestsHistoryModal } from '../components/approval-requests/ScheduleRequestsHistoryModal';
import { FaceIdAttendanceModal } from '../components/attendance/FaceIdAttendanceModal';
import { NotificationModal } from '../../../components/common';
import { ScheduleRequestType } from '../types/scheduleApprovalTypes';
import { getVietnamToday, matchesAnyVietnameseSearch } from '../lib/vietnamTime';
import { useAuthStore } from '../../../stores/useAuthStore';
import '../employee.css';

interface ShiftRowItem {
  id: string;
  code?: string;
  name: string;
  startTime: string;
  endTime: string;
  color: string;
  ids?: string[];
  codes?: string[];
}

const DAY_KEYS: Array<'CN' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7'> = [
  'CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'
];

const getWeekDates = (offsetWeeks: number) => {
  const now = getVietnamToday();
  const currentDay = now.getDay();
  const distanceToMonday = (currentDay + 6) % 7;
  const baseMonday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - distanceToMonday);

  const monday = new Date(baseMonday);
  monday.setDate(baseMonday.getDate() + offsetWeeks * 7);

  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);

  const fromDd = String(monday.getDate()).padStart(2, '0');
  const fromMm = String(monday.getMonth() + 1).padStart(2, '0');
  const fromYyyy = monday.getFullYear();

  const toDd = String(sunday.getDate()).padStart(2, '0');
  const toMm = String(sunday.getMonth() + 1).padStart(2, '0');
  const toYyyy = sunday.getFullYear();

  const label = `${fromDd}/${fromMm}/${fromYyyy} - ${toDd}/${toMm}/${toYyyy}`;

  const dayKeys: Array<'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7' | 'CN'> = [
    'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN',
  ];
  const dayNames = ['Thứ hai', 'Thứ ba', 'Thứ tư', 'Thứ năm', 'Thứ sáu', 'Thứ bảy', 'Chủ nhật'];

  const days = dayKeys.map((key, index) => {
    const cur = new Date(monday);
    cur.setDate(monday.getDate() + index);
    const isToday =
      cur.getFullYear() === now.getFullYear() &&
      cur.getMonth() === now.getMonth() &&
      cur.getDate() === now.getDate();

    const yyyy = cur.getFullYear();
    const mm = String(cur.getMonth() + 1).padStart(2, '0');
    const dd = String(cur.getDate()).padStart(2, '0');
    const dateIso = `${yyyy}-${mm}-${dd}`;
    const dateDisplay = `${dd}/${mm}`;

    return {
      key,
      label: dayNames[index],
      date: cur.getDate(),
      dateStr: dateDisplay,
      dateIso,
      isToday,
      fullDate: cur,
    };
  });

  const fromDateIso = `${fromYyyy}-${fromMm}-${fromDd}`;
  const toDateIso = `${toYyyy}-${toMm}-${toDd}`;

  return { label, days, monday, sunday, fromDateIso, toDateIso };
};

const formatTime = (isoOrTime?: string | null): string | undefined => {
  if (!isoOrTime) return undefined;
  if (isoOrTime.includes('T') || isoOrTime.includes(' ')) {
    const parts = isoOrTime.includes('T') ? isoOrTime.split('T')[1] : isoOrTime.split(' ')[1];
    if (parts) {
      const p = parts.split(':');
      if (p.length >= 2) {
        return `${p[0].padStart(2, '0')}:${p[1].padStart(2, '0')}`;
      }
      return parts.substring(0, 5);
    }
  }
  if (isoOrTime.includes(':')) {
    const parts = isoOrTime.trim().split(':');
    if (parts.length >= 2) {
      return `${parts[0].padStart(2, '0')}:${parts[1].padStart(2, '0')}`;
    }
    return isoOrTime.substring(0, 5);
  }
  return isoOrTime;
};

const parseMinutesFromHHmm = (hhmm?: string | null): number | null => {
  if (!hhmm || hhmm === '--:--') return null;
  const parts = hhmm.split(':');
  if (parts.length < 2) return null;
  const h = Number(parts[0]);
  const m = Number(parts[1]);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
  return h * 60 + m;
};

const evaluateAttendanceThresholds = (
  s: ScheduleResponse,
  checkInTime?: string | null,
  checkOutTime?: string | null,
  policy?: AttendancePolicyDto
): { effectiveLateMinutes: number; effectiveEarlyLeaveMinutes: number } => {
  if (!policy) {
    return {
      effectiveLateMinutes: s.lateMinutes || 0,
      effectiveEarlyLeaveMinutes: s.earlyLeaveMinutes || 0,
    };
  }

  const plannedStartMins = parseMinutesFromHHmm(formatTime(s.plannedStartTime));
  const plannedEndMins = parseMinutesFromHHmm(formatTime(s.plannedEndTime));
  const checkInMins = parseMinutesFromHHmm(checkInTime);
  const checkOutMins = parseMinutesFromHHmm(checkOutTime);

  let effectiveLateMinutes = 0;
  if (policy.enableLateThreshold) {
    if (checkInMins !== null && plannedStartMins !== null) {
      let diff = checkInMins - plannedStartMins;
      if (diff < -720) diff += 1440;
      effectiveLateMinutes = diff > policy.lateThresholdMinutes ? diff : 0;
    } else if (s.lateMinutes > policy.lateThresholdMinutes) {
      effectiveLateMinutes = s.lateMinutes;
    }
  }

  let effectiveEarlyLeaveMinutes = 0;
  if (policy.enableEarlyLeaveThreshold) {
    if (checkOutMins !== null && plannedEndMins !== null) {
      let diff = plannedEndMins - checkOutMins;
      if (diff < -720) diff += 1440;
      effectiveEarlyLeaveMinutes = diff > policy.earlyLeaveThresholdMinutes ? diff : 0;
    } else if (s.earlyLeaveMinutes > policy.earlyLeaveThresholdMinutes) {
      effectiveEarlyLeaveMinutes = s.earlyLeaveMinutes;
    }
  }

  return { effectiveLateMinutes, effectiveEarlyLeaveMinutes };
};

const mapScheduleToAttendanceRecord = (
  s: ScheduleResponse,
  policyMap?: Map<string, AttendancePolicyDto>
): AttendanceRecord => {
  const d = new Date(s.workDate);
  const dayOfWeek = DAY_KEYS[d.getDay()] || 'T2';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dateStr = `${dd}/${mm}`;

  const checkInTime = formatTime(s.checkInTime);
  const checkOutTime = formatTime(s.checkOutTime);

  const branchPolicy = s.branchId ? policyMap?.get(s.branchId) : undefined;
  const { effectiveLateMinutes, effectiveEarlyLeaveMinutes } = evaluateAttendanceThresholds(
    s,
    checkInTime,
    checkOutTime,
    branchPolicy
  );

  // Status mapping
  const isPaidLeave =
    s.approvalType === 'PAID_LEAVE' || s.checkInMethod === 'MANUAL_PAID_LEAVE';
  const isUnpaidLeave =
    s.approvalType === 'UNPAID_LEAVE' ||
    s.checkInMethod === 'MANUAL_UNPAID_LEAVE' ||
    s.status === 'Cancelled';

  let status: AttendanceRecord['status'] = 'not_checked';
  if (isUnpaidLeave || isPaidLeave) {
    status = 'absent';
  } else if (s.checkInTime && !s.checkOutTime) {
    const today = getVietnamToday();
    const scheduleDate = new Date(s.workDate);
    scheduleDate.setHours(0, 0, 0, 0);
    if (scheduleDate < today) {
      status = 'missing'; // Chấm công thiếu
    } else if (effectiveLateMinutes > 0) {
      status = 'late';
    } else {
      status = 'ontime';
    }
  } else if (effectiveLateMinutes > 0) {
    status = 'late';
  } else if (effectiveEarlyLeaveMinutes > 0) {
    status = 'early';
  } else if (s.checkInTime) {
    status = 'ontime';
  } else {
    const today = getVietnamToday();
    const scheduleDate = new Date(s.workDate);
    scheduleDate.setHours(0, 0, 0, 0);
    if (scheduleDate < today) {
      status = 'absent';
    } else {
      status = 'not_checked';
    }
  }

  const workDateIso = s.workDate ? s.workDate.substring(0, 10) : '';

  return {
    id: s.id,
    employeeId: s.employeeId,
    employeeName: s.employeeName || 'Nhân viên',
    employeeCode: s.employeeCode || '',
    avatarUrl: s.employeeAvatarUrl || undefined,
    shiftId: s.shiftConfigId || s.shiftCode || s.shiftName,
    shiftConfigId: s.shiftConfigId || undefined,
    shiftCode: s.shiftCode || '',
    shiftName: s.shiftName || 'Ca làm việc',
    dayOfWeek,
    dateStr,
    workDateIso,
    branchId: s.branchId,
    branchName: s.branchName || 'Chi nhánh',
    checkInTime,
    checkOutTime,
    plannedStartTime: formatTime(s.plannedStartTime),
    plannedEndTime: formatTime(s.plannedEndTime),
    status,
    lateMinutes: effectiveLateMinutes,
    workHours: s.actualWorkHours > 0 ? s.actualWorkHours : (s.durationHours || 0),
    gpsLocation: s.branchName || 'Chi nhánh',
    deviceInfo: s.checkInMethod || (s.checkInFaceImageUrl ? 'Khuôn mặt (FaceID)' : 'QR Code / GPS'),
    checkInMethod: s.checkInMethod || undefined,
    approvalType: s.approvalType || undefined,
    approvalStatus: String(s.approvalStatus ?? ''),
    note: s.approvalReason || undefined,
  };
};

const ACTIVE_BRANCH_STORAGE_KEY = 'mtgrms_active_branch';

export const AttendancePage: React.FC = () => {
  const { user } = useAuthStore();
  const location = useLocation();
  const navigate = useNavigate();
  const roleUpper = (user?.role || '').toUpperCase();
  const isEmployeePortal = location.pathname.startsWith('/employee/') || location.pathname === '/employee';
  const isStoreOwnerOrAdmin =
    roleUpper === 'STORE_OWNER' ||
    roleUpper === 'STOREOWNER';

  const isEmployeeRole =
    isEmployeePortal ||
    (!isStoreOwnerOrAdmin && (roleUpper === 'STAFF' || roleUpper === 'EMPLOYEE' || roleUpper === 'CASHIER'));

  // Backend data states
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [todayMySchedules, setTodayMySchedules] = useState<ScheduleResponse[]>([]);
  const [selfCheckInNotice] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [shifts, setShifts] = useState<ShiftRowItem[]>([]);
  const [pendingAttendanceCount, setPendingAttendanceCount] = useState<number>(0);
  const [branches, setBranches] = useState<Branch[]>([]);
  const [notification, setNotification] = useState<{
    isOpen: boolean;
    type?: 'success' | 'error' | 'warning' | 'info';
    title: string;
    message: string;
  } | null>(null);

  // Lắng nghe thay đổi chi nhánh từ StoreOwnerLayout (BranchSelectorDropdown)
  const [activeBranch, setActiveBranch] = useState<{ id: string; name: string } | null>(() => {
    try {
      const stored = localStorage.getItem(ACTIVE_BRANCH_STORAGE_KEY);
      if (stored) {
        return JSON.parse(stored);
      }
    } catch {
      // ignore
    }
    return null;
  });

  useEffect(() => {
    const handleBranchChanged = (e: Event) => {
      const customEvent = e as CustomEvent<any>;
      if (customEvent.detail) {
        setActiveBranch(customEvent.detail);
      }
    };

    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === ACTIVE_BRANCH_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          setActiveBranch(parsed);
        } catch {
          // ignore
        }
      }
    };

    window.addEventListener('mtgrms:branch-changed', handleBranchChanged);
    window.addEventListener('storage', handleStorageChange);
    return () => {
      window.removeEventListener('mtgrms:branch-changed', handleBranchChanged);
      window.removeEventListener('storage', handleStorageChange);
    };
  }, []);

  // Loading & error states
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Filters & Navigation
  const [searchEmployee, setSearchEmployee] = useState('');
  const [weekOffset, setWeekOffset] = useState(0);

  const weekData = useMemo(() => getWeekDates(weekOffset), [weekOffset]);
  const DAYS_HEADER = weekData.days;

  const handlePrevWeek = () => setWeekOffset((prev) => prev - 1);
  const handleNextWeek = () => setWeekOffset((prev) => prev + 1);
  const handleCurrentWeek = () => setWeekOffset(0);

  // Modals state
  const [selectedRecord, setSelectedRecord] = useState<AttendanceRecord | null>(null);
  const [detailModalMode, setDetailModalMode] = useState<'view' | 'edit'>('edit');
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [requestModalSchedule, setRequestModalSchedule] = useState<{
    id: string;
    workDate: string;
    shiftName: string;
    branchId: string;
    plannedStartTime: string;
    plannedEndTime: string;
    employeeId: string;
  } | null>(null);
  const [requestModalInitialType, setRequestModalInitialType] = useState<ScheduleRequestType>(ScheduleRequestType.CheckInIncident);
  const [showCreateRequestModal, setShowCreateRequestModal] = useState(false);
  const [historyModalScheduleId, setHistoryModalScheduleId] = useState<string | null>(null);
  const [historyModalTitle, setHistoryModalTitle] = useState<string>('');
  const [openMenuScheduleId, setOpenMenuScheduleId] = useState<string | null>(null);
  const [menuPosition, setMenuPosition] = useState<{
    top?: number;
    bottom?: number;
    left?: number;
    right?: number;
  } | null>(null);
  const [isFaceIdModalOpen, setIsFaceIdModalOpen] = useState(false);

  useEffect(() => {
    const handleGlobalClose = () => {
      setOpenMenuScheduleId(null);
      setMenuPosition(null);
    };
    window.addEventListener('click', handleGlobalClose);
    window.addEventListener('scroll', handleGlobalClose, true);
    window.addEventListener('resize', handleGlobalClose);
    return () => {
      window.removeEventListener('click', handleGlobalClose);
      window.removeEventListener('scroll', handleGlobalClose, true);
      window.removeEventListener('resize', handleGlobalClose);
    };
  }, []);

  const handleOpenCreateRequest = (
    att: AttendanceRecord,
    type: ScheduleRequestType
  ) => {
    setRequestModalSchedule({
      id: att.id,
      workDate: att.dateStr || '',
      shiftName: att.shiftName || 'Ca làm',
      branchId: att.branchId || branches[0]?.id || '',
      plannedStartTime: att.plannedStartTime?.substring(0, 5) || '08:00',
      plannedEndTime: att.plannedEndTime?.substring(0, 5) || '17:00',
      employeeId: att.employeeId,
    });
    setRequestModalInitialType(type);
    setShowCreateRequestModal(true);
  };

  // 1. Fetch danh sách chi nhánh (chạy 1 lần khi mount)
  useEffect(() => {
    let isMounted = true;
    employeeApi.getBranches().then((branchList) => {
      if (isMounted && branchList && branchList.length > 0) {
        setBranches(branchList);
      }
    }).catch(() => {
      // Ignored
    });
    return () => {
      isMounted = false;
    };
  }, []);

  // 2. Fetch ca làm việc (ShiftConfigs) và Lịch/Chấm công (Schedules) thực tế từ backend
  const fetchAttendanceData = useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);

    try {
      const branchParam =
        !isEmployeeRole && activeBranch && activeBranch.id && activeBranch.id !== 'ALL'
          ? activeBranch.id
          : undefined;

      // Lấy danh sách cấu hình ca làm việc
      const shiftConfigsPromise = shiftConfigApi.getShiftConfigsPaged({
        page: 1,
        pageSize: 100,
        isActive: true,
        branchId: branchParam,
      }).catch((err) => {
        console.warn('Lỗi khi tải cấu hình ca:', err);
        return { items: [] as ShiftConfigDto[], totalItems: 0, page: 1, pageSize: 100 };
      });

      // Lấy danh sách lịch & chấm công theo tuần (My-Schedules cho Employee, RawSchedules cho Owner)
      const schedulesPromise = isEmployeeRole
        ? scheduleApi.getRawMySchedules(weekData.fromDateIso, weekData.toDateIso)
        : scheduleApi.getRawSchedules({
          fromDate: weekData.fromDateIso,
          toDate: weekData.toDateIso,
          branchId: branchParam,
          pageSize: 1000,
        });

      const [shiftRes, rawSchedulesData] = await Promise.all([shiftConfigsPromise, schedulesPromise]);

      if (isEmployeeRole) {
        const now = new Date();
        const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        if (weekData.fromDateIso <= todayIso && todayIso <= weekData.toDateIso) {
          setTodayMySchedules(
            rawSchedulesData.filter((s) => (s.workDate || '').substring(0, 10) === todayIso)
          );
        } else {
          scheduleApi
            .getRawMySchedules(todayIso, todayIso)
            .then((list) => setTodayMySchedules(list))
            .catch(() => { });
        }
      } else {
        setTodayMySchedules([]);
      }

      const rawSchedules = branchParam
        ? rawSchedulesData.filter((s) => s.branchId === branchParam)
        : rawSchedulesData;

      // Map & gộp danh sách ca làm việc (tránh duplicate ca cùng tên/khung giờ hoặc khác hoa/thường)
      const shiftRows: ShiftRowItem[] = [];
      const mergeOrPushShiftRow = (candidate: {
        id: string;
        code?: string;
        name: string;
        startTime: string;
        endTime: string;
      }) => {
        const normName = (candidate.name || '').trim().toLowerCase();
        const normCode = (candidate.code || '').trim().toLowerCase();
        const existing = shiftRows.find(
          (row) =>
            row.id === candidate.id ||
            row.ids?.includes(candidate.id) ||
            (normName && row.name.trim().toLowerCase() === normName) ||
            (normCode && row.codes?.includes(normCode))
        );

        if (existing) {
          existing.ids = Array.from(new Set([...(existing.ids || [existing.id]), candidate.id]));
          if (normCode) {
            existing.codes = Array.from(new Set([...(existing.codes || []), normCode]));
          }
          return;
        }

        shiftRows.push({
          id: candidate.id,
          code: candidate.code,
          name: candidate.name || 'Ca làm việc',
          startTime: candidate.startTime,
          endTime: candidate.endTime,
          color: getShiftColor(candidate.name || candidate.code),
          ids: [candidate.id],
          codes: normCode ? [normCode] : [],
        });
      };

      (shiftRes.items || []).forEach((sc) => {
        if (branchParam) {
          const belongsToBranch =
            sc.branchId === branchParam ||
            (Array.isArray(sc.branchIds) && sc.branchIds.includes(branchParam)) ||
            (!sc.branchId && (!sc.branchIds || sc.branchIds.length === 0));
          if (!belongsToBranch) return;
        }
        mergeOrPushShiftRow({
          id: sc.id,
          code: sc.shiftCode,
          name: sc.shiftName,
          startTime: sc.startTime ? sc.startTime.substring(0, 5) : '00:00',
          endTime: sc.endTime ? sc.endTime.substring(0, 5) : '00:00',
        });
      });

      // Bổ sung các ca phát sinh từ schedules nếu chưa có trong danh sách cấu hình
      rawSchedules.forEach((s) => {
        const key = s.shiftConfigId || s.shiftCode || s.shiftName;
        if (!key) return;
        mergeOrPushShiftRow({
          id: key,
          code: s.shiftCode,
          name: s.shiftName || 'Ca làm việc',
          startTime: s.plannedStartTime ? s.plannedStartTime.substring(0, 5) : '00:00',
          endTime: s.plannedEndTime ? s.plannedEndTime.substring(0, 5) : '00:00',
        });
      });

      setShifts(shiftRows);

      // Fetch AttendancePolicy cho các chi nhánh liên quan để áp dụng ngưỡng đi muộn / về sớm
      const branchIdsToFetch = Array.from(
        new Set([
          ...(branchParam ? [branchParam] : []),
          ...rawSchedules.map((s) => s.branchId).filter((id): id is string => Boolean(id)),
        ])
      );
      const policyMap = new Map<string, AttendancePolicyDto>();
      if (branchIdsToFetch.length > 0) {
        const policyResults = await Promise.allSettled(
          branchIdsToFetch.map((bId) => attendancePolicyApi.getByBranch(bId))
        );
        policyResults.forEach((res, idx) => {
          if (res.status === 'fulfilled' && res.value) {
            policyMap.set(branchIdsToFetch[idx], res.value);
          }
        });
      }

      // Map danh sách chấm công
      const mappedRecords: AttendanceRecord[] = rawSchedules.map((s) =>
        mapScheduleToAttendanceRecord(s, policyMap)
      );
      setRecords(mappedRecords);
    } catch (error: any) {
      console.error('Lỗi khi tải dữ liệu chấm công từ backend:', error);
      setErrorMessage(
        error?.message || 'Không thể tải dữ liệu điểm danh từ máy chủ. Vui lòng kiểm tra kết nối API.'
      );
      setRecords([]);
      setShifts([]);
    } finally {
      setIsLoading(false);
    }
  }, [weekData.fromDateIso, weekData.toDateIso, activeBranch, isEmployeeRole]);

  // Đồng bộ số lượng phiếu yêu cầu chờ duyệt từ Backend (scheduleApprovalApi)
  const fetchPendingApprovalCount = useCallback(async () => {
    if (!isStoreOwnerOrAdmin) {
      setPendingAttendanceCount(0);
      return;
    }
    try {
      const branchParam = activeBranch && activeBranch.id !== 'ALL' ? activeBranch.id : undefined;
      const res = await scheduleApprovalApi.getPendingRequests(branchParam);
      setPendingAttendanceCount(res.total ?? res.items.length);
    } catch {
      // Giữ nguyên số đếm hiện tại nếu lỗi mạng tạm thời
    }
  }, [activeBranch, isStoreOwnerOrAdmin]);

  useEffect(() => {
    fetchAttendanceData();
  }, [fetchAttendanceData]);

  useEffect(() => {
    fetchPendingApprovalCount();
  }, [fetchPendingApprovalCount]);

  // Client-side filtering by employee name/code or shift name/date/note (không phân biệt dấu/hoa-thường)
  const filteredRecords = useMemo(() => {
    if (!searchEmployee.trim()) return records;
    return records.filter((r) => {
      if (isEmployeeRole) {
        return matchesAnyVietnameseSearch(
          [r.shiftName, r.shiftCode, r.dateStr, r.note],
          searchEmployee
        );
      }
      return matchesAnyVietnameseSearch(
        [r.employeeName, r.employeeCode],
        searchEmployee
      );
    });
  }, [records, searchEmployee, isEmployeeRole]);

  // Đồng bộ UI tức thời sau khi AttendanceDetailModal đã lưu API thành công (kèm onSaved={fetchAttendanceData})
  const handleUpdateRecordStatus = (recordId: string, newStatus: AttendanceRecord['status']) => {
    setRecords((prev) =>
      prev.map((r) => (r.id === recordId ? { ...r, status: newStatus } : r))
    );
    if (selectedRecord?.id === recordId) {
      setSelectedRecord((prev) => (prev ? { ...prev, status: newStatus } : null));
    }
  };

  const activeCheckedInToday = useMemo(
    () =>
      todayMySchedules.find(
        (s) => Boolean(s.checkInTime) && !s.checkOutTime && s.status !== 'Cancelled'
      ) || null,
    [todayMySchedules]
  );

  return (
    <div className="emp-page-container">
      {/* ─── HEADER BAR ─── */}
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 16, flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h2 className="emp-header-title" style={{ margin: 0 }}>
            <span>Bảng chấm công</span>
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {!isStoreOwnerOrAdmin && (
            <button
              type="button"
              className="emp-btn emp-btn-primary"
              onClick={() => {
                if (!user) {
                  setNotification({
                    isOpen: true,
                    type: 'warning',
                    title: 'Chưa đăng nhập tài khoản',
                    message: 'Vui lòng đăng nhập tài khoản cá nhân để thực hiện chấm công FaceID.',
                  });
                  return;
                }
                setIsFaceIdModalOpen(true);
              }}
              title="Chấm công AI FaceID"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, backgroundColor: '#0F766E', borderColor: '#0F766E' }}
            >
              <Camera size={16} />
              <span>Chấm công AI FaceID</span>
            </button>
          )}
          <button
            type="button"
            className="emp-btn emp-btn-secondary"
            onClick={fetchAttendanceData}
            disabled={isLoading}
            title="Tải lại dữ liệu"
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <RefreshCw size={15} className={isLoading ? 'emp-spin' : ''} />
            <span>Tải lại</span>
          </button>
        </div>
      </div>

      {/* ─── THÔNG BÁO CHẤM CÔNG / TRẠNG THÁI VÀO CA POS ─── */}
      {isEmployeeRole && (selfCheckInNotice || activeCheckedInToday) && (
        <div
          style={{
            marginBottom: 14,
            padding: '12px 16px',
            borderRadius: 10,
            backgroundColor: selfCheckInNotice?.type === 'error' ? '#FEF2F2' : '#ECFDF5',
            border: `1px solid ${selfCheckInNotice?.type === 'error' ? '#FECACA' : '#A7F3D0'}`,
            color: selfCheckInNotice?.type === 'error' ? '#991B1B' : '#065F46',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 12,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, fontWeight: 600 }}>
            {selfCheckInNotice?.type === 'error' ? (
              <AlertCircle size={18} color="#DC2626" />
            ) : (
              <ClipboardCheck size={18} color="#059669" />
            )}
            <span>
              {selfCheckInNotice
                ? selfCheckInNotice.text
                : `Đã chấm công vào ca hôm nay (${activeCheckedInToday?.shiftName || 'Ca trực'}) lúc ${formatTime(activeCheckedInToday?.checkInTime) || '--:--'}.`}
            </span>
          </div>
          {activeCheckedInToday && (
            <button
              type="button"
              onClick={() => navigate('/employee/pos')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                padding: '7px 14px',
                borderRadius: 8,
                border: 'none',
                backgroundColor: '#0F766E',
                color: '#FFFFFF',
                fontSize: 13,
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <Store size={15} />
              <span>Vào màn hình Bán hàng POS</span>
            </button>
          )}
        </div>
      )}

      {/* ─── TOOLBAR & FILTERS ─── */}
      <div className="emp-header-bar" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {/* Thanh tìm kiếm (Chỉ hiển thị cho Store Owner / Admin) */}
          {!isEmployeeRole && (
            <div className="emp-search-box" style={{ width: 280, position: 'relative' }}>
              <span className="emp-search-icon">
                <Search size={16} />
              </span>
              <input
                type="text"
                placeholder="Tìm theo mã, tên NV..."
                value={searchEmployee}
                onChange={(e) => setSearchEmployee(e.target.value)}
                style={{ paddingRight: searchEmployee ? 36 : 16 }}
              />
              {searchEmployee && (
                <button
                  type="button"
                  onClick={() => setSearchEmployee('')}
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
                  }}
                  title="Xóa tìm kiếm"
                >
                  ×
                </button>
              )}
            </div>
          )}

          {/* Hiển thị Chi nhánh đang áp dụng từ StoreOwnerLayout (Chỉ dành cho Quản lý / StoreOwner) */}
          {!isEmployeeRole && (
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
          )}

          {/* Điều hướng tuần */}
          <div className="emp-date-navigator">
            <button
              type="button"
              className="emp-date-navigator-btn"
              onClick={handlePrevWeek}
              title="Tuần trước"
            >
              &lt;
            </button>
            <span
              className="emp-date-navigator-label"
              onClick={handleCurrentWeek}
              style={{ cursor: 'pointer' }}
              title="Nhấn để về tuần hiện tại"
            >
              {weekData.label}
            </span>
            <button
              type="button"
              className="emp-date-navigator-btn"
              onClick={handleNextWeek}
              title="Tuần sau"
            >
              &gt;
            </button>
          </div>

          {/* Nút Tuần này */}
          <button
            type="button"
            className="emp-btn emp-btn-secondary"
            onClick={handleCurrentWeek}
            title="Quay về tuần hiện tại (Thứ Hai - Chủ Nhật)"
            style={{
              height: 36,
              padding: '0 12px',
              fontSize: 13,
              fontWeight: 500,
              color: weekOffset === 0 ? '#0F766E' : '#475569',
              borderColor: weekOffset === 0 ? '#0F766E' : '#CBD5E1',
              backgroundColor: weekOffset === 0 ? '#F0FDFA' : '#FFFFFF',
              boxShadow: weekOffset === 0 ? '0 0 0 1px rgba(15, 118, 110, 0.2)' : 'none',
              cursor: 'pointer',
              transition: 'all 0.15s ease',
            }}
          >
            Tuần này
          </button>

          {/* Nút Đặt lại bộ lọc */}
          {(() => {
            const hasActiveFilters =
              (!isEmployeeRole && Boolean(searchEmployee.trim())) || weekOffset !== 0;
            return (
              <button
                type="button"
                disabled={!hasActiveFilters}
                onClick={() => {
                  setSearchEmployee('');
                  setWeekOffset(0);
                }}
                title="Xóa toàn bộ bộ lọc và từ khóa"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  height: 36,
                  padding: '0 12px',
                  fontSize: 13,
                  fontWeight: 500,
                  color: hasActiveFilters ? '#EF4444' : '#94A3B8',
                  background: hasActiveFilters ? '#FEE2E2' : '#F8FAFC',
                  border: `1px solid ${hasActiveFilters ? '#FECACA' : '#E2E8F0'}`,
                  borderRadius: 8,
                  cursor: hasActiveFilters ? 'pointer' : 'not-allowed',
                  transition: 'all 0.15s ease',
                }}
              >
                <RotateCw size={13} />
                <span>Đặt lại bộ lọc</span>
              </button>
            );
          })()}
        </div>

        <div className="emp-header-actions" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {!isEmployeeRole && (
            <button
              type="button"
              className="emp-btn emp-btn-secondary emp-approval-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              onClick={() => setShowApprovalModal(true)}
            >
              <ClipboardCheck size={15} />
              <span>Duyệt chấm công</span>
              {pendingAttendanceCount > 0 && (
                <span className="emp-pending-badge">{pendingAttendanceCount}</span>
              )}
            </button>
          )}
        </div>
      </div>

      {/* Thông báo lỗi nếu có */}
      {errorMessage && (
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: '#FEF2F2',
            border: '1px solid #FECACA',
            borderRadius: 8,
            padding: '12px 16px',
            marginBottom: 16,
            color: '#B91C1C',
            fontSize: 13,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} />
            <span>{errorMessage}</span>
          </div>
          <button
            type="button"
            className="emp-btn emp-btn-secondary"
            style={{ fontSize: 12, padding: '4px 10px' }}
            onClick={fetchAttendanceData}
          >
            Thử lại
          </button>
        </div>
      )}

      {/* ─── MA TRẬN BẢNG CHẤM CÔNG THEO CA VÀ NGÀY ─── */}
      <div className="emp-table-container" style={{ overflowX: 'auto' }}>
        {isLoading ? (
          <div style={{ padding: 48, textAlign: 'center', color: '#64748B' }}>
            <RefreshCw size={28} className="emp-spin" style={{ margin: '0 auto 12px', display: 'block', color: '#0F766E' }} />
            <div style={{ fontWeight: 600 }}>Đang tải dữ liệu điểm danh thực tế từ máy chủ...</div>
          </div>
        ) : (shifts.length === 0 && filteredRecords.length === 0) ||
          (Boolean(searchEmployee.trim()) && filteredRecords.length === 0) ? (
          <div style={{ padding: 48, textAlign: 'center', color: '#64748B' }}>
            <Clock size={36} style={{ margin: '0 auto 12px', display: 'block', color: '#CBD5E1' }} />
            <div style={{ fontWeight: 700, fontSize: 15, color: '#0F172A' }}>
              {searchEmployee.trim()
                ? 'Không tìm thấy nhân viên phù hợp'
                : 'Không có dữ liệu ca làm việc hoặc chấm công'}
            </div>
            <p style={{ fontSize: 13, color: '#64748B', marginTop: 4 }}>
              {searchEmployee.trim()
                ? `Không có kết quả nào khớp với "${searchEmployee.trim()}".`
                : `Không tìm thấy ca làm việc nào trong tuần này (${weekData.label}). Hãy phân ca trước tại mục "Lịch làm việc".`}
            </p>
            <button
              type="button"
              className="emp-btn emp-btn-secondary"
              style={{ marginTop: 12 }}
              onClick={searchEmployee.trim() ? () => setSearchEmployee('') : fetchAttendanceData}
            >
              {searchEmployee.trim() ? 'Xóa tìm kiếm' : 'Tải lại trang'}
            </button>
          </div>
        ) : (
          <table className="emp-table" style={{ tableLayout: 'fixed', width: '100%', minWidth: 1100 }}>
            <colgroup>
              <col style={{ width: 200 }} />
              {DAYS_HEADER.map((d) => (
                <col key={d.key} style={{ width: 'calc((100% - 200px) / 7)' }} />
              ))}
            </colgroup>
            <thead>
              <tr>
                <th style={{ width: 200, textAlign: 'left' }}>Ca làm việc</th>
                {DAYS_HEADER.map((d) => (
                  <th
                    key={d.key}
                    style={{
                      width: 'calc((100% - 200px) / 7)',
                      textAlign: 'center',
                      background: d.isToday ? '#E0F2FE' : undefined,
                      color: d.isToday ? '#0369A1' : undefined,
                    }}
                  >
                    <div>{d.label}</div>
                    <div style={{ fontSize: 15, fontWeight: 700 }}>{d.date}</div>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shifts.map((sh, shiftIndex) => (
                <tr key={sh.id} style={{ minHeight: 90 }}>
                  {/* Cột thông tin Ca */}
                  <td style={{ verticalAlign: 'top', padding: 12 }}>
                    <div style={{ fontWeight: 700, color: '#0F172A' }}>{sh.name}</div>
                    <div style={{ fontSize: 12, color: '#64748B', marginTop: 4 }}>
                      {sh.startTime} - {sh.endTime}
                    </div>
                  </td>

                  {/* 7 ngày trong tuần */}
                  {DAYS_HEADER.map((day, dayIndex) => {
                    const isRightAligned = dayIndex >= 4;
                    const dayRecords = filteredRecords.filter((r) => {
                      const matchDay = r.workDateIso ? r.workDateIso === day.dateIso : r.dayOfWeek === day.key;
                      const matchShift =
                        (r.shiftConfigId && (r.shiftConfigId === sh.id || sh.ids?.includes(r.shiftConfigId))) ||
                        (r.shiftCode && sh.codes?.includes(r.shiftCode.trim().toLowerCase())) ||
                        (r.shiftCode && sh.code && r.shiftCode.trim().toLowerCase() === sh.code.trim().toLowerCase()) ||
                        (r.shiftName && sh.name && r.shiftName.trim().toLowerCase() === sh.name.trim().toLowerCase()) ||
                        r.shiftId === sh.id;
                      return matchDay && matchShift;
                    });

                    return (
                      <td
                        key={day.key}
                        style={{
                          verticalAlign: 'top',
                          padding: 8,
                          background: day.isToday ? '#F0F9FF' : undefined,
                        }}
                      >
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {dayRecords.map((att) => {
                            const isMenuOpen = openMenuScheduleId === att.id;
                            return (
                              <div key={att.id} style={{ position: 'relative', width: '100%' }}>
                                <div
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (isMenuOpen) {
                                      setOpenMenuScheduleId(null);
                                      setMenuPosition(null);
                                    } else {
                                      const rect = e.currentTarget.getBoundingClientRect();
                                      const isOwnerMenu = isStoreOwnerOrAdmin || !isEmployeeRole;
                                      const estimatedMenuHeight = isOwnerMenu ? 130 : 230;
                                      const isLastRow = shifts.length > 1 && shiftIndex === shifts.length - 1;
                                      const openUpward =
                                        (isLastRow || window.innerHeight - rect.bottom < estimatedMenuHeight + 16) &&
                                        rect.top > estimatedMenuHeight;
                                      setMenuPosition({
                                        top: openUpward ? undefined : rect.bottom + 4,
                                        bottom: openUpward ? window.innerHeight - rect.top + 4 : undefined,
                                        left: isRightAligned ? undefined : Math.max(8, rect.left),
                                        right: isRightAligned ? Math.max(8, window.innerWidth - rect.right) : undefined,
                                      });
                                      setOpenMenuScheduleId(att.id);
                                    }
                                  }}
                                  style={{
                                    background: '#FFFFFF',
                                    border: '1px solid #E2E8F0',
                                    borderRadius: 8,
                                    padding: '6px 8px',
                                    cursor: 'pointer',
                                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                                    transition: 'all 0.15s ease',
                                  }}
                                  title={
                                    isStoreOwnerOrAdmin || !isEmployeeRole
                                      ? 'Bấm để xem chi tiết hoặc cập nhật chấm công thủ công'
                                      : 'Bấm để xem chi tiết hoặc gửi yêu cầu'
                                  }
                                >
                                  <div style={{ fontWeight: 600, fontSize: 12, color: '#0F172A' }}>
                                    {att.employeeName}
                                  </div>
                                  <div style={{ fontSize: 11, color: '#64748B', marginTop: 2 }}>
                                    {att.checkInTime
                                      ? `${att.checkInTime} - ${att.checkOutTime || '...'}`
                                      : att.approvalType === 'PAID_LEAVE'
                                        ? 'Nghỉ phép có lương'
                                        : att.approvalType === 'UNPAID_LEAVE'
                                          ? 'Nghỉ không lương'
                                          : 'Chưa check-in'}
                                  </div>
                                  <div style={{ marginTop: 4 }}>
                                    {att.status === 'ontime' && (
                                      <span style={{ fontSize: 11, color: '#2563EB', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span style={{ width: 13, height: 13, borderRadius: '50%', background: '#2563EB', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                          <Check size={9} strokeWidth={3} />
                                        </span>
                                        <span>Đúng giờ</span>
                                      </span>
                                    )}
                                    {(att.status === 'late' || att.status === 'early') && (
                                      <span style={{ fontSize: 11, color: '#9333EA', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span style={{ width: 13, height: 13, borderRadius: '50%', background: '#A855F7', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                          <Check size={9} strokeWidth={3} />
                                        </span>
                                        <span>{att.status === 'late' ? `Muộn ${att.lateMinutes}p` : 'Về sớm'}</span>
                                      </span>
                                    )}
                                    {att.status === 'missing' && (
                                      <span style={{ fontSize: 11, color: '#DC2626', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span style={{ width: 13, height: 13, borderRadius: '50%', background: '#EF4444', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                          <Check size={9} strokeWidth={3} />
                                        </span>
                                        <span>Chấm công thiếu</span>
                                      </span>
                                    )}
                                    {att.status === 'not_checked' && (
                                      <span style={{ fontSize: 11, color: '#EA580C', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span style={{ width: 13, height: 13, borderRadius: '50%', background: '#F97316', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                          <Check size={9} strokeWidth={3} />
                                        </span>
                                        <span>Chưa chấm công</span>
                                      </span>
                                    )}
                                    {att.status === 'absent' && (
                                      <span style={{ fontSize: 11, color: '#64748B', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                        <span style={{ width: 13, height: 13, borderRadius: '50%', background: '#94A3B8', color: '#fff', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}>
                                          <Check size={9} strokeWidth={3} />
                                        </span>
                                        <span>
                                          {att.approvalType === 'PAID_LEAVE'
                                            ? 'Nghỉ có lương'
                                            : att.approvalType === 'UNPAID_LEAVE'
                                              ? 'Nghỉ không lương'
                                              : 'Nghỉ làm'}
                                        </span>
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {isMenuOpen && menuPosition && (
                                  <div
                                    style={{
                                      position: 'fixed',
                                      top: menuPosition.top,
                                      bottom: menuPosition.bottom,
                                      left: menuPosition.left,
                                      right: menuPosition.right,
                                      zIndex: 9999,
                                      background: '#FFFFFF',
                                      boxShadow: '0 10px 25px -5px rgba(15, 23, 42, 0.15), 0 8px 10px -6px rgba(15, 23, 42, 0.1)',
                                      borderRadius: 8,
                                      border: '1px solid #E2E8F0',
                                      minWidth: 220,
                                      overflow: 'hidden',
                                      textAlign: 'left',
                                    }}
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    {/* Dropdown Header */}
                                    <div
                                      style={{
                                        padding: '8px 12px',
                                        background: '#F8FAFC',
                                        borderBottom: '1px solid #F1F5F9',
                                        fontSize: 11,
                                        fontWeight: 600,
                                        color: '#475569',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'space-between',
                                      }}
                                    >
                                      <span style={{ maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                        {att.employeeName}
                                      </span>
                                      <span style={{ color: '#0F766E', fontWeight: 700 }}>
                                        {att.checkInTime || sh.startTime}
                                      </span>
                                    </div>

                                    {isStoreOwnerOrAdmin || !isEmployeeRole ? (
                                      <div style={{ padding: '4px 0' }}>
                                        <button
                                          type="button"
                                          style={{
                                            width: '100%',
                                            padding: '8px 12px',
                                            fontSize: 12.5,
                                            cursor: 'pointer',
                                            color: '#1E293B',
                                            background: 'none',
                                            border: 'none',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 8,
                                            textAlign: 'left',
                                            transition: 'background 0.12s ease',
                                          }}
                                          onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                          onClick={() => {
                                            setOpenMenuScheduleId(null);
                                            setMenuPosition(null);
                                            setDetailModalMode('view');
                                            setSelectedRecord(att);
                                          }}
                                        >
                                          <Eye size={14} color="#0F766E" />
                                          <span>Xem chi tiết chấm công</span>
                                        </button>

                                        <button
                                          type="button"
                                          style={{
                                            width: '100%',
                                            padding: '8px 12px',
                                            fontSize: 12.5,
                                            cursor: 'pointer',
                                            color: '#1E293B',
                                            background: 'none',
                                            border: 'none',
                                            display: 'flex',
                                            alignItems: 'center',
                                            gap: 8,
                                            textAlign: 'left',
                                            transition: 'background 0.12s ease',
                                          }}
                                          onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                          onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                          onClick={() => {
                                            setOpenMenuScheduleId(null);
                                            setMenuPosition(null);
                                            setDetailModalMode('edit');
                                            setSelectedRecord(att);
                                          }}
                                        >
                                          <Edit3 size={14} color="#2563EB" />
                                          <span>Cập nhật chấm công thủ công</span>
                                        </button>
                                      </div>
                                    ) : (
                                    <div style={{ padding: '4px 0' }}>
                                      <button
                                        type="button"
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          color: '#1E293B',
                                          background: 'none',
                                          border: 'none',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          textAlign: 'left',
                                          transition: 'background 0.12s ease',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                        onClick={() => {
                                          setOpenMenuScheduleId(null);
                                          setMenuPosition(null);
                                          setDetailModalMode('view');
                                          setSelectedRecord(att);
                                        }}
                                      >
                                        <Eye size={14} color="#0F766E" />
                                        <span>Xem chi tiết chấm công</span>
                                      </button>

                                      <button
                                        type="button"
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          color: '#1E293B',
                                          background: 'none',
                                          border: 'none',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          textAlign: 'left',
                                          transition: 'background 0.12s ease',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                        onClick={() => {
                                          setOpenMenuScheduleId(null);
                                          handleOpenCreateRequest(att, ScheduleRequestType.CheckInIncident);
                                        }}
                                      >
                                        <LogIn size={14} color="#0F766E" />
                                        <span>Sự cố Check-in (Vào ca)</span>
                                      </button>

                                      <button
                                        type="button"
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          color: '#1E293B',
                                          background: 'none',
                                          border: 'none',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          textAlign: 'left',
                                          transition: 'background 0.12s ease',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                        onClick={() => {
                                          setOpenMenuScheduleId(null);
                                          handleOpenCreateRequest(att, ScheduleRequestType.CheckOutIncident);
                                        }}
                                      >
                                        <LogOut size={14} color="#D97706" />
                                        <span>Sự cố Check-out (Ra ca)</span>
                                      </button>

                                      <button
                                        type="button"
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          color: '#1E293B',
                                          background: 'none',
                                          border: 'none',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          textAlign: 'left',
                                          transition: 'background 0.12s ease',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                        onClick={() => {
                                          setOpenMenuScheduleId(null);
                                          handleOpenCreateRequest(att, ScheduleRequestType.Overtime);
                                        }}
                                      >
                                        <Clock size={14} color="#2563EB" />
                                        <span>Làm thêm giờ (OT)</span>
                                      </button>

                                      <div style={{ height: 1, background: '#F1F5F9', margin: '4px 0' }} />

                                      <button
                                        type="button"
                                        style={{
                                          width: '100%',
                                          padding: '8px 12px',
                                          fontSize: 12.5,
                                          cursor: 'pointer',
                                          color: '#1E293B',
                                          background: 'none',
                                          border: 'none',
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: 8,
                                          textAlign: 'left',
                                          transition: 'background 0.12s ease',
                                        }}
                                        onMouseEnter={(e) => (e.currentTarget.style.background = '#F0FDFA')}
                                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                                        onClick={() => {
                                          setOpenMenuScheduleId(null);
                                          setHistoryModalScheduleId(att.id);
                                          setHistoryModalTitle(`${att.shiftName} - ${att.employeeName}`);
                                        }}
                                      >
                                        <History size={14} color="#64748B" />
                                        <span>Lịch sử các yêu cầu của ca</span>
                                      </button>
                                    </div>
                                    )}
                                  </div>
                                )}
                              </div>
                            );
                          })}

                          {dayRecords.length === 0 && (
                            <div style={{ fontSize: 11, color: '#CBD5E1', textAlign: 'center', padding: 8 }}>
                              -
                            </div>
                          )}
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* ─── CHÚ THÍCH TRẠNG THÁI CHẤM CÔNG (LEGEND) ─── */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 16 }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 28,
            background: '#FFFFFF',
            border: '1px solid #E2E8F0',
            borderRadius: 6,
            padding: '8px 24px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.04)',
            fontSize: 13,
            color: '#334155',
            flexWrap: 'wrap',
          }}
        >
          {/* Đúng giờ */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: '#2563EB',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={11} strokeWidth={3} />
            </span>
            <span style={{ fontWeight: 500 }}>Đúng giờ</span>
          </div>

          {/* Đi muộn / Về sớm */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: '#A855F7',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={11} strokeWidth={3} />
            </span>
            <span style={{ fontWeight: 500 }}>Đi muộn / Về sớm</span>
          </div>

          {/* Chấm công thiếu */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: '#EF4444',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={11} strokeWidth={3} />
            </span>
            <span style={{ fontWeight: 500 }}>Chấm công thiếu</span>
          </div>

          {/* Chưa chấm công */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: '#F97316',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={11} strokeWidth={3} />
            </span>
            <span style={{ fontWeight: 500 }}>Chưa chấm công</span>
          </div>

          {/* Nghỉ làm */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span
              style={{
                width: 17,
                height: 17,
                borderRadius: '50%',
                background: '#94A3B8',
                color: '#FFFFFF',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Check size={11} strokeWidth={3} />
            </span>
            <span style={{ fontWeight: 500 }}>Nghỉ làm</span>
          </div>
        </div>
      </div>

      {/* Modal chi tiết chấm công */}
      <AttendanceDetailModal
        isOpen={!!selectedRecord}
        onClose={() => setSelectedRecord(null)}
        record={selectedRecord}
        onUpdateStatus={handleUpdateRecordStatus}
        onSaved={fetchAttendanceData}
        isReadOnly={(isEmployeeRole && !isStoreOwnerOrAdmin) || detailModalMode === 'view'}
        onRequestIncident={(rec: any, type: any) => {
          setSelectedRecord(null);
          handleOpenCreateRequest(rec, type);
        }}
      />

      {/* Modal Duyệt chấm công */}
      <ApprovalRequestsModal
        isOpen={showApprovalModal}
        onClose={() => setShowApprovalModal(false)}
        branchId={activeBranch && activeBranch.id !== 'ALL' ? activeBranch.id : undefined}
        onSuccess={() => {
          fetchAttendanceData();
          fetchPendingApprovalCount();
          setNotification({
            isOpen: true,
            type: 'success',
            title: 'Đã xử lý yêu cầu',
            message: 'Trạng thái phiếu yêu cầu đã được cập nhật vào hệ thống.',
          });
        }}
      />

      {/* Modal Tạo yêu cầu (Xin nghỉ, Đổi ca, Sự cố FaceID, Làm thêm giờ OT) */}
      {requestModalSchedule && (
        <CreateScheduleRequestModal
          isOpen={showCreateRequestModal}
          onClose={() => {
            setShowCreateRequestModal(false);
            setRequestModalSchedule(null);
          }}
          schedule={requestModalSchedule}
          initialType={requestModalInitialType}
          onSuccess={() => {
            fetchAttendanceData();
          }}
        />
      )}

      {/* Modal Lịch sử yêu cầu của ca */}
      {historyModalScheduleId && (
        <ScheduleRequestsHistoryModal
          isOpen={!!historyModalScheduleId}
          onClose={() => setHistoryModalScheduleId(null)}
          scheduleId={historyModalScheduleId}
          shiftTitle={historyModalTitle}
          onChanged={fetchAttendanceData}
        />
      )}

      {/* Modal Chấm công AI FaceID */}
      <FaceIdAttendanceModal
        isOpen={isFaceIdModalOpen}
        onClose={() => setIsFaceIdModalOpen(false)}
        branchId={(activeBranch && activeBranch.id !== 'ALL' ? activeBranch.id : branches[0]?.id) || ''}
        branchName={
          activeBranch && activeBranch.id !== 'ALL'
            ? activeBranch.name
            : branches[0]?.name
        }
        onSuccess={() => {
          window.dispatchEvent(new CustomEvent('pos-attendance-updated'));
          fetchAttendanceData();
        }}
      />

      {notification && (
        <NotificationModal
          isOpen={notification.isOpen}
          onClose={() => setNotification(null)}
          type={notification.type}
          title={notification.title}
          message={notification.message}
        />
      )}
    </div>
  );
};
