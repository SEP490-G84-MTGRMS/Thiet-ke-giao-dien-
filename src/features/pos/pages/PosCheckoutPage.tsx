import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { FC } from 'react';
import { AlertTriangle, ShieldAlert, AlertOctagon, Zap, Clock } from 'lucide-react';
import { AdminToast, type ToastState } from '../../admin/components';
import { ConfirmDialog } from '../../../components/common';
import type { OrderTab, CartItem, Product, Customer, ReceiptData, PaymentMethod, PaymentSplitItem } from '../types/pos.types';
import {
  mockCustomers,
  mockCustomersAnNhien,
  createInitialCartItem,
} from '../mock/posMockData';
import { PosHeader } from '../components/PosHeader';
import {
  PosCartTable,
  getCartStockViolations,
  resolveCartItemConversionRate,
} from '../components/PosCartTable';
import { PosPaymentPanel } from '../components/PosPaymentPanel';
import { PosBranchPopover } from '../components/PosBranchPopover';
import { PosInlineCatalogPanel } from '../components/PosInlineCatalogPanel';
import { QuickAddProductModal } from '../components/modals/QuickAddProductModal';
import {
  PosUnitSelectModal,
  getProductUnitOptions,
  type PosUnitOption,
  type PosUnitQuantitySelection,
  type PosUnitSelectBatchContext,
} from '../components/modals/PosUnitSelectModal';
import { AddCustomerModal } from '../components/modals/AddCustomerModal';
import { VietQrModal } from '../components/modals/VietQrModal';
import { BelowCostWarningModal } from '../components/modals/BelowCostWarningModal';
import { PosReceiptModal } from '../components/PosReceiptModal';
import { PosInventoryLookupModal } from '../components/modals/PosInventoryLookupModal';
import { useBarcodeScanner } from '../../../hooks/useBarcodeScanner';
import { httpClient } from '../../../api/httpClient';
import { posOrderApi } from '../api/posOrderApi';
import { posShiftApi } from '../api/posShiftApi';
import type { ShiftDetailResponse, CashierShiftEligibilityDto } from '../types/posShift.types';
import { OpenShiftModal } from '../components/modals/OpenShiftModal';
import { CashMovementModal } from '../components/modals/CashMovementModal';
import { CloseShiftModal } from '../components/modals/CloseShiftModal';
type OwnerShiftMode = 'attach' | 'shiftless';
import { storeProductApi } from '../../product/api/storeProductApi';
import { promotionApi, type LoyaltyConfigDto, type CartGiftItemDto } from '../../promotion/api/promotionApi';
import { employeeApi } from '../../employee/api/employeeApi';
import { repackApi, type PackageScanDto } from '../../batch/api/repackApi';
import { useAuthStore } from '../../../stores/useAuthStore';
import { unlockPaymentAudio } from '../utils/paymentVoiceAlert';
import { printThermalElementById } from '../../../utils/printHtmlDocument';
import { usePosPaymentVoiceListener } from '../hooks/usePosPaymentVoiceListener';
import '../pos.css';

const getPosStorageScope = (tenantId: string, userId: string) => `${tenantId}_${userId || 'anonymous'}`;

const getInitialTabs = (tenantId: string, userId: string): OrderTab[] => {
  try {
    const key = `mtgrms_pos_tabs_${getPosStorageScope(tenantId, userId)}`;
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((tab: any) => ({
          ...tab,
          cart: (tab.cart || []).map((c: any) => ({
            ...c,
            product: {
              ...(c.product || {}),
              spec: '',
            },
          })),
        }));
      }
    }
  } catch (err) {
    console.warn('Failed to load saved tabs from localStorage:', err);
  }
  return [
    {
      id: 1,
      name: 'Hóa đơn 1',
      cart: [],
      customer: null,
      orderDiscountPercent: 0,
      couponCode: '',
      couponDiscount: 0,
      usePoints: false,
      note: '',
      paymentMethod: 'cash',
      cashTendered: 0,
      createdAt: new Date().toISOString(),
    },
  ];
};

const getInitialActiveTabId = (tenantId: string, userId: string, initialTabs: OrderTab[]): number => {
  try {
    const key = `mtgrms_pos_active_tab_${getPosStorageScope(tenantId, userId)}`;
    const saved = localStorage.getItem(key);
    if (saved) {
      const parsed = parseInt(saved, 10);
      if (initialTabs.some((t) => t.id === parsed)) {
        return parsed;
      }
    }
  } catch {
    // ignore
  }
  return initialTabs[0]?.id || 1;
};

const isValidGuid = (value?: string | null): boolean =>
  Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value));

