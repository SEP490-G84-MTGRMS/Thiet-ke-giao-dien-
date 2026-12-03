import { register, type MockRequestContext } from '../router';
import { fail, find, insert, list, ok, paginate, registerSeed, saveDb, update } from '../db';
import { seedPurchasing } from '../seed/purchasing';

registerSeed(seedPurchasing);

// ─────────────────────────────────────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────────────────────────────────────

function findQueryValues(ctx: MockRequestContext, keys: string[]): string[] {
  const lowerKeys = new Set(keys.map((k) => k.toLowerCase()));
  const out: string[] = [];

  ctx.query.forEach((val, key) => {
    if (lowerKeys.has(key.toLowerCase()) && val !== undefined && val !== '') {
      out.push(val);
    }
  });

  if (out.length === 0 && ctx.queryObject) {
    for (const [k, v] of Object.entries(ctx.queryObject)) {
      if (!lowerKeys.has(k.toLowerCase()) || v === undefined || v === null || v === '') continue;
      if (Array.isArray(v)) {
        v.forEach((item) => {
          if (item !== undefined && item !== null && String(item) !== '') {
            out.push(String(item));
          }
        });
      } else {
        out.push(String(v));
      }
    }
  }

  return out;
}

function qStr(ctx: MockRequestContext, ...keys: string[]): string {
  const vals = findQueryValues(ctx, keys);
  return vals[0] ?? '';
}

function qArr(ctx: MockRequestContext, ...keys: string[]): string[] {
  return findQueryValues(ctx, keys);
}

function qNum(ctx: MockRequestContext, fallback: number, ...keys: string[]): number {
  const raw = qStr(ctx, ...keys);
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function qBool(ctx: MockRequestContext, ...keys: string[]): boolean | undefined {
  const raw = qStr(ctx, ...keys).toLowerCase();
  if (raw === 'true' || raw === '1') return true;
  if (raw === 'false' || raw === '0') return false;
  return undefined;
}

function normStatus(val: any): 'Active' | 'Inactive' {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === '2' || s === 'inactive' || s === 'discontinued') return 'Inactive';
  return 'Active';
}

function normSupplierType(val: any): 'Goods' | 'Service' | 'Both' {
  const s = String(val ?? '').trim().toLowerCase();
  if (s === '2' || s === 'service') return 'Service';
  if (s === '3' || s === 'both') return 'Both';
  return 'Goods';
}

function toDayLabel(days: string[]): string {
  const map: Record<string, string> = {
    Mon: 'T2',
    Tue: 'T3',
    Wed: 'T4',
    Thu: 'T5',
    Fri: 'T6',
    Sat: 'T7',
    Sun: 'CN',
  };
  return days.length ? days.map((d) => map[d] || d).join(', ') : '—';
}

