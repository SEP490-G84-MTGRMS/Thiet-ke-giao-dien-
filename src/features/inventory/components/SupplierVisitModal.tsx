import { useState, useEffect, useMemo, useRef } from 'react';
import type { FC, ChangeEvent, CSSProperties } from 'react';
import {
  X,
  Truck,
  Download,
  Upload,
  Printer,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  RefreshCw,
  Plus,
  Edit3,
  ArrowLeft,
  ArrowRight,
  Search,
  Loader2,
} from 'lucide-react';
import { cashbookService } from '../../cashbook/services/cashbookService';
import type { CashAccount } from '../../cashbook/types/cashbook.types';
import {
  supplierVisitApi,
  type SupplierVisitBranchOption,
  type SupplierVisitSupplierOption,
  type SupplierVisitScope,
  type SupplierVisitRestockCandidate,
  type SupplierVisitNearExpiryBatch,
  type SupplierVisitPreviewResult,
  type SupplierVisitPreviewRow,
  type SupplierVisitLineInput,
  type ConfirmSupplierVisitResult,
  type SupplierVisitUnitOption,
} from '../api/supplierVisitApi';

interface SupplierVisitModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers: SupplierVisitSupplierOption[];
  branches?: SupplierVisitBranchOption[];
  isBranchLocked?: boolean;
  branchId?: string;
  branchName?: string;
  onSuccess: () => void;
}

const formatVnd = (n: number) => `${Math.round(n || 0).toLocaleString('vi-VN')}đ`;

const normalizeRate = (rate?: number) => (Number(rate) > 0 ? Number(rate) : 1);

const qtyToDisplay = (baseQty: number, rate?: number) => {
  const r = normalizeRate(rate);
  return Math.round(((Number(baseQty) || 0) / r) * 1000) / 1000;
};

const qtyToBase = (displayQty: number, rate?: number) => {
  const r = normalizeRate(rate);
  return Math.round((Number(displayQty) || 0) * r * 1000) / 1000;
};

const priceToDisplay = (basePrice: number, rate?: number) => {
  const r = normalizeRate(rate);
  return Math.round((Number(basePrice) || 0) * r);
};

const priceToBase = (displayPrice: number, rate?: number) => {
  const r = normalizeRate(rate);
  return Math.round(((Number(displayPrice) || 0) / r) * 10000) / 10000;
};

function resolvePaymentSourceType(account: CashAccount): 1 | 2 | 3 {
  if (account.accountType === 'BANK') return 3;
  if (account.isSafeDeposit) return 2;
  return 1;
}

const resolveUnitOptions = (
  baseUnit: string,
  unitOptions?: SupplierVisitUnitOption[] | null
): SupplierVisitUnitOption[] => {
  if (unitOptions && unitOptions.length > 0) return unitOptions;
  return [{ unitName: baseUnit || 'Cái', conversionRate: 1, isBaseUnit: true }];
};

const resolveDefaultUnit = (
  baseUnit: string,
  unitOptions?: SupplierVisitUnitOption[] | null
): SupplierVisitUnitOption => {
  const options = resolveUnitOptions(baseUnit, unitOptions);
  return options.find((u) => u.isBaseUnit) || options[0];
};

const toDateInputVal = (iso?: string | null): string => {
  if (!iso) return '';
  return iso.slice(0, 10);
};

const getTodayVnDateStr = (): string => {
  const vnNow = new Date(Date.now() + 7 * 60 * 60 * 1000);
  return vnNow.toISOString().slice(0, 10);
};

const sanitizeNonNegativeNumber = (raw: string): number => {
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return 0;
  return parsed;
};

const toBaseApiLines = (lines: SupplierVisitLineInput[]): SupplierVisitLineInput[] =>
  lines.map((line, index) => {
    const restockQty = Math.max(0, Math.round((Number(line.restockQty) || 0) * 1000) / 1000);
    const exchangeReceivedQty = Math.max(
      0,
      Math.round((Number(line.exchangeReceivedQty) || 0) * 1000) / 1000
    );
    const receivedExpiryDate = line.newExpiryDate || line.exchangeNewExpiryDate || null;
    return {
      rowNumber: line.rowNumber > 0 ? line.rowNumber : index + 1,
      lineType: line.lineType,
      productId: line.productId ?? null,
      productCode: line.productCode,
      branchStockId: line.branchStockId ?? null,
      oldBatchCode: line.oldBatchCode ?? null,
      restockQty,
      importUnitPrice: Math.max(0, Math.round((Number(line.importUnitPrice) || 0) * 10000) / 10000),
      newExpiryDate: restockQty > 0 ? receivedExpiryDate : null,
      returnQty: Math.max(0, Math.round((Number(line.returnQty) || 0) * 1000) / 1000),
      exchangeReceivedQty,
      exchangeNewExpiryDate: exchangeReceivedQty > 0 ? receivedExpiryDate : null,
      exchangeFeeOrDiff: Math.round((Number(line.exchangeFeeOrDiff) || 0) * 100) / 100,
      note: line.note ?? '',
    };
  });

interface RowDiagnostics {
  level: 'ERROR' | 'WARNING' | 'OK' | 'IDLE';
  errors: string[];
  warnings: string[];
}

const evaluateRowDiagnostics = (
  row: SupplierVisitPreviewRow,
  edit: SupplierVisitLineInput,
  productMeta: SupplierVisitRestockCandidate | undefined,
  cumulativeReturnByStock: Map<string, number>,
  todayVn: string,
  useServerMessages: boolean
): RowDiagnostics => {
  const errors: string[] = [];
  const warnings: string[] = [];
  const addError = (msg: string) => {
    if (msg && !errors.includes(msg)) errors.push(msg);
  };
  const addWarning = (msg: string) => {
    if (msg && !warnings.includes(msg) && !errors.includes(msg)) warnings.push(msg);
  };

  const restockQty = Number(edit.restockQty) || 0;
  const importUnitPrice = Number(edit.importUnitPrice) || 0;
  const returnQty = Number(edit.returnQty) || 0;
  const exchangeReceivedQty = Number(edit.exchangeReceivedQty) || 0;
  const exchangeFeeOrDiff = Number(edit.exchangeFeeOrDiff) || 0;
  const receivedExp = toDateInputVal(edit.newExpiryDate || edit.exchangeNewExpiryDate);
  const oldExp = toDateInputVal(row.oldExpiryDate);

  if (restockQty < 0 || importUnitPrice < 0 || returnQty < 0 || exchangeReceivedQty < 0) {
    addError('Số lượng và đơn giá nhập không được phép âm.');
  }

  if (row.hasBatches && (restockQty > 0 || exchangeReceivedQty > 0) && receivedExp) {
    if (receivedExp <= todayVn) {
      addError('HSD hàng nhận phải lớn hơn ngày hôm nay.');
    } else if (exchangeReceivedQty > 0 && oldExp && receivedExp <= oldExp) {
      addWarning('HSD hàng nhận không xa hơn HSD lô cũ — vui lòng kiểm tra lại.');
    }
  }

  if (restockQty > 0) {
    if (row.agreedUnitPrice > 0 && importUnitPrice > row.agreedUnitPrice + 0.01) {
      addWarning(
        `Đơn giá nhập (${formatVnd(importUnitPrice)}/${row.baseUnit}) cao hơn giá sỉ thỏa thuận (${formatVnd(row.agreedUnitPrice)}).`
      );
    }

    if (productMeta && productMeta.maxStock > 0) {
      const projected = productMeta.availableQty + restockQty;
      if (projected > productMeta.maxStock) {
        addWarning(
          `Tổng tồn sau nhập (${Math.round(projected * 1000) / 1000} ${row.baseUnit}) vượt tồn tối đa (${productMeta.maxStock} ${row.baseUnit}).`
        );
      }
    }
  }

  if (returnQty > 0) {
    if (row.maxReturnableQty <= 0) {
      addError('Sản phẩm chưa có tồn khả dụng của NCC để thu hồi.');
    } else {
      const stockKey = edit.branchStockId || row.branchStockId || '';
      const totalReturnForStock = stockKey
        ? cumulativeReturnByStock.get(stockKey) ?? returnQty
        : returnQty;
      if (totalReturnForStock > row.maxReturnableQty + 0.0001) {
        addError(
          `SL thu hồi (${Math.round(totalReturnForStock * 1000) / 1000} ${row.baseUnit}) vượt tồn khả dụng của lô (${row.maxReturnableQty} ${row.baseUnit}).`
        );
      }
    }
  }

  if (exchangeReceivedQty > 0 && returnQty <= 0) {
    addError('Không thể nhập SL đổi bù khi SL thu hồi = 0.');
  }

  if (returnQty > 0 && exchangeReceivedQty === 0 && exchangeFeeOrDiff === 0) {
    addWarning('Thu hồi lô cũ không đổi bù nhưng NCC bù CH = 0đ — kiểm tra nếu cần trừ nợ/hoàn tiền.');
  }

  if (useServerMessages && row.messages.length > 0) {
    const ignored = new Set([
      'Hợp lệ — sẵn sàng xác nhận.',
      'Dòng trống (SL = 0) — sẽ được bỏ qua khi xác nhận.',
      'Sản phẩm quản lý theo lô bắt buộc phải nhập HSD lô mới.',
      'Sản phẩm quản lý theo lô bắt buộc phải nhập HSD cho lô hàng đổi bù.',
    ]);
    const isClientCoveredTopic = (msg: string) => {
      const m = msg.toLowerCase();
      return (
        m.includes('hsd') ||
        m.includes('giá sỉ thỏa thuận') ||
        m.includes('tồn tối đa') ||
        m.includes('vượt quá tồn khả dụng') ||
        m.includes('sl thu hồi lô cũ = 0') ||
        m.includes('chênh lệch tiền = 0')
      );
    };
    for (const msg of row.messages) {
      if (!msg || ignored.has(msg)) continue;
      if (row.level === 'ERROR') {
        if (!isClientCoveredTopic(msg) || errors.length === 0) addError(msg);
      } else if (row.level === 'WARNING') {
        if (!isClientCoveredTopic(msg) || warnings.length === 0) addWarning(msg);
      }
    }
  }

  const isActive =
    restockQty > 0 || returnQty > 0 || exchangeReceivedQty > 0 || exchangeFeeOrDiff !== 0;

  const level: RowDiagnostics['level'] =
    errors.length > 0 ? 'ERROR' : warnings.length > 0 ? 'WARNING' : isActive ? 'OK' : 'IDLE';

  return { level, errors, warnings };
};

const escapeHtml = (str: string) =>
  String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

const nowrapThLeft: CSSProperties = {
  padding: '9px 10px',
  whiteSpace: 'nowrap',
  textAlign: 'left',
  fontWeight: 700,
};

const nowrapThRight: CSSProperties = {
  padding: '9px 10px',
  whiteSpace: 'nowrap',
  textAlign: 'right',
  fontWeight: 700,
};

