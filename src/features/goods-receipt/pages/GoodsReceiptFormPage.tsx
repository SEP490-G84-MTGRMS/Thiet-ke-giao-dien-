import { useState, useEffect, useCallback } from 'react';
import type { FC } from 'react';
import { useNavigate, useParams, useSearchParams, useLocation } from 'react-router-dom';
import {
  PackageCheck,
  ArrowLeft,
  Loader2,
  AlertTriangle,
} from 'lucide-react';
import type {
  GrnItemDetail,
  GrnStatus,
  PaymentMethod,
  PaymentTerm,
  PoLookupOption,
  UserRole,
} from '../types/grn.types';
import { goodsReceiptApi, type BackendGoodsReceiptDto } from '../api/goodsReceiptApi';
import { branchApi } from '../../purchase-order/api/branchApi';
import {
  GrnFormHeaderCard,
  isValidCreditPaymentTerm,
  type GrnBranchOption,
} from '../components/form/GrnFormHeaderCard';
import type { GrnSupplierOption } from '../components/form/GrnSupplierCombobox';
import { GrnProductEntryTable } from '../components/form/GrnProductEntryTable';
import type { GrnBatchOption } from '../components/form/GrnProductBatchPanel';
import { GrnCreateBatchModal } from '../components/form/GrnCreateBatchModal';
import { GrnFormFooter } from '../components/form/GrnFormFooter';
import { GrnMismatchConfirmModal } from '../components/form/GrnMismatchConfirmModal';
import { GrnPrintPreviewModal } from '../components/form/GrnPrintPreviewModal';
import {
  type GrnProductUnitChoice,
  type GrnSelectableProduct,
} from '../components/form/GrnAddProductModal';
import { ProductFormModal } from '../../product/components/ProductFormModal';
import { CategoryModal } from '../../product/components/CategoryModal';
import { productApi } from '../../product/api/productApi';
import { categoryApi } from '../../product/api/categoryApi';
import { batchApi } from '../../batch/api/batchApi';
import type { BatchStatus } from '../../batch/types/batch.types';
import type { Category, ProductItem } from '../../product/types';
import { supplierApi } from '../../supplier/api/supplierApi';
import { CreateSupplierModal } from '../../supplier/components/CreateSupplierModal';
import type { CreateSupplierInput } from '../../supplier/types/supplier.types';
import { AdminToast, type ToastState } from '../../admin/components';
import { useAuthStore } from '../../../stores/useAuthStore';
import {
  formatDeliveryDateGateMessage,
  isDeliveryDateReached,
  toDeliveryDateKey,
} from '../../purchase-order/lib/deliveryDateGate';
import '../../purchase-order/purchase-order.css';

const mapPaymentMethod = (method: PaymentMethod): string => {
  if (method === 'Cash') return 'CASH';
  if (method === 'Bank') return 'BANK';
  return 'AP';
};

const toDateInput = (value?: string | null): string => {
  if (!value) return '';
  const s = String(value);
  return s.length >= 10 ? s.slice(0, 10) : s;
};