function todayDateKey(): string {
  return new Date(Date.now() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

function addDaysKey(baseDate: string, offset: number): string {
  const d = new Date(`${baseDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return todayDateKey();
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

function nextCode(prefix: string, items: Array<{ code?: string }>): string {
  const datePart = todayDateKey().replace(/-/g, '');
  const seq = items.length + 1;
  return `${prefix}-${datePart}-${String(seq).padStart(3, '0')}`;
}

function getDefaultDeliveryConfig(supplierId: string) {
  return {
    id: `sdc-${supplierId}`,
    supplierId,
    minOrderQuantity: 1,
    activeDeliveryDays: [1, 2, 3, 4, 5, 6],
    cutoffDayOffset: 1,
    cutoffTime: '15:00',
    allowStoreEdit: true,
    editWindowType: 'BEFORE_CUTOFF',
    holidays: [],
  };
}

function getDefaultReturnPolicy(supplierId: string) {
  return {
    id: `srp-${supplierId}`,
    supplierId,
    allowReturn: true,
    allowedReturnTypes: ['DAMAGE', 'EXPIRED', 'NEAR_EXPIRY', 'WRONG_ITEM', 'QUALITY_ISSUE'],
    allowedResolutionTypes: ['REDUCE_PAYABLE', 'EXCHANGE_GOODS', 'REFUND'],
    defaultResolutionType: 'REDUCE_PAYABLE',
    nearExpiryMinDaysLeft: 15,
    requireEvidenceImage: false,
    maxReturnDaysAfterReceipt: 30,
    costShareEnabled: false,
    costShareByCategoryEnabled: false,
    storeCostSharePercent: 0,
    supplierCostSharePercent: 100,
    costShareBase: 'REPLACEMENT_VALUE',
    requireStorePaymentBeforeReplacement: false,
    notes: '',
    isActive: true,
    categoryCostShares: [],
  };
}

function getSupplierDeliveryConfigRecord(supplierId: string) {
  const existing = list<any>('supplierDeliveryConfigs').find((c) => c.supplierId === supplierId);
  return existing || getDefaultDeliveryConfig(supplierId);
}

function getProductStockAtBranch(product: any, branchId: string): number {
  if (Array.isArray(product?.branchStocks)) {
    const hit = product.branchStocks.find((bs: any) => bs.branchId === branchId);
    if (hit) return Number(hit.available ?? hit.quantity ?? 0);
  }
  return Number(product?.stockQuantity ?? product?.quantityOnHand ?? 0);
}

function adjustProductStockAtBranch(productId: string, branchId: string, delta: number) {
  const products = list<any>('products');
  const p = products.find((item) => item.id === productId);
  if (!p) return;
  if (Array.isArray(p.branchStocks)) {
    const bs = p.branchStocks.find((b: any) => b.branchId === branchId);
    if (bs) {
      bs.quantity = Math.max(0, Number(bs.quantity || 0) + delta);
      bs.available = Math.max(0, Number(bs.available || 0) + delta);
    } else {
      const br = find<any>('branches', branchId);
      p.branchStocks.push({
        branchId,
        branchName: br?.name || branchId,
        quantity: Math.max(0, delta),
        available: Math.max(0, delta),
      });
    }
  }
  if (branchId === 'b1000000-0000-4000-8000-000000000001' || !Array.isArray(p.branchStocks)) {
    p.stockQuantity = Math.max(0, Number(p.stockQuantity || 0) + delta);
    p.quantityOnHand = p.stockQuantity;
    p.availableQuantity = p.stockQuantity;
  }
}

function computeCutoffInfo(deliveryDate: string, cfg: any) {
  const cutoffDayOffset = typeof cfg?.cutoffDayOffset === 'number' ? cfg.cutoffDayOffset : 1;
  const cutoffTime = cfg?.cutoffTime || '15:00';
  const [hh, mm] = cutoffTime.split(':').map((x: string) => Number(x) || 0);
  const cutoffDateKey = addDaysKey(deliveryDate, -cutoffDayOffset);
  const cutoffIso = `${cutoffDateKey}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;
  const cutoffMs = new Date(cutoffIso).getTime();
  const nowMs = Date.now();
  const remainingMinutes = Math.round((cutoffMs - nowMs) / 60000);
  const today = todayDateKey();

  let urgency: 'critical' | 'today' | 'later' = 'later';
  if (remainingMinutes <= 240 && remainingMinutes >= 0) urgency = 'critical';
  else if (cutoffDateKey <= today) urgency = remainingMinutes < 0 ? 'critical' : 'today';

  let countdownDisplay = 'Còn hạn';
  if (remainingMinutes < 0) {
    countdownDisplay = 'Đã quá giờ chốt';
  } else if (remainingMinutes < 60) {
    countdownDisplay = `Còn ${remainingMinutes} phút`;
  } else if (remainingMinutes < 1440) {
    const h = Math.floor(remainingMinutes / 60);
    const m = remainingMinutes % 60;
    countdownDisplay = `Còn ${h}g ${m}p`;
  } else {
    const d = Math.floor(remainingMinutes / 1440);
    countdownDisplay = `Còn ${d} ngày`;
  }

  return {
    cutoffDateKey,
    cutoffIso,
    cutoffTimeStr: `${cutoffTime} (${cutoffDateKey})`,
    countdownDisplay,
    remainingMinutes,
    urgency,
    isPastCutoff: remainingMinutes < 0,
  };
}

function getPoDayLookup(branchId: string, supplierId: string, deliveryDate: string) {
  return list<any>('purchaseOrders').find(
    (po) =>
      po.branchId === branchId &&
      po.supplierId === supplierId &&
      String(po.deliveryDate || '').slice(0, 10) === deliveryDate &&
      po.status !== 'CANCELLED' &&
      po.status !== 'REJECTED'
  );
}

function buildMatrixDraftMap() {
  const drafts = list<any>('poMatrixDrafts');
  return drafts;
}

function upsertDraftCells(
  branchId: string,
  incomingCells: Array<{
    productId: string;
    supplierId?: string;
    deliveryDate: string;
    employeeQty?: number;
    storeQty?: number | null;
    isOwnerAdjusted?: boolean;
    finalQty?: number;
  }>,
  note?: string
) {
  const drafts = list<any>('poMatrixDrafts');
  let draft = drafts.find((d) => d.branchId === branchId);
  if (!draft) {
    draft = {
      id: `draft-${branchId}`,
      branchId,
      status: 'DRAFT',
      note: note || '',
      cells: [],
    };
    drafts.push(draft);
  } else if (note !== undefined) {
    draft.note = note;
  }

  for (const cell of incomingCells) {
    const dKey = String(cell.deliveryDate).slice(0, 10);
    const idx = draft.cells.findIndex(
      (c: any) =>
        c.productId === cell.productId &&
        (cell.supplierId ? c.supplierId === cell.supplierId : true) &&
        String(c.deliveryDate).slice(0, 10) === dKey
    );
    const normalized = {
      productId: cell.productId,
      supplierId: cell.supplierId,
      deliveryDate: dKey,
      employeeQty: Number(cell.employeeQty ?? 0),
      storeQty: cell.storeQty !== undefined ? cell.storeQty : null,
      isOwnerAdjusted: Boolean(cell.isOwnerAdjusted),
      finalQty: Number(cell.finalQty ?? cell.storeQty ?? cell.employeeQty ?? 0),
    };
    if (idx >= 0) {
      draft.cells[idx] = normalized;
    } else {
      draft.cells.push(normalized);
    }
  }
  saveDb();
  return draft;
}

function enrichSupplierProduct(sp: any) {
  const sup = find<any>('suppliers', sp.supplierId);
  const prod = find<any>('products', sp.productId);
  const masterStatus = normStatus(prod?.status ?? sp.masterProductStatus ?? 'Active');
  return {
    ...sp,
    supplierCode: sp.supplierCode || sup?.code || '',
    supplierName: sp.supplierName || sup?.name || '',
    barcode: sp.barcode || prod?.barcode || '',
    sku: sp.sku || prod?.sku || '',
    productName: sp.productName || sp.name || prod?.name || '',
    name: sp.name || sp.productName || prod?.name || '',
    categoryName: sp.categoryName || prod?.categoryName || 'Chung',
    deliveryUoM: sp.deliveryUoM || prod?.baseUnit || 'Cái',
    baseUoM: sp.baseUoM || prod?.baseUnit || 'Cái',
    agreedWholesalePrice: Number(sp.agreedWholesalePrice ?? sp.agreedPrice ?? 0),
    agreedPrice: Number(sp.agreedPrice ?? sp.agreedWholesalePrice ?? 0),
    costPrice: Number(sp.costPrice ?? prod?.costPrice ?? 0),
    effectivePurchasePrice: Number(sp.effectivePurchasePrice ?? sp.agreedWholesalePrice ?? sp.agreedPrice ?? 0),
    effectivePrice: Number(sp.effectivePrice ?? sp.agreedWholesalePrice ?? sp.agreedPrice ?? 0),
    minimumOrderQuantity: Number(sp.minimumOrderQuantity ?? sp.moq ?? 1),
    moq: Number(sp.moq ?? sp.minimumOrderQuantity ?? 1),
    allowedShortageQuantity: Number(sp.allowedShortageQuantity ?? sp.allowedShortageQty ?? 0),
    allowedShortageQty: Number(sp.allowedShortageQty ?? sp.allowedShortageQuantity ?? 0),
    imageUrl: sp.imageUrl || prod?.imageUrl,
    isPrimarySupplier: Boolean(sp.isPrimarySupplier ?? sp.isPrimary),
    isPrimary: Boolean(sp.isPrimary ?? sp.isPrimarySupplier),
    status: normStatus(sp.status),
    masterProductStatus: masterStatus,
    isMasterProductActive: masterStatus === 'Active',
  };
}

function enrichBranchDto(branch: any) {
  const pos = list<any>('purchaseOrders').filter((po) => po.branchId === branch.id);
  const openStatuses = new Set([
    'PENDING_APPROVAL',
    'APPROVED',
    'DISPATCHED',
    'SENT',
    'CONFIRMED',
    'PARTIALLY_RECEIVED',
  ]);
  const pendingOrdersCount = pos.filter((po) => openStatuses.has(po.status)).length;
  const sortedDates = pos
    .map((po) => po.createdAt)
    .filter(Boolean)
    .sort((a, b) => (a > b ? -1 : 1));
  const products = list<any>('products').filter((p) => normStatus(p.status) === 'Active');

  return {
    id: branch.id,
    code: branch.code,
    name: branch.name,
    address: branch.address || '',
    phone: branch.phone || '',
    managerName: branch.managerName || '—',
    status: normStatus(branch.status),
    pendingOrdersCount,
    lastOrderDate: sortedDates[0] || undefined,
    createdAt: branch.createdAt || new Date().toISOString(),
    productCount: products.length,
    catalogProductCount: products.length,
    totalProducts: products.length,
  };
}

function buildSplitPreviewOrExecute(
  body: any,
  dryRun: boolean
) {
  const branchIdInput = body?.branchId;
  const isAllBranches = !branchIdInput || branchIdInput === '00000000-0000-0000-0000-000000000000';
  const supplierIdFilter = body?.supplierId;
  const scope = body?.scope || 'DAYS_14';
  const note = body?.note || '';
  const groupsInput: any[] | undefined = Array.isArray(body?.groups) ? body.groups : undefined;

  const today = todayDateKey();
  let maxDate = addDaysKey(today, 14);
  if (scope === 'NEAREST') maxDate = addDaysKey(today, 3);
  else if (scope === 'DAYS_7' || scope === 'WEEK') maxDate = addDaysKey(today, 7);
  else if (scope === 'DAYS_21') maxDate = addDaysKey(today, 21);
  else if (scope === 'DAYS_31' || scope === 'ALL') maxDate = addDaysKey(today, 31);

  const drafts = buildMatrixDraftMap();
  const suppliers = list<any>('suppliers');
  const branches = list<any>('branches');
  const products = list<any>('products');
  const spList = list<any>('supplierProducts');
  const existingPos = list<any>('purchaseOrders');

  type PendingGroup = {
    branchId: string;
    supplierId: string;
    deliveryDate: string;
    items: Array<{
      productId: string;
      productName: string;
      sku: string;
      unit: string;
      quantity: number;
      unitPrice: number;
      lineAmount: number;
    }>;
  };

  const pendingGroups: PendingGroup[] = [];

  if (groupsInput && groupsInput.length > 0) {
    for (const g of groupsInput) {
      const items = (g.items || [])
        .filter((it: any) => Number(it.quantity) > 0)
        .map((it: any) => {
          const prod = products.find((p) => p.id === it.productId);
          const qty = Number(it.quantity);
          const unitPrice = Number(it.unitPrice ?? prod?.costPrice ?? 0);
          return {
            productId: it.productId,
            productName: prod?.name || it.productId,
            sku: prod?.sku || '',
            unit: it.unit || prod?.baseUnit || 'Cái',
            quantity: qty,
            unitPrice,
            lineAmount: qty * unitPrice,
          };
        });
      if (items.length > 0) {
        pendingGroups.push({
          branchId: branchIdInput,
          supplierId: g.supplierId,
          deliveryDate: String(g.deliveryDate).slice(0, 10),
          items,
        });
      }
    }
  } else {
    const targetDrafts = isAllBranches
      ? drafts
      : drafts.filter((d) => d.branchId === branchIdInput);

    const groupMap = new Map<string, PendingGroup>();
    for (const d of targetDrafts) {
      for (const c of d.cells || []) {
        const qty = Number(c.finalQty ?? c.storeQty ?? c.employeeQty ?? 0);
        if (qty <= 0) continue;
        if (supplierIdFilter && c.supplierId !== supplierIdFilter) continue;
        const dKey = String(c.deliveryDate).slice(0, 10);
        if (dKey < today || dKey > maxDate) continue;

        const supId =
          c.supplierId ||
          spList.find((sp) => sp.productId === c.productId && sp.isPrimarySupplier)?.supplierId ||
          suppliers[0]?.id;
        if (!supId) continue;

        const key = `${d.branchId}|${supId}|${dKey}`;
        let grp = groupMap.get(key);
        if (!grp) {
          grp = { branchId: d.branchId, supplierId: supId, deliveryDate: dKey, items: [] };
          groupMap.set(key, grp);
        }

        const prod = products.find((p) => p.id === c.productId);
        const sp = spList.find((x) => x.productId === c.productId && x.supplierId === supId);
        const unitPrice = Number(sp?.agreedWholesalePrice ?? sp?.agreedPrice ?? prod?.costPrice ?? 0);
        grp.items.push({
          productId: c.productId,
          productName: prod?.name || sp?.productName || c.productId,
          sku: prod?.sku || sp?.sku || '',
          unit: sp?.deliveryUoM || prod?.baseUnit || 'Cái',
          quantity: qty,
          unitPrice,
          lineAmount: qty * unitPrice,
        });
      }
    }
    pendingGroups.push(...groupMap.values());
  }

  const results: any[] = [];
  const createdPurchaseOrders: any[] = [];
  let successCount = 0;
  let amendedCount = 0;
  let noChangesCount = 0;
  let alreadyFinalizedCount = 0;
  const createdPoCodes: string[] = [];

  for (const grp of pendingGroups) {
    const sup = suppliers.find((s) => s.id === grp.supplierId);
    const br = branches.find((b) => b.id === grp.branchId);
    const totalQuantity = grp.items.reduce((s, i) => s + i.quantity, 0);
    const totalAmount = grp.items.reduce((s, i) => s + i.lineAmount, 0);
    const existing = getPoDayLookup(grp.branchId, grp.supplierId, grp.deliveryDate);

    if (existing && (existing.status === 'COMPLETED' || existing.status === 'RECEIVED')) {
      alreadyFinalizedCount += 1;
      results.push({
        branchId: grp.branchId,
        branchName: br?.name || '',
        supplierId: grp.supplierId,
        supplierName: sup?.name || '',
        supplierCode: sup?.code || '',
        deliveryDate: grp.deliveryDate,
        status: 'ALREADY_FINALIZED',
        purchaseOrderId: existing.id,
        purchaseOrderCode: existing.code,
        validLineCount: grp.items.length,
        invalidLineCount: 0,
        totalQuantity,
        totalAmount,
        hasMissingPrice: false,
        lines: grp.items.map((it) => ({ ...it, hasMissingPrice: it.unitPrice <= 0 })),
      });
      continue;
    }

    if (existing) {
      const sameLines =
        existing.details?.length === grp.items.length &&
        grp.items.every((it) =>
          existing.details.some((d: any) => d.productId === it.productId && d.orderedQty === it.quantity)
        );
      if (sameLines) {
        noChangesCount += 1;
        results.push({
          branchId: grp.branchId,
          branchName: br?.name || '',
          supplierId: grp.supplierId,
          supplierName: sup?.name || '',
          supplierCode: sup?.code || '',
          deliveryDate: grp.deliveryDate,
          status: 'NO_CHANGES',
          revisionNumber: existing.revisionNumber || 1,
          purchaseOrderId: existing.id,
          purchaseOrderCode: existing.code,
          validLineCount: grp.items.length,
          invalidLineCount: 0,
          totalQuantity,
          totalAmount,
          hasMissingPrice: false,
          lines: grp.items.map((it) => ({ ...it, hasMissingPrice: it.unitPrice <= 0 })),
        });
        continue;
      }

      amendedCount += 1;
      const nextRev = (existing.revisionNumber || 1) + 1;
      if (!dryRun) {
        existing.revisionNumber = nextRev;
        existing.lastAmendedAtUtc = new Date().toISOString();
        existing.totalQty = totalQuantity;
        existing.totalAmount = totalAmount;
        if (note) existing.note = note;
        existing.details = grp.items.map((it, idx) => ({
          id: `pod-${existing.id}-${idx + 1}`,
          productId: it.productId,
          productName: it.productName,
          sku: it.sku,
          unit: it.unit,
          orderedQty: it.quantity,
          receivedQty: 0,
          unitPrice: it.unitPrice,
          lineAmount: it.lineAmount,
        }));
      }
      createdPoCodes.push(existing.code);
      createdPurchaseOrders.push({
        id: existing.id,
        code: existing.code,
        orderCode: existing.code,
        supplierId: grp.supplierId,
        branchId: grp.branchId,
        deliveryDate: grp.deliveryDate,
        totalQty: totalQuantity,
        totalQuantity,
        totalAmount,
        status: existing.status,
        details: existing.details,
        itemCount: grp.items.length,
      });
      results.push({
        branchId: grp.branchId,
        branchName: br?.name || '',
        supplierId: grp.supplierId,
        supplierName: sup?.name || '',
        supplierCode: sup?.code || '',
        deliveryDate: grp.deliveryDate,
        status: 'AMENDED',
        revisionNumber: nextRev,
        purchaseOrderId: existing.id,
        purchaseOrderCode: existing.code,
        validLineCount: grp.items.length,
        invalidLineCount: 0,
        totalQuantity,
        totalAmount,
        hasMissingPrice: false,
        lines: grp.items.map((it) => ({ ...it, hasMissingPrice: it.unitPrice <= 0 })),
      });
      continue;
    }

    successCount += 1;
    const poCode = nextCode('PO', existingPos);
    const newPoId = `po-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const poObj = {
      id: newPoId,
      code: poCode,
      branchId: grp.branchId,
      branchCode: br?.code || '',
      branchName: br?.name || '',
      supplierId: grp.supplierId,
      supplierCode: sup?.code || '',
      supplierName: sup?.name || '',
      deliveryDate: grp.deliveryDate,
      status: 'DISPATCHED',
      revisionNumber: 1,
      totalQty: totalQuantity,
      totalAmount,
      note: note || 'Chốt tự động từ ma trận đặt hàng',
      createdAt: new Date().toISOString(),
      createdByRole: 'STORE_OWNER',
      createdByName: 'Trần Minh Chủ Tiệm',
      approvedByName: 'Trần Minh Chủ Tiệm',
      activeGoodsReceiptId: null,
      activeGoodsReceiptCode: null,
      activeGoodsReceiptStatus: null,
      sourceType: 'MANUAL_MATRIX',
      sourceSupplierReturnId: null,
      details: grp.items.map((it, idx) => ({
        id: `pod-${newPoId}-${idx + 1}`,
        productId: it.productId,
        productName: it.productName,
        sku: it.sku,
        unit: it.unit,
        orderedQty: it.quantity,
        receivedQty: 0,
        unitPrice: it.unitPrice,
        lineAmount: it.lineAmount,
      })),
    };

    if (!dryRun) {
      existingPos.unshift(poObj);
    }

    createdPoCodes.push(poCode);
    createdPurchaseOrders.push({
      id: poObj.id,
      code: poObj.code,
      orderCode: poObj.code,
      supplierId: poObj.supplierId,
      branchId: poObj.branchId,
      deliveryDate: poObj.deliveryDate,
      totalQty: totalQuantity,
      totalQuantity,
      totalAmount,
      status: poObj.status,
      details: poObj.details,
      itemCount: poObj.details.length,
    });
    results.push({
      branchId: grp.branchId,
      branchName: br?.name || '',
      supplierId: grp.supplierId,
      supplierName: sup?.name || '',
      supplierCode: sup?.code || '',
      deliveryDate: grp.deliveryDate,
      status: 'SUCCESS',
      revisionNumber: 1,
      purchaseOrderId: poObj.id,
      purchaseOrderCode: poObj.code,
      validLineCount: grp.items.length,
      invalidLineCount: 0,
      totalQuantity,
      totalAmount,
      hasMissingPrice: false,
      lines: grp.items.map((it) => ({ ...it, hasMissingPrice: it.unitPrice <= 0 })),
    });
  }

  let dispatchPackage: any = null;
  if (!dryRun && (successCount > 0 || amendedCount > 0)) {
    const targetSupplierId = supplierIdFilter || pendingGroups[0]?.supplierId;
    const sup = suppliers.find((s) => s.id === targetSupplierId);
    const emailMode = body?.emailSendMode || 'SEND_NOW';
    dispatchPackage = insert('dispatchBatches', {
      id: `pkg-${Date.now()}`,
      dispatchBatchId: `batch-disp-${Date.now()}`,
      supplierId: sup?.id || targetSupplierId || '',
      supplierCode: sup?.code || '',
      supplierName: sup?.name || '',
      emailTo: sup?.email || 'supplier@demo.vn',
      emailCc: Array.isArray(body?.ccEmails) ? body.ccEmails : [],
      emailSendMode: emailMode,
      scheduledSendAtUtc: emailMode === 'SCHEDULED_SEND' ? body?.scheduledSendAt || new Date().toISOString() : null,
      emailStatus: emailMode === 'SCHEDULED_SEND' ? 'SCHEDULED' : 'SENT',
      generationStatus: 'READY',
      fileName: `PO_${sup?.code || 'NCC'}_${today.replace(/-/g, '')}.xlsx`,
      fileSize: 24800,
      attemptCount: emailMode === 'SCHEDULED_SEND' ? 0 : 1,
      generatedAtUtc: new Date().toISOString(),
      sentAtUtc: emailMode === 'SCHEDULED_SEND' ? null : new Date().toISOString(),
      createdAt: new Date().toISOString(),
      purchaseOrderCount: createdPoCodes.length,
      purchaseOrderCodes: createdPoCodes,
      canDownload: true,
      canCancelSchedule: emailMode === 'SCHEDULED_SEND',
      canRetryGeneration: false,
      canRetryEmail: false,
    });
    saveDb();
  }

  return {
    branchId: isAllBranches ? '00000000-0000-0000-0000-000000000000' : branchIdInput,
    scope,
    serverNow: new Date().toISOString(),
    totalGroups: results.length,
    successCount,
    amendedCount,
    noChangesCount,
    failedCount: 0,
    skippedCount: 0,
    alreadyFinalizedCount,
    results,
    createdPurchaseOrders,
    dispatchPackage,
  };
}

function buildGrnReturnableLines(grn: any) {
  const returns = list<any>('supplierReturns').filter(
    (r) => r.goodsReceiptId === grn.id && r.status !== 'CANCELLED' && r.status !== 'REJECTED'
  );
  const products = list<any>('products');

  return (grn.lines || []).map((line: any) => {
    const prod = products.find((p) => p.id === line.productId);
    let returnedQty = 0;
    let pendingReturnQty = 0;

    for (const r of returns) {
      for (const rl of r.lines || []) {
        const match =
          (rl.goodsReceiptLineId && rl.goodsReceiptLineId === line.id) ||
          rl.productId === line.productId;
        if (!match) continue;
        if (r.status === 'COMPLETED') {
          returnedQty += Number(rl.handedOverQty || rl.approvedQty || rl.requestedQty || 0);
        } else {
          pendingReturnQty += Number(rl.approvedQty || rl.requestedQty || 0);
        }
      }
    }

    const receivedQty = Number(line.acceptedQty ?? line.deliveredQty ?? 0);
    const availableReturnQty = Math.max(0, receivedQty - returnedQty - pendingReturnQty);

    return {
      goodsReceiptLineId: line.id,
      productId: line.productId,
      sku: line.productCode || prod?.sku || '',
      productName: line.productName || prod?.name || '',
      unit: line.unit || prod?.baseUnit || 'Cái',
      batchCode: line.batchCode,
      expiryDate: line.expiryDate,
      receivedQty,
      returnedQty,
      pendingReturnQty,
      availableReturnQty,
      unitCost: Number(line.unitPrice ?? line.purchaseUnitCost ?? 0),
    };
  });
}

function finalizeGoodsReceipt(grn: any, note?: string) {
  grn.status = 'COMPLETED';
  grn.confirmedByUserId = grn.confirmedByUserId || 'a1000000-0000-4000-8000-000000000001';
  grn.confirmedByName = grn.confirmedByName || 'Trần Minh Chủ Tiệm';
  grn.confirmedAtUtc = new Date().toISOString();
  if (note !== undefined && note !== '') {
    grn.note = note;
  }

  // Update product stocks and batches
  for (const line of grn.lines || []) {
    const accepted = Number(line.acceptedQty ?? 0);
    if (accepted > 0 && line.productId) {
      adjustProductStockAtBranch(line.productId, grn.branchId, accepted);
      if (line.batchCode && line.expiryDate) {
        const batches = list<any>('batches');
        const existingBatch = batches.find(
          (b) => b.productId === line.productId && b.batchCode === line.batchCode && b.branchId === grn.branchId
        );
        if (existingBatch) {
          existingBatch.quantity = Number(existingBatch.quantity || 0) + accepted;
          existingBatch.remainingQuantity = Number(existingBatch.remainingQuantity || 0) + accepted;
        } else {
          const expMs = new Date(line.expiryDate).getTime();
          const daysRemaining = Math.ceil((expMs - Date.now()) / 86400000);
          insert('batches', {
            id: `batch-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            batchCode: line.batchCode,
            batchNumber: line.batchCode,
            productId: line.productId,
            productName: line.productName,
            sku: line.productCode,
            branchId: grn.branchId,
            branchName: grn.branchName,
            supplierId: grn.supplierId,
            supplierName: grn.supplierName,
            manufacturingDate: line.manufactureDate || todayDateKey(),
            expiryDate: line.expiryDate,
            daysRemaining,
            quantity: accepted,
            initialQuantity: accepted,
            remainingQuantity: accepted,
            unitName: line.unit,
            costPrice: line.unitPrice,
            status: daysRemaining <= 7 ? 'NEAR_EXPIRY' : daysRemaining <= 15 ? 'WARNING' : 'NORMAL',
            expiryRiskLevel: daysRemaining <= 7 ? 'urgent' : daysRemaining <= 15 ? 'warning' : 'safe',
          });
        }
      }
    }
  }

  // Update linked PO
  if (grn.purchaseOrderId) {
    const po = find<any>('purchaseOrders', grn.purchaseOrderId);
    if (po) {
      let allFulfilled = true;
      for (const d of po.details || []) {
        const matchedLines = (grn.lines || []).filter(
          (l: any) => l.purchaseOrderDetailId === d.id || l.productId === d.productId
        );
        const sumAcc = matchedLines.reduce((s: number, l: any) => s + Number(l.acceptedQty || 0), 0);
        d.receivedQty = Number(d.receivedQty || 0) + sumAcc;
        if (d.receivedQty < Number(d.orderedQty || 0)) {
          allFulfilled = false;
        }
      }
      po.status = allFulfilled && !grn.hasMismatch ? 'COMPLETED' : 'PARTIALLY_RECEIVED';
      po.activeGoodsReceiptId = grn.id;
      po.activeGoodsReceiptCode = grn.code;
      po.activeGoodsReceiptStatus = 'COMPLETED';
    }
  }

  // Update supplier AP if credit
  const pm = String(grn.paymentMethod || '').toUpperCase();
  if ((pm === 'CREDIT' || pm === 'AP') && Number(grn.grandTotal) > 0) {
    const sup = find<any>('suppliers', grn.supplierId);
    if (sup) {
      sup.currentDebt = Number(sup.currentDebt || 0) + Number(grn.grandTotal);
      sup.totalPurchased = Number(sup.totalPurchased || 0) + Number(grn.grandTotal);
      insert('supplierApLedger', {
        id: `ap-${Date.now()}`,
        supplierId: sup.id,
        transactionDate: new Date().toISOString(),
        docType: 'PurchaseInvoice',
        docTypeName: 'Hóa đơn nhập hàng',
        docNo: grn.code,
        description: `Nhập kho theo phiếu ${grn.code}`,
        amount: Number(grn.grandTotal),
        direction: 1,
        balanceAfter: sup.currentDebt,
        createdByName: grn.confirmedByName || 'Trần Minh Chủ Tiệm',
        paymentMethod: 'CREDIT',
      });
    }
  }

  // Auto-create supplier return if physical goods were rejected at the dock
  const rejectedLines = (grn.lines || []).filter(
    (l: any) => Number(l.rejectedQty || 0) > 0 && l.rejectionReason && l.rejectionReason !== 'SHORT_DELIVERY'
  );
  if (rejectedLines.length > 0 && !grn.createdReturnId) {
    const returns = list<any>('supplierReturns');
    const srCode = nextCode('THN', returns);
    const totalEstimated = rejectedLines.reduce(
      (s: number, l: any) => s + Number(l.rejectedQty || 0) * Number(l.unitPrice || 0),
      0
    );
    const totalQty = rejectedLines.reduce((s: number, l: any) => s + Number(l.rejectedQty || 0), 0);
    const createdSr = insert('supplierReturns', {
      id: `sr-${Date.now()}`,
      code: srCode,
      goodsReceiptId: grn.id,
      goodsReceiptCode: grn.code,
      supplierId: grn.supplierId,
      supplierCode: grn.supplierCode,
      supplierName: grn.supplierName,
      branchId: grn.branchId,
      branchCode: grn.branchCode,
      branchName: grn.branchName,
      status: 'COMPLETED',
      reason: rejectedLines[0].rejectionReason || 'DAMAGE',
      reasonNotes: `Từ chối nhận trực tiếp khi kiểm đếm tại ${grn.code}`,
      totalRequestedQty: totalQty,
      totalApprovedQty: totalQty,
      totalHandedOverQty: totalQty,
      totalEstimatedAmount: totalEstimated,
      lineCount: rejectedLines.length,
      resolutionType: 'REDUCE_PAYABLE',
      settlementStatus: 'SETTLED',
      handedOverAt: new Date().toISOString(),
      handedOverBy: grn.receiverName || 'Nhân viên kho',
      lines: rejectedLines.map((l: any, idx: number) => ({
        id: `srl-${Date.now()}-${idx}`,
        productId: l.productId,
        sku: l.productCode,
        productName: l.productName,
        unit: l.unit,
        goodsReceiptLineId: l.id,
        batchCode: l.batchCode,
        expiryDate: l.expiryDate,
        receivedQty: l.deliveredQty,
        returnedQty: l.rejectedQty,
        pendingReturnQty: 0,
        availableReturnQty: 0,
        requestedQty: l.rejectedQty,
        approvedQty: l.rejectedQty,
        rejectedQty: 0,
        handedOverQty: l.rejectedQty,
        unitCost: l.unitPrice,
        lineTotal: l.rejectedQty * l.unitPrice,
        notes: l.rejectionNote || l.note,
      })),
    });
    grn.createdReturnId = createdSr.id;
    grn.createdReturnCode = createdSr.code;
  }

  saveDb();
  return grn;
}

