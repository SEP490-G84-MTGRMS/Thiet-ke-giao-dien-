import { register } from '../router';
import {
  fail,
  find,
  insert,
  list,
  ok,
  paginate,
  registerSeed,
  remove,
  saveDb,
  update,
} from '../db';
import { seedEmployee } from '../seed/employee';
import { DEMO_TENANT_ID } from '../seed/core';
import {
  formatLocalDateIso,
  getVietnamNow,
  getVietnamTodayIso,
  matchesAnyVietnameseSearch,
} from '../../features/employee/lib/vietnamTime';
import type {
  EmployeeBackendDetailDto,
  EmployeeBackendSummaryDto,
} from '../../features/employee/lib/employeeMapper';
import type { ShiftConfigDto } from '../../features/employee/api/shiftConfigApi';
import type { AttendancePolicyDto } from '../../features/employee/api/attendancePolicyApi';
import type { ScheduleResponse } from '../../features/employee/api/scheduleApi';
import type {
  PayslipResponse,
  PayslipSummaryDto,
} from '../../features/employee/api/payslipApi';
import {
  ScheduleApprovalStatus,
  ScheduleRequestType,
  type ScheduleApprovalRequestDto,
} from '../../features/employee/types/scheduleApprovalTypes';

registerSeed(seedEmployee);

const SESSION_KEY = 'mtgrms_demo_session';
const DAY_KEYS: Array<'CN' | 'T2' | 'T3' | 'T4' | 'T5' | 'T6' | 'T7'> = [
  'CN',
  'T2',
  'T3',
  'T4',
  'T5',
  'T6',
  'T7',
];