export const SupplierVisitModal: FC<SupplierVisitModalProps> = ({
  isOpen,
  onClose,
  suppliers,
  branches = [],
  isBranchLocked = false,
  branchId: initialBranchId,
  branchName: initialBranchName,
  onSuccess,
}) => {
  const [step, setStep] = useState<'SCOPE' | 'PREVIEW' | 'PAYMENT' | 'DONE'>('SCOPE');
  const [selectedBranchId, setSelectedBranchId] = useState<string>(
    () => initialBranchId || branches[0]?.id || ''
  );
  const [selectedSupplierId, setSelectedSupplierId] = useState<string>('');
  const branchId = isBranchLocked
    ? initialBranchId || selectedBranchId || branches[0]?.id || undefined
    : selectedBranchId || initialBranchId || branches[0]?.id || undefined;
  const branchName =
    branches.find((b) => b.id === branchId)?.name || initialBranchName || '';
  const [scope, setScope] = useState<SupplierVisitScope | null>(null);
  const [isLoadingScope, setIsLoadingScope] = useState(false);
  const [scopeReloadNonce, setScopeReloadNonce] = useState(0);

  const [selectedRestockIds, setSelectedRestockIds] = useState<Set<string>>(new Set());
  const [selectedBatchIds, setSelectedBatchIds] = useState<Set<string>>(new Set());
  const [showOtherProducts, setShowOtherProducts] = useState(false);
  const [showOtherBatches, setShowOtherBatches] = useState(false);
  const [scopeSearch, setScopeSearch] = useState('');

  const [editableLines, setEditableLines] = useState<SupplierVisitLineInput[]>([]);
  const [preview, setPreview] = useState<SupplierVisitPreviewResult | null>(null);
  const [isPreviewDirty, setIsPreviewDirty] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string>('');
  const [toastMessage, setToastMessage] = useState<string>('');

  const [paymentMethod, setPaymentMethod] = useState<'AP' | 'CASH' | 'BANK'>('AP');
  const [paidAmount, setPaidAmount] = useState<number>(0);
  const [cashAccounts, setCashAccounts] = useState<CashAccount[]>([]);
  const [selectedCashAccountId, setSelectedCashAccountId] = useState<string>('');
  const [isLoadingCashAccounts, setIsLoadingCashAccounts] = useState(false);
  const [referenceNo, setReferenceNo] = useState('');
  const [attachmentUrl, setAttachmentUrl] = useState('');
  const [visitNote, setVisitNote] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState('');
  const [doneResult, setDoneResult] = useState<ConfirmSupplierVisitResult | null>(null);

  const wasOpenRef = useRef(false);
  const scopeRequestIdRef = useRef(0);
  const toastTimerRef = useRef<number | null>(null);
  const suppliersRef = useRef(suppliers);
  suppliersRef.current = suppliers;

  const showModalToast = (msg: string) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToastMessage(msg);
    toastTimerRef.current = window.setTimeout(() => {
      setToastMessage('');
      toastTimerRef.current = null;
    }, 4000);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  // 1. Chỉ reset trạng thái phiên làm việc khi popup chuyển trạng thái mở/đóng, tránh bị reset bởi prop suppliers đổi reference
  useEffect(() => {
    if (!isOpen) {
      wasOpenRef.current = false;
      scopeRequestIdRef.current += 1;
      setIsLoadingScope(false);
      setIsProcessing(false);
      setToastMessage('');
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      return;
    }

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
      setStep('SCOPE');
      setPreview(null);
      setEditableLines([]);
      setIsPreviewDirty(false);
      setErrorBanner('');
      setToastMessage('');
      setDoneResult(null);
      setPaymentMethod('AP');
      setPaidAmount(0);
      setSelectedCashAccountId('');
      setScopeSearch('');
      setReferenceNo('');
      setAttachmentUrl('');
      setVisitNote('');
      setShowOtherProducts(false);
      setShowOtherBatches(false);
      setIsProcessing(false);
      setIdempotencyKey(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);

      const currentSuppliers = suppliersRef.current;
      setSelectedSupplierId((prev) => {
        if (currentSuppliers.length === 0) return '';
        return currentSuppliers.some((s) => s.id === prev) ? prev : currentSuppliers[0].id;
      });
      setSelectedBranchId((prev) => {
        if (isBranchLocked) return initialBranchId || branches[0]?.id || '';
        if (initialBranchId && (branches.length === 0 || branches.some((b) => b.id === initialBranchId))) {
          return initialBranchId;
        }
        if (prev && branches.some((b) => b.id === prev)) return prev;
        return branches[0]?.id || initialBranchId || '';
      });
    }
  }, [isOpen, isBranchLocked, initialBranchId, branches]);

  // 2. Đồng bộ chọn NCC mặc định nếu danh sách suppliers tải về muộn hơn lúc mở popup (không làm mất bước đang thao tác)
  useEffect(() => {
    if (!isOpen) return;
    if (suppliers.length === 0) {
      setSelectedSupplierId('');
      return;
    }
    setSelectedSupplierId((prev) =>
      prev && suppliers.some((s) => s.id === prev) ? prev : suppliers[0].id
    );
  }, [isOpen, suppliers]);

  // 3. Tải phạm vi sản phẩm & lô của NCC có chống race condition bằng request ID tuần tự
  useEffect(() => {
    if (!isOpen) return;
    if (!selectedSupplierId) {
      scopeRequestIdRef.current += 1;
      setScope(null);
      setSelectedRestockIds(new Set());
      setSelectedBatchIds(new Set());
      setIsLoadingScope(false);
      return;
    }

    const requestId = ++scopeRequestIdRef.current;
    setIsLoadingScope(true);
    setErrorBanner('');

    (async () => {
      try {
        const data = await supplierVisitApi.getScope(selectedSupplierId, branchId);
        if (scopeRequestIdRef.current !== requestId) return;
        setScope(data);
        const initialBatchIds = new Set(data.nearExpiryBatches.map((x) => x.branchStockId));
        const initialBatchProductIds = new Set(data.nearExpiryBatches.map((x) => x.productId));
        setSelectedBatchIds(initialBatchIds);
        setSelectedRestockIds(
          new Set(
            data.lowStockItems
              .filter((x) => !initialBatchProductIds.has(x.productId))
              .map((x) => x.productId)
          )
        );
      } catch (err: any) {
        if (scopeRequestIdRef.current !== requestId) return;
        setScope(null);
        setSelectedRestockIds(new Set());
        setSelectedBatchIds(new Set());
        setErrorBanner(err?.message || 'Không tải được dữ liệu nhà cung cấp.');
      } finally {
        if (scopeRequestIdRef.current === requestId) {
          setIsLoadingScope(false);
        }
      }
    })();

    return () => {
      if (scopeRequestIdRef.current === requestId) {
        scopeRequestIdRef.current += 1;
      }
    };
  }, [isOpen, selectedSupplierId, branchId, scopeReloadNonce]);

  // 4. Tải danh sách tài khoản quỹ khi vào bước thanh toán để đồng bộ Sổ quỹ
  useEffect(() => {
    if (!isOpen || step !== 'PAYMENT') return;
    let cancelled = false;
    setIsLoadingCashAccounts(true);
    cashbookService
      .getCashAccounts(branchId)
      .then((accounts) => {
        if (!cancelled) {
          setCashAccounts(accounts.filter((a) => a.isActive));
        }
      })
      .catch(() => {
        if (!cancelled) setCashAccounts([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingCashAccounts(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, step, branchId]);

  const matchingCashAccounts = useMemo(
    () =>
      cashAccounts.filter((a) =>
        paymentMethod === 'CASH' ? a.accountType === 'CASH' : a.accountType === 'BANK'
      ),
    [cashAccounts, paymentMethod]
  );

  useEffect(() => {
    if (paymentMethod === 'AP') return;
    if (matchingCashAccounts.length === 0) {
      setSelectedCashAccountId('');
      return;
    }
    setSelectedCashAccountId((prev) => {
      if (prev && matchingCashAccounts.some((a) => a.id === prev)) return prev;
      const preferred =
        matchingCashAccounts.find((a) => (paymentMethod === 'BANK' ? a.isDefault : a.isSafeDeposit)) ||
        matchingCashAccounts[0];
      return preferred.id;
    });
  }, [paymentMethod, matchingCashAccounts]);

  const productMetaById = useMemo(() => {
    const map = new Map<string, SupplierVisitRestockCandidate>();
    if (!scope) return map;
    for (const item of [...scope.lowStockItems, ...scope.otherSupplierProducts]) {
      map.set(item.productId, item);
    }
    return map;
  }, [scope]);

  const allScopeBatchesById = useMemo(() => {
    const map = new Map<string, SupplierVisitNearExpiryBatch>();
    if (!scope) return map;
    for (const b of [...scope.nearExpiryBatches, ...(scope.otherReturnableBatches || [])]) {
      map.set(b.branchStockId, b);
    }
    return map;
  }, [scope]);

  // Bảng B: danh sách lô cận hạn / đổi trả đang hiển thị
  const allBatchPool = useMemo(() => {
    if (!scope) return [];
    return showOtherBatches
      ? [...scope.nearExpiryBatches, ...(scope.otherReturnableBatches || [])]
      : scope.nearExpiryBatches;
  }, [scope, showOtherBatches]);

  const visibleSelectedBatchIds = useMemo(() => {
    const visibleIds = new Set(allBatchPool.map((b) => b.branchStockId));
    return new Set(Array.from(selectedBatchIds).filter((id) => visibleIds.has(id)));
  }, [allBatchPool, selectedBatchIds]);

  // Chỉ loại khỏi bảng A những sản phẩm thuộc lô cận hạn thật sự hoặc lô đã được tick chọn ở bảng B
  // (mở "+ Hiện thêm lô/tồn khác" để xem không làm biến mất SP ở bảng A)
  const tableBProductIds = useMemo(() => {
    const ids = new Set<string>();
    if (scope) {
      scope.nearExpiryBatches.forEach((b) => ids.add(b.productId));
    }
    visibleSelectedBatchIds.forEach((sid) => {
      const b = allScopeBatchesById.get(sid);
      if (b) ids.add(b.productId);
    });
    return ids;
  }, [scope, visibleSelectedBatchIds, allScopeBatchesById]);

  const filteredLowStockItems = useMemo(
    () => (scope ? scope.lowStockItems.filter((item) => !tableBProductIds.has(item.productId)) : []),
    [scope, tableBProductIds]
  );

  const filteredOtherProducts = useMemo(
    () =>
      scope
        ? scope.otherSupplierProducts.filter((item) => !tableBProductIds.has(item.productId))
        : [],
    [scope, tableBProductIds]
  );

  const allRestockPool = useMemo(
    () =>
      showOtherProducts
        ? [...filteredLowStockItems, ...filteredOtherProducts]
        : filteredLowStockItems,
    [showOtherProducts, filteredLowStockItems, filteredOtherProducts]
  );

  const normalizedScopeQuery = scopeSearch.trim().toLowerCase();

  const displayedRestockPool = useMemo(() => {
    if (!normalizedScopeQuery) return allRestockPool;
    return allRestockPool.filter(
      (item) =>
        item.productCode.toLowerCase().includes(normalizedScopeQuery) ||
        item.productName.toLowerCase().includes(normalizedScopeQuery)
    );
  }, [allRestockPool, normalizedScopeQuery]);

  const displayedBatchPool = useMemo(() => {
    if (!normalizedScopeQuery) return allBatchPool;
    return allBatchPool.filter(
      (b) =>
        b.productCode.toLowerCase().includes(normalizedScopeQuery) ||
        b.productName.toLowerCase().includes(normalizedScopeQuery) ||
        b.batchCode.toLowerCase().includes(normalizedScopeQuery)
    );
  }, [allBatchPool, normalizedScopeQuery]);

  const visibleSelectedRestockIds = useMemo(() => {
    const visibleIds = new Set(allRestockPool.map((item) => item.productId));
    return new Set(
      Array.from(selectedRestockIds).filter(
        (id) => visibleIds.has(id) && !tableBProductIds.has(id)
      )
    );
  }, [allRestockPool, selectedRestockIds, tableBProductIds]);

  const totalSelectedCount = visibleSelectedRestockIds.size + visibleSelectedBatchIds.size;

  // Tính toán tổng tiền trực tiếp theo thời gian thực khi người dùng gõ trên bảng
  const liveFinancials = useMemo(() => {
    const restockAmt = editableLines.reduce(
      (sum, l) => sum + (Number(l.restockQty) || 0) * (Number(l.importUnitPrice) || 0),
      0
    );
    const exchangeAdj = editableLines.reduce(
      (sum, l) => sum + (Number(l.exchangeFeeOrDiff) || 0),
      0
    );
    const net = restockAmt + exchangeAdj;
    const currentDebt = preview?.summary.currentSupplierDebt ?? scope?.currentDebt ?? 0;
    return {
      totalRestockAmount: restockAmt,
      totalExchangeAdjustment: exchangeAdj,
      netPayableAmount: net,
      currentSupplierDebt: currentDebt,
      projectedDebtIfCredit: currentDebt + net,
    };
  }, [editableLines, preview, scope]);

  if (!isOpen) return null;

  const toggleRestock = (productId: string) => {
    if (tableBProductIds.has(productId)) return;
    setSelectedRestockIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  };

  const toggleBatch = (stockId: string) => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (next.has(stockId)) next.delete(stockId);
      else next.add(stockId);
      return next;
    });
  };

  const allDisplayedRestockSelected =
    displayedRestockPool.length > 0 &&
    displayedRestockPool.every((item) => visibleSelectedRestockIds.has(item.productId));

  const toggleAllDisplayedRestock = () => {
    setSelectedRestockIds((prev) => {
      const next = new Set(prev);
      if (allDisplayedRestockSelected) {
        displayedRestockPool.forEach((item) => next.delete(item.productId));
      } else {
        displayedRestockPool.forEach((item) => {
          if (!tableBProductIds.has(item.productId)) next.add(item.productId);
        });
      }
      return next;
    });
  };

  const allDisplayedBatchesSelected =
    displayedBatchPool.length > 0 &&
    displayedBatchPool.every((b) => visibleSelectedBatchIds.has(b.branchStockId));

  const toggleAllDisplayedBatches = () => {
    setSelectedBatchIds((prev) => {
      const next = new Set(prev);
      if (allDisplayedBatchesSelected) {
        displayedBatchPool.forEach((b) => next.delete(b.branchStockId));
      } else {
        displayedBatchPool.forEach((b) => next.add(b.branchStockId));
      }
      return next;
    });
  };

  const buildInitialLinesFromSelection = (): SupplierVisitLineInput[] => {
    if (!scope) return [];

    // 1. Thu thập trước tập productId của Flow B (đổi/trả) để loại bỏ hoàn toàn duplicate từ Flow A
    const exchangeLines: SupplierVisitLineInput[] = [];
    const exchangeProductIds = new Set<string>();
    const seenBatchIds = new Set<string>();

    visibleSelectedBatchIds.forEach((sid) => {
      if (seenBatchIds.has(sid)) return;
      const b = allScopeBatchesById.get(sid);
      if (!b) return;
      seenBatchIds.add(sid);
      exchangeProductIds.add(b.productId);
      const unitOptions = resolveUnitOptions(b.baseUnit, b.unitOptions);
      const defaultUnit = resolveDefaultUnit(b.baseUnit, unitOptions);
      exchangeLines.push({
        rowNumber: 0,
        lineType: 'EXCHANGE',
        productId: b.productId,
        productCode: b.productCode,
        branchStockId: b.branchStockId,
        oldBatchCode: b.batchCode,
        restockQty: 0,
        importUnitPrice: b.agreedUnitPrice,
        newExpiryDate: null,
        returnQty: b.maxReturnableQty,
        exchangeReceivedQty: b.maxReturnableQty,
        exchangeNewExpiryDate: null,
        exchangeFeeOrDiff: 0,
        note: 'Đổi/trả tại quầy',
        unitOptions,
        selectedUnitName: defaultUnit.unitName,
        selectedConversionRate: defaultUnit.conversionRate,
      });
    });

    // 2. Xây Flow A (nhập bổ sung), loại mọi productId đã có ở Flow B hoặc đã xuất hiện trong bảng B
    const restockLines: SupplierVisitLineInput[] = [];
    const seenRestockProductIds = new Set<string>();

    visibleSelectedRestockIds.forEach((pid) => {
      if (exchangeProductIds.has(pid) || tableBProductIds.has(pid) || seenRestockProductIds.has(pid)) {
        return;
      }
      const p = productMetaById.get(pid);
      if (!p) return;
      seenRestockProductIds.add(pid);
      const defaultStockId =
        p.defaultReturnBranchStockId && !visibleSelectedBatchIds.has(p.defaultReturnBranchStockId)
          ? p.defaultReturnBranchStockId
          : undefined;
      const unitOptions = resolveUnitOptions(p.baseUnit, p.unitOptions);
      const defaultUnit = resolveDefaultUnit(p.baseUnit, unitOptions);
      restockLines.push({
        rowNumber: 0,
        lineType: 'RESTOCK',
        productId: p.productId,
        productCode: p.productCode,
        branchStockId: defaultStockId,
        oldBatchCode: defaultStockId ? p.defaultReturnBatchCode ?? undefined : undefined,
        restockQty: p.suggestedRestockQty,
        importUnitPrice: p.agreedUnitPrice,
        newExpiryDate: null,
        returnQty: 0,
        exchangeReceivedQty: 0,
        exchangeNewExpiryDate: null,
        exchangeFeeOrDiff: 0,
        note: '',
        unitOptions,
        selectedUnitName: defaultUnit.unitName,
        selectedConversionRate: defaultUnit.conversionRate,
      });
    });

    return [...restockLines, ...exchangeLines].map((line, index) => ({
      ...line,
      rowNumber: index + 1,
    }));
  };

  const printPaperWorksheet = (rowsToPrint: {
    sku: string;
    name: string;
    unit: string;
    batchInfo: string;
    maxReturn: number;
    refPrice: number;
    suggestRestock: number;
  }[]) => {
    if (!scope) return;
    const nowStr = new Date().toLocaleString('vi-VN');
    const html = `<!DOCTYPE html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <title>Phiếu làm việc Sales NCC - ${escapeHtml(scope.supplierCode)}</title>
  <style>
    @page { size: A4 landscape; margin: 10mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; margin: 0; font-size: 12px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #0f766e; padding-bottom: 8px; margin-bottom: 10px; }
    .title { font-size: 17px; font-weight: 700; color: #0f766e; text-transform: uppercase; }
    .meta { font-size: 12px; line-height: 1.5; margin-top: 4px; }
    .guide { background: #f8fafc; border: 1px solid #cbd5e1; padding: 6px 10px; border-radius: 4px; margin-bottom: 10px; font-size: 11.5px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #64748b; padding: 6px 6px; font-size: 11.5px; }
    th { background: #e2e8f0; font-weight: 700; white-space: nowrap; text-align: center; }
    .write-cell { min-width: 68px; height: 24px; background: #ffffff; }
    .right { text-align: right; }
    .center { text-align: center; }
    .muted { color: #64748b; font-size: 10.5px; }
    .signatures { display: flex; justify-content: space-around; margin-top: 24px; text-align: center; }
    .sig-box { width: 260px; }
    .sig-title { font-weight: 700; margin-bottom: 58px; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <div class="title">Phiếu Kiểm Đếm, Bổ Sung &amp; Đổi Trả Hàng Với Sales NCC</div>
      <div class="meta">
        <strong>Cửa hàng:</strong> ${escapeHtml(scope.branchName)} (${escapeHtml(scope.branchCode)}) &nbsp;|&nbsp;
        <strong>Nhà cung cấp:</strong> ${escapeHtml(scope.supplierName)} (${escapeHtml(scope.supplierCode)})
      </div>
    </div>
    <div style="text-align:right; font-size:11.5px;">
      <div><strong>Ngày in:</strong> ${escapeHtml(nowStr)}</div>
      <div>Số phiếu tham chiếu: ........................</div>
    </div>
  </div>
  <div class="guide">
    <strong>Hướng dẫn dành cho Sales NCC:</strong> Ghi số lượng thực tế theo <strong>ĐVT cơ bản</strong> của từng dòng. Sau khi hai bên ký xác nhận, nhân viên cửa hàng nhập lại đúng số liệu trên phiếu này vào hệ thống.
  </div>
  <table>
    <thead>
      <tr>
        <th>TT</th>
        <th>Mã hàng</th>
        <th>Tên sản phẩm / Lô hiện có</th>
        <th>ĐVT</th>
        <th>Tồn tối đa đổi</th>
        <th>Giá tham chiếu</th>
        <th>SL nhập thêm</th>
        <th>Đơn giá nhập</th>
        <th>SL thu hồi</th>
        <th>SL đổi bù</th>
        <th>HSD hàng nhận</th>
        <th>CH bù NCC</th>
        <th>NCC bù CH</th>
      </tr>
    </thead>
    <tbody>
      ${rowsToPrint
        .map(
          (r, i) => `
        <tr>
          <td class="center">${i + 1}</td>
          <td><strong>${escapeHtml(r.sku)}</strong></td>
          <td>
            <div>${escapeHtml(r.name)}</div>
            ${r.batchInfo ? `<div class="muted">${escapeHtml(r.batchInfo)}</div>` : ''}
          </td>
          <td class="center">${escapeHtml(r.unit)}</td>
          <td class="right">${r.maxReturn > 0 ? r.maxReturn : 0}</td>
          <td class="right">${r.refPrice > 0 ? r.refPrice.toLocaleString('vi-VN') : '—'}</td>
          <td class="write-cell right">${r.suggestRestock > 0 ? `<span class="muted">(Gợi ý: ${r.suggestRestock})</span>` : ''}</td>
          <td class="write-cell right"></td>
          <td class="write-cell right"></td>
          <td class="write-cell right"></td>
          <td class="write-cell center"></td>
          <td class="write-cell right"></td>
          <td class="write-cell right"></td>
        </tr>`
        )
        .join('')}
    </tbody>
  </table>
  <div class="signatures">
    <div class="sig-box">
      <div class="sig-title">Nhân viên Sales NCC</div>
      <div>(Ký &amp; ghi rõ họ tên)</div>
    </div>
    <div class="sig-box">
      <div class="sig-title">Đại diện Cửa hàng</div>
      <div>(Ký &amp; ghi rõ họ tên)</div>
    </div>
  </div>
</body>
</html>`;

    const iframe = document.createElement('iframe');
    iframe.style.position = 'fixed';
    iframe.style.right = '0';
    iframe.style.bottom = '0';
    iframe.style.width = '0';
    iframe.style.height = '0';
    iframe.style.border = '0';
    document.body.appendChild(iframe);

    const doc = iframe.contentWindow?.document;
    if (doc) {
      doc.open();
      doc.write(html);
      doc.close();
      setTimeout(() => {
        iframe.contentWindow?.focus();
        iframe.contentWindow?.print();
        setTimeout(() => {
          if (document.body.contains(iframe)) {
            document.body.removeChild(iframe);
          }
        }, 2000);
      }, 250);
    }
  };

  const handlePrintAndOpenEntry = async () => {
    if (!scope) return;
    const lines = buildInitialLinesFromSelection();
    if (lines.length === 0) {
      setErrorBanner('Vui lòng tick chọn ít nhất 1 sản phẩm hoặc 1 lô hàng để in phiếu giấy A4.');
      return;
    }

    setIsProcessing(true);
    setErrorBanner('');
    try {
      const res = await supplierVisitApi.previewLines({
        supplierId: selectedSupplierId,
        branchId,
        lines: toBaseApiLines(lines),
      });
      setEditableLines(lines);
      setPreview(res);
      setIsPreviewDirty(false);
      setStep('PREVIEW');

      const shownSuggestByProduct = new Set<string>();
      printPaperWorksheet(
        res.rows.map((r) => {
          const meta = r.productId ? productMetaById.get(r.productId) : undefined;
          let suggestRestock = r.restockQty;
          if (suggestRestock <= 0 && meta?.isLowStock && r.productId && !shownSuggestByProduct.has(r.productId)) {
            suggestRestock = meta.suggestedRestockQty;
            shownSuggestByProduct.add(r.productId);
          }
          return {
            sku: r.productCode,
            name: r.productName,
            unit: r.baseUnit,
            batchInfo: r.oldBatchCode
              ? `Lô: ${r.oldBatchCode}${r.oldExpiryDate ? ` • HSD: ${toDateInputVal(r.oldExpiryDate)}` : ''}`
              : '',
            maxReturn: r.maxReturnableQty,
            refPrice: r.agreedUnitPrice,
            suggestRestock,
          };
        })
      );
    } catch (err: any) {
      setErrorBanner(err?.message || 'Không khởi tạo được phiếu in.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleReprintFromPreview = () => {
    if (!preview) return;
    const shownSuggestByProduct = new Set<string>();
    printPaperWorksheet(
      preview.rows.map((r, idx) => {
        const edit = editableLines[idx];
        const meta = r.productId ? productMetaById.get(r.productId) : undefined;
        let suggestRestock = edit ? edit.restockQty : r.restockQty;
        if (suggestRestock <= 0 && meta?.isLowStock && r.productId && !shownSuggestByProduct.has(r.productId)) {
          suggestRestock = meta.suggestedRestockQty;
          shownSuggestByProduct.add(r.productId);
        }
        return {
          sku: r.productCode,
          name: r.productName,
          unit: r.baseUnit,
          batchInfo: r.oldBatchCode
            ? `Lô: ${r.oldBatchCode}${r.oldExpiryDate ? ` • HSD: ${toDateInputVal(r.oldExpiryDate)}` : ''}`
            : '',
          maxReturn: r.maxReturnableQty,
          refPrice: r.agreedUnitPrice,
          suggestRestock,
        };
      })
    );
  };

  const handleExportExcel = async () => {
    if (!selectedSupplierId) return;
    const exchangeBatchIds = Array.from(visibleSelectedBatchIds);
    const exchangeProductIds = new Set(
      exchangeBatchIds
        .map((sid) => allScopeBatchesById.get(sid)?.productId)
        .filter(Boolean) as string[]
    );
    const restockProductIds = Array.from(visibleSelectedRestockIds).filter(
      (pid) => !exchangeProductIds.has(pid) && !tableBProductIds.has(pid)
    );

    if (restockProductIds.length === 0 && exchangeBatchIds.length === 0) {
      setErrorBanner('Vui lòng tick chọn ít nhất 1 sản phẩm cần nhập thêm hoặc 1 lô cận hạn để xuất Excel.');
      return;
    }

    setIsProcessing(true);
    setErrorBanner('');
    try {
      const { blob, fileName } = await supplierVisitApi.exportExcel({
        supplierId: selectedSupplierId,
        branchId,
        restockProductIds,
        exchangeBranchStockIds: exchangeBatchIds,
      });

      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', fileName);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setErrorBanner(err?.message || 'Lỗi xuất file Excel.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleOpenManualEntry = async () => {
    if (!scope) return;
    const lines = buildInitialLinesFromSelection();
    if (lines.length === 0) {
      setErrorBanner('Vui lòng tick chọn ít nhất 1 dòng sản phẩm hoặc lô hàng.');
      return;
    }

    setIsProcessing(true);
    setErrorBanner('');
    try {
      const res = await supplierVisitApi.previewLines({
        supplierId: selectedSupplierId,
        branchId,
        lines: toBaseApiLines(lines),
      });
      setEditableLines(lines);
      setPreview(res);
      setIsPreviewDirty(false);
      setStep('PREVIEW');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Không khởi tạo được bảng nhập liệu.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleUploadExcel = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !selectedSupplierId) return;

    setIsProcessing(true);
    setErrorBanner('');
    try {
      const res = await supplierVisitApi.importPreview(selectedSupplierId, file, branchId);
      setPreview(res);
      setEditableLines(
        res.rows.map((r) => {
          const unitOptions = resolveUnitOptions(r.baseUnit, r.unitOptions);
          const defaultUnit = resolveDefaultUnit(r.baseUnit, unitOptions);
          return {
            rowNumber: r.rowNumber,
            lineType: r.lineType === 'EXCHANGE' ? 'EXCHANGE' : 'RESTOCK',
            productId: r.productId ?? undefined,
            productCode: r.productCode,
            branchStockId: r.branchStockId ?? undefined,
            oldBatchCode: r.oldBatchCode ?? undefined,
            restockQty: r.restockQty,
            importUnitPrice: r.importUnitPrice,
            newExpiryDate: r.newExpiryDate ?? null,
            returnQty: r.returnQty,
            exchangeReceivedQty: r.exchangeReceivedQty,
            exchangeNewExpiryDate: r.exchangeNewExpiryDate ?? null,
            exchangeFeeOrDiff: r.exchangeFeeOrDiff,
            note: r.note ?? '',
            unitOptions,
            selectedUnitName: defaultUnit.unitName,
            selectedConversionRate: defaultUnit.conversionRate,
          };
        })
      );
      setIsPreviewDirty(false);
      setStep('PREVIEW');
    } catch (err: any) {
      setErrorBanner(err?.message || 'Lỗi khi đọc file Excel.');
    } finally {
      setIsProcessing(false);
    }
  };

  const updateEditableField = (
    idx: number,
    patch: Partial<SupplierVisitLineInput>,
    markDirty = true
  ) => {
    setEditableLines((prev) => prev.map((line, i) => (i === idx ? { ...line, ...patch } : line)));
    if (markDirty) {
      setIsPreviewDirty(true);
    }
  };

  const isExpiryRequiredMsg = (msg: string) => {
    const lower = msg.toLowerCase();
    return (
      lower.includes('bắt buộc phải nhập hsd cho lô hàng đổi bù') ||
      lower.includes('bắt buộc phải nhập hsd lô mới')
    );
  };

  const notifyValidationError = (msg: string) => {
    if (isExpiryRequiredMsg(msg)) {
      setErrorBanner('');
      showModalToast(msg);
      return;
    }
    setErrorBanner(msg);
  };

  const handleRevalidateLines = async () => {
    if (!selectedSupplierId) return;
    setIsProcessing(true);
    setErrorBanner('');
    try {
      const res = await supplierVisitApi.previewLines({
        supplierId: selectedSupplierId,
        branchId,
        lines: toBaseApiLines(editableLines),
      });
      setPreview(res);
      setIsPreviewDirty(false);
      const expiryRequiredMsg = res.rows
        .flatMap((r) => r.messages)
        .find((m) => isExpiryRequiredMsg(m));
      if (expiryRequiredMsg) {
        showModalToast(expiryRequiredMsg);
      }
    } catch (err: any) {
      setErrorBanner(err?.message || 'Không kiểm tra lại được dữ liệu.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleProceedToPayment = async () => {
    if (!selectedSupplierId || !preview) return;
    setIsProcessing(true);
    setErrorBanner('');
    try {
      const recheck = await supplierVisitApi.previewLines({
        supplierId: selectedSupplierId,
        branchId,
        lines: toBaseApiLines(editableLines),
      });
      setPreview(recheck);
      setIsPreviewDirty(false);
      if (!recheck.canConfirm) {
        const blockingMsg =
          recheck.globalErrors[0] ||
          recheck.rows.find((r) => r.level === 'ERROR')?.messages[0] ||
          'Còn dòng dữ liệu báo lỗi đỏ. Vui lòng chỉnh sửa trước khi tiếp tục thanh toán.';
        notifyValidationError(blockingMsg);
        return;
      }
      setPaidAmount(Math.round(Math.abs(recheck.summary.netPayableAmount)));
      if (Math.abs(recheck.summary.netPayableAmount) < 0.01) {
        setPaymentMethod('AP');
      }
      setStep('PAYMENT');
    } catch (err: any) {
      notifyValidationError(err?.message || 'Không kiểm tra được dữ liệu trước khi thanh toán.');
    } finally {
      setIsProcessing(false);
    }
  };

  const handleConfirm = async () => {
    if (!selectedSupplierId) return;
    const absNet = Math.round(Math.abs(liveFinancials.netPayableAmount));
    const effectiveMethod: 'AP' | 'CASH' | 'BANK' = absNet < 1 ? 'AP' : paymentMethod;
    const effectivePaid =
      effectiveMethod === 'AP' ? 0 : Math.min(absNet, Math.max(0, Math.round(paidAmount || 0)));

    let selectedAccount: CashAccount | undefined;
    if (effectiveMethod !== 'AP' && effectivePaid > 0) {
      selectedAccount = matchingCashAccounts.find((a) => a.id === selectedCashAccountId);
      if (!selectedAccount) {
        setErrorBanner(
          effectiveMethod === 'CASH'
            ? 'Vui lòng chọn tài khoản quỹ tiền mặt để ghi nhận Sổ quỹ.'
            : 'Vui lòng chọn tài khoản ngân hàng để ghi nhận Sổ quỹ.'
        );
        return;
      }
      if (liveFinancials.netPayableAmount > 0 && effectivePaid > selectedAccount.currentBalance) {
        setErrorBanner(
          `Số dư tài khoản "${selectedAccount.accountName}" (${formatVnd(selectedAccount.currentBalance)}) không đủ để chi ${formatVnd(effectivePaid)}. Vui lòng giảm số tiền trả ngay hoặc chọn tài khoản khác.`
        );
        return;
      }
    }

    setIsProcessing(true);
    setErrorBanner('');
    try {
      const baseLines = toBaseApiLines(editableLines);
      const recheck = await supplierVisitApi.previewLines({
        supplierId: selectedSupplierId,
        branchId,
        lines: baseLines,
      });
      setPreview(recheck);
      setIsPreviewDirty(false);
      if (!recheck.canConfirm) {
        const blockingMsg =
          recheck.globalErrors[0] ||
          recheck.rows.find((r) => r.level === 'ERROR')?.messages[0] ||
          'Còn dòng dữ liệu báo lỗi đỏ. Vui lòng chỉnh sửa trước khi xác nhận.';
        notifyValidationError(blockingMsg);
        setStep('PREVIEW');
        return;
      }

      const result = await supplierVisitApi.confirm({
        supplierId: selectedSupplierId,
        branchId,
        paymentMethod: effectiveMethod,
        paidAmount: effectiveMethod === 'AP' ? undefined : effectivePaid,
        paymentSourceAccountId: selectedAccount?.id,
        paymentSourceType: selectedAccount ? resolvePaymentSourceType(selectedAccount) : undefined,
        referenceNo: referenceNo.trim() || undefined,
        attachmentUrl: attachmentUrl.trim() || undefined,
        note: visitNote.trim() || undefined,
        idempotencyKey,
        lines: baseLines,
      });

      setDoneResult(result);
      setStep('DONE');
      onSuccess();
    } catch (err: any) {
      notifyValidationError(err?.message || 'Xác nhận hoàn tất thất bại.');
    } finally {
      setIsProcessing(false);
    }
  };

  const netPayable = liveFinancials.netPayableAmount;
  const todayVnStr = getTodayVnDateStr();
  const cumulativeReturnByStock = new Map<string, number>();
  editableLines.forEach((line, i) => {
    const stockKey = line.branchStockId || preview?.rows[i]?.branchStockId || '';
    const retQty = Number(line.returnQty) || 0;
    if (stockKey && retQty > 0) {
      cumulativeReturnByStock.set(
        stockKey,
        (cumulativeReturnByStock.get(stockKey) || 0) + retQty
      );
    }
  });

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
    >
      {toastMessage && (
        <div
          role="alert"
          style={{
            position: 'fixed',
            top: 20,
            right: 20,
            zIndex: 10020,
            background: '#dc2626',
            color: '#ffffff',
            padding: '11px 16px',
            borderRadius: 10,
            boxShadow: '0 12px 28px rgba(15, 23, 42, 0.28)',
            fontSize: 13,
            fontWeight: 600,
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            maxWidth: 460,
          }}
        >
          <AlertCircle size={17} style={{ flexShrink: 0 }} />
          <span style={{ lineHeight: 1.4 }}>{toastMessage}</span>
          <button
            type="button"
            onClick={() => setToastMessage('')}
            aria-label="Đóng thông báo"
            style={{
              background: 'rgba(255,255,255,0.18)',
              border: 'none',
              color: '#ffffff',
              borderRadius: 4,
              padding: 3,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              marginLeft: 4,
            }}
          >
            <X size={14} />
          </button>
        </div>
      )}
      <div
        style={{
          background: '#ffffff',
          borderRadius: 12,
          width: '98vw',
          maxWidth: 1560,
          height: step === 'SCOPE' || step === 'PREVIEW' ? '90vh' : 'auto',
          maxHeight: '92vh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 48px rgba(15, 23, 42, 0.25)',
          overflow: 'hidden',
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: '14px 20px',
            background: '#0f766e',
            color: '#ffffff',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <Truck size={20} />
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>
                Sales NCC đến — Nhập bổ sung &amp; Đổi hàng cận hạn tại quầy
              </div>
              {branchName && (
                <div style={{ fontSize: 12, opacity: 0.92 }}>Chi nhánh: {branchName}</div>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: 'rgba(255,255,255,0.16)',
              border: 'none',
              color: '#fff',
              borderRadius: 6,
              padding: 6,
              cursor: 'pointer',
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Stepper 4 bước */}
        <div
          style={{
            padding: '8px 20px',
            background: '#f8fafc',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            flexWrap: 'wrap',
            fontSize: 12,
            flexShrink: 0,
          }}
        >
          {(
            [
              { key: 'SCOPE', num: 1, label: 'Chọn sản phẩm & lô' },
              { key: 'PREVIEW', num: 2, label: 'Nhập số liệu & đối soát' },
              { key: 'PAYMENT', num: 3, label: 'Thanh toán & công nợ' },
              { key: 'DONE', num: 4, label: 'Hoàn tất' },
            ] as const
          ).map((s, idx, arr) => {
            const stepOrder: Record<'SCOPE' | 'PREVIEW' | 'PAYMENT' | 'DONE', number> = {
              SCOPE: 0,
              PREVIEW: 1,
              PAYMENT: 2,
              DONE: 3,
            };
            const currentIdx = stepOrder[step];
            const isCurrent = s.key === step;
            const isCompleted = currentIdx > idx;
            return (
              <div key={s.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span
                  style={{
                    width: 20,
                    height: 20,
                    borderRadius: '50%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    fontSize: 11,
                    fontWeight: 700,
                    background: isCurrent ? '#0f766e' : isCompleted ? '#ccfbf1' : '#e2e8f0',
                    color: isCurrent ? '#ffffff' : isCompleted ? '#0f766e' : '#64748b',
                  }}
                >
                  {s.num}
                </span>
                <span
                  style={{
                    fontWeight: isCurrent ? 700 : 500,
                    color: isCurrent ? '#0f172a' : isCompleted ? '#0f766e' : '#64748b',
                  }}
                >
                  {s.label}
                </span>
                {idx < arr.length - 1 && (
                  <span style={{ color: '#cbd5e1', margin: '0 4px' }}>›</span>
                )}
              </div>
            );
          })}
        </div>

        {errorBanner && (
          <div
            style={{
              margin: '12px 20px 0',
              padding: '10px 14px',
              background: '#fef2f2',
              border: '1px solid #fecaca',
              borderRadius: 8,
              color: '#991b1b',
              fontSize: 13,
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              flexShrink: 0,
            }}
          >
            <AlertCircle size={16} />
            <span>{errorBanner}</span>
          </div>
        )}

        {/* Body */}
        <div
          style={{
            padding: '16px 20px',
            flex: 1,
            minHeight: 0,
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          {step === 'SCOPE' && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minHeight: 0,
                flex: 1,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  alignItems: 'flex-end',
                  justifyContent: 'space-between',
                  background: '#f8fafc',
                  padding: 14,
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  flexShrink: 0,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 10, flexWrap: 'wrap', flex: '1 1 520px' }}>
                  {!isBranchLocked && branches.length > 1 && (
                    <div style={{ flex: '0 1 250px', minWidth: 200, maxWidth: 260 }}>
                      <label
                        style={{
                          display: 'block',
                          fontSize: 12,
                          fontWeight: 700,
                          color: '#334155',
                          marginBottom: 6,
                        }}
                      >
                        Chi nhánh làm việc
                      </label>
                      <select
                        value={branchId || ''}
                        onChange={(e) => {
                          setSelectedBranchId(e.target.value);
                          setScopeSearch('');
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 12px',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {branches.map((b) => (
                          <option key={b.id} value={b.id}>
                            {b.code ? `${b.code} — ${b.name}` : b.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div style={{ flex: '0 1 340px', minWidth: 240, maxWidth: 340 }}>
                    <label
                      style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: 700,
                        color: '#334155',
                        marginBottom: 6,
                      }}
                    >
                      1. Chọn Nhà cung cấp đang ghé cửa hàng
                    </label>
                    <select
                      value={selectedSupplierId}
                      onChange={(e) => {
                        setSelectedSupplierId(e.target.value);
                        setScopeSearch('');
                      }}
                      disabled={suppliers.length === 0}
                      style={{
                        width: '100%',
                        padding: '8px 12px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 13,
                        fontWeight: 600,
                      }}
                    >
                      {suppliers.length === 0 ? (
                        <option value="">Chưa có nhà cung cấp hàng hóa đang hoạt động</option>
                      ) : (
                        suppliers.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.code} — {s.name}
                          </option>
                        ))
                      )}
                    </select>
                  </div>

                  <div style={{ flex: '0 1 260px', minWidth: 200, maxWidth: 280 }}>
                    <label
                      style={{
                        display: 'block',
                        fontSize: 12,
                        fontWeight: 600,
                        color: '#64748b',
                        marginBottom: 6,
                      }}
                    >
                      Tìm nhanh sản phẩm / mã lô
                    </label>
                    <div style={{ position: 'relative' }}>
                      <Search
                        size={14}
                        color="#94a3b8"
                        style={{
                          position: 'absolute',
                          left: 10,
                          top: '50%',
                          transform: 'translateY(-50%)',
                          pointerEvents: 'none',
                        }}
                      />
                      <input
                        type="text"
                        value={scopeSearch}
                        onChange={(e) => setScopeSearch(e.target.value)}
                        placeholder="Mã hàng, tên SP, mã lô..."
                        style={{
                          width: '100%',
                          padding: '8px 10px 8px 30px',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          fontSize: 13,
                          background: '#ffffff',
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="po-btn po-btn-secondary"
                    onClick={handlePrintAndOpenEntry}
                    disabled={isProcessing || isLoadingScope || !scope || totalSelectedCount === 0}
                    style={{
                      opacity: totalSelectedCount === 0 ? 0.5 : 1,
                      cursor: totalSelectedCount === 0 ? 'not-allowed' : 'pointer',
                    }}
                    title={
                      totalSelectedCount === 0
                        ? 'Vui lòng tick chọn ít nhất 1 sản phẩm hoặc lô hàng'
                        : 'In phiếu giấy A4 cho Sales đi kiểm quầy ghi số lượng, sau đó nhập lại ngay trên màn hình'
                    }
                  >
                    <Printer size={14} />
                    <span>In phiếu A4{totalSelectedCount > 0 ? ` (${totalSelectedCount})` : ''}</span>
                  </button>

                  <button
                    type="button"
                    className="po-btn po-btn-secondary"
                    onClick={handleExportExcel}
                    disabled={isProcessing || isLoadingScope || !scope || totalSelectedCount === 0}
                    style={{
                      opacity: totalSelectedCount === 0 ? 0.5 : 1,
                      cursor: totalSelectedCount === 0 ? 'not-allowed' : 'pointer',
                    }}
                    title={
                      totalSelectedCount === 0
                        ? 'Vui lòng tick chọn ít nhất 1 sản phẩm hoặc lô hàng'
                        : 'Xuất file Excel mẫu theo các dòng đã chọn'
                    }
                  >
                    <Download size={14} />
                    <span>Xuất Excel</span>
                  </button>

                  <label
                    className="po-btn po-btn-secondary"
                    style={{
                      cursor: isProcessing || !selectedSupplierId ? 'not-allowed' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Upload size={14} />
                    <span>Import Excel</span>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={handleUploadExcel}
                      disabled={isProcessing || !selectedSupplierId}
                      style={{ display: 'none' }}
                    />
                  </label>
                </div>
              </div>

              {isLoadingScope && (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 32,
                    textAlign: 'center',
                    color: '#64748b',
                  }}
                >
                  <Loader2 size={22} className="animate-spin" style={{ margin: '0 auto 8px' }} />
                  <div>Đang tải danh mục sản phẩm &amp; lô hàng của nhà cung cấp...</div>
                </div>
              )}

              {!isLoadingScope && !scope && (
                <div
                  style={{
                    flex: 1,
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 10,
                    padding: 32,
                    textAlign: 'center',
                    color: '#64748b',
                    border: '1px dashed #cbd5e1',
                    borderRadius: 10,
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ fontSize: 13.5, fontWeight: 600, color: '#334155' }}>
                    {suppliers.length === 0
                      ? 'Chưa có nhà cung cấp hàng hóa đang hoạt động cho cửa hàng này.'
                      : 'Không có dữ liệu phạm vi sản phẩm của nhà cung cấp.'}
                  </div>
                  {selectedSupplierId && (
                    <button
                      type="button"
                      className="po-btn po-btn-secondary"
                      onClick={() => setScopeReloadNonce((n) => n + 1)}
                    >
                      <RefreshCw size={14} />
                      <span>Tải lại dữ liệu</span>
                    </button>
                  )}
                </div>
              )}

              {scope && !isLoadingScope && (
                <div
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 12,
                    flex: 1,
                    minHeight: 0,
                    overflow: 'hidden',
                  }}
                >
                  {/* Bảng A: Sản phẩm nhập thêm (đã loại trừ các SP đang có ở bảng B) */}
                  <div
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: 10,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      flex: 1,
                      minHeight: 0,
                    }}
                  >
                    <div
                      style={{
                        padding: '10px 14px',
                        background: '#f0fdfa',
                        borderBottom: '1px solid #ccfbf1',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#0f766e' }}>
                        A. Sản phẩm cần nhập thêm của {scope.supplierName} (
                        {visibleSelectedRestockIds.size}/{allRestockPool.length} đã chọn)
                      </div>
                      {filteredOtherProducts.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowOtherProducts((v) => !v)}
                          style={{
                            fontSize: 12,
                            color: '#0f766e',
                            background: '#ffffff',
                            border: '1px solid #99f6e4',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontWeight: 600,
                          }}
                        >
                          <Plus size={13} />
                          <span>
                            {showOtherProducts
                              ? 'Chỉ hiện hàng sắp hết'
                              : `Thêm SP khác của NCC (${filteredOtherProducts.length})`}
                          </span>
                        </button>
                      )}
                    </div>

                    <div style={{ flex: 1, minHeight: 0, overflowX: 'auto', overflowY: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                        <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                          <tr style={{ background: '#f8fafc', color: '#475569' }}>
                            <th style={{ ...nowrapThLeft, width: 44 }}>
                              <input
                                type="checkbox"
                                checked={allDisplayedRestockSelected}
                                disabled={displayedRestockPool.length === 0}
                                onChange={toggleAllDisplayedRestock}
                                title="Chọn / bỏ chọn tất cả dòng đang hiển thị ở Bảng A"
                              />
                            </th>
                            <th style={nowrapThLeft}>Mã hàng</th>
                            <th style={nowrapThLeft}>Tên sản phẩm</th>
                            <th style={nowrapThLeft}>ĐVT cơ bản</th>
                            <th style={nowrapThRight}>Tồn khả dụng</th>
                            <th style={nowrapThRight}>Tồn tối thiểu</th>
                            <th style={nowrapThRight}>Gợi ý nhập</th>
                            <th style={nowrapThRight}>Giá sỉ NCC</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedRestockPool.length === 0 ? (
                            <tr>
                              <td
                                colSpan={8}
                                style={{ padding: 16, textAlign: 'center', color: '#64748b' }}
                              >
                                {normalizedScopeQuery
                                  ? 'Không tìm thấy sản phẩm phù hợp với từ khóa tìm kiếm.'
                                  : allBatchPool.length === 0 && filteredOtherProducts.length > 0
                                    ? 'Hiện chưa có sản phẩm nào dưới mức tồn tối thiểu. Bấm "+ Thêm SP khác của NCC" nếu muốn chọn nhập bổ sung chủ động.'
                                    : allBatchPool.length === 0
                                      ? `Hiện chưa có sản phẩm cần nhập bổ sung của ${scope.supplierName}.`
                                      : 'Không có sản phẩm cần nhập thêm riêng ngoài danh sách đổi/trả ở bảng B.'}
                              </td>
                            </tr>
                          ) : (
                            displayedRestockPool.map((item) => (
                              <tr key={item.productId} style={{ borderTop: '1px solid #f1f5f9' }}>
                                <td style={{ padding: '7px 12px' }}>
                                  <input
                                    type="checkbox"
                                    checked={visibleSelectedRestockIds.has(item.productId)}
                                    onChange={() => toggleRestock(item.productId)}
                                  />
                                </td>
                                <td style={{ padding: '7px 10px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                  {item.productCode}
                                </td>
                                <td style={{ padding: '7px 10px' }}>
                                  {item.productName}{' '}
                                  {!item.isLowStock && (
                                    <span
                                      style={{
                                        fontSize: 11,
                                        padding: '1px 6px',
                                        borderRadius: 4,
                                        background: '#e2e8f0',
                                        color: '#475569',
                                      }}
                                    >
                                      Đủ tồn
                                    </span>
                                  )}
                                </td>
                                <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>
                                  {item.baseUnit}
                                </td>
                                <td
                                  style={{
                                    padding: '7px 10px',
                                    textAlign: 'right',
                                    fontWeight: 700,
                                    color: item.isLowStock ? '#dc2626' : '#0f172a',
                                  }}
                                >
                                  {item.availableQty}
                                </td>
                                <td style={{ padding: '7px 10px', textAlign: 'right' }}>
                                  {item.minStock}
                                </td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 600 }}>
                                  {item.suggestedRestockQty}
                                </td>
                                <td style={{ padding: '7px 10px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                                  {formatVnd(item.agreedUnitPrice)}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Bảng B: Lô hàng cận hạn / đổi trả */}
                  <div
                    style={{
                      border: '1px solid #fde68a',
                      borderRadius: 10,
                      overflow: 'hidden',
                      display: 'flex',
                      flexDirection: 'column',
                      flex: 1,
                      minHeight: 0,
                    }}
                  >
                    <div
                      style={{
                        padding: '10px 14px',
                        background: '#fffbeb',
                        borderBottom: '1px solid #fde68a',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 13, color: '#92400e' }}>
                        B. Lô hàng cận hạn / đổi trả của {scope.supplierName} (
                        {visibleSelectedBatchIds.size}/{allBatchPool.length} đã chọn)
                      </div>
                      {(scope.otherReturnableBatches?.length ?? 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => setShowOtherBatches((v) => !v)}
                          style={{
                            fontSize: 12,
                            color: '#92400e',
                            background: '#ffffff',
                            border: '1px solid #fcd34d',
                            borderRadius: 6,
                            padding: '4px 10px',
                            cursor: 'pointer',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                            fontWeight: 600,
                          }}
                        >
                          <Plus size={13} />
                          <span>
                            {showOtherBatches
                              ? 'Chỉ hiện lô cận hạn'
                              : `Hiện thêm lô/tồn khác đang có (${scope.otherReturnableBatches?.length || 0})`}
                          </span>
                        </button>
                      )}
                    </div>
                    <div style={{ flex: 1, minHeight: 0, overflowX: 'auto', overflowY: 'auto' }}>
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12.5 }}>
                        <thead style={{ position: 'sticky', top: 0, zIndex: 1 }}>
                          <tr style={{ background: '#fefce8', color: '#713f12' }}>
                            <th style={{ ...nowrapThLeft, width: 44 }}>
                              <input
                                type="checkbox"
                                checked={allDisplayedBatchesSelected}
                                disabled={displayedBatchPool.length === 0}
                                onChange={toggleAllDisplayedBatches}
                                title="Chọn / bỏ chọn tất cả lô đang hiển thị ở Bảng B"
                              />
                            </th>
                            <th style={nowrapThLeft}>Mã hàng</th>
                            <th style={nowrapThLeft}>Tên sản phẩm</th>
                            <th style={nowrapThLeft}>Mã lô</th>
                            <th style={nowrapThLeft}>HSD</th>
                            <th style={nowrapThRight}>Thời hạn còn lại</th>
                            <th style={nowrapThRight}>Tối đa đổi/trả</th>
                          </tr>
                        </thead>
                        <tbody>
                          {displayedBatchPool.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                style={{ padding: 16, textAlign: 'center', color: '#64748b' }}
                              >
                                {normalizedScopeQuery
                                  ? 'Không tìm thấy lô hàng phù hợp với từ khóa tìm kiếm.'
                                  : `Không có lô hàng cận hạn nào của ${scope.supplierName} (theo ngưỡng cận hạn từng sản phẩm).`}
                              </td>
                            </tr>
                          ) : (
                            displayedBatchPool.map((b) => {
                              const prodMeta = productMetaById.get(b.productId);
                              const thresholdDays =
                                b.nearExpiryThresholdDays && b.nearExpiryThresholdDays > 0
                                  ? b.nearExpiryThresholdDays
                                  : 30;
                              return (
                                <tr key={b.branchStockId} style={{ borderTop: '1px solid #fef3c7' }}>
                                  <td style={{ padding: '7px 12px' }}>
                                    <input
                                      type="checkbox"
                                      checked={visibleSelectedBatchIds.has(b.branchStockId)}
                                      onChange={() => toggleBatch(b.branchStockId)}
                                    />
                                  </td>
                                  <td style={{ padding: '7px 10px', fontWeight: 600, whiteSpace: 'nowrap' }}>
                                    {b.productCode}
                                  </td>
                                  <td style={{ padding: '7px 10px' }}>
                                    <div>
                                      {b.productName}{' '}
                                      {prodMeta?.isLowStock && (
                                        <span
                                          style={{
                                            fontSize: 11,
                                            padding: '1px 6px',
                                            borderRadius: 4,
                                            background: '#fef2f2',
                                            color: '#dc2626',
                                            border: '1px solid #fecaca',
                                            fontWeight: 600,
                                          }}
                                        >
                                          Sắp hết hàng (gợi ý nhập +{prodMeta.suggestedRestockQty}{' '}
                                          {b.baseUnit})
                                        </span>
                                      )}
                                    </div>
                                    {b.hasMultipleSuppliers && (
                                      <div
                                        style={{
                                          marginTop: 2,
                                          fontSize: 11,
                                          color: '#b45309',
                                          fontWeight: 600,
                                        }}
                                      >
                                        ⚠️ SP nhiều NCC — chỉ đổi đúng lô này (tối đa{' '}
                                        {b.maxReturnableQty} {b.baseUnit})
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ padding: '7px 10px', fontFamily: 'monospace', whiteSpace: 'nowrap' }}>
                                    {b.batchCode}
                                  </td>
                                  <td style={{ padding: '7px 10px', whiteSpace: 'nowrap' }}>
                                    {b.expiryDate ? toDateInputVal(b.expiryDate) : 'Không HSD'}
                                  </td>
                                  <td
                                    style={{
                                      padding: '7px 10px',
                                      textAlign: 'right',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                      color:
                                        !b.expiryDate || b.daysLeft > thresholdDays
                                          ? '#475569'
                                          : b.daysLeft < 0
                                            ? '#dc2626'
                                            : '#d97706',
                                    }}
                                  >
                                    <div>
                                      {!b.expiryDate
                                        ? 'Tồn thường'
                                        : b.daysLeft < 0
                                          ? `Quá hạn ${Math.abs(b.daysLeft)} ngày`
                                          : b.daysLeft === 0
                                            ? 'Hết hạn hôm nay'
                                            : `${b.daysLeft} ngày`}
                                    </div>
                                    {b.expiryDate && (
                                      <div style={{ fontSize: 10.5, fontWeight: 500, color: '#94a3b8' }}>
                                        Ngưỡng cận hạn: ≤ {thresholdDays} ngày
                                      </div>
                                    )}
                                  </td>
                                  <td style={{ padding: '7px 10px', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                                    {b.maxReturnableQty} {b.baseUnit}
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {step === 'PREVIEW' && preview && (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 12,
                minHeight: 0,
                flex: 1,
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 8,
                  flexShrink: 0,
                }}
              >
                <button type="button" className="po-btn po-btn-secondary" onClick={() => setStep('SCOPE')}>
                  <ArrowLeft size={14} />
                  <span>Quay lại chọn phạm vi</span>
                </button>

                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="po-btn po-btn-secondary"
                    onClick={handleReprintFromPreview}
                  >
                    <Printer size={14} />
                    <span>In lại phiếu giấy A4</span>
                  </button>

                  <label
                    className="po-btn po-btn-secondary"
                    style={{ cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 6 }}
                  >
                    <Upload size={14} />
                    <span>Upload file Excel</span>
                    <input
                      type="file"
                      accept=".xlsx"
                      onChange={handleUploadExcel}
                      style={{ display: 'none' }}
                    />
                  </label>

                  <button
                    type="button"
                    className="po-btn po-btn-secondary"
                    onClick={handleRevalidateLines}
                    disabled={isProcessing}
                  >
                    <RefreshCw size={14} />
                    <span>Kiểm tra hợp lệ</span>
                  </button>
                </div>
              </div>

              {preview.globalErrors.length > 0 && (
                <div
                  style={{
                    padding: '10px 14px',
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    borderRadius: 8,
                    color: '#991b1b',
                    fontSize: 12.5,
                    flexShrink: 0,
                  }}
                >
                  {preview.globalErrors.map((g, idx) => (
                    <div key={idx}>• {g}</div>
                  ))}
                </div>
              )}

              {/* Lưới nhập liệu & đối soát từ phiếu giấy / Excel (chỉ scroll trong bảng) */}
              <div
                style={{
                  border: '1px solid #cbd5e1',
                  borderRadius: 10,
                  overflowX: 'auto',
                  overflowY: 'auto',
                  minHeight: 0,
                  flex: 1,
                }}
              >
                <table style={{ width: '100%', minWidth: 1200, borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead style={{ position: 'sticky', top: 0, zIndex: 2 }}>
                    <tr style={{ background: '#0f766e', color: '#fff' }}>
                      <th style={nowrapThLeft}>TT</th>
                      <th style={nowrapThLeft}>Loại</th>
                      <th style={nowrapThLeft}>Sản phẩm / Lô hiện có</th>
                      <th style={nowrapThLeft}>ĐVT</th>
                      <th style={nowrapThLeft}>SL nhập</th>
                      <th style={nowrapThLeft}>Giá nhập</th>
                      <th style={nowrapThLeft}>SL thu hồi</th>
                      <th style={nowrapThLeft}>SL đổi bù</th>
                      <th style={nowrapThLeft}>HSD hàng nhận</th>
                      <th style={nowrapThLeft}>CH bù NCC</th>
                      <th style={nowrapThLeft}>NCC bù CH</th>
                      <th style={nowrapThRight}>Thành tiền</th>
                    </tr>
                  </thead>
                  <tbody>
                    {preview.rows.map((row, idx) => {
                      const edit = editableLines[idx] || {
                        rowNumber: row.rowNumber,
                        lineType: row.lineType === 'EXCHANGE' ? 'EXCHANGE' : 'RESTOCK',
                        productId: row.productId,
                        productCode: row.productCode,
                        branchStockId: row.branchStockId,
                        oldBatchCode: row.oldBatchCode,
                        restockQty: row.restockQty,
                        importUnitPrice: row.importUnitPrice,
                        newExpiryDate: row.newExpiryDate,
                        returnQty: row.returnQty,
                        exchangeReceivedQty: row.exchangeReceivedQty,
                        exchangeNewExpiryDate: row.exchangeNewExpiryDate,
                        exchangeFeeOrDiff: row.exchangeFeeOrDiff,
                        note: row.note,
                        unitOptions: row.unitOptions,
                      };
                      const isExchangePrimary = edit.lineType === 'EXCHANGE';
                      const canReturnFromShelf = row.maxReturnableQty > 0;
                      const unitOptions = resolveUnitOptions(
                        row.baseUnit,
                        row.unitOptions && row.unitOptions.length > 0
                          ? row.unitOptions
                          : edit.unitOptions
                      );
                      const selectedUnit =
                        unitOptions.find(
                          (u) =>
                            (edit.selectedUnitName || '').trim().toLowerCase() ===
                            u.unitName.trim().toLowerCase()
                        ) || resolveDefaultUnit(row.baseUnit, unitOptions);
                      const selectedRate = normalizeRate(selectedUnit.conversionRate);
                      const displayMaxReturnable = qtyToDisplay(row.maxReturnableQty, selectedRate);
                      const storePaysSupplier = Math.max(0, Number(edit.exchangeFeeOrDiff) || 0);
                      const supplierPaysStore = Math.max(0, -(Number(edit.exchangeFeeOrDiff) || 0));
                      const productMeta = row.productId
                        ? productMetaById.get(row.productId)
                        : undefined;
                      const diag = evaluateRowDiagnostics(
                        row,
                        edit,
                        productMeta,
                        cumulativeReturnByStock,
                        todayVnStr,
                        !isPreviewDirty
                      );
                      const bg =
                        diag.level === 'ERROR'
                          ? '#fef2f2'
                          : diag.level === 'WARNING'
                            ? '#fffbeb'
                            : diag.level === 'OK'
                              ? '#f0fdf4'
                              : '#ffffff';
                      const linePayable =
                        (Number(edit.restockQty) || 0) * (Number(edit.importUnitPrice) || 0) +
                        (Number(edit.exchangeFeeOrDiff) || 0);

                      return (
                        <tr
                          key={`${row.rowNumber}-${idx}`}
                          style={{ background: bg, borderTop: '1px solid #e2e8f0', verticalAlign: 'top' }}
                        >
                          <td style={{ padding: '8px 10px', fontWeight: 700 }}>{idx + 1}</td>
                          <td style={{ padding: '8px 10px', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {isExchangePrimary ? (
                              <span style={{ color: '#b45309' }}>ĐỔI/TRẢ</span>
                            ) : (
                              <span style={{ color: '#0f766e' }}>NHẬP MỚI</span>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px', minWidth: 230, maxWidth: 320 }}>
                            <div style={{ fontWeight: 700 }}>{row.productCode}</div>
                            <div>{row.productName}</div>
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>
                              {canReturnFromShelf
                                ? `${row.oldBatchCode ? `Lô: ${row.oldBatchCode}${row.oldExpiryDate ? ` (HSD ${toDateInputVal(row.oldExpiryDate)})` : ''} • ` : ''}Tồn kệ tối đa đổi: ${displayMaxReturnable} ${selectedUnit.unitName}`
                                : 'Tồn kệ hiện tại: 0 (chưa có hàng cũ để thu hồi)'}
                            </div>
                            {selectedRate !== 1 &&
                              ((Number(edit.restockQty) || 0) > 0 ||
                                (Number(edit.returnQty) || 0) > 0 ||
                                (Number(edit.exchangeReceivedQty) || 0) > 0) && (
                                <div style={{ fontSize: 11, color: '#0f766e', marginTop: 2 }}>
                                  Quy đổi ĐVT cơ bản: nhập {edit.restockQty} • thu hồi{' '}
                                  {edit.returnQty} • đổi bù {edit.exchangeReceivedQty}{' '}
                                  {row.baseUnit}
                                </div>
                              )}
                            {diag.errors.length > 0 && (
                              <div
                                style={{
                                  marginTop: 5,
                                  padding: '4px 7px',
                                  borderRadius: 6,
                                  background: '#fee2e2',
                                  border: '1px solid #fca5a5',
                                  color: '#b91c1c',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 2,
                                }}
                              >
                                {diag.errors.map((msg, mIdx) => (
                                  <div
                                    key={mIdx}
                                    style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}
                                  >
                                    <AlertCircle size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                                    <span>{msg}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                            {diag.warnings.length > 0 && (
                              <div
                                style={{
                                  marginTop: 4,
                                  padding: '4px 7px',
                                  borderRadius: 6,
                                  background: '#fef3c7',
                                  border: '1px solid #fcd34d',
                                  color: '#92400e',
                                  fontSize: 11,
                                  fontWeight: 600,
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: 2,
                                }}
                              >
                                {diag.warnings.map((msg, mIdx) => (
                                  <div
                                    key={mIdx}
                                    style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}
                                  >
                                    <AlertTriangle size={12} style={{ flexShrink: 0, marginTop: 2 }} />
                                    <span>{msg}</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                            {unitOptions.length > 1 ? (
                              <div>
                                <select
                                  value={selectedUnit.unitName}
                                  onChange={(e) => {
                                    const nextUnit =
                                      unitOptions.find((u) => u.unitName === e.target.value) ||
                                      unitOptions[0];
                                    updateEditableField(
                                      idx,
                                      {
                                        unitOptions,
                                        selectedUnitName: nextUnit.unitName,
                                        selectedConversionRate: nextUnit.conversionRate,
                                      },
                                      false
                                    );
                                  }}
                                  style={{
                                    minWidth: 108,
                                    padding: '5px 6px',
                                    borderRadius: 6,
                                    border: '1px solid #cbd5e1',
                                    background: '#fff',
                                    fontWeight: 600,
                                  }}
                                >
                                  {unitOptions.map((u) => (
                                    <option key={`${row.productCode}-${u.unitName}`} value={u.unitName}>
                                      {u.unitName}
                                      {u.conversionRate !== 1 ? ` (×${u.conversionRate})` : ''}
                                    </option>
                                  ))}
                                </select>
                                {selectedRate !== 1 && (
                                  <div style={{ fontSize: 10.5, color: '#64748b', marginTop: 2 }}>
                                    1 {selectedUnit.unitName} = {selectedRate} {row.baseUnit}
                                  </div>
                                )}
                              </div>
                            ) : (
                              selectedUnit.unitName
                            )}
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={qtyToDisplay(edit.restockQty, selectedRate)}
                              onChange={(e) =>
                                updateEditableField(idx, {
                                  restockQty: qtyToBase(
                                    sanitizeNonNegativeNumber(e.target.value),
                                    selectedRate
                                  ),
                                })
                              }
                              style={{
                                width: 72,
                                padding: '5px 6px',
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                              }}
                            />
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              value={priceToDisplay(edit.importUnitPrice, selectedRate)}
                              onChange={(e) =>
                                updateEditableField(idx, {
                                  importUnitPrice: priceToBase(
                                    sanitizeNonNegativeNumber(e.target.value),
                                    selectedRate
                                  ),
                                })
                              }
                              style={{
                                width: 92,
                                padding: '5px 6px',
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: '#fff',
                              }}
                            />
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              max={canReturnFromShelf ? displayMaxReturnable : 0}
                              disabled={!canReturnFromShelf}
                              title={
                                canReturnFromShelf
                                  ? `Nhập số lượng thu hồi (tối đa ${displayMaxReturnable} ${selectedUnit.unitName})`
                                  : 'Sản phẩm hiện có tồn = 0 tại cửa hàng nên không có hàng cũ để thu hồi'
                              }
                              value={qtyToDisplay(edit.returnQty, selectedRate)}
                              onChange={(e) =>
                                updateEditableField(idx, {
                                  returnQty: qtyToBase(
                                    sanitizeNonNegativeNumber(e.target.value),
                                    selectedRate
                                  ),
                                })
                              }
                              style={{
                                width: 72,
                                padding: '5px 6px',
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: canReturnFromShelf ? '#fff' : '#f1f5f9',
                                color: canReturnFromShelf ? '#0f172a' : '#94a3b8',
                                cursor: canReturnFromShelf ? 'text' : 'not-allowed',
                              }}
                            />
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            <input
                              type="number"
                              min={0}
                              step="any"
                              disabled={!canReturnFromShelf}
                              title={
                                canReturnFromShelf
                                  ? 'Nhập số lượng hàng mới Sales giao bù cho phần thu hồi'
                                  : 'Sản phẩm hiện có tồn = 0 tại cửa hàng nên không có hàng cũ để đổi bù'
                              }
                              value={qtyToDisplay(edit.exchangeReceivedQty, selectedRate)}
                              onChange={(e) =>
                                updateEditableField(idx, {
                                  exchangeReceivedQty: qtyToBase(
                                    sanitizeNonNegativeNumber(e.target.value),
                                    selectedRate
                                  ),
                                })
                              }
                              style={{
                                width: 72,
                                padding: '5px 6px',
                                borderRadius: 6,
                                border: '1px solid #cbd5e1',
                                background: canReturnFromShelf ? '#fff' : '#f1f5f9',
                                color: canReturnFromShelf ? '#0f172a' : '#94a3b8',
                                cursor: canReturnFromShelf ? 'text' : 'not-allowed',
                              }}
                            />
                          </td>
                          <td style={{ padding: '8px 10px' }}>
                            {row.hasBatches ? (
                              (() => {
                                const hasIncomingGoods =
                                  (Number(edit.restockQty) || 0) > 0 ||
                                  (Number(edit.exchangeReceivedQty) || 0) > 0;
                                const receivedExpiryValue = toDateInputVal(
                                  edit.newExpiryDate || edit.exchangeNewExpiryDate
                                );
                                return (
                                  <input
                                    type="date"
                                    disabled={!hasIncomingGoods}
                                    value={receivedExpiryValue}
                                    title={
                                      hasIncomingGoods && !receivedExpiryValue
                                        ? 'Nhập HSD cho lô hàng nhận (áp dụng cho hàng nhập thêm / đổi bù)'
                                        : undefined
                                    }
                                    onChange={(e) => {
                                      const nextDate = e.target.value || null;
                                      updateEditableField(idx, {
                                        newExpiryDate: nextDate,
                                        exchangeNewExpiryDate: nextDate,
                                      });
                                    }}
                                    style={{
                                      padding: '4px 6px',
                                      borderRadius: 6,
                                      border:
                                        hasIncomingGoods && !receivedExpiryValue
                                          ? '1.5px solid #f59e0b'
                                          : '1px solid #cbd5e1',
                                      background: hasIncomingGoods ? '#fff' : '#f1f5f9',
                                    }}
                                  />
                                );
                              })()
                            ) : (
                              <span style={{ color: '#94a3b8' }}>Không HSD</span>
                            )}
                          </td>
                          <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="number"
                                disabled={!canReturnFromShelf}
                                min={0}
                                step="any"
                                title="Số tiền cửa hàng trả thêm / bù thêm cho NCC (lưu số dương)"
                                value={storePaysSupplier}
                                onChange={(e) => {
                                  const val = sanitizeNonNegativeNumber(e.target.value);
                                  updateEditableField(idx, {
                                    exchangeFeeOrDiff: val,
                                  });
                                }}
                                style={{
                                  width: 84,
                                  padding: '5px 6px',
                                  borderRadius: 6,
                                  border: '1px solid #cbd5e1',
                                  background: canReturnFromShelf ? '#fff' : '#f1f5f9',
                                  color: canReturnFromShelf ? '#0f172a' : '#94a3b8',
                                }}
                              />
                              <span
                                style={{
                                  fontWeight: 600,
                                  color: canReturnFromShelf ? '#475569' : '#94a3b8',
                                }}
                              >
                                đ
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: '8px 10px', whiteSpace: 'nowrap' }}>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                              <input
                                type="number"
                                disabled={!canReturnFromShelf}
                                min={0}
                                step="any"
                                title="Số tiền NCC giảm trừ / bù lại cho cửa hàng (tự map thành số âm gửi backend)"
                                value={supplierPaysStore}
                                onChange={(e) => {
                                  const val = sanitizeNonNegativeNumber(e.target.value);
                                  updateEditableField(idx, {
                                    exchangeFeeOrDiff: val === 0 ? 0 : -val,
                                  });
                                }}
                                style={{
                                  width: 84,
                                  padding: '5px 6px',
                                  borderRadius: 6,
                                  border: '1px solid #cbd5e1',
                                  background: canReturnFromShelf ? '#fff' : '#f1f5f9',
                                  color: canReturnFromShelf ? '#0f172a' : '#94a3b8',
                                }}
                              />
                              <span
                                style={{
                                  fontWeight: 600,
                                  color: canReturnFromShelf ? '#475569' : '#94a3b8',
                                }}
                              >
                                đ
                              </span>
                            </div>
                          </td>
                          <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                            {formatVnd(linePayable)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {step === 'PAYMENT' && preview && (() => {
            const absNet = Math.round(Math.abs(netPayable));
            const isZeroNet = absNet < 1;
            const effectiveSettled =
              isZeroNet || paymentMethod === 'AP'
                ? 0
                : Math.min(absNet, Math.max(0, Math.round(paidAmount || 0)));
            const debtDelta =
              isZeroNet
                ? 0
                : netPayable > 0
                  ? netPayable - effectiveSettled
                  : netPayable + effectiveSettled;
            const selectedAccount = matchingCashAccounts.find((a) => a.id === selectedCashAccountId);
            const isInsufficientCash =
              !isZeroNet &&
              paymentMethod !== 'AP' &&
              netPayable > 0 &&
              effectiveSettled > 0 &&
              selectedAccount != null &&
              effectiveSettled > selectedAccount.currentBalance;

            return (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 14,
                  minHeight: 0,
                  overflowY: 'auto',
                  paddingRight: 4,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                  }}
                >
                  <button type="button" className="po-btn po-btn-secondary" onClick={() => setStep('PREVIEW')}>
                    <ArrowLeft size={14} />
                    <span>Quay lại nhập số liệu</span>
                  </button>
                </div>

                {preview.globalErrors.length > 0 && (
                  <div
                    style={{
                      padding: '10px 14px',
                      background: '#fef2f2',
                      border: '1px solid #fecaca',
                      borderRadius: 8,
                      color: '#991b1b',
                      fontSize: 12.5,
                    }}
                  >
                    {preview.globalErrors.map((g, idx) => (
                      <div key={idx}>• {g}</div>
                    ))}
                  </div>
                )}

                {/* Khối đối soát tài chính thời gian thực */}
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: 12,
                    background: '#f8fafc',
                    padding: 14,
                    borderRadius: 10,
                    border: '1px solid #cbd5e1',
                  }}
                >
                  <div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Tổng giá trị hàng nhập thêm</div>
                    <div style={{ fontSize: 18, fontWeight: 700, color: '#0f172a' }}>
                      {formatVnd(liveFinancials.totalRestockAmount)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Phụ thu / Chênh lệch đổi trả</div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 700,
                        color:
                          liveFinancials.totalExchangeAdjustment > 0
                            ? '#dc2626'
                            : liveFinancials.totalExchangeAdjustment < 0
                              ? '#16a34a'
                              : '#0f172a',
                      }}
                    >
                      {liveFinancials.totalExchangeAdjustment > 0 ? '+' : ''}
                      {formatVnd(liveFinancials.totalExchangeAdjustment)}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>
                      {netPayable >= 0 ? 'Tổng thực tế cần thanh toán / ghi nợ' : 'Tổng NCC giảm nợ / hoàn lại'}
                    </div>
                    <div style={{ fontSize: 20, fontWeight: 800, color: '#0f766e' }}>
                      {formatVnd(Math.abs(netPayable))}
                    </div>
                  </div>
                  <div>
                    <div style={{ fontSize: 12, color: '#64748b' }}>Công nợ phát sinh lần này</div>
                    <div
                      style={{
                        fontSize: 18,
                        fontWeight: 700,
                        color:
                          Math.abs(debtDelta) < 1
                            ? '#334155'
                            : debtDelta > 0
                              ? '#dc2626'
                              : '#16a34a',
                      }}
                    >
                      {Math.abs(debtDelta) < 1
                        ? isZeroNet
                          ? '0đ (Đổi ngang giá)'
                          : '0đ (Đã thanh toán hết)'
                        : `${debtDelta > 0 ? '+' : ''}${formatVnd(debtDelta)}`}
                    </div>
                  </div>
                </div>

                {isZeroNet ? (
                  <div
                    style={{
                      padding: '12px 14px',
                      borderRadius: 10,
                      background: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      color: '#166534',
                      fontSize: 13,
                      fontWeight: 600,
                    }}
                  >
                    Đổi hàng ngang giá (0đ) — không phát sinh thanh toán Sổ quỹ hay biến động công nợ NCC.
                  </div>
                ) : (
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                      gap: 12,
                      padding: 14,
                      borderRadius: 10,
                      border: '1px solid #e2e8f0',
                      background: '#ffffff',
                    }}
                  >
                    <div>
                      <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                        Hình thức thanh toán
                      </label>
                      <select
                        value={paymentMethod}
                        onChange={(e) => {
                          const next = e.target.value as 'AP' | 'CASH' | 'BANK';
                          setPaymentMethod(next);
                          if (next !== 'AP' && paidAmount <= 0) {
                            setPaidAmount(absNet);
                          }
                        }}
                        style={{
                          width: '100%',
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid #cbd5e1',
                          fontSize: 13,
                          fontWeight: 600,
                        }}
                      >
                        {netPayable >= 0 ? (
                          <>
                            <option value="AP">Ghi nợ công nợ NCC (100%)</option>
                            <option value="CASH">Trả ngay — Tiền mặt (Sổ quỹ)</option>
                            <option value="BANK">Trả ngay — Chuyển khoản (Sổ quỹ)</option>
                          </>
                        ) : (
                          <>
                            <option value="AP">Giảm trừ công nợ NCC (100%)</option>
                            <option value="CASH">NCC hoàn tiền mặt tại quầy (Sổ quỹ)</option>
                            <option value="BANK">NCC hoàn tiền chuyển khoản (Sổ quỹ)</option>
                          </>
                        )}
                      </select>
                    </div>

                    {paymentMethod !== 'AP' && (
                      <>
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              marginBottom: 4,
                            }}
                          >
                            <label style={{ fontSize: 12, fontWeight: 700 }}>
                              {netPayable > 0 ? 'Số tiền trả ngay (hỗ trợ trả 1 phần)' : 'Số tiền NCC hoàn ngay'}
                            </label>
                            <div style={{ display: 'inline-flex', gap: 4 }}>
                              <button
                                type="button"
                                onClick={() => setPaidAmount(Math.round(absNet / 2))}
                                style={{
                                  fontSize: 11,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  border: '1px solid #cbd5e1',
                                  background: '#f8fafc',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                50%
                              </button>
                              <button
                                type="button"
                                onClick={() => setPaidAmount(absNet)}
                                style={{
                                  fontSize: 11,
                                  padding: '1px 6px',
                                  borderRadius: 4,
                                  border: '1px solid #99f6e4',
                                  background: '#f0fdfa',
                                  color: '#0f766e',
                                  cursor: 'pointer',
                                  fontWeight: 600,
                                }}
                              >
                                100%
                              </button>
                            </div>
                          </div>
                          <input
                            type="number"
                            min={0}
                            max={absNet}
                            step={1000}
                            value={paidAmount}
                            onChange={(e) => {
                              const raw = sanitizeNonNegativeNumber(e.target.value);
                              setPaidAmount(Math.min(absNet, Math.round(raw)));
                            }}
                            style={{
                              width: '100%',
                              padding: '8px 10px',
                              borderRadius: 8,
                              border: '1px solid #cbd5e1',
                              fontSize: 13,
                              fontWeight: 700,
                              color: '#0f766e',
                            }}
                          />
                          {effectiveSettled < absNet && (
                            <div style={{ fontSize: 11, color: '#64748b', marginTop: 3 }}>
                              Phần còn lại ({formatVnd(absNet - effectiveSettled)}) sẽ tự động{' '}
                              {netPayable > 0 ? 'ghi vào Công nợ NCC.' : 'giảm trừ Công nợ NCC.'}
                            </div>
                          )}
                        </div>

                        <div>
                          <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                            {netPayable > 0 ? 'Tài khoản quỹ xuất chi *' : 'Tài khoản quỹ nhận tiền *'}
                          </label>
                          <select
                            value={selectedCashAccountId}
                            onChange={(e) => setSelectedCashAccountId(e.target.value)}
                            disabled={isLoadingCashAccounts || matchingCashAccounts.length === 0}
                            style={{
                              width: '100%',
                              padding: '8px 10px',
                              borderRadius: 8,
                              border: isInsufficientCash ? '1.5px solid #dc2626' : '1px solid #cbd5e1',
                              fontSize: 13,
                              fontWeight: 600,
                            }}
                          >
                            {isLoadingCashAccounts ? (
                              <option value="">Đang tải tài khoản quỹ...</option>
                            ) : matchingCashAccounts.length === 0 ? (
                              <option value="">
                                {paymentMethod === 'CASH'
                                  ? 'Chưa có tài khoản Tiền mặt đang hoạt động'
                                  : 'Chưa có tài khoản Ngân hàng đang hoạt động'}
                              </option>
                            ) : (
                              matchingCashAccounts.map((acc) => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.accountName} — Số dư: {formatVnd(acc.currentBalance)}
                                </option>
                              ))
                            )}
                          </select>
                          {isInsufficientCash && selectedAccount && (
                            <div style={{ fontSize: 11.5, color: '#dc2626', fontWeight: 600, marginTop: 3 }}>
                              ⚠️ Số dư không đủ để chi {formatVnd(effectiveSettled)} (thiếu{' '}
                              {formatVnd(effectiveSettled - selectedAccount.currentBalance)}).
                            </div>
                          )}
                        </div>
                      </>
                    )}
                  </div>
                )}

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                    gap: 12,
                  }}
                >
                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                      Số phiếu giấy / Mã tham chiếu
                    </label>
                    <input
                      type="text"
                      placeholder="VD: PG-VNM-2711"
                      value={referenceNo}
                      onChange={(e) => setReferenceNo(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 13,
                      }}
                    />
                  </div>

                  <div>
                    <label style={{ display: 'block', fontSize: 12, fontWeight: 700, marginBottom: 4 }}>
                      Ghi chú giao dịch
                    </label>
                    <input
                      type="text"
                      placeholder="Ghi chú thêm nếu có..."
                      value={visitNote}
                      onChange={(e) => setVisitNote(e.target.value)}
                      style={{
                        width: '100%',
                        padding: '8px 10px',
                        borderRadius: 8,
                        border: '1px solid #cbd5e1',
                        fontSize: 13,
                      }}
                    />
                  </div>
                </div>
              </div>
            );
          })()}

          {step === 'DONE' && doneResult && (() => {
            const settled = Number(doneResult.settledAmount || 0);
            const debtChange =
              doneResult.netPayableAmount > 0
                ? doneResult.netPayableAmount - settled
                : doneResult.netPayableAmount + settled;
            return (
              <div style={{ padding: '24px 12px', textAlign: 'center' }}>
                <CheckCircle2 size={48} color="#16a34a" style={{ margin: '0 auto 12px' }} />
                <h3 style={{ fontSize: 18, fontWeight: 800, color: '#0f172a', marginBottom: 6 }}>
                  Đã hoàn tất cập nhật Tồn kho, Lô FEFO, Sổ quỹ &amp; Công nợ NCC!
                </h3>
                <p style={{ fontSize: 13.5, color: '#475569', marginBottom: 16 }}>
                  Toàn bộ dữ liệu nhập hàng bổ sung và đổi trả đã được ghi nhận đồng bộ.
                </p>
                <div
                  style={{
                    maxWidth: 520,
                    margin: '0 auto',
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 10,
                    padding: 16,
                    textAlign: 'left',
                    fontSize: 13,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  {doneResult.goodsReceiptCode && (
                    <div>
                      • Phiếu nhập kho trực tiếp: <strong>{doneResult.goodsReceiptCode}</strong>
                    </div>
                  )}
                  {doneResult.supplierReturnCode && (
                    <div>
                      • Phiếu đổi/trả hàng NCC: <strong>{doneResult.supplierReturnCode}</strong>
                    </div>
                  )}
                  <div>
                    • Tiền hàng nhập mới: <strong>{formatVnd(doneResult.totalRestockAmount)}</strong>
                  </div>
                  <div>
                    • Phụ thu / Bù trừ đổi trả:{' '}
                    <strong>{formatVnd(doneResult.totalExchangeAdjustment)}</strong>
                  </div>
                  {settled > 0 && (
                    <div>
                      • Đã {doneResult.netPayableAmount >= 0 ? 'thanh toán ngay' : 'nhận hoàn tiền ngay'} (đồng bộ Sổ quỹ):{' '}
                      <strong style={{ color: '#0f766e' }}>{formatVnd(settled)}</strong>
                    </div>
                  )}
                  <div>
                    • Công nợ phát sinh lần này:{' '}
                    <strong>
                      {Math.abs(debtChange) < 1
                        ? '0đ'
                        : `${debtChange > 0 ? '+' : ''}${formatVnd(debtChange)}`}
                    </strong>
                  </div>
                </div>
              </div>
            );
          })()}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid #e2e8f0',
            background: '#f8fafc',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
            flexShrink: 0,
          }}
        >
          <div style={{ fontSize: 12.5, color: '#64748b' }}>
            {step === 'SCOPE' && scope && (
              <span>
                Đã chọn:{' '}
                <strong style={{ color: '#0f172a' }}>
                  {visibleSelectedRestockIds.size} SP nhập thêm
                </strong>{' '}
                •{' '}
                <strong style={{ color: '#92400e' }}>
                  {visibleSelectedBatchIds.size} lô đổi/trả
                </strong>
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {step === 'SCOPE' && (
              <button
                type="button"
                onClick={handleOpenManualEntry}
                disabled={isProcessing || isLoadingScope || !scope || totalSelectedCount === 0}
                style={{
                  background: totalSelectedCount === 0 ? '#94a3b8' : '#0f766e',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor:
                    isProcessing || isLoadingScope || !scope || totalSelectedCount === 0
                      ? 'not-allowed'
                      : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
                title={
                  totalSelectedCount === 0
                    ? 'Vui lòng tick chọn ít nhất 1 sản phẩm hoặc lô hàng để tiếp tục'
                    : 'Chuyển sang bước nhập số lượng & đối soát'
                }
              >
                {isProcessing ? <Loader2 size={15} className="animate-spin" /> : <Edit3 size={15} />}
                <span>
                  Tiếp tục nhập số liệu{totalSelectedCount > 0 ? ` (${totalSelectedCount} dòng)` : ''}
                </span>
                <ArrowRight size={15} />
              </button>
            )}
            {step === 'PREVIEW' && (
              <button
                type="button"
                onClick={handleProceedToPayment}
                disabled={isProcessing}
                style={{
                  background: '#0f766e',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: isProcessing ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isProcessing && <Loader2 size={15} className="animate-spin" />}
                <span>Tiếp tục đến thanh toán</span>
                <ArrowRight size={15} />
              </button>
            )}
            {step === 'PAYMENT' && (
              <button
                type="button"
                onClick={handleConfirm}
                disabled={isProcessing}
                style={{
                  background: '#0f766e',
                  color: '#ffffff',
                  border: 'none',
                  borderRadius: 8,
                  padding: '9px 18px',
                  fontWeight: 700,
                  fontSize: 13.5,
                  cursor: isProcessing ? 'not-allowed' : 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                }}
              >
                {isProcessing && <Loader2 size={15} className="animate-spin" />}
                <span>Xác nhận hoàn tất &amp; Ghi sổ</span>
              </button>
            )}
            <button type="button" className="po-btn po-btn-secondary" onClick={onClose}>
              {step === 'DONE' ? 'Đóng' : 'Hủy'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