const viDateToIso = (viDate?: string | null): string => {
  if (!viDate || viDate === '—') return '';
  const parts = String(viDate).trim().split('/');
  if (parts.length === 3) {
    return `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
  }
  return toDateInput(viDate);
};

const isoToViDate = (iso?: string | null): string => {
  if (!iso) return '—';
  const parts = String(iso).slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
};

const computeBatchStatus = (expiryIso: string): BatchStatus => {
  if (!expiryIso) return 'Normal';
  const diffDays = Math.ceil(
    (new Date(expiryIso).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );
  if (diffDays <= 0) return 'Expired';
  if (diffDays <= 7) return 'Critical';
  if (diffDays <= 15) return 'Warning';
  return 'Normal';
};

/** Tự sinh mã lô: BAT-{SKU}-{YYYYMMDD}[-n] · đổi hàng dùng BAT-EX-… để không trùng lô trả */
const generateBatchCode = (productCode: string, lotIndex = 1, isExchange = false): string => {
  const now = new Date();
  const ymd = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('');
  const sku = (productCode || 'SKU').replace(/\s+/g, '').slice(0, 12).toUpperCase() || 'SKU';
  const base = isExchange ? `BAT-EX-${sku}-${ymd}` : `BAT-${sku}-${ymd}`;
  return lotIndex > 1 ? `${base}-${lotIndex}` : base;
};

const mapDtoToItems = (dto: BackendGoodsReceiptDto): GrnItemDetail[] =>
  (dto.lines ?? []).map((l) => {
    const manageBatch = !!(
      l.hasBatches ||
      l.batchCode ||
      l.manufactureDate ||
      l.expiryDate
    );
    return {
      id: l.id,
      productId: l.productId,
      purchaseOrderDetailId: l.purchaseOrderDetailId,
      productCode: l.productCode,
      productName: l.productName,
      unit: l.unit,
      orderedQty: l.orderedQty,
      receivedQty: l.acceptedQty ?? l.deliveredQty,
      acceptedQty: l.acceptedQty ?? l.deliveredQty,
      rejectedQty: l.rejectedQty ?? 0,
      shortageQty: l.shortageQty,
      differenceQty: l.differenceQty,
      unitPrice: l.unitPrice,
      lineTotal: l.lineAmount,
      batchCode: l.batchCode || (manageBatch ? generateBatchCode(l.productCode) : ''),
      manufactureDate: toDateInput(l.manufactureDate),
      expiryDate: toDateInput(l.expiryDate),
      hasBatches: l.hasBatches,
      manageBatch,
      isSplitLine: false,
      rejectionReason: l.rejectionReason as any,
      rejectionNote: l.rejectionNote,
      note: l.note,
    };
  });

export const GoodsReceiptFormPage: FC<{ defaultRole?: UserRole }> = ({
  defaultRole = 'store_owner',
}) => {
  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();

  const roleParam = searchParams.get('role') as UserRole | null;
  const role: UserRole = roleParam || defaultRole;
  const employeeBranchId = searchParams.get('branch') || '';
  const authUserFullName = useAuthStore((s) => s.user?.fullName);

  const isCreateMode = !id || id === 'create';
  const isConfirmMode = location.pathname.endsWith('/confirm');
  const isEditMode = location.pathname.includes('/edit');
  const [receiptStatus, setReceiptStatus] = useState<string>('');

  const listPath =
    role === 'employee'
      ? `/employee/goods-receipts?branch=${encodeURIComponent(employeeBranchId)}&role=employee`
      : '/store-owner/goods-receipts';

  const [availablePos, setAvailablePos] = useState<PoLookupOption[]>([]);
  const [branches, setBranches] = useState<GrnBranchOption[]>([]);
  const [suppliers, setSuppliers] = useState<GrnSupplierOption[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [catalogProducts, setCatalogProducts] = useState<GrnSelectableProduct[]>([]);
  const [productBatches, setProductBatches] = useState<GrnBatchOption[]>([]);
  const [isCreateSupplierOpen, setIsCreateSupplierOpen] = useState(false);
  const [isCreateProductOpen, setIsCreateProductOpen] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [createBatchTarget, setCreateBatchTarget] = useState<{
    itemId: string;
    productId: string;
    productCode: string;
    productName: string;
  } | null>(null);
  const [selectedPoId, setSelectedPoId] = useState<string>('');
  const [supplierId, setSupplierId] = useState<string>('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  /** Khóa khi lưu, khi xem chi tiết (:id mà không phải confirm/edit), hoặc khi phiếu đã COMPLETED/CANCELLED */
  const isReadOnly =
    isSaving ||
    (!isCreateMode && !isConfirmMode && !isEditMode) ||
    (!isCreateMode && !!receiptStatus && receiptStatus !== 'DRAFT');

  const [grnNo, setGrnNo] = useState<string>('(Tự sinh khi lưu)');
  const [branchId, setBranchId] = useState<string>(employeeBranchId || '');
  const [poReference, setPoReference] = useState<string>(
    () => searchParams.get('poCode') || searchParams.get('po') || ''
  );
  const [supplierName, setSupplierName] = useState('');
  const [supplierCode, setSupplierCode] = useState('');
  const [receiptTime, setReceiptTime] = useState<string>(() => {
    const now = new Date();
    const d = String(now.getDate()).padStart(2, '0');
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const y = now.getFullYear();
    const hh = String(now.getHours()).padStart(2, '0');
    const mm = String(now.getMinutes()).padStart(2, '0');
    return `${y}-${m}-${d}T${hh}:${mm}`;
  });
  const [invoiceNo, setInvoiceNo] = useState('');
  const [createdBy, setCreatedBy] = useState<string>(
    () => authUserFullName?.trim() || (role === 'employee' ? 'Nhân viên kho' : 'Chủ cửa hàng')
  );
  const [paymentTerm, setPaymentTerm] = useState<PaymentTerm>('30');
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Cash');
  const [notes, setNotes] = useState('');
  const [poDeliveryDate, setPoDeliveryDate] = useState<string | null>(null);
  const [items, setItems] = useState<GrnItemDetail[]>([]);
  // GRN không nhập CK/VAT lúc nhận — luôn 0; BE còn field nên vẫn gửi 0.
  const discountAmount = 0;
  const vatPercent = 0;

  const [isMismatchModalOpen, setIsMismatchModalOpen] = useState(false);
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [toast, setToast] = useState<ToastState | null>(null);

  const showToast = (message: string, type: ToastState['type'] = 'success') => {
    setToast({ id: Date.now().toString(), message, type });
    setTimeout(() => setToast(null), 3500);
  };

  const loadExisting = useCallback(async () => {
    if (!id || id === 'create') return;
    setIsLoading(true);
    try {
      const dto = await goodsReceiptApi.getGoodsReceiptById(id);
      if (!dto) {
        showToast('Không tìm thấy phiếu nhập kho.', 'error');
        navigate(listPath);
        return;
      }
      setReceiptStatus(dto.status || '');
      setGrnNo(dto.code);
      setBranchId(dto.branchId);
      setPoReference(dto.purchaseOrderCode || '');
      setSelectedPoId(dto.purchaseOrderId || '');
      setSupplierId(dto.supplierId);
      setSupplierName(dto.supplierName);
      setSupplierCode(dto.supplierCode);
      setInvoiceNo(dto.invoiceNo || '');
      setNotes(dto.note || '');
      if (dto.receivedAtUtc) {
        const d = new Date(dto.receivedAtUtc);
        const day = String(d.getDate()).padStart(2, '0');
        const month = String(d.getMonth() + 1).padStart(2, '0');
        const year = d.getFullYear();
        const hh = String(d.getHours()).padStart(2, '0');
        const mm = String(d.getMinutes()).padStart(2, '0');
        setReceiptTime(`${year}-${month}-${day}T${hh}:${mm}`);
      }
      if (dto.receiverName || dto.confirmedByName) {
        setCreatedBy((dto.receiverName || dto.confirmedByName || '').trim() || '—');
      } else if (authUserFullName?.trim()) {
        setCreatedBy(authUserFullName.trim());
      } else {
        setCreatedBy('—');
      }
      if (dto.paymentMethod) {
        setPaymentMethod(dto.paymentMethod as PaymentMethod);
      }
      setItems(mapDtoToItems(dto));
      if (dto.status && dto.status !== 'DRAFT' && (isConfirmMode || isEditMode)) {
        showToast('Phiếu này không còn ở trạng thái nháp — chuyển sang xem chi tiết.', 'info');
        navigate(
          role === 'employee'
            ? `/employee/goods-receipts/${id}?branch=${encodeURIComponent(employeeBranchId)}&role=employee`
            : `/store-owner/goods-receipts/${id}`
        );
      }
    } catch (err: any) {
      showToast(err.message || 'Không thể tải phiếu nhập kho.', 'error');
    } finally {
      setIsLoading(false);
    }
  }, [id, listPath, navigate, isConfirmMode, isEditMode, role, employeeBranchId]);

  const loadPoLookup = useCallback(async () => {
    if (!isCreateMode) return;

    const paramPoCode = searchParams.get('poCode');
    const paramPoIdRaw = searchParams.get('po');
    // Chỉ nhận GUID đầy đủ — tránh JSON.stringify(order) / id cắt cụt từ link cũ
    const paramPoId =
      paramPoIdRaw &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(paramPoIdRaw)
        ? paramPoIdRaw
        : null;

    // Gắn mã PO từ URL ngay — tránh select trống trong lúc chờ API / khi PO chưa có trong lookup
    if (paramPoCode) {
      setPoReference(paramPoCode);
    }

    try {
      const branchFilter = role === 'employee' && employeeBranchId ? employeeBranchId : undefined;
      const pos = await goodsReceiptApi.getPoLookup(branchFilter);

      const matched = pos.find(
        (p) =>
          (paramPoId && p.id.toLowerCase() === paramPoId.toLowerCase()) ||
          (paramPoCode != null && paramPoCode !== '' && p.poCode === paramPoCode)
      );

      if (matched) {
        setAvailablePos(pos);
        setPoReference(matched.poCode);
        setSelectedPoId(matched.id);
        setPoDeliveryDate(toDeliveryDateKey(matched.expectedDeliveryDate));
        return;
      }

      // PO deep-link chưa nằm trong lookup → vẫn hiện mã trên select + load chi tiết theo id
      if (paramPoId) {
        const stubPos =
          paramPoCode && !pos.some((p) => p.poCode === paramPoCode)
            ? [
                {
                  id: paramPoId,
                  poCode: paramPoCode,
                  branchId: '',
                  branchName: '',
                  supplierId: '',
                  supplierName: '',
                  supplierCode: '',
                  orderDate: '',
                  expectedDeliveryDate: '',
                  items: [],
                } as PoLookupOption,
                ...pos,
              ]
            : pos;
        setAvailablePos(stubPos);
        if (paramPoCode) setPoReference(paramPoCode);
        setSelectedPoId(paramPoId);
        return;
      }

      setAvailablePos(pos);
      if (paramPoCode) {
        setPoReference(paramPoCode);
        showToast(
          `Không tìm thấy đơn mua hàng ${paramPoCode} đủ điều kiện nhập kho (đã có phiếu nháp/hoàn tất hoặc trạng thái chưa cho phép).`,
          'error'
        );
      }
    } catch (err: any) {
      showToast(err.message || 'Không thể tải danh sách đơn mua hàng.', 'error');
    }
  }, [isCreateMode, role, employeeBranchId, searchParams]);

  useEffect(() => {
    const loadBranches = async () => {
      try {
        const res = await branchApi.getBranches({ status: 'active', pageIndex: 1, pageSize: 100 });
        const options = (res.items ?? []).map((b) => ({
          id: b.id,
          label: `${b.code || ''} — ${b.name}`.trim(),
        }));
        setBranches(options);
        if (!branchId && options[0] && role !== 'employee') {
          setBranchId(options[0].id);
        }
      } catch (err: any) {
        showToast(err.message || 'Không thể tải danh sách chi nhánh.', 'error');
      }
    };
    const loadSuppliersAndCategories = async () => {
      try {
        const [supRes, catList, prodRes, batchRes] = await Promise.all([
          supplierApi.getSuppliers({ status: 'Active', pageIndex: 1, pageSize: 100 }),
          categoryApi.getCategories(),
          productApi.getProductsPaged({ pageIndex: 1, pageSize: 200 }),
          batchApi.getBatches({
            keyword: '',
            productName: '',
            sku: '',
            batchCode: '',
            supplierName: '',
            branchId: 'ALL',
            status: 'ALL',
            pageIndex: 1,
            pageSize: 500,
          }),
        ]);
        setSuppliers(
          (supRes.items ?? []).map((s) => ({
            id: s.id,
            code: s.code,
            name: s.name,
            phone: s.phone,
          }))
        );
        setCategories(
          (catList ?? []).map((c) => ({
            id: c.id,
            code: c.code || '',
            name: c.name,
            description: c.description || undefined,
            productCount: c.productCount ?? 0,
          }))
        );
        setCatalogProducts(prodRes.items ?? []);
        setProductBatches(
          (batchRes.items ?? []).map((b) => ({
            id: b.id,
            productId: b.productId,
            batchCode: b.batchCode,
            mfgDateDisplay: b.mfgDate,
            expiryDateDisplay: b.expiryDate,
            manufactureDate: viDateToIso(b.mfgDate),
            expiryDate: b.rawExpiryDate || viDateToIso(b.expiryDate),
            qtyCurrent: b.qtyCurrent,
            unit: b.stockUnit || b.unit,
            status: b.status,
          }))
        );
      } catch {
        // non-blocking
      }
    };
    void loadBranches();
    void loadSuppliersAndCategories();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    void loadExisting();
  }, [loadExisting]);

  useEffect(() => {
    void loadPoLookup();
  }, [loadPoLookup]);

  useEffect(() => {
    // Phiếu đã tồn tại: không reload từ PO (sẽ lỗi PO_HAS_ACTIVE_RECEIPT)
    if (!selectedPoId || !isCreateMode) return;
    let cancelled = false;

    const loadDetails = async () => {
      try {
        const details = await goodsReceiptApi.getPoReceiptDetails(selectedPoId);
        if (!details || cancelled) return;

        // Deep-link ?po=&poCode= : luôn gắn mã PO gốc (kể cả khi PO chưa nằm trong po-lookup)
        if (details.code) {
          setPoReference(details.code);
          setAvailablePos((prev) => {
            if (prev.some((p) => p.id === details.id || p.poCode === details.code)) return prev;
            return [
              {
                id: details.id,
                poCode: details.code,
                branchId: details.branchId,
                branchName: details.branchName || details.branchCode || '',
                supplierId: details.supplierId,
                supplierName: details.supplierName,
                supplierCode: details.supplierCode,
                orderDate: '',
                expectedDeliveryDate: '',
                items: [],
              },
              ...prev,
            ];
          });
        }

        const deliveryKey = toDeliveryDateKey(details.deliveryDate);
        setPoDeliveryDate(deliveryKey);
        if (!isDeliveryDateReached(deliveryKey)) {
          showToast(formatDeliveryDateGateMessage(deliveryKey), 'warning');
          navigate(listPath);
          return;
        }

        setSupplierId(details.supplierId);
        setSupplierName(details.supplierName);
        setSupplierCode(details.supplierCode);
        // Chi nhánh nhận lấy từ PO; employee chỉ override khi URL có ?branch=
        setBranchId(
          role === 'employee' && employeeBranchId ? employeeBranchId : details.branchId
        );
        const isExchangePo =
          String(details.sourceType || '').toUpperCase() === 'SUPPLIER_RETURN';
        setItems(
          details.items.map((it, idx) => {
            const manageBatch = !!it.hasBatches;
            return {
              id: it.purchaseOrderDetailId,
              productId: it.productId,
              purchaseOrderDetailId: it.purchaseOrderDetailId,
              productCode: it.productCode,
              productName: it.productName,
              unit: it.unit,
              hasBatches: it.hasBatches,
              manageBatch,
              isSplitLine: false,
              orderedQty: it.orderedQty,
              receivedQty: it.orderedQty,
              acceptedQty: it.orderedQty,
              rejectedQty: 0,
              shortageQty: 0,
              differenceQty: 0,
              unitPrice: it.unitPrice,
              lineTotal: it.orderedQty * it.unitPrice,
              // Đổi hàng: luôn BAT-EX-… — không dùng BAT-SKU-ngày trùng lô hàng trả cận hạn
              batchCode: manageBatch
                ? generateBatchCode(it.productCode, idx + 1, isExchangePo)
                : '',
              manufactureDate: '',
              expiryDate: '',
            };
          })
        );
      } catch (err: any) {
        showToast(err.response?.data?.message || err.message || 'Không thể tải chi tiết đơn mua hàng.', 'error');
      }
    };

    void loadDetails();
    return () => {
      cancelled = true;
    };
  }, [selectedPoId, isCreateMode, role, employeeBranchId, listPath, navigate]);

  const handleItemChange = (itemId: string, field: keyof GrnItemDetail, value: any) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const updated = { ...it, [field]: value };
        if (field === 'receivedQty') {
          const received = Number(value) || 0;
          updated.orderedQty = received;
          updated.receivedQty = received;
          updated.acceptedQty = received;
          updated.rejectedQty = 0;
          updated.shortageQty = 0;
          updated.differenceQty = 0;
          updated.lineTotal = received * updated.unitPrice;
        }
        if (field === 'unitPrice') {
          const nextPrice = Math.max(0, Number(value) || 0);
          updated.unitPrice = nextPrice;
          updated.lineTotal = (updated.receivedQty || 0) * nextPrice;
        }
        if (field === 'manageBatch') {
          if (value) {
            if (!updated.batchCode?.trim()) {
              const lotIndex =
                prev.filter(
                  (x) =>
                    String(x.purchaseOrderDetailId || x.productId) ===
                      String(updated.purchaseOrderDetailId || updated.productId) &&
                    !!x.manageBatch
                ).length + 1;
              updated.batchCode = generateBatchCode(updated.productCode, lotIndex);
            }
          } else {
            updated.batchCode = '';
            updated.manufactureDate = '';
            updated.expiryDate = '';
          }
        }
        // Ngày SX không được lớn hơn ngày hiện tại (không chọn ngày tương lai); HSD không được trước ngày SX
        if (field === 'manufactureDate') {
          const mfg = String(value || '');
          const todayVn = new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
          if (mfg && mfg > todayVn) {
            showToast('Ngày sản xuất không được chọn ngày trong tương lai (chỉ chọn hôm nay trở về trước).', 'error');
            return it;
          }
          if (mfg && updated.expiryDate && updated.expiryDate < mfg) {
            updated.expiryDate = '';
          }
        }
        if (field === 'expiryDate') {
          const exp = String(value || '');
          const mfg = updated.manufactureDate || '';
          if (exp && mfg && exp < mfg) {
            return it;
          }
        }
        return updated;
      })
    );
  };

  const handleAddProduct = (
    prod: GrnSelectableProduct,
    selectedUnit?: GrnProductUnitChoice
  ) => {
    const unitName = (selectedUnit?.unitName || prod.baseUnit || 'Cái').trim() || 'Cái';
    const unitPrice = selectedUnit
      ? selectedUnit.costPrice
      : Math.round(Number(prod.costPrice ?? prod.sellingPrice ?? 0));

    let blockedByBatches = false;

    setItems((prev) => {
      const existingIdx = prev.findIndex(
        (it) =>
          it.productId === prod.id &&
          it.unit.trim().toLowerCase() === unitName.toLowerCase() &&
          !it.purchaseOrderDetailId
      );
      if (existingIdx >= 0) {
        const next = [...prev];
        const cur = next[existingIdx];
        if (cur.batches && cur.batches.length > 0) {
          blockedByBatches = true;
          return prev;
        }
        const nextQty = (cur.receivedQty || 0) + 1;
        next[existingIdx] = {
          ...cur,
          orderedQty: nextQty,
          receivedQty: nextQty,
          acceptedQty: nextQty,
          lineTotal: nextQty * cur.unitPrice,
        };
        return next;
      }

      const newRow: GrnItemDetail = {
        id: `grn-manual-${prod.id}-${unitName}-${Date.now()}`,
        productId: prod.id,
        productCode: prod.productCode || '',
        productName: prod.name || '',
        unit: unitName,
        orderedQty: 1,
        receivedQty: 1,
        acceptedQty: 1,
        differenceQty: 0,
        unitPrice,
        lineTotal: unitPrice,
        hasBatches: false,
        manageBatch: false,
        batchCode: '',
        manufactureDate: '',
        expiryDate: '',
      };
      return [...prev, newRow];
    });

    if (blockedByBatches) {
      showToast(
        `"${prod.name} (${unitName})" đã có lô hàng — vui lòng điều chỉnh số lượng trực tiếp trên từng lô.`,
        'info'
      );
    } else {
      showToast(`Đã thêm "${prod.name} (${unitName})" vào danh sách nhập hàng.`, 'success');
    }
  };

  const handleChangeItemUnit = (itemId: string, nextUnit: GrnProductUnitChoice) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const qty = it.receivedQty || 0;
        return {
          ...it,
          unit: nextUnit.unitName,
          unitPrice: nextUnit.costPrice,
          lineTotal: qty * nextUnit.costPrice,
        };
      })
    );
  };

  const handleToggleBatch = (
    itemId: string,
    batch: { batchCode: string; manufactureDate: string; expiryDate: string }
  ) => {
    let added = true;
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current =
          it.batches && it.batches.length > 0
            ? it.batches
            : it.manageBatch && it.batchCode?.trim()
              ? [
                  {
                    id: `${it.id}-b0`,
                    batchCode: it.batchCode,
                    manufactureDate: it.manufactureDate,
                    expiryDate: it.expiryDate || '',
                    acceptedQty: Math.max(1, it.receivedQty || 1),
                  },
                ]
              : [];
        const exists = current.some(
          (b) => b.batchCode.trim().toLowerCase() === batch.batchCode.trim().toLowerCase()
        );
        const nextBatches = exists
          ? current.filter(
              (b) => b.batchCode.trim().toLowerCase() !== batch.batchCode.trim().toLowerCase()
            )
          : [
              ...current,
              {
                id: `b-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                batchCode: batch.batchCode,
                manufactureDate: batch.manufactureDate,
                expiryDate: batch.expiryDate,
                acceptedQty: current.length === 0 ? Math.max(1, it.receivedQty || 1) : 1,
              },
            ];
        added = !exists;
        const first = nextBatches[0];
        const nextTotalQty =
          nextBatches.length > 0
            ? nextBatches.reduce((sum, b) => sum + Math.max(1, Number(b.acceptedQty) || 1), 0)
            : it.receivedQty;
        return {
          ...it,
          batches: nextBatches,
          hasBatches: nextBatches.length > 0,
          manageBatch: nextBatches.length > 0,
          batchCode: first?.batchCode || '',
          manufactureDate: first?.manufactureDate || '',
          expiryDate: first?.expiryDate || '',
          orderedQty: nextTotalQty,
          receivedQty: nextTotalQty,
          acceptedQty: nextTotalQty,
          lineTotal: nextTotalQty * it.unitPrice,
        };
      })
    );
    showToast(
      added
        ? `Đã thêm lô ${batch.batchCode} cho sản phẩm.`
        : `Đã bỏ chọn lô ${batch.batchCode}.`,
      'success'
    );
  };

  const handleUpdateBatchQty = (itemId: string, batchCode: string, qty: number) => {
    const safeQty = Math.max(1, Math.floor(qty) || 1);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current =
          it.batches && it.batches.length > 0
            ? it.batches
            : it.manageBatch && it.batchCode?.trim()
              ? [
                  {
                    id: `${it.id}-b0`,
                    batchCode: it.batchCode,
                    manufactureDate: it.manufactureDate,
                    expiryDate: it.expiryDate || '',
                    acceptedQty: Math.max(1, it.receivedQty || 1),
                  },
                ]
              : [];
        const nextBatches = current.map((b) =>
          b.batchCode.trim().toLowerCase() === batchCode.trim().toLowerCase()
            ? { ...b, acceptedQty: safeQty }
            : b
        );
        const totalQty = nextBatches.reduce(
          (sum, b) => sum + Math.max(1, Number(b.acceptedQty) || 1),
          0
        );
        return {
          ...it,
          batches: nextBatches,
          orderedQty: totalQty,
          receivedQty: totalQty,
          acceptedQty: totalQty,
          lineTotal: totalQty * it.unitPrice,
        };
      })
    );
  };

  const handleRemoveBatch = (itemId: string, batchCode: string) => {
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current =
          it.batches && it.batches.length > 0
            ? it.batches
            : it.manageBatch && it.batchCode?.trim()
              ? [
                  {
                    id: `${it.id}-b0`,
                    batchCode: it.batchCode,
                    manufactureDate: it.manufactureDate,
                    expiryDate: it.expiryDate || '',
                    acceptedQty: Math.max(1, it.receivedQty || 1),
                  },
                ]
              : [];
        const nextBatches = current.filter(
          (b) => b.batchCode.trim().toLowerCase() !== batchCode.trim().toLowerCase()
        );
        const first = nextBatches[0];
        const nextTotalQty =
          nextBatches.length > 0
            ? nextBatches.reduce((sum, b) => sum + Math.max(1, Number(b.acceptedQty) || 1), 0)
            : it.receivedQty;
        return {
          ...it,
          batches: nextBatches,
          hasBatches: nextBatches.length > 0,
          manageBatch: nextBatches.length > 0,
          batchCode: first?.batchCode || '',
          manufactureDate: first?.manufactureDate || '',
          expiryDate: first?.expiryDate || '',
          orderedQty: nextTotalQty,
          receivedQty: nextTotalQty,
          acceptedQty: nextTotalQty,
          lineTotal: nextTotalQty * it.unitPrice,
        };
      })
    );
  };

  const handleCreateBatchForProduct = (batch: {
    batchCode: string;
    manufactureDate: string;
    expiryDate: string;
  }) => {
    if (!createBatchTarget) return;
    const { itemId, productId } = createBatchTarget;
    const targetItem = items.find((it) => it.id === itemId);
    const newOption: GrnBatchOption = {
      id: `new-batch-${Date.now()}`,
      productId,
      batchCode: batch.batchCode,
      mfgDateDisplay: isoToViDate(batch.manufactureDate),
      expiryDateDisplay: isoToViDate(batch.expiryDate),
      manufactureDate: batch.manufactureDate,
      expiryDate: batch.expiryDate,
      qtyCurrent: 0,
      unit: targetItem?.unit || 'Cái',
      status: computeBatchStatus(batch.expiryDate),
    };
    setProductBatches((prev) => [newOption, ...prev]);
    setItems((prev) =>
      prev.map((it) => {
        if (it.id !== itemId) return it;
        const current =
          it.batches && it.batches.length > 0
            ? it.batches
            : it.manageBatch && it.batchCode?.trim()
              ? [
                  {
                    id: `${it.id}-b0`,
                    batchCode: it.batchCode,
                    manufactureDate: it.manufactureDate,
                    expiryDate: it.expiryDate || '',
                    acceptedQty: Math.max(1, it.receivedQty || 1),
                  },
                ]
              : [];
        const nextBatches = [
          ...current,
          {
            id: `b-${Date.now()}`,
            batchCode: batch.batchCode,
            manufactureDate: batch.manufactureDate,
            expiryDate: batch.expiryDate,
            acceptedQty: current.length === 0 ? Math.max(1, it.receivedQty || 1) : 1,
          },
        ];
        const first = nextBatches[0];
        const totalQty = nextBatches.reduce(
          (sum, b) => sum + Math.max(1, Number(b.acceptedQty) || 1),
          0
        );
        return {
          ...it,
          batches: nextBatches,
          hasBatches: true,
          manageBatch: true,
          batchCode: first.batchCode,
          manufactureDate: first.manufactureDate,
          expiryDate: first.expiryDate,
          orderedQty: totalQty,
          receivedQty: totalQty,
          acceptedQty: totalQty,
          lineTotal: totalQty * it.unitPrice,
        };
      })
    );
    setCreateBatchTarget(null);
    showToast(`Đã tạo và thêm lô mới ${batch.batchCode}.`, 'success');
  };

  const handleRemoveRow = (itemId: string) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === itemId);
      if (!target) return prev;
      if (!target.purchaseOrderDetailId) {
        return prev.filter((it) => it.id !== itemId);
      }
      const key = String(target.purchaseOrderDetailId || target.productId || target.productCode);
      const siblings = prev.filter(
        (it) => String(it.purchaseOrderDetailId || it.productId || it.productCode) === key
      );
      if (siblings.length <= 1) {
        showToast('Không thể xóa dòng gốc từ đơn mua hàng. Chỉ xóa được dòng tách lô.', 'error');
        return prev;
      }
      return prev.filter((it) => it.id !== itemId);
    });
  };

  const handlePoChange = (poCode: string) => {
    setPoReference(poCode);
    const matched = availablePos.find((p) => p.poCode === poCode);
    setSelectedPoId(matched?.id || '');
    if (!matched) {
      setItems([]);
      setSupplierId('');
      setSupplierName('');
      setSupplierCode('');
    }
  };

  const handleCreateSupplier = async (input: CreateSupplierInput) => {
    const created = await supplierApi.createSupplier(input);
    const opt: GrnSupplierOption = {
      id: created.id,
      code: created.code,
      name: created.name,
      phone: created.phone,
    };
    setSuppliers((prev) => [opt, ...prev.filter((s) => s.id !== opt.id)]);
    setSupplierId(opt.id);
    setSupplierName(opt.name);
    setSupplierCode(opt.code);
    setIsCreateSupplierOpen(false);
    showToast(`Đã thêm và chọn nhà cung cấp "${opt.name}".`, 'success');
  };

  const handleCreateCategory = async (name: string) => {
    const created = await categoryApi.createCategory({ name });
    setCategories((prev) => [
      ...prev,
      {
        id: created.id,
        code: created.code || '',
        name: created.name,
        description: created.description || undefined,
        productCount: created.productCount ?? 0,
      },
    ]);
    setIsCategoryModalOpen(false);
    showToast(`Đã tạo nhóm hàng "${created.name}".`, 'success');
  };

  const handleCreateMasterProduct = async (
    data: Partial<ProductItem>,
    saveAndAddNew?: boolean
  ) => {
    const created = await productApi.createProduct({
      name: data.productName!,
      categoryId: data.categoryId!,
      sellingPrice: data.sellingPrice || 0,
      productCode: data.productCode?.trim() || undefined,
      barcode: data.barcode?.trim() || undefined,
      baseUnit: data.baseUnit?.trim() || 'Cái',
      costPrice: data.costPrice,
      vatRate: data.vatRate ?? 0,
      imageUrl: data.imageUrl,
      imageUrls: data.imageUrls || (data.imageUrl ? [data.imageUrl] : []),
      description: data.description,
      internalNote: data.internalNote,
      isFavorite: data.isFavorite ?? false,
      status: data.status || 'Active',
      hasBatches: data.hasBatches ?? false,
      nearExpiryThresholdDays: data.nearExpiryThresholdDays ?? null,
      allowRepack: data.allowRepack ?? false,
      processedSellingPricePerKg: data.processedSellingPricePerKg ?? null,
      eligibleForVatReduction: data.eligibleForVatReduction ?? false,
      taxCategory: data.taxCategory ?? 'STANDARD_1PCT',
      sellRawByWeight: data.sellRawByWeight ?? true,
      isBaseUnitPurchaseUnit: data.isBaseUnitPurchaseUnit ?? true,
    });

    for (const unit of data.uomConversions || []) {
      await productApi.createProductUnit(created.id, {
        unitName: unit.unitName,
        conversionRate: unit.conversionRate,
        price: unit.price,
        barcode: unit.barcode || undefined,
        isPurchaseUnit: Boolean(unit.isPurchaseUnit),
      });
    }

    const createdSelectable: GrnSelectableProduct = {
      id: created.id,
      productCode: created.productCode,
      name: created.name,
      barcode: created.barcode,
      baseUnit: created.baseUnit,
      costPrice: created.costPrice,
      sellingPrice: created.sellingPrice,
      unitPrices: (data.uomConversions || []).map((u) => ({
        id: u.id,
        unitName: u.unitName,
        conversionRate: u.conversionRate,
        price: u.price,
        barcode: u.barcode,
        isBaseUnit: false,
      })),
    };
    setCatalogProducts((prev) => [createdSelectable, ...prev.filter((p) => p.id !== created.id)]);
    handleAddProduct(createdSelectable);

    if (!saveAndAddNew) {
      setIsCreateProductOpen(false);
    }
  };

  const validateForm = (): boolean => {
    if (!branchId) {
      showToast('Thiếu chi nhánh nhận hàng.', 'error');
      return false;
    }
    if (receiptTime) {
      const selectedTime = new Date(receiptTime);
      if (!Number.isNaN(selectedTime.getTime()) && selectedTime.getTime() > Date.now() + 60_000) {
        showToast('Ngày / giờ nhập không được ở trong tương lai!', 'error');
        return false;
      }
    }
    if (paymentMethod === 'Credit' && !isValidCreditPaymentTerm(paymentTerm)) {
      showToast('Hạn thanh toán phải là số nguyên lớn hơn 1 ngày!', 'error');
      return false;
    }
    if (items.length === 0) {
      showToast('Danh sách hàng nhập không được để trống!', 'error');
      return false;
    }
    if (selectedPoId && poDeliveryDate && !isDeliveryDateReached(poDeliveryDate)) {
      showToast(formatDeliveryDateGateMessage(poDeliveryDate), 'warning');
      return false;
    }

    const groups = new Map<string, typeof items>();
    for (const it of items) {
      const key = String(it.purchaseOrderDetailId || it.productId || it.productCode);
      const list = groups.get(key) || [];
      list.push(it);
      groups.set(key, list);
    }

    for (const [, rows] of groups) {
      if (!rows[0].purchaseOrderDetailId) continue;
      const ordered = rows[0].orderedQty;
      const sumReceived = rows.reduce((s, r) => s + (r.receivedQty || 0), 0);
      if (sumReceived > ordered) {
        showToast(
          `${rows[0].productCode}: tổng thực nhận các lô (${sumReceived}) vượt SL đặt (${ordered}).`,
          'error'
        );
        return false;
      }
      if (sumReceived < ordered) {
        const hasReason = rows.some((r) => !!r.rejectionReason);
        if (!hasReason) {
          showToast(
            `${rows[0].productCode}: thực nhận (${sumReceived}) < SL đặt (${ordered}) — bắt buộc chọn lý do từ chối/thiếu.`,
            'error'
          );
          return false;
        }
      }
    }

    for (const it of items) {
      const isBatch = Boolean(it.hasBatches ?? it.manageBatch);
      if (isBatch && (it.receivedQty || 0) > 0) {
        if (!it.expiryDate?.trim()) {
          showToast(`${it.productCode}: đang quản lý theo lô — bắt buộc Hạn sử dụng.`, 'error');
          return false;
        }
      }
    }

    return true;
  };

  const buildCreateCommand = (autoComplete: boolean) => ({
    purchaseOrderId: selectedPoId,
    supplierId,
    branchId,
    invoiceNo: invoiceNo || undefined,
    discountAmount,
    vatPercent,
    paymentMethod: mapPaymentMethod(paymentMethod),
    note: notes || undefined,
    autoComplete,
    lines: items.map((it) => {
      const delivered = it.receivedQty || 0;
      const key = String(it.purchaseOrderDetailId || it.productId || it.productCode);
      const siblings = items.filter(
        (x) => String(x.purchaseOrderDetailId || x.productId || x.productCode) === key
      );
      const ordered = siblings[0]?.orderedQty ?? it.orderedQty;
      const sumReceived = siblings.reduce((s, r) => s + (r.receivedQty || 0), 0);
      const isShort = sumReceived < ordered;
      const isFirstInGroup = siblings[0]?.id === it.id;
      const rejected = isFirstInGroup && isShort ? ordered - sumReceived : 0;
      const groupReason =
        siblings.find((r) => r.rejectionReason)?.rejectionReason || it.rejectionReason;
      const isBatch = Boolean(it.hasBatches ?? it.manageBatch);
      return {
        productId: it.productId,
        purchaseOrderDetailId: it.purchaseOrderDetailId,
        orderedQty: it.orderedQty,
        deliveredQty: delivered + rejected,
        acceptedQty: delivered,
        rejectedQty: rejected,
        unitPrice: it.unitPrice,
        manageBatch: isBatch,
        batchCode: isBatch ? it.batchCode || undefined : undefined,
        manufactureDate: isBatch ? it.manufactureDate || undefined : undefined,
        expiryDate: isBatch ? it.expiryDate || undefined : undefined,
        rejectionReason: isShort ? groupReason || 'SHORT_DELIVERY' : undefined,
        rejectionNote: it.rejectionNote,
        note: it.note,
      };
    }),
  });

  const submitReceipt = async (autoComplete: boolean, redirectToReturn = false) => {
    if (!validateForm()) return;
    setIsSaving(true);
    try {
      const command = buildCreateCommand(false);
      let saved: BackendGoodsReceiptDto;

      if (!isCreateMode && id && receiptStatus === 'DRAFT') {
        saved = await goodsReceiptApi.updateDraftGoodsReceipt(id, command);
        if (autoComplete) {
          saved = await goodsReceiptApi.completeGoodsReceipt(saved.id, notes);
        }
      } else {
        saved = await goodsReceiptApi.createGoodsReceipt(buildCreateCommand(autoComplete));
      }

      const hasAutoReturn = autoComplete && !!saved.createdReturnCode;
      showToast(
        autoComplete
          ? hasAutoReturn
            ? `Hoàn tất nhập kho ${saved.code} & Đã lập Phiếu trả hàng ${saved.createdReturnCode} (Từ chối nhận hàng — Tài xế chở về ngay)!`
            : `Hoàn tất nhập kho ${saved.code}. Tồn kho đã được cập nhật.`
          : `Đã lưu nháp phiếu ${saved.code}.`,
        'success'
      );
      setTimeout(() => {
        if (redirectToReturn && saved.createdReturnId) {
          navigate(`/store-owner/supplier-returns/${saved.createdReturnId}`);
        } else if (redirectToReturn) {
          navigate('/store-owner/supplier-returns');
        } else {
          navigate(listPath);
        }
      }, 950);
    } catch (err: any) {
      showToast(err.response?.data?.message || err.message || 'Lưu phiếu nhập kho thất bại.', 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDraft = () => {
    void submitReceipt(false);
  };

  const executeCompleteReceipt = (_forcedStatus?: GrnStatus, redirectToReturn = false) => {
    void submitReceipt(true, redirectToReturn);
  };

  const hasGroupMismatch = () => {
    const groups = new Map<string, { ordered: number; accepted: number }>();
    for (const it of items) {
      const key = String(it.purchaseOrderDetailId || it.productId || it.productCode);
      const cur = groups.get(key) || { ordered: it.orderedQty, accepted: 0 };
      cur.accepted += (it.acceptedQty ?? it.receivedQty) || 0;
      groups.set(key, cur);
    }
    return [...groups.values()].some((g) => g.accepted !== g.ordered);
  };

  const handleComplete = () => {
    if (!validateForm()) return;
    if (hasGroupMismatch()) {
      setIsMismatchModalOpen(true);
      return;
    }
    executeCompleteReceipt('CONFIRMED');
  };

  const handleCompleteAndPrint = () => {
    if (!validateForm()) return;
    if (hasGroupMismatch()) {
      setIsMismatchModalOpen(true);
      return;
    }
    setIsPrintModalOpen(true);
  };

  if (isLoading) {
    return (
      <div style={{ padding: 48, display: 'flex', justifyContent: 'center', gap: 8, color: '#64748b' }}>
        <Loader2 size={18} className="animate-spin" />
        Đang tải phiếu nhập kho...
    </div>
    );
  }

  return (
    <div
      style={{
        padding: '8px 12px 10px',
        backgroundColor: '#ffffff',
        height: 'calc(100vh - 60px)',
        maxHeight: 'calc(100vh - 60px)',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: 8,
        overflow: 'hidden',
      }}
    >
      <AdminToast toast={toast} onClose={() => setToast(null)} />

      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
        <button
          type="button"
          onClick={() => navigate(listPath)}
          style={{
            width: 34,
            height: 34,
            borderRadius: 8,
            border: '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            color: '#334155',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            cursor: 'pointer',
          }}
          title="Quay lại danh sách phiếu nhập kho"
        >
          <ArrowLeft size={16} />
        </button>

        <div>
          <h1
            style={{
              fontSize: 18,
              fontWeight: 800,
              color: '#0f172a',
              margin: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
            }}
          >
            <PackageCheck size={20} color="#0d9488" />
            <span>
              {isConfirmMode
                ? `Xác nhận nhập hàng — ${grnNo}`
                : isEditMode
                  ? `Sửa phiếu nhập hàng ${grnNo}`
                  : isCreateMode
                    ? 'Lập phiếu nhập hàng'
                    : `Chi tiết phiếu nhập hàng ${grnNo}`}
            </span>
            {isSaving && <Loader2 size={16} className="animate-spin" color="#0d9488" />}
          </h1>
      </div>
    </div>

      {/* Header + bảng + footer trang: chỉ bảng mặt hàng scroll dọc */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          backgroundColor: '#ffffff',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          gap: 0,
        }}
      >
        <div style={{ flexShrink: 0 }}>
          <GrnFormHeaderCard
            grnNo={grnNo}
            branchId={branchId}
            poReference={poReference}
            availablePos={availablePos}
            branches={branches}
            suppliers={suppliers}
            supplierId={supplierId}
            supplierName={supplierName}
            supplierCode={supplierCode}
            receiptTime={receiptTime}
            invoiceNo={invoiceNo}
            createdBy={createdBy}
            paymentTerm={paymentTerm}
            paymentMethod={paymentMethod}
            role={role}
            employeeBranchId={employeeBranchId}
            readOnly={isReadOnly || !isCreateMode}
            onBranchChange={setBranchId}
            onPoChange={handlePoChange}
            onSupplierSelect={(sup) => {
              setSupplierId(sup.id);
              setSupplierName(sup.name);
              setSupplierCode(sup.code);
            }}
            onOpenCreateSupplier={() => setIsCreateSupplierOpen(true)}
            onReceiptTimeChange={setReceiptTime}
            onInvoiceNoChange={setInvoiceNo}
            onPaymentTermChange={setPaymentTerm}
            onPaymentMethodChange={setPaymentMethod}
          />
          {(() => {
            const totalGrnValue = items.reduce((sum, it) => sum + (Number(it.lineTotal) || 0), 0);
            const isCashOver5M = totalGrnValue >= 5_000_000 && paymentMethod === 'Cash';
            const isMissingInvoice = totalGrnValue > 0 && !invoiceNo.trim();
            if (!isCashOver5M && !isMissingInvoice) return null;
            return (
              <div
                role="alert"
                style={{
                  marginTop: 6,
                  padding: '8px 12px',
                  borderRadius: 8,
                  backgroundColor: '#FFF8EB',
                  border: '1px solid #FFE8CC',
                  color: '#92400E',
                  fontSize: '0.8rem',
                  lineHeight: 1.45,
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: 8,
                }}
              >
                <AlertTriangle size={15} color="#FF9500" style={{ flexShrink: 0, marginTop: 2 }} />
                <div>
                  <strong>Cảnh báo tuân thủ thuế (Điều 6 NĐ 68/2026):</strong>{' '}
                  {isCashOver5M && (
                    <span>
                      Phiếu nhập có tổng giá trị <strong>{totalGrnValue.toLocaleString('vi-VN')} đ</strong> (≥ 5.000.000 đ) đang chọn thanh toán <strong>Tiền mặt</strong> — có rủi ro bị loại khỏi chi phí được trừ nếu không có chứng từ thanh toán không dùng tiền mặt (Chuyển khoản / Công nợ thanh toán qua ngân hàng).{' '}
                    </span>
                  )}
                  {isMissingInvoice && (
                    <span>
                      Chưa nhập <strong>Hóa đơn đầu vào</strong> — phiếu nhập sẽ được đưa vào danh sách cảnh báo thiếu chứng từ ở phân hệ Thuế.
                    </span>
                  )}
                </div>
              </div>
            );
          })()}
      </div>

        <GrnProductEntryTable
          items={items}
          catalogProducts={catalogProducts}
          productBatches={productBatches}
          readOnly={isReadOnly}
          onItemChange={handleItemChange}
          onChangeItemUnit={handleChangeItemUnit}
          onToggleBatch={handleToggleBatch}
          onUpdateBatchQty={handleUpdateBatchQty}
          onRemoveBatch={handleRemoveBatch}
          onOpenCreateBatchModal={setCreateBatchTarget}
          onRemoveRow={handleRemoveRow}
          onSelectCatalogProduct={handleAddProduct}
          onCreateNewProduct={() => setIsCreateProductOpen(true)}
        />

        <GrnFormFooter
          notes={notes}
          readOnly={isReadOnly}
          isSaving={isSaving}
          hidePrint
          onNotesChange={setNotes}
          onCancel={() => navigate(listPath)}
          onSaveDraft={handleSaveDraft}
          onCompleteAndPrint={handleCompleteAndPrint}
          onComplete={handleComplete}
        />
    </div>

      <GrnMismatchConfirmModal
        isOpen={isMismatchModalOpen}
        mismatchedItems={items.filter(
          (it) => (it.receivedQty || 0) !== it.orderedQty
        )}
        onClose={() => setIsMismatchModalOpen(false)}
        onConfirm={(redirectToReturn) => {
          setIsMismatchModalOpen(false);
          executeCompleteReceipt('MISMATCH', redirectToReturn);
        }}
      />

      <GrnPrintPreviewModal
        isOpen={isPrintModalOpen}
        grnNo={grnNo}
        items={items}
        onClose={() => {
          setIsPrintModalOpen(false);
          executeCompleteReceipt();
        }}
        onPrint={() => {
          showToast(`Đã gửi lệnh in ${items.length} bộ tem nhãn tới máy in mã vạch!`, 'success');
          setIsPrintModalOpen(false);
          executeCompleteReceipt();
        }}
      />

      <CreateSupplierModal
        isOpen={isCreateSupplierOpen}
        onClose={() => setIsCreateSupplierOpen(false)}
        onSubmit={handleCreateSupplier}
      />

      <ProductFormModal
        isOpen={isCreateProductOpen}
        productToEdit={null}
        categories={categories}
        onClose={() => setIsCreateProductOpen(false)}
        onSave={handleCreateMasterProduct}
        onOpenCreateCategoryModal={() => setIsCategoryModalOpen(true)}
        userRole={role === 'employee' ? 'Cashier' : 'StoreOwner'}
      />

      <CategoryModal
        isOpen={isCategoryModalOpen}
        onClose={() => setIsCategoryModalOpen(false)}
        onSave={handleCreateCategory}
      />

      <GrnCreateBatchModal
        isOpen={Boolean(createBatchTarget)}
        productCode={createBatchTarget?.productCode || ''}
        productName={createBatchTarget?.productName || ''}
        existingCount={
          createBatchTarget
            ? productBatches.filter((b) => b.productId === createBatchTarget.productId).length
            : 0
        }
        onClose={() => setCreateBatchTarget(null)}
        onSubmit={handleCreateBatchForProduct}
      />
    </div>
  );
};

export default GoodsReceiptFormPage;