function genId(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function toArrayParam(val: any): string[] {
  if (!val) return [];
  if (Array.isArray(val)) return val.map((v) => String(v).trim()).filter(Boolean);
  return String(val)
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
}

function normalizeTimeHms(timeStr?: string | null, fallback = '08:00:00'): string {
  if (!timeStr) return fallback;
  const clean = timeStr.trim();
  if (/^\d{2}:\d{2}:\d{2}$/.test(clean)) return clean;
  if (/^\d{2}:\d{2}$/.test(clean)) return `${clean}:00`;
  return fallback;
}

function timeToMinutes(timeStr?: string | null): number {
  if (!timeStr) return 0;
  const parts = timeStr.split(':').map(Number);
  const hh = Number.isFinite(parts[0]) ? parts[0] : 0;
  const mm = Number.isFinite(parts[1]) ? parts[1] : 0;
  return hh * 60 + mm;
}

function computeDurationHours(startTime: string, endTime: string): number {
  const s = timeToMinutes(startTime);
  const e = timeToMinutes(endTime);
  let diff = e - s;
  if (diff <= 0) diff += 24 * 60;
  return Math.round((diff / 60) * 100) / 100;
}

function parseLocalIsoDate(isoDate: string): Date {
  const clean = isoDate.slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function getCurrentVietnamTimeHms(): string {
  const vn = getVietnamNow();
  const hh = String(vn.getHours()).padStart(2, '0');
  const mm = String(vn.getMinutes()).padStart(2, '0');
  const ss = String(vn.getSeconds()).padStart(2, '0');
  return `${hh}:${mm}:${ss}`;
}

function findBranch(branchId?: string | null): any | undefined {
  if (!branchId) return undefined;
  return find('branches', branchId);
}

function getBranchName(branchId?: string | null, fallback?: string | null): string {
  const branch = findBranch(branchId);
  return branch?.name || fallback || 'Chi nhánh Quận 1 (Trung tâm)';
}

function getCurrentUserFromStorage(): any | undefined {
  try {
    const userId = localStorage.getItem(SESSION_KEY);
    if (userId) {
      const found = find('users', userId);
      if (found) return found;
    }
    const rawAuthUser = localStorage.getItem('auth_user');
    if (rawAuthUser) {
      const parsed = JSON.parse(rawAuthUser);
      if (parsed?.id) {
        return find('users', parsed.id) || parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return undefined;
}

function getCurrentEmployeeActor(): any | undefined {
  const user = getCurrentUserFromStorage();
  const employees = list<any>('employees');
  if (!user) return undefined;
  return employees.find(
    (e) =>
      String(e.id) === String(user.id) ||
      (e.userId && String(e.userId) === String(user.id)) ||
      (e.email && user.email && e.email.toLowerCase() === String(user.email).toLowerCase()) ||
      (e.userName && user.username && e.userName.toLowerCase() === String(user.username).toLowerCase())
  );
}

function normalizeEmployeeStatus(status?: string | null, isActive?: boolean): string {
  if (typeof isActive === 'boolean' && !isActive) return 'Inactive';
  const lower = (status || 'Active').toLowerCase();
  return lower === 'inactive' ? 'Inactive' : 'Active';
}

function toEmployeeSummaryDto(emp: any): EmployeeBackendSummaryDto {
  const branchId = emp.branchId || (Array.isArray(emp.branchIds) ? emp.branchIds[0] : '') || '';
  const branchName = getBranchName(branchId, emp.branchName);
  const salaryType = (emp.salaryType || 'monthly').toLowerCase();
  const baseRate =
    emp.baseRate ??
    (salaryType === 'hourly' ? emp.hourlyRate : undefined) ??
    emp.baseSalary ??
    0;

  return {
    id: emp.id,
    employeeCode: emp.employeeCode || emp.code || 'NV-000',
    fullName: emp.fullName || '',
    phone: emp.phone || '',
    email: emp.email || '',
    avatarUrl: emp.avatarUrl || '',
    address: emp.address || '',
    startDate: emp.startDate || emp.hireDate || '',
    note: emp.note || emp.position || '',
    branchId,
    branchName,
    status: normalizeEmployeeStatus(emp.status, emp.isActive),
    salaryType,
    baseRate,
    hasLaborContract: Boolean(emp.hasLaborContract),
    insuranceBaseSalary: emp.insuranceBaseSalary ?? null,
    otWeekday: emp.otWeekday || '150%',
    otSunday: emp.otSunday || '200%',
    debtAmount: emp.debtAmount ?? 0,
    userId: emp.userId || (String(emp.id).startsWith('user-') ? emp.id : undefined),
    userName: emp.userName || (String(emp.id).startsWith('user-') ? emp.email : undefined),
    createdAt: emp.createdAt || emp.hireDate || new Date().toISOString(),
    hasFaceId: Boolean(emp.faceDescriptor || emp.hasFaceId),
  };
}

function toEmployeeDetailDto(emp: any): EmployeeBackendDetailDto {
  const summary = toEmployeeSummaryDto(emp);
  const branchIds =
    Array.isArray(emp.branchIds) && emp.branchIds.length > 0
      ? emp.branchIds
      : summary.branchId
        ? [summary.branchId]
        : [];

  return {
    id: summary.id,
    employeeCode: summary.employeeCode,
    fullName: summary.fullName,
    citizenId: emp.citizenId || '079095001234',
    dateOfBirth: emp.dateOfBirth || '',
    gender: emp.gender || 'male',
    phone: summary.phone,
    email: summary.email,
    avatarUrl: summary.avatarUrl,
    faceDescriptor: emp.faceDescriptor ?? null,
    faceImageUrls: emp.faceImageUrls ?? null,
    address: summary.address,
    startDate: summary.startDate,
    note: summary.note,
    otWeekday: summary.otWeekday,
    otSunday: summary.otSunday,
    branchId: summary.branchId,
    branchName: summary.branchName,
    branchIds,
    userId: summary.userId,
    userName: summary.userName,
    role: emp.role || 'STAFF',
    salaryType: summary.salaryType,
    baseRate: summary.baseRate,
    hasLaborContract: summary.hasLaborContract,
    insuranceBaseSalary: summary.insuranceBaseSalary,
    allowances: Array.isArray(emp.allowances) ? emp.allowances : [],
    debtAmount: summary.debtAmount ?? 0,
    status: summary.status,
    bankAccountNumber: emp.bankAccountNumber || '',
    bankName: emp.bankName || '',
    bankAccountHolder: emp.bankAccountHolder || '',
    createdAt: summary.createdAt,
    updatedAt: emp.updatedAt || summary.createdAt,
  };
}

function getOrBuildPolicyForBranch(branchId: string): AttendancePolicyDto {
  const policies = list<AttendancePolicyDto>('attendancePolicies');
  const existing = policies.find((p) => p.branchId === branchId);
  if (existing) return existing;

  return {
    id: `policy-${branchId}`,
    branchId,
    branchName: getBranchName(branchId),
    standardDayHours: 8,
    isConvertHoursToDays: false,
    conversionRulesJson: JSON.stringify([
      {
        id: 'rule-1',
        type: 'range',
        fromHours: 1,
        fromMinutes: 0,
        toHours: 4,
        toMinutes: 30,
        workUnits: 0.5,
        workUnitsLabel: '0.5 công',
      },
      {
        id: 'rule-2',
        type: 'gte',
        fromHours: 4,
        fromMinutes: 30,
        workUnits: 1,
        workUnitsLabel: '1 công',
      },
    ]),
    enableLateThreshold: true,
    lateThresholdMinutes: 10,
    enableEarlyLeaveThreshold: true,
    earlyLeaveThresholdMinutes: 10,
    isCustomized: false,
  };
}

function computeWorkUnits(hours: number, policy: AttendancePolicyDto): number {
  if (hours <= 0) return 0;
  if (policy.isConvertHoursToDays && policy.conversionRulesJson) {
    try {
      const rules = JSON.parse(policy.conversionRulesJson);
      if (Array.isArray(rules)) {
        const mins = Math.round(hours * 60);
        for (const r of rules) {
          const fromMins = (r.fromHours ?? 0) * 60 + (r.fromMinutes ?? 0);
          if (r.type === 'gte') {
            if (mins >= fromMins) return Number(r.workUnits) || 1;
          } else {
            const toMins = (r.toHours ?? 24) * 60 + (r.toMinutes ?? 0);
            if (mins >= fromMins && mins < toMins) return Number(r.workUnits) || 0.5;
          }
        }
      }
    } catch {
      // fallback below
    }
  }
  const std = policy.standardDayHours > 0 ? policy.standardDayHours : 8;
  return Math.min(1, Math.round((hours / std) * 100) / 100);
}

function computeAttendanceMetrics(
  plannedStart: string,
  plannedEnd: string,
  checkInTime: string | null | undefined,
  checkOutTime: string | null | undefined,
  policy: AttendancePolicyDto
) {
  let lateMinutes = 0;
  let earlyLeaveMinutes = 0;
  let actualWorkHours = 0;
  let overtimeMinutes = 0;

  const pStartMin = timeToMinutes(plannedStart);
  let pEndMin = timeToMinutes(plannedEnd);
  if (pEndMin <= pStartMin) pEndMin += 24 * 60;

  if (checkInTime) {
    const inMin = timeToMinutes(checkInTime);
    const rawLate = inMin - pStartMin;
    const threshold = policy.enableLateThreshold ? policy.lateThresholdMinutes : 0;
    if (rawLate > threshold) {
      lateMinutes = rawLate;
    }
  }

  if (checkInTime && checkOutTime) {
    const inMin = timeToMinutes(checkInTime);
    let outMin = timeToMinutes(checkOutTime);
    if (outMin < inMin) outMin += 24 * 60;

    const workedMins = Math.max(0, outMin - inMin);
    actualWorkHours = Math.round((workedMins / 60) * 100) / 100;

    const rawEarly = pEndMin - outMin;
    const earlyThreshold = policy.enableEarlyLeaveThreshold ? policy.earlyLeaveThresholdMinutes : 0;
    if (rawEarly > earlyThreshold) {
      earlyLeaveMinutes = rawEarly;
    }

    if (outMin > pEndMin) {
      overtimeMinutes = outMin - pEndMin;
    }
  }

  const workUnits = checkInTime && checkOutTime ? computeWorkUnits(actualWorkHours, policy) : 0;

  return {
    lateMinutes,
    earlyLeaveMinutes,
    actualWorkHours,
    overtimeMinutes,
    workUnits,
  };
}

function syncAttendanceRecordFromSchedule(schedule: ScheduleResponse) {
  const records = list<any>('attendanceRecords');
  const idx = records.findIndex((r) => r.scheduleId === schedule.id);

  if (!schedule.checkInTime && schedule.status !== 'OnLeave') {
    if (idx >= 0) {
      records.splice(idx, 1);
    }
    saveDb();
    return;
  }

  const entry = {
    id: idx >= 0 ? records[idx].id : `att-${schedule.id}`,
    scheduleId: schedule.id,
    employeeId: schedule.employeeId,
    employeeCode: schedule.employeeCode,
    employeeName: schedule.employeeName,
    branchId: schedule.branchId,
    branchName: schedule.branchName,
    shiftConfigId: schedule.shiftConfigId,
    shiftCode: schedule.shiftCode,
    shiftName: schedule.shiftName,
    workDate: schedule.workDate,
    plannedStartTime: schedule.plannedStartTime,
    plannedEndTime: schedule.plannedEndTime,
    checkInTime: schedule.checkInTime,
    checkOutTime: schedule.checkOutTime,
    checkInMethod: schedule.checkInMethod,
    checkOutMethod: schedule.checkOutMethod,
    lateMinutes: schedule.lateMinutes,
    earlyLeaveMinutes: schedule.earlyLeaveMinutes,
    overtimeMinutes: schedule.overtimeMinutes,
    actualWorkHours: schedule.actualWorkHours,
    workUnits: schedule.workUnits ?? 0,
    status: schedule.status,
  };

  if (idx >= 0) {
    records[idx] = entry;
  } else {
    records.unshift(entry);
  }
  saveDb();
}

function buildScheduleFromPayload(item: any, defaultBranchId?: string): ScheduleResponse {
  const emp = find<any>('employees', item.employeeId);
  const empDto = emp ? toEmployeeDetailDto(emp) : null;
  const branchId = item.branchId || defaultBranchId || empDto?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const branchName = getBranchName(branchId, empDto?.branchName);

  const shiftCfg = item.shiftConfigId
    ? find<ShiftConfigDto>('shiftConfigs', item.shiftConfigId)
    : undefined;

  const plannedStartTime = normalizeTimeHms(
    item.plannedStartTime || shiftCfg?.startTime,
    '08:00:00'
  );
  const plannedEndTime = normalizeTimeHms(
    item.plannedEndTime || shiftCfg?.endTime,
    '17:00:00'
  );
  const durationHours =
    item.durationHours ??
    shiftCfg?.durationHours ??
    computeDurationHours(plannedStartTime, plannedEndTime);

  return {
    id: genId('sched'),
    employeeId: item.employeeId,
    employeeCode: empDto?.employeeCode || item.employeeCode || 'NV',
    employeeName: empDto?.fullName || item.employeeName || 'Nhân viên',
    employeeAvatarUrl: empDto?.avatarUrl || null,
    branchId,
    branchName,
    shiftConfigId: item.shiftConfigId ?? shiftCfg?.id ?? null,
    workDate: String(item.workDate).slice(0, 10),
    shiftCode: item.shiftCode || shiftCfg?.shiftCode || 'CA-CUSTOM',
    shiftName: item.shiftName || shiftCfg?.shiftName || 'Ca làm việc',
    plannedStartTime,
    plannedEndTime,
    durationHours,
    isCheckInNextDay: Boolean(item.isCheckInNextDay ?? shiftCfg?.isCheckInNextDay),
    checkInTime: null,
    checkOutTime: null,
    checkInMethod: null,
    checkInFaceImageUrl: null,
    faceMatchScore: null,
    checkOutMethod: null,
    checkOutFaceImageUrl: null,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 0,
    actualWorkHours: 0,
    status: item.status || 'Published',
    approvalType: null,
    approvalStatus: 'None',
    approvalReason: null,
    approvedBy: null,
    approvedAt: null,
    createdAt: new Date().toISOString(),
    workUnits: 0,
  };
}

function toPayslipSummary(p: PayslipResponse): PayslipSummaryDto {
  return {
    id: p.id,
    payslipCode: p.payslipCode,
    periodMonth: p.periodMonth,
    branchId: p.branchId,
    branchName: p.branchName,
    employeeId: p.employeeId,
    employeeCode: p.employeeCode,
    employeeName: p.employeeName,
    salaryType: p.salaryType,
    workedDays: p.workedDays,
    totalWorkHours: p.totalWorkHours,
    totalEarnings: p.totalEarnings,
    totalDeductions: p.totalDeductions,
    netSalary: p.netSalary,
    status: p.status,
    paidAt: p.paidAt,
    paymentMethod: p.paymentMethod,
    cashbookVoucherCode: p.cashbookVoucherCode,
    approvedAt: p.approvedAt,
    approvedBy: p.approvedBy,
  };
}

function normalizeSalaryTypeCode(salaryType: string | number | undefined): 1 | 2 | 3 {
  if (salaryType === 2 || salaryType === '2' || String(salaryType).toLowerCase() === 'hourly') return 2;
  if (salaryType === 3 || salaryType === '3' || String(salaryType).toLowerCase() === 'shift') return 3;
  return 1;
}

function generateOrRecalculatePayslips(
  body: any,
  preservePaid: boolean
): PayslipResponse[] {
  const periodMonth = String(body?.periodMonth || '').trim();
  const branchIdFilter =
    body?.branchId && body.branchId !== 'ALL' && body.branchId !== 'all'
      ? String(body.branchId)
      : undefined;
  const salaryTypeFilter =
    body?.salaryTypeFilter !== undefined && body?.salaryTypeFilter !== null && body?.salaryTypeFilter !== 'ALL'
      ? normalizeSalaryTypeCode(body.salaryTypeFilter)
      : undefined;
  const note = body?.note ? String(body.note) : undefined;

  const allSchedules = list<ScheduleResponse>('workSchedules').filter((s) => {
    if (!s.workDate || !s.workDate.startsWith(periodMonth)) return false;
    if (branchIdFilter && s.branchId !== branchIdFilter) return false;
    const isCancelled = (s.status || '').toLowerCase() === 'cancelled';
    const isUnpaidLeave = (s.approvalType || '').toUpperCase() === 'UNPAID_LEAVE';
    return !isCancelled || isUnpaidLeave;
  });

  const schedulesByEmp = new Map<string, ScheduleResponse[]>();
  for (const s of allSchedules) {
    const arr = schedulesByEmp.get(s.employeeId) || [];
    arr.push(s);
    schedulesByEmp.set(s.employeeId, arr);
  }

  const allPayslips = list<PayslipResponse>('payslips');
  const actor = getCurrentUserFromStorage();
  const approvedBy = actor?.fullName || 'Trần Minh Chủ Tiệm';
  const nowIso = new Date().toISOString();
  const results: PayslipResponse[] = [];

  for (const [employeeId, empSchedules] of schedulesByEmp.entries()) {
    const empRaw = find<any>('employees', employeeId);
    if (!empRaw) continue;
    const emp = toEmployeeDetailDto(empRaw);
    const empSalaryType = normalizeSalaryTypeCode(emp.salaryType);

    if (salaryTypeFilter && empSalaryType !== salaryTypeFilter) continue;

    const targetBranchId = branchIdFilter || emp.branchId || empSchedules[0]?.branchId || 'b1000000-0000-4000-8000-000000000001';
    const branchName = getBranchName(targetBranchId, emp.branchName);
    const policy = getOrBuildPolicyForBranch(targetBranchId);
    const standardDayHours = policy.standardDayHours > 0 ? policy.standardDayHours : 8;
    const standardDays = 26;

    const existingIdx = allPayslips.findIndex(
      (p) =>
        p.employeeId === employeeId &&
        p.periodMonth === periodMonth &&
        (!branchIdFilter || p.branchId === targetBranchId)
    );
    const existing = existingIdx >= 0 ? allPayslips[existingIdx] : undefined;

    if (existing && preservePaid && (existing.status === 3 || String(existing.status).toUpperCase() === 'PAID')) {
      results.push(existing);
      continue;
    }

    let workedDays = 0;
    let totalWorkHours = 0;
    let totalShifts = 0;
    let totalOvertimeMinutes = 0;
    let paidLeaveDays = 0;
    let unpaidLeaveDays = 0;
    let totalLateMinutes = 0;
    let totalEarlyLeaveMinutes = 0;

    for (const s of empSchedules) {
      const approvalUpper = (s.approvalType || '').toUpperCase();
      const methodUpper = (s.checkInMethod || '').toUpperCase();
      if (approvalUpper === 'PAID_LEAVE' || methodUpper === 'MANUAL_PAID_LEAVE') {
        paidLeaveDays += 1;
        workedDays += 1;
        continue;
      }
      if (approvalUpper === 'UNPAID_LEAVE' || methodUpper === 'MANUAL_UNPAID_LEAVE') {
        unpaidLeaveDays += 1;
        continue;
      }
      if (s.checkInTime || s.status === 'Completed' || s.status === 'InProgress') {
        totalShifts += 1;
        const hrs = s.actualWorkHours > 0 ? s.actualWorkHours : s.durationHours;
        totalWorkHours += hrs;
        workedDays += s.workUnits && s.workUnits > 0 ? s.workUnits : Math.min(1, hrs / standardDayHours);
        totalOvertimeMinutes += s.overtimeMinutes || 0;
        totalLateMinutes += s.lateMinutes || 0;
        totalEarlyLeaveMinutes += s.earlyLeaveMinutes || 0;
      }
    }

    // For demo: if employee only has scheduled (not yet checked-in) future shifts this month, credit planned shifts so payroll preview isn't 0
    if (totalShifts === 0 && paidLeaveDays === 0 && empSchedules.length > 0) {
      for (const s of empSchedules) {
        if ((s.status || '').toLowerCase() !== 'cancelled') {
          totalShifts += 1;
          totalWorkHours += s.durationHours || standardDayHours;
          workedDays += 1;
        }
      }
    }

    workedDays = Math.round(workedDays * 100) / 100;
    totalWorkHours = Math.round(totalWorkHours * 100) / 100;
    const otHours = Math.round((totalOvertimeMinutes / 60) * 100) / 100;

    const baseRate = emp.baseRate || 0;
    let baseSalaryEarned = 0;
    let hourlyBase = 0;

    if (empSalaryType === 1) {
      baseSalaryEarned = Math.round((baseRate / standardDays) * workedDays);
      hourlyBase = baseRate / (standardDays * standardDayHours);
    } else if (empSalaryType === 2) {
      baseSalaryEarned = Math.round(baseRate * totalWorkHours);
      hourlyBase = baseRate;
    } else {
      baseSalaryEarned = Math.round(baseRate * totalShifts);
      hourlyBase = baseRate / standardDayHours;
    }

    const otFactor = parseFloat(String(emp.otWeekday || '150').replace('%', '')) / 100 || 1.5;
    const overtimePay = Math.round(otHours * hourlyBase * otFactor);

    const allowances = (emp.allowances || []).map((a) => ({ name: a.name, amount: a.amount }));
    const totalAllowance = allowances.reduce((sum, a) => sum + (Number(a.amount) || 0), 0);
    const totalEarnings = baseSalaryEarned + overtimePay + totalAllowance;

    const insBase = emp.hasLaborContract && empSalaryType === 1 ? (emp.insuranceBaseSalary ?? baseRate) : 0;
    const bhxhAmount = Math.round(insBase * 0.08);
    const bhytAmount = Math.round(insBase * 0.015);
    const bhtnAmount = Math.round(insBase * 0.01);
    const socialInsurance = bhxhAmount + bhytAmount + bhtnAmount;
    const advanceDeduction = existing?.advanceDeduction ?? 0;
    const totalDeductions = socialInsurance + advanceDeduction;
    const netSalary = Math.max(0, totalEarnings - totalDeductions);

    const nextPayslip: PayslipResponse = {
      id: existing?.id || genId('ps'),
      payslipCode:
        existing?.payslipCode ||
        `PL-${periodMonth.replace('-', '')}-${String(allPayslips.length + results.length + 1).padStart(3, '0')}`,
      periodMonth,
      branchId: targetBranchId,
      branchName,
      employeeId,
      employeeCode: emp.employeeCode,
      employeeName: emp.fullName,
      salaryType: empSalaryType,
      baseRate,
      standardDays,
      standardDayHours,
      workedDays,
      totalWorkHours,
      totalShifts,
      otHours,
      paidLeaveDays,
      unpaidLeaveDays,
      totalLateMinutes,
      totalEarlyLeaveMinutes,
      baseSalaryEarned,
      overtimePay,
      totalAllowance,
      allowancesDetailJson: JSON.stringify(allowances),
      totalEarnings,
      advanceDeduction,
      remainingDebt: Math.max(0, totalDeductions - totalEarnings),
      socialInsurance,
      insuranceBaseSalary: insBase || undefined,
      bhxhAmount,
      bhytAmount,
      bhtnAmount,
      totalDeductions,
      netSalary,
      status: 1,
      paidAt: null,
      paymentMethod: null,
      paidBy: null,
      bankAccountNumber: emp.bankAccountNumber || null,
      bankName: emp.bankName || null,
      bankAccountHolder: emp.bankAccountHolder || null,
      cashbookEntryId: null,
      cashbookVoucherCode: null,
      note: note ?? existing?.note ?? `Bảng lương kỳ ${periodMonth}`,
      approvedBy,
      approvedAt: nowIso,
      createdAt: existing?.createdAt || nowIso,
      otWeekday: emp.otWeekday || '150%',
      otSunday: emp.otSunday || '200%',
    };

    if (existingIdx >= 0) {
      allPayslips[existingIdx] = nextPayslip;
    } else {
      allPayslips.unshift(nextPayslip);
    }
    results.push(nextPayslip);
  }

  saveDb();
  return results;
}

// ============================================================================
// 1. EMPLOYEE ENDPOINTS (employeeApi.ts)
// ============================================================================

// GET /employees
register('GET', '/employees', ({ queryObject }) => {
  const keyword = queryObject.keyword ? String(queryObject.keyword) : '';
  const branchIds = toArrayParam(queryObject.branchIds);
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const status = queryObject.status ? String(queryObject.status).toLowerCase() : '';
  const salaryType = queryObject.salaryType ? String(queryObject.salaryType).toLowerCase() : '';
  const page = Number(queryObject.page) || 1;
  const pageSize = Number(queryObject.pageSize) || 20;

  let items = list<any>('employees').map(toEmployeeSummaryDto);

  if (keyword) {
    items = items.filter((e) =>
      matchesAnyVietnameseSearch([e.fullName, e.employeeCode, e.phone, e.email], keyword)
    );
  }

  if (branchIds.length > 0) {
    items = items.filter((e) => {
      const raw = find<any>('employees', e.id);
      const empBranches: string[] = Array.isArray(raw?.branchIds) && raw.branchIds.length > 0
        ? raw.branchIds
        : [e.branchId];
      return branchIds.some((bid) => empBranches.includes(bid));
    });
  } else if (branchId && branchId !== 'all') {
    items = items.filter((e) => {
      const raw = find<any>('employees', e.id);
      const empBranches: string[] = Array.isArray(raw?.branchIds) && raw.branchIds.length > 0
        ? raw.branchIds
        : [e.branchId];
      return empBranches.includes(branchId);
    });
  }

  if (status && status !== 'all') {
    items = items.filter((e) => e.status.toLowerCase() === status);
  }

  if (salaryType && salaryType !== 'all') {
    items = items.filter((e) => e.salaryType.toLowerCase() === salaryType);
  }

  return ok(paginate(items, page, pageSize));
});

// GET /employees/me (must be registered BEFORE /employees/:id)
register('GET', '/employees/me', () => {
  const actor = getCurrentEmployeeActor();
  if (!actor) {
    return fail(404, 'Không tìm thấy hồ sơ nhân viên cho tài khoản hiện tại.', 'NOT_FOUND');
  }
  return ok(toEmployeeDetailDto(actor));
});

// GET /employees/:id
register('GET', '/employees/:id', ({ params }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }
  return ok(toEmployeeDetailDto(emp));
});

// POST /employees
register('POST', '/employees', ({ body }) => {
  if (!body?.fullName || !body?.phone) {
    return fail(400, 'Họ tên và số điện thoại là bắt buộc.', 'VALIDATION_ERROR');
  }

  const employees = list<any>('employees');
  const nextSeq = employees.length + 1;
  const employeeCode = (body.employeeCode || `NV-${String(nextSeq).padStart(3, '0')}`).toUpperCase();

  if (
    employees.some(
      (e) => (e.employeeCode || e.code || '').toUpperCase() === employeeCode
    )
  ) {
    return fail(400, `Mã nhân viên ${employeeCode} đã tồn tại.`, 'DUPLICATE_CODE');
  }

  const branchId = body.branchId || 'b1000000-0000-4000-8000-000000000001';
  const branchName = getBranchName(branchId);
  const newId = genId('emp');
  let userId = body.userId;

  if (body.userName && body.password) {
    const newUserId = userId || genId('user');
    userId = newUserId;
    insert('users', {
      id: newUserId,
      username: body.userName.trim().toLowerCase(),
      email: body.email || `${body.userName.trim().toLowerCase()}@demo.vn`,
      password: body.password,
      fullName: body.fullName.trim(),
      roleName: body.role || 'STAFF',
      roleLabel: 'Nhân viên / Thu ngân',
      description: 'Tài khoản nhân viên',
      isAdmin: false,
      tenantId: DEMO_TENANT_ID,
      tenantName: 'Siêu thị Mini MT-Mart',
      branchId,
      phone: body.phone,
      isTwoFactorEnabled: false,
    });
  }

  const created = insert('employees', {
    id: newId,
    code: employeeCode,
    employeeCode,
    fullName: body.fullName.trim(),
    citizenId: body.citizenId || '',
    dateOfBirth: body.dateOfBirth || '',
    gender: body.gender || 'male',
    phone: body.phone.trim(),
    email: body.email || '',
    avatarUrl: body.avatarUrl || '',
    address: body.address || '',
    startDate: body.startDate || getVietnamTodayIso(),
    hireDate: body.startDate || getVietnamTodayIso(),
    note: body.note || '',
    otWeekday: body.otWeekday || '150%',
    otSunday: body.otSunday || '200%',
    branchId,
    branchName,
    branchIds: Array.isArray(body.branchIds) && body.branchIds.length > 0 ? body.branchIds : [branchId],
    salaryType: (body.salaryType || 'monthly').toLowerCase(),
    baseRate: Number(body.baseRate) || 0,
    baseSalary: Number(body.baseRate) || 0,
    hasLaborContract: Boolean(body.hasLaborContract),
    insuranceBaseSalary: body.insuranceBaseSalary ?? null,
    allowances: Array.isArray(body.allowances) ? body.allowances : [],
    bankAccountNumber: body.bankAccountNumber || '',
    bankName: body.bankName || '',
    bankAccountHolder: body.bankAccountHolder || '',
    faceDescriptor: body.faceDescriptor ?? null,
    faceImageUrls: body.faceImageUrls ?? null,
    hasFaceId: Boolean(body.faceDescriptor),
    userId,
    userName: body.userName || undefined,
    role: body.role || 'STAFF',
    debtAmount: 0,
    status: 'Active',
    isActive: true,
  });

  return ok(toEmployeeDetailDto(created), 'Tạo nhân viên thành công.');
});

// PUT /employees/:id
register('PUT', '/employees/:id', ({ params, body }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }

  const branchId = body?.branchId || emp.branchId;
  const branchName = getBranchName(branchId, emp.branchName);
  const salaryType = (body?.salaryType || emp.salaryType || 'monthly').toLowerCase();
  const baseRate = body?.baseRate !== undefined ? Number(body.baseRate) : (emp.baseRate ?? emp.baseSalary ?? 0);

  const updated = update<any>('employees', params.id, {
    employeeCode: body?.employeeCode || emp.employeeCode || emp.code,
    code: body?.employeeCode || emp.code || emp.employeeCode,
    fullName: body?.fullName ?? emp.fullName,
    citizenId: body?.citizenId ?? emp.citizenId,
    dateOfBirth: body?.dateOfBirth ?? emp.dateOfBirth,
    gender: body?.gender ?? emp.gender,
    phone: body?.phone ?? emp.phone,
    email: body?.email ?? emp.email,
    avatarUrl: body?.avatarUrl ?? emp.avatarUrl,
    address: body?.address ?? emp.address,
    startDate: body?.startDate ?? emp.startDate ?? emp.hireDate,
    note: body?.note ?? emp.note,
    otWeekday: body?.otWeekday ?? emp.otWeekday,
    otSunday: body?.otSunday ?? emp.otSunday,
    branchId,
    branchName,
    branchIds: Array.isArray(body?.branchIds) ? body.branchIds : (emp.branchIds || [branchId]),
    salaryType,
    baseRate,
    baseSalary: baseRate,
    hasLaborContract: body?.hasLaborContract ?? emp.hasLaborContract,
    insuranceBaseSalary:
      body?.insuranceBaseSalary !== undefined ? body.insuranceBaseSalary : emp.insuranceBaseSalary,
    allowances: Array.isArray(body?.allowances) ? body.allowances : emp.allowances,
    bankAccountNumber: body?.bankAccountNumber ?? emp.bankAccountNumber,
    bankName: body?.bankName ?? emp.bankName,
    bankAccountHolder: body?.bankAccountHolder ?? emp.bankAccountHolder,
    faceDescriptor:
      body?.faceDescriptor !== undefined ? body.faceDescriptor : emp.faceDescriptor,
    faceImageUrls:
      body?.faceImageUrls !== undefined ? body.faceImageUrls : emp.faceImageUrls,
    hasFaceId: Boolean(
      body?.faceDescriptor !== undefined ? body.faceDescriptor : emp.faceDescriptor || emp.hasFaceId
    ),
    userId: body?.userId ?? emp.userId,
    userName: body?.userName ?? emp.userName,
    role: body?.role ?? emp.role,
  });

  return ok(toEmployeeDetailDto(updated), 'Cập nhật nhân viên thành công.');
});

// PATCH /employees/:id/status
register('PATCH', '/employees/:id/status', ({ params, body }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }
  const nextStatus = body?.status === 'inactive' ? 'Inactive' : 'Active';
  const updated = update<any>('employees', params.id, {
    status: nextStatus,
    isActive: nextStatus === 'Active',
  });
  return ok({ id: params.id, status: updated?.status || nextStatus }, 'Cập nhật trạng thái thành công.');
});

// POST /employees/:id/identity-account
register('POST', '/employees/:id/identity-account', ({ params, body }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }

  const username = String(body?.username || '').trim().toLowerCase();
  if (!username) {
    return fail(400, 'Tên đăng nhập không được để trống.', 'VALIDATION_ERROR');
  }

  const users = list<any>('users');
  const conflict = users.find(
    (u) =>
      String(u.username || '').toLowerCase() === username &&
      String(u.id) !== String(emp.userId || emp.id)
  );
  if (conflict) {
    return fail(400, `Tên đăng nhập "${username}" đã được sử dụng.`, 'DUPLICATE_USERNAME');
  }

  const role = body?.role || 'STAFF';
  const userId = emp.userId || genId('user');
  const existingUser = find<any>('users', userId);

  if (existingUser) {
    update('users', userId, {
      username,
      password: body?.password || existingUser.password,
      fullName: body?.displayName || emp.fullName,
      roleName: role,
    });
  } else {
    insert('users', {
      id: userId,
      username,
      email: emp.email || `${username}@demo.vn`,
      password: body?.password || 'Demo@123',
      fullName: body?.displayName || emp.fullName,
      roleName: role,
      roleLabel: role === 'STORE_OWNER' ? 'Chủ cửa hàng' : 'Nhân viên / Thu ngân',
      description: 'Tài khoản nhân viên',
      isAdmin: false,
      tenantId: DEMO_TENANT_ID,
      tenantName: 'Siêu thị Mini MT-Mart',
      branchId: emp.branchId || 'b1000000-0000-4000-8000-000000000001',
      phone: emp.phone || '',
      isTwoFactorEnabled: false,
    });
  }

  update('employees', params.id, { userId, userName: username, role });

  return ok({
    userId,
    username,
    role,
    message: 'Cấp tài khoản đăng nhập thành công.',
  });
});

// PUT /employees/:id/identity-account
register('PUT', '/employees/:id/identity-account', ({ params, body }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }

  const username = String(body?.username || emp.userName || '').trim().toLowerCase();
  const role = body?.role || emp.role || 'STAFF';
  const userId = emp.userId || (String(emp.id).startsWith('user-') ? emp.id : genId('user'));
  const existingUser = find<any>('users', userId);

  if (existingUser) {
    update('users', userId, {
      username: username || existingUser.username,
      password: body?.password ? body.password : existingUser.password,
      fullName: body?.displayName || emp.fullName,
      roleName: role,
    });
  } else {
    insert('users', {
      id: userId,
      username,
      email: emp.email || `${username}@demo.vn`,
      password: body?.password || 'Demo@123',
      fullName: body?.displayName || emp.fullName,
      roleName: role,
      roleLabel: 'Nhân viên / Thu ngân',
      description: 'Tài khoản nhân viên',
      isAdmin: false,
      tenantId: DEMO_TENANT_ID,
      tenantName: 'Siêu thị Mini MT-Mart',
      branchId: emp.branchId || 'b1000000-0000-4000-8000-000000000001',
      phone: emp.phone || '',
      isTwoFactorEnabled: false,
    });
  }

  update('employees', params.id, { userId, userName: username, role });

  return ok({
    userId,
    username,
    role,
    message: 'Cập nhật tài khoản đăng nhập thành công.',
  });
});