// ─────────────────────────────────────────────────────────────────────────────
// 1. SUPPLIER BRANCH ASSIGNMENTS (supplierBranchApi.ts) — specific paths first
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/suppliers/branch-assignments', (ctx) => {
  let items = list<any>('supplierBranches').map((a) => {
    const sup = find<any>('suppliers', a.supplierId);
    const br = find<any>('branches', a.branchId);
    return {
      ...a,
      supplierCode: a.supplierCode || sup?.code || '',
      supplierName: a.supplierName || sup?.name || '',
      supplierType: a.supplierType || normSupplierType(sup?.supplierType),
      branchCode: a.branchCode || br?.code || '',
      branchName: a.branchName || br?.name || '',
      branchAddress: a.branchAddress || br?.address || '',
      status: normStatus(a.status),
      deliveryDays: Array.isArray(a.deliveryDays) ? a.deliveryDays : [],
      deliveryDaysDisplay: a.deliveryDaysDisplay || toDayLabel(a.deliveryDays || []),
    };
  });

  const supplierCodes = qArr(ctx, 'supplierCodes');
  const supplierNames = qArr(ctx, 'supplierNames');
  const branchCodes = qArr(ctx, 'branchCodes');
  const branchNames = qArr(ctx, 'branchNames');
  const supplierId = qStr(ctx, 'supplierId');
  const branchId = qStr(ctx, 'branchId');
  const status = qStr(ctx, 'status');

  if (supplierId && supplierId !== 'ALL') {
    items = items.filter((i) => i.supplierId === supplierId);
  }
  if (branchId && branchId !== 'ALL') {
    items = items.filter((i) => i.branchId === branchId);
  }
  if (status && status !== 'ALL') {
    const target = normStatus(status);
    items = items.filter((i) => i.status === target);
  }
  if (supplierCodes.length) {
    const low = supplierCodes.map((x) => x.toLowerCase());
    items = items.filter((i) => low.some((v) => i.supplierCode.toLowerCase().includes(v)));
  }
  if (supplierNames.length) {
    const low = supplierNames.map((x) => x.toLowerCase());
    items = items.filter((i) => low.some((v) => i.supplierName.toLowerCase().includes(v)));
  }
  if (branchCodes.length) {
    const low = branchCodes.map((x) => x.toLowerCase());
    items = items.filter((i) => low.some((v) => i.branchCode.toLowerCase().includes(v)));
  }
  if (branchNames.length) {
    const low = branchNames.map((x) => x.toLowerCase());
    items = items.filter((i) => low.some((v) => i.branchName.toLowerCase().includes(v)));
  }

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 15, 'pageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('POST', '/suppliers/branch-assignments/batch-to-branch', ({ body }) => {
  const branchId = body?.branchId;
  const br = find<any>('branches', branchId);
  if (!br) return fail(404, 'Không tìm thấy chi nhánh.', 'NOT_FOUND');

  const status = normStatus(body?.status ?? 1);
  const inactiveReason = status === 'Inactive' ? body?.inactiveReason : undefined;
  const rawItems: Array<{ supplierId: string; deliveryDays?: string[] }> = Array.isArray(body?.items) && body.items.length
    ? body.items
    : (body?.supplierIds || []).map((id: string) => ({ supplierId: id, deliveryDays: ['Mon', 'Wed', 'Fri'] }));

  const existingList = list<any>('supplierBranches');
  for (const entry of rawItems) {
    const sup = find<any>('suppliers', entry.supplierId);
    if (!sup) continue;
    const days = Array.isArray(entry.deliveryDays) && entry.deliveryDays.length
      ? entry.deliveryDays
      : ['Mon', 'Wed', 'Fri'];
    const existing = existingList.find(
      (a) => a.supplierId === entry.supplierId && a.branchId === branchId
    );
    if (existing) {
      existing.status = status;
      existing.inactiveReason = inactiveReason;
      existing.deliveryDays = days;
      existing.deliveryDaysDisplay = toDayLabel(days);
      existing.updatedAt = new Date().toISOString();
    } else {
      existingList.unshift({
        id: `sba-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        supplierId: sup.id,
        supplierCode: sup.code,
        supplierName: sup.name,
        supplierType: normSupplierType(sup.supplierType),
        branchId: br.id,
        branchCode: br.code,
        branchName: br.name,
        branchAddress: br.address || '',
        assignedAt: todayDateKey(),
        status,
        inactiveReason,
        deliveryDays: days,
        deliveryDaysDisplay: toDayLabel(days),
        createdAt: new Date().toISOString(),
      });
    }
  }
  saveDb();
  return ok(true);
});

register('POST', '/suppliers/branch-assignments', ({ body }) => {
  const supplierId = body?.supplierId;
  const branchIds: string[] = Array.isArray(body?.branchIds) ? body.branchIds : [];
  const sup = find<any>('suppliers', supplierId);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const existingList = list<any>('supplierBranches');
  for (const branchId of branchIds) {
    const br = find<any>('branches', branchId);
    if (!br) continue;
    const existing = existingList.find(
      (a) => a.supplierId === supplierId && a.branchId === branchId
    );
    if (existing) {
      existing.status = 'Active';
      existing.inactiveReason = undefined;
    } else {
      const days = ['Mon', 'Wed', 'Fri'];
      existingList.unshift({
        id: `sba-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        supplierId: sup.id,
        supplierCode: sup.code,
        supplierName: sup.name,
        supplierType: normSupplierType(sup.supplierType),
        branchId: br.id,
        branchCode: br.code,
        branchName: br.name,
        branchAddress: br.address || '',
        assignedAt: todayDateKey(),
        status: 'Active',
        deliveryDays: days,
        deliveryDaysDisplay: toDayLabel(days),
        createdAt: new Date().toISOString(),
      });
    }
  }
  saveDb();
  return ok(true);
});

// ─────────────────────────────────────────────────────────────────────────────
// 2. SUPPLIER SEARCH & CATALOG PRODUCTS (supplierApi.ts + supplierProductApi.ts)
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/suppliers/search-suggestions', (ctx) => {
  const query = qStr(ctx, 'query').trim().toLowerCase();
  const limit = qNum(ctx, 10, 'limit');

  const suppliers = list<any>('suppliers').filter((s) => !s.isDeleted);
  const spList = list<any>('supplierProducts').map(enrichSupplierProduct);

  const matchedSuppliers = suppliers
    .filter(
      (s) =>
        !query ||
        s.code.toLowerCase().includes(query) ||
        s.name.toLowerCase().includes(query)
    )
    .slice(0, limit)
    .map((s) => ({ id: s.id, code: s.code, name: s.name }));

  const matchedProducts = spList
    .filter(
      (p) =>
        !query ||
        p.sku.toLowerCase().includes(query) ||
        p.name.toLowerCase().includes(query)
    )
    .slice(0, limit)
    .map((p) => ({
      id: p.productId,
      sku: p.sku,
      name: p.name,
      supplierId: p.supplierId,
      supplierName: p.supplierName,
    }));

  const matchedContacts = suppliers
    .filter((s) => s.contactPerson && (!query || s.contactPerson.toLowerCase().includes(query)))
    .slice(0, limit)
    .map((s) => ({
      name: s.contactPerson,
      supplierId: s.id,
      supplierName: s.name,
    }));

  const matchedPhones = suppliers
    .filter((s) => s.phone && (!query || s.phone.toLowerCase().includes(query)))
    .slice(0, limit)
    .map((s) => ({
      phone: s.phone,
      supplierId: s.id,
      supplierName: s.name,
    }));

  return ok({
    suppliers: matchedSuppliers,
    products: matchedProducts,
    contactPersons: matchedContacts,
    phones: matchedPhones,
  });
});

function handleGetSupplierProducts(ctx: MockRequestContext, supplierIdParam?: string) {
  let items = list<any>('supplierProducts').map(enrichSupplierProduct);

  const sid = supplierIdParam || qStr(ctx, 'SupplierId');
  if (sid && sid !== 'ALL') {
    items = items.filter((i) => i.supplierId === sid);
  }

  const searchTerm = qStr(ctx, 'SearchTerm').trim().toLowerCase();
  const supplierSearch = qStr(ctx, 'SupplierSearch').trim().toLowerCase();
  const skus = qArr(ctx, 'Skus');
  const names = qArr(ctx, 'Names');
  const supplierCodes = qArr(ctx, 'SupplierCodes');
  const supplierNames = qArr(ctx, 'SupplierNames');
  const categoryName = qStr(ctx, 'CategoryName').trim();
  const statusParam = qStr(ctx, 'Status');

  if (searchTerm) {
    items = items.filter(
      (i) =>
        i.name.toLowerCase().includes(searchTerm) ||
        i.sku.toLowerCase().includes(searchTerm) ||
        i.barcode.toLowerCase().includes(searchTerm)
    );
  }
  if (supplierSearch) {
    items = items.filter(
      (i) =>
        i.supplierName.toLowerCase().includes(supplierSearch) ||
        i.supplierCode.toLowerCase().includes(supplierSearch)
    );
  }
  if (skus.length) {
    const low = skus.map((s) => s.toLowerCase());
    items = items.filter((i) => low.some((v) => i.sku.toLowerCase().includes(v)));
  }
  if (names.length) {
    const low = names.map((s) => s.toLowerCase());
    items = items.filter((i) => low.some((v) => i.name.toLowerCase().includes(v)));
  }
  if (supplierCodes.length) {
    const low = supplierCodes.map((s) => s.toLowerCase());
    items = items.filter((i) => low.some((v) => i.supplierCode.toLowerCase().includes(v)));
  }
  if (supplierNames.length) {
    const low = supplierNames.map((s) => s.toLowerCase());
    items = items.filter((i) => low.some((v) => i.supplierName.toLowerCase().includes(v)));
  }
  if (categoryName && categoryName !== 'ALL') {
    items = items.filter((i) => i.categoryName.toLowerCase() === categoryName.toLowerCase());
  }
  if (statusParam) {
    const target = normStatus(statusParam);
    items = items.filter((i) => i.status === target);
  }

  const pageIndex = qNum(ctx, 1, 'PageIndex');
  const pageSize = qNum(ctx, 20, 'PageSize');
  return ok(paginate(items, pageIndex, pageSize));
}

register('GET', '/suppliers/products', (ctx) => handleGetSupplierProducts(ctx));

// Master products endpoint used by supplierProductApi.getMasterProducts()
register('GET', '/products', (ctx) => {
  let items = list<any>('products').map((p) => {
    const units = Array.isArray(p.units) ? p.units : [];
    const firstConv = units[0];
    const purchaseUnit = p.purchaseUnit || firstConv?.unitName || p.baseUnit || 'Cái';
    const unitPrices = Array.isArray(p.unitPrices)
      ? p.unitPrices
      : [
          {
            unitName: p.baseUnit || 'Cái',
            conversionRate: 1,
            price: p.retailPrice || p.price || 0,
            isBaseUnit: true,
            isPurchaseUnit: !firstConv,
          },
          ...units.map((u: any, idx: number) => ({
            unitName: u.unitName,
            conversionRate: Number(u.conversionFactor || u.conversionRate || 1),
            price: Number(u.price || 0),
            isBaseUnit: false,
            isPurchaseUnit: idx === 0,
          })),
        ];

    return {
      ...p,
      productName: p.productName || p.name,
      purchaseUnit,
      isBaseUnitPurchaseUnit: !firstConv,
      unitPrices,
      status: normStatus(p.status),
    };
  });

  const statusParam = qStr(ctx, 'Status');
  if (statusParam && statusParam !== 'ALL') {
    const target = normStatus(statusParam);
    items = items.filter((p) => normStatus(p.status) === target);
  }
  const keyword = qStr(ctx, 'SearchTerm', 'Keyword').trim().toLowerCase();
  if (keyword) {
    items = items.filter(
      (p) =>
        p.name.toLowerCase().includes(keyword) ||
        p.sku.toLowerCase().includes(keyword) ||
        (p.barcode || '').toLowerCase().includes(keyword)
    );
  }
  const categoryId = qStr(ctx, 'CategoryId');
  if (categoryId && categoryId !== 'ALL') {
    items = items.filter((p) => p.categoryId === categoryId);
  }

  const pageIndex = qNum(ctx, 1, 'PageIndex');
  const pageSize = qNum(ctx, 50, 'PageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

// ─────────────────────────────────────────────────────────────────────────────
// 3. SUPPLIERS CRUD & SUB-RESOURCES (supplierApi.ts, supplierBranchApi.ts, supplierProductApi.ts)
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/suppliers', (ctx) => {
  let items = list<any>('suppliers')
    .filter((s) => !s.isDeleted)
    .map((s) => ({
      ...s,
      supplierType: normSupplierType(s.supplierType),
      status: normStatus(s.status),
    }));

  const searchTerm = qStr(ctx, 'searchTerm').trim().toLowerCase();
  const supplierType = qStr(ctx, 'supplierType');
  const status = qStr(ctx, 'status');
  const code = qStr(ctx, 'code').trim().toLowerCase();
  const name = qStr(ctx, 'name').trim().toLowerCase();
  const contactPerson = qStr(ctx, 'contactPerson').trim().toLowerCase();
  const phone = qStr(ctx, 'phone').trim().toLowerCase();

  const codes = qArr(ctx, 'codes');
  const names = qArr(ctx, 'names');
  const contactPersons = qArr(ctx, 'contactPersons');
  const phones = qArr(ctx, 'phones');
  const supplierIds = qArr(ctx, 'supplierIds');
  const productIds = qArr(ctx, 'productIds');

  if (searchTerm) {
    items = items.filter(
      (s) =>
        s.name.toLowerCase().includes(searchTerm) ||
        s.code.toLowerCase().includes(searchTerm) ||
        (s.contactPerson || '').toLowerCase().includes(searchTerm) ||
        (s.phone || '').toLowerCase().includes(searchTerm)
    );
  }
  if (supplierType) {
    const targetType = normSupplierType(supplierType);
    items = items.filter((s) => s.supplierType === targetType);
  }
  if (status) {
    const targetStatus = normStatus(status);
    items = items.filter((s) => s.status === targetStatus);
  }
  if (code) items = items.filter((s) => s.code.toLowerCase().includes(code));
  if (name) items = items.filter((s) => s.name.toLowerCase().includes(name));
  if (contactPerson) {
    items = items.filter((s) => (s.contactPerson || '').toLowerCase().includes(contactPerson));
  }
  if (phone) items = items.filter((s) => (s.phone || '').toLowerCase().includes(phone));

  if (codes.length) {
    const low = codes.map((x) => x.toLowerCase());
    items = items.filter((s) => low.some((v) => s.code.toLowerCase().includes(v)));
  }
  if (names.length) {
    const low = names.map((x) => x.toLowerCase());
    items = items.filter((s) => low.some((v) => s.name.toLowerCase().includes(v)));
  }
  if (contactPersons.length) {
    const low = contactPersons.map((x) => x.toLowerCase());
    items = items.filter((s) => low.some((v) => (s.contactPerson || '').toLowerCase().includes(v)));
  }
  if (phones.length) {
    const low = phones.map((x) => x.toLowerCase());
    items = items.filter((s) => low.some((v) => (s.phone || '').toLowerCase().includes(v)));
  }
  if (supplierIds.length) {
    const set = new Set(supplierIds);
    items = items.filter((s) => set.has(s.id));
  }
  if (productIds.length) {
    const pSet = new Set(productIds);
    const matchingSupIds = new Set(
      list<any>('supplierProducts')
        .filter((sp) => pSet.has(sp.productId))
        .map((sp) => sp.supplierId)
    );
    items = items.filter((s) => matchingSupIds.has(s.id));
  }

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 15, 'pageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('POST', '/suppliers', ({ body }) => {
  const suppliers = list<any>('suppliers');
  const code =
    body?.code?.trim() || `NCC-${String(suppliers.length + 1).padStart(3, '0')}`;
  const created = insert('suppliers', {
    id: `sup-${Date.now()}`,
    code,
    name: body?.name || 'Nhà cung cấp mới',
    tradeName: body?.name || 'Nhà cung cấp mới',
    supplierType: normSupplierType(body?.supplierType),
    status: normStatus(body?.status ?? 1),
    phone: body?.phone || '',
    email: body?.email || undefined,
    taxCode: body?.taxCode || undefined,
    address: body?.address || undefined,
    contactPerson: body?.contactPerson || body?.name || '',
    paymentTermDays: Number(body?.paymentTermDays ?? 30),
    creditLimit: Number(body?.creditLimit ?? 0),
    currentDebt: 0,
    overdueDebt: 0,
    rating: 5.0,
    bankName: body?.bankName || undefined,
    bankAccountNumber: body?.bankAccountNumber || undefined,
    bankAccount: body?.bankAccountNumber || undefined,
    bankAccountHolder: body?.bankAccountHolder || undefined,
    accountHolder: body?.bankAccountHolder || undefined,
    notes: body?.notes || undefined,
    note: body?.notes || undefined,
    linkedCustomerId: body?.linkedCustomerId || undefined,
    totalPurchased: 0,
  });
  return ok(created);
});

register('GET', '/suppliers/:id/transactions', (ctx) => {
  const { id } = ctx.params;
  const pos = list<any>('purchaseOrders')
    .filter((po) => po.supplierId === id)
    .map((po) => ({
      id: po.id,
      code: po.code,
      transactionCode: po.code,
      transactionType: 'IMPORT',
      orderDate: String(po.createdAt || '').slice(0, 10),
      transactionDate: po.createdAt,
      deliveryDate: po.deliveryDate || '',
      branchName: po.branchName || '—',
      totalAmount: Number(po.totalAmount || 0),
      status: po.status,
    }));

  const returns = list<any>('supplierReturns')
    .filter((sr) => sr.supplierId === id)
    .map((sr) => ({
      id: sr.id,
      code: sr.code,
      transactionCode: sr.code,
      transactionType: 'RETURN',
      orderDate: String(sr.createdAt || sr.submittedAt || '').slice(0, 10),
      transactionDate: sr.createdAt || sr.submittedAt || '',
      deliveryDate: sr.handedOverAt ? String(sr.handedOverAt).slice(0, 10) : '',
      branchName: sr.branchName || '—',
      totalAmount: Number(sr.totalEstimatedAmount ?? sr.replacementValue ?? 0),
      status: sr.status || 'COMPLETED',
    }));

  const combined = [...pos, ...returns].sort(
    (a, b) => new Date(b.transactionDate || b.orderDate).getTime() - new Date(a.transactionDate || a.orderDate).getTime()
  );

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 100, 'pageSize');
  return ok(paginate(combined, pageIndex, pageSize));
});

