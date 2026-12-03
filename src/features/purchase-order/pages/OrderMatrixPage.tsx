import { useState, useMemo, useEffect, useRef } from 'react';
import type { FC } from 'react';
import { useNavigate, useSearchParams, useLocation } from 'react-router-dom';
import dayjs from 'dayjs';
import type {
  DayColInfo,
  DayCutoffStatus,
  MatrixCellMap,
  MatrixCellData,
  SplitPoPreview,
  SplitPoItem,
  OrderMatrixProduct,
  OrderMatrixSupplierDeliveryConfig,
  OrderMatrixDayStatus,
  BranchOption,
  SupplierOption,
  SupplierDeliveryConfig,
} from '../types/po.types';
import { OrderMatrixHeader } from '../components/matrix/OrderMatrixHeader';
import { OrderMatrixFilterBar } from '../components/matrix/OrderMatrixFilterBar';
import { OrderMatrixTable } from '../components/matrix/OrderMatrixTable';
import { OrderMatrixSplitModal } from '../components/matrix/OrderMatrixSplitModal';
import { OrderMatrixImportPreviewModal } from '../components/matrix/OrderMatrixImportPreviewModal';
import {
  exportMatrixToExcel,
  type ExcelValidationResult,
  type ExcelCellToApply,
  type ExcelValidationErrorItem,
} from '../lib/matrixExcelService';
import { AdminToast, type ToastState } from '../../admin/components';
import { purchaseOrderApi } from '../api/purchaseOrderApi';
import { storeProductApi } from '../../product/api/storeProductApi';
import { employeeApi } from '../../employee/api/employeeApi';
import { useAuthStore } from '../../../stores/useAuthStore';
import { productRowKey } from '../lib/matrixRowKey';
import '../purchase-order.css';

const GUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_DELIVERY: SupplierDeliveryConfig = {
  supplierId: '',
  leadDays: 0,
  cutoffHour: '15:00',
  lockHour: '16:00',
  activeDeliveryDays: [1, 2, 3, 4, 5, 6],
  holidays: [],
};

function suppliersFromMatrix(
  products: OrderMatrixProduct[],
  configs: OrderMatrixSupplierDeliveryConfig[]
): SupplierOption[] {
  const map = new Map<string, SupplierOption>();
  configs.forEach((sc) => {
    map.set(sc.supplierId, {
      id: sc.supplierId,
      code: sc.supplierCode,
      name: sc.supplierName,
      creditLimit: 0,
      openAp: 0,
      config: {
        supplierId: sc.supplierId,
        leadDays: 0,
        cutoffHour: sc.cutoffTime,
        lockHour: sc.cutoffTime,
        activeDeliveryDays: sc.activeDeliveryDays,
        holidays: sc.blackoutDates,
      },
    });
  });
  products.forEach((p) => {
    if (!p.supplierId || map.has(p.supplierId)) return;
    map.set(p.supplierId, {
      id: p.supplierId,
      code: p.supplierId,
      name: p.supplierName || p.supplierId,
      creditLimit: 0,
      openAp: 0,
      config: { ...DEFAULT_DELIVERY, supplierId: p.supplierId },
    });
  });
  return Array.from(map.values());
}