// DELETE /employees/:id
register('DELETE', '/employees/:id', ({ params }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }

  const hasHistory =
    list<ScheduleResponse>('workSchedules').some((s) => s.employeeId === params.id) ||
    list<PayslipResponse>('payslips').some((p) => p.employeeId === params.id);

  if (hasHistory) {
    update('employees', params.id, { status: 'Inactive', isActive: false });
    return ok({
      action: 'deactivated',
      status: 'inactive',
      message: 'Nhân viên đã có dữ liệu công/lương nên được chuyển sang trạng thái ngừng làm việc.',
    });
  }

  remove('employees', params.id);
  return ok({
    action: 'deleted',
    message: 'Đã xóa nhân viên thành công.',
  });
});

// POST /employees/:id/face-descriptor
register('POST', '/employees/:id/face-descriptor', ({ params, body }) => {
  const emp = find<any>('employees', params.id);
  if (!emp) {
    return fail(404, 'Không tìm thấy nhân viên.', 'NOT_FOUND');
  }
  update('employees', params.id, {
    faceDescriptor: body?.faceDescriptor ?? null,
    faceImageUrls: body?.faceImageUrls ?? emp.faceImageUrls ?? null,
    hasFaceId: Boolean(body?.faceDescriptor),
  });
  return ok(true, 'Đăng ký khuôn mặt FaceID thành công.');
});