register('GET', '/suppliers/:id/ap/summary', ({ params }) => {
  const sup = find<any>('suppliers', params.id);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const currentDebt = Number(sup.currentDebt ?? 0);
  const overdueDebt = Number(sup.overdueDebt ?? 0);
  const openStatuses = new Set([
    'PENDING_APPROVAL',
    'APPROVED',
    'DISPATCHED',
    'SENT',
    'CONFIRMED',
    'PARTIALLY_RECEIVED',
  ]);
  const openPurchaseOrderCount = list<any>('purchaseOrders').filter(
    (po) => po.supplierId === sup.id && openStatuses.has(po.status)
  ).length;

  return ok({
    supplierId: sup.id,
    currentDebt,
    overdueDebt,
    creditLimit: Number(sup.creditLimit ?? 50000000),
    paymentTermDays: Number(sup.paymentTermDays ?? 30),
    openPurchaseOrderCount,
    aging: {
      current: Math.max(0, currentDebt - overdueDebt),
      days1To30: overdueDebt,
      days31To60: 0,
      days61To90: 0,
      over90Days: 0,
      totalOverdue: overdueDebt,
      totalDebt: currentDebt,
    },
  });
});

register('GET', '/suppliers/:id/ap/ledger', (ctx) => {
  const { id } = ctx.params;
  let entries = list<any>('supplierApLedger')
    .filter((e) => e.supplierId === id)
    .sort((a, b) => (a.transactionDate > b.transactionDate ? -1 : 1));

  const fromDate = qStr(ctx, 'fromDate');
  const toDate = qStr(ctx, 'toDate');
  const docType = qStr(ctx, 'docType');

  if (fromDate) {
    entries = entries.filter((e) => String(e.transactionDate).slice(0, 10) >= fromDate);
  }
  if (toDate) {
    entries = entries.filter((e) => String(e.transactionDate).slice(0, 10) <= toDate);
  }
  if (docType) {
    entries = entries.filter((e) => e.docType === docType);
  }

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 15, 'pageSize');
  return ok(paginate(entries, pageIndex, pageSize));
});

register('POST', '/suppliers/:id/ap/transactions', ({ params, body }) => {
  const sup = find<any>('suppliers', params.id);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const ledger = list<any>('supplierApLedger');
  if (body?.idempotencyKey) {
    const dup = ledger.find(
      (e) => e.supplierId === params.id && e.idempotencyKey === body.idempotencyKey
    );
    if (dup) return ok(dup);
  }

  const amount = Math.max(0, Number(body?.amount ?? 0));
  const direction: 1 | -1 = Number(body?.direction) === -1 ? -1 : 1;
  const nextDebt = Math.max(0, Number(sup.currentDebt ?? 0) + direction * amount);
  const nextOverdue =
    direction === -1 ? Math.max(0, Number(sup.overdueDebt ?? 0) - amount) : Number(sup.overdueDebt ?? 0);

  update('suppliers', sup.id, {
    currentDebt: nextDebt,
    overdueDebt: nextOverdue,
  });

  const docTypeNames: Record<string, string> = {
    PurchaseInvoice: 'Hóa đơn nhập hàng',
    ServiceInvoice: 'Hóa đơn dịch vụ',
    PaymentVoucher: 'Phiếu chi thanh toán NCC',
    ReturnAdjustment: 'Giảm trừ công nợ trả hàng',
  };

  const entry = insert('supplierApLedger', {
    id: `ap-${Date.now()}`,
    supplierId: sup.id,
    transactionDate: body?.transactionDate || new Date().toISOString(),
    docType: body?.docType || 'PaymentVoucher',
    docTypeName: docTypeNames[body?.docType] || 'Giao dịch công nợ',
    docNo: body?.docNo || nextCode('PC-NCC', ledger),
    description: body?.description || 'Thanh toán công nợ nhà cung cấp',
    amount,
    direction,
    balanceAfter: nextDebt,
    createdByName: body?.createdByName || 'Trần Minh Chủ Tiệm',
    idempotencyKey: body?.idempotencyKey,
    paymentMethod: body?.paymentMethod || null,
    referenceNo: body?.referenceNo || null,
  });

  return ok(entry);
});

register('GET', '/suppliers/:id/delivery-config', ({ params }) => {
  return ok(getSupplierDeliveryConfigRecord(params.id));
});

register('PUT', '/suppliers/:id/delivery-config', ({ params, body }) => {
  const configs = list<any>('supplierDeliveryConfigs');
  const idx = configs.findIndex((c) => c.supplierId === params.id);
  const next = {
    ...getDefaultDeliveryConfig(params.id),
    ...(idx >= 0 ? configs[idx] : {}),
    ...body,
    supplierId: params.id,
  };
  if (idx >= 0) configs[idx] = next;
  else configs.push(next);
  saveDb();
  return ok(next);
});

register('GET', '/suppliers/:id/return-policy', ({ params }) => {
  const existing = list<any>('supplierReturnPolicies').find(
    (p) => p.supplierId === params.id
  );
  return ok(existing || getDefaultReturnPolicy(params.id));
});

register('PUT', '/suppliers/:id/return-policy', ({ params, body }) => {
  const policies = list<any>('supplierReturnPolicies');
  const idx = policies.findIndex((p) => p.supplierId === params.id);
  const next = {
    ...getDefaultReturnPolicy(params.id),
    ...(idx >= 0 ? policies[idx] : {}),
    ...body,
    supplierId: params.id,
  };
  if (idx >= 0) policies[idx] = next;
  else policies.push(next);
  saveDb();
  return ok(next);
});

register('POST', '/suppliers/:supplierId/link-customer', ({ params, body }) => {
  const updated = update('suppliers', params.supplierId, {
    linkedCustomerId: body?.customerId,
  });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(updated);
});

register('PUT', '/suppliers/:id/basic', ({ params, body }) => {
  const updated = update('suppliers', params.id, {
    name: body?.name,
    tradeName: body?.name,
    contactPerson: body?.contactPerson,
    phone: body?.phone,
    email: body?.email,
    status: normStatus(body?.status),
    taxCode: body?.taxCode,
    address: body?.address,
    notes: body?.notes,
    note: body?.notes,
  });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(updated);
});

register('PUT', '/suppliers/:id/bank', ({ params, body }) => {
  const updated = update('suppliers', params.id, {
    bankName: body?.bankName ?? undefined,
    bankAccountNumber: body?.bankAccountNumber ?? undefined,
    bankAccount: body?.bankAccountNumber ?? undefined,
    bankAccountHolder: body?.bankAccountHolder ?? undefined,
    accountHolder: body?.bankAccountHolder ?? undefined,
  });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(updated);
});

register('PUT', '/suppliers/:id/vat', ({ params, body }) => {
  const updated = update('suppliers', params.id, {
    companyName: body?.companyName ?? undefined,
    taxCode: body?.taxCode ?? undefined,
    invoiceAddress: body?.invoiceAddress ?? undefined,
  });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(updated);
});

register('PATCH', '/suppliers/:id/status', ({ params, body }) => {
  const updated = update('suppliers', params.id, {
    status: normStatus(body?.status),
    inactiveReason: body?.reason,
  });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(updated);
});

register('GET', '/suppliers/:supplierId/branches', ({ params }) => {
  const assignments = list<any>('supplierBranches').filter(
    (a) => a.supplierId === params.supplierId && normStatus(a.status) === 'Active'
  );
  const result = assignments.map((a) => {
    const br = find<any>('branches', a.branchId);
    return {
      id: a.branchId,
      branchId: a.branchId,
      branchCode: a.branchCode || br?.code || '',
      branchName: a.branchName || br?.name || '',
      code: a.branchCode || br?.code || '',
      name: a.branchName || br?.name || '',
      address: a.branchAddress || br?.address || '',
      status: a.status,
      deliveryDays: a.deliveryDays || [],
      deliveryDaysDisplay: a.deliveryDaysDisplay || toDayLabel(a.deliveryDays || []),
    };
  });
  return ok(result);
});

register('DELETE', '/suppliers/:supplierId/branches/:branchId', ({ params }) => {
  const listItems = list<any>('supplierBranches');
  const idx = listItems.findIndex(
    (a) => a.supplierId === params.supplierId && a.branchId === params.branchId
  );
  if (idx === -1) return fail(404, 'Không tìm thấy liên kết chi nhánh.', 'NOT_FOUND');
  listItems.splice(idx, 1);
  saveDb();
  return ok(true);
});

register('PATCH', '/suppliers/:supplierId/branches/:branchId/status', ({ params, body }) => {
  const listItems = list<any>('supplierBranches');
  const item = listItems.find(
    (a) => a.supplierId === params.supplierId && a.branchId === params.branchId
  );
  if (!item) return fail(404, 'Không tìm thấy liên kết chi nhánh.', 'NOT_FOUND');
  item.status = normStatus(body?.status);
  item.inactiveReason = item.status === 'Inactive' ? body?.reason : undefined;
  item.updatedAt = new Date().toISOString();
  saveDb();
  return ok(true);
});

register('PATCH', '/suppliers/:supplierId/branches/:branchId/delivery-days', ({ params, body }) => {
  const listItems = list<any>('supplierBranches');
  const item = listItems.find(
    (a) => a.supplierId === params.supplierId && a.branchId === params.branchId
  );
  if (!item) return fail(404, 'Không tìm thấy liên kết chi nhánh.', 'NOT_FOUND');
  const days = Array.isArray(body?.deliveryDays) ? body.deliveryDays : [];
  item.deliveryDays = days;
  item.deliveryDaysDisplay = toDayLabel(days);
  item.updatedAt = new Date().toISOString();
  saveDb();
  return ok(true);
});