export const PosCheckoutPage: FC = () => {
  const { user } = useAuthStore();
  const currentTenantId = user?.tenantId || 'tenant_mt_mart_01';
  const currentUserId = user?.id || 'anonymous';
  const isDefaultDemoStore = currentTenantId === 'tenant_mt_mart_01';
  const isAnNhienStore = currentTenantId === 'tenant_an_nhien_02';

  const getInitialCustomers = () => {
    if (isDefaultDemoStore) return mockCustomers;
    if (isAnNhienStore) return mockCustomersAnNhien;
    return [];
  };

  // Danh mục sản phẩm khởi tạo rỗng [], chỉ nạp từ /api/branches/{branchId}/products của chi nhánh đang chọn
  const [products, setProducts] = useState<Product[]>([]);
  const [customers, setCustomers] = useState<Customer[]>(getInitialCustomers);
  const prevLoadedBranchIdRef = useRef<string | null>(null);
  /** Chặn gọi API sản phẩm với branchId mock/cũ trước khi load xong danh sách CN từ BE. */
  const [branchesReady, setBranchesReady] = useState(false);

  const isStoreOwner = user?.role === 'STORE_OWNER' || user?.role === 'ADMIN';
  const [currentShift, setCurrentShift] = useState<ShiftDetailResponse | null>(null);
  const [cashierEligibility, setCashierEligibility] = useState<CashierShiftEligibilityDto | null>(null);
  const isShiftClosing =
    !isStoreOwner &&
    (currentShift?.status === 'Closing' || currentShift?.status === 3);
  const [isOpenShiftModalOpen, setIsOpenShiftModalOpen] = useState(false);
  const [isCashMovementModalOpen, setIsCashMovementModalOpen] = useState(false);
  const [isCloseShiftModalOpen, setIsCloseShiftModalOpen] = useState(false);
  const [ownerShiftMode, setOwnerShiftMode] = useState<OwnerShiftMode | null>(null);

  // Tab Đa đơn hàng (Multi-tab orders) được lưu trữ riêng biệt theo từng TenantId
  const [tabs, setTabs] = useState<OrderTab[]>(() => getInitialTabs(currentTenantId, currentUserId));
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const [activeTabId, setActiveTabId] = useState<number>(() => getInitialActiveTabId(currentTenantId, currentUserId, tabs));
  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<{
    title: string;
    message: string;
    confirmLabel?: string;
    variant?: 'danger' | 'warning' | 'primary';
    onConfirm: () => void;
  } | null>(null);
  const [isInventoryLookupOpen, setIsInventoryLookupOpen] = useState(false);
  const [inventoryLookupProduct, setInventoryLookupProduct] = useState<Product | null>(null);
  const [inventoryLookupCartItemId, setInventoryLookupCartItemId] = useState<string | null>(null);
  const [quickAddProductName, setQuickAddProductName] = useState<string | null>(null);
  const [dbBranches, setDbBranches] = useState<Array<{ id: string; name: string; address?: string; phone?: string }>>([]);

  // Danh sách các chi nhánh có sẵn theo cửa hàng (chỉ dùng dữ liệu thật từ BE)
  const availableBranches = useMemo(() => dbBranches, [dbBranches]);

  // Khởi tạo chi nhánh: ưu tiên branchId user; không dùng GUID mock cứng (gây 404).
  const [activeBranch, setActiveBranch] = useState<{ id: string; name: string; address?: string; phone?: string }>(() => {
    if (user?.branchId && isValidGuid(user.branchId)) {
      return { id: user.branchId, name: 'Chi nhánh hiện tại' };
    }
    return { id: '', name: 'Đang tải chi nhánh...' };
  });

  // 1. Nạp danh sách chi nhánh & khách hàng thực tế từ Backend (không ghi đè khi người dùng đổi chi nhánh)
  useEffect(() => {
    let isMounted = true;
    const loadBranchesAndCustomers = async () => {
      try {
        const [branchList, summaries, apiCusts] = await Promise.all([
          employeeApi.getBranches().catch(() => []),
          storeProductApi.getStoreSummaries().catch(() => []),
          posOrderApi.getAllCustomers().catch(() => []),
        ]);

        if (!isMounted) return;

        const normalizedBranches =
          Array.isArray(branchList) && branchList.length > 0
            ? branchList.map((b) => ({
                id: b.id,
                name: b.name,
                address: b.address,
                phone: b.phone,
              }))
            : Array.isArray(summaries) && summaries.length > 0
            ? summaries.map((s) => ({
                id: s.id,
                name: s.name || s.code,
                address: s.address,
                phone: s.phone,
              }))
            : [];

        if (normalizedBranches.length > 0) {
          setDbBranches(normalizedBranches);
          setActiveBranch((prev) => {
            if (!isStoreOwner && user?.branchId) {
              const staffMatched = normalizedBranches.find((b) => b.id === user.branchId);
              if (staffMatched) return staffMatched;
            }
            const existingSelected = normalizedBranches.find((b) => b.id === prev.id);
            if (existingSelected) return existingSelected;
            const preferred = user?.branchId
              ? normalizedBranches.find((b) => b.id === user.branchId)
              : null;
            return preferred || normalizedBranches[0];
          });
        } else {
          setDbBranches([]);
          setActiveBranch({ id: '', name: 'Chưa có chi nhánh' });
        }

        if (Array.isArray(apiCusts) && apiCusts.length > 0) {
          setCustomers(apiCusts);
        } else {
          setCustomers(getInitialCustomers());
        }
      } catch {
        // Giữ nguyên state hiện tại nếu lỗi mạng tạm thời
      } finally {
        if (isMounted) setBranchesReady(true);
      }
    };

    setBranchesReady(false);
    loadBranchesAndCustomers();
    return () => {
      isMounted = false;
    };
  }, [currentTenantId, user?.branchId, isStoreOwner]);

  useEffect(() => {
    const refreshCustomerDebt = () => {
      posOrderApi.getAllCustomers().then((freshCustomers) => {
        setCustomers(freshCustomers);
        setTabs((previous) => previous.map((tab) => ({
          ...tab,
          customer: tab.customer
            ? freshCustomers.find((customer) => customer.id === tab.customer?.id) ?? tab.customer
            : null,
        })));
      }).catch(() => {});
    };
    window.addEventListener('mtgrms:customer-debt-changed', refreshCustomerDebt);
    return () => window.removeEventListener('mtgrms:customer-debt-changed', refreshCustomerDebt);
  }, []);

  const performBranchSwitch = (target: { id: string; name: string; address?: string; phone?: string }) => {
    setTabs((current) => current.map((tab) => ({
      ...tab,
      cart: [],
      customer: null,
      orderDiscountPercent: 0,
      couponCode: '',
      couponDiscount: 0,
      usePoints: false,
      note: '',
      paymentMethod: 'cash',
      cashTendered: 0,
    })));
    setGiftItems([]);
    setPendingPaymentOrder(null);
    setAppliedPromotionId(undefined);
    setAppliedPromotions([]);
    setAutoPromoDiscount(0);
    setVoucherDiscount(0);
    setSearchQuery('');
    setActiveBranch(target);
    showToast('Đã chuyển chi nhánh', 'info');
  };

  const handleSelectBranch = (branchId: string) => {
    const target = availableBranches.find((b: { id: string; name: string }) => b.id === branchId);
    if (target && target.id !== activeBranch.id) {
      const itemCount = tabsRef.current.reduce((sum, tab) => sum + tab.cart.length, 0);
      if (itemCount > 0) {
        setConfirmDialog({
          title: 'Xác nhận chuyển chi nhánh',
          message: `Giỏ hàng đang có ${itemCount} sản phẩm. Chuyển chi nhánh sẽ xóa giỏ hàng hiện tại. Tiếp tục?`,
          confirmLabel: 'Chuyển chi nhánh',
          variant: 'warning',
          onConfirm: () => {
            setConfirmDialog(null);
            performBranchSwitch(target);
          },
        });
        return;
      }
      performBranchSwitch(target);
    }
  };

  const showToast = (text: string, type: ToastState['type'] = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ id: String(Date.now()), message: text, type });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4000);
  };

  // Kiểm tra ca làm việc & Chế độ bán hàng của Chủ cửa hàng (REQ-OWNER-SHIFT-MODE-01 & REQ-OWNER-SHIFTLESS-04)
  const checkShiftStatus = useCallback(async () => {
    if (!activeBranch?.id || !isValidGuid(activeBranch.id)) return;
    try {
      if (isStoreOwner) {
        setCashierEligibility(null);
        setIsOpenShiftModalOpen(false);
        const shift = await posShiftApi.getCurrentShift(activeBranch.id);
        setCurrentShift(shift);

        const storageKey = `mtgrms_owner_shift_mode_${activeBranch.id}`;
        const savedMode = sessionStorage.getItem(storageKey) as OwnerShiftMode | null;

        if (shift && (shift.status === 'Open' || shift.status === 1)) {
          setOwnerShiftMode(savedMode === 'shiftless' ? 'shiftless' : 'attach');
        } else {
          // Chi nhánh không có ca mở -> mặc định bán riêng shiftless
          setOwnerShiftMode('shiftless');
        }
        return;
      }

      let eligibility: CashierShiftEligibilityDto | null = null;
      try {
        eligibility = await posShiftApi.checkCashierEligibility(activeBranch.id);
        setCashierEligibility(eligibility);
      } catch (e) {
        console.warn('Lỗi kiểm tra lịch trực thu ngân:', e);
      }

      const shift = await posShiftApi.getCurrentShift(activeBranch.id);
      setCurrentShift(shift);

      if (!shift) {
        if (eligibility && (!eligibility.isAllowed || eligibility.hasClosedShiftToday)) {
          setIsOpenShiftModalOpen(false);
        } else {
          setIsOpenShiftModalOpen(true);
        }
      } else {
        setIsOpenShiftModalOpen(false);
      }
    } catch {
      // fallback
    }
  }, [activeBranch?.id, isStoreOwner]);

  useEffect(() => {
    checkShiftStatus();
  }, [checkShiftStatus]);

  // Khi chuyển đổi tài khoản (TenantId thay đổi) -> reset và nạp dữ liệu riêng của Tenant đó
  useEffect(() => {
    const freshTabs = getInitialTabs(currentTenantId, currentUserId);
    setTabs(freshTabs);
    setActiveTabId(getInitialActiveTabId(currentTenantId, currentUserId, freshTabs));
    setProducts([]);
    setCustomers(getInitialCustomers());
    prevLoadedBranchIdRef.current = null;
  }, [currentTenantId, currentUserId, isDefaultDemoStore]);

  // Tự động đồng bộ giỏ hàng và các hóa đơn vào localStorage theo TenantId
  useEffect(() => {
    try {
      localStorage.setItem(`mtgrms_pos_tabs_${getPosStorageScope(currentTenantId, currentUserId)}`, JSON.stringify(tabs));
    } catch (e) {
      console.warn('Failed to save POS tabs state:', e);
    }
  }, [tabs, currentTenantId, currentUserId]);

  useEffect(() => {
    try {
      localStorage.setItem(`mtgrms_pos_active_tab_${getPosStorageScope(currentTenantId, currentUserId)}`, activeTabId.toString());
    } catch (e) {
      console.warn('Failed to save POS active tab state:', e);
    }
  }, [activeTabId, currentTenantId, currentUserId]);

  // Chế độ bán hàng (fast vs normal) & Modal danh mục sản phẩm cảm ứng (F3)
  const [isCatalogModalOpen, setIsCatalogModalOpen] = useState(false);
  const [unitSelectContext, setUnitSelectContext] = useState<{
    product: Product;
    batchContext?: PosUnitSelectBatchContext;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [packageHits, setPackageHits] = useState<PackageScanDto[]>([]);

  // Modals state
  const [isAddCustomerOpen, setIsAddCustomerOpen] = useState(false);
  const [isVietQrOpen, setIsVietQrOpen] = useState(false);
  type PendingOrderRecord = Awaited<ReturnType<typeof posOrderApi.createOrder>> & {
    qrExpiresAtMs?: number;
    qrAmount?: number;
    verificationMode?: 'SEPAY_AUTO' | 'MANUAL';
    shiftId?: string | null;
    branchId?: string;
  };
  const [pendingPaymentOrdersByTab, setPendingPaymentOrdersByTab] = useState<Record<number, PendingOrderRecord | null>>(() => {
    try {
      const saved = localStorage.getItem(`mtgrms_pos_pending_qr_${getPosStorageScope(currentTenantId, currentUserId)}`);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const now = Date.now();
          const cleaned: Record<number, PendingOrderRecord | null> = {};
          for (const [k, v] of Object.entries(parsed)) {
            const rec = v as PendingOrderRecord | null;
            if (rec && rec.qrExpiresAtMs && rec.qrExpiresAtMs > now) {
              cleaned[Number(k)] = rec;
            }
          }
          return cleaned;
        }
      }
    } catch {
      // ignore
    }
    return {};
  });
  const [belowCostWarningItem, setBelowCostWarningItem] = useState<CartItem | null>(null);
  const [receiptData, setReceiptData] = useState<ReceiptData | null>(null);
  const [isReceiptModalOpen, setIsReceiptModalOpen] = useState(false);
  const autoPrint = typeof window !== 'undefined' && localStorage.getItem('mtgrms_pos_auto_print') === 'true';

  useEffect(() => {
    try {
      localStorage.setItem(
        `mtgrms_pos_pending_qr_${getPosStorageScope(currentTenantId, currentUserId)}`,
        JSON.stringify(pendingPaymentOrdersByTab)
      );
    } catch {
      // ignore
    }
  }, [pendingPaymentOrdersByTab, currentTenantId, currentUserId]);

  // Khuyến mãi, Voucher & Tích điểm state
  const [loyaltyConfig, setLoyaltyConfig] = useState<LoyaltyConfigDto | null>(null);
  const [appliedPromotionId, setAppliedPromotionId] = useState<string | undefined>(undefined);
  const [appliedPromotions, setAppliedPromotions] = useState<string[]>([]);
  const [giftItems, setGiftItems] = useState<CartGiftItemDto[]>([]);
  const [autoPromoDiscount, setAutoPromoDiscount] = useState<number>(0);
  const [voucherDiscount, setVoucherDiscount] = useState<number>(0);
  const [couponStatusText, setCouponStatusText] = useState<string>('');
  const [isValidatingCoupon, setIsValidatingCoupon] = useState<boolean>(false);

  // Tab hiện tại & đơn chờ thanh toán VietQR riêng theo từng tab (cho phép ẩn tạm QR để bán đơn khác)
  const currentTab = tabs.find((t) => t.id === activeTabId) || tabs[0];
  const pendingPaymentOrder = pendingPaymentOrdersByTab[currentTab.id] ?? null;
  const setPendingPaymentOrder = (order: PendingOrderRecord | null, clearAll = false) => {
    if (clearAll) {
      setPendingPaymentOrdersByTab({});
      return;
    }
    setPendingPaymentOrdersByTab((prev) => ({ ...prev, [currentTab.id]: order }));
  };

  usePosPaymentVoiceListener({
    pendingOrdersByTab: pendingPaymentOrdersByTab,
    tabs,
    activeBranchId: activeBranch.id,
    openModalOrderCode: isVietQrOpen ? pendingPaymentOrder?.orderCode : undefined,
    onNotify: showToast,
  });

  // Danh mục lọc được lấy từ sản phẩm kinh doanh tại chi nhánh đang chọn.
  const branchCategories = useMemo(() => {
    const categoryMap = new Map<string, { name: string; count: number }>();

    for (const product of products) {
      const categoryId = product.category?.trim() || 'uncategorized';
      const categoryName = product.categoryName?.trim() || product.category?.trim() || 'Chưa phân loại';
      const existing = categoryMap.get(categoryId);
      if (existing) {
        existing.count += 1;
      } else {
        categoryMap.set(categoryId, { name: categoryName, count: 1 });
      }
    }

    return [
      { id: 'all', name: 'Tất cả', count: products.length },
      ...Array.from(categoryMap, ([id, category]) => ({ id, ...category })),
    ];
  }, [products]);

  // 2. Nạp danh mục sản phẩm thuộc ĐÚNG chi nhánh đang chọn (/api/branches/{branchId}/products)
  useEffect(() => {
    if (!branchesReady) {
      return;
    }
    if (!isValidGuid(activeBranch.id)) {
      setProducts([]);
      return;
    }
    // Chỉ gọi API khi branchId thuộc danh sách CN thật từ BE (tránh 404 GUID mock/cũ).
    if (dbBranches.length > 0 && !dbBranches.some((b) => b.id === activeBranch.id)) {
      setProducts([]);
      return;
    }

    const abortController = new AbortController();
    let isCancelled = false;
    setProducts([]);

    const loadBranchCatalog = async () => {
      try {
        const apiProducts = await posOrderApi.getAllProducts(activeBranch.id, abortController.signal);
        if (isCancelled || abortController.signal.aborted) return;

        setProducts(apiProducts);

        const byId = new Map(apiProducts.map((p) => [p.id, p]));
        const isBranchSwitch = Boolean(
          prevLoadedBranchIdRef.current && prevLoadedBranchIdRef.current !== activeBranch.id
        );
        const removedCount = tabsRef.current.reduce((acc, tab) => acc + tab.cart.length, 0);

        setTabs((prevTabs) =>
          prevTabs.map((tab) => {
            if (isBranchSwitch) {
              return {
                ...tab,
                cart: [],
                customer: null,
                orderDiscountPercent: 0,
                couponCode: '',
                couponDiscount: 0,
                usePoints: false,
                note: '',
                paymentMethod: 'cash',
                cashTendered: 0,
              };
            }
            const nextCart: CartItem[] = [];
            for (const cartItem of tab.cart) {
              const fresh = byId.get(cartItem.product.id);
              if (!fresh) {
                continue;
              }
              const matchedUnit =
                fresh.unitPrices?.find(
                  (u) => (cartItem.unitId && u.unitId === cartItem.unitId) || u.unitName === cartItem.unit
                ) || fresh.unitPrices?.find((u) => u.isBaseUnit);
              const nextUnitPrice = matchedUnit ? matchedUnit.price : fresh.basePrice;
              const discountVnd =
                cartItem.discountType === 'vnd'
                  ? cartItem.discountPerItem
                  : Math.round((nextUnitPrice * cartItem.discountPerItem) / 100);
              const nextActualPrice = Math.max(0, nextUnitPrice - discountVnd);

              nextCart.push({
                ...cartItem,
                product: { ...fresh, spec: '' },
                unit: matchedUnit ? matchedUnit.unitName : fresh.baseUnit,
                unitId: matchedUnit?.unitId ?? cartItem.unitId,
                conversionRate: matchedUnit?.conversionRate ?? cartItem.conversionRate ?? 1,
                unitPrice: nextUnitPrice,
                actualPrice: nextActualPrice,
                totalAmount: nextActualPrice * cartItem.quantity,
              });
            }
            return {
              ...tab,
              cart: nextCart,
            };
          })
        );

        setGiftItems((prev) => isBranchSwitch ? [] : prev.filter((g) => byId.has(g.productId)));
        if (isBranchSwitch) {
          setPendingPaymentOrder(null);
          setAppliedPromotionId(undefined);
          setAppliedPromotions([]);
          setAutoPromoDiscount(0);
          setVoucherDiscount(0);
        }

        if (isBranchSwitch && removedCount > 0) {
          showToast(
            `Đã xóa ${removedCount} sản phẩm của chi nhánh cũ khỏi giỏ hàng.`,
            'info'
          );
        }

        prevLoadedBranchIdRef.current = activeBranch.id;
      } catch (err: any) {
        if (
          isCancelled ||
          abortController.signal.aborted ||
          err?.name === 'CanceledError' ||
          err?.name === 'AbortError' ||
          err?.code === 'ERR_CANCELED'
        ) {
          return;
        }
        console.error('Lỗi tải danh mục sản phẩm chi nhánh:', err);
        showToast(
          err?.response?.data?.detail || err?.message || 'Không thể tải danh mục sản phẩm của chi nhánh',
          'error'
        );
      }
    };

    loadBranchCatalog();
    return () => {
      isCancelled = true;
      abortController.abort();
    };
  }, [activeBranch.id, activeBranch.name, currentTenantId, branchesReady, dbBranches]);

  // Helper cập nhật Tab hiện tại
  const updateCurrentTab = (updater: Partial<OrderTab>) => {
    setTabs((prev) =>
      prev.map((tab) => (tab.id === activeTabId ? { ...tab, ...updater } : tab))
    );
  };

  // Keyboard Shortcuts: F1, F2, F3, F4, F8, ESC
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'F1') {
        e.preventDefault();
        handleAddTab();
      } else if (e.key === 'F2') {
        e.preventDefault();
        const searchInput = document.getElementById('product_search');
        searchInput?.focus();
      } else if (e.key === 'F3') {
        e.preventDefault();
        setIsCatalogModalOpen((prev) => !prev);
      } else if (e.key === 'F4') {
        e.preventDefault();
        const custSearch = document.getElementById('customer_search');
        custSearch?.focus();
      } else if (e.key === 'F8') {
        e.preventDefault();
        updateCurrentTab({ paymentMethod: 'cash' });
      } else if (e.key === 'Escape') {
        setIsCatalogModalOpen(false);
        setIsAddCustomerOpen(false);
        setIsVietQrOpen(false);
        setBelowCostWarningItem(null);
        setIsReceiptModalOpen(false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [tabs, activeTabId]);

  const addPackageFromScan = async (result: PackageScanDto): Promise<boolean> => {
    const packageItem = result?.package;
    if (!packageItem?.id) return false;
    let product = products.find((p) => p.id === packageItem.productId);
    if (!product) {
      const matches = await posOrderApi.searchBranchProducts(activeBranch.id, result.productName);
      product = matches.find((p) => p.id === packageItem.productId);
    }
    if (!product) {
      showToast(
        `Sản phẩm gốc của khay "${packageItem.internalCode || packageItem.barcode || packageItem.id}" chưa kinh doanh tại ${activeBranch.name}.`,
        'error'
      );
      return true;
    }
    handleAddToCart(
      product,
      packageItem.branchStockId,
      result.batchCode,
      packageItem.expiryDate ?? result.batchExpiryDate ?? undefined,
      0,
      { id: packageItem.id, netWeight: packageItem.netWeight, sellingPrice: packageItem.sellingPrice }
    );
    return true;
  };

  const tryAddPackageByCode = async (code: string): Promise<boolean> => {
    if (!isValidGuid(activeBranch.id)) return false;
    try {
      const response = await httpClient.get('/packages/scan', { params: { branchId: activeBranch.id, code } });
      const result = response.data?.data as PackageScanDto | undefined;
      if (!result?.package?.id) return false;
      return addPackageFromScan(result);
    } catch (error: any) {
      if (error?.response?.status === 404) return false;
      showToast(error?.response?.data?.message || 'Không thể tra cứu mã khay.', 'error');
      return true;
    }
  };

  const handleSelectPackageHit = async (hit: PackageScanDto) => {
    await addPackageFromScan(hit);
    setSearchQuery('');
    setPackageHits([]);
  };

  // Gợi ý khay AVAILABLE theo tên / mã khi gõ ô tìm kiếm POS
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || !isValidGuid(activeBranch.id)) {
      setPackageHits([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const hits = await repackApi.searchSellablePackages(activeBranch.id, q, 20);
        if (!cancelled) setPackageHits(hits);
      } catch {
        if (!cancelled) setPackageHits([]);
      }
    }, 250);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchQuery, activeBranch.id]);

  // Hook lắng nghe máy quét mã vạch USB HID phần cứng
  useBarcodeScanner({
    onScan: async (barcode) => {
      const code = barcode.trim().toLowerCase();
      if (await tryAddPackageByCode(barcode.trim())) return;
      // 1. Tìm trong danh sách sản phẩm hiện tại của chi nhánh
      const found = products.find(
        (p) =>
          p.barcode?.toLowerCase() === code ||
          p.sku?.toLowerCase() === code
      );

      if (found) {
        handleAddToCart(found);
        return;
      }

      // 2. Tra cứu API danh mục riêng của chi nhánh hiện tại (/branches/{branchId}/products)
      if (isValidGuid(activeBranch.id)) {
        try {
          const branchMatches = await posOrderApi.searchBranchProducts(activeBranch.id, barcode);
          const matched = branchMatches.find(
            (p) => p.barcode?.toLowerCase() === code || p.sku?.toLowerCase() === code
          );
          if (matched) {
            setProducts((prev) => (prev.some((x) => x.id === matched.id) ? prev : [...prev, matched]));
            handleAddToCart(matched);
            return;
          }
        } catch {
          // ignore and show branch-scoped message below
        }
      }

      showToast(
        `Sản phẩm với mã "${barcode}" không kinh doanh tại ${activeBranch.name}!`,
        'error'
      );
    },
  });

  // Tab management
  const handleAddTab = () => {
    const newId = (tabs[tabs.length - 1]?.id || 0) + 1;
    const newTab: OrderTab = {
      id: newId,
      name: `Hóa đơn ${newId}`,
      cart: [],
      customer: null,
      orderDiscountPercent: 0,
      couponCode: '',
      couponDiscount: 0,
      usePoints: false,
      note: '',
      paymentMethod: 'cash',
      cashTendered: 0,
      createdAt: new Date().toISOString(),
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newId);
  };

  const handleCloseTab = (id: number) => {
    if (tabs.length <= 1) {
      if (currentTab.cart.length > 0) {
        setConfirmDialog({
          title: 'Làm mới đơn hàng',
          message: 'Bạn có muốn làm mới và xóa toàn bộ mặt hàng trong đơn này không?',
          confirmLabel: 'Xóa giỏ hàng',
          variant: 'danger',
          onConfirm: () => {
            setConfirmDialog(null);
            updateCurrentTab({
              cart: [],
              customer: null,
              orderDiscountPercent: 0,
              couponCode: '',
              note: '',
              cashTendered: 0,
            });
          },
        });
      }
      return;
    }
    const remaining = tabs.filter((t) => t.id !== id);
    setTabs(remaining);
    if (activeTabId === id) {
      setActiveTabId(remaining[0].id);
    }
  };

  // Cart operations
  const isSameCartUnit = (item: CartItem, unitId?: string, unitName?: string): boolean => {
    if (item.unitId && unitId) return item.unitId === unitId;
    return item.unit.trim().toLowerCase() === (unitName || '').trim().toLowerCase();
  };

  const buildCartLineId = (
    productId: string,
    batchId: string | undefined,
    unitId: string | undefined,
    unitName: string,
    isBaseUnit: boolean,
    packageId?: string
  ): string => {
    if (packageId) return `${productId}_pkg_${packageId}`;
    const unitKey = unitId || unitName.trim().toLowerCase();
    if (batchId) return `${productId}_batch_${batchId}_u_${unitKey}`;
    return !isBaseUnit ? `${productId}_u_${unitKey}` : productId;
  };

  const upsertCartItem = (
    cart: CartItem[],
    product: Product,
    quantityToAdd: number,
    batchId?: string,
    batchCode?: string,
    expiryDate?: string,
    discountPercent = 0,
    packageItem?: { id: string; netWeight: number; sellingPrice: number },
    availableQty?: number,
    selectedUnit?: PosUnitOption
  ): { nextCart: CartItem[]; targetId: string } => {
    const safeAddQty = Math.max(1, Math.floor(quantityToAdd || 1));
    // Chỉ coi là đã chọn lô khi có batchId thật. Hàng thêm trực tiếp từ
    // danh mục sẽ để backend tự phân bổ FEFO lúc thanh toán, nhưng vẫn xem trước giảm giá cận date của lô FEFO ưu tiên.
    const effectiveDiscountPercent = packageItem
      ? 0
      : discountPercent > 0
        ? discountPercent
        : (!batchId ? (product.fefoDiscountPercent || 0) : 0);
    const targetBatch = batchId ? (batchCode || product.batchCode) : undefined;
    const chosenUnitName = packageItem ? 'Khay' : (selectedUnit?.unitName || product.baseUnit);
    const chosenUnitId = packageItem ? undefined : selectedUnit?.unitId;
    const chosenConversionRate = packageItem ? 1 : (selectedUnit?.conversionRate || 1);
    const chosenUnitPrice = packageItem?.sellingPrice ?? (selectedUnit ? selectedUnit.price : product.basePrice);
    const isBaseUnit = packageItem ? true : (selectedUnit ? Boolean(selectedUnit.isBaseUnit) : true);

    const existingIndex = packageItem
      ? -1
      : cart.findIndex(
          (item) =>
            item.product.id === product.id &&
            (item.batchId || null) === (batchId || null) &&
            isSameCartUnit(item, chosenUnitId, chosenUnitName)
        );

    if (existingIndex >= 0) {
      const nextCart = [...cart];
      const target = nextCart[existingIndex];
      const newQty = Math.min(999, target.quantity + safeAddQty);
      nextCart[existingIndex] = {
        ...target,
        quantity: newQty,
        totalAmount: target.actualPrice * newQty,
      };
      return { nextCart, targetId: target.id };
    }

    const prodToInsert: Product = targetBatch
      ? { ...product, batchId, batchCode: targetBatch, expiryDate: expiryDate || product.expiryDate }
      : { ...product, batchId: undefined, batchCode: undefined, expiryDate: undefined };
    const lineId = buildCartLineId(product.id, batchId, chosenUnitId, chosenUnitName, isBaseUnit, packageItem?.id);
    const baseLine = createInitialCartItem(prodToInsert, safeAddQty, 0);
    const effectiveActualPrice = packageItem
      ? packageItem.sellingPrice
      : chosenUnitPrice * (1 - effectiveDiscountPercent / 100);
    const newItem: CartItem = {
      ...baseLine,
      id: lineId,
      batchId,
      packageId: packageItem?.id,
      batchCode: targetBatch,
      expiryDate: expiryDate || product.expiryDate,
      availableQty: availableQty ?? (packageItem ? packageItem.netWeight : undefined),
      fefoDiscountPercent: effectiveDiscountPercent,
      discountType: 'percent' as const,
      discountPerItem: effectiveDiscountPercent,
      // Khay: ĐVT riêng, không gắn unitId KG để tránh BE quy đổi nhầm khi thiếu packageId
      unit: packageItem ? 'Khay' : (selectedUnit ? chosenUnitName : baseLine.unit),
      unitId: packageItem ? undefined : (selectedUnit ? chosenUnitId : baseLine.unitId),
      conversionRate: packageItem ? 1 : (selectedUnit ? chosenConversionRate : baseLine.conversionRate),
      quantity: packageItem ? 1 : safeAddQty,
      unitPrice: chosenUnitPrice,
      actualPrice: effectiveActualPrice,
      totalAmount: effectiveActualPrice * (packageItem ? 1 : safeAddQty),
    };
    return { nextCart: [...cart, newItem], targetId: newItem.id };
  };

  const handleAddToCart = (
    product: Product,
    batchId?: string,
    batchCode?: string,
    expiryDate?: string,
    discountPercent = 0,
    packageItem?: { id: string; netWeight: number; sellingPrice: number },
    availableQty?: number,
    selectedUnit?: PosUnitOption,
    quantity = 1
  ): boolean => {
    if (packageItem && currentTab.cart.some((item) => item.packageId === packageItem.id)) {
      showToast(`Khay của sản phẩm "${product.name}" đã có trong đơn.`, 'warning');
      return false;
    }
    if ((batchId && availableQty !== undefined && availableQty <= 0) || (!batchId && !packageItem && product.quantityOnHand <= 0)) {
      showToast(`Sản phẩm "${product.name}" đã hết tồn khả dụng tại chi nhánh, không thể thêm vào đơn.`, 'warning');
      return false;
    }
    if (!isStoreOwner && !currentShift) {
      showToast('Quầy bán hàng hiện chưa có ca làm việc nào đang mở. Vui lòng mở ca làm việc và kiểm đếm tiền đầu ca trước khi bán hàng!', 'warning');
      setIsOpenShiftModalOpen(true);
      return false;
    }

    // Sản phẩm có > 1 đơn vị tính (kể cả khi chọn lô tay) → mở popup chọn ĐVT / mua kết hợp nhiều ĐVT trên cùng lô
    if (!selectedUnit && !packageItem) {
      const unitOptions = getProductUnitOptions(product);
      if (unitOptions.length > 1) {
        setUnitSelectContext({
          product,
          batchContext: batchId
            ? { batchId, batchCode, expiryDate, discountPercent, availableQty }
            : discountPercent > 0
              ? { discountPercent }
              : undefined,
        });
        return false;
      }
    }

    const { nextCart, targetId } = upsertCartItem(
      currentTab.cart,
      product,
      quantity,
      batchId,
      batchCode,
      expiryDate,
      discountPercent,
      packageItem,
      availableQty,
      selectedUnit
    );
    if (!packageItem) {
      const violations = getCartStockViolations(nextCart);
      if (violations[targetId]) {
        showToast(violations[targetId].message, 'error');
        return false;
      }
    }
    updateCurrentTab({ cart: nextCart });
    return true;
  };

  const handleAddMultipleUnitsToCart = (
    product: Product,
    selections: PosUnitQuantitySelection[],
    batchContext?: PosUnitSelectBatchContext
  ): boolean => {
    const validSelections = selections.filter((s) => s.quantity > 0);
    if (validSelections.length === 0) return false;
    if (!isStoreOwner && !currentShift) {
      showToast('Quầy bán hàng hiện chưa có ca làm việc nào đang mở. Vui lòng mở ca làm việc và kiểm đếm tiền đầu ca trước khi bán hàng!', 'warning');
      setIsOpenShiftModalOpen(true);
      return false;
    }

    let proposedCart = [...currentTab.cart];
    const touchedIds: string[] = [];
    for (const sel of validSelections) {
      const { nextCart, targetId } = upsertCartItem(
        proposedCart,
        product,
        sel.quantity,
        batchContext?.batchId,
        batchContext?.batchCode,
        batchContext?.expiryDate,
        batchContext?.discountPercent || 0,
        undefined,
        batchContext?.availableQty,
        sel.unit
      );
      proposedCart = nextCart;
      touchedIds.push(targetId);
    }

    const violations = getCartStockViolations(proposedCart);
    const firstViolation = touchedIds.map((id) => violations[id]).find(Boolean);
    if (firstViolation) {
      showToast(firstViolation.message, 'error');
      return false;
    }

    updateCurrentTab({ cart: proposedCart });
    const summaryText = validSelections
      .map((s) => `${s.quantity} ${s.unit.unitName.replace(/\s*\([^)]*\)/g, '').trim()}`)
      .join(' + ');
    showToast(
      batchContext?.batchCode
        ? `Đã thêm "${product.name}" (${summaryText}) từ lô ${batchContext.batchCode}`
        : `Đã thêm "${product.name}" (${summaryText}) vào đơn hàng`,
      'success'
    );
    return true;
  };

  const handleUpdateQuantity = (id: string, quantity: number) => {
    const safeQuantity = Number.isFinite(quantity) ? Math.min(999, Math.max(1, Math.floor(quantity))) : 1;
    const updatedCart = currentTab.cart.map((item) => {
      if (item.id === id) {
        return {
          ...item,
          quantity: item.packageId ? 1 : safeQuantity,
          totalAmount: item.actualPrice * (item.packageId ? 1 : safeQuantity),
        };
      }
      return item;
    });
    const violations = getCartStockViolations(updatedCart);
    if (violations[id]) {
      showToast(violations[id].message, 'error');
    }
    updateCurrentTab({ cart: updatedCart });
  };

  const handleRemoveItem = (id: string) => {
    const updatedCart = currentTab.cart.filter((item) => item.id !== id);
    updateCurrentTab({ cart: updatedCart });
  };

  const handleRemoveItems = (ids: string[]) => {
    const removeSet = new Set(ids);
    const updatedCart = currentTab.cart.filter((item) => !removeSet.has(item.id));
    updateCurrentTab({ cart: updatedCart });
  };

  const handleUpdateItemUnit = (id: string, unitName: string, price: number, unitId?: string) => {
    const sourceItem = currentTab.cart.find((item) => item.id === id);
    if (!sourceItem) return;

    const matchedUnit = sourceItem.product.unitPrices?.find(
      (u) => (unitId && u.unitId === unitId) || u.unitName === unitName
    );
    const nextConversionRate =
      Number(matchedUnit?.conversionRate) > 0 ? Number(matchedUnit!.conversionRate) : 1;
    const isBaseUnit = Boolean(matchedUnit?.isBaseUnit) || nextConversionRate === 1;

    // Nếu giỏ đã có dòng cùng sản phẩm + cùng lô + cùng ĐVT đích → gộp số lượng vào dòng đó
    const duplicateTarget = currentTab.cart.find(
      (item) =>
        item.id !== id &&
        item.product.id === sourceItem.product.id &&
        (item.batchId || null) === (sourceItem.batchId || null) &&
        isSameCartUnit(item, unitId, unitName)
    );

    let updatedCart: CartItem[];
    let checkId = id;

    if (duplicateTarget) {
      checkId = duplicateTarget.id;
      const mergedQty = Math.min(999, duplicateTarget.quantity + sourceItem.quantity);
      updatedCart = currentTab.cart
        .filter((item) => item.id !== id)
        .map((item) =>
          item.id === duplicateTarget.id
            ? {
                ...item,
                quantity: mergedQty,
                totalAmount: item.actualPrice * mergedQty,
              }
            : item
        );
    } else {
      const nextId = buildCartLineId(
        sourceItem.product.id,
        sourceItem.batchId,
        unitId,
        unitName,
        isBaseUnit,
        sourceItem.packageId
      );
      checkId = nextId;
      updatedCart = currentTab.cart.map((item) => {
        if (item.id === id) {
          const discountVnd =
            item.discountType === 'vnd'
              ? item.discountPerItem
              : Math.round((price * item.discountPerItem) / 100);
          const actualPrice = Math.max(0, price - discountVnd);
          return {
            ...item,
            id: nextId,
            unit: unitName,
            unitId,
            conversionRate: nextConversionRate,
            unitPrice: price,
            actualPrice,
            totalAmount: actualPrice * item.quantity,
          };
        }
        return item;
      });
    }

    const violations = getCartStockViolations(updatedCart);
    if (violations[checkId]) {
      showToast(violations[checkId].message, 'error');
    }
    updateCurrentTab({ cart: updatedCart });
  };

  const handleUpdateItemDiscount = (id: string, discount: number, type: 'vnd' | 'percent') => {
    if (!Number.isFinite(discount)) return;
    const updatedCart = currentTab.cart.map((item) => {
      if (item.id === id) {
        const safeDiscount = Math.min(
          type === 'percent' ? 100 : Math.max(0, item.unitPrice),
          Math.max(0, discount)
        );
        const discountVnd =
          type === 'vnd' ? safeDiscount : Math.round((item.unitPrice * safeDiscount) / 100);
        const actualPrice = Math.max(0, item.unitPrice - discountVnd);
        return {
          ...item,
          discountPerItem: safeDiscount,
          discountType: type,
          actualPrice,
          totalAmount: actualPrice * item.quantity,
        };
      }
      return item;
    });
    updateCurrentTab({ cart: updatedCart });
  };

  // Barcode search submit
  const handleBarcodeSubmit = async () => {
    if (!searchQuery.trim()) return;
    if (await tryAddPackageByCode(searchQuery.trim())) {
      setSearchQuery('');
      setPackageHits([]);
      return;
    }
    const query = searchQuery.trim().toLowerCase();

    // 1. Kiểm tra chính xác Barcode hoặc SKU
    const exactMatch = products.find(
      (p) => p.barcode.toLowerCase() === query || p.sku.toLowerCase() === query
    );
    if (exactMatch) {
      handleAddToCart(exactMatch);
      setSearchQuery('');
      setPackageHits([]);
      return;
    }

    // 2. Tìm danh sách sản phẩm khớp tên
    const matches = products.filter((p) => p.name.toLowerCase().includes(query));
    if (matches.length === 1 && packageHits.length === 0) {
      handleAddToCart(matches[0]);
      setSearchQuery('');
      setPackageHits([]);
      return;
    }

    // 2b. Chỉ còn đúng 1 khay khớp
    if (matches.length === 0 && packageHits.length === 1) {
      await handleSelectPackageHit(packageHits[0]);
      return;
    }

    // 3. Nhiều kết quả → giữ dropdown để chọn
    if (matches.length + packageHits.length > 1) {
      return;
    }

    // 4. Nếu không tìm thấy: thử search API khay một lần nữa
    if (isValidGuid(activeBranch.id)) {
      try {
        const hits = await repackApi.searchSellablePackages(activeBranch.id, searchQuery.trim(), 20);
        if (hits.length === 1) {
          await handleSelectPackageHit(hits[0]);
          return;
        }
        if (hits.length > 1) {
          setPackageHits(hits);
          return;
        }
      } catch {
        /* ignore */
      }
    }

    showToast(`Không tìm thấy sản phẩm nào khớp với từ khóa "${searchQuery}". Vui lòng thử lại với tên hoặc mã vạch khác!`, 'warning');
  };

  // Tải cấu hình tích điểm thành viên từ Backend
  useEffect(() => {
    promotionApi.getLoyaltyConfig()
      .then((cfg) => {
        if (cfg) setLoyaltyConfig(cfg);
      })
      .catch(() => {});
  }, []);

  // Tổng hợp tiền & Chiết khấu (tự động trừ khuyến mãi chống conflict Best-Offer)
  const totalItemAmount = currentTab.cart.reduce((sum, item) => sum + item.totalAmount, 0);
  const manualOrderDiscount = Math.round((totalItemAmount * currentTab.orderDiscountPercent) / 100);
  const autoGiftEquivalentValue = giftItems.reduce((sum, g) => sum + (g.equivalentValue || 0), 0);
  const isManualDiscountWinning =
    manualOrderDiscount > 0 && manualOrderDiscount > Math.max(autoPromoDiscount, autoGiftEquivalentValue);
  const effectiveGiftItems = isManualDiscountWinning ? [] : giftItems;
  const effectivePromoLabels = isManualDiscountWinning
    ? [`Chiết khấu tay (${currentTab.orderDiscountPercent}%)`]
    : appliedPromotions;
  const effectivePromoId = isManualDiscountWinning ? undefined : appliedPromotionId;
  const orderDiscountAmount = Math.min(
    totalItemAmount,
    isManualDiscountWinning ? manualOrderDiscount : autoPromoDiscount
  );
  const couponDiscountAmount = Math.min(Math.max(0, totalItemAmount - orderDiscountAmount), voucherDiscount);
  const subTotalBeforePoints = Math.max(0, totalItemAmount - orderDiscountAmount - couponDiscountAmount);

  // Tính điểm thưởng theo cấu hình hệ thống (tôn trọng cờ allowPointsWithPromotions, isEnabled và KHÁCH LẺ KHÔNG TÍCH ĐIỂM)
  const isLoyaltyEnabled = loyaltyConfig ? loyaltyConfig.isEnabled : true;
  const isWalkInCustomer =
    !currentTab.customer ||
    currentTab.customer.code === 'KHACHLE' ||
    currentTab.customer.name.trim().toLowerCase() === 'khách lẻ' ||
    currentTab.customer.name.trim().toLowerCase() === 'khách hàng lẻ';

  const redemptionRatePoints = loyaltyConfig?.redemptionRatePoints || 1;
  const redemptionRateAmount = loyaltyConfig?.redemptionRateAmount || 1000;
  const minPointsRequired = loyaltyConfig?.minRedemptionPoints || 20;
  const maxRedemptionPercent = loyaltyConfig?.maxRedemptionPercent && loyaltyConfig.maxRedemptionPercent > 0
    ? Math.min(100, loyaltyConfig.maxRedemptionPercent)
    : 50;
  const isPointsBlockedByPromo =
    isLoyaltyEnabled &&
    loyaltyConfig?.allowPointsWithPromotions === false &&
    (orderDiscountAmount > 0 || couponDiscountAmount > 0 || effectiveGiftItems.length > 0);
  const maxPointsByInvoiceCap = Math.floor(
    ((subTotalBeforePoints * (maxRedemptionPercent / 100)) / redemptionRateAmount) * redemptionRatePoints
  );
  const maxPointsCanUse =
    isLoyaltyEnabled &&
    !isPointsBlockedByPromo &&
    !isWalkInCustomer &&
    currentTab.customer &&
    currentTab.customer.loyaltyPoints >= minPointsRequired
      ? Math.max(0, Math.min(currentTab.customer.loyaltyPoints, maxPointsByInvoiceCap))
      : 0;
  const isPointsEligible = maxPointsCanUse >= minPointsRequired && maxPointsCanUse > 0;
  const rawPointsInput = currentTab.pointsToRedeem ?? maxPointsCanUse;
  const effectivePointsToRedeem =
    isLoyaltyEnabled &&
    !isPointsBlockedByPromo &&
    !isWalkInCustomer &&
    currentTab.usePoints &&
    currentTab.customer &&
    isPointsEligible
      ? Math.max(0, Math.min(Math.floor(rawPointsInput), maxPointsCanUse))
      : 0;
  const isCustomPointsBelowMin =
    Boolean(currentTab.usePoints && isPointsEligible && effectivePointsToRedeem > 0 && effectivePointsToRedeem < minPointsRequired);
  const pointsDeduction =
    effectivePointsToRedeem >= minPointsRequired
      ? Math.round((effectivePointsToRedeem / redemptionRatePoints) * redemptionRateAmount)
      : 0;
  const finalAmount = Math.max(0, subTotalBeforePoints - pointsDeduction);

  // Thẩm định giỏ hàng tự động (Khuyến mãi bậc thang, Best-Offer không cộng dồn, mua X tặng Y, chiết khấu sản phẩm)
  useEffect(() => {
    if (!currentTab.cart || currentTab.cart.length === 0) {
      setAppliedPromotionId(undefined);
      setAppliedPromotions([]);
      setGiftItems([]);
      setAutoPromoDiscount(0);
      if (!currentTab.couponCode?.trim()) {
        setVoucherDiscount(0);
        setCouponStatusText('');
      }
      return;
    }

    let cancelled = false;
    const timer = setTimeout(() => {
      const items = currentTab.cart.map((c) => ({
        productId: c.product.id || 'aaaaaaaa-1111-1111-1111-111111111111',
        productName: c.product.name,
        unitPrice: c.unitPrice,
        quantity: c.quantity,
        conversionRate: c.conversionRate ?? 1,
        unit: c.unit,
      }));

      const payload = {
        items,
        subTotal: totalItemAmount,
        couponCode: currentTab.couponCode?.trim() || undefined,
        branchId: activeBranch.id || undefined,
        customerId: currentTab.customer?.id || undefined,
      };

      promotionApi
        .evaluateCart(payload)
        .catch(async () => {
          // Fallback an toàn nếu backend đang chạy phiên bản cũ chưa map thuộc tính unit
          const fallbackPayload = {
            ...payload,
            items: payload.items.map(({ unit, ...rest }) => rest),
          };
          return promotionApi.evaluateCart(fallbackPayload);
        })
        .then((res) => {
          if (cancelled || !res) return;
          setAppliedPromotionId(res.appliedPromotionId || undefined);
          const promoLabels = (res.appliedPromotions || []).filter((p) => !p.startsWith('Voucher ['));
          setAppliedPromotions(promoLabels);
          setGiftItems(res.giftItems || []);

          const effectiveVoucher = res.voucherResult?.isValid
            ? Math.max(0, Math.round(res.voucherResult.discountAmount || 0))
            : 0;
          const autoDisc = Math.max(0, Math.round((res.totalDiscountAmount || 0) - effectiveVoucher));
          setAutoPromoDiscount(autoDisc);

          if (res.voucherResult) {
            if (res.voucherResult.isValid) {
              setVoucherDiscount(effectiveVoucher);
              setCouponStatusText(res.voucherResult.message || 'Mã hợp lệ');
            } else {
              setVoucherDiscount(0);
              setCouponStatusText(res.voucherResult.message || '');
            }
          }
        })
        .catch(() => {});
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [activeTabId, currentTab.cart, currentTab.couponCode, currentTab.customer?.id, totalItemAmount, activeBranch.id]);

  // Handler thẩm định mã Voucher độc lập
  const handleValidateCoupon = async () => {
    if (!currentTab.couponCode.trim()) return;
    try {
      setIsValidatingCoupon(true);
      const res = await promotionApi.validateVoucher(
        currentTab.couponCode.trim(),
        totalItemAmount,
        currentTab.customer?.id,
        orderDiscountAmount > 0
      );
      if (res?.isValid) {
        setVoucherDiscount(res.discountAmount);
        setCouponStatusText(res.message || 'Mã hợp lệ');
        showToast(`Áp dụng voucher ${res.code} thành công (-${res.discountAmount.toLocaleString('vi-VN')} đ)`);
      } else {
        const msg = res?.message || 'Mã voucher không tồn tại hoặc không hợp lệ';
        setVoucherDiscount(0);
        setCouponStatusText(msg);
        showToast(msg, 'error');
      }
    } catch (err: unknown) {
      const axiosErr = err as {
        response?: {
          status?: number;
          data?: { message?: string; errors?: Record<string, string[]> };
        };
      };
      const validationErrors = axiosErr?.response?.data?.errors
        ? Object.values(axiosErr.response.data.errors).flat().filter(Boolean)
        : [];
      const serverMsg =
        axiosErr?.response?.data?.message ||
        validationErrors[0] ||
        (axiosErr?.response?.status === 404 ? 'Mã voucher không tồn tại' : undefined);
      const displayMsg = serverMsg || 'Không thể kiểm tra mã voucher lúc này, vui lòng thử lại';
      setVoucherDiscount(0);
      setCouponStatusText(displayMsg);
      showToast(displayMsg, 'error');
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  // Tạo dữ liệu hóa đơn in POS-58 (Loại bỏ VAT, nạp động Tenant/Chi nhánh)
  const computeNormalizedSplitPayments = (targetTotal: number): {
    splits: PaymentSplitItem[];
    cashTenderedForSplit: number;
    bankAmount: number;
    debtAmount: number;
  } => {
    const rawCash = Math.max(0, Math.round(currentTab.splitPayment?.cashAmount ?? 0));
    const rawBank = Math.max(0, Math.round(currentTab.splitPayment?.bankAmount ?? 0));
    const rawDebt = isStoreOwner ? Math.max(0, Math.round(currentTab.splitPayment?.debtAmount ?? 0)) : 0;
    const effectiveCash = Math.max(0, Math.min(rawCash, Math.max(0, targetTotal - rawBank - rawDebt)));
    const splits: PaymentSplitItem[] = [];
    if (effectiveCash > 0) splits.push({ method: 'CASH', amount: effectiveCash });
    if (rawBank > 0) splits.push({ method: 'BANK', amount: rawBank });
    if (rawDebt > 0) splits.push({ method: 'CREDIT', amount: rawDebt });
    return {
      splits,
      cashTenderedForSplit: rawCash,
      bankAmount: rawBank,
      debtAmount: rawDebt,
    };
  };

  const buildReceiptData = (
    debtNote?: string,
    backendOrder?: Awaited<ReturnType<typeof posOrderApi.createOrder>>
  ): ReceiptData => {
    const resolvedFinalAmount = backendOrder?.finalAmount ?? finalAmount;
    const isMixedPayment = currentTab.paymentMethod === 'mixed' || backendOrder?.paymentMethod === 'MIXED';
    const computedSplit = computeNormalizedSplitPayments(resolvedFinalAmount);
    const receiptSplits: PaymentSplitItem[] | undefined = isMixedPayment
      ? (backendOrder?.paymentSplits && backendOrder.paymentSplits.length > 0
          ? backendOrder.paymentSplits
          : computedSplit.splits)
      : undefined;

    let paymentMethodText = 'Tiền mặt';
    if (isMixedPayment) {
      paymentMethodText = 'Thanh toán kết hợp';
    } else if (currentTab.paymentMethod === 'vietqr') {
      paymentMethodText = 'Chuyển khoản VietQR';
    } else if (currentTab.paymentMethod === 'debt') {
      paymentMethodText = 'Ghi nợ (Bán nợ)';
    }

    const tenantOrStoreName = user?.tenantName ? user.tenantName.toUpperCase() : (activeBranch.name || 'SIÊU THỊ MINI');
    const storeAddress = activeBranch.address || (isAnNhienStore ? '120 Hoàng Hoa Thám, Ba Đình, Hà Nội' : '123 Xuân Thủy, Cầu Giấy, Hà Nội');
    const storePhone = activeBranch.phone || (isAnNhienStore ? '024 3822 9988' : '0987.654.321');
    const hotline = activeBranch.phone || (user as any)?.tenantHotline || storePhone;

    const cashierDisplayName = user?.role === 'STORE_OWNER'
      ? `Chủ cửa hàng: ${user.fullName || 'Admin'}`
      : (user?.fullName || 'Thu ngân POS');

    const receiptItems = backendOrder?.items?.length
      ? backendOrder.items.map((it, i) => ({
          stt: i + 1,
          name: it.productName,
          unitPrice: it.isGift ? 0 : it.unitPrice,
          batchCode: it.batchCode || undefined,
          quantity: it.quantity,
          totalAmount: it.isGift ? 0 : (it.unitPrice * it.quantity),
          isGift: Boolean(it.isGift),
        }))
      : [
          ...currentTab.cart.map((c, i) => ({
            stt: i + 1,
            name: c.product.name,
            unitPrice: c.unitPrice,
            batchCode: c.batchCode || c.product.batchCode || undefined,
            quantity: c.quantity,
            totalAmount: c.unitPrice * c.quantity,
            isGift: false,
          })),
          ...effectiveGiftItems.map((g, gi) => ({
            stt: currentTab.cart.length + gi + 1,
            name: g.productName,
            unitPrice: 0,
            quantity: g.quantity,
            totalAmount: 0,
            isGift: true,
          })),
        ];

    const effectiveVoucherCode =
      couponDiscountAmount > 0 && currentTab.couponCode?.trim() ? currentTab.couponCode.trim().toUpperCase() : undefined;

    return {
      storeName: tenantOrStoreName,
      storeAddress,
      storePhone,
      hotline,
      orderCode: backendOrder?.orderCode || `HD${Math.floor(100000 + Math.random() * 900000)}`,
      createdAt: new Date().toLocaleString('vi-VN'),
      cashierName: cashierDisplayName,
      posMachine: 'POS#01',
      branchName: activeBranch.name,
      customer: currentTab.customer && !isWalkInCustomer
        ? {
            name: currentTab.customer.name,
            phone: currentTab.customer.phone,
            address: currentTab.customer.address,
            loyaltyPoints:
              (currentTab.customer.loyaltyPoints -
                (backendOrder?.pointsRedeemed ?? (pointsDeduction > 0 ? effectivePointsToRedeem : 0))) +
              (isLoyaltyEnabled
                ? Math.floor((backendOrder?.finalAmount ?? finalAmount) / (loyaltyConfig?.earningRateAmount || 10000)) * (loyaltyConfig?.earningPoints || 1)
                : 0),
          }
        : null,
      items: receiptItems,
      totalItemAmount: backendOrder?.totalAmount ?? currentTab.cart.reduce((sum, item) => sum + (item.unitPrice * item.quantity), 0),
      itemDiscountAmount: backendOrder?.items?.length
        ? backendOrder.items
            .filter((it) => !it.isGift)
            .reduce((sum, it) => sum + (it.discountAmount || 0), 0)
        : currentTab.cart.reduce((sum, c) => sum + Math.max(0, (c.unitPrice - c.actualPrice) * c.quantity), 0),
      orderDiscountAmount:
        backendOrder?.promotionDiscountAmount ??
        (isManualDiscountWinning ? manualOrderDiscount : autoPromoDiscount),
      voucherDiscountAmount: backendOrder?.voucherDiscountAmount ?? couponDiscountAmount,
      appliedVoucherCode: backendOrder?.appliedVoucherCode || effectiveVoucherCode,
      appliedPromotionSummary:
        backendOrder?.appliedPromotionSummary ||
        (effectivePromoLabels.length > 0 ? effectivePromoLabels.join('; ') : undefined),
      pointsDiscountAmount: backendOrder?.pointsDiscountAmount ?? pointsDeduction,
      pointsRedeemed: backendOrder?.pointsRedeemed ?? (pointsDeduction > 0 ? effectivePointsToRedeem : undefined),
      vatAmount: 0,
      finalAmount: resolvedFinalAmount,
      finalAmountInWords: '',
      paymentMethodText,
      paymentSplits: receiptSplits,
      cashTendered: isMixedPayment
        ? computedSplit.cashTenderedForSplit
        : (currentTab.cashTendered || resolvedFinalAmount),
      debtAmount: isMixedPayment
        ? (receiptSplits?.filter((s) => s.method === 'CREDIT').reduce((sum, s) => sum + s.amount, 0) || undefined)
        : currentTab.paymentMethod === 'debt'
        ? resolvedFinalAmount
        : undefined,
      debtNote,
      earnedPoints:
        isLoyaltyEnabled && !isWalkInCustomer && currentTab.customer
          ? Math.floor((backendOrder?.finalAmount ?? finalAmount) / (loyaltyConfig?.earningRateAmount || 10000)) * (loyaltyConfig?.earningPoints || 1)
          : 0,
      giftStockWarning: backendOrder?.giftStockWarning || undefined,
    };
  };

  const buildCreateOrderPayload = (
    debtNote?: string,
    managerBypass = false,
    isPendingPayment = false,
    paymentMethodOverride?: PaymentMethod,
  ) => {
    const effectiveMethod = paymentMethodOverride ?? currentTab.paymentMethod;
    const isMixed = effectiveMethod === 'mixed';
    const isDebt = effectiveMethod === 'debt';
    const isBank = effectiveMethod === 'vietqr';
    const splitSummary = isMixed ? computeNormalizedSplitPayments(finalAmount) : null;
    const paymentMethod = isMixed ? 'MIXED' : isDebt ? 'CREDIT' : isBank ? 'BANK' : 'CASH';

    const branchId = activeBranch.id;
    if (!isValidGuid(branchId)) {
      throw new Error('Chưa chọn chi nhánh hợp lệ. Vui lòng chọn chi nhánh trước khi thanh toán.');
    }

    const paidItems = currentTab.cart.map((c) => {
      const isPackage = Boolean(c.packageId);
      const isAutoFefoOnlyDiscount =
        !c.batchId &&
        !isPackage &&
        (c.fefoDiscountPercent || 0) > 0 &&
        c.discountType === 'percent' &&
        c.discountPerItem === c.fefoDiscountPercent;
      // Với hàng phân bổ FEFO tự động không chọn lô tay, để BE tự tính chính xác giảm giá theo từng lô thực xuất
      const manualDiscount = isAutoFefoOnlyDiscount
        ? 0
        : Math.max(0, (c.unitPrice - c.actualPrice) * (isPackage ? 1 : c.quantity));

      return {
        productId: c.matchedProductId || c.product.id || 'aaaaaaaa-1111-1111-1111-111111111111',
        productName: c.product.name,
        unitPrice: c.unitPrice,
        quantity: isPackage ? 1 : c.quantity,
        discountAmount: manualDiscount,
        unitId: isPackage ? undefined : c.unitId,
        unitName: isPackage ? 'Khay' : c.unit,
        isGift: false,
        batchId: c.batchId || undefined,
        packageId: c.packageId || undefined,
        expiryDate: c.product.hasBatches && c.expiryDate ? c.expiryDate : undefined,
      };
    });

    const giftOrderItems = effectiveGiftItems
      .filter((g) => g.productId && g.productId !== '00000000-0000-0000-0000-000000000000' && g.quantity > 0)
      .map((g) => ({
        productId: g.productId,
        productName: g.productName,
        unitPrice: 0,
        quantity: g.quantity,
        discountAmount: 0,
        unitName: g.unitName || 'Cái',
        isGift: true,
        promotionId: g.promotionId || effectivePromoId || null,
      }));

    const items = [...paidItems, ...giftOrderItems];
    const effectiveVoucherCode =
      couponDiscountAmount > 0 && currentTab.couponCode?.trim() ? currentTab.couponCode.trim() : undefined;

    const isOwnerAttachingToShift = isStoreOwner && ownerShiftMode === 'attach' && Boolean(currentShift?.id);
    const effectiveShiftId = isStoreOwner
      ? (isOwnerAttachingToShift ? currentShift?.id : undefined)
      : (currentShift?.id || undefined);

    return {
      branchId,
      customerId: currentTab.customer?.id || null,
      paymentMethod,
      paymentSplits: isMixed && splitSummary ? splitSummary.splits : undefined,
      cashTendered:
        effectiveMethod === 'cash'
          ? currentTab.cashTendered
          : isMixed && splitSummary && splitSummary.cashTenderedForSplit > 0
          ? splitSummary.cashTenderedForSplit
          : undefined,
      discountAmount: orderDiscountAmount + couponDiscountAmount + pointsDeduction,
      items,
      managerBypassCode: managerBypass ? 'MGR-BYPASS-2026' : undefined,
      note: currentTab.note || debtNote || undefined,
      creatorRole: user?.role,
      cashierName: isStoreOwner ? `Chủ cửa hàng: ${user?.fullName || 'Admin'}` : (user?.fullName || 'Thu ngân POS'),
      shiftId: effectiveShiftId,
      pointsRedeemed: pointsDeduction > 0 && currentTab.usePoints && currentTab.customer ? effectivePointsToRedeem : undefined,
      voucherCode: effectiveVoucherCode,
      appliedPromotionId: effectivePromoId || null,
      appliedPromotionSummary: effectivePromoLabels.length > 0 ? effectivePromoLabels.join('; ') : null,
      promotionDiscountAmount: isManualDiscountWinning ? 0 : orderDiscountAmount,
      voucherDiscountAmount: couponDiscountAmount,
      pointsDiscountAmount: pointsDeduction,
      isPendingPayment,
    };
  };

  // Tạo đơn giữ hàng chờ thanh toán (PendingPayment) trước khi mở mã QR chuyển khoản
  const handleStartVietQrPayment = async (qrAmountOverride?: number, methodOverride?: PaymentMethod) => {
    const effectiveQrMethod: PaymentMethod = methodOverride ?? (currentTab.paymentMethod === 'mixed' ? 'mixed' : 'vietqr');
    const targetQrAmount = qrAmountOverride !== undefined ? qrAmountOverride : finalAmount;
    unlockPaymentAudio();
    if (!isStoreOwner && !currentShift) {
      showToast('Quầy hiện chưa có ca làm việc nào đang mở. Vui lòng mở ca làm việc trước khi thanh toán!', 'warning');
      setIsOpenShiftModalOpen(true);
      return;
    }
    if (!isStoreOwner && cashierEligibility && !cashierEligibility.isAllowed) {
      showToast(cashierEligibility.reason || 'Bạn không có lịch làm việc trong ca hiện tại của chi nhánh.', 'error');
      return;
    }
    if (!isStoreOwner && isShiftClosing) {
      showToast('Ca bán hàng đang kiểm đếm chốt ca (Closing). Tạm thời khóa thanh toán.', 'warning');
      return;
    }
    if (currentTab.cart.length === 0) {
      showToast('Giỏ hàng đang trống! Vui lòng thêm sản phẩm trước khi tạo mã VietQR.', 'warning');
      return;
    }
    const cartViolations = getCartStockViolations(currentTab.cart);
    const firstViolation = Object.values(cartViolations)[0];
    if (firstViolation) {
      showToast(firstViolation.message, 'error');
      return;
    }

    // Kiểm tra cấu hình VietQR của chi nhánh TRƯỚC khi tạo đơn PendingPayment (tránh sinh đơn rác & giữ tồn sai - DEF-SC19-002)
    let resolvedVerificationMode: 'SEPAY_AUTO' | 'MANUAL' = 'SEPAY_AUTO';
    try {
      const qrRes = await httpClient.get('/payments/public-qr-config', {
        params: { tenantId: user?.tenantId, branchId: activeBranch.id },
      });
      const qrData = qrRes.data;
      if (!qrData?.paymentAccountId || !qrData?.bankCode || !qrData?.bankAccountNumber || qrData?.isActive === false) {
        showToast('Chi nhánh chưa có tài khoản VietQR đang hoạt động. Vui lòng liên hệ chủ cửa hàng.', 'error');
        return;
      }
      resolvedVerificationMode =
        qrData.verificationMode === 'MANUAL' || qrData.isSepayEnabled === false
          ? 'MANUAL'
          : 'SEPAY_AUTO';
    } catch (cfgErr: any) {
      const cfgMsg =
        cfgErr?.response?.data?.message ||
        'Chi nhánh chưa cấu hình tài khoản nhận VietQR hợp lệ. Không tạo đơn chờ để tránh giữ tồn sai.';
      showToast(cfgMsg, 'error');
      return;
    }

    // Kiểm tra đơn chờ thanh toán lưu trên tab còn hiệu lực (chưa hết hạn, đúng chi nhánh/ca & vẫn PendingPayment trên server - fix R13-BUG-01)
    if (pendingPaymentOrder) {
      const isPendingNotExpired = Boolean(pendingPaymentOrder.qrExpiresAtMs && pendingPaymentOrder.qrExpiresAtMs > Date.now());
      const isSameBranch = !pendingPaymentOrder.branchId || pendingPaymentOrder.branchId === activeBranch.id;
      const isSameShift = !pendingPaymentOrder.shiftId || pendingPaymentOrder.shiftId === (currentShift?.id ?? null);
      let isServerStillPending = false;

      if (isPendingNotExpired && isSameBranch && isSameShift) {
        try {
          const statusRes = await httpClient.get(`/payments/check-order/${encodeURIComponent(pendingPaymentOrder.orderCode)}`);
          const serverStatus = String(statusRes.data?.status || '').toLowerCase();
          isServerStillPending = serverStatus === 'pendingpayment' && !statusRes.data?.isPaid;
        } catch {
          isServerStillPending = false;
        }
      }

      if (
        isServerStillPending &&
        pendingPaymentOrder.finalAmount === finalAmount &&
        (pendingPaymentOrder.qrAmount ?? pendingPaymentOrder.finalAmount) === targetQrAmount
      ) {
        if (pendingPaymentOrder.verificationMode !== resolvedVerificationMode) {
          setPendingPaymentOrder({ ...pendingPaymentOrder, verificationMode: resolvedVerificationMode });
        }
        setIsVietQrOpen(true);
        return;
      }

      // Chỉ gọi hủy lên server nếu đơn cũ thật sự vẫn đang PendingPayment trên server (khác số tiền)
      if (isServerStillPending) {
        try {
          await posOrderApi.cancelOrder(pendingPaymentOrder.id, {
            reason: 'Cập nhật lại giỏ hàng trước khi thanh toán QR',
            userRole: user?.role,
          });
        } catch {
          // ignore
        }
      }
      setPendingPaymentOrder(null);
    }

    try {
      const payload = buildCreateOrderPayload(undefined, false, true, effectiveQrMethod);
      const heldOrder = await posOrderApi.createOrder(payload);
      setPendingPaymentOrder({
        ...heldOrder,
        qrAmount: targetQrAmount,
        qrExpiresAtMs: Date.now() + 5 * 60 * 1000,
        verificationMode: resolvedVerificationMode,
        shiftId: currentShift?.id ?? null,
        branchId: activeBranch.id,
      });
      setIsVietQrOpen(true);
      showToast(
        effectiveQrMethod === 'mixed'
          ? `Đã giữ hàng cho đơn ${heldOrder.orderCode} chờ xác nhận chuyển khoản ${targetQrAmount.toLocaleString('vi-VN')} đ!`
          : `Đã giữ hàng cho đơn ${heldOrder.orderCode} chờ xác nhận thanh toán VietQR!`,
        'info'
      );
    } catch (apiErr: any) {
      const errMsg = apiErr?.response?.data?.message || apiErr?.message || String(apiErr);
      showToast('Không thể giữ kho chờ thanh toán: ' + errMsg, 'error');
    }
  };

  // Ẩn tạm modal QR để thu ngân có thể sang tab khác quét bán cho khách tiếp theo trong lúc đợi tiền về
  const handleDismissVietQrModal = () => {
    setIsVietQrOpen(false);
    if (pendingPaymentOrder) {
      showToast(
        `Đã ẩn mã QR — đơn ${pendingPaymentOrder.orderCode} vẫn giữ trạng thái chờ chuyển khoản. Bấm "+ [F1]" để bán đơn khác hoặc bấm "THANH TOÁN" ở tab này để mở lại mã QR.`,
        'info'
      );
    }
  };

  // Hủy đơn chờ thanh toán khi khách chủ động hủy / đổi ý -> hoàn trả 100% tồn kho về BranchStocks
  const handleCancelPendingVietQrPayment = async () => {
    setIsVietQrOpen(false);
    if (!pendingPaymentOrder) return;
    const orderToCancel = pendingPaymentOrder;
    try {
      await posOrderApi.cancelOrder(orderToCancel.id, {
        reason: 'Chưa xác nhận thanh toán / Khách hủy chuyển khoản VietQR',
        note: 'Hệ thống đã hoàn trả tồn kho giữ tạm.',
        userRole: user?.role,
      });
      setPendingPaymentOrder(null);
      showToast(`Đã hủy đơn chờ ${orderToCancel.orderCode} và hoàn trả tồn kho về quầy!`, 'info');
      if (isValidGuid(activeBranch.id)) {
        posOrderApi.getAllProducts(activeBranch.id).then((fresh) => {
          if (fresh && fresh.length > 0) setProducts(fresh);
        }).catch(() => {});
      }
    } catch (err: any) {
      const statusCode = err?.response?.status;
      const msg = err?.response?.data?.message || 'Không thể hủy đơn chờ thanh toán. Vui lòng kiểm tra quyền hoặc thử lại.';
      const lowerMsg = String(msg).toLowerCase();
      const isStaleOrder =
        lowerMsg.includes('đã bị hủy') ||
        lowerMsg.includes('không tìm thấy') ||
        statusCode === 404 ||
        (statusCode === 403 && Boolean(orderToCancel.qrExpiresAtMs && orderToCancel.qrExpiresAtMs <= Date.now()));
      if (isStaleOrder) {
        setPendingPaymentOrder(null);
        showToast(`Đơn chờ ${orderToCancel.orderCode} đã hết hiệu lực hoặc đã bị hủy trước đó.`, 'info');
        if (isValidGuid(activeBranch.id)) {
          posOrderApi.getAllProducts(activeBranch.id).then((fresh) => {
            if (fresh && fresh.length > 0) setProducts(fresh);
          }).catch(() => {});
        }
        return;
      }
      showToast(msg, 'error');
      console.warn('Cancel pending order error:', err);
    }
  };

  const executeCompleteCheckout = async (debtNote?: string, managerBypass = false) => {
    let createdOrderId: string | undefined;
    let createdOrderCode: string | undefined;

    try {
      const isMixed = currentTab.paymentMethod === 'mixed';
      const isDebt = currentTab.paymentMethod === 'debt';
      const isBank = currentTab.paymentMethod === 'vietqr';
      const splitSummary = isMixed ? computeNormalizedSplitPayments(finalAmount) : null;
      const paymentMethod = isMixed ? 'MIXED' : isDebt ? 'CREDIT' : isBank ? 'BANK' : 'CASH';
      const isOwnerAttachingToShift = isStoreOwner && ownerShiftMode === 'attach' && Boolean(currentShift?.id);

      let backendOrder: Awaited<ReturnType<typeof posOrderApi.createOrder>>;
      if ((isBank || (isMixed && (splitSummary?.bankAmount ?? 0) > 0)) && pendingPaymentOrder) {
        try {
          backendOrder = await posOrderApi.confirmOrderPayment(pendingPaymentOrder.id);
          setPendingPaymentOrder(null);
        } catch (confirmErr: any) {
          const confirmStatus = confirmErr?.response?.status;
          if (confirmStatus === 400 || confirmStatus === 404) {
            setPendingPaymentOrder(null);
            showToast('Đơn chờ chuyển khoản đã hết hạn hoặc bị hủy. Vui lòng bấm THANH TOÁN để tạo mã QR mới.', 'warning');
            return;
          }
          throw confirmErr;
        }
      } else {
        const payload = buildCreateOrderPayload(debtNote, managerBypass, false);
        backendOrder = await posOrderApi.createOrder(payload);
      }

      createdOrderId = backendOrder.id;
      createdOrderCode = backendOrder.orderCode;

      const addedDebt = isMixed
        ? (backendOrder.paymentSplits
            ?.filter((s) => s.method === 'CREDIT')
            .reduce((sum, s) => sum + s.amount, 0) ?? splitSummary?.debtAmount ?? 0)
        : isDebt
        ? backendOrder.finalAmount
        : 0;

      if (addedDebt > 0 && currentTab.customer) {
        const updatedDebt = currentTab.customer.currentDebt + addedDebt;
        const updatedCustomer = {
          ...currentTab.customer,
          currentDebt: updatedDebt,
          debtCount: (currentTab.customer.debtCount || 0) + 1,
        };

        setCustomers((prev) => prev.map((c) => (c.id === updatedCustomer.id ? updatedCustomer : c)));
        updateCurrentTab({ customer: updatedCustomer });
      }

      const receipt = buildReceiptData(debtNote, backendOrder);
      if (createdOrderId) {
        receipt.orderId = createdOrderId;
      }
      if (createdOrderCode) {
        receipt.orderCode = createdOrderCode;
      }
      setReceiptData(receipt);

      // Chỉ tự động gửi lệnh in trực tiếp nếu người dùng bật tùy chọn autoPrint
      if (autoPrint) {
        posOrderApi.printDirect(receipt).then((res) => {
          if (res.success) {
            showToast(
              backendOrder.giftStockWarning
                ? `Đã thanh toán & in đơn ${receipt.orderCode} (${backendOrder.giftStockWarning})`
                : `Đã thanh toán đơn ${receipt.orderCode} & in trực tiếp ra máy in POS-58!`
            );
          } else {
            window.setTimeout(() => {
              printThermalElementById('pos-receipt-print-area', `Hóa đơn ${receipt.orderCode}`);
            }, 150);
            showToast(`Đã thanh toán đơn ${receipt.orderCode} & mở hộp thoại in!`);
          }
        });
      } else if (backendOrder.giftStockWarning) {
        showToast(`Đã thanh toán đơn ${receipt.orderCode}. Lưu ý: ${backendOrder.giftStockWarning}`, 'info');
      } else {
        showToast(`Đã thanh toán thành công đơn hàng ${receipt.orderCode}!`);
      }

      // Lưu đơn vào danh sách ca làm việc để tổng hợp doanh thu chốt ca
      if ((!isStoreOwner || isOwnerAttachingToShift) && currentShift?.id) {
        try {
          const shiftKey = `mtgrms_shift_orders_${currentShift.id}`;
          const currentList = JSON.parse(localStorage.getItem(shiftKey) || '[]');
          currentList.push({
            orderCode: receipt.orderCode,
            finalAmount: receipt.finalAmount,
            paymentMethod: paymentMethod,
            createdAt: new Date().toISOString(),
          });
          localStorage.setItem(shiftKey, JSON.stringify(currentList));
        } catch {}
      }

      // Đồng bộ lại trạng thái ca và tiền lý thuyết
      checkShiftStatus();

      // Cập nhật lại danh mục sản phẩm và tồn kho tức thì sau khi trừ kho FEFO
      if (isValidGuid(activeBranch.id)) {
        posOrderApi.getAllProducts(activeBranch.id).then((fresh) => {
          if (fresh && fresh.length > 0) {
            setProducts(fresh);
          }
        }).catch(() => {});
      }

      // Làm mới danh sách khách hàng (số dư điểm tích lũy & công nợ mới nhất) sau khi chốt đơn
      posOrderApi.getAllCustomers().then((freshCustomers) => {
        if (freshCustomers && freshCustomers.length > 0) {
          setCustomers(freshCustomers);
        }
      }).catch(() => {});

      setIsReceiptModalOpen(true);
    } catch (apiErr: unknown) {
      console.warn('Backend createOrder error:', apiErr);
      const axiosErr = apiErr as { response?: { status?: number; data?: { message?: string } }; message?: string };
      const errMsg = axiosErr.response?.data?.message || axiosErr.message || String(apiErr);
      if (
        errMsg.includes('SHIFT_CLOSED_OR_INVALID') ||
        errMsg.includes('SHIFT_CLOSING_LOCKDOWN') ||
        errMsg.includes('Ca bán hàng được chọn đã kết thúc') ||
        errMsg.includes('chốt ca (Closing)')
      ) {
        if (isStoreOwner) {
          setOwnerShiftMode('shiftless');
          if (activeBranch?.id) {
            sessionStorage.setItem(`mtgrms_owner_shift_mode_${activeBranch.id}`, 'shiftless');
          }
          showToast('Ca bán hàng vừa kết thúc hoặc đang kiểm đếm. Đã tự động chuyển sang chế độ bán riêng két sắt.', 'info');
        } else {
          showToast('Ca bán hàng đã đóng hoặc đang kiểm đếm: ' + errMsg, 'error');
        }
      } else if (errMsg && errMsg.includes('tồn kho')) {
        showToast(`Cảnh báo kho: ${errMsg}`, 'warning');
      } else {
        showToast('Lỗi tạo đơn hàng: ' + errMsg, 'error');
      }
    }
  };

  const handleCheckoutSubmit = () => {
    if (!isStoreOwner && !currentShift) {
      showToast('Quầy hiện chưa có ca làm việc nào đang mở. Vui lòng mở ca làm việc và kiểm đếm tiền đầu ca trước khi thanh toán đơn hàng!', 'warning');
      setIsOpenShiftModalOpen(true);
      return;
    }

    if (!isStoreOwner && cashierEligibility && !cashierEligibility.isAllowed) {
      showToast(cashierEligibility.reason || 'Bạn không có lịch làm việc trong ca hiện tại của chi nhánh.', 'error');
      return;
    }

    if (!isStoreOwner && isShiftClosing) {
      showToast('Ca bán hàng của chi nhánh đang trong trạng thái kiểm đếm chốt ca (Closing). Hệ thống tạm thời khóa thanh toán đơn hàng trên mọi máy quầy.', 'warning');
      return;
    }

    if (currentTab.cart.length === 0) {
      showToast('Giỏ hàng đang trống! Vui lòng thêm sản phẩm trước khi thanh toán.', 'warning');
      return;
    }
    const cartViolations = getCartStockViolations(currentTab.cart);
    const firstViolation = Object.values(cartViolations)[0];
    if (firstViolation) {
      showToast(firstViolation.message, 'error');
      return;
    }

    const hasInvalidCartLine = currentTab.cart.some(
      (item) =>
        !Number.isFinite(item.quantity) ||
        item.quantity <= 0 ||
        item.quantity > 999 ||
        !Number.isFinite(item.unitPrice) ||
        item.unitPrice < 0 ||
        !Number.isFinite(item.actualPrice) ||
        item.actualPrice < 0
    );
    if (hasInvalidCartLine || !Number.isFinite(finalAmount) || finalAmount < 0) {
      showToast('Giỏ hàng có số lượng, đơn giá hoặc tổng tiền không hợp lệ. Vui lòng kiểm tra lại các mặt hàng.', 'error');
      return;
    }
    if (currentTab.note.trim().length > 500) {
      showToast('Ghi chú đơn hàng tối đa 500 ký tự.', 'warning');
      return;
    }

    if (
      currentTab.paymentMethod === 'cash' &&
      (!Number.isSafeInteger(currentTab.cashTendered) || currentTab.cashTendered < finalAmount)
    ) {
      showToast(
        `Tiền khách đưa (${currentTab.cashTendered.toLocaleString(
          'vi-VN'
        )} đ) không đủ để thanh toán số tiền cần trả (${finalAmount.toLocaleString('vi-VN')} đ)!`,
        'warning'
      );
      return;
    }

    if (currentTab.paymentMethod === 'debt') {
      if (!isStoreOwner) {
        showToast('Chỉ chủ cửa hàng mới được phép thực hiện bán nợ!', 'error');
        return;
      }
      if (!currentTab.customer?.id || isWalkInCustomer) {
        showToast('Vui lòng tìm và chọn khách hàng định danh trước khi thực hiện bán nợ!', 'warning');
        return;
      }
    }

    if (currentTab.paymentMethod === 'mixed') {
      const cashAmt = Math.max(0, Math.round(currentTab.splitPayment?.cashAmount ?? 0));
      const bankAmt = Math.max(0, Math.round(currentTab.splitPayment?.bankAmount ?? 0));
      const debtAmt = isStoreOwner ? Math.max(0, Math.round(currentTab.splitPayment?.debtAmount ?? 0)) : 0;
      const totalAllocated = cashAmt + bankAmt + debtAmt;

      if (debtAmt > 0 && (!isStoreOwner || !currentTab.customer?.id || isWalkInCustomer)) {
        showToast('Vui lòng chọn khách hàng định danh trước khi phân bổ tiền ghi nợ!', 'warning');
        return;
      }
      if (bankAmt + debtAmt > finalAmount) {
        showToast('Tổng tiền Chuyển khoản + Ghi nợ không được vượt quá số tiền khách cần trả!', 'warning');
        return;
      }
      if (totalAllocated < finalAmount) {
        showToast(
          `Số tiền phân bổ (${totalAllocated.toLocaleString('vi-VN')} đ) chưa đủ số tiền cần trả (${finalAmount.toLocaleString('vi-VN')} đ)!`,
          'warning'
        );
        return;
      }
      if (bankAmt > 0 && !pendingPaymentOrder) {
        handleStartVietQrPayment(bankAmt, 'mixed');
        return;
      }
    }

    if (currentTab.paymentMethod === 'vietqr' && !pendingPaymentOrder) {
      handleStartVietQrPayment();
      return;
    }

    executeCompleteCheckout();
  };

  return (
    <div className="pos-page-wrapper">
      {/* 1. Header Toolbar */}
      <PosHeader
        onOpenInventoryLookup={() => {
          setInventoryLookupProduct(null);
          setInventoryLookupCartItemId(null);
          setIsInventoryLookupOpen(true);
        }}
        onOpenAddProductModal={(prefill) => setQuickAddProductName(prefill ?? '')}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onBarcodeSubmit={handleBarcodeSubmit}
        products={products}
        onSelectProduct={handleAddToCart}
        packageHits={packageHits}
        onSelectPackage={handleSelectPackageHit}
        tabs={tabs}
        activeTabId={activeTabId}
        onSelectTab={setActiveTabId}
        onCloseTab={handleCloseTab}
        onAddTab={handleAddTab}
        currentShift={currentShift}
        onOpenCashMovement={() => setIsCashMovementModalOpen(true)}
        onOpenCloseShift={() => setIsCloseShiftModalOpen(true)}
        onNotify={showToast}
        onOpenShift={() => {
          if (!isStoreOwner && cashierEligibility && !cashierEligibility.isAllowed) {
            showToast(cashierEligibility.reason || 'Bạn không có lịch làm việc trong ca hiện tại của chi nhánh.', 'error');
            return;
          }
          setIsOpenShiftModalOpen(true);
        }}
      />

      {/* Cảnh báo chưa mở ca làm việc (Shift Guard — chỉ áp dụng cho nhân viên) */}
      {!isStoreOwner && !currentShift && (
        <div
          style={{
            backgroundColor: '#fffbe6',
            border: '1px solid #ffe58f',
            color: '#d46b08',
            padding: '10px 16px',
            borderRadius: '8px',
            margin: '10px 16px 0 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '14px',
            boxShadow: '0 2px 4px rgba(212, 107, 8, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertTriangle size={20} color="#d46b08" style={{ flexShrink: 0 }} />
            <div>
              <strong style={{ display: 'block' }}>Quầy bán hàng hiện chưa có ca làm việc nào đang mở</strong>
              <span style={{ fontSize: '12px', color: '#873800' }}>
                Bắt buộc phải mở ca làm việc và kiểm đếm tiền đầu ca trước khi thực hiện bán hàng hoặc thanh toán.
              </span>
            </div>
          </div>
          {(!cashierEligibility || cashierEligibility.isAllowed) && (
            <button
              type="button"
              className="pos-btn-primary"
              style={{ padding: '6px 14px', fontSize: '13px' }}
              onClick={() => setIsOpenShiftModalOpen(true)}
            >
              + Mở ca làm việc ngay
            </button>
          )}
        </div>
      )}

      {/* Cảnh báo nếu thu ngân không có lịch trực ca hợp lệ (REQ-POS-UI-SCHEDULE-ALERT) */}
      {!isStoreOwner && cashierEligibility && !cashierEligibility.isAllowed && (
        <div
          style={{
            backgroundColor: '#fff1f0',
            border: '1px solid #ffa39e',
            color: '#cf1322',
            padding: '10px 16px',
            borderRadius: '8px',
            margin: '10px 16px 0 16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: '14px',
            boxShadow: '0 2px 4px rgba(207, 19, 34, 0.08)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShieldAlert size={20} color="#cf1322" style={{ flexShrink: 0 }} />
            <div>
              <strong style={{ display: 'block' }}>Không đủ điều kiện bán hàng trong ca hiện tại</strong>
              <span style={{ fontSize: '12px', color: '#a8071a' }}>
                {cashierEligibility.reason || 'Bạn không có lịch làm việc trong ca hiện tại của chi nhánh.'}
              </span>
            </div>
          </div>
          <span
            style={{
              backgroundColor: '#ffccc7',
              color: '#820014',
              fontSize: '12px',
              fontWeight: 600,
              padding: '4px 10px',
              borderRadius: '4px',
            }}
          >
            Khóa thanh toán POS
          </span>
        </div>
      )}

      {/* Cảnh báo khóa chốt ca bán hàng (Closing Lockdown) */}
      {!isStoreOwner && isShiftClosing && (
        <div
          style={{
            backgroundColor: '#fef2f2',
            borderBottom: '2px solid #ef4444',
            color: '#991b1b',
            padding: '10px 20px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontWeight: 500,
            fontSize: '14px',
            boxShadow: '0 1px 3px rgba(0,0,0,0.1)',
            zIndex: 10,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertOctagon size={20} color="#dc2626" style={{ flexShrink: 0 }} />
            <span>
              <strong>Ca bán hàng đang được kiểm đếm chốt ca (Closing).</strong> Hệ thống tạm thời khóa thanh toán đơn hàng trên mọi máy quầy để bảo toàn số liệu tiền két.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsCloseShiftModalOpen(true)}
            style={{
              padding: '6px 14px',
              backgroundColor: '#dc2626',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              fontWeight: 600,
              cursor: 'pointer',
              fontSize: '13px',
              flexShrink: 0,
            }}
          >
            Xem bảng kiểm đếm &amp; Chốt ca
          </button>
        </div>
      )}

      {/* 2. Main Body Split */}
      {(() => {
        const cartStockViolations = getCartStockViolations(currentTab.cart);
        const shiftBlockedReason = !isStoreOwner
          ? isShiftClosing
            ? 'Ca đang kiểm đếm chốt ca'
            : cashierEligibility && !cashierEligibility.isAllowed
            ? 'Ngoài lịch trực ca hiện tại'
            : undefined
          : undefined;
        const shiftBlockedTooltip = !isStoreOwner
          ? isShiftClosing
            ? 'Ca bán hàng đang trong trạng thái kiểm đếm chốt ca (Closing).'
            : cashierEligibility && !cashierEligibility.isAllowed
            ? cashierEligibility.reason || 'Bạn không có lịch làm việc trong ca hiện tại của chi nhánh.'
            : undefined
          : undefined;
        return (
      <div className={`pos-main-body ${isCatalogModalOpen ? 'is-normal-mode' : ''}`}>
        {/* Cột trái: Giỏ hàng */}
        <div className="pos-left-column">
          <PosCartTable
            cart={currentTab.cart}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveItem}
            onRemoveItems={handleRemoveItems}
            onUpdateItemDiscount={handleUpdateItemDiscount}
            onUpdateItemUnit={handleUpdateItemUnit}
            onOpenBelowCostWarning={(item) => setBelowCostWarningItem(item)}
            onOpenCatalogModal={() => setIsCatalogModalOpen(true)}
            onOpenInventoryLookup={(product, cartItemId) => {
              setInventoryLookupProduct(product ?? null);
              setInventoryLookupCartItemId(cartItemId ?? null);
              setIsInventoryLookupOpen(true);
            }}
            onAddAnotherUnitForItem={(item) => {
              setUnitSelectContext({
                product: item.product,
                batchContext: item.batchId
                  ? {
                      batchId: item.batchId,
                      batchCode: item.batchCode,
                      expiryDate: item.expiryDate,
                      discountPercent: item.fefoDiscountPercent,
                      availableQty: item.availableQty,
                    }
                  : item.fefoDiscountPercent && item.fefoDiscountPercent > 0
                    ? { discountPercent: item.fefoDiscountPercent }
                    : undefined,
              });
            }}
            onAddSalesLine={() => {
              const manualId = `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
              const blankItem: CartItem = {
                id: manualId,
                product: {
                  id: manualId,
                  sku: '',
                  barcode: '',
                  name: '',
                  category: 'Khác',
                  baseUnit: 'Cái',
                  basePrice: 0,
                  costPrice: 0,
                  quantityOnHand: 9999,
                  hasBatches: false,
                },
                unit: 'Cái',
                quantity: 1,
                unitPrice: 0,
                discountPerItem: 0,
                discountType: 'vnd',
                actualPrice: 0,
                totalAmount: 0,
              };
              updateCurrentTab({ cart: [...currentTab.cart, blankItem] });
            }}
            onOpenProductSearch={() => window.dispatchEvent(new CustomEvent('pos:open-product-search'))}
            categories={branchCategories}
            onManualSkuLookup={async (id, rawCode) => {
              const code = rawCode.trim().toLowerCase();
              if (!code) return;
              try {
                const found = await posOrderApi.getProductByBarcode(rawCode.trim());
                if (!found) return;
                const foundUnits = Array.isArray(found.units) ? found.units : [];
                const matchedConvUnit = foundUnits.find(
                  (u: any) => String(u.barcode || '').trim().toLowerCase() === code
                );
                const resolvedUnitName = matchedConvUnit?.unitName || found.baseUnit || 'Cái';
                const resolvedPrice = Number(matchedConvUnit?.price ?? found.retailPrice ?? found.basePrice ?? 0);
                const resolvedCost = Number(found.costPrice ?? 0);
                const resolvedHasBatches = found.hasBatches !== false && Boolean(found.hasBatches || found.expiryDate);
                const unitPrices = [
                  {
                    unitId: `${found.id}-base`,
                    unitName: found.baseUnit || 'Cái',
                    conversionRate: 1,
                    price: Number(found.retailPrice ?? found.basePrice ?? 0),
                    barcode: found.barcode || undefined,
                    isBaseUnit: true,
                  },
                  ...foundUnits.map((u: any, idx: number) => ({
                    unitId: u.unitId || `${found.id}-u-${idx}`,
                    unitName: u.unitName,
                    conversionRate: Number(u.conversionFactor ?? u.conversionRate ?? 1) || 1,
                    price: Number(u.price ?? 0),
                    barcode: u.barcode || undefined,
                    isBaseUnit: false,
                  })),
                ];

                setTabs((prevTabs) =>
                  prevTabs.map((tab) =>
                    tab.id !== activeTabId
                      ? tab
                      : {
                          ...tab,
                          cart: tab.cart.map((item) => {
                            if (item.id !== id) return item;
                            return {
                              ...item,
                              matchedProductId: found.id,
                              unit: resolvedUnitName,
                              unitId: matchedConvUnit
                                ? unitPrices.find((u) => u.unitName === resolvedUnitName)?.unitId
                                : unitPrices[0]?.unitId,
                              conversionRate: Number(matchedConvUnit?.conversionFactor ?? 1) || 1,
                              unitPrice: resolvedPrice,
                              actualPrice: resolvedPrice,
                              totalAmount: resolvedPrice * item.quantity,
                              expiryDate: resolvedHasBatches ? (found.expiryDate || '') : undefined,
                              batchCode: found.batchCode || undefined,
                              product: {
                                ...item.product,
                                id: found.id,
                                sku: rawCode.trim(),
                                barcode: found.barcode || rawCode.trim(),
                                name: found.name || item.product.name,
                                category: found.categoryName || found.category || 'Khác',
                                categoryName: found.categoryName || found.category || 'Khác',
                                costPrice: resolvedCost,
                                baseUnit: found.baseUnit || resolvedUnitName,
                                basePrice: Number(found.retailPrice ?? found.basePrice ?? resolvedPrice),
                                quantityOnHand: Number(found.stockQuantity ?? found.quantityOnHand ?? 0),
                                hasBatches: resolvedHasBatches,
                                expiryDate: found.expiryDate || undefined,
                                unitPrices,
                              },
                            };
                          }),
                        }
                  )
                );
                showToast(`Đã tự động điền thông tin "${found.name}" từ hệ thống`, 'info');
              } catch {
                // Không tồn tại trong hệ thống -> giữ nguyên là sản phẩm nhập tay mới
              }
            }}
            onUpdateManualItem={(id, patch) => {
              const findLocalProductByCode = (rawCode: string): { product: Product; matchedUnit?: NonNullable<Product['unitPrices']>[number] } | null => {
                const code = rawCode.trim().toLowerCase();
                if (!code) return null;
                for (const p of products) {
                  if (p.barcode?.trim().toLowerCase() === code || p.sku?.trim().toLowerCase() === code) {
                    const baseUnitOpt = p.unitPrices?.find((u) => u.isBaseUnit) || p.unitPrices?.[0];
                    return { product: p, matchedUnit: baseUnitOpt };
                  }
                  const unitMatch = p.unitPrices?.find(
                    (u) => u.barcode && u.barcode.trim().toLowerCase() === code
                  );
                  if (unitMatch) {
                    return { product: p, matchedUnit: unitMatch };
                  }
                }
                return null;
              };

              let autoMappedName: string | null = null;
              const nextCart = currentTab.cart.map((item) => {
                if (item.id !== id) return item;

                if (patch.sku !== undefined) {
                  const hit = findLocalProductByCode(patch.sku);
                  if (hit) {
                    const matched = hit.product;
                    const chosenUnit = hit.matchedUnit;
                    const resolvedUnit = chosenUnit?.unitName || matched.baseUnit || 'Cái';
                    const resolvedPrice = chosenUnit ? chosenUnit.price : matched.basePrice;
                    const resolvedHasBatches = Boolean(matched.hasBatches);
                    if (item.matchedProductId !== matched.id) {
                      autoMappedName = matched.name;
                    }
                    return {
                      ...item,
                      matchedProductId: matched.id,
                      unit: resolvedUnit,
                      unitId: chosenUnit?.unitId,
                      conversionRate: chosenUnit?.conversionRate ?? 1,
                      unitPrice: resolvedPrice,
                      actualPrice: resolvedPrice,
                      totalAmount: resolvedPrice * item.quantity,
                      batchId: matched.batchId,
                      batchCode: matched.batchCode,
                      expiryDate: resolvedHasBatches ? (matched.expiryDate || item.expiryDate || '') : undefined,
                      product: {
                        ...matched,
                        sku: patch.sku,
                        category: matched.categoryName || matched.category || 'Khác',
                      },
                    };
                  }
                }

                const nextPrice = patch.unitPrice !== undefined ? Math.max(0, patch.unitPrice) : item.unitPrice;
                const nextCostPrice = patch.costPrice !== undefined ? Math.max(0, patch.costPrice) : item.product.costPrice;
                const nextCategory = patch.category !== undefined ? patch.category : item.product.category;
                const nextUnit = patch.unit !== undefined ? patch.unit : item.unit;
                const nextUnitId = patch.unitId !== undefined ? patch.unitId : item.unitId;
                const nextConversionRate =
                  patch.conversionRate !== undefined ? patch.conversionRate : item.conversionRate;
                const nextName = patch.name !== undefined ? patch.name : item.product.name;
                const nextSku = patch.sku !== undefined ? patch.sku : item.product.sku;
                const nextHasBatches =
                  patch.hasBatches !== undefined ? patch.hasBatches : item.product.hasBatches;
                const nextExpiryDate =
                  patch.expiryDate !== undefined
                    ? patch.expiryDate || undefined
                    : nextHasBatches === false
                    ? undefined
                    : item.expiryDate;
                const clearMatch = patch.sku !== undefined && Boolean(item.matchedProductId);

                return {
                  ...item,
                  matchedProductId: clearMatch ? undefined : item.matchedProductId,
                  unit: nextUnit,
                  unitId: clearMatch ? undefined : nextUnitId,
                  conversionRate: clearMatch ? 1 : nextConversionRate,
                  unitPrice: nextPrice,
                  actualPrice: nextPrice,
                  totalAmount: nextPrice * item.quantity,
                  expiryDate: nextExpiryDate,
                  product: {
                    ...item.product,
                    id: clearMatch ? item.id : item.product.id,
                    sku: nextSku,
                    name: nextName,
                    category: nextCategory,
                    costPrice: nextCostPrice,
                    baseUnit: nextUnit,
                    basePrice: nextPrice,
                    hasBatches: nextHasBatches,
                    expiryDate: nextExpiryDate,
                    unitPrices: clearMatch ? undefined : item.product.unitPrices,
                  },
                };
              });

              updateCurrentTab({ cart: nextCart });
              if (autoMappedName) {
                showToast(`Đã tự động điền thông tin "${autoMappedName}" từ hệ thống`, 'info');
              }
            }}
            orderNote={currentTab.note}
            onOrderNoteChange={(note) => updateCurrentTab({ note })}
            appliedPromotions={effectivePromoLabels}
            stockViolations={cartStockViolations}
          />
        </div>

        {/* Cột phải: Bán thường (Danh sách sản phẩm inline) hoặc Bán nhanh (Thanh toán) */}
        <div className="pos-right-column">
          {isCatalogModalOpen ? (
            <PosInlineCatalogPanel
              products={products}
              categories={branchCategories}
              onAddToCart={handleAddToCart}
              finalAmount={finalAmount}
              totalItemQuantity={currentTab.cart.reduce((sum, item) => sum + item.quantity, 0)}
              onProceedToPayment={() => setIsCatalogModalOpen(false)}
              customer={currentTab.customer}
              onSelectCustomer={(cust) => updateCurrentTab({ customer: cust })}
              onOpenAddCustomerModal={() => setIsAddCustomerOpen(true)}
              customerSearchList={customers}
            />
          ) : (
            <PosPaymentPanel
              customer={currentTab.customer}
              onSelectCustomer={(cust) => updateCurrentTab({ customer: cust })}
              onOpenAddCustomerModal={() => setIsAddCustomerOpen(true)}
              totalItemAmount={totalItemAmount}
              totalItemQuantity={currentTab.cart.reduce((sum, item) => sum + item.quantity, 0)}
              orderDiscountPercent={currentTab.orderDiscountPercent}
              orderDiscountAmount={orderDiscountAmount}
              couponCode={currentTab.couponCode}
              onCouponCodeChange={(code) => {
                updateCurrentTab({ couponCode: code });
                setVoucherDiscount(0);
                setCouponStatusText('');
              }}
              couponDiscountAmount={couponDiscountAmount}
              onValidateCoupon={handleValidateCoupon}
              isValidatingCoupon={isValidatingCoupon}
              couponStatusText={couponStatusText}
              usePoints={currentTab.usePoints}
              onToggleUsePoints={(use) =>
                updateCurrentTab({
                  usePoints: use,
                  pointsToRedeem: use ? maxPointsCanUse : undefined,
                })
              }
              pointsDeduction={pointsDeduction}
              pointsToRedeem={currentTab.usePoints ? (currentTab.pointsToRedeem ?? maxPointsCanUse) : maxPointsCanUse}
              maxPointsCanUse={maxPointsCanUse}
              maxRedemptionPercent={maxRedemptionPercent}
              onPointsToRedeemChange={(pts) => updateCurrentTab({ pointsToRedeem: pts })}
              isCustomPointsBelowMin={isCustomPointsBelowMin}
              minPointsRequired={minPointsRequired}
              isPointsBlockedByPromo={isPointsBlockedByPromo}
              isLoyaltyEnabled={isLoyaltyEnabled}
              appliedPromotions={effectivePromoLabels}
              giftItems={effectiveGiftItems}
              paymentMethod={currentTab.paymentMethod}
              onPaymentMethodChange={(pm) => updateCurrentTab({ paymentMethod: pm })}
              cashTendered={currentTab.cashTendered}
              onCashTenderedChange={(val) => updateCurrentTab({ cashTendered: val })}
              splitPayment={currentTab.splitPayment}
              onSplitPaymentChange={(next) => updateCurrentTab({ splitPayment: next })}
              onOpenVietQrModal={handleStartVietQrPayment}
              onSubmitCheckout={handleCheckoutSubmit}
              customerSearchList={customers}
              isCheckoutDisabled={Boolean(shiftBlockedReason)}
              disabledReason={shiftBlockedReason}
              disabledTooltip={shiftBlockedTooltip}
            />
          )}
        </div>
      </div>
        );
      })()}

      {/* 2b. Bottom Footer Bar (Chế độ bán & Chi nhánh) */}
      <footer className="pos-kv-footer">
        <div className="pos-kv-footer-modes">
          <button
            type="button"
            className={`pos-kv-footer-mode ${!isCatalogModalOpen ? 'active' : ''}`}
            onClick={() => setIsCatalogModalOpen(false)}
          >
            <Zap size={14} />
            <span>Bán nhanh</span>
          </button>
          <button
            type="button"
            className={`pos-kv-footer-mode ${isCatalogModalOpen ? 'active' : ''}`}
            onClick={() => setIsCatalogModalOpen(true)}
          >
            <Clock size={14} />
            <span>Bán thường</span>
          </button>
        </div>

        <div className="pos-kv-footer-right">
          <PosBranchPopover
            branches={availableBranches}
            selectedBranchId={activeBranch.id || availableBranches[0]?.id || ''}
            activeBranchName={activeBranch.name}
            canSwitch={isStoreOwner}
            onSelectBranch={handleSelectBranch}
          />
        </div>
      </footer>

      {/* 3. Các Modals Nghiệp Vụ */}
      <QuickAddProductModal
        isOpen={quickAddProductName !== null}
        initialName={quickAddProductName ?? ''}
        onClose={() => setQuickAddProductName(null)}
        onCreated={(newProd) => {
          setProducts((prev) => [newProd, ...prev.filter((p) => p.id !== newProd.id)]);
          setSearchQuery('');
          handleAddToCart(newProd);
          showToast(`Đã thêm sản phẩm "${newProd.name}" vào đơn hàng!`);
        }}
      />
      {(() => {
        const ctx = unitSelectContext;
        let effectiveBatchContext = ctx?.batchContext;
        let alreadyInCartBaseQty = 0;
        if (ctx) {
          const allProdInCart = currentTab.cart.reduce((sum, item) => {
            if (item.packageId || item.id.startsWith('manual-')) return sum;
            if (item.product.id !== ctx.product.id) return sum;
            return sum + Math.max(0, Number(item.quantity) || 0) * resolveCartItemConversionRate(item);
          }, 0);
          if (ctx.batchContext?.batchId) {
            const sameBatchInCart = currentTab.cart.reduce((sum, item) => {
              if (item.packageId || item.id.startsWith('manual-')) return sum;
              if (item.product.id !== ctx.product.id || item.batchId !== ctx.batchContext?.batchId) return sum;
              return sum + Math.max(0, Number(item.quantity) || 0) * resolveCartItemConversionRate(item);
            }, 0);
            const otherBatchesInCart = Math.max(0, allProdInCart - sameBatchInCart);
            const rawBatchAvail = ctx.batchContext.availableQty ?? ctx.product.quantityOnHand;
            const cappedAvail = Math.min(
              rawBatchAvail,
              Math.max(0, ctx.product.quantityOnHand - otherBatchesInCart)
            );
            effectiveBatchContext = { ...ctx.batchContext, availableQty: cappedAvail };
            alreadyInCartBaseQty = sameBatchInCart;
          } else {
            alreadyInCartBaseQty = allProdInCart;
          }
        }
        return (
          <PosUnitSelectModal
            isOpen={Boolean(ctx)}
            product={ctx?.product ?? null}
            batchContext={effectiveBatchContext}
            alreadyInCartBaseQty={alreadyInCartBaseQty}
            onClose={() => setUnitSelectContext(null)}
            onSelectUnit={(prod, unit) => {
              const bc = ctx?.batchContext;
              setUnitSelectContext(null);
              const added = handleAddToCart(
                prod,
                bc?.batchId,
                bc?.batchCode,
                bc?.expiryDate,
                bc?.discountPercent || 0,
                undefined,
                bc?.availableQty,
                unit
              );
              if (added && bc?.batchCode) {
                const unitClean = unit.unitName.replace(/\s*\([^)]*\)/g, '').trim();
                showToast(
                  `Đã thêm 1 ${unitClean} "${prod.name}" từ lô ${bc.batchCode}${bc.discountPercent ? `, giảm ${bc.discountPercent}%` : ''}`,
                  'success'
                );
              }
            }}
            onSelectMultipleUnits={(prod, selections) => {
              const bc = ctx?.batchContext;
              if (handleAddMultipleUnitsToCart(prod, selections, bc)) {
                setUnitSelectContext(null);
              }
            }}
          />
        );
      })()}

      <AddCustomerModal
        isOpen={isAddCustomerOpen}
        onClose={() => setIsAddCustomerOpen(false)}
        onSave={(newCust) => {
          setCustomers((prev) => [newCust, ...prev.filter((c) => c.id !== newCust.id && c.phone !== newCust.phone)]);
          updateCurrentTab({ customer: newCust });
          showToast(`Đã lưu khách hàng "${newCust.name}" vào CSDL thành công!`);
          posOrderApi.getAllCustomers().then((apiCusts) => {
            if (apiCusts && apiCusts.length > 0) {
              setCustomers(apiCusts);
            }
          }).catch(() => {});
        }}
      />

      <VietQrModal
        isOpen={isVietQrOpen}
        branchId={activeBranch.id}
        orderCode={pendingPaymentOrder?.orderCode || `HD${Math.floor(100000 + Math.random() * 900000)}`}
        amount={pendingPaymentOrder?.qrAmount ?? pendingPaymentOrder?.finalAmount ?? finalAmount}
        expiresAtMs={pendingPaymentOrder?.qrExpiresAtMs}
        onClose={handleDismissVietQrModal}
        onCancelOrder={pendingPaymentOrder ? handleCancelPendingVietQrPayment : undefined}
        onConfirmAndPrint={() => {
          setIsVietQrOpen(false);
          executeCompleteCheckout();
        }}
      />

      
      <BelowCostWarningModal
        isOpen={Boolean(belowCostWarningItem)}
        item={belowCostWarningItem}
        onClose={() => setBelowCostWarningItem(null)}
        onApprove={(itemId) => {
          const updated = currentTab.cart.map((item) =>
            item.id === itemId ? { ...item, isBelowCostApproved: true } : item
          );
          updateCurrentTab({ cart: updated });
          showToast('Quản lý đã phê duyệt thành công xuất đơn dưới giá vốn!', 'success');
        }}
      />

      <PosInventoryLookupModal
        isOpen={isInventoryLookupOpen}
        onClose={() => {
          setIsInventoryLookupOpen(false);
          setInventoryLookupProduct(null);
          setInventoryLookupCartItemId(null);
        }}
        currentBranchId={activeBranch.id}
        currentBranchName={activeBranch.name}
        products={products}
        lockedProduct={inventoryLookupProduct}
        cart={currentTab.cart}
        onSelectBatchToCart={(prod, batchId, batchCode, expDate, discountPercent, packageItem, availableQty) => {
          // Nếu bấm "Chọn lô" trực tiếp từ 1 dòng hàng đang có trong giỏ -> gán/đổi lô ngay cho dòng đó
          if (inventoryLookupCartItemId && !packageItem && batchId) {
            const appliedDiscount = discountPercent && discountPercent > 0 ? discountPercent : 0;
            const proposedCart = currentTab.cart.map((item) => {
              if (item.id !== inventoryLookupCartItemId) return item;
              const nextActualPrice = item.unitPrice * (1 - appliedDiscount / 100);
              return {
                ...item,
                batchId,
                batchCode,
                expiryDate: expDate || item.expiryDate,
                availableQty,
                fefoDiscountPercent: appliedDiscount,
                discountType: 'percent' as const,
                discountPerItem: appliedDiscount,
                actualPrice: nextActualPrice,
                totalAmount: nextActualPrice * item.quantity,
                product: {
                  ...item.product,
                  batchId,
                  batchCode,
                  expiryDate: expDate || item.product.expiryDate,
                },
              };
            });
            const violations = getCartStockViolations(proposedCart);
            if (violations[inventoryLookupCartItemId]) {
              showToast(violations[inventoryLookupCartItemId].message, 'error');
              return;
            }
            updateCurrentTab({ cart: proposedCart });
            setIsInventoryLookupOpen(false);
            setInventoryLookupProduct(null);
            setInventoryLookupCartItemId(null);
            showToast(
              `Đã chọn lô ${batchCode} cho "${prod.name}"${appliedDiscount ? ` (-${appliedDiscount}%)` : ''}`,
              'success'
            );
            return;
          }

          const added = handleAddToCart(prod, batchId, batchCode, expDate, discountPercent, packageItem, availableQty);
          setIsInventoryLookupOpen(false);
          setInventoryLookupProduct(null);
          setInventoryLookupCartItemId(null);
          if (!added) return;
          const appliedDiscount = packageItem
            ? 0
            : (discountPercent && discountPercent > 0 ? discountPercent : (!batchId ? (prod.fefoDiscountPercent || 0) : 0));
          showToast(
            batchCode
              ? `Đã thêm "${prod.name}" từ lô ${batchCode}${appliedDiscount ? `, giảm ${appliedDiscount}%` : ''}`
              : `Đã thêm "${prod.name}" theo FEFO tự động${appliedDiscount ? ` (-${appliedDiscount}%)` : ''}`,
            'success'
          );
        }}
      />

      <PosReceiptModal
        isOpen={isReceiptModalOpen}
        receiptData={receiptData}
        onClose={() => {
          setIsReceiptModalOpen(false);
          // Tự động làm mới giỏ hàng để phục vụ đơn hàng tiếp theo
          updateCurrentTab({
            cart: [],
            customer: null,
            orderDiscountPercent: 0,
            couponCode: '',
            usePoints: false,
            note: '',
            cashTendered: 0,
            paymentMethod: 'cash',
            splitPayment: undefined,
          });
        }}
      />

      {/* 4. Modals Quản lý Ca POS & Phân Quyền (ẩn đối với Chủ cửa hàng / Admin) */}
      {!isStoreOwner && (
        <OpenShiftModal
          isOpen={isOpenShiftModalOpen}
          branchId={activeBranch.id}
          branchName={activeBranch.name}
          canCancel={true}
          onCancel={() => setIsOpenShiftModalOpen(false)}
          onShiftOpened={(newShift) => {
            setCurrentShift(newShift);
            setIsOpenShiftModalOpen(false);
            showToast(`Đã mở ${newShift.shiftName} (${newShift.shiftCode}) thành công!`);
          }}
        />
      )}

      {!isStoreOwner && currentShift && (
        <CashMovementModal
          isOpen={isCashMovementModalOpen}
          shift={currentShift}
          onClose={() => setIsCashMovementModalOpen(false)}
          onMovementAdded={() => {
            showToast('Đã ghi nhận phiếu thu/chi két!');
            checkShiftStatus();
          }}
        />
      )}

      {!isStoreOwner && currentShift && (
        <CloseShiftModal
          isOpen={isCloseShiftModalOpen}
          shift={currentShift}
          onClose={() => {
            setIsCloseShiftModalOpen(false);
            checkShiftStatus();
          }}
          onShiftClosed={(_closed) => {
            setCurrentShift(null);
            setIsCloseShiftModalOpen(false);
            showToast('Đã chốt ca làm việc và kết toán thành công!');
            checkShiftStatus();
          }}
        />
      )}

      {toast && (
        <AdminToast
          toast={toast}
          onClose={() => {
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            setToast(null);
          }}
        />
      )}

      <ConfirmDialog
        isOpen={Boolean(confirmDialog)}
        title={confirmDialog?.title}
        message={confirmDialog?.message || ''}
        confirmLabel={confirmDialog?.confirmLabel}
        variant={confirmDialog?.variant}
        onConfirm={() => confirmDialog?.onConfirm()}
        onCancel={() => setConfirmDialog(null)}
      />
    </div>
  );
};