// GET /branches
register('GET', '/branches', ({ queryObject }) => {
  const branches = list<any>('branches');
  if (queryObject.page || queryObject.pageSize) {
    const page = Number(queryObject.page) || 1;
    const pageSize = Number(queryObject.pageSize) || 100;
    return ok(paginate(branches, page, pageSize));
  }
  return ok(branches);
});

// ============================================================================
// 2. SHIFT CONFIG ENDPOINTS (shiftConfigApi.ts)
// ============================================================================

// GET /shift-configs
register('GET', '/shift-configs', ({ queryObject }) => {
  const keyword = queryObject.keyword ? String(queryObject.keyword) : '';
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const branchIds = toArrayParam(queryObject.branchIds);
  const hasIsActive =
    queryObject.isActive !== undefined && queryObject.isActive !== '' && queryObject.isActive !== null;
  const isActiveBool =
    queryObject.isActive === true || String(queryObject.isActive).toLowerCase() === 'true';

  const page = Number(queryObject.page) || 1;
  const pageSize = Number(queryObject.pageSize) || 20;

  let items = list<ShiftConfigDto>('shiftConfigs');

  if (keyword) {
    items = items.filter((sc) =>
      matchesAnyVietnameseSearch([sc.shiftName, sc.shiftCode, sc.description], keyword)
    );
  }

  if (branchIds.length > 0) {
    items = items.filter((sc) => {
      const cfgBranches = sc.branchIds && sc.branchIds.length > 0 ? sc.branchIds : [sc.branchId];
      return branchIds.some((bid) => cfgBranches.includes(bid));
    });
  } else if (branchId && branchId !== 'all') {
    items = items.filter((sc) => {
      const cfgBranches = sc.branchIds && sc.branchIds.length > 0 ? sc.branchIds : [sc.branchId];
      return cfgBranches.includes(branchId);
    });
  }

  if (hasIsActive) {
    items = items.filter((sc) => Boolean(sc.isActive) === isActiveBool);
  }

  return ok(paginate(items, page, pageSize));
});

// GET /shift-configs/:id
register('GET', '/shift-configs/:id', ({ params }) => {
  const item = find<ShiftConfigDto>('shiftConfigs', params.id);
  if (!item) {
    return fail(404, 'Không tìm thấy cấu hình ca làm việc.', 'NOT_FOUND');
  }
  return ok(item);
});