register('GET', '/suppliers/:supplierId/products/export', ({ params }) => {
  const rows = list<any>('supplierProducts')
    .filter((sp) => params.supplierId === 'ALL' || sp.supplierId === params.supplierId)
    .map(enrichSupplierProduct);
  const csvLines = [
    'SKU,TenSanPham,NhaCungCap,DonViNhap,GiaNhapSi,MOQ,TrangThai',
    ...rows.map(
      (r) =>
        `"${r.sku}","${r.name}","${r.supplierName}","${r.deliveryUoM}",${r.agreedPrice},${r.moq},"${r.status}"`
    ),
  ];
  const blob = new Blob([csvLines.join('\n')], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return {
    status: 200,
    data: blob,
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="NCC_GiaNhap_MOQ_${params.supplierId}.xlsx"`,
    },
  };
});

register('POST', '/suppliers/:supplierId/products/import', ({ params, body }) => {
  const sup = find<any>('suppliers', params.supplierId);
  const file = body instanceof FormData ? (body.get('file') as File | null) : null;
  const fileName = file?.name || 'import_price_moq.xlsx';
  const existingRows = list<any>('supplierProducts')
    .filter((sp) => sp.supplierId === params.supplierId)
    .map(enrichSupplierProduct)
    .slice(0, 5);

  return ok({
    fileName,
    supplierId: params.supplierId,
    supplierCode: sup?.code || '',
    supplierName: sup?.name || '',
    summary: {
      totalRows: existingRows.length,
      successCount: existingRows.length,
      failedCount: 0,
    },
    rows: existingRows.map((r, idx) => ({
      row: idx + 2,
      productId: r.productId,
      sku: r.sku,
      productName: r.name,
      agreedWholesalePrice: r.agreedPrice,
      moq: r.moq,
      status: 'OK',
      message: 'Cập nhật hợp lệ (Demo)',
    })),
  });
});

register('POST', '/suppliers/:supplierId/products/batch', ({ params, body }) => {
  const sup = find<any>('suppliers', params.supplierId);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const spList = list<any>('supplierProducts');
  const rawItems: Array<{
    productId: string;
    agreedWholesalePrice?: number;
    minimumOrderQuantity?: number;
    allowedShortageQuantity?: number;
  }> = Array.isArray(body?.items) && body.items.length
    ? body.items
    : (body?.productIds || []).map((pid: string) => ({
        productId: pid,
        agreedWholesalePrice: body?.agreedWholesalePrice,
        minimumOrderQuantity: body?.minimumOrderQuantity ?? 1,
        allowedShortageQuantity: body?.allowedShortageQuantity ?? 0,
      }));

  const createdItems: any[] = [];
  for (const entry of rawItems) {
    const prod = find<any>('products', entry.productId);
    if (!prod) continue;
    const existing = spList.find(
      (sp) => sp.supplierId === params.supplierId && sp.productId === entry.productId
    );
    const price = Number(entry.agreedWholesalePrice ?? prod.costPrice ?? 0);
    const moq = Number(entry.minimumOrderQuantity ?? 1);
    const shortage = Number(entry.allowedShortageQuantity ?? 0);

    if (existing) {
      existing.agreedWholesalePrice = price;
      existing.agreedPrice = price;
      existing.minimumOrderQuantity = moq;
      existing.moq = moq;
      existing.allowedShortageQuantity = shortage;
      existing.allowedShortageQty = shortage;
      createdItems.push(enrichSupplierProduct(existing));
    } else {
      const created = insert('supplierProducts', {
        id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        supplierId: sup.id,
        supplierCode: sup.code,
        supplierName: sup.name,
        productId: prod.id,
        barcode: prod.barcode || '',
        sku: prod.sku || '',
        productName: prod.name,
        name: prod.name,
        categoryName: prod.categoryName || 'Chung',
        deliveryUoM: prod.units?.[0]?.unitName || prod.baseUnit || 'Cái',
        baseUoM: prod.baseUnit || 'Cái',
        agreedWholesalePrice: price,
        agreedPrice: price,
        costPrice: prod.costPrice || 0,
        effectivePurchasePrice: price,
        effectivePrice: price,
        minimumOrderQuantity: moq,
        moq,
        allowedShortageQuantity: shortage,
        allowedShortageQty: shortage,
        isPrimarySupplier: !spList.some((x) => x.productId === prod.id && x.isPrimarySupplier),
        isPrimary: !spList.some((x) => x.productId === prod.id && x.isPrimarySupplier),
        status: 'Active',
        masterProductStatus: normStatus(prod.status),
        isMasterProductActive: normStatus(prod.status) === 'Active',
      });
      createdItems.push(enrichSupplierProduct(created));
    }
  }

  const syncedBranchesCount = list<any>('supplierBranches').filter(
    (b) => b.supplierId === params.supplierId && normStatus(b.status) === 'Active'
  ).length;
  saveDb();

  return ok({
    assignedCount: createdItems.length,
    syncedBranchesCount,
    items: createdItems,
  });
});

register('GET', '/suppliers/:supplierId/products', (ctx) =>
  handleGetSupplierProducts(ctx, ctx.params.supplierId)
);

register('POST', '/suppliers/:supplierId/products', ({ params, body }) => {
  const sup = find<any>('suppliers', params.supplierId);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const prod = find<any>('products', body?.productId);
  if (!prod) return fail(404, 'Không tìm thấy sản phẩm.', 'NOT_FOUND');

  const spList = list<any>('supplierProducts');
  const dup = spList.find(
    (sp) => sp.supplierId === params.supplierId && sp.productId === body.productId
  );
  if (dup) {
    return fail(409, 'Sản phẩm này đã được gán cho nhà cung cấp.', 'CONFLICT');
  }

  const isPrimary = Boolean(body?.isPrimarySupplier);
  if (isPrimary) {
    spList.forEach((sp) => {
      if (sp.productId === body.productId) {
        sp.isPrimarySupplier = false;
        sp.isPrimary = false;
      }
    });
  }

  const price = Number(body?.agreedWholesalePrice ?? prod.costPrice ?? 0);
  const moq = Number(body?.minimumOrderQuantity ?? 1);
  const shortage = Number(body?.allowedShortageQuantity ?? 0);

  const created = insert('supplierProducts', {
    id: `sp-${Date.now()}`,
    supplierId: sup.id,
    supplierCode: sup.code,
    supplierName: sup.name,
    productId: prod.id,
    barcode: prod.barcode || '',
    sku: prod.sku || '',
    productName: prod.name,
    name: prod.name,
    categoryName: prod.categoryName || 'Chung',
    deliveryUoM: body?.deliveryUoM || prod.baseUnit || 'Cái',
    baseUoM: prod.baseUnit || 'Cái',
    agreedWholesalePrice: price,
    agreedPrice: price,
    costPrice: prod.costPrice || 0,
    effectivePurchasePrice: price,
    effectivePrice: price,
    minimumOrderQuantity: moq,
    moq,
    allowedShortageQuantity: shortage,
    allowedShortageQty: shortage,
    isPrimarySupplier: isPrimary,
    isPrimary,
    supplierProductCode: body?.supplierProductCode || undefined,
    status: 'Active',
    masterProductStatus: normStatus(prod.status),
    isMasterProductActive: normStatus(prod.status) === 'Active',
  });

  return ok(enrichSupplierProduct(created));
});

register('PUT', '/suppliers/:supplierId/products/:productId', ({ params, body }) => {
  const spList = list<any>('supplierProducts');
  const item = spList.find(
    (sp) =>
      sp.supplierId === params.supplierId &&
      (sp.productId === params.productId || sp.id === params.productId)
  );
  if (!item) return fail(404, 'Không tìm thấy sản phẩm của nhà cung cấp.', 'NOT_FOUND');

  const isPrimary = Boolean(body?.isPrimarySupplier);
  if (isPrimary) {
    spList.forEach((sp) => {
      if (sp.productId === item.productId && sp.id !== item.id) {
        sp.isPrimarySupplier = false;
        sp.isPrimary = false;
      }
    });
  }

  const price = Number(body?.agreedWholesalePrice ?? item.agreedPrice ?? 0);
  const moq = Number(body?.minimumOrderQuantity ?? item.moq ?? 1);
  const shortage = Number(body?.allowedShortageQuantity ?? item.allowedShortageQty ?? 0);

  Object.assign(item, {
    deliveryUoM: body?.deliveryUoM || item.deliveryUoM,
    agreedWholesalePrice: price,
    agreedPrice: price,
    effectivePurchasePrice: price,
    effectivePrice: price,
    minimumOrderQuantity: moq,
    moq,
    allowedShortageQuantity: shortage,
    allowedShortageQty: shortage,
    isPrimarySupplier: isPrimary,
    isPrimary,
    supplierProductCode: body?.supplierProductCode ?? item.supplierProductCode,
    updatedAt: new Date().toISOString(),
  });
  saveDb();
  return ok(enrichSupplierProduct(item));
});

register('PATCH', '/suppliers/:supplierId/products/:productId/status', ({ params, body }) => {
  const spList = list<any>('supplierProducts');
  const item = spList.find(
    (sp) =>
      sp.supplierId === params.supplierId &&
      (sp.productId === params.productId || sp.id === params.productId)
  );
  if (!item) return fail(404, 'Không tìm thấy sản phẩm của nhà cung cấp.', 'NOT_FOUND');

  item.status = normStatus(body?.status);
  item.updatedAt = new Date().toISOString();
  saveDb();
  return ok(enrichSupplierProduct(item));
});

register('PATCH', '/suppliers/:supplierId/products/:productId/primary', ({ params, body }) => {
  const spList = list<any>('supplierProducts');
  const item = spList.find(
    (sp) =>
      sp.supplierId === params.supplierId &&
      (sp.productId === params.productId || sp.id === params.productId)
  );
  if (!item) return fail(404, 'Không tìm thấy sản phẩm của nhà cung cấp.', 'NOT_FOUND');

  const isPrimary = Boolean(body?.isPrimarySupplier);
  if (isPrimary) {
    spList.forEach((sp) => {
      if (sp.productId === item.productId) {
        sp.isPrimarySupplier = sp.id === item.id;
        sp.isPrimary = sp.id === item.id;
      }
    });
  } else {
    item.isPrimarySupplier = false;
    item.isPrimary = false;
  }
  item.updatedAt = new Date().toISOString();
  saveDb();
  return ok(enrichSupplierProduct(item));
});

register('GET', '/suppliers/:id', ({ params }) => {
  const sup = find<any>('suppliers', params.id);
  if (!sup || sup.isDeleted) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok({
    ...sup,
    supplierType: normSupplierType(sup.supplierType),
    status: normStatus(sup.status),
  });
});

register('PUT', '/suppliers/:id', ({ params, body }) => {
  const existing = find<any>('suppliers', params.id);
  if (!existing || existing.isDeleted) {
    return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  }
  const updated = update('suppliers', params.id, {
    name: body?.name ?? existing.name,
    tradeName: body?.name ?? existing.tradeName,
    supplierType: body?.supplierType !== undefined ? normSupplierType(body.supplierType) : existing.supplierType,
    status: body?.status !== undefined ? normStatus(body.status) : existing.status,
    phone: body?.phone ?? existing.phone,
    email: body?.email !== undefined ? body.email : existing.email,
    taxCode: body?.taxCode !== undefined ? body.taxCode : existing.taxCode,
    address: body?.address !== undefined ? body.address : existing.address,
    contactPerson: body?.contactPerson ?? existing.contactPerson,
    paymentTermDays: body?.paymentTermDays ?? existing.paymentTermDays,
    creditLimit: body?.creditLimit ?? existing.creditLimit,
    bankName: body?.bankName !== undefined ? body.bankName : existing.bankName,
    bankAccountNumber: body?.bankAccountNumber !== undefined ? body.bankAccountNumber : existing.bankAccountNumber,
    bankAccount: body?.bankAccountNumber !== undefined ? body.bankAccountNumber : existing.bankAccount,
    bankAccountHolder: body?.bankAccountHolder !== undefined ? body.bankAccountHolder : existing.bankAccountHolder,
    accountHolder: body?.bankAccountHolder !== undefined ? body.bankAccountHolder : existing.accountHolder,
    notes: body?.notes !== undefined ? body.notes : existing.notes,
    note: body?.notes !== undefined ? body.notes : existing.note,
    linkedCustomerId: body?.linkedCustomerId !== undefined ? body.linkedCustomerId : existing.linkedCustomerId,
  });
  return ok(updated);
});

register('DELETE', '/suppliers/:id', ({ params }) => {
  const updated = update('suppliers', params.id, { isDeleted: true, status: 'Inactive' });
  if (!updated) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');
  return ok(true);
});

// ─────────────────────────────────────────────────────────────────────────────
// 4. BRANCHES (branchApi.ts)
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/branches/summaries', () => {
  const branches = list<any>('branches');
  const products = list<any>('products');
  const summaries = branches.map((b) => {
    const activeProducts = products.filter((p) => normStatus(p.status) === 'Active');
    let totalStock = 0;
    let lowStockCount = 0;
    for (const p of activeProducts) {
      const qty = getProductStockAtBranch(p, b.id);
      totalStock += qty;
      if (qty <= Number(p.minStockThreshold ?? 15)) lowStockCount += 1;
    }
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      address: b.address || '',
      managerName: b.managerName || '',
      phone: b.phone || '',
      totalProducts: activeProducts.length,
      totalStock,
      lowStockCount,
    };
  });
  return ok(summaries);
});

register('GET', '/branches', (ctx) => {
  let items = list<any>('branches').map(enrichBranchDto);

  const keyword = qStr(ctx, 'Keyword').trim().toLowerCase();
  const branchCode = qStr(ctx, 'BranchCode').trim().toLowerCase();
  const branchCodes = qArr(ctx, 'BranchCodes');
  const branchNames = qArr(ctx, 'BranchNames');
  const addresses = qArr(ctx, 'Addresses');
  const phones = qArr(ctx, 'Phones');
  const status = qStr(ctx, 'Status');

  if (keyword) {
    items = items.filter(
      (b) =>
        b.code.toLowerCase().includes(keyword) ||
        b.name.toLowerCase().includes(keyword) ||
        b.address.toLowerCase().includes(keyword) ||
        b.phone.toLowerCase().includes(keyword)
    );
  }
  if (branchCode && branchCode !== 'all') {
    items = items.filter((b) => b.code.toLowerCase() === branchCode);
  }
  if (branchCodes.length) {
    const low = branchCodes.map((x) => x.toLowerCase());
    items = items.filter((b) => low.some((v) => b.code.toLowerCase().includes(v)));
  }
  if (branchNames.length) {
    const low = branchNames.map((x) => x.toLowerCase());
    items = items.filter((b) => low.some((v) => b.name.toLowerCase().includes(v)));
  }
  if (addresses.length) {
    const low = addresses.map((x) => x.toLowerCase());
    items = items.filter((b) => low.some((v) => b.address.toLowerCase().includes(v)));
  }
  if (phones.length) {
    const low = phones.map((x) => x.toLowerCase());
    items = items.filter((b) => low.some((v) => b.phone.toLowerCase().includes(v)));
  }
  if (status && status.toLowerCase() !== 'all') {
    const target = normStatus(status);
    items = items.filter((b) => b.status === target);
  }

  const pageIndex = qNum(ctx, 1, 'PageIndex');
  const pageSize = qNum(ctx, 10, 'PageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('GET', '/branches/:id', ({ params }) => {
  const br = find<any>('branches', params.id);
  if (!br) return fail(404, 'Không tìm thấy chi nhánh.', 'NOT_FOUND');
  return ok(enrichBranchDto(br));
});

// ─────────────────────────────────────────────────────────────────────────────
// 5. DISPATCH HUB & PURCHASE ORDERS (dispatchHubApi.ts & purchaseOrderApi.ts)
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/purchase-orders/dispatch-hub/suppliers/:supplierId', (ctx) => {
  const { supplierId } = ctx.params;
  const durationDays = qNum(ctx, 14, 'DurationDays');
  const sup = find<any>('suppliers', supplierId);
  if (!sup) return fail(404, 'Không tìm thấy nhà cung cấp.', 'NOT_FOUND');

  const today = todayDateKey();
  const maxDate = addDaysKey(today, durationDays - 1);
  const cfg = getSupplierDeliveryConfigRecord(supplierId);
  const nextDelivery = addDaysKey(today, 1);
  const cutoff = computeCutoffInfo(nextDelivery, cfg);

  const assignments = list<any>('supplierBranches').filter(
    (a) => a.supplierId === supplierId && normStatus(a.status) === 'Active'
  );
  const drafts = buildMatrixDraftMap();
  const spList = list<any>('supplierProducts').filter((sp) => sp.supplierId === supplierId);
  const products = list<any>('products');

  const branches = assignments.map((a) => {
    const draft = drafts.find((d) => d.branchId === a.branchId);
    const items: any[] = [];
    for (const c of draft?.cells || []) {
      const qty = Number(c.finalQty ?? c.storeQty ?? c.employeeQty ?? 0);
      if (qty <= 0) continue;
      if (c.supplierId && c.supplierId !== supplierId) continue;
      const dKey = String(c.deliveryDate).slice(0, 10);
      if (dKey < today || dKey > maxDate) continue;
      const sp = spList.find((x) => x.productId === c.productId);
      const prod = products.find((p) => p.id === c.productId);
      if (!sp && !prod) continue;
      const po = getPoDayLookup(a.branchId, supplierId, dKey);
      const committedLine = po?.details?.find((d: any) => d.productId === c.productId);
      const cInfo = computeCutoffInfo(dKey, cfg);
      items.push({
        id: `${c.productId}_${dKey}`,
        productId: c.productId,
        name: sp?.productName || prod?.name || '',
        sku: sp?.sku || prod?.sku || '',
        unit: sp?.deliveryUoM || prod?.baseUnit || 'Cái',
        price: Number(sp?.agreedWholesalePrice ?? sp?.agreedPrice ?? prod?.costPrice ?? 0),
        qty,
        committedQty: Number(committedLine?.orderedQty ?? 0),
        deliveryDate: dKey,
        cutoffSchedule: cInfo.cutoffTimeStr,
        dayStatus: po ? 'PO_GENERATED' : cInfo.isPastCutoff ? 'LOCKED' : 'OPEN',
      });
    }
    const allDispatched = items.length > 0 && items.every((i) => i.committedQty === i.qty);
    return {
      branchId: a.branchId,
      branchCode: a.branchCode,
      branchName: a.branchName,
      status: allDispatched ? 'dispatched' : 'draft',
      items,
    };
  });

  const allDispatched =
    branches.some((b) => b.items.length > 0) &&
    branches.every((b) => b.items.length === 0 || b.status === 'dispatched');

  return ok({
    supplierId: sup.id,
    code: sup.code,
    name: sup.name,
    email: sup.email,
    serverNow: new Date().toISOString(),
    viewFrom: today,
    durationDays,
    cutoffTimeStr: cutoff.cutoffTimeStr,
    countdownDisplay: cutoff.countdownDisplay,
    remainingMinutes: cutoff.remainingMinutes,
    urgency: cutoff.urgency,
    status: allDispatched ? 'dispatched' : 'draft',
    branches,
  });
});

register('GET', '/purchase-orders/dispatch-hub/suppliers', (ctx) => {
  const keyword = qStr(ctx, 'Keyword').trim().toLowerCase();
  const urgencyFilter = qStr(ctx, 'Urgency');
  const durationDays = qNum(ctx, 14, 'DurationDays');
  const today = todayDateKey();
  const maxDate = addDaysKey(today, durationDays - 1);

  const suppliers = list<any>('suppliers').filter((s) => !s.isDeleted && normStatus(s.status) === 'Active');
  const assignments = list<any>('supplierBranches').filter((a) => normStatus(a.status) === 'Active');
  const drafts = buildMatrixDraftMap();
  const spList = list<any>('supplierProducts');
  const products = list<any>('products');

  let mapped = suppliers.map((sup) => {
    const cfg = getSupplierDeliveryConfigRecord(sup.id);
    const linked = assignments.filter((a) => a.supplierId === sup.id);
    let totalQty = 0;
    let totalAmount = 0;
    const skuSet = new Set<string>();
    const pendingChanges: any[] = [];
    let earliestDelivery = maxDate;

    const branchSummaries = linked.map((a) => {
      const draft = drafts.find((d) => d.branchId === a.branchId);
      let bQty = 0;
      let bAmt = 0;
      const bSkuSet = new Set<string>();
      let bHasPending = false;
      let bDispatched = false;

      for (const c of draft?.cells || []) {
        const qty = Number(c.finalQty ?? c.storeQty ?? c.employeeQty ?? 0);
        if (qty <= 0) continue;
        if (c.supplierId && c.supplierId !== sup.id) continue;
        const dKey = String(c.deliveryDate).slice(0, 10);
        if (dKey < today || dKey > maxDate) continue;

        if (dKey < earliestDelivery) earliestDelivery = dKey;
        const sp = spList.find((x) => x.supplierId === sup.id && x.productId === c.productId);
        const prod = products.find((p) => p.id === c.productId);
        const price = Number(sp?.agreedWholesalePrice ?? sp?.agreedPrice ?? prod?.costPrice ?? 0);

        bQty += qty;
        bAmt += qty * price;
        bSkuSet.add(c.productId);
        skuSet.add(c.productId);

        const po = getPoDayLookup(a.branchId, sup.id, dKey);
        if (po) {
          bDispatched = true;
          const committed = Number(
            po.details?.find((d: any) => d.productId === c.productId)?.orderedQty ?? 0
          );
          if (committed !== qty) {
            bHasPending = true;
            const cInfo = computeCutoffInfo(dKey, cfg);
            pendingChanges.push({
              productId: c.productId,
              productName: prod?.name || sp?.productName || '',
              sku: prod?.sku || sp?.sku || '',
              unit: sp?.deliveryUoM || prod?.baseUnit || 'Cái',
              deliveryDate: dKey,
              draftQty: qty,
              committedQty: committed,
              poCode: po.code,
              branchId: a.branchId,
              branchCode: a.branchCode,
              branchName: a.branchName,
              updateStatus: cInfo.isPastCutoff ? 'LOCKED_CUTOFF' : 'EDITABLE',
            });
          }
        }
      }

      totalQty += bQty;
      totalAmount += bAmt;

      return {
        branchId: a.branchId,
        branchCode: a.branchCode,
        branchName: a.branchName,
        skuCount: bSkuSet.size,
        totalQty: bQty,
        totalAmount: bAmt,
        status: bDispatched && !bHasPending ? 'dispatched' : 'draft',
        hasPendingChanges: bHasPending,
      };
    });

    const cutoff = computeCutoffInfo(earliestDelivery, cfg);
    const activePo = list<any>('purchaseOrders').find(
      (po) => po.supplierId === sup.id && po.status !== 'CANCELLED' && String(po.deliveryDate || '').slice(0, 10) >= today
    );
    const branchesWithQty = branchSummaries.filter((b) => b.totalQty > 0).length;
    const isDispatched = Boolean(activePo && totalQty === 0) || (branchesWithQty > 0 && branchSummaries.filter((b) => b.totalQty > 0).every((b) => b.status === 'dispatched'));

    return {
      supplierId: sup.id,
      code: sup.code,
      name: sup.name,
      cutoffTimeStr: cutoff.cutoffTimeStr,
      countdownDisplay: cutoff.countdownDisplay,
      remainingMinutes: cutoff.remainingMinutes,
      urgency: cutoff.urgency,
      expectedDelivery: earliestDelivery,
      status: isDispatched ? 'dispatched' : 'draft',
      poCode: activePo?.code,
      canAmend: Boolean(activePo && !cutoff.isPastCutoff),
      hasPendingChanges: pendingChanges.length > 0,
      pendingChangeLineCount: pendingChanges.length,
      pendingChanges,
      linkedBranchCount: linked.length,
      branchesWithQty,
      skuCount: skuSet.size,
      totalQty,
      totalAmount,
      branches: branchSummaries,
    };
  });

  if (keyword) {
    mapped = mapped.filter(
      (s) => s.name.toLowerCase().includes(keyword) || s.code.toLowerCase().includes(keyword)
    );
  }

  const counts = {
    all: mapped.length,
    critical: mapped.filter((s) => s.status !== 'dispatched' && s.urgency === 'critical').length,
    today: mapped.filter((s) => s.status !== 'dispatched' && s.urgency === 'today').length,
    later: mapped.filter((s) => s.status !== 'dispatched' && s.urgency === 'later').length,
    completed: mapped.filter((s) => s.status === 'dispatched').length,
  };

  if (urgencyFilter && urgencyFilter !== 'all') {
    if (urgencyFilter === 'completed') {
      mapped = mapped.filter((s) => s.status === 'dispatched');
    } else {
      mapped = mapped.filter((s) => s.status !== 'dispatched' && s.urgency === urgencyFilter);
    }
  }

  return ok({
    serverNow: new Date().toISOString(),
    viewFrom: today,
    durationDays,
    suppliers: mapped,
    counts,
  });
});

register('GET', '/purchase-orders/dispatch-hub', (ctx) => {
  const branchId = qStr(ctx, 'BranchId') || 'b1000000-0000-4000-8000-000000000001';
  const br = find<any>('branches', branchId);
  const viewFrom = qStr(ctx, 'ViewFrom') || todayDateKey();
  const durationDays = qNum(ctx, 14, 'DurationDays');
  const keyword = qStr(ctx, 'Keyword').trim().toLowerCase();
  const urgencyFilter = qStr(ctx, 'Urgency');
  const scope = qStr(ctx, 'Scope') || 'DAYS_14';
  const maxDate = addDaysKey(viewFrom, durationDays - 1);

  const drafts = buildMatrixDraftMap();
  const draft = drafts.find((d) => d.branchId === branchId);
  const assignments = list<any>('supplierBranches').filter(
    (a) => a.branchId === branchId && normStatus(a.status) === 'Active'
  );
  const suppliers = list<any>('suppliers');
  const spList = list<any>('supplierProducts');
  const products = list<any>('products');

  let totalDraftAmount = 0;
  let totalDraftLines = 0;

  let hubSuppliers = assignments
    .map((a) => {
      const sup = suppliers.find((s) => s.id === a.supplierId);
      if (!sup || sup.isDeleted) return null;
      const cfg = getSupplierDeliveryConfigRecord(sup.id);
      const items: any[] = [];
      let earliest = maxDate;

      for (const c of draft?.cells || []) {
        const qty = Number(c.finalQty ?? c.storeQty ?? c.employeeQty ?? 0);
        if (qty <= 0) continue;
        if (c.supplierId && c.supplierId !== sup.id) continue;
        const dKey = String(c.deliveryDate).slice(0, 10);
        if (dKey < viewFrom || dKey > maxDate) continue;
        if (dKey < earliest) earliest = dKey;

        const sp = spList.find((x) => x.supplierId === sup.id && x.productId === c.productId);
        const prod = products.find((p) => p.id === c.productId);
        const price = Number(sp?.agreedWholesalePrice ?? sp?.agreedPrice ?? prod?.costPrice ?? 0);
        const cInfo = computeCutoffInfo(dKey, cfg);
        totalDraftAmount += qty * price;
        totalDraftLines += 1;

        items.push({
          id: `${c.productId}_${dKey}`,
          productId: c.productId,
          name: sp?.productName || prod?.name || '',
          sku: sp?.sku || prod?.sku || '',
          unit: sp?.deliveryUoM || prod?.baseUnit || 'Cái',
          price,
          qty,
          deliveryDate: dKey,
          cutoffSchedule: cInfo.cutoffTimeStr,
        });
      }

      const cutoff = computeCutoffInfo(earliest, cfg);
      const activePo = getPoDayLookup(branchId, sup.id, earliest);
      return {
        supplierId: sup.id,
        code: sup.code,
        name: sup.name,
        categoryTags: [],
        cutoffTimeStr: cutoff.cutoffTimeStr,
        countdownDisplay: cutoff.countdownDisplay,
        remainingMinutes: cutoff.remainingMinutes,
        urgency: cutoff.urgency,
        expectedDelivery: earliest,
        minOrderValue: 0,
        items,
        note: draft?.note || '',
        status: activePo ? 'dispatched' : 'draft',
        poCode: activePo?.code,
        canAmend: Boolean(activePo && !cutoff.isPastCutoff),
        dispatchedAt: activePo?.createdAt,
        draftPoId: draft?.id,
      };
    })
    .filter(Boolean) as any[];

  if (keyword) {
    hubSuppliers = hubSuppliers.filter(
      (s) => s.name.toLowerCase().includes(keyword) || s.code.toLowerCase().includes(keyword)
    );
  }

  const counts = {
    all: hubSuppliers.length,
    critical: hubSuppliers.filter((s) => s.status !== 'dispatched' && s.urgency === 'critical').length,
    today: hubSuppliers.filter((s) => s.status !== 'dispatched' && s.urgency === 'today').length,
    later: hubSuppliers.filter((s) => s.status !== 'dispatched' && s.urgency === 'later').length,
    completed: hubSuppliers.filter((s) => s.status === 'dispatched').length,
  };

  if (urgencyFilter && urgencyFilter !== 'all') {
    if (urgencyFilter === 'completed') {
      hubSuppliers = hubSuppliers.filter((s) => s.status === 'dispatched');
    } else {
      hubSuppliers = hubSuppliers.filter(
        (s) => s.status !== 'dispatched' && s.urgency === urgencyFilter
      );
    }
  }

  return ok({
    branchId,
    branchName: br?.name || '',
    serverNow: new Date().toISOString(),
    viewFrom,
    durationDays,
    draftPoId: draft?.id,
    scope,
    weekStartDate: viewFrom,
    weekEndDate: maxDate,
    expectedPoCount: hubSuppliers.filter((s) => s.items.length > 0).length,
    totalDraftAmount,
    totalDraftLines,
    suppliers: hubSuppliers,
    counts,
  });
});

register('GET', '/purchase-orders/dispatch-packages/:packageId/download', ({ params }) => {
  const pkg = find<any>('dispatchBatches', params.packageId);
  const content = pkg
    ? `Dispatch Package: ${pkg.fileName}\nSupplier: ${pkg.supplierName}\nPOs: ${(pkg.purchaseOrderCodes || []).join(', ')}`
    : `Dispatch Package ${params.packageId}`;
  const blob = new Blob([content], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return {
    status: 200,
    data: blob,
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${pkg?.fileName || 'dispatch-package.xlsx'}"`,
    },
  };
});