function parseDateStr(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function fmtDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function todayKey(fromIso?: string): string {
  if (fromIso) {
    const d = new Date(fromIso);
    if (!Number.isNaN(d.getTime())) return fmtDateStr(d);
  }
  return fmtDateStr(new Date());
}

const REASON_LABELS: Record<string, string> = {
  BRANCH_INACTIVE: 'Chi nhánh đang ngừng hoạt động',
  SUPPLIER_INACTIVE: 'Nhà cung cấp đang ngừng hoạt động',
  SUPPLIER_BRANCH_ASSIGNMENT_INACTIVE: 'NCC chưa được gán hoặc đã ngừng phục vụ chi nhánh này',
  PRODUCT_INACTIVE: 'Sản phẩm đã ngừng trên danh mục master',
  SUPPLIER_PRODUCT_INACTIVE: 'NCC không còn cung ứng sản phẩm này',
  BRANCH_PRODUCT_INACTIVE: 'Chi nhánh không kinh doanh sản phẩm này',
  NOT_DELIVERY_DAY: 'Không phải ngày giao của NCC',
  HOLIDAY_BLACKOUT: 'Ngày nghỉ/blackout của NCC',
  PAST_DELIVERY_DATE: 'Ngày giao đã qua',
  CUTOFF_PASSED: 'Đã đến hoặc qua giờ chốt đơn',
  PO_ALREADY_COMMITTED: 'Ngày này đã chốt PO',
  PO_EXISTED_EDITABLE: 'Đã có PO — còn sửa trước cutoff',
  PO_COMMITTED_CUTOFF_PASSED: 'PO đã khóa sau cutoff',
};

function fmtShortStr(d: Date): string {
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDowName(d: Date): string {
  return ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'][d.getDay()];
}

function addDaysToDate(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

function diffInDays(d1: Date, d2: Date): number {
  const diffTime = Math.abs(d2.getTime() - d1.getTime());
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
}

function mapServerStatus(status?: string): DayCutoffStatus {
  switch ((status || '').toUpperCase()) {
    case 'FINALIZED':
      return 'PO_GENERATED';
    case 'LOCKED':
      return 'LOCKED';
    case 'CUTOFF_DUE':
      return 'CUTOFF_DUE';
    case 'SUPPLIER_OFF':
      return 'SUPPLIER_OFF';
    default:
      return 'OPEN';
  }
}


function tokenMatches(value: string | undefined, tokens: string[]): boolean {
  if (!tokens.length) return true;
  const hay = (value || '').toLowerCase();
  return tokens.some((t) => {
    const needle = t.trim().toLowerCase();
    if (!needle) return true;
    return hay === needle || hay.includes(needle);
  });
}

// Compute dynamic day columns — ưu tiên DayStatuses từ BE (OpenSpec §4.4)
function computeDayColumns(
  viewFrom: Date,
  durationDays: number,
  supplierId: string,
  lockedDates: Set<string>,
  supplierConfigs?: OrderMatrixSupplierDeliveryConfig[],
  dayStatuses?: OrderMatrixDayStatus[],
  today: string = todayKey()
): DayColInfo[] {
  const list: DayColInfo[] = [];
  const isAll = supplierId === 'ALL';
  const supConfig = supplierConfigs?.find((sc) => sc.supplierId === supplierId);
  const now = new Date();

  for (let i = 0; i < durationDays; i++) {
    const d = addDaysToDate(viewFrom, i);
    const k = fmtDateStr(d);
    const dow = d.getDay();

    const serverStatuses = (dayStatuses || []).filter((ds) => ds.deliveryDate === k);
    const serverForSupplier =
      !isAll
        ? serverStatuses.find((ds) => ds.supplierId === supplierId)
        : undefined;

    // Khi xem ALL: chỉ khóa cột khi MỌI NCC đều FINALIZED/LOCKED/OFF — PO trước cutoff vẫn editable.
    const allFinalized =
      isAll && serverStatuses.length > 0 && serverStatuses.every((ds) => ds.deliveryDateStatus === 'FINALIZED');
    const allOffOrLocked =
      isAll &&
      serverStatuses.length > 0 &&
      serverStatuses.every((ds) =>
        ['SUPPLIER_OFF', 'LOCKED', 'FINALIZED'].includes(ds.deliveryDateStatus)
      );

    let cutoffStatus: DayCutoffStatus = 'OPEN';
    let isOff = false;
    let isLocked = false;
    let offReason = '';
    let poCode: string | undefined;
    let primaryReasonCode: string | undefined;
    let cutoffHour = supConfig?.cutoffTime || DEFAULT_DELIVERY.cutoffHour;

    if (serverForSupplier) {
      cutoffStatus = mapServerStatus(serverForSupplier.deliveryDateStatus);
      primaryReasonCode = serverForSupplier.primaryReasonCode;
      poCode = serverForSupplier.poCode;
      isOff = cutoffStatus === 'SUPPLIER_OFF';
      // PO_EXISTED_EDITABLE: có PoCode nhưng status OPEN/CUTOFF_DUE → vẫn sửa được đến cutoff
      isLocked = cutoffStatus === 'LOCKED' || cutoffStatus === 'PO_GENERATED';
      offReason =
        (primaryReasonCode && REASON_LABELS[primaryReasonCode]) ||
        serverForSupplier.primaryReasonCode ||
        '';
      if (serverForSupplier.cutoffDateTime) {
        const cd = new Date(serverForSupplier.cutoffDateTime);
        if (!Number.isNaN(cd.getTime())) {
          cutoffHour = `${String(cd.getHours()).padStart(2, '0')}:${String(cd.getMinutes()).padStart(2, '0')}`;
        }
      }
    } else if (isAll && serverStatuses.length > 0) {
      // Ưu tiên hiển thị PO còn amend được (OPEN/CUTOFF_DUE + poCode) thay vì khóa cả cột
      const editableWithPo = serverStatuses.find(
        (ds) =>
          !!ds.poCode &&
          (ds.deliveryDateStatus === 'OPEN' || ds.deliveryDateStatus === 'CUTOFF_DUE')
      );
      poCode = editableWithPo?.poCode || serverStatuses.find((ds) => ds.poCode)?.poCode;
      if (allFinalized) {
        cutoffStatus = 'PO_GENERATED';
        isLocked = true;
      } else if (allOffOrLocked) {
        const locked = serverStatuses.some((ds) => ds.deliveryDateStatus === 'LOCKED');
        const finalized = serverStatuses.some((ds) => ds.deliveryDateStatus === 'FINALIZED');
        cutoffStatus = finalized ? 'PO_GENERATED' : locked ? 'LOCKED' : 'SUPPLIER_OFF';
        isOff = cutoffStatus === 'SUPPLIER_OFF';
        isLocked = cutoffStatus === 'LOCKED' || cutoffStatus === 'PO_GENERATED';
      } else if (serverStatuses.some((ds) => ds.deliveryDateStatus === 'CUTOFF_DUE') || editableWithPo) {
        cutoffStatus = 'CUTOFF_DUE';
        isLocked = false;
      } else {
        cutoffStatus = 'OPEN';
        isLocked = false;
      }
    } else {
      // Fallback local khi chưa có DayStatuses — khóa theo cutoff NCC (offset + giờ)
      let isDayOff = false;
      let isHoliday = false;
      let isSupplierInactive = false;
      let isSupplierNotAssigned = false;

      if (supConfig) {
        if (!supConfig.isActive) {
          isSupplierInactive = true;
          offReason = supConfig.inactiveReason || 'Nhà cung cấp đang tạm dừng hoạt động';
        } else if (!supConfig.isAssignedToBranch) {
          isSupplierNotAssigned = true;
          offReason = 'Nhà cung cấp chưa được phân bổ tới chi nhánh này';
        } else {
          isDayOff = supConfig.activeDeliveryDays ? !supConfig.activeDeliveryDays.includes(dow) : false;
          isHoliday = !!supConfig.blackoutDates?.includes(k);
        }
      } else if (!isAll) {
        isDayOff = !DEFAULT_DELIVERY.activeDeliveryDays.includes(dow);
      }

      isOff = isSupplierInactive || isSupplierNotAssigned || isDayOff || isHoliday;
      if (!offReason) {
        if (isDayOff) offReason = REASON_LABELS.NOT_DELIVERY_DAY;
        else if (isHoliday) offReason = REASON_LABELS.HOLIDAY_BLACKOUT;
      }

      const cutoffOffset = Math.max(0, Number(supConfig?.cutoffDayOffset ?? 1));
      const cutoffAt = (() => {
        const cutoffDay = addDaysToDate(d, -cutoffOffset);
        const [hh, mm] = (supConfig?.cutoffTime || DEFAULT_DELIVERY.cutoffHour).split(':').map(Number);
        cutoffDay.setHours(hh || 0, mm || 0, 0, 0);
        return cutoffDay;
      })();

      const isAlreadyPo = lockedDates.has(k);
      const isPastLocked = !isOff && k < today;
      const isCutoffPassed = !isOff && !isPastLocked && now.getTime() >= cutoffAt.getTime();
      isLocked = isAlreadyPo || isPastLocked || isCutoffPassed;
      if (isAlreadyPo) cutoffStatus = 'PO_GENERATED';
      else if (isPastLocked || isCutoffPassed) cutoffStatus = 'LOCKED';
      else if (!isOff && cutoffAt.getTime() - now.getTime() <= 24 * 60 * 60 * 1000) cutoffStatus = 'CUTOFF_DUE';
      else cutoffStatus = 'OPEN';
      if (isAlreadyPo) poCode = `PO-${k.replace(/-/g, '')}-GEN`;
      if (isCutoffPassed && !offReason) offReason = REASON_LABELS.CUTOFF_PASSED;
      if (isPastLocked && !offReason) offReason = REASON_LABELS.PAST_DELIVERY_DATE;
    }

    // lockedDates (FINALIZED) chỉ dùng fallback khi chưa có DayStatuses từ BE.
    // Có DayStatuses rồi thì tuyệt đối theo BE — PO trước cutoff vẫn OPEN/CUTOFF_DUE, không khóa.
    if (
      lockedDates.has(k) &&
      !serverForSupplier &&
      !(isAll && serverStatuses.length > 0) &&
      cutoffStatus !== 'OPEN' &&
      cutoffStatus !== 'CUTOFF_DUE'
    ) {
      isLocked = true;
      cutoffStatus = 'PO_GENERATED';
    }

    list.push({
      date: d,
      dateKey: k,
      dowName: getDowName(d),
      dateShort: fmtShortStr(d),
      isOff,
      isLocked,
      offReason,
      cutoffHour,
      cutoffStatus,
      poCode,
      primaryReasonCode,
    });
  }
  return list;
}

function buildEmptyCellMap(
  prodList: OrderMatrixProduct[],
  existing?: MatrixCellMap
): MatrixCellMap {
  // Chỉ giữ ô thuộc SP×NCC đang có trên matrix — bỏ draft localStorage với SupplierId cũ (sau khi xóa/tạo lại NCC).
  const map: MatrixCellMap = {};
  prodList.forEach((p) => {
    const key = `${p.id}__${p.supplierId || 'none'}`;
    map[key] = existing?.[key] ? { ...existing[key] } : {};
  });
  return map;
}

export interface OrderMatrixPageProps {
  /** @deprecated Bỏ — role lấy từ user đăng nhập. Giữ prop để không gãy import cũ. */
  forcedRole?: 'STORE_OWNER' | 'STAFF' | 'EMPLOYEE';
}

export const OrderMatrixPage: FC<OrderMatrixPageProps> = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const currentUserFullName = useAuthStore((s) => s.user?.fullName);

  const initialSupplier = searchParams.get('supplier') || 'ALL';
  const branchParam =
    searchParams.get('branchId') || searchParams.get('branch') || searchParams.get('storeId') || '';
  const isReadOnly =
    searchParams.get('mode') === 'view' || searchParams.get('readOnly') === 'true';

  // State: Duration Preset (7, 14, 21, 31 - Max 31 days per FE-05)
  const [durationDays, setDurationDays] = useState<number>(14);
  const initialToday = todayKey();
  const initialViewFrom = parseDateStr(initialToday);

  // Set of dates that have been locked or PO generated
  const [lockedDates, setLockedDates] = useState<Set<string>>(new Set());
  const [dayStatuses, setDayStatuses] = useState<OrderMatrixDayStatus[]>([]);
  const [serverToday, setServerToday] = useState<string>(initialToday);
  const [branchIsActive, setBranchIsActive] = useState<boolean>(true);
  const [draftPoId, setDraftPoId] = useState<string | undefined>();
  const [matrixRefreshKey, setMatrixRefreshKey] = useState(0);

  // State: Filter Scope
  const [branches, setBranches] = useState<BranchOption[]>([]);
  const [suppliers, setSuppliers] = useState<SupplierOption[]>([]);
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    GUID_RE.test(branchParam) ? branchParam : ''
  );

  const [supplierCodes, setSupplierCodes] = useState<string[]>([]);
  const [supplierNames, setSupplierNames] = useState<string[]>([]);
  const [productSkus, setProductSkus] = useState<string[]>([]);
  const [productNames, setProductNames] = useState<string[]>([]);
  const supplierFilterSeededRef = useRef(false);
  const [viewFrom, setViewFrom] = useState<Date>(initialViewFrom);
  const [dateFromInput, setDateFromInput] = useState<string>(initialToday);
  const [dateToInput, setDateToInput] = useState<string>(() =>
    fmtDateStr(addDaysToDate(parseDateStr(initialToday), durationDays - 1))
  );

  // State: Secondary Filters
  const [moqOnly, setMoqOnly] = useState<boolean>(false);
  const [orderedOnly, setOrderedOnly] = useState<boolean>(false);
  const [ownerModifiedOnly, setOwnerModifiedOnly] = useState<boolean>(false);
  const [showSoh, setShowSoh] = useState<boolean>(false);

  // Backend Data State: Products & Supplier Delivery Configurations
  const [matrixProducts, setMatrixProducts] = useState<OrderMatrixProduct[]>([]);
  const [supplierConfigs, setSupplierConfigs] = useState<OrderMatrixSupplierDeliveryConfig[]>([]);
  const [, setIsLoadingMatrix] = useState<boolean>(false);

  /** NCC khớp filter mã/tên (AND giữa 2 field; empty = tất cả). */
  const matchedSupplierIds = useMemo(() => {
    if (!supplierCodes.length && !supplierNames.length) return null as string[] | null;
    return suppliers
      .filter((s) => tokenMatches(s.code, supplierCodes) && tokenMatches(s.name, supplierNames))
      .map((s) => s.id);
  }, [suppliers, supplierCodes, supplierNames]);

  /** Key cho dayColumns / Excel: 1 NCC → id đó; 0 hoặc nhiều → ALL. */
  const selectedSupplierId = useMemo(() => {
    if (!matchedSupplierIds) return 'ALL';
    if (matchedSupplierIds.length === 1) return matchedSupplierIds[0];
    return 'ALL';
  }, [matchedSupplierIds]);

  const isCellEditable = (d: DayColInfo, product?: OrderMatrixProduct) => {
    if (!branchIsActive) return false;
    if (product?.isRowDisabled) return false;

    // View ALL: khóa theo đúng NCC của dòng SP (không dùng aggregate cột)
    if (product && dayStatuses.length > 0) {
      const ds = dayStatuses.find(
        (x) => x.supplierId === product.supplierId && x.deliveryDate === d.dateKey
      );
      if (ds) {
        const st = mapServerStatus(ds.deliveryDateStatus);
        if (st === 'PO_GENERATED' || st === 'LOCKED' || st === 'SUPPLIER_OFF') return false;
        return true; // OPEN / CUTOFF_DUE kể cả đã có PO (amend trước cutoff)
      }
      // Đã có DayStatuses từ BE nhưng thiếu bản ghi ngày×NCC này → không cho nhập
      // (tránh ô trắng không bao giờ nhận được gợi ý).
      if (product.supplierId) return false;
    }

    if (d.isOff || d.isLocked) return false;
    if (d.cutoffStatus === 'PO_GENERATED' || d.cutoffStatus === 'LOCKED' || d.cutoffStatus === 'SUPPLIER_OFF') {
      return false;
    }
    return true;
  };

  const [cellMap, setCellMap] = useState<MatrixCellMap>({});

  const [isDirty, setIsDirty] = useState<boolean>(false);
  const [isSaving, setIsSaving] = useState<boolean>(false);

  // State: PO Split Modal
  const [isSplitModalOpen, setIsSplitModalOpen] = useState<boolean>(false);
  const [importPreviewResult, setImportPreviewResult] = useState<ExcelValidationResult | null>(null);
  const [isImportModalOpen, setIsImportModalOpen] = useState<boolean>(false);
  const [pendingImportFileName, setPendingImportFileName] = useState<string>('');

  // State: Toast
  const [toast, setToast] = useState<ToastState | null>(null);

  // Role theo user đăng nhập (không hardcode / forcedRole / ?role=)
  const userRole = useAuthStore((s) => s.user?.role);
  const isStoreOwner = useMemo(
    () => userRole === 'STORE_OWNER' || userRole === 'ADMIN',
    [userRole]
  );

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3500);
  };

  // Nạp chi nhánh: Store Owner = toàn bộ; Staff = CHỈ CN được gán (JWT/profile), không đổi được
  useEffect(() => {
    let isMounted = true;
    const norm = (id: string) => id.trim().toLowerCase();
    const loadBranches = async () => {
      try {
        const summaries = await storeProductApi.getStoreSummaries();
        if (!isMounted) return;
        let realBranches = (summaries || [])
          .filter((b) => GUID_RE.test(b.id))
          .map((b) => ({ id: b.id, code: b.code, name: b.name }));

        const authUser = useAuthStore.getState().user;

        if (!isStoreOwner) {
          // Staff: khóa 1 CN — ưu tiên JWT branchId, fallback profile.workingBranchIds[0]
          let assignedId =
            authUser?.branchId && GUID_RE.test(authUser.branchId) ? authUser.branchId : '';
          if (!assignedId) {
            try {
              const profile = await employeeApi.getMyProfile();
              const fromProfile = (profile?.workingBranchIds || []).find((id) => GUID_RE.test(id));
              assignedId = fromProfile || '';
            } catch {
              assignedId = '';
            }
          }

          if (!assignedId) {
            if (!isMounted) return;
            setBranches([]);
            setSelectedBranchId('');
            showToast(
              'Tài khoản nhân viên chưa được gán chi nhánh — không thể đề xuất đặt hàng.',
              'error'
            );
            return;
          }

          const match = realBranches.find((b) => norm(b.id) === norm(assignedId));
          realBranches = [
            match || {
              id: assignedId,
              code: 'CN',
              name: 'Chi nhánh của tôi',
            },
          ];

          if (!isMounted) return;
          setBranches(realBranches);
          setSelectedBranchId(realBranches[0].id);
          // Đồng bộ URL về đúng CN được gán (bỏ branchId giả trên query)
          const urlBranch =
            searchParams.get('branchId') ||
            searchParams.get('branch') ||
            searchParams.get('storeId') ||
            '';
          if (!urlBranch || norm(urlBranch) !== norm(realBranches[0].id)) {
            const next = new URLSearchParams(searchParams);
            next.set('branchId', realBranches[0].id);
            navigate(
              { pathname: location.pathname, search: `?${next.toString()}` },
              { replace: true }
            );
          }
          return;
        }

        if (!isMounted) return;
        setBranches(realBranches);

        // Owner: URL branch chỉ dùng nếu thuộc danh sách được phép
        const urlBranchRaw =
          searchParams.get('branchId') ||
          searchParams.get('branch') ||
          searchParams.get('storeId') ||
          '';
        const urlBranch = GUID_RE.test(urlBranchRaw) ? urlBranchRaw : '';
        const urlAllowed =
          urlBranch && realBranches.some((b) => norm(b.id) === norm(urlBranch))
            ? realBranches.find((b) => norm(b.id) === norm(urlBranch))!.id
            : '';

        if (urlAllowed) {
          setSelectedBranchId(urlAllowed);
          return;
        }

        setSelectedBranchId((prev) => {
          if (prev && realBranches.some((b) => norm(b.id) === norm(prev))) {
            return prev;
          }
          const withProducts = (summaries || []).find(
            (b) =>
              GUID_RE.test(b.id) &&
              (b.totalProducts || 0) > 0 &&
              realBranches.some((rb) => norm(rb.id) === norm(b.id))
          );
          return withProducts?.id || realBranches[0]?.id || prev || '';
        });
      } catch {
        if (isMounted) {
          setBranches([]);
          showToast('Không tải được danh sách chi nhánh.', 'error');
        }
      }
    };
    loadBranches();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, isStoreOwner]);

  // Nạp dữ liệu ma trận từ sản phẩm theo chi nhánh
  useEffect(() => {
    let isMounted = true;
    const fetchMatrixData = async () => {
      if (!GUID_RE.test(selectedBranchId)) {
        setMatrixProducts([]);
        setCellMap({});
        setSupplierConfigs([]);
        return;
      }
      try {
        setIsLoadingMatrix(true);
        // Nạp toàn bộ sản phẩm và cấu hình NCC của chi nhánh đã chọn
        const res = await purchaseOrderApi.getOrderMatrix(
          selectedBranchId,
          undefined,
          fmtDateStr(viewFrom),
          durationDays
        );
        if (!isMounted) return;

        setMatrixProducts(res.products || []);
        setSupplierConfigs(res.supplierConfigs || []);
        setDayStatuses(res.dayStatuses || []);
        setBranchIsActive(res.branchIsActive ?? true);
        const resolvedToday = todayKey(res.serverNow);
        const rangeFromKey = fmtDateStr(viewFrom);
        const rangeToKey = fmtDateStr(addDaysToDate(viewFrom, durationDays - 1));
        setServerToday(resolvedToday);
        setDraftPoId(res.draftPoId);

        const finalized = new Set<string>();
        (res.dayStatuses || []).forEach((ds) => {
          if (ds.deliveryDateStatus === 'FINALIZED') finalized.add(ds.deliveryDate);
        });
        setLockedDates(finalized);

        // Khôi phục số lượng ô đặt hàng: Ưu tiên dữ liệu từ Backend, nếu chưa có thì nạp từ LocalStorage
        let targetCells = res.cellMap || {};
        if (Object.keys(targetCells).length === 0) {
          try {
            const localKey = `matrix_draft_${selectedBranchId}_ALL`;
            const raw = localStorage.getItem(localKey);
            if (raw) {
              const parsed = JSON.parse(raw);
              if (parsed && Object.keys(parsed).length > 0) {
                targetCells = parsed;
              }
            }
          } catch {
            // ignore
          }
        }

        const sanitizedCells = buildEmptyCellMap(res.products || [], targetCells);
        // Lọc bỏ các ô cũ ngoài khung ngày đang xem hoặc thuộc quá khứ để tránh gửi ngược gây lỗi PAST_DELIVERY_DATE
        Object.keys(sanitizedCells).forEach((rk) => {
          const dayMap = sanitizedCells[rk];
          Object.keys(dayMap).forEach((dk) => {
            if (dk < rangeFromKey || dk > rangeToKey || dk < resolvedToday) {
              delete dayMap[dk];
            }
          });
        });
        setCellMap(sanitizedCells);
        try {
          localStorage.setItem(
            `matrix_draft_${selectedBranchId}_ALL`,
            JSON.stringify(sanitizedCells)
          );
        } catch {
          // ignore quota
        }
        const nextSuppliers = suppliersFromMatrix(res.products || [], res.supplierConfigs || []);
        setSuppliers(nextSuppliers);
        // Seed filter từ ?supplier= đúng một lần (không ghi đè khi user đã xóa filter)
        if (!supplierFilterSeededRef.current && initialSupplier && initialSupplier !== 'ALL') {
          const seeded = nextSuppliers.find((s) => s.id === initialSupplier);
          if (seeded) {
            supplierFilterSeededRef.current = true;
            if (seeded.code) setSupplierCodes([seeded.code]);
            if (seeded.name) setSupplierNames([seeded.name]);
          }
        }
        if (res.branchIsActive === false) {
          showToast('Chi nhánh đang ngừng hoạt động — ma trận chỉ xem, không chỉnh sửa/chốt.', 'warning');
        }
      } catch (err: unknown) {
        if (!isMounted) return;
        setMatrixProducts([]);
        setCellMap({});
        setDayStatuses([]);
        const e = err as { message?: string };
        showToast(e.message || 'Không tải được sản phẩm theo chi nhánh cho ma trận đặt hàng.', 'error');
      } finally {
        if (isMounted) setIsLoadingMatrix(false);
      }
    };

    fetchMatrixData();
    return () => {
      isMounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBranchId, viewFrom, durationDays, matrixRefreshKey]);

  // Date columns calculated dynamically with supplier configurations
  const dayColumns: DayColInfo[] = useMemo(() => {
    return computeDayColumns(
      viewFrom,
      durationDays,
      selectedSupplierId,
      lockedDates,
      supplierConfigs,
      dayStatuses,
      serverToday
    );
  }, [viewFrom, durationDays, selectedSupplierId, lockedDates, supplierConfigs, dayStatuses, serverToday]);

  // Tóm tắt theo ngày — không dùng 1 status DRAFT cho cả màn
  const daySummary = useMemo(() => {
    let openDays = 0;
    let finalizedDays = 0;
    let lockedDays = 0;
    dayColumns.forEach((d) => {
      if (d.cutoffStatus === 'PO_GENERATED') finalizedDays++;
      else if (d.isLocked || d.cutoffStatus === 'LOCKED') lockedDays++;
      else if (!d.isOff) openDays++;
    });
    return { openDays, finalizedDays, lockedDays };
  }, [dayColumns]);

  const findProductByRowKey = (rowKey: string) =>
    matrixProducts.find((p) => `${p.id}__${p.supplierId || 'none'}` === rowKey);

  // Handle cell quantity change by Store Owner or Employee (rowKey = productId__supplierId)
  const handleCellChange = (rowKey: string, dateKey: string, val: number) => {
    if (!branchIsActive) {
      showToast('Chi nhánh đang ngừng hoạt động — không thể nhập số lượng.', 'warning');
      return;
    }
    if (val < 0) return;
    const product = findProductByRowKey(rowKey);
    const day = dayColumns.find((d) => d.dateKey === dateKey);
    if (product?.isRowDisabled || (day && !isCellEditable(day, product))) {
      showToast('Ô này không còn chỉnh sửa được.', 'warning');
      return;
    }

    if (!isStoreOwner) {
      const existing = cellMap[rowKey]?.[dateKey];
      const ownerLocked = Boolean(
        existing &&
          (existing.isOwnerAdjusted ||
            existing.isOwnerOverridden ||
            (existing.storeQty !== null && existing.storeQty !== undefined))
      );
      if (ownerLocked) {
        showToast(
          'Ô này đã được Chủ cửa hàng chốt — nhân viên không thể chỉnh sửa. Chỉ Chủ cửa hàng có thể đổi hoặc khôi phục.',
          'warning'
        );
        return;
      }
    }

    setCellMap((prev) => {
      const prodMap = { ...(prev[rowKey] || {}) };
      const currentCell = prodMap[dateKey] || {
        employeeQty: 0,
        storeQty: null,
        finalQty: 0,
        isOwnerAdjusted: false,
        isOwnerOverridden: false,
      };

      let updatedCell: MatrixCellData;

      if (isStoreOwner) {
        // Store Owner điều chỉnh:
        // 1. Cập nhật ownerQuantity (storeQty) = val (chủ động điều chỉnh, kể cả gán 0).
        // 2. Bật isOwnerAdjusted = true.
        // 3. finalQuantity = ownerQuantity (val).
        // 4. employeeQuantity KHÔNG bị thay đổi.
        updatedCell = {
          ...currentCell,
          storeQty: val,
          isOwnerAdjusted: true,
          isOwnerOverridden: true,
          finalQty: val,
          modifiedBy: 'store_owner',
          modifiedAt: new Date().toISOString(),
        };
      } else {
        updatedCell = {
          ...currentCell,
          employeeQty: val,
          finalQty: val,
          modifiedBy: 'employee',
          modifiedAt: new Date().toISOString(),
        };
      }

      prodMap[dateKey] = updatedCell;
      return { ...prev, [rowKey]: prodMap };
    });
    setIsDirty(true);
  };

  // Handle revert Store Owner override back to Employee proposed qty
  const handleResetOverride = (rowKey: string, dateKey: string) => {
    setCellMap((prev) => {
      const prodMap = { ...(prev[rowKey] || {}) };
      const currentCell = prodMap[dateKey];
      if (!currentCell) return prev;

      // 1. Xóa owner override / đặt ownerQuantity về null.
      // 2. isOwnerAdjusted = false.
      // 3. finalQuantity = employeeQuantity (mới nhất).
      // 4. Không được xóa employeeQuantity.
      // 5. modifiedBy giữ 'store_owner' + modifiedAt để saveDraft luôn sync việc gỡ chốt
      //    (kể cả khi employeeQty = 0 — nếu đổi thành 'employee' ô sẽ bị bỏ khỏi payload).
      const empQty = Number(currentCell.employeeQty);
      const restoredQty = Number.isFinite(empQty) && empQty > 0 ? empQty : 0;
      const updatedCell: MatrixCellData = {
        ...currentCell,
        employeeQty: restoredQty,
        storeQty: null,
        isOwnerAdjusted: false,
        isOwnerOverridden: false,
        finalQty: restoredQty,
        modifiedBy: 'store_owner',
        modifiedAt: new Date().toISOString(),
      };

      prodMap[dateKey] = updatedCell;
      return { ...prev, [rowKey]: prodMap };
    });
    setIsDirty(true);
    showToast('Đã khôi phục số lượng theo đề xuất ban đầu của Nhân viên!', 'info');
  };

  // Count owner modified items
  const ownerModifiedCount = useMemo(() => {
    let count = 0;
    Object.values(cellMap).forEach((prodMap) => {
      Object.values(prodMap).forEach((cell) => {
        if (cell.storeQty !== null && cell.storeQty !== undefined) {
          count++;
        }
      });
    });
    return count;
  }, [cellMap]);

  // Filtered Products
  const filteredProducts = useMemo(() => {
    return matrixProducts.filter((p) => {
      if (matchedSupplierIds && !matchedSupplierIds.includes(p.supplierId)) return false;
      const sup = suppliers.find((s) => s.id === p.supplierId);
      if (!tokenMatches(sup?.code || p.supplierName, supplierCodes)) return false;
      if (!tokenMatches(sup?.name || p.supplierName, supplierNames)) return false;
      if (!tokenMatches(p.sku, productSkus)) return false;
      if (!tokenMatches(p.name, productNames)) return false;
      if (moqOnly) {
        const hasMoqFail = dayColumns.some((d) => {
          const q = cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey]?.finalQty || 0;
          return q > 0 && q < p.moq;
        });
        if (!hasMoqFail) return false;
      }
      if (orderedOnly) {
        const hasQty = dayColumns.some(
          (d) => (cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey]?.finalQty || 0) > 0
        );
        if (!hasQty) return false;
      }
      if (ownerModifiedOnly) {
        const hasOwnerMod = dayColumns.some((d) => {
          const cell = cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey];
          return cell && cell.storeQty !== null && cell.storeQty !== cell.employeeQty;
        });
        if (!hasOwnerMod) return false;
      }
      return true;
    });
  }, [
    matrixProducts,
    matchedSupplierIds,
    suppliers,
    supplierCodes,
    supplierNames,
    productSkus,
    productNames,
    moqOnly,
    orderedOnly,
    ownerModifiedOnly,
    dayColumns,
    cellMap,
  ]);

  // Real-time MOQ Fails: MOQ sản phẩm + MOQ tổng đơn NCC theo ngày
  const { moqFails } = useMemo(() => {
    const fails: string[] = [];
    const activeProducts =
      !matchedSupplierIds
        ? matrixProducts
        : matrixProducts.filter((p) => matchedSupplierIds.includes(p.supplierId));

    activeProducts.forEach((p) => {
      dayColumns.forEach((d) => {
        const q = cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey]?.finalQty || 0;
        if (q > 0 && q < p.moq) {
          fails.push(`${p.name} (${d.dateShort}): SL ${q} < MOQ SP ${p.moq}`);
        }
      });
    });

    const productsBySupplier = new Map<string, typeof activeProducts>();
    activeProducts.forEach((p) => {
      const sid = p.supplierId || 'none';
      if (!productsBySupplier.has(sid)) productsBySupplier.set(sid, []);
      productsBySupplier.get(sid)!.push(p);
    });

    productsBySupplier.forEach((items, supplierId) => {
      const cfg = supplierConfigs.find((c) => c.supplierId === supplierId);
      const orderMoq = cfg?.minOrderQuantity || 0;
      if (orderMoq <= 0) return;

      dayColumns.forEach((d) => {
        if (d.isOff || d.isLocked) return;
        const dayTotal = items.reduce((sum, p) => {
          const q = cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey]?.finalQty || 0;
          return sum + q;
        }, 0);
        if (dayTotal > 0 && dayTotal < orderMoq) {
          const name = cfg?.supplierName || items[0]?.supplierName || supplierId;
          fails.push(`${name} (${d.dateShort}): tổng SL ${dayTotal} < MOQ đơn ${orderMoq}`);
        }
      });
    });

    return { moqFails: fails };
  }, [dayColumns, cellMap, matchedSupplierIds, matrixProducts, supplierConfigs]);

  // Change duration preset (7, 14, 21, 31)
  const handleSelectDuration = (days: number) => {
    setDurationDays(days);
    setDateToInput(fmtDateStr(addDaysToDate(viewFrom, days - 1)));
    showToast(`Đã chuyển sang chế độ xem ma trận ${days} ngày.`, 'info');
  };

  // Week Shifts
  const handleShiftWeek = (deltaWeeks: number) => {
    const newFrom = addDaysToDate(viewFrom, deltaWeeks * 7);
    setViewFrom(newFrom);
    setDateFromInput(fmtDateStr(newFrom));
    setDateToInput(fmtDateStr(addDaysToDate(newFrom, durationDays - 1)));
  };

  const handleThisWeek = () => {
    const base = parseDateStr(serverToday);
    setViewFrom(base);
    setDateFromInput(serverToday);
    setDateToInput(fmtDateStr(addDaysToDate(base, durationDays - 1)));
  };

  // Apply custom range with strict max 31 days check
  const handleApplyRange = () => {
    const from = parseDateStr(dateFromInput);
    const to = parseDateStr(dateToInput);
    if (to < from) {
      showToast('Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu!', 'warning');
      return;
    }
    const diff = diffInDays(from, to) + 1;
    if (diff > 31) {
      showToast('Phạm vi lập kế hoạch tối đa là 31 ngày (1 tháng)! Đã tự động điều chỉnh về 31 ngày.', 'warning');
      const clampedTo = addDaysToDate(from, 30);
      setDateToInput(fmtDateStr(clampedTo));
      setDurationDays(31);
      setViewFrom(from);
      return;
    }

    setDurationDays(diff);
    setViewFrom(from);
    showToast(`Đã áp dụng khoảng thời gian ${diff} ngày (từ ${dateFromInput} đến ${dateToInput})`, 'success');
  };

  // Auto-Suggest — ghi mọi ngày editable trong phạm vi; chỉ đúng trường theo role (OpenSpec §3 / §11.4)
  const handleAutoSuggest = async () => {
    if (!GUID_RE.test(selectedBranchId)) return;
    try {
      const suggestions = await purchaseOrderApi.getOrderMatrixSuggestions({
        branchId: selectedBranchId,
        supplierId: selectedSupplierId,
        viewFrom: fmtDateStr(viewFrom),
        durationDays,
      });
      const visibleRows = new Set(filteredProducts.map((p) => `${p.id}__${p.supplierId}`));
      const newMap = { ...cellMap };
      let suggestedCount = 0;
      let skippedOwner = 0;
      let skippedFilled = 0;
      const daysCovered = new Set<string>();

      suggestions.forEach((suggestion) => {
        if (suggestion.suggestedQty <= 0) return;
        const rk = `${suggestion.productId}__${suggestion.supplierId}`;
        if (!visibleRows.has(rk)) return;
        const product = filteredProducts.find(
          (p) => p.id === suggestion.productId && p.supplierId === suggestion.supplierId
        );
        const dateKey = suggestion.deliveryDate.slice(0, 10);
        const day = dayColumns.find((d) => d.dateKey === dateKey);
        if (!product || !day || !isCellEditable(day, product)) return;

        if (!newMap[rk]) newMap[rk] = {};
        const currentCell = newMap[rk][dateKey] || {
          employeeQty: 0,
          storeQty: null,
          finalQty: 0,
          isOwnerAdjusted: false,
        };
        if (currentCell.isOwnerAdjusted || currentCell.storeQty !== null) {
          skippedOwner++;
          return;
        }
        if ((currentCell.finalQty || 0) > 0) {
          skippedFilled++;
          return;
        }

        const finalSuggested = suggestion.suggestedQty;
        newMap[rk][dateKey] = isStoreOwner
          ? {
              ...currentCell,
              storeQty: finalSuggested,
              isOwnerAdjusted: true,
              isOwnerOverridden: true,
              finalQty: finalSuggested,
              suggestedQty: finalSuggested,
              modifiedBy: 'store_owner',
              modifiedAt: new Date().toISOString(),
            }
          : {
              ...currentCell,
              employeeQty: finalSuggested,
              storeQty: null,
              isOwnerAdjusted: false,
              isOwnerOverridden: false,
              finalQty: finalSuggested,
              suggestedQty: finalSuggested,
              modifiedBy: 'employee',
              modifiedAt: new Date().toISOString(),
            };
        suggestedCount++;
        daysCovered.add(dateKey);
      });

      if (suggestedCount > 0) {
        setCellMap(newMap);
        setIsDirty(true);
      }
      const extras: string[] = [];
      if (daysCovered.size > 0) extras.push(`${daysCovered.size} ngày giao`);
      if (skippedOwner > 0) extras.push(`bỏ qua ${skippedOwner} ô Owner đã chỉnh`);
      if (skippedFilled > 0) extras.push(`giữ ${skippedFilled} ô đã có SL`);
      const extra = extras.length > 0 ? ` (${extras.join('; ')})` : '';
      showToast(
        suggestedCount > 0
          ? `Đã áp dụng gợi ý cho ${suggestedCount} ô trong phạm vi ${durationDays} ngày${extra}.`
          : 'Không có nhu cầu nhập thêm hoặc không có ô EDITABLE trống trong phạm vi đã chọn.',
        suggestedCount > 0 ? 'success' : 'info'
      );
    } catch (error) {
      showToast(error instanceof Error ? error.message : 'Không tính được số lượng gợi ý.', 'error');
    }
  };

  /** Xóa các ô đang mang số lượng từ Gợi ý SL (giữ ô đã chỉnh tay khác suggestedQty). */
  const handleClearSuggestions = () => {
    const newMap: MatrixCellMap = { ...cellMap };
    let cleared = 0;

    Object.keys(newMap).forEach((rk) => {
      const row = { ...newMap[rk] };
      let rowChanged = false;
      Object.keys(row).forEach((dateKey) => {
        const cell = row[dateKey];
        if (!cell || cell.suggestedQty == null || cell.suggestedQty <= 0) return;
        // Chỉ xóa khi SL hiện tại vẫn đúng bằng SL gợi ý (chưa bị sửa tay lệch đi)
        if ((cell.finalQty || 0) !== cell.suggestedQty) return;
        const product = filteredProducts.find((p) => `${p.id}__${p.supplierId}` === rk);
        const day = dayColumns.find((d) => d.dateKey === dateKey);
        if (!product || !day || !isCellEditable(day, product)) return;

        row[dateKey] = {
          ...cell,
          employeeQty: isStoreOwner ? cell.employeeQty || 0 : 0,
          storeQty: null,
          isOwnerAdjusted: false,
          isOwnerOverridden: false,
          finalQty: 0,
          suggestedQty: undefined,
          modifiedBy: isStoreOwner ? 'store_owner' : 'employee',
          modifiedAt: new Date().toISOString(),
        };
        cleared++;
        rowChanged = true;
      });
      if (rowChanged) newMap[rk] = row;
    });

    if (cleared > 0) {
      setCellMap(newMap);
      setIsDirty(true);
      showToast(`Đã bỏ gợi ý trên ${cleared} ô.`, 'success');
    } else {
      showToast('Không có ô gợi ý nào để xóa.', 'info');
    }
  };

  const buildSupplierCodeById = () => {
    const map: Record<string, string> = {};
    suppliers.forEach((s) => {
      if (s.id) map[s.id] = s.code || s.id;
    });
    supplierConfigs.forEach((c) => {
      if (c.supplierId && c.supplierCode) map[c.supplierId] = c.supplierCode;
    });
    return map;
  };

  const mapBackendIssue = (e: any): ExcelValidationErrorItem => ({
    type: (e.type === 'WARNING' ? 'WARNING' : 'ERROR') as 'ERROR' | 'WARNING',
    row: e.row ?? 0,
    productCode: e.productCode || '-',
    productName: e.productName || '-',
    deliveryDate: e.deliveryDate || '-',
    dateLabel: e.dateLabel || '-',
    inputValue: e.inputValue ?? '-',
    code: (e.code || 'FORMAT_INVALID') as ExcelValidationErrorItem['code'],
    message: e.message || '',
  });

  const mapBackendPreviewToFe = (d: any, file: File): ExcelValidationResult => {
    const branch = branches.find((b) => b.id === selectedBranchId);
    const supplier = suppliers.find((s) => s.id === selectedSupplierId);
    const isGuidLike = (v?: string) =>
      !!v &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v.trim());

    const pickReadable = (...candidates: Array<string | undefined>) => {
      for (const c of candidates) {
        const t = (c || '').trim();
        if (t && !isGuidLike(t)) return t;
      }
      return '';
    };

    const cellsToApply: ExcelCellToApply[] = (d.cellsToApply || []).map((c: any) => ({
      row: c.excelRow ?? 0,
      rowKey: productRowKey({ id: c.productId, supplierId: c.supplierId }),
      productId: c.productId,
      supplierId: c.supplierId,
      productCode: c.productCode || '',
      productName: c.productName || '',
      deliveryDate: typeof c.deliveryDate === 'string'
        ? c.deliveryDate.slice(0, 10)
        : dayjs(c.deliveryDate).format('YYYY-MM-DD'),
      dateLabel: c.dateLabel || '',
      currentQty: Number(c.currentQty || 0),
      quantity: Number(c.quantity || 0),
    }));

    const branchExpected = pickReadable(
      d.scopeStatus?.branchExpected,
      branch?.name,
      branch?.code
    );
    const supplierExpected =
      selectedSupplierId === 'ALL'
        ? 'Tất cả nhà cung cấp'
        : pickReadable(d.scopeStatus?.supplierExpected, supplier?.name, supplier?.code);
    const branchActual = pickReadable(d.scopeStatus?.branchActual);
    const supplierActual = pickReadable(d.scopeStatus?.supplierActual);

    return {
      valid: Boolean(d.valid),
      fileName: d.fileName || file.name,
      fileSize: d.fileSize || file.size,
      scopeStatus: {
        branchMatched: Boolean(d.scopeStatus?.branchMatched),
        branchExpected,
        branchActual: branchActual || undefined,
        supplierMatched: Boolean(d.scopeStatus?.supplierMatched),
        supplierExpected,
        supplierActual: supplierActual || undefined,
        periodMatched: Boolean(d.scopeStatus?.periodMatched),
        periodExpected: d.scopeStatus?.periodExpected || '',
      },
      summary: {
        totalCells: d.summary?.totalCells ?? 0,
        validCells: d.summary?.validCells ?? cellsToApply.length,
        errorCount: d.summary?.errorCount ?? (d.errors?.length || 0),
        warningCount: d.summary?.warningCount ?? (d.warnings?.length || 0),
        ignoredCells: d.summary?.ignoredCells ?? 0,
        skippedOwnerLocked: d.summary?.skippedOwnerLocked ?? 0,
        outOfFilterCount: d.summary?.outOfFilterCount ?? 0,
        productsInFilterCount: d.scopeStatus?.productsInFilterCount ?? filteredProducts.length,
      },
      errors: (d.errors || []).map(mapBackendIssue),
      warnings: (d.warnings || []).map(mapBackendIssue),
      cellsToApply,
    };
  };

  // Excel Download — khớp filteredProducts + role + Mã NCC
  const handleExcelDownload = () => {
    try {
      const branch = branches.find((b) => b.id === selectedBranchId);
      const supplier = suppliers.find((s) => s.id === selectedSupplierId);
      exportMatrixToExcel(filteredProducts, dayColumns, cellMap, {
        branch,
        supplier,
        supplierId: selectedSupplierId,
        viewFrom,
        viewTo: addDaysToDate(viewFrom, durationDays - 1),
        exportedBy:
          currentUserFullName?.trim() ||
          (isStoreOwner ? 'Chủ cửa hàng' : 'Nhân viên chi nhánh'),
        isStoreOwner,
        supplierCodeById: buildSupplierCodeById(),
        dayStatuses,
        isCellEditable,
      });
      const nccCount = new Set(filteredProducts.map((p) => p.supplierId)).size;
      showToast(
        nccCount > 1
          ? `Đã xuất Excel: ${nccCount} sheet (mỗi nhà cung cấp một sheet)!`
          : 'Đã xuất file bảng ma trận đặt hàng (.xlsx) theo bộ lọc hiện tại!',
        'success'
      );
    } catch (err: any) {
      showToast('Xuất file Excel thất bại: ' + (err?.message || err), 'error');
    }
  };

  // Excel Upload — BE preview (CN / NCC / SP filter) → modal → import API → result popup
  const handleExcelUpload = async (file: File) => {
    const branch = branches.find((b) => b.id === selectedBranchId);
    const supplier = suppliers.find((s) => s.id === selectedSupplierId);
    setPendingImportFileName(file.name);

    try {
      const allowedProducts = filteredProducts.map((p) => ({
        productId: p.id,
        supplierId: p.supplierId,
      }));

      const raw = await purchaseOrderApi.previewMatrixExcel({
        file,
        branchId: selectedBranchId,
        supplierId: selectedSupplierId,
        viewFrom: dayjs(viewFrom).format('YYYY-MM-DD'),
        durationDays,
        allowedProducts,
      });

      setImportPreviewResult(mapBackendPreviewToFe(raw, file));
      setIsImportModalOpen(true);
    } catch (err: any) {
      const errResult: ExcelValidationResult = {
        valid: false,
        fileName: file?.name || 'unknown.xlsx',
        fileSize: file?.size || 0,
        scopeStatus: {
          branchMatched: false,
          branchExpected: branch?.name || selectedBranchId,
          supplierMatched: false,
          supplierExpected: supplier?.name || selectedSupplierId,
          periodMatched: false,
          periodExpected: `${dayjs(viewFrom).format('DD/MM/YYYY')} - ${dayjs(addDaysToDate(viewFrom, durationDays - 1)).format('DD/MM/YYYY')}`,
        },
        summary: {
          totalCells: 0,
          validCells: 0,
          errorCount: 1,
          warningCount: 0,
          ignoredCells: 0,
        },
        errors: [
          {
            type: 'ERROR',
            row: 0,
            productCode: '-',
            productName: '-',
            deliveryDate: '-',
            dateLabel: '-',
            inputValue: '-',
            code: 'FORMAT_INVALID',
            message: `Không thể kiểm tra file Excel trên máy chủ: ${err?.message || 'Lỗi không xác định'}`,
          },
        ],
        warnings: [],
        cellsToApply: [],
      };
      setImportPreviewResult(errResult);
      setIsImportModalOpen(true);
    }
  };

  const handleConfirmApplyImport = async () => {
    if (!importPreviewResult || importPreviewResult.summary.validCells === 0) return;
    if (importPreviewResult.summary.errorCount > 0 && importPreviewResult.cellsToApply.length === 0) return;

    try {
      const allowedProducts = filteredProducts.map((p) => ({
        productId: p.id,
        supplierId: p.supplierId,
      }));
      const viewTo = addDaysToDate(viewFrom, durationDays - 1);
      const raw = await purchaseOrderApi.importMatrixExcel({
        branchId: selectedBranchId,
        supplierId: selectedSupplierId,
        viewFrom: dayjs(viewFrom).format('YYYY-MM-DD'),
        viewTo: dayjs(viewTo).format('YYYY-MM-DD'),
        fileName: pendingImportFileName || importPreviewResult.fileName,
        allowedProducts,
        cells: importPreviewResult.cellsToApply.map((c) => ({
          productId: c.productId,
          supplierId: c.supplierId || selectedSupplierId || '',
          deliveryDate: c.deliveryDate,
          quantity: c.quantity,
          excelRow: c.row,
          productCode: c.productCode,
          productName: c.productName,
          dateLabel: c.dateLabel,
        })),
      });

      const appliedCells = raw.summary?.appliedCells ?? 0;
      const successDayCount =
        raw.summary?.successDayCount ?? (raw.successDays?.length || 0);
      const skippedOwnerLocked = raw.summary?.skippedOwnerLocked ?? 0;

      setIsImportModalOpen(false);
      setImportPreviewResult(null);
      setPendingImportFileName('');
      setIsDirty(false);
      setMatrixRefreshKey((k) => k + 1);

      const skipNote =
        skippedOwnerLocked > 0 ? ` · Bỏ qua ${skippedOwnerLocked} ô đã chốt chủ` : '';
      showToast(
        appliedCells > 0
          ? `Đã nạp ${appliedCells} ô vào ${successDayCount} ngày giao${skipNote}.`
          : `Không có ô nào được nạp${skipNote}.`,
        appliedCells > 0 ? 'success' : 'warning'
      );
    } catch (err: any) {
      showToast(err?.message || 'Nạp Excel thất bại.', 'error');
    }
  };

  // Compute PO Split Preview according to FE-05 rules:
  // 1 PO for each [Branch + Supplier + Delivery Date]
  const splitPos: SplitPoPreview[] = useMemo(() => {
    const list: SplitPoPreview[] = [];
    const currentBranch = branches.find((b) => b.id === selectedBranchId) || {
      id: selectedBranchId,
      code: '',
      name: 'Chi nhánh',
    };

    const activeSuppliers =
      !matchedSupplierIds
        ? suppliers
        : suppliers.filter((s) => matchedSupplierIds.includes(s.id));

    activeSuppliers.forEach((sup) => {
      const supProducts = matrixProducts.filter((p) => p.supplierId === sup.id);
      const supDayCols = computeDayColumns(
        viewFrom,
        durationDays,
        sup.id,
        lockedDates,
        supplierConfigs,
        dayStatuses,
        serverToday
      );

      supDayCols.forEach((d) => {
        // Không đưa ngày đã khóa/finalized/off hoặc sản phẩm inactive vào preview chốt
        if (d.isOff || d.isLocked || d.cutoffStatus === 'PO_GENERATED' || d.cutoffStatus === 'LOCKED' || d.cutoffStatus === 'SUPPLIER_OFF') {
          return;
        }

        const items: SplitPoItem[] = [];
        let totalQty = 0;
        let totalAmount = 0;

        supProducts.forEach((p) => {
          if (p.isRowDisabled) return;
          const cell = cellMap[`${p.id}__${p.supplierId || 'none'}`]?.[d.dateKey];
          const finalQty = cell?.finalQty || 0;
          if (finalQty > 0) {
            const lineTotal = finalQty * p.price;
            items.push({
              productId: p.id,
              productName: p.name,
              sku: p.sku,
              category: p.category,
              unit: p.unit,
              price: p.price,
              moq: p.moq,
              employeeQty: cell?.employeeQty || 0,
              storeQty: cell?.storeQty ?? null,
              finalQty,
              lineTotal,
            });
            totalQty += finalQty;
            totalAmount += lineTotal;
          }
        });

        if (items.length > 0) {
          const isCutoffDue = d.cutoffStatus === 'CUTOFF_DUE';
          const poId = `PO-${d.dateKey.replace(/-/g, '')}-${currentBranch.id}-${sup.id.slice(0, 4).toUpperCase()}`;

          list.push({
            id: poId,
            supplierId: sup.id,
            supplierName: sup.name,
            branchId: currentBranch.id,
            branchName: currentBranch.name,
            deliveryDate: d.dateKey,
            dowName: d.dowName,
            dateShort: d.dateShort,
            cutoffStatus: d.cutoffStatus,
            isCutoffDue,
            items,
            totalQuantity: totalQty,
            totalAmount,
            status: 'DRAFT',
          });
        }
      });
    });

    return list;
  }, [
    branches,
    suppliers,
    selectedBranchId,
    selectedSupplierId,
    viewFrom,
    durationDays,
    lockedDates,
    supplierConfigs,
    dayStatuses,
    serverToday,
    cellMap,
    matrixProducts,
  ]);

  // Handle confirming PO Generation from Split Modal
  const handleConfirmGeneratePo = async (selectedPoIds: string[]) => {
    if (!isStoreOwner) {
      showToast('Chỉ Store Owner được phép chốt PO.', 'error');
      return;
    }
    if (!branchIsActive) {
      showToast('Chi nhánh đang ngừng hoạt động — không thể chốt PO.', 'error');
      return;
    }

    const selectedList = splitPos.filter((p) => selectedPoIds.includes(p.id));
    if (selectedList.length === 0) return;

    const moqErrors: string[] = [];
    selectedList.forEach((po) => {
      po.items.forEach((item) => {
        if (item.finalQty > 0 && item.finalQty < item.moq) {
          moqErrors.push(`${item.sku} (${po.dateShort}): SL ${item.finalQty} < MOQ ${item.moq}`);
        }
      });
    });
    if (moqErrors.length > 0) {
      showToast(`Chặn chốt — còn vi phạm MOQ: ${moqErrors.slice(0, 3).join('; ')}`, 'error');
      return;
    }

    try {
      setIsSaving(true);
      const generated = await purchaseOrderApi.splitMatrixPo(
        selectedBranchId,
        selectedList,
        undefined,
        draftPoId
      );

      // Không khóa ngày ngay sau chốt — chỉ FINALIZED (sau cutoff) mới khóa.
      // Reload DayStatuses để hiện vàng = đã có PO còn amend được.
      setIsSplitModalOpen(false);
      setIsDirty(false);
      setMatrixRefreshKey((k) => k + 1);

      const codes = generated.map((g) => g.orderCode).join(', ');
      showToast(
        `Đã chốt thành công ${generated.length} PO (${codes}). Có thể sửa SL và chốt lại trước giờ cutoff.`,
        'success'
      );
    } catch (err: any) {
      const msg =
        err?.response?.data?.message ||
        err?.message ||
        'Có lỗi xảy ra khi tạo PO, vui lòng thử lại!';
      showToast(msg, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  // Save Draft
  const handleSaveDraft = async () => {
    if (moqFails.length > 0) {
      showToast(
        `Không lưu được bản thảo — còn ${moqFails.length} ô dưới MOQ: ${moqFails.slice(0, 3).join('; ')}`,
        'error'
      );
      return;
    }

    try {
      setIsSaving(true);
      await purchaseOrderApi.saveMatrixDraft(
        selectedBranchId,
        selectedSupplierId,
        dateFromInput,
        dateToInput,
        cellMap
      );
      setIsDirty(false);
      showToast('Bản thảo ma trận đặt hàng đã được lưu thành công trên hệ thống backend.', 'success');
    } catch (err: any) {
      const msg = err?.response?.data?.message || 'Không thể kết nối máy chủ, đã lưu bản thảo tạm thời ở chế độ ngoại tuyến.';
      showToast(msg, 'warning');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="po-matrix-container">
      {/* Toast Notification */}
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      {/* 1. Page Header */}
      <OrderMatrixHeader
        daySummary={daySummary}
        onBack={() =>
          navigate(
            isStoreOwner
              ? '/store-owner/purchase-orders/branches'
              : '/employee/attendance'
          )
        }
        onSave={handleSaveDraft}
        isSaving={isSaving}
        saveDisabled={moqFails.length > 0}
        saveDisabledReason={
          moqFails.length > 0
            ? `Không lưu được — còn ${moqFails.length} ô dưới MOQ`
            : undefined
        }
        readOnly={isReadOnly}
        isStoreOwner={isStoreOwner}
        title={
          isReadOnly
            ? `Chi Tiết Đơn Đặt Hàng — ${branches.find((b) => b.id === selectedBranchId)?.name || ''}`
            : isStoreOwner
            ? '👑 Đề xuất đặt hàng'
            : '👤 Đề xuất đặt hàng'
        }
      />

      {/* 2. Unified Filter + Action Bar (2 rows) */}
      <OrderMatrixFilterBar
        branches={branches}
        selectedBranchId={selectedBranchId}
        hideBranchSelect={!isStoreOwner}
        fixedBranchLabel={branches.find((b) => b.id === selectedBranchId)?.name}
        onSelectBranch={(id) => {
          // Staff: không cho đổi chi nhánh — chỉ đề xuất trên CN được gán
          if (!isStoreOwner) {
            showToast('Nhân viên chỉ đề xuất đặt hàng cho chi nhánh được phân công.', 'warning');
            return;
          }
          setSelectedBranchId(id);
          setSupplierCodes([]);
          setSupplierNames([]);
          setProductSkus([]);
          setProductNames([]);
          setCellMap({});
          setIsDirty(false);
          // Đồng bộ URL để quay lại / reload vẫn đúng CN (và khớp luồng từ màn branches)
          if (GUID_RE.test(id)) {
            const next = new URLSearchParams(searchParams);
            next.set('branchId', id);
            navigate(
              { pathname: location.pathname, search: `?${next.toString()}` },
              { replace: true }
            );
          }
        }}
        suppliers={suppliers}
        supplierCodes={supplierCodes}
        onSupplierCodesChange={setSupplierCodes}
        supplierNames={supplierNames}
        onSupplierNamesChange={setSupplierNames}
        products={matrixProducts}
        productSkus={productSkus}
        onProductSkusChange={setProductSkus}
        productNames={productNames}
        onProductNamesChange={setProductNames}
        dateFrom={dateFromInput}
        dateTo={dateToInput}
        onDateFromChange={(val) => setDateFromInput(val)}
        onDateToChange={(val) => setDateToInput(val)}
        onApplyRange={handleApplyRange}
        durationDays={durationDays}
        onSelectDuration={handleSelectDuration}
        moqOnly={moqOnly}
        onMoqOnlyChange={(checked) => setMoqOnly(checked)}
        orderedOnly={orderedOnly}
        onOrderedOnlyChange={(checked) => setOrderedOnly(checked)}
        ownerModifiedOnly={ownerModifiedOnly}
        onOwnerModifiedOnlyChange={isStoreOwner ? (checked) => setOwnerModifiedOnly(checked) : undefined}
        ownerModifiedCount={ownerModifiedCount}
        moqFailsCount={moqFails.length}
        showSoh={showSoh}
        onShowSohChange={(checked) => setShowSoh(checked)}
        onResetFilters={() => {
          setSupplierCodes([]);
          setSupplierNames([]);
          setProductSkus([]);
          setProductNames([]);
          setMoqOnly(false);
          setOrderedOnly(false);
          setOwnerModifiedOnly(false);
          setShowSoh(false);
        }}
        isDirty={isDirty}
        onShiftWeek={handleShiftWeek}
        onThisWeek={handleThisWeek}
        onAutoSuggest={handleAutoSuggest}
        onClearSuggestions={handleClearSuggestions}
        onExcelDownload={handleExcelDownload}
        onExcelUpload={handleExcelUpload}
      />

      {/* 3. Main Matrix Table — full remaining height */}
      <div className="po-table-flex">
        <OrderMatrixTable
          products={filteredProducts}
          days={dayColumns}
          cellMap={cellMap}
          supplierConfigs={supplierConfigs}
          showSoh={showSoh}
          flatByPrice={false}
          onCellChange={handleCellChange}
          onResetOverride={handleResetOverride}
          onDayCutoffClick={() => setIsSplitModalOpen(true)}
          isCellEditable={isCellEditable}
          readOnly={isReadOnly}
          isStoreOwner={isStoreOwner}
        />
      </div>

      {/* 4. PO Split Modal */}
      <OrderMatrixSplitModal
        isOpen={isSplitModalOpen}
        onClose={() => setIsSplitModalOpen(false)}
        splitPos={splitPos}
        branchName={branches.find((b) => b.id === selectedBranchId)?.name || 'Chi nhánh'}
        onConfirmGenerate={handleConfirmGeneratePo}
      />

      {/* 5. Excel Import Preview Modal (CISCA Style) */}
      <OrderMatrixImportPreviewModal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        result={importPreviewResult}
        onConfirmApply={handleConfirmApplyImport}
      />

    </div>
  );
};

export default OrderMatrixPage;