// POST /shift-configs
register('POST', '/shift-configs', ({ body }) => {
  if (!body?.shiftName || !body?.startTime || !body?.endTime) {
    return fail(400, 'Tên ca, giờ bắt đầu và giờ kết thúc là bắt buộc.', 'VALIDATION_ERROR');
  }

  const branchIds: string[] =
    Array.isArray(body.branchIds) && body.branchIds.length > 0
      ? body.branchIds
      : body.branchId
        ? [body.branchId]
        : ['b1000000-0000-4000-8000-000000000001'];

  const startTime = normalizeTimeHms(body.startTime, '08:00:00');
  const endTime = normalizeTimeHms(body.endTime, '17:00:00');
  const durationHours = body.durationHours ?? computeDurationHours(startTime, endTime);
  const existing = list<ShiftConfigDto>('shiftConfigs');
  const shiftCode =
    body.shiftCode || `CA-${String(existing.length + 1).padStart(2, '0')}`;

  const created = insert<ShiftConfigDto>('shiftConfigs', {
    id: genId('shift'),
    branchId: branchIds[0],
    branchIds,
    branchName: getBranchName(branchIds[0]),
    branchNames: branchIds.map((bid) => getBranchName(bid)),
    shiftCode: shiftCode.toUpperCase(),
    shiftName: body.shiftName.trim(),
    startTime,
    endTime,
    durationHours,
    isCheckInNextDay:
      body.isCheckInNextDay ?? timeToMinutes(endTime) <= timeToMinutes(startTime),
    description: body.description || null,
    isActive: body.isActive !== undefined ? Boolean(body.isActive) : true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return ok(created, 'Tạo ca làm việc thành công.');
});

// PUT /shift-configs/:id
register('PUT', '/shift-configs/:id', ({ params, body }) => {
  const current = find<ShiftConfigDto>('shiftConfigs', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy cấu hình ca làm việc.', 'NOT_FOUND');
  }

  const branchIds: string[] =
    Array.isArray(body?.branchIds) && body.branchIds.length > 0
      ? body.branchIds
      : body?.branchId
        ? [body.branchId]
        : current.branchIds || [current.branchId];

  const startTime = normalizeTimeHms(body?.startTime || current.startTime);
  const endTime = normalizeTimeHms(body?.endTime || current.endTime);
  const durationHours =
    body?.durationHours ?? computeDurationHours(startTime, endTime);

  const updated = update<ShiftConfigDto>('shiftConfigs', params.id, {
    branchId: branchIds[0],
    branchIds,
    branchName: getBranchName(branchIds[0]),
    branchNames: branchIds.map((bid) => getBranchName(bid)),
    shiftCode: body?.shiftCode ? String(body.shiftCode).toUpperCase() : current.shiftCode,
    shiftName: body?.shiftName ? String(body.shiftName).trim() : current.shiftName,
    startTime,
    endTime,
    durationHours,
    isCheckInNextDay:
      body?.isCheckInNextDay ?? timeToMinutes(endTime) <= timeToMinutes(startTime),
    description: body?.description !== undefined ? body.description : current.description,
    isActive: body?.isActive !== undefined ? Boolean(body.isActive) : current.isActive,
  });

  return ok(updated, 'Cập nhật ca làm việc thành công.');
});

// PATCH /shift-configs/:id/status
register('PATCH', '/shift-configs/:id/status', ({ params, body }) => {
  const current = find<ShiftConfigDto>('shiftConfigs', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy cấu hình ca làm việc.', 'NOT_FOUND');
  }
  const updated = update<ShiftConfigDto>('shiftConfigs', params.id, {
    isActive: Boolean(body?.isActive),
  });
  return ok(updated, 'Cập nhật trạng thái ca thành công.');
});

// DELETE /shift-configs/:id
register('DELETE', '/shift-configs/:id', ({ params }) => {
  const current = find<ShiftConfigDto>('shiftConfigs', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy cấu hình ca làm việc.', 'NOT_FOUND');
  }
  remove('shiftConfigs', params.id);
  return ok(true, 'Đã xóa ca làm việc.');
});

// ============================================================================
// 3. ATTENDANCE POLICY ENDPOINTS (attendancePolicyApi.ts)
// ============================================================================

// GET /attendance-policies/branch/:branchId
register('GET', '/attendance-policies/branch/:branchId', ({ params }) => {
  const policy = getOrBuildPolicyForBranch(params.branchId);
  return ok(policy);
});

// PUT /attendance-policies/branch/:branchId
register('PUT', '/attendance-policies/branch/:branchId', ({ params, body }) => {
  const policies = list<AttendancePolicyDto>('attendancePolicies');
  const idx = policies.findIndex((p) => p.branchId === params.branchId);

  const nextPolicy: AttendancePolicyDto = {
    id: idx >= 0 ? policies[idx].id : `policy-${params.branchId}`,
    branchId: params.branchId,
    branchName: getBranchName(params.branchId),
    standardDayHours: Number(body?.standardDayHours) || 8,
    isConvertHoursToDays: Boolean(body?.isConvertHoursToDays),
    conversionRulesJson: body?.conversionRulesJson ?? policies[idx]?.conversionRulesJson ?? null,
    enableLateThreshold: Boolean(body?.enableLateThreshold),
    lateThresholdMinutes: Number(body?.lateThresholdMinutes) || 0,
    enableEarlyLeaveThreshold: Boolean(body?.enableEarlyLeaveThreshold),
    earlyLeaveThresholdMinutes: Number(body?.earlyLeaveThresholdMinutes) || 0,
    isCustomized: true,
  };

  if (idx >= 0) {
    policies[idx] = nextPolicy;
  } else {
    policies.push(nextPolicy);
  }
  saveDb();

  return ok(nextPolicy, 'Lưu cấu hình chấm công thành công.');
});

// POST /attendance-policies/copy
register('POST', '/attendance-policies/copy', ({ body }) => {
  const sourceBranchId = String(body?.sourceBranchId || '');
  const targetBranchIds: string[] = Array.isArray(body?.targetBranchIds)
    ? body.targetBranchIds
    : [];

  if (!sourceBranchId || targetBranchIds.length === 0) {
    return fail(400, 'Vui lòng chọn chi nhánh nguồn và chi nhánh đích.', 'VALIDATION_ERROR');
  }

  const source = getOrBuildPolicyForBranch(sourceBranchId);
  const policies = list<AttendancePolicyDto>('attendancePolicies');

  let copiedCount = 0;
  for (const targetId of targetBranchIds) {
    if (!targetId || targetId === sourceBranchId) continue;
    const idx = policies.findIndex((p) => p.branchId === targetId);
    const copied: AttendancePolicyDto = {
      ...source,
      id: idx >= 0 ? policies[idx].id : `policy-${targetId}`,
      branchId: targetId,
      branchName: getBranchName(targetId),
      isCustomized: true,
    };
    if (idx >= 0) {
      policies[idx] = copied;
    } else {
      policies.push(copied);
    }
    copiedCount += 1;
  }

  saveDb();

  return ok({
    sourceBranchId,
    copiedCount,
    targetBranchIds,
    message: `Đã sao chép cấu hình chấm công sang ${copiedCount} chi nhánh.`,
  });
});

// ============================================================================
// 4. SCHEDULE & ATTENDANCE ENDPOINTS (scheduleApi.ts)
// ============================================================================

// GET /schedules/my-schedule (must be BEFORE /schedules/:id)
register('GET', '/schedules/my-schedule', ({ queryObject }) => {
  const actor = getCurrentEmployeeActor();
  if (!actor) return ok([]);

  const fromDate = queryObject.fromDate ? String(queryObject.fromDate).slice(0, 10) : '';
  const toDate = queryObject.toDate ? String(queryObject.toDate).slice(0, 10) : '';

  let items = list<ScheduleResponse>('workSchedules').filter(
    (s) => s.employeeId === actor.id
  );
  if (fromDate) {
    items = items.filter((s) => s.workDate.slice(0, 10) >= fromDate);
  }
  if (toDate) {
    items = items.filter((s) => s.workDate.slice(0, 10) <= toDate);
  }

  return ok(items);
});

// GET /schedules/face-id/today-descriptors (must be BEFORE /schedules/:id)
register('GET', '/schedules/face-id/today-descriptors', ({ queryObject }) => {
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const todayIso = getVietnamTodayIso();
  const schedules = list<ScheduleResponse>('workSchedules').filter(
    (s) =>
      s.workDate.slice(0, 10) === todayIso &&
      (!branchId || s.branchId === branchId) &&
      s.status !== 'Cancelled'
  );
  const employees = list<any>('employees');

  const descriptors = employees
    .filter((e) => Boolean(e.faceDescriptor) && (!branchId || e.branchId === branchId || e.branchIds?.includes(branchId)))
    .map((e) => {
      const empDto = toEmployeeDetailDto(e);
      const todaySched =
        schedules.find((s) => s.employeeId === e.id && !s.checkOutTime) ||
        schedules.find((s) => s.employeeId === e.id);
      return {
        employeeId: empDto.id,
        employeeCode: empDto.employeeCode,
        fullName: empDto.fullName,
        faceDescriptor: empDto.faceDescriptor,
        faceImageUrls: empDto.faceImageUrls,
        scheduleId: todaySched?.id || null,
        shiftCode: todaySched?.shiftCode || null,
        shiftName: todaySched?.shiftName || null,
        plannedStartTime: todaySched?.plannedStartTime || null,
        plannedEndTime: todaySched?.plannedEndTime || null,
        checkInTime: todaySched?.checkInTime || null,
        checkOutTime: todaySched?.checkOutTime || null,
        status: todaySched?.status || null,
      };
    });

  return ok(descriptors);
});

// GET /schedules/recurring-series (must be BEFORE /schedules/:id)
register('GET', '/schedules/recurring-series', ({ queryObject }) => {
  const employeeId = String(queryObject.employeeId || '');
  const shiftConfigId = queryObject.shiftConfigId ? String(queryObject.shiftConfigId) : '';
  const shiftName = queryObject.shiftName ? String(queryObject.shiftName) : '';
  const fromDate = queryObject.fromDate ? String(queryObject.fromDate).slice(0, 10) : '';
  const toDate = queryObject.toDate ? String(queryObject.toDate).slice(0, 10) : '';

  const matched = list<ScheduleResponse>('workSchedules')
    .filter((s) => {
      if (employeeId && s.employeeId !== employeeId) return false;
      if (shiftConfigId && s.shiftConfigId !== shiftConfigId) return false;
      if (!shiftConfigId && shiftName && s.shiftName !== shiftName) return false;
      if (fromDate && s.workDate.slice(0, 10) < fromDate) return false;
      if (toDate && s.workDate.slice(0, 10) > toDate) return false;
      return true;
    })
    .sort((a, b) => a.workDate.localeCompare(b.workDate));

  const daySet = new Set<string>();
  matched.forEach((s) => {
    const d = parseLocalIsoDate(s.workDate);
    daySet.add(DAY_KEYS[d.getDay()]);
  });

  const first = matched[0];
  const last = matched[matched.length - 1];

  return ok({
    employeeId,
    branchId: first?.branchId || 'b1000000-0000-4000-8000-000000000001',
    shiftConfigId: first?.shiftConfigId ?? (shiftConfigId || null),
    shiftName: first?.shiftName || shiftName || 'Ca làm việc',
    plannedStartTime: first?.plannedStartTime || '08:00:00',
    plannedEndTime: first?.plannedEndTime || '17:00:00',
    isRepeating: matched.length > 1,
    repeatDays: Array.from(daySet),
    startDate: first?.workDate || null,
    endDate: last?.workDate || null,
    schedules: matched,
  });
});

// GET /schedules
register('GET', '/schedules', ({ queryObject }) => {
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const employeeId = queryObject.employeeId ? String(queryObject.employeeId) : '';
  const fromDate = queryObject.fromDate ? String(queryObject.fromDate).slice(0, 10) : '';
  const toDate = queryObject.toDate ? String(queryObject.toDate).slice(0, 10) : '';
  const status = queryObject.status ? String(queryObject.status).toLowerCase() : '';
  const keyword = queryObject.keyword ? String(queryObject.keyword) : '';

  let items = list<ScheduleResponse>('workSchedules');

  if (branchId && branchId !== 'all') {
    items = items.filter((s) => s.branchId === branchId);
  }
  if (employeeId) {
    items = items.filter((s) => s.employeeId === employeeId);
  }
  if (fromDate) {
    items = items.filter((s) => s.workDate.slice(0, 10) >= fromDate);
  }
  if (toDate) {
    items = items.filter((s) => s.workDate.slice(0, 10) <= toDate);
  }
  if (status && status !== 'all') {
    items = items.filter((s) => (s.status || '').toLowerCase() === status);
  }
  if (keyword) {
    items = items.filter((s) =>
      matchesAnyVietnameseSearch(
        [s.employeeName, s.employeeCode, s.shiftName, s.shiftCode],
        keyword
      )
    );
  }

  if (queryObject.page || queryObject.pageSize) {
    const page = Number(queryObject.page) || 1;
    const pageSize = Number(queryObject.pageSize) || 1000;
    return ok(paginate(items, page, pageSize).items);
  }

  return ok(items);
});

// GET /schedules/:id
register('GET', '/schedules/:id', ({ params }) => {
  const item = find<ScheduleResponse>('workSchedules', params.id);
  if (!item) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }
  return ok(item);
});

// POST /schedules/batch (must be BEFORE /schedules)
register('POST', '/schedules/batch', ({ body }) => {
  const schedulesPayload: any[] = Array.isArray(body?.schedules) ? body.schedules : [];
  const defaultBranchId = body?.branchId;
  const created: ScheduleResponse[] = [];
  const existing = list<ScheduleResponse>('workSchedules');

  for (const item of schedulesPayload) {
    const built = buildScheduleFromPayload(item, defaultBranchId);
    const dup = existing.find(
      (s) =>
        s.employeeId === built.employeeId &&
        s.workDate.slice(0, 10) === built.workDate &&
        s.shiftName === built.shiftName &&
        s.status !== 'Cancelled'
    );
    if (!dup) {
      existing.unshift(built);
      created.push(built);
    }
  }

  saveDb();
  return ok(created, `Đã phân ${created.length} ca làm việc.`);
});

// POST /schedules/recurring
register('POST', '/schedules/recurring', ({ body }) => {
  const startIso = String(body?.startDate || getVietnamTodayIso()).slice(0, 10);
  const startDate = parseLocalIsoDate(startIso);

  const endDate =
    body?.hasEndDate && body?.endDate
      ? parseLocalIsoDate(String(body.endDate))
      : new Date(startDate.getFullYear(), startDate.getMonth() + 2, 0);

  const repeatDays: string[] =
    Array.isArray(body?.repeatDays) && body.repeatDays.length > 0
      ? body.repeatDays
      : [DAY_KEYS[startDate.getDay()]];

  const targetEmployeeIds = Array.from(
    new Set([body?.employeeId, ...(Array.isArray(body?.additionalEmployeeIds) ? body.additionalEmployeeIds : [])].filter(Boolean))
  );

  const existing = list<ScheduleResponse>('workSchedules');
  const created: ScheduleResponse[] = [];

  const cur = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  while (cur <= endDate) {
    const dayKey = DAY_KEYS[cur.getDay()];
    if (repeatDays.includes(dayKey)) {
      const workDate = formatLocalDateIso(cur);
      for (const empId of targetEmployeeIds) {
        const built = buildScheduleFromPayload(
          {
            employeeId: empId,
            branchId: body?.branchId,
            workDate,
            shiftConfigId: body?.shiftConfigId,
            shiftCode: body?.shiftCode,
            shiftName: body?.shiftName,
            plannedStartTime: body?.plannedStartTime,
            plannedEndTime: body?.plannedEndTime,
            durationHours: body?.durationHours,
            isCheckInNextDay: body?.isCheckInNextDay,
          },
          body?.branchId
        );
        const dup = existing.find(
          (s) =>
            s.employeeId === empId &&
            s.workDate.slice(0, 10) === workDate &&
            (s.shiftConfigId === built.shiftConfigId || s.shiftName === built.shiftName) &&
            s.status !== 'Cancelled'
        );
        if (!dup) {
          existing.unshift(built);
          created.push(built);
        }
      }
    }
    cur.setDate(cur.getDate() + 1);
  }

  saveDb();
  return ok(created, `Đã khởi tạo ${created.length} ca lặp lại.`);
});

// POST /schedules/publish
register('POST', '/schedules/publish', ({ body }) => {
  const branchId = body?.branchId ? String(body.branchId) : '';
  const fromDate = body?.fromDate ? String(body.fromDate).slice(0, 10) : '';
  const toDate = body?.toDate ? String(body.toDate).slice(0, 10) : '';
  const employeeIds: string[] = Array.isArray(body?.employeeIds) ? body.employeeIds : [];

  const schedules = list<ScheduleResponse>('workSchedules');
  let publishedCount = 0;

  for (const s of schedules) {
    if (branchId && branchId !== 'all' && s.branchId !== branchId) continue;
    if (fromDate && s.workDate.slice(0, 10) < fromDate) continue;
    if (toDate && s.workDate.slice(0, 10) > toDate) continue;
    if (employeeIds.length > 0 && !employeeIds.includes(s.employeeId)) continue;
    if (!s.checkInTime && s.status !== 'OnLeave' && s.status !== 'Cancelled') {
      s.status = 'Published';
      publishedCount += 1;
    }
  }

  saveDb();
  return ok({
    publishedCount,
    message: `Đã ban hành ${publishedCount} lịch làm việc.`,
  });
});

// POST /schedules/face-id/check-in
register('POST', '/schedules/face-id/check-in', ({ body }) => {
  const todayIso = getVietnamTodayIso();
  const schedules = list<ScheduleResponse>('workSchedules');
  let target = body?.scheduleId
    ? schedules.find((s) => s.id === body.scheduleId)
    : schedules.find(
        (s) =>
          s.employeeId === body?.employeeId &&
          s.workDate.slice(0, 10) === todayIso &&
          !s.checkInTime &&
          s.status !== 'Cancelled' &&
          s.status !== 'OnLeave'
      );

  if (!target) {
    return fail(404, 'Không tìm thấy ca làm việc hợp lệ để điểm danh vào ca.', 'NOT_FOUND');
  }

  const checkInTime = getCurrentVietnamTimeHms();
  const policy = getOrBuildPolicyForBranch(target.branchId);
  const metrics = computeAttendanceMetrics(
    target.plannedStartTime,
    target.plannedEndTime,
    checkInTime,
    target.checkOutTime,
    policy
  );

  const updated = update<ScheduleResponse>('workSchedules', target.id, {
    checkInTime,
    checkInMethod: 'FACE_ID',
    faceMatchScore: body?.faceMatchScore ?? 0.95,
    checkInFaceImageUrl: body?.snapshotBase64 || null,
    lateMinutes: metrics.lateMinutes,
    status: target.checkOutTime ? 'Completed' : 'InProgress',
  });

  if (updated) syncAttendanceRecordFromSchedule(updated);
  return ok(updated, 'Điểm danh vào ca FaceID thành công.');
});

// POST /schedules/face-id/check-out
register('POST', '/schedules/face-id/check-out', ({ body }) => {
  const todayIso = getVietnamTodayIso();
  const schedules = list<ScheduleResponse>('workSchedules');
  let target = body?.scheduleId
    ? schedules.find((s) => s.id === body.scheduleId)
    : schedules.find(
        (s) =>
          s.employeeId === body?.employeeId &&
          (s.status === 'InProgress' || (Boolean(s.checkInTime) && !s.checkOutTime))
      ) ||
      schedules.find(
        (s) =>
          s.employeeId === body?.employeeId &&
          s.workDate.slice(0, 10) === todayIso &&
          s.status !== 'Cancelled'
      );

  if (!target) {
    return fail(404, 'Không tìm thấy ca làm việc đang trực để điểm danh ra ca.', 'NOT_FOUND');
  }

  const checkInTime = target.checkInTime || target.plannedStartTime;
  const checkOutTime = getCurrentVietnamTimeHms();
  const policy = getOrBuildPolicyForBranch(target.branchId);
  const metrics = computeAttendanceMetrics(
    target.plannedStartTime,
    target.plannedEndTime,
    checkInTime,
    checkOutTime,
    policy
  );

  const updated = update<ScheduleResponse>('workSchedules', target.id, {
    checkInTime,
    checkOutTime,
    checkOutMethod: 'FACE_ID',
    faceMatchScore: body?.faceMatchScore ?? target.faceMatchScore ?? 0.95,
    checkOutFaceImageUrl: body?.snapshotBase64 || null,
    lateMinutes: metrics.lateMinutes,
    earlyLeaveMinutes: metrics.earlyLeaveMinutes,
    actualWorkHours: metrics.actualWorkHours,
    overtimeMinutes: metrics.overtimeMinutes,
    workUnits: metrics.workUnits,
    status: 'Completed',
  });

  if (updated) syncAttendanceRecordFromSchedule(updated);
  return ok(updated, 'Điểm danh ra ca FaceID thành công.');
});

// POST /schedules
register('POST', '/schedules', ({ body }) => {
  if (!body?.employeeId || !body?.workDate) {
    return fail(400, 'Nhân viên và ngày làm việc là bắt buộc.', 'VALIDATION_ERROR');
  }
  const built = buildScheduleFromPayload(body, body.branchId);
  const created = insert<ScheduleResponse>('workSchedules', built);
  return ok(created, 'Tạo ca làm việc thành công.');
});

// PUT /schedules/recurring-sync (must be BEFORE /schedules/:id)
register('PUT', '/schedules/recurring-sync', ({ body }) => {
  const employeeId = String(body?.employeeId || '');
  const branchId = String(body?.branchId || 'b1000000-0000-4000-8000-000000000001');
  const startIso = String(body?.startDate || getVietnamTodayIso()).slice(0, 10);
  const startDate = parseLocalIsoDate(startIso);
  const endDate =
    body?.hasEndDate && body?.endDate
      ? parseLocalIsoDate(String(body.endDate))
      : new Date(startDate.getFullYear(), startDate.getMonth() + 2, 0);
  const endIso = formatLocalDateIso(endDate);

  const repeatDays: string[] =
    Array.isArray(body?.repeatDays) && body.repeatDays.length > 0
      ? body.repeatDays
      : [DAY_KEYS[startDate.getDay()]];

  const schedules = list<ScheduleResponse>('workSchedules');
  const origShiftConfigId = body?.originalShiftConfigId || body?.shiftConfigId;
  const origShiftName = body?.originalShiftName || body?.shiftName;

  let updatedCount = 0;
  let createdCount = 0;
  let deletedCount = 0;
  let skippedCount = 0;

  const seriesMatches = schedules.filter((s) => {
    if (s.employeeId !== employeeId) return false;
    if (s.workDate < startIso || s.workDate > endIso) return false;
    if (origShiftConfigId && s.shiftConfigId === origShiftConfigId) return true;
    if (origShiftName && s.shiftName === origShiftName) return true;
    return s.id === body?.sourceScheduleId;
  });

  const targetDates = new Set<string>();
  const cur = new Date(startDate.getFullYear(), startDate.getMonth(), startDate.getDate());
  while (cur <= endDate) {
    if (repeatDays.includes(DAY_KEYS[cur.getDay()])) {
      targetDates.add(formatLocalDateIso(cur));
    }
    cur.setDate(cur.getDate() + 1);
  }

  const shiftCfg = body?.shiftConfigId
    ? find<ShiftConfigDto>('shiftConfigs', body.shiftConfigId)
    : undefined;
  const nextStartTime = normalizeTimeHms(body?.plannedStartTime || shiftCfg?.startTime);
  const nextEndTime = normalizeTimeHms(body?.plannedEndTime || shiftCfg?.endTime);
  const nextDuration = body?.durationHours ?? shiftCfg?.durationHours ?? computeDurationHours(nextStartTime, nextEndTime);

  const keptDates = new Set<string>();
  for (const s of seriesMatches) {
    const hasAttendance = Boolean(s.checkInTime || s.checkOutTime || s.status === 'Completed' || s.status === 'OnLeave');
    if (hasAttendance) {
      skippedCount += 1;
      keptDates.add(s.workDate);
      continue;
    }
    if (targetDates.has(s.workDate)) {
      update<ScheduleResponse>('workSchedules', s.id, {
        branchId,
        branchName: getBranchName(branchId),
        shiftConfigId: body?.shiftConfigId ?? s.shiftConfigId,
        shiftCode: body?.shiftCode || shiftCfg?.shiftCode || s.shiftCode,
        shiftName: body?.shiftName || shiftCfg?.shiftName || s.shiftName,
        plannedStartTime: nextStartTime,
        plannedEndTime: nextEndTime,
        durationHours: nextDuration,
        isCheckInNextDay: Boolean(body?.isCheckInNextDay ?? shiftCfg?.isCheckInNextDay),
      });
      updatedCount += 1;
      keptDates.add(s.workDate);
    } else {
      remove('workSchedules', s.id);
      deletedCount += 1;
    }
  }

  const resultSchedules: ScheduleResponse[] = [];
  for (const dIso of Array.from(targetDates).sort()) {
    if (!keptDates.has(dIso)) {
      const built = buildScheduleFromPayload(
        {
          employeeId,
          branchId,
          workDate: dIso,
          shiftConfigId: body?.shiftConfigId,
          shiftCode: body?.shiftCode,
          shiftName: body?.shiftName,
          plannedStartTime: nextStartTime,
          plannedEndTime: nextEndTime,
          durationHours: nextDuration,
          isCheckInNextDay: body?.isCheckInNextDay,
        },
        branchId
      );
      schedules.unshift(built);
      createdCount += 1;
      resultSchedules.push(built);
    }
  }

  saveDb();
  return ok({
    updatedCount,
    createdCount,
    deletedCount,
    skippedCount,
    schedules: resultSchedules,
  });
});

// PUT /schedules/:id
register('PUT', '/schedules/:id', ({ params, body }) => {
  const current = find<ScheduleResponse>('workSchedules', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }

  const branchId = body?.branchId || current.branchId;
  const shiftCfg = body?.shiftConfigId
    ? find<ShiftConfigDto>('shiftConfigs', body.shiftConfigId)
    : undefined;

  const plannedStartTime = normalizeTimeHms(
    body?.plannedStartTime || shiftCfg?.startTime || current.plannedStartTime
  );
  const plannedEndTime = normalizeTimeHms(
    body?.plannedEndTime || shiftCfg?.endTime || current.plannedEndTime
  );

  const updated = update<ScheduleResponse>('workSchedules', params.id, {
    employeeId: body?.employeeId ?? current.employeeId,
    branchId,
    branchName: getBranchName(branchId, current.branchName),
    workDate: body?.workDate ? String(body.workDate).slice(0, 10) : current.workDate,
    shiftConfigId: body?.shiftConfigId !== undefined ? body.shiftConfigId : current.shiftConfigId,
    shiftCode: body?.shiftCode || shiftCfg?.shiftCode || current.shiftCode,
    shiftName: body?.shiftName || shiftCfg?.shiftName || current.shiftName,
    plannedStartTime,
    plannedEndTime,
    durationHours:
      body?.durationHours ?? shiftCfg?.durationHours ?? computeDurationHours(plannedStartTime, plannedEndTime),
    isCheckInNextDay: body?.isCheckInNextDay ?? current.isCheckInNextDay,
    status: body?.status ?? current.status,
  });

  return ok(updated, 'Cập nhật ca làm việc thành công.');
});

// DELETE /schedules/:id
register('DELETE', '/schedules/:id', ({ params }) => {
  const current = find<ScheduleResponse>('workSchedules', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }
  remove('workSchedules', params.id);
  const att = list<any>('attendanceRecords').find((a) => a.scheduleId === params.id);
  if (att) remove('attendanceRecords', att.id);
  return ok({ deleted: true }, 'Đã xóa ca làm việc.');
});

// POST /schedules/:id/attendance
register('POST', '/schedules/:id/attendance', ({ params, body }) => {
  const current = find<ScheduleResponse>('workSchedules', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }

  const attendanceType = Number(body?.attendanceType) || 1;
  let patch: Partial<ScheduleResponse>;

  if (attendanceType === 2) {
    patch = {
      checkInTime: null,
      checkOutTime: null,
      checkInMethod: 'MANUAL_PAID_LEAVE',
      checkOutMethod: null,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      actualWorkHours: 0,
      workUnits: 1,
      status: 'OnLeave',
      approvalType: 'PAID_LEAVE',
      approvalStatus: 'Approved',
      approvalReason: body?.note || 'Nghỉ phép có lương',
    };
  } else if (attendanceType === 3) {
    patch = {
      checkInTime: null,
      checkOutTime: null,
      checkInMethod: 'MANUAL_UNPAID_LEAVE',
      checkOutMethod: null,
      lateMinutes: 0,
      earlyLeaveMinutes: 0,
      overtimeMinutes: 0,
      actualWorkHours: 0,
      workUnits: 0,
      status: 'OnLeave',
      approvalType: 'UNPAID_LEAVE',
      approvalStatus: 'Approved',
      approvalReason: body?.note || 'Nghỉ phép không lương',
    };
  } else {
    const checkInTime = body?.checkInTime
      ? normalizeTimeHms(body.checkInTime, current.plannedStartTime)
      : current.plannedStartTime;
    const checkOutTime = body?.checkOutTime
      ? normalizeTimeHms(body.checkOutTime, current.plannedEndTime)
      : null;

    const policy = getOrBuildPolicyForBranch(current.branchId);
    const metrics = computeAttendanceMetrics(
      current.plannedStartTime,
      current.plannedEndTime,
      checkInTime,
      checkOutTime,
      policy
    );

    patch = {
      checkInTime,
      checkOutTime,
      checkInMethod: 'MANUAL',
      checkOutMethod: checkOutTime ? 'MANUAL' : null,
      lateMinutes: metrics.lateMinutes,
      earlyLeaveMinutes: metrics.earlyLeaveMinutes,
      overtimeMinutes: metrics.overtimeMinutes,
      actualWorkHours: metrics.actualWorkHours,
      workUnits: metrics.workUnits,
      status: checkOutTime ? 'Completed' : 'InProgress',
      approvalType: null,
      approvalReason: body?.note ?? current.approvalReason,
    };
  }

  const updated = update<ScheduleResponse>('workSchedules', params.id, patch);
  if (updated) syncAttendanceRecordFromSchedule(updated);
  return ok(updated, 'Chấm công thủ công thành công.');
});

// POST /schedules/:id/attendance/reset
register('POST', '/schedules/:id/attendance/reset', ({ params }) => {
  const current = find<ScheduleResponse>('workSchedules', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }

  const updated = update<ScheduleResponse>('workSchedules', params.id, {
    checkInTime: null,
    checkOutTime: null,
    checkInMethod: null,
    checkOutMethod: null,
    checkInFaceImageUrl: null,
    checkOutFaceImageUrl: null,
    faceMatchScore: null,
    lateMinutes: 0,
    earlyLeaveMinutes: 0,
    overtimeMinutes: 0,
    actualWorkHours: 0,
    workUnits: 0,
    approvalType: null,
    approvalStatus: 'None',
    status: 'Published',
  });

  if (updated) syncAttendanceRecordFromSchedule(updated);

  const periodMonth = current.workDate.slice(0, 7);
  const hasUnpaidPayslip = list<PayslipResponse>('payslips').some(
    (p) =>
      p.employeeId === current.employeeId &&
      p.periodMonth === periodMonth &&
      p.status !== 3 &&
      String(p.status).toUpperCase() !== 'PAID'
  );

  return ok({
    schedule: updated,
    hasUnpaidPayslip,
    message: 'Đã hủy kết quả chấm công và đưa ca về trạng thái chờ vào ca.',
  });
});

// POST /schedules/:id/self-check-in
register('POST', '/schedules/:id/self-check-in', ({ params, body }) => {
  const current = find<ScheduleResponse>('workSchedules', params.id);
  if (!current) {
    return fail(404, 'Không tìm thấy lịch làm việc.', 'NOT_FOUND');
  }

  const checkInTime = getCurrentVietnamTimeHms();
  const policy = getOrBuildPolicyForBranch(current.branchId);
  const metrics = computeAttendanceMetrics(
    current.plannedStartTime,
    current.plannedEndTime,
    checkInTime,
    current.checkOutTime,
    policy
  );

  const updated = update<ScheduleResponse>('workSchedules', params.id, {
    checkInTime,
    checkInMethod: 'SELF_CHECK_IN',
    lateMinutes: metrics.lateMinutes,
    status: current.checkOutTime ? 'Completed' : 'InProgress',
    approvalReason: body?.note ?? current.approvalReason,
  });

  if (updated) syncAttendanceRecordFromSchedule(updated);
  return ok(updated, 'Chấm công vào ca thành công.');
});

// ============================================================================
// 5. SCHEDULE APPROVAL REQUESTS ENDPOINTS (scheduleApprovalApi.ts)
// ============================================================================

// POST /schedules/:scheduleId/requests
register('POST', '/schedules/:scheduleId/requests', ({ params, body }) => {
  const sched = find<ScheduleResponse>('workSchedules', params.scheduleId);
  if (!sched) {
    return fail(404, 'Không tìm thấy ca làm việc.', 'NOT_FOUND');
  }
  if (!body?.reason || !String(body.reason).trim()) {
    return fail(400, 'Vui lòng nhập lý do gửi đơn.', 'VALIDATION_ERROR');
  }

  const created = insert<ScheduleApprovalRequestDto>('scheduleApprovals', {
    id: genId('apr'),
    scheduleId: sched.id,
    employeeId: sched.employeeId,
    employeeName: sched.employeeName,
    employeeCode: sched.employeeCode,
    branchId: sched.branchId,
    branchName: sched.branchName || getBranchName(sched.branchId),
    requestType: body.requestType || ScheduleRequestType.LeaveRequest,
    status: ScheduleApprovalStatus.Pending,
    reason: String(body.reason).trim(),
    evidenceImageUrls: body.evidenceImageUrls ?? null,
    leaveType: body.leaveType ?? null,
    isPaidLeave: Boolean(body.isPaidLeaveRequested),
    requestedCheckInTime: body.requestedCheckInTime ?? null,
    requestedCheckOutTime: body.requestedCheckOutTime ?? null,
    approvedCheckInTime: null,
    approvedCheckOutTime: null,
    requestedOvertimeMinutes: body.requestedOvertimeMinutes ?? null,
    approvedOvertimeMinutes: null,
    reviewNote: null,
    approvedBy: null,
    approvedAt: null,
    createdAt: new Date().toISOString(),
    workDate: sched.workDate,
    shiftName: sched.shiftName,
    plannedStartTime: sched.plannedStartTime,
    plannedEndTime: sched.plannedEndTime,
  });

  update<ScheduleResponse>('workSchedules', sched.id, {
    approvalStatus: ScheduleApprovalStatus.Pending,
    approvalType: created.requestType,
    approvalReason: created.reason,
  });

  return ok(created, 'Gửi đơn yêu cầu thành công.');
});

// GET /schedules/:scheduleId/requests
register('GET', '/schedules/:scheduleId/requests', ({ params }) => {
  const items = list<ScheduleApprovalRequestDto>('scheduleApprovals')
    .filter((r) => r.scheduleId === params.scheduleId)
    .sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return ok(items);
});

// GET /schedule-approval-requests/pending (must be BEFORE /schedule-approval-requests)
register('GET', '/schedule-approval-requests/pending', ({ queryObject }) => {
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const requestType = queryObject.requestType ? String(queryObject.requestType) : '';

  let items = list<ScheduleApprovalRequestDto>('scheduleApprovals').filter(
    (r) => r.status === ScheduleApprovalStatus.Pending
  );

  if (branchId && branchId !== 'all') {
    items = items.filter((r) => r.branchId === branchId);
  }
  if (requestType) {
    items = items.filter((r) => r.requestType === requestType);
  }

  return ok({ total: items.length, items });
});

// GET /schedule-approval-requests
register('GET', '/schedule-approval-requests', ({ queryObject }) => {
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const requestType = queryObject.requestType ? String(queryObject.requestType) : '';
  const status = queryObject.status ? String(queryObject.status) : '';

  let items = list<ScheduleApprovalRequestDto>('scheduleApprovals');

  if (branchId && branchId !== 'all') {
    items = items.filter((r) => r.branchId === branchId);
  }
  if (requestType) {
    items = items.filter((r) => r.requestType === requestType);
  }
  if (status && status !== 'ALL') {
    items = items.filter((r) => String(r.status).toLowerCase() === status.toLowerCase());
  }

  return ok({ total: items.length, items });
});

// PUT /schedule-approval-requests/:requestId
register('PUT', '/schedule-approval-requests/:requestId', ({ params, body }) => {
  const req = find<ScheduleApprovalRequestDto>('scheduleApprovals', params.requestId);
  if (!req) {
    return fail(404, 'Không tìm thấy đơn yêu cầu.', 'NOT_FOUND');
  }
  if (req.status !== ScheduleApprovalStatus.Pending) {
    return fail(400, 'Chỉ có thể chỉnh sửa đơn đang chờ duyệt.', 'INVALID_STATE');
  }

  const updated = update<ScheduleApprovalRequestDto>('scheduleApprovals', params.requestId, {
    requestType: body?.requestType ?? req.requestType,
    reason: body?.reason ?? req.reason,
    evidenceImageUrls:
      body?.evidenceImageUrls !== undefined ? body.evidenceImageUrls : req.evidenceImageUrls,
    leaveType: body?.leaveType !== undefined ? body.leaveType : req.leaveType,
    isPaidLeave:
      body?.isPaidLeaveRequested !== undefined ? Boolean(body.isPaidLeaveRequested) : req.isPaidLeave,
    requestedCheckInTime:
      body?.requestedCheckInTime !== undefined
        ? body.requestedCheckInTime
        : req.requestedCheckInTime,
    requestedCheckOutTime:
      body?.requestedCheckOutTime !== undefined
        ? body.requestedCheckOutTime
        : req.requestedCheckOutTime,
    requestedOvertimeMinutes:
      body?.requestedOvertimeMinutes !== undefined
        ? body.requestedOvertimeMinutes
        : req.requestedOvertimeMinutes,
  });

  return ok(updated, 'Cập nhật đơn yêu cầu thành công.');
});

// DELETE /schedule-approval-requests/:requestId
register('DELETE', '/schedule-approval-requests/:requestId', ({ params }) => {
  const req = find<ScheduleApprovalRequestDto>('scheduleApprovals', params.requestId);
  if (!req) {
    return fail(404, 'Không tìm thấy đơn yêu cầu.', 'NOT_FOUND');
  }
  if (req.status !== ScheduleApprovalStatus.Pending) {
    return fail(400, 'Chỉ có thể xóa đơn đang chờ duyệt.', 'INVALID_STATE');
  }
  remove('scheduleApprovals', params.requestId);
  return ok(true, 'Đã xóa đơn yêu cầu.');
});

// POST /schedule-approval-requests/:requestId/review
register('POST', '/schedule-approval-requests/:requestId/review', ({ params, body }) => {
  const req = find<ScheduleApprovalRequestDto>('scheduleApprovals', params.requestId);
  if (!req) {
    return fail(404, 'Không tìm thấy đơn yêu cầu.', 'NOT_FOUND');
  }

  const isApproved = Boolean(body?.isApproved);
  const actor = getCurrentUserFromStorage();
  const approvedBy = actor?.fullName || 'Trần Minh Chủ Tiệm';
  const nowIso = new Date().toISOString();

  const nextStatus = isApproved
    ? ScheduleApprovalStatus.Approved
    : ScheduleApprovalStatus.Rejected;

  const isPaidLeave =
    body?.isPaidLeave !== undefined && body?.isPaidLeave !== null
      ? Boolean(body.isPaidLeave)
      : req.isPaidLeave;
  const approvedCheckInTime = body?.approvedCheckInTime ?? req.requestedCheckInTime ?? null;
  const approvedCheckOutTime = body?.approvedCheckOutTime ?? req.requestedCheckOutTime ?? null;
  const approvedOvertimeMinutes =
    body?.approvedOvertimeMinutes ?? req.requestedOvertimeMinutes ?? null;

  update<ScheduleApprovalRequestDto>('scheduleApprovals', params.requestId, {
    status: nextStatus,
    reviewNote: body?.reviewNote ?? null,
    isPaidLeave,
    approvedCheckInTime,
    approvedCheckOutTime,
    approvedOvertimeMinutes,
    approvedBy,
    approvedAt: nowIso,
  });

  const sched = find<ScheduleResponse>('workSchedules', req.scheduleId);
  if (sched) {
    const schedPatch: Partial<ScheduleResponse> = {
      approvalStatus: nextStatus,
      approvedBy,
      approvedAt: nowIso,
    };

    if (isApproved) {
      const policy = getOrBuildPolicyForBranch(sched.branchId);
      if (req.requestType === ScheduleRequestType.LeaveRequest) {
        schedPatch.status = 'OnLeave';
        schedPatch.approvalType = isPaidLeave ? 'PAID_LEAVE' : 'UNPAID_LEAVE';
        schedPatch.checkInMethod = isPaidLeave ? 'MANUAL_PAID_LEAVE' : 'MANUAL_UNPAID_LEAVE';
        schedPatch.workUnits = isPaidLeave ? 1 : 0;
        schedPatch.checkInTime = null;
        schedPatch.checkOutTime = null;
      } else if (req.requestType === ScheduleRequestType.CheckInIncident && approvedCheckInTime) {
        const checkInHms = normalizeTimeHms(approvedCheckInTime, sched.plannedStartTime);
        const metrics = computeAttendanceMetrics(
          sched.plannedStartTime,
          sched.plannedEndTime,
          checkInHms,
          sched.checkOutTime,
          policy
        );
        schedPatch.checkInTime = checkInHms;
        schedPatch.lateMinutes = metrics.lateMinutes;
        schedPatch.actualWorkHours = metrics.actualWorkHours;
        schedPatch.workUnits = metrics.workUnits;
        schedPatch.status = sched.checkOutTime ? 'Completed' : 'InProgress';
      } else if (req.requestType === ScheduleRequestType.CheckOutIncident && approvedCheckOutTime) {
        const checkInHms = sched.checkInTime || sched.plannedStartTime;
        const checkOutHms = normalizeTimeHms(approvedCheckOutTime, sched.plannedEndTime);
        const metrics = computeAttendanceMetrics(
          sched.plannedStartTime,
          sched.plannedEndTime,
          checkInHms,
          checkOutHms,
          policy
        );
        schedPatch.checkInTime = checkInHms;
        schedPatch.checkOutTime = checkOutHms;
        schedPatch.earlyLeaveMinutes = metrics.earlyLeaveMinutes;
        schedPatch.actualWorkHours = metrics.actualWorkHours;
        schedPatch.workUnits = metrics.workUnits;
        schedPatch.status = 'Completed';
      } else if (req.requestType === ScheduleRequestType.Overtime && approvedOvertimeMinutes) {
        schedPatch.overtimeMinutes = (sched.overtimeMinutes || 0) + Number(approvedOvertimeMinutes);
      }
    }

    const updatedSched = update<ScheduleResponse>('workSchedules', sched.id, schedPatch);
    if (updatedSched) syncAttendanceRecordFromSchedule(updatedSched);
  }

  return ok(true, isApproved ? 'Đã phê duyệt đơn yêu cầu.' : 'Đã từ chối đơn yêu cầu.');
});

// ============================================================================
// 6. PAYSLIP ENDPOINTS (payslipApi.ts)
// ============================================================================

// GET /payslips
register('GET', '/payslips', ({ queryObject }) => {
  const keyword = queryObject.keyword ? String(queryObject.keyword) : '';
  const periodMonth = queryObject.periodMonth ? String(queryObject.periodMonth).trim() : '';
  const branchId = queryObject.branchId ? String(queryObject.branchId) : '';
  const statusParam = queryObject.status;
  const page = Number(queryObject.page) || 1;
  const pageSize = Number(queryObject.pageSize) || 50;

  let items = list<PayslipResponse>('payslips');

  if (keyword) {
    items = items.filter((p) =>
      matchesAnyVietnameseSearch([p.payslipCode, p.employeeName, p.employeeCode], keyword)
    );
  }

  if (periodMonth) {
    items = items.filter((p) => p.periodMonth === periodMonth);
  }

  if (branchId && branchId !== 'ALL' && branchId !== 'all') {
    items = items.filter((p) => p.branchId === branchId);
  }

  if (statusParam !== undefined && statusParam !== '' && statusParam !== 'ALL' && statusParam !== 'all') {
    const isPaidFilter =
      statusParam === 3 ||
      statusParam === '3' ||
      String(statusParam).toUpperCase() === 'PAID';
    items = items.filter((p) => {
      const pIsPaid = p.status === 3 || String(p.status).toUpperCase() === 'PAID';
      return isPaidFilter ? pIsPaid : !pIsPaid;
    });
  }

  const summaries = items.map(toPayslipSummary);
  return ok(paginate(summaries, page, pageSize));
});

// POST /payslips/generate-batch (static route BEFORE /payslips/:id)
register('POST', '/payslips/generate-batch', ({ body }) => {
  if (!body?.periodMonth) {
    return fail(400, 'Vui lòng chọn kỳ tính lương (yyyy-MM).', 'VALIDATION_ERROR');
  }
  const generated = generateOrRecalculatePayslips(body, true);
  return ok(generated, `Đã khởi tạo thành công ${generated.length} phiếu lương.`);
});

// POST /payslips/recalculate
register('POST', '/payslips/recalculate', ({ body }) => {
  if (!body?.periodMonth) {
    return fail(400, 'Vui lòng chọn kỳ tính lương (yyyy-MM).', 'VALIDATION_ERROR');
  }
  const recalculated = generateOrRecalculatePayslips(body, true);
  return ok(recalculated, 'Đã tính toán lại bảng lương thành công.');
});

// POST /payslips/batch-pay
register('POST', '/payslips/batch-pay', ({ body }) => {
  const payslipIds: string[] = Array.isArray(body?.payslipIds) ? body.payslipIds : [];
  const paymentMethod = String(body?.paymentMethod || 'CASH').toUpperCase();
  const paidAt = body?.paidAt || new Date().toISOString();
  const actor = getCurrentUserFromStorage();
  const paidBy = actor?.fullName || 'Trần Minh Chủ Tiệm';

  const paidPayslipCodes: string[] = [];
  const errors: string[] = [];
  let successCount = 0;
  let failedCount = 0;

  for (const id of payslipIds) {
    const p = find<PayslipResponse>('payslips', id);
    if (!p) {
      failedCount += 1;
      errors.push(`Không tìm thấy phiếu lương #${id}.`);
      continue;
    }
    if (p.status === 3 || String(p.status).toUpperCase() === 'PAID') {
      failedCount += 1;
      errors.push(`Phiếu lương ${p.payslipCode} đã được chi trả trước đó.`);
      continue;
    }

    const voucherCode = `PC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
    update<PayslipResponse>('payslips', id, {
      status: 3,
      paidAt,
      paymentMethod,
      paidBy,
      cashbookVoucherCode: voucherCode,
      note: body?.note ?? p.note,
    });
    successCount += 1;
    paidPayslipCodes.push(p.payslipCode);
  }

  return ok({
    totalRequested: payslipIds.length,
    successCount,
    failedCount,
    paidPayslipCodes,
    errors,
  });
});

// GET /payslips/:id
register('GET', '/payslips/:id', ({ params }) => {
  const item = find<PayslipResponse>('payslips', params.id);
  if (!item) {
    return fail(404, `Không tìm thấy phiếu lương #${params.id}.`, 'NOT_FOUND');
  }
  return ok(item);
});

// POST /payslips/:id/pay
register('POST', '/payslips/:id/pay', ({ params, body }) => {
  const p = find<PayslipResponse>('payslips', params.id);
  if (!p) {
    return fail(404, `Không tìm thấy phiếu lương #${params.id}.`, 'NOT_FOUND');
  }
  if (p.status === 3 || String(p.status).toUpperCase() === 'PAID') {
    return fail(400, 'Phiếu lương này đã được chi trả trước đó.', 'ALREADY_PAID');
  }

  const actor = getCurrentUserFromStorage();
  const voucherCode = `PC-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
  const updated = update<PayslipResponse>('payslips', params.id, {
    status: 3,
    paidAt: body?.paidAt || new Date().toISOString(),
    paymentMethod: String(body?.paymentMethod || 'CASH').toUpperCase(),
    paidBy: actor?.fullName || 'Trần Minh Chủ Tiệm',
    cashbookVoucherCode: voucherCode,
    note: body?.note ?? p.note,
  });

  return ok(updated, 'Chi trả lương thành công.');
});

// POST /payslips/:id/advance
register('POST', '/payslips/:id/advance', ({ params, body }) => {
  const p = find<PayslipResponse>('payslips', params.id);
  if (!p) {
    return fail(404, `Không tìm thấy phiếu lương #${params.id}.`, 'NOT_FOUND');
  }
  const amount = Number(body?.amount) || 0;
  if (amount <= 0) {
    return fail(400, 'Số tiền tạm ứng phải lớn hơn 0.', 'VALIDATION_ERROR');
  }

  const advanceDeduction = (p.advanceDeduction || 0) + amount;
  const totalDeductions = (p.totalDeductions || 0) + amount;
  const netSalary = Math.max(0, (p.totalEarnings || 0) - totalDeductions);
  const remainingDebt = Math.max(0, totalDeductions - (p.totalEarnings || 0));

  const updated = update<PayslipResponse>('payslips', params.id, {
    advanceDeduction,
    totalDeductions,
    netSalary,
    remainingDebt,
    note: body?.note ? `${p.note ? `${p.note} | ` : ''}Tạm ứng: ${body.note}` : p.note,
  });

  return ok(updated, 'Ghi nhận tạm ứng lương thành công.');
});