register('POST', '/purchase-orders/dispatch-packages/:packageId/cancel-schedule', ({ params }) => {
  const pkg = find<any>('dispatchBatches', params.packageId);
  if (!pkg) return fail(404, 'Không tìm thấy gói gửi đơn.', 'NOT_FOUND');
  pkg.emailStatus = 'CANCELLED';
  pkg.canCancelSchedule = false;
  pkg.canRetryEmail = true;
  saveDb();
  return ok(pkg);
});

register('POST', '/purchase-orders/dispatch-packages/:packageId/retry-email', ({ params }) => {
  const pkg = find<any>('dispatchBatches', params.packageId);
  if (!pkg) return fail(404, 'Không tìm thấy gói gửi đơn.', 'NOT_FOUND');
  pkg.emailStatus = 'SENT';
  pkg.sentAtUtc = new Date().toISOString();
  pkg.attemptCount = Number(pkg.attemptCount || 0) + 1;
  pkg.canRetryEmail = false;
  pkg.canCancelSchedule = false;
  saveDb();
  return ok(pkg);
});

register('GET', '/purchase-orders/dispatch-packages/:packageId', ({ params }) => {
  const pkg = find<any>('dispatchBatches', params.packageId);
  if (!pkg) return fail(404, 'Không tìm thấy gói gửi đơn.', 'NOT_FOUND');
  return ok(pkg);
});

register('POST', '/purchase-orders/matrix/suggestions', ({ body }) => {
  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const supplierId = body?.supplierId;
  const viewFrom = body?.viewFrom || todayDateKey();
  const durationDays = Number(body?.durationDays ?? 7);

  const spList = list<any>('supplierProducts')
    .filter((sp) => normStatus(sp.status) === 'Active')
    .filter((sp) => !supplierId || sp.supplierId === supplierId);
  const products = list<any>('products');
  const assignedSupIds = new Set(
    list<any>('supplierBranches')
      .filter((a) => a.branchId === branchId && normStatus(a.status) === 'Active')
      .map((a) => a.supplierId)
  );

  const suggestions: any[] = [];
  const nextDate = addDaysKey(viewFrom, 1);

  for (const sp of spList) {
    if (!assignedSupIds.has(sp.supplierId)) continue;
    const prod = products.find((p) => p.id === sp.productId);
    if (!prod || normStatus(prod.status) !== 'Active') continue;

    const availableStock = getProductStockAtBranch(prod, branchId);
    const safetyStock = Number(prod.minStockThreshold ?? 15);
    const salesPerDay = Math.max(2, Math.round(availableStock / 15));
    const forecastDemand = salesPerDay * Math.min(durationDays, 7);
    const incomingQty = 0;
    const rawSuggested = Math.max(0, forecastDemand + safetyStock - availableStock - incomingQty);
    const moq = Number(sp.minimumOrderQuantity ?? sp.moq ?? 1);
    const suggestedQty = rawSuggested > 0 ? Math.max(moq, Math.ceil(rawSuggested / 10)) : 0;

    if (suggestedQty > 0) {
      suggestions.push({
        productId: sp.productId,
        supplierId: sp.supplierId,
        deliveryDate: nextDate,
        suggestedQty,
        avg7: salesPerDay,
        avg30: salesPerDay,
        salesPerDay,
        coverageDays: 7,
        forecastDemand,
        availableStock,
        incomingQty,
        safetyStock,
        rawSuggested,
        moq,
        orderMultiple: 1,
      });
    }
  }

  return ok(suggestions);
});

register('POST', '/purchase-orders/matrix/draft', ({ body }) => {
  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const cells = Array.isArray(body?.cells) ? body.cells : [];
  const draft = upsertDraftCells(branchId, cells, body?.note);
  return ok({ draftId: draft.id, savedCells: cells.length });
});

register('POST', '/purchase-orders/matrix/excel/preview', ({ body }) => {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const file = isForm ? (body.get('file') as File | null) : null;
  const branchId = isForm ? String(body.get('branchId') || '') : body?.branchId || '';
  const supplierId = isForm ? String(body.get('supplierId') || '') : body?.supplierId || '';
  const viewFrom = isForm ? String(body.get('viewFrom') || todayDateKey()) : todayDateKey();
  const durationDays = isForm ? Number(body.get('durationDays') || 7) : 7;
  let allowedProducts: Array<{ productId: string; supplierId: string }> = [];
  if (isForm) {
    try {
      allowedProducts = JSON.parse(String(body.get('allowedProducts') || '[]'));
    } catch {
      allowedProducts = [];
    }
  }

  const br = find<any>('branches', branchId);
  const sup = supplierId ? find<any>('suppliers', supplierId) : null;
  const products = list<any>('products');
  const previewDate = addDaysKey(viewFrom, 1);

  const cellsToApply = allowedProducts.slice(0, 5).map((ap, idx) => {
    const prod = products.find((p) => p.id === ap.productId);
    return {
      row: idx + 5,
      productId: ap.productId,
      supplierId: ap.supplierId,
      productCode: prod?.sku || '',
      productName: prod?.name || '',
      deliveryDate: previewDate,
      dateLabel: previewDate,
      quantity: 5,
    };
  });

  return ok({
    valid: true,
    fileName: file?.name || 'matrix_import.xlsx',
    fileSize: file?.size || 10240,
    scopeStatus: {
      branchMatched: true,
      branchExpected: br?.name || branchId,
      supplierMatched: true,
      supplierExpected: sup?.name || 'Tất cả NCC',
      periodMatched: true,
      periodExpected: `${viewFrom} - ${addDaysKey(viewFrom, durationDays - 1)}`,
      productsInFilterCount: allowedProducts.length,
    },
    summary: {
      totalCells: cellsToApply.length,
      validCells: cellsToApply.length,
      errorCount: 0,
      warningCount: 0,
      ignoredCells: 0,
      skippedOwnerLocked: 0,
      outOfFilterCount: 0,
    },
    errors: [],
    warnings: [],
    cellsToApply,
  });
});

register('POST', '/purchase-orders/matrix/excel/import', ({ body }) => {
  const branchId = body?.branchId || 'b1000000-0000-4000-8000-000000000001';
  const rawCells: any[] = Array.isArray(body?.cells) ? body.cells : [];
  const mappedCells = rawCells.map((c) => ({
    productId: c.productId,
    supplierId: c.supplierId,
    deliveryDate: c.deliveryDate,
    employeeQty: Number(c.quantity ?? 0),
    storeQty: null,
    isOwnerAdjusted: false,
    finalQty: Number(c.quantity ?? 0),
  }));
  upsertDraftCells(branchId, mappedCells);

  const uniqueDays = Array.from(new Set(rawCells.map((c) => String(c.deliveryDate).slice(0, 10))));
  return ok({
    summary: {
      appliedCells: mappedCells.length,
      successDayCount: uniqueDays.length,
      skippedOwnerLocked: 0,
    },
    successDays: uniqueDays,
  });
});

register('POST', '/purchase-orders/matrix/split/preview', ({ body }) => {
  return ok(buildSplitPreviewOrExecute(body, true));
});

register('POST', '/purchase-orders/matrix/split', ({ body }) => {
  return ok(buildSplitPreviewOrExecute(body, false));
});

register('GET', '/purchase-orders/matrix', (ctx) => {
  const branchId = qStr(ctx, 'BranchId') || 'b1000000-0000-4000-8000-000000000001';
  const supplierId = qStr(ctx, 'SupplierId');
  const viewFrom = qStr(ctx, 'ViewFrom') || todayDateKey();
  const durationDays = qNum(ctx, 7, 'DurationDays');
  const maxDate = addDaysKey(viewFrom, durationDays - 1);

  const br = find<any>('branches', branchId);
  const suppliers = list<any>('suppliers');
  const products = list<any>('products');
  const assignments = list<any>('supplierBranches').filter((a) => a.branchId === branchId);
  const spList = list<any>('supplierProducts');

  const assignedSupIds = new Set(assignments.map((a) => a.supplierId));
  const filteredSp = spList.filter((sp) => {
    if (supplierId && supplierId !== 'ALL') return sp.supplierId === supplierId;
    return assignedSupIds.has(sp.supplierId);
  });

  const matrixProducts = filteredSp.map((sp) => {
    const prod = products.find((p) => p.id === sp.productId);
    const sup = suppliers.find((s) => s.id === sp.supplierId);
    const sba = assignments.find((a) => a.branchId === branchId && a.supplierId === sp.supplierId);

    const isProductActive = normStatus(prod?.status) === 'Active';
    const isSupplierActive = Boolean(sup && !sup.isDeleted && normStatus(sup.status) === 'Active');
    const isSupplierProductActive = normStatus(sp.status) === 'Active';
    const isSupplierBranchActive = Boolean(sba && normStatus(sba.status) === 'Active');
    const isBranchProductActive = true;
    const isRowDisabled = !(
      isProductActive &&
      isSupplierActive &&
      isSupplierProductActive &&
      isSupplierBranchActive &&
      isBranchProductActive
    );

    const soh = prod ? getProductStockAtBranch(prod, branchId) : 0;
    return {
      id: sp.productId,
      supplierId: sp.supplierId,
      supplierName: sup?.name || sp.supplierName || '',
      category: prod?.categoryName || sp.categoryName || 'Chung',
      name: prod?.name || sp.productName || '',
      sku: prod?.sku || sp.sku || '',
      barcode: prod?.barcode || sp.barcode || '',
      unit: sp.deliveryUoM || prod?.baseUnit || 'Cái',
      price: Number(sp.agreedWholesalePrice ?? sp.agreedPrice ?? prod?.costPrice ?? 0),
      moq: Number(sp.minimumOrderQuantity ?? sp.moq ?? 1),
      orderMultiple: 1,
      soh,
      salesPerDay: Math.max(1, Math.round(soh / 12)),
      safetyStock: Number(prod?.minStockThreshold ?? 15),
      isProductActive,
      isSupplierActive,
      isSupplierProductActive,
      isSupplierBranchActive,
      supplierBranchInactiveReason: sba?.inactiveReason,
      isBranchProductActive,
      isRowDisabled,
      rowDisabledReason: !isSupplierBranchActive
        ? sba?.inactiveReason || 'NCC chưa kích hoạt tại chi nhánh này'
        : !isSupplierProductActive
        ? 'Ngừng cung cấp từ NCC'
        : !isProductActive
        ? 'Sản phẩm đã ngừng kinh doanh'
        : undefined,
    };
  });

  const drafts = buildMatrixDraftMap();
  const draft = drafts.find((d) => d.branchId === branchId);
  const cells = (draft?.cells || []).filter((c: any) => {
    const dKey = String(c.deliveryDate).slice(0, 10);
    if (dKey < viewFrom || dKey > maxDate) return false;
    if (supplierId && supplierId !== 'ALL' && c.supplierId !== supplierId) return false;
    return true;
  });

  const targetSupplierIds = Array.from(
    new Set(matrixProducts.map((p) => p.supplierId))
  );
  const supplierConfigs = targetSupplierIds.map((sid) => {
    const sup = suppliers.find((s) => s.id === sid);
    const sba = assignments.find((a) => a.supplierId === sid);
    const cfg = getSupplierDeliveryConfigRecord(sid);
    return {
      supplierId: sid,
      supplierCode: sup?.code || '',
      supplierName: sup?.name || '',
      isActive: Boolean(sup && !sup.isDeleted && normStatus(sup.status) === 'Active'),
      isAssignedToBranch: Boolean(sba && normStatus(sba.status) === 'Active'),
      inactiveReason: sba?.inactiveReason,
      cutoffTime: cfg.cutoffTime || '15:00',
      cutoffDayOffset: cfg.cutoffDayOffset ?? 1,
      minOrderQuantity: cfg.minOrderQuantity ?? 1,
      activeDeliveryDays: cfg.activeDeliveryDays || [1, 2, 3, 4, 5, 6],
      blackoutDates: (cfg.holidays || []).map((h: any) => h.fromDate).filter(Boolean),
    };
  });

  const dayStatuses: any[] = [];
  for (const sc of supplierConfigs) {
    const cfg = getSupplierDeliveryConfigRecord(sc.supplierId);
    for (let i = 0; i < durationDays; i += 1) {
      const dateKey = addDaysKey(viewFrom, i);
      const jsDow = new Date(`${dateKey}T00:00:00Z`).getUTCDay();
      const po = getPoDayLookup(branchId, sc.supplierId, dateKey);
      const cInfo = computeCutoffInfo(dateKey, cfg);

      let deliveryDateStatus = 'OPEN';
      let primaryReasonCode: string | undefined;
      if (po) {
        deliveryDateStatus =
          po.status === 'COMPLETED' || po.status === 'RECEIVED' ? 'FINALIZED' : 'OPEN';
      } else if (!sc.activeDeliveryDays.includes(jsDow)) {
        deliveryDateStatus = 'SUPPLIER_OFF';
        primaryReasonCode = 'OFF_DELIVERY_DAY';
      } else if (cInfo.isPastCutoff) {
        deliveryDateStatus = 'LOCKED';
        primaryReasonCode = 'PAST_CUTOFF';
      } else if (cInfo.urgency === 'today' || cInfo.urgency === 'critical') {
        deliveryDateStatus = 'CUTOFF_DUE';
      }

      dayStatuses.push({
        supplierId: sc.supplierId,
        deliveryDate: dateKey,
        deliveryDateStatus,
        cutoffDateTime: cInfo.cutoffIso,
        primaryReasonCode,
        poCode: po?.code,
        poId: po?.id,
      });
    }
  }

  return ok({
    branchId,
    branchName: br?.name || '',
    branchIsActive: br ? normStatus(br.status) === 'Active' : true,
    supplierId: supplierId && supplierId !== 'ALL' ? supplierId : undefined,
    viewFrom,
    durationDays,
    serverNow: new Date().toISOString(),
    products: matrixProducts,
    cells,
    supplierConfigs,
    dayStatuses,
    draftPoId: draft?.id,
    status: 'DRAFT',
  });
});

register('GET', '/purchase-orders', (ctx) => {
  let items = list<any>('purchaseOrders').filter((po) => po.status !== 'DRAFT');

  const branchId = qStr(ctx, 'BranchId');
  const supplierId = qStr(ctx, 'SupplierId');
  const status = qStr(ctx, 'Status');
  const dateFrom = qStr(ctx, 'DateFrom');
  const dateTo = qStr(ctx, 'DateTo');
  const keyword = qStr(ctx, 'Keyword').trim().toLowerCase();

  if (branchId && branchId.toLowerCase() !== 'all') {
    items = items.filter((po) => po.branchId === branchId);
  }
  if (supplierId && supplierId.toLowerCase() !== 'all') {
    items = items.filter((po) => po.supplierId === supplierId);
  }
  if (status && status.toLowerCase() !== 'all') {
    items = items.filter((po) => po.status === status);
  }
  if (dateFrom) {
    items = items.filter((po) => String(po.deliveryDate || po.createdAt).slice(0, 10) >= dateFrom);
  }
  if (dateTo) {
    items = items.filter((po) => String(po.deliveryDate || po.createdAt).slice(0, 10) <= dateTo);
  }
  if (keyword) {
    items = items.filter(
      (po) =>
        (po.code || '').toLowerCase().includes(keyword) ||
        (po.supplierName || '').toLowerCase().includes(keyword) ||
        (po.supplierCode || '').toLowerCase().includes(keyword) ||
        (po.branchName || '').toLowerCase().includes(keyword)
    );
  }

  const pageIndex = qNum(ctx, 1, 'PageIndex');
  const pageSize = qNum(ctx, 10, 'PageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('PATCH', '/purchase-orders/:id/status', (ctx) => {
  const po = find<any>('purchaseOrders', ctx.params.id);
  if (!po) return fail(404, 'Không tìm thấy đơn mua hàng.', 'NOT_FOUND');

  const status = ctx.body?.status || qStr(ctx, 'status');
  const reason = ctx.body?.reason || qStr(ctx, 'reason');

  if (status) po.status = status;
  if (reason) {
    po.cancellationReason = reason;
    po.note = po.note ? `${po.note} (${reason})` : reason;
  }
  if (status === 'APPROVED') {
    po.approvedByName = 'Trần Minh Chủ Tiệm';
  }
  po.updatedAt = new Date().toISOString();
  saveDb();
  return ok(true);
});

register('GET', '/purchase-orders/:id', ({ params }) => {
  const po = find<any>('purchaseOrders', params.id);
  if (!po) return fail(404, 'Không tìm thấy đơn mua hàng.', 'NOT_FOUND');
  return ok(po);
});

// ─────────────────────────────────────────────────────────────────────────────
// 6. GOODS RECEIPTS (goodsReceiptApi.ts) — specific paths first
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/goods-receipts/po-lookup', (ctx) => {
  const branchId = qStr(ctx, 'branchId');
  const eligibleStatuses = new Set([
    'APPROVED',
    'DISPATCHED',
    'SENT',
    'CONFIRMED',
    'PARTIALLY_RECEIVED',
  ]);
  const activeDraftGrns = new Set(
    list<any>('goodsReceipts')
      .filter((g) => g.status === 'DRAFT' && g.purchaseOrderId)
      .map((g) => g.purchaseOrderId)
  );

  let pos = list<any>('purchaseOrders').filter(
    (po) => eligibleStatuses.has(po.status) && !activeDraftGrns.has(po.id)
  );
  if (branchId && branchId !== 'ALL') {
    pos = pos.filter((po) => po.branchId === branchId);
  }

  return ok(
    pos.map((po) => ({
      id: po.id,
      code: po.code,
      branchId: po.branchId,
      branchCode: po.branchCode,
      branchName: po.branchName,
      supplierId: po.supplierId,
      supplierCode: po.supplierCode,
      supplierName: po.supplierName,
      deliveryDate: po.deliveryDate,
    }))
  );
});

register('GET', '/goods-receipts/po-details/:poId', ({ params }) => {
  const po = find<any>('purchaseOrders', params.poId);
  if (!po) return fail(404, 'Không tìm thấy đơn mua hàng.', 'NOT_FOUND');

  const products = list<any>('products');
  return ok({
    id: po.id,
    code: po.code,
    supplierId: po.supplierId,
    supplierCode: po.supplierCode,
    supplierName: po.supplierName,
    branchId: po.branchId,
    branchCode: po.branchCode,
    branchName: po.branchName,
    deliveryDate: po.deliveryDate || null,
    sourceType: po.sourceType || null,
    sourceSupplierReturnId: po.sourceSupplierReturnId || null,
    items: (po.details || []).map((d: any) => {
      const prod = products.find((p) => p.id === d.productId);
      return {
        purchaseOrderDetailId: d.id,
        productId: d.productId,
        productCode: d.sku || prod?.sku || '',
        productName: d.productName || prod?.name || '',
        unit: d.unit || prod?.baseUnit || 'Cái',
        hasBatches: Boolean(prod?.expiryDate || prod?.batchCode),
        orderedQty: Math.max(0, Number(d.orderedQty || 0) - Number(d.receivedQty || 0)),
        unitPrice: Number(d.unitPrice || 0),
        lineAmount: Number(d.lineAmount || 0),
      };
    }),
  });
});

register('GET', '/goods-receipts', (ctx) => {
  let items = list<any>('goodsReceipts');

  const branchId = qStr(ctx, 'branchId');
  const supplierId = qStr(ctx, 'supplierId');
  const status = qStr(ctx, 'status');
  const isTodayDelivery = qBool(ctx, 'isTodayDelivery');
  const hasMismatch = qBool(ctx, 'hasMismatch');
  const keyword = qStr(ctx, 'keyword').trim().toLowerCase();
  const fromDate = qStr(ctx, 'fromDate');
  const toDate = qStr(ctx, 'toDate');
  const today = todayDateKey();

  if (branchId && branchId !== 'ALL') {
    items = items.filter((g) => g.branchId === branchId);
  }
  if (supplierId && supplierId !== 'ALL') {
    items = items.filter(
      (g) =>
        g.supplierId === supplierId ||
        (g.supplierCode || '').toLowerCase() === supplierId.toLowerCase()
    );
  }
  if (status) {
    items = items.filter((g) => g.status === status);
  }
  if (isTodayDelivery === true) {
    items = items.filter((g) => String(g.receivedAtUtc || '').slice(0, 10) === today);
  }
  if (hasMismatch === true) {
    items = items.filter((g) => Boolean(g.hasMismatch));
  }
  if (fromDate) {
    items = items.filter((g) => String(g.receivedAtUtc || '').slice(0, 10) >= fromDate);
  }
  if (toDate) {
    items = items.filter((g) => String(g.receivedAtUtc || '').slice(0, 10) <= toDate);
  }
  if (keyword) {
    items = items.filter(
      (g) =>
        (g.code || '').toLowerCase().includes(keyword) ||
        (g.purchaseOrderCode || '').toLowerCase().includes(keyword) ||
        (g.supplierName || '').toLowerCase().includes(keyword) ||
        (g.supplierCode || '').toLowerCase().includes(keyword)
    );
  }

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 20, 'pageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('POST', '/goods-receipts', ({ body }) => {
  const po = body?.purchaseOrderId ? find<any>('purchaseOrders', body.purchaseOrderId) : null;
  const sup = find<any>('suppliers', body?.supplierId || po?.supplierId);
  const br = find<any>('branches', body?.branchId || po?.branchId);
  const products = list<any>('products');
  const existingGrns = list<any>('goodsReceipts');

  const rawLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const lines = rawLines.map((l, idx) => {
    const prod = products.find((p) => p.id === l.productId);
    const orderedQty = Number(l.orderedQty ?? 0);
    const deliveredQty = Number(l.deliveredQty ?? l.acceptedQty ?? 0);
    const acceptedQty = Number(l.acceptedQty ?? deliveredQty);
    const rejectedQty = Number(l.rejectedQty ?? Math.max(0, deliveredQty - acceptedQty));
    const shortageQty = Math.max(0, orderedQty - deliveredQty);
    const differenceQty = acceptedQty - orderedQty;
    const unitPrice = Number(l.unitPrice ?? 0);
    const lineAmount = acceptedQty * unitPrice;

    return {
      id: `grnl-${Date.now()}-${idx + 1}`,
      productId: l.productId,
      productCode: prod?.sku || l.productCode || '',
      productName: prod?.name || l.productName || '',
      unit: prod?.baseUnit || l.unit || 'Cái',
      hasBatches: Boolean(l.manageBatch ?? l.hasBatches ?? false),
      purchaseOrderDetailId: l.purchaseOrderDetailId,
      orderedQty,
      deliveredQty,
      acceptedQty,
      rejectedQty,
      shortageQty,
      differenceQty,
      unitPrice,
      lineAmount,
      batchCode: l.batchCode,
      manufactureDate: l.manufactureDate,
      expiryDate: l.expiryDate,
      isNearExpiry: false,
      discountAllocated: 0,
      vatAllocated: 0,
      purchaseUnitCost: unitPrice,
      qualityStatus: rejectedQty > 0 ? 'PARTIAL_REJECTED' : 'PASS',
      rejectionReason: l.rejectionReason,
      rejectionNote: l.rejectionNote,
      note: l.note,
    };
  });

  const subTotal = lines.reduce((s, l) => s + l.lineAmount, 0);
  const discountAmount = Number(body?.discountAmount ?? 0);
  const vatPercent = Number(body?.vatPercent ?? 0);
  const vatAmount = Math.round(((subTotal - discountAmount) * vatPercent) / 100);
  const grandTotal = Math.max(0, subTotal - discountAmount + vatAmount);

  const totalOrderedQty = lines.reduce((s, l) => s + l.orderedQty, 0);
  const totalReceivedQty = lines.reduce((s, l) => s + l.deliveredQty, 0);
  const totalAcceptedQty = lines.reduce((s, l) => s + l.acceptedQty, 0);
  const totalRejectedQty = lines.reduce((s, l) => s + l.rejectedQty, 0);
  const totalShortageQty = lines.reduce((s, l) => s + l.shortageQty, 0);
  const hasMismatch = totalRejectedQty > 0 || totalShortageQty > 0 || totalAcceptedQty !== totalOrderedQty;

  const created = insert('goodsReceipts', {
    id: `grn-${Date.now()}`,
    code: nextCode('GRN', existingGrns),
    purchaseOrderId: po?.id || body?.purchaseOrderId || undefined,
    purchaseOrderCode: po?.code || undefined,
    supplierId: sup?.id || body?.supplierId || '',
    supplierCode: sup?.code || '',
    supplierName: sup?.name || '',
    branchId: br?.id || body?.branchId || '',
    branchCode: br?.code || '',
    branchName: br?.name || '',
    status: 'DRAFT',
    receivedAtUtc: new Date().toISOString(),
    invoiceNo: body?.invoiceNo,
    receiverUserId: 'a1000000-0000-4000-8000-000000000001',
    receiverName: 'Trần Minh Chủ Tiệm',
    subTotal,
    discountAmount,
    vatPercent,
    vatAmount,
    grandTotal,
    paymentMethod: body?.paymentMethod || 'CREDIT',
    totalItems: lines.length,
    totalOrderedQty,
    totalReceivedQty,
    totalAcceptedQty,
    totalRejectedQty,
    totalShortageQty,
    hasMismatch,
    note: body?.note,
    lines,
  });

  if (po) {
    po.activeGoodsReceiptId = created.id;
    po.activeGoodsReceiptCode = created.code;
    po.activeGoodsReceiptStatus = 'DRAFT';
    saveDb();
  }

  if (body?.autoComplete) {
    finalizeGoodsReceipt(created, body?.note);
  }

  return ok(created);
});

register('POST', '/goods-receipts/:id/complete', ({ params, body }) => {
  const grn = find<any>('goodsReceipts', params.id);
  if (!grn) return fail(404, 'Không tìm thấy phiếu nhập kho.', 'NOT_FOUND');
  if (grn.status === 'COMPLETED') return ok(grn);
  if (grn.status === 'CANCELLED') {
    return fail(400, 'Phiếu nhập kho đã bị hủy.', 'INVALID_STATUS');
  }
  return ok(finalizeGoodsReceipt(grn, body?.note));
});

register('POST', '/goods-receipts/:id/cancel', ({ params, body }) => {
  const grn = find<any>('goodsReceipts', params.id);
  if (!grn) return fail(404, 'Không tìm thấy phiếu nhập kho.', 'NOT_FOUND');
  if (grn.status === 'COMPLETED') {
    return fail(400, 'Không thể hủy phiếu nhập kho đã hoàn tất.', 'INVALID_STATUS');
  }
  grn.status = 'CANCELLED';
  grn.cancellationReason = body?.reason || 'Hủy phiếu nhập kho';
  grn.cancelledByUserId = 'a1000000-0000-4000-8000-000000000001';
  grn.cancelledByName = 'Trần Minh Chủ Tiệm';
  grn.cancelledAtUtc = new Date().toISOString();

  if (grn.purchaseOrderId) {
    const po = find<any>('purchaseOrders', grn.purchaseOrderId);
    if (po && po.activeGoodsReceiptId === grn.id) {
      po.activeGoodsReceiptId = null;
      po.activeGoodsReceiptCode = null;
      po.activeGoodsReceiptStatus = null;
    }
  }
  saveDb();
  return ok(grn);
});

register('GET', '/goods-receipts/:id', ({ params }) => {
  const grn = find<any>('goodsReceipts', params.id);
  if (!grn) return fail(404, 'Không tìm thấy phiếu nhập kho.', 'NOT_FOUND');
  return ok(grn);
});

register('PUT', '/goods-receipts/:id', ({ params, body }) => {
  const grn = find<any>('goodsReceipts', params.id);
  if (!grn) return fail(404, 'Không tìm thấy phiếu nhập kho.', 'NOT_FOUND');
  if (grn.status !== 'DRAFT') {
    return fail(400, 'Chỉ được cập nhật phiếu nhập kho ở trạng thái DRAFT.', 'INVALID_STATUS');
  }

  const products = list<any>('products');
  const rawLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const lines = rawLines.map((l, idx) => {
    const prod = products.find((p) => p.id === l.productId);
    const orderedQty = Number(l.orderedQty ?? 0);
    const deliveredQty = Number(l.deliveredQty ?? l.acceptedQty ?? 0);
    const acceptedQty = Number(l.acceptedQty ?? deliveredQty);
    const rejectedQty = Number(l.rejectedQty ?? Math.max(0, deliveredQty - acceptedQty));
    const shortageQty = Math.max(0, orderedQty - deliveredQty);
    const differenceQty = acceptedQty - orderedQty;
    const unitPrice = Number(l.unitPrice ?? 0);
    const lineAmount = acceptedQty * unitPrice;

    return {
      id: `grnl-${Date.now()}-${idx + 1}`,
      productId: l.productId,
      productCode: prod?.sku || l.productCode || '',
      productName: prod?.name || l.productName || '',
      unit: prod?.baseUnit || l.unit || 'Cái',
      hasBatches: Boolean(l.manageBatch ?? l.hasBatches ?? false),
      purchaseOrderDetailId: l.purchaseOrderDetailId,
      orderedQty,
      deliveredQty,
      acceptedQty,
      rejectedQty,
      shortageQty,
      differenceQty,
      unitPrice,
      lineAmount,
      batchCode: l.batchCode,
      manufactureDate: l.manufactureDate,
      expiryDate: l.expiryDate,
      isNearExpiry: false,
      discountAllocated: 0,
      vatAllocated: 0,
      purchaseUnitCost: unitPrice,
      qualityStatus: rejectedQty > 0 ? 'PARTIAL_REJECTED' : 'PASS',
      rejectionReason: l.rejectionReason,
      rejectionNote: l.rejectionNote,
      note: l.note,
    };
  });

  const subTotal = lines.reduce((s, l) => s + l.lineAmount, 0);
  const discountAmount = Number(body?.discountAmount ?? grn.discountAmount ?? 0);
  const vatPercent = Number(body?.vatPercent ?? grn.vatPercent ?? 0);
  const vatAmount = Math.round(((subTotal - discountAmount) * vatPercent) / 100);
  const grandTotal = Math.max(0, subTotal - discountAmount + vatAmount);

  const totalOrderedQty = lines.reduce((s, l) => s + l.orderedQty, 0);
  const totalReceivedQty = lines.reduce((s, l) => s + l.deliveredQty, 0);
  const totalAcceptedQty = lines.reduce((s, l) => s + l.acceptedQty, 0);
  const totalRejectedQty = lines.reduce((s, l) => s + l.rejectedQty, 0);
  const totalShortageQty = lines.reduce((s, l) => s + l.shortageQty, 0);

  Object.assign(grn, {
    invoiceNo: body?.invoiceNo ?? grn.invoiceNo,
    discountAmount,
    vatPercent,
    vatAmount,
    subTotal,
    grandTotal,
    paymentMethod: body?.paymentMethod ?? grn.paymentMethod,
    note: body?.note ?? grn.note,
    totalItems: lines.length,
    totalOrderedQty,
    totalReceivedQty,
    totalAcceptedQty,
    totalRejectedQty,
    totalShortageQty,
    hasMismatch: totalRejectedQty > 0 || totalShortageQty > 0 || totalAcceptedQty !== totalOrderedQty,
    lines,
    updatedAt: new Date().toISOString(),
  });
  saveDb();
  return ok(grn);
});

// ─────────────────────────────────────────────────────────────────────────────
// 7. SUPPLIER RETURNS (supplierReturnApi.ts) — specific paths first
// ─────────────────────────────────────────────────────────────────────────────

register('GET', '/supplier-returns/eligible-grns', (ctx) => {
  const branchId = qStr(ctx, 'branchId');
  const supplierId = qStr(ctx, 'supplierId');

  let grns = list<any>('goodsReceipts').filter((g) => g.status === 'COMPLETED');
  if (branchId && branchId !== 'ALL') {
    grns = grns.filter((g) => g.branchId === branchId);
  }
  if (supplierId && supplierId !== 'ALL') {
    grns = grns.filter((g) => g.supplierId === supplierId);
  }

  return ok(
    grns.map((g) => ({
      id: g.id,
      code: g.code,
      supplierId: g.supplierId,
      supplierName: g.supplierName,
      branchId: g.branchId,
      branchName: g.branchName,
      receivedDate: String(g.receivedAtUtc || '').slice(0, 10),
      lineCount: (g.lines || []).length,
    }))
  );
});

register('GET', '/supplier-returns/grn-lines/:grnId', ({ params }) => {
  const grn = find<any>('goodsReceipts', params.grnId);
  if (!grn) return fail(404, 'Không tìm thấy phiếu nhập kho.', 'NOT_FOUND');
  return ok(buildGrnReturnableLines(grn));
});

register('GET', '/supplier-returns', (ctx) => {
  let items = list<any>('supplierReturns');

  const keyword = qStr(ctx, 'keyword').trim().toLowerCase();
  const returnCodes = qArr(ctx, 'returnCodes');
  const grnCodes = qArr(ctx, 'grnCodes');
  const supplierCodes = qArr(ctx, 'supplierCodes');
  const supplierNames = qArr(ctx, 'supplierNames');
  const branchNames = qArr(ctx, 'branchNames');
  const branchId = qStr(ctx, 'branchId');
  const supplierId = qStr(ctx, 'supplierId');
  const status = qStr(ctx, 'status');

  if (keyword) {
    items = items.filter(
      (r) =>
        (r.code || '').toLowerCase().includes(keyword) ||
        (r.goodsReceiptCode || '').toLowerCase().includes(keyword) ||
        (r.supplierName || '').toLowerCase().includes(keyword)
    );
  }
  if (returnCodes.length) {
    const low = returnCodes.map((x) => x.toLowerCase());
    items = items.filter((r) => low.some((v) => (r.code || '').toLowerCase().includes(v)));
  }
  if (grnCodes.length) {
    const low = grnCodes.map((x) => x.toLowerCase());
    items = items.filter((r) =>
      low.some((v) => (r.goodsReceiptCode || '').toLowerCase().includes(v))
    );
  }
  if (supplierCodes.length) {
    const low = supplierCodes.map((x) => x.toLowerCase());
    items = items.filter((r) => low.some((v) => (r.supplierCode || '').toLowerCase().includes(v)));
  }
  if (supplierNames.length) {
    const low = supplierNames.map((x) => x.toLowerCase());
    items = items.filter((r) => low.some((v) => (r.supplierName || '').toLowerCase().includes(v)));
  }
  if (branchNames.length) {
    const low = branchNames.map((x) => x.toLowerCase());
    items = items.filter((r) => low.some((v) => (r.branchName || '').toLowerCase().includes(v)));
  }
  if (branchId && branchId !== 'ALL') {
    items = items.filter((r) => r.branchId === branchId);
  }
  if (supplierId && supplierId !== 'ALL') {
    items = items.filter((r) => r.supplierId === supplierId);
  }
  if (status) {
    items = items.filter((r) => r.status === status);
  }

  const pageIndex = qNum(ctx, 1, 'pageIndex');
  const pageSize = qNum(ctx, 20, 'pageSize');
  return ok(paginate(items, pageIndex, pageSize));
});

register('POST', '/supplier-returns', ({ body }) => {
  const grn = find<any>('goodsReceipts', body?.goodsReceiptId);
  const sup = find<any>('suppliers', body?.supplierId || grn?.supplierId);
  const br = find<any>('branches', body?.branchId || grn?.branchId);
  const products = list<any>('products');
  const existing = list<any>('supplierReturns');

  const rawLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const lines = rawLines.map((l, idx) => {
    const prod = products.find((p) => p.id === l.productId);
    const grnLine = grn?.lines?.find(
      (gl: any) => gl.id === l.goodsReceiptLineId || gl.productId === l.productId
    );
    const requestedQty = Number(l.requestedQty ?? 0);
    const unitCost = Number(l.unitCost ?? grnLine?.unitPrice ?? prod?.costPrice ?? 0);
    const lineTotal = requestedQty * unitCost;

    return {
      id: `srl-${Date.now()}-${idx + 1}`,
      productId: l.productId,
      sku: prod?.sku || grnLine?.productCode || '',
      productName: prod?.name || grnLine?.productName || '',
      unit: grnLine?.unit || prod?.baseUnit || 'Cái',
      goodsReceiptLineId: l.goodsReceiptLineId || grnLine?.id,
      batchCode: l.batchCode || grnLine?.batchCode,
      expiryDate: l.expiryDate || grnLine?.expiryDate,
      receivedQty: Number(grnLine?.acceptedQty ?? requestedQty),
      returnedQty: 0,
      pendingReturnQty: requestedQty,
      availableReturnQty: Math.max(0, Number(grnLine?.acceptedQty ?? requestedQty) - requestedQty),
      requestedQty,
      approvedQty: 0,
      rejectedQty: 0,
      handedOverQty: 0,
      unitCost,
      lineTotal,
      notes: l.notes,
      categoryId: prod?.categoryId || null,
      categoryName: prod?.categoryName || null,
      storeCostSharePercentSnapshot: 0,
      supplierCostSharePercentSnapshot: 100,
      lineReplacementValue: lineTotal,
      storePayableAmount: 0,
      supplierBearAmount: lineTotal,
    };
  });

  const totalRequestedQty = lines.reduce((s, l) => s + l.requestedQty, 0);
  const totalEstimatedAmount = lines.reduce((s, l) => s + l.lineTotal, 0);
  const autoSubmit = Boolean(body?.autoSubmit ?? body?.submitImmediately);

  const created = insert('supplierReturns', {
    id: `sr-${Date.now()}`,
    code: nextCode('THN', existing),
    goodsReceiptId: grn?.id || body?.goodsReceiptId || '',
    goodsReceiptCode: grn?.code || '',
    supplierId: sup?.id || body?.supplierId || '',
    supplierCode: sup?.code || '',
    supplierName: sup?.name || '',
    branchId: br?.id || body?.branchId || '',
    branchCode: br?.code || '',
    branchName: br?.name || '',
    status: autoSubmit ? 'PENDING_SUPPLIER' : 'DRAFT',
    reason: body?.reason || 'DAMAGE',
    reasonNotes: body?.reasonNotes,
    attachmentUrl: body?.attachmentUrl,
    totalRequestedQty,
    totalApprovedQty: 0,
    totalHandedOverQty: 0,
    totalEstimatedAmount,
    lineCount: lines.length,
    resolutionType: body?.resolutionType || 'REDUCE_PAYABLE',
    settlementStatus: 'UNPAID',
    replacementStatus: body?.resolutionType === 'EXCHANGE_GOODS' ? 'PENDING_APPROVAL' : null,
    storeCostSharePercentSnapshot: 0,
    supplierCostSharePercentSnapshot: 100,
    replacementValue: totalEstimatedAmount,
    storePayableAmount: 0,
    storePaidAmount: 0,
    supplierBearAmount: totalEstimatedAmount,
    submittedAt: autoSubmit ? new Date().toISOString() : undefined,
    lines,
  });

  return ok(created);
});

register('POST', '/supplier-returns/:id/submit', ({ params, body }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');
  sr.status = 'PENDING_SUPPLIER';
  sr.submittedAt = new Date().toISOString();
  if (body?.notes) sr.reasonNotes = body.notes;
  saveDb();
  return ok(sr);
});

register('POST', '/supplier-returns/:id/supplier-response', ({ params, body }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');

  const resultType = body?.resultType || 'APPROVED_FULL';
  const lineResponses: any[] = Array.isArray(body?.lineResponses) ? body.lineResponses : [];

  for (const line of sr.lines || []) {
    const resp = lineResponses.find((r) => r.lineId === line.id);
    if (resp) {
      line.approvedQty = Number(resp.approvedQty ?? 0);
      line.rejectedQty = Number(resp.rejectedQty ?? 0);
      if (resp.rejectionReason) line.rejectionReason = resp.rejectionReason;
    } else if (resultType === 'APPROVED_FULL') {
      line.approvedQty = line.requestedQty;
      line.rejectedQty = 0;
    } else if (resultType === 'REJECTED') {
      line.approvedQty = 0;
      line.rejectedQty = line.requestedQty;
    }
  }

  sr.totalApprovedQty = (sr.lines || []).reduce((s: number, l: any) => s + Number(l.approvedQty || 0), 0);
  sr.supplierResponseNote = body?.supplierResponseNote;
  sr.respondedAt = new Date().toISOString();
  sr.status = resultType === 'REJECTED' || sr.totalApprovedQty === 0 ? 'REJECTED' : 'APPROVED';
  if (sr.resolutionType === 'EXCHANGE_GOODS' && sr.status === 'APPROVED') {
    sr.replacementStatus = 'PENDING_HANDOVER';
  }
  saveDb();
  return ok(sr);
});

register('POST', '/supplier-returns/:id/complete-handover', ({ params, body }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');

  const lineHandovers: any[] = Array.isArray(body?.lines) ? body.lines : [];
  for (const line of sr.lines || []) {
    const ho = lineHandovers.find((h) => h.lineId === line.id);
    if (ho) {
      const qty = Number(ho.handedOverQty ?? 0);
      line.handedOverQty = Number(line.handedOverQty || 0) + qty;
      adjustProductStockAtBranch(line.productId, sr.branchId, -qty);
    }
  }

  sr.totalHandedOverQty = (sr.lines || []).reduce(
    (s: number, l: any) => s + Number(l.handedOverQty || 0),
    0
  );
  sr.handedOverBy = body?.handedOverBy || 'Nhân viên kho';
  sr.handedOverAt = new Date().toISOString();
  if (body?.notes) sr.reasonNotes = body.notes;

  const isAllHandedOver = (sr.lines || []).every(
    (l: any) => Number(l.handedOverQty || 0) >= Number(l.approvedQty || 0)
  );
  sr.status = isAllHandedOver ? 'COMPLETED' : 'PARTIALLY_HANDED_OVER';

  if (sr.status === 'COMPLETED' && (sr.resolutionType || 'REDUCE_PAYABLE') === 'REDUCE_PAYABLE') {
    const sup = find<any>('suppliers', sr.supplierId);
    const deductAmount = (sr.lines || []).reduce(
      (s: number, l: any) => s + Number(l.handedOverQty || 0) * Number(l.unitCost || 0),
      0
    );
    if (sup && deductAmount > 0) {
      sup.currentDebt = Math.max(0, Number(sup.currentDebt || 0) - deductAmount);
      insert('supplierApLedger', {
        id: `ap-${Date.now()}`,
        supplierId: sup.id,
        transactionDate: new Date().toISOString(),
        docType: 'ReturnAdjustment',
        docTypeName: 'Giảm trừ công nợ trả hàng',
        docNo: sr.code,
        description: `Giảm trừ công nợ theo phiếu trả hàng ${sr.code}`,
        amount: deductAmount,
        direction: -1,
        balanceAfter: sup.currentDebt,
        createdByName: sr.handedOverBy,
      });
    }
    sr.settlementStatus = 'SETTLED';
  }

  saveDb();
  return ok(sr);
});

register('POST', '/supplier-returns/:id/cancel', ({ params, body }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');
  sr.status = 'CANCELLED';
  sr.cancellationReason = body?.reason || 'Đã hủy';
  saveDb();
  return ok(sr);
});

register('POST', '/supplier-returns/:id/exchange-purchase-orders', ({ params }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');

  const existingExchange = list<any>('purchaseOrders').filter(
    (po) => po.sourceSupplierReturnId === sr.id
  );
  if (existingExchange.length > 0) {
    return ok(
      existingExchange.map((po) => ({
        id: po.id,
        code: po.code,
        status: po.status,
        totalQty: po.totalQty,
        totalAmount: po.totalAmount,
        deliveryDate: po.deliveryDate,
        createdAt: po.createdAt,
      }))
    );
  }

  const pos = list<any>('purchaseOrders');
  const details = (sr.lines || [])
    .filter((l: any) => Number(l.approvedQty || l.requestedQty || 0) > 0)
    .map((l: any, idx: number) => {
      const qty = Number(l.approvedQty || l.requestedQty || 0);
      const price = Number(l.replacementUnitPrice ?? l.unitCost ?? 0);
      return {
        id: `pod-ex-${Date.now()}-${idx + 1}`,
        productId: l.productId,
        productName: l.productName,
        sku: l.sku,
        unit: l.unit,
        orderedQty: qty,
        receivedQty: 0,
        unitPrice: price,
        lineAmount: qty * price,
      };
    });

  const totalQty = details.reduce((s: number, d: any) => s + d.orderedQty, 0);
  const totalAmount = details.reduce((s: number, d: any) => s + d.lineAmount, 0);

  const createdPo = insert<any>('purchaseOrders', {
    id: `po-ex-${Date.now()}`,
    code: nextCode('PO-DOI', pos),
    branchId: sr.branchId,
    branchCode: sr.branchCode,
    branchName: sr.branchName,
    supplierId: sr.supplierId,
    supplierCode: sr.supplierCode,
    supplierName: sr.supplierName,
    deliveryDate: addDaysKey(todayDateKey(), 2),
    status: 'APPROVED',
    revisionNumber: 1,
    totalQty,
    totalAmount,
    note: `PO đổi hàng từ phiếu trả ${sr.code}`,
    createdAt: new Date().toISOString(),
    createdByRole: 'STORE_OWNER',
    createdByName: 'Trần Minh Chủ Tiệm',
    approvedByName: 'Trần Minh Chủ Tiệm',
    sourceType: 'SUPPLIER_RETURN',
    sourceSupplierReturnId: sr.id,
    details,
  });

  sr.replacementStatus = 'PO_CREATED';
  saveDb();

  return ok([
    {
      id: createdPo.id,
      code: createdPo.code,
      status: createdPo.status,
      totalQty: createdPo.totalQty,
      totalAmount: createdPo.totalAmount,
      deliveryDate: createdPo.deliveryDate,
      createdAt: createdPo.createdAt,
    },
  ]);
});

register('GET', '/supplier-returns/:id/purchase-orders', ({ params }) => {
  const pos = list<any>('purchaseOrders')
    .filter((po) => po.sourceSupplierReturnId === params.id)
    .map((po) => ({
      id: po.id,
      code: po.code,
      status: po.status,
      totalQty: po.totalQty,
      totalAmount: po.totalAmount,
      deliveryDate: po.deliveryDate,
      createdAt: po.createdAt,
    }));
  return ok(pos);
});

register('POST', '/supplier-returns/:id/cost-share-payments', ({ params, body }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');

  const amount = Math.max(0, Number(body?.amount ?? 0));
  sr.storePaidAmount = Number(sr.storePaidAmount || 0) + amount;
  const payable = Number(sr.storePayableAmount || 0);
  sr.settlementStatus = sr.storePaidAmount >= payable ? 'SETTLED' : 'PARTIAL';
  saveDb();
  return ok(sr);
});

register('GET', '/supplier-returns/:id', ({ params }) => {
  const sr = find<any>('supplierReturns', params.id);
  if (!sr) return fail(404, 'Không tìm thấy phiếu trả hàng.', 'NOT_FOUND');
  return ok(sr);
});
