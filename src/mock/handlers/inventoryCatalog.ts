import * as XLSX from 'xlsx';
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
import { register, type MockRequestContext } from '../router';
import { seedInventoryCatalog } from '../seed/inventoryCatalog';

registerSeed(seedInventoryCatalog);

// ============================================================================
// Shared Helpers
// ============================================================================

function normText(val?: string | null): string {
  if (!val) return '';
  return String(val)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .trim();
}

function getQueryParam(ctx: MockRequestContext, ...keys: string[]): string | undefined {
  const lowered = keys.map((k) => k.toLowerCase());
  for (const [k, v] of ctx.query.entries()) {
    if (lowered.includes(k.toLowerCase())) {
      const trimmed = v.trim();
      if (trimmed !== '') return trimmed;
    }
  }
  for (const [k, v] of Object.entries(ctx.queryObject || {})) {
    if (lowered.includes(k.toLowerCase()) && v !== undefined && v !== null) {
      if (Array.isArray(v)) {
        const first = v.find((x) => x !== undefined && x !== null && String(x).trim() !== '');
        if (first !== undefined) return String(first).trim();
      } else {
        const s = String(v).trim();
        if (s !== '') return s;
      }
    }
  }
  return undefined;
}

function getQueryArray(ctx: MockRequestContext, ...keys: string[]): string[] {
  const lowered = keys.map((k) => k.toLowerCase());
  const out: string[] = [];
  for (const [k, v] of ctx.query.entries()) {
    if (lowered.includes(k.toLowerCase())) {
      const trimmed = v.trim();
      if (trimmed) out.push(trimmed);
    }
  }
  if (out.length === 0) {
    for (const [k, v] of Object.entries(ctx.queryObject || {})) {
      if (lowered.includes(k.toLowerCase()) && Array.isArray(v)) {
        v.forEach((item) => {
          const s = String(item ?? '').trim();
          if (s) out.push(s);
        });
      }
    }
  }
  return Array.from(new Set(out));
}

function getQueryNumber(ctx: MockRequestContext, fallback: number, ...keys: string[]): number {
  const raw = getQueryParam(ctx, ...keys);
  if (!raw) return fallback;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function matchTokens(candidate: string | undefined | null, tokens: string[]): boolean {
  if (tokens.length === 0) return true;
  const normCandidate = normText(candidate);
  const rawCandidate = String(candidate || '').toLowerCase();
  return tokens.some((tok) => {
    const nt = normText(tok);
    const rt = tok.toLowerCase();
    return (nt && normCandidate.includes(nt)) || (rt && rawCandidate.includes(rt));
  });
}

function normalizeProductStatus(status?: string | null): 'Active' | 'Inactive' {
  const s = String(status || 'Active').trim().toUpperCase();
  if (s === 'INACTIVE' || s === 'DISCONTINUED') return 'Inactive';
  return 'Active';
}

function calcDaysLeft(expiryIso?: string | null, fallbackDays = 60): number {
  if (!expiryIso) return fallbackDays;
  const exp = new Date(expiryIso);
  if (Number.isNaN(exp.getTime())) return fallbackDays;
  const today = new Date();
  const expDay = Date.UTC(exp.getUTCFullYear(), exp.getUTCMonth(), exp.getUTCDate());
  const todayDay = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((expDay - todayDay) / (1000 * 60 * 60 * 24));
}

function toBatchStatus(daysLeft: number): 'Expired' | 'Critical' | 'Warning' | 'Normal' {
  if (daysLeft <= 0) return 'Expired';
  if (daysLeft <= 7) return 'Critical';
  if (daysLeft <= 30) return 'Warning';
  return 'Normal';
}

function buildXlsxResponse(
  sheets: Array<{ name: string; rows: Record<string, any>[] }>,
  fileName: string
) {
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.json_to_sheet(s.rows.length > 0 ? s.rows : [{}]);
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31));
  }
  const ab = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([ab], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  return {
    status: 200,
    data: blob,
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'content-disposition': `attachment; filename="${fileName}"`,
    },
  };
}

async function readWorkbookFromFormData(body: any): Promise<{ fileName: string; rows: any[][] }> {
  const file = body instanceof FormData ? (body.get('file') as File | null) : null;
  const fileName = file?.name || 'import.xlsx';
  if (!file || typeof file.arrayBuffer !== 'function') {
    return { fileName, rows: [] };
  }
  try {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const firstSheet = wb.SheetNames[0];
    if (!firstSheet) return { fileName, rows: [] };
    const ws = wb.Sheets[firstSheet];
    const rows = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '' });
    return { fileName, rows };
  } catch {
    return { fileName, rows: [] };
  }
}

function mapProductToDto(p: any) {
  const units = list<any>('productUnits').filter((u) => u.productId === p.id);
  const purchaseUnitRow = units.find((u) => u.isPurchaseUnit);
  const baseUnitRow = units.find((u) => u.isBaseUnit);
  const cat = find<any>('categories', p.categoryId);

  return {
    id: p.id,
    productCode: p.productCode || p.sku || '',
    barcode: p.barcode || '',
    name: p.name || '',
    categoryId: p.categoryId || '',
    categoryName: p.categoryName || cat?.name || 'Khác',
    baseUnit: p.baseUnit || p.unitName || 'Cái',
    sellingPrice: Number(p.sellingPrice ?? p.retailPrice ?? p.basePrice ?? 0),
    costPrice: p.costPrice != null ? Number(p.costPrice) : null,
    minStock: Number(p.minStock ?? p.minStockThreshold ?? 15),
    maxStock: Number(p.maxStock ?? 500),
    vatRate: p.vatRate ?? 8,
    productType: p.productType || 'STANDARD',
    status: normalizeProductStatus(p.status),
    imageUrl: p.imageUrl ?? null,
    imageUrls: Array.isArray(p.imageUrls) ? p.imageUrls : p.imageUrl ? [p.imageUrl] : [],
    description: p.description ?? p.spec ?? null,
    internalNote: p.internalNote ?? null,
    hasBatches: p.hasBatches !== false,
    nearExpiryThresholdDays: p.nearExpiryThresholdDays ?? 30,
    isFavorite: Boolean(p.isFavorite),
    taxCategory: p.taxCategory || 'STANDARD',
    eligibleForVatReduction: Boolean(p.eligibleForVatReduction),
    allowRepack: Boolean(p.allowRepack),
    isRawMaterial: Boolean(p.isRawMaterial),
    sellRawByWeight: Boolean(p.sellRawByWeight),
    processedSellingPricePerKg: p.processedSellingPricePerKg ?? null,
    isBaseUnitPurchaseUnit:
      p.isBaseUnitPurchaseUnit ?? (purchaseUnitRow ? Boolean(purchaseUnitRow.isBaseUnit) : baseUnitRow?.isPurchaseUnit ?? true),
    purchaseUnit: p.purchaseUnit ?? purchaseUnitRow?.unitName ?? p.baseUnit,
    unitPrices: units,
    comboComponents: Array.isArray(p.comboComponents) ? p.comboComponents : [],
    createdAt: p.createdAt || new Date().toISOString(),
    rawCreatedAt: p.rawCreatedAt || p.createdAt || new Date().toISOString(),
    updatedAt: p.updatedAt ?? null,
  };
}

function getAllBatchRecords(): Array<{ collection: 'batches' | 'extraBatches'; raw: any }> {
  const core = list<any>('batches').map((raw) => ({ collection: 'batches' as const, raw }));
  const extra = list<any>('extraBatches').map((raw) => ({ collection: 'extraBatches' as const, raw }));
  return [...core, ...extra];
}

function findBatchRecord(id: string): { collection: 'batches' | 'extraBatches'; raw: any } | undefined {
  return getAllBatchRecords().find((r) => String(r.raw.id) === String(id));
}

function updateBatchRecord(id: string, patch: Record<string, any>) {
  const found = findBatchRecord(id);
  if (!found) return undefined;
  return update<any>(found.collection, id, patch);
}

function normalizeBatchDto(raw: any) {
  const product = find<any>('products', raw.productId);
  const branch = find<any>('branches', raw.branchId);
  const supplier = find<any>('suppliers', raw.supplierId);
  const packages = list<any>('repackPackages').filter((pkg) => pkg.branchStockId === raw.id);

  const qtyCurrent = Number(raw.qtyCurrent ?? raw.remainingQuantity ?? raw.quantity ?? 0);
  const qtyInitial = Number(raw.qtyInitial ?? raw.initialQuantity ?? qtyCurrent);
  const qtyReserved = Number(raw.qtyReserved ?? 0);
  const qtyQuarantined = Number(raw.qtyQuarantined ?? 0);
  const packagedQty = packages
    .filter((p) => p.status === 'AVAILABLE' || p.status === 'QUARANTINED')
    .reduce((sum, p) => sum + Number(p.netWeight || 0), 0);
  const packageCount = packages.filter((p) => p.status === 'AVAILABLE').length;
  const qtyAvailable = Math.max(0, qtyCurrent - qtyReserved - qtyQuarantined);
  const rawSellableQty = Math.max(0, qtyAvailable - packagedQty);

  const daysLeft = calcDaysLeft(raw.expiryDate, Number(raw.daysRemaining ?? raw.daysLeft ?? 60));
  const status = toBatchStatus(daysLeft);
  const costPrice = Number(raw.costPrice ?? product?.costPrice ?? 0);

  return {
    id: raw.id,
    batchCode: raw.batchCode || raw.batchNumber || '—',
    productId: raw.productId,
    sku: raw.sku || product?.productCode || product?.sku || '',
    productName: raw.productName || product?.name || 'Sản phẩm',
    categoryName: raw.categoryName || product?.categoryName || 'Chung',
    branchId: raw.branchId,
    branchName: raw.branchName || branch?.name || 'Chi nhánh',
    supplierId: raw.supplierId ?? null,
    supplierName: raw.supplierName || supplier?.name || '—',
    mfgDate: raw.mfgDate || raw.manufacturingDate || '',
    expiryDate: raw.expiryDate || '',
    daysLeft,
    qtyInitial,
    qtyCurrent,
    qtyReserved,
    qtyQuarantined,
    qtyAvailable,
    unit: raw.unit || raw.unitName || product?.baseUnit || 'Cái',
    stockUnit: raw.stockUnit || product?.baseUnit || raw.unitName || 'Cái',
    purchaseToStockRate: Number(raw.purchaseToStockRate ?? 1) || 1,
    costPrice,
    totalValuation: Math.round(qtyCurrent * costPrice),
    status,
    zoneArea: raw.zoneArea || 'Ambient (Kệ thường)',
    shelfLocation: raw.shelfLocation || '—',
    originalGrnNo: raw.originalGrnNo || `GRN-${String(raw.batchCode || '001')}`,
    originalGrnId: raw.originalGrnId || null,
    fefoDiscountPercent: Number(raw.fefoDiscountPercent ?? 0),
    isFefoDiscountActive: Boolean(raw.isFefoDiscountActive),
    fefoDiscountStartAtUtc: raw.fefoDiscountStartAtUtc ?? null,
    fefoDiscountEndAtUtc: raw.fefoDiscountEndAtUtc ?? null,
    fefoDiscountStatus: raw.fefoDiscountStatus || (raw.isFefoDiscountActive ? 'Active' : 'None'),
    isWeightProduct:
      Boolean(raw.isWeightProduct) ||
      String(raw.unit || raw.unitName || '').trim().toLowerCase() === 'kg',
    allowRepack: Boolean(raw.allowRepack ?? product?.allowRepack),
    packagedQty,
    packageCount,
    rawSellableQty,
  };
}

function adjustStoreProductStock(branchId: string, productId: string, delta: number) {
  const sps = list<any>('storeProducts');
  const sp = sps.find((x) => x.branchId === branchId && x.productId === productId);
  if (sp) {
    sp.currentStock = Math.max(0, Number(sp.currentStock || 0) + delta);
    sp.updatedAt = new Date().toISOString();
  }
}

// ============================================================================
// 1. categoryApi.ts (/categories)
// ============================================================================

register('GET', '/categories', () => {
  const products = list<any>('products').filter((p) => !p.isDeleted);
  const categories = list<any>('categories').filter((c) => !c.isDeleted);
  const result = categories.map((c, idx) => ({
    id: c.id,
    categoryCode: c.categoryCode || c.code || `CAT-${idx + 1}`,
    code: c.code || c.categoryCode || `CAT-${idx + 1}`,
    name: c.name,
    description: c.description ?? null,
    displayOrder: c.displayOrder ?? idx + 1,
    productCount: products.filter((p) => p.categoryId === c.id).length,
  }));
  return ok(result);
});

register('POST', '/categories', ({ body }) => {
  const name = String(body?.name || '').trim();
  if (!name) {
    return fail(400, 'Tên nhóm hàng không được để trống.', 'VALIDATION_ERROR');
  }
  const categories = list<any>('categories').filter((c) => !c.isDeleted);
  const dup = categories.find((c) => normText(c.name) === normText(name));
  if (dup) {
    return fail(400, `Nhóm hàng "${name}" đã tồn tại.`, 'DUPLICATE_CATEGORY');
  }
  const code =
    String(body?.code || '').trim().toUpperCase() ||
    `NH-${String(categories.length + 1).padStart(3, '0')}`;

  const created = insert<any>('categories', {
    id: `cat-${Date.now()}`,
    code,
    categoryCode: code,
    name,
    description: body?.description?.trim() || null,
    displayOrder: categories.length + 1,
    productCount: 0,
    isActive: true,
    status: 'ACTIVE',
  });
  return ok(created, 'Tạo nhóm hàng thành công.');
});

register('PUT', '/categories/:id', ({ params, body }) => {
  const existing = find<any>('categories', params.id);
  if (!existing || existing.isDeleted) {
    return fail(404, 'Không tìm thấy nhóm hàng.', 'NOT_FOUND');
  }
  const name = String(body?.name || existing.name).trim();
  const code = body?.code !== undefined ? String(body.code).trim().toUpperCase() : existing.code;
  const updated = update<any>('categories', params.id, {
    name,
    code,
    categoryCode: code,
    description: body?.description !== undefined ? body.description : existing.description,
  });

  // Sync categoryName on products
  const products = list<any>('products');
  products.forEach((p) => {
    if (p.categoryId === params.id) {
      p.categoryName = name;
    }
  });
  saveDb();

  const productCount = products.filter((p) => !p.isDeleted && p.categoryId === params.id).length;
  return ok({ ...updated, productCount }, 'Cập nhật nhóm hàng thành công.');
});

register('DELETE', '/categories/:id', ({ params }) => {
  const existing = find<any>('categories', params.id);
  if (!existing || existing.isDeleted) {
    return fail(404, 'Không tìm thấy nhóm hàng.', 'NOT_FOUND');
  }
  const hasProducts = list<any>('products').some((p) => !p.isDeleted && p.categoryId === params.id);
  if (hasProducts) {
    return fail(400, 'Không thể xóa nhóm hàng đang có sản phẩm.', 'CATEGORY_IN_USE');
  }
  remove('categories', params.id);
  return ok({ deleted: true }, 'Đã xóa nhóm hàng.');
});

// ============================================================================
// 2. productApi.ts (/products & /product-units)
// ============================================================================

function filterProducts(ctx: MockRequestContext) {
  const branchId = getQueryParam(ctx, 'BranchId', 'branchId');
  const searchTerm = getQueryParam(ctx, 'SearchTerm', 'searchTerm');
  const skus = getQueryArray(ctx, 'Skus', 'skus');
  const names = getQueryArray(ctx, 'Names', 'names');
  const barcodes = getQueryArray(ctx, 'Barcodes', 'barcodes');
  const categoryIds = getQueryArray(ctx, 'CategoryIds', 'categoryIds');
  const singleCategoryId = getQueryParam(ctx, 'CategoryId', 'categoryId');
  const status = getQueryParam(ctx, 'Status', 'status');

  const allCats = new Set(
    categoryIds.length > 0
      ? categoryIds
      : singleCategoryId && singleCategoryId !== 'ALL'
        ? [singleCategoryId]
        : []
  );

  const isBranchScoped = Boolean(branchId && branchId !== 'ALL');
  const branchStoreProductMap = isBranchScoped
    ? new Map(
        list<any>('storeProducts')
          .filter((sp) => sp.branchId === branchId)
          .map((sp) => [sp.productId, sp])
      )
    : null;

  return list<any>('products')
    .filter((p) => !p.isDeleted && (!branchStoreProductMap || branchStoreProductMap.has(p.id)))
    .map((p) => {
      const dto = mapProductToDto(p);
      if (!branchStoreProductMap) return dto;
      const sp = branchStoreProductMap.get(p.id);
      if (!sp) return dto;

      const branchUnitPrices =
        Array.isArray(sp.unitPrices) && sp.unitPrices.length > 0
          ? sp.unitPrices.map((u: any, idx: number) => {
              const masterUnit = dto.unitPrices.find(
                (mu: any) =>
                  (u.unitId && mu.id === u.unitId) ||
                  String(mu.unitName || '').toLowerCase() === String(u.unitName || '').toLowerCase()
              );
              return {
                id: u.unitId || masterUnit?.id || `${p.id}-bu-${idx}`,
                productId: p.id,
                unitName: u.unitName || masterUnit?.unitName || dto.baseUnit,
                conversionRate: Number(u.conversionRate ?? masterUnit?.conversionRate ?? 1) || 1,
                price: Number(u.price ?? 0),
                barcode: masterUnit?.barcode ?? null,
                isBaseUnit: Boolean(u.isBaseUnit),
                isPurchaseUnit: Boolean(masterUnit?.isPurchaseUnit),
              };
            })
          : dto.unitPrices;

      return {
        ...dto,
        name: sp.name || dto.name,
        sellingPrice: Number(sp.retailPrice ?? 0),
        costPrice: sp.costPrice != null ? Number(sp.costPrice) : 0,
        status: normalizeProductStatus(sp.status),
        unitPrices: branchUnitPrices,
      };
    })
    .filter((p) => {
      if (allCats.size > 0 && !allCats.has(p.categoryId)) return false;
      if (status && status.toUpperCase() !== 'ALL') {
        if (normalizeProductStatus(status) !== p.status) return false;
      }
      if (!matchTokens(p.productCode, skus)) return false;
      if (!matchTokens(p.name, names)) return false;
      if (!matchTokens(p.barcode, barcodes)) return false;
      if (searchTerm) {
        const kw = normText(searchTerm);
        const hit =
          normText(p.name).includes(kw) ||
          normText(p.productCode).includes(kw) ||
          normText(p.barcode).includes(kw) ||
          normText(p.categoryName).includes(kw);
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) =>
      (a.productCode || '').localeCompare(b.productCode || '', undefined, {
        numeric: true,
        sensitivity: 'base',
      })
    );
}

register('GET', '/products/export-excel', (ctx) => {
  const items = filterProducts(ctx);
  const rows = items.map((p, idx) => ({
    STT: idx + 1,
    'Mã hàng (SKU)': p.productCode,
    'Mã vạch': p.barcode,
    'Tên hàng hóa': p.name,
    'Nhóm hàng': p.categoryName,
    'ĐVT cơ bản': p.baseUnit,
    'Giá bán': p.sellingPrice,
    'Giá vốn': p.costPrice ?? 0,
    'Tồn tối thiểu': p.minStock,
    'Trạng thái': p.status === 'Active' ? 'Đang bán' : 'Ngừng bán',
  }));
  const fileName = `DanhMucHangHoa_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return buildXlsxResponse([{ name: 'DanhMucHangHoa', rows }], fileName);
});

register('GET', '/products/import-template', () => {
  const categories = list<any>('categories').filter((c) => !c.isDeleted);
  const sampleRows = [
    {
      'Mã hàng (SKU)': 'SP-DEMO-001',
      'Mã vạch': '8938509990011',
      'Tên hàng hóa': 'Nước khoáng đóng chai Demo 500ml',
      'Mã nhóm hàng': categories[0]?.code || 'DOUONG',
      'ĐVT cơ bản': 'Chai',
      'ĐVT quy đổi': 'Thùng (24 Chai)=24=135000',
      'Giá bán': 6000,
      'Giá vốn': 4200,
      'Trạng thái': 'Active',
    },
  ];
  const catRows = categories.map((c) => ({
    'Mã nhóm': c.code || c.categoryCode,
    'Tên nhóm hàng': c.name,
    'Mô tả': c.description || '',
  }));
  const fileName = `Mau_NhapHangHoa_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return buildXlsxResponse(
    [
      { name: 'HangHoa', rows: sampleRows },
      { name: 'NhomHang', rows: catRows },
    ],
    fileName
  );
});

register('POST', '/products/import-excel', async (ctx) => {
  const previewOnly = getQueryParam(ctx, 'previewOnly') === 'true';
  const { fileName, rows: rawRows } = await readWorkbookFromFormData(ctx.body);
  const products = list<any>('products').filter((p) => !p.isDeleted);
  const categories = list<any>('categories').filter((c) => !c.isDeleted);

  const dataRows = rawRows.length > 1 ? rawRows.slice(1).filter((r) => r.some((c) => String(c || '').trim() !== '')) : [];
  const parsedRows: any[] = [];

  if (dataRows.length === 0) {
    // Provide clean preview feedback if workbook was empty
    return ok({
      fileName,
      isPreview: previewOnly,
      summary: {
        totalRows: 0,
        createCount: 0,
        updateCount: 0,
        unchangedCount: 0,
        errorCount: 0,
        validCount: 0,
        applicableCount: 0,
      },
      rows: [],
    });
  }

  let createCount = 0;
  let updateCount = 0;
  let unchangedCount = 0;
  let errorCount = 0;

  dataRows.forEach((cols, idx) => {
    const rowNumber = idx + 2;
    const productCode = String(cols[0] ?? '').trim();
    const barcode = String(cols[1] ?? '').trim();
    const productName = String(cols[2] ?? '').trim();
    const catKey = String(cols[3] ?? '').trim();
    const baseUnit = String(cols[4] ?? 'Cái').trim() || 'Cái';
    const unitsSummary = String(cols[5] ?? '').trim();
    const sellingPrice = Number(cols[6] ?? 0);
    const costPrice = Number(cols[7] ?? 0);
    const statusDisplay = String(cols[8] ?? 'Active').trim() || 'Active';

    const cat =
      categories.find(
        (c) => normText(c.code) === normText(catKey) || normText(c.name) === normText(catKey)
      ) || categories[0];

    if (!productCode || !productName || !Number.isFinite(sellingPrice) || sellingPrice < 0) {
      errorCount += 1;
      parsedRows.push({
        rowNumber,
        action: 'ERROR',
        productCode,
        productName,
        categoryDisplay: cat?.name || catKey,
        baseUnit,
        unitsSummary,
        sellingPrice: Number.isFinite(sellingPrice) ? sellingPrice : 0,
        statusDisplay,
        message: 'Thiếu mã hàng, tên hàng hóa hoặc giá bán không hợp lệ.',
      });
      return;
    }

    const existing = products.find(
      (p) => (p.productCode || p.sku || '').toLowerCase() === productCode.toLowerCase()
    );

    if (existing) {
      const same =
        existing.name === productName &&
        Number(existing.sellingPrice ?? existing.retailPrice) === sellingPrice &&
        normalizeProductStatus(existing.status) === normalizeProductStatus(statusDisplay);

      if (same) {
        unchangedCount += 1;
        parsedRows.push({
          rowNumber,
          action: 'UNCHANGED',
          productCode,
          productName,
          categoryDisplay: cat?.name || '',
          baseUnit,
          unitsSummary,
          sellingPrice,
          statusDisplay,
          message: 'Không có thay đổi so với dữ liệu hiện tại.',
        });
      } else {
        updateCount += 1;
        if (!previewOnly) {
          update('products', existing.id, {
            name: productName,
            barcode: barcode || existing.barcode,
            categoryId: cat?.id || existing.categoryId,
            categoryName: cat?.name || existing.categoryName,
            baseUnit,
            sellingPrice,
            retailPrice: sellingPrice,
            basePrice: sellingPrice,
            price: sellingPrice,
            costPrice: costPrice > 0 ? costPrice : existing.costPrice,
            status: normalizeProductStatus(statusDisplay),
          });
        }
        parsedRows.push({
          rowNumber,
          action: 'UPDATE',
          productCode,
          productName,
          categoryDisplay: cat?.name || '',
          baseUnit,
          unitsSummary,
          sellingPrice,
          statusDisplay,
          message: 'Cập nhật thông tin hàng hóa.',
        });
      }
    } else {
      createCount += 1;
      if (!previewOnly) {
        const newId = `prod-imp-${Date.now()}-${idx}`;
        insert('products', {
          id: newId,
          productId: newId,
          productCode,
          sku: productCode,
          barcode: barcode || `${Date.now()}`.slice(-13),
          name: productName,
          categoryId: cat?.id || 'c1000000-0000-4000-8000-000000000001',
          categoryName: cat?.name || 'Khác',
          baseUnit,
          unitName: baseUnit,
          sellingPrice,
          retailPrice: sellingPrice,
          basePrice: sellingPrice,
          price: sellingPrice,
          costPrice: costPrice > 0 ? costPrice : Math.round(sellingPrice * 0.75),
          minStock: 15,
          minStockThreshold: 15,
          maxStock: 500,
          status: normalizeProductStatus(statusDisplay),
          isActive: normalizeProductStatus(statusDisplay) === 'Active',
          hasBatches: true,
          units: [],
        });
        insert('productUnits', {
          id: `pu-${newId}-base`,
          productId: newId,
          unitName: baseUnit,
          conversionRate: 1,
          price: sellingPrice,
          barcode: barcode || null,
          isBaseUnit: true,
          isPurchaseUnit: true,
          updatedAt: null,
        });
      }
      parsedRows.push({
        rowNumber,
        action: 'CREATE',
        productCode,
        productName,
        categoryDisplay: cat?.name || '',
        baseUnit,
        unitsSummary,
        sellingPrice,
        statusDisplay,
        message: 'Tạo mới hàng hóa.',
      });
    }
  });

  if (!previewOnly) saveDb();

  return ok({
    fileName,
    isPreview: previewOnly,
    summary: {
      totalRows: parsedRows.length,
      createCount,
      updateCount,
      unchangedCount,
      errorCount,
      validCount: createCount + updateCount + unchangedCount,
      applicableCount: createCount + updateCount,
    },
    rows: parsedRows,
  });
});

register('GET', '/products', (ctx) => {
  ensureProductionDemoData();
  const pageIndex = getQueryNumber(ctx, 1, 'PageIndex', 'pageIndex', 'page');
  const pageSize = getQueryNumber(ctx, 20, 'PageSize', 'pageSize');
  const filtered = filterProducts(ctx);
  const paged = paginate(filtered, pageIndex, pageSize);

  return ok({
    items: paged.items,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
    totalCount: paged.totalItems,
    totalItems: paged.totalItems,
    totalPages: paged.totalPages,
    hasPreviousPage: paged.page > 1,
    hasNextPage: paged.page < paged.totalPages,
  });
});

register('POST', '/products', ({ body }) => {
  const name = String(body?.name || '').trim();
  if (!name) {
    return fail(400, 'Tên hàng hóa không được để trống.', 'VALIDATION_ERROR');
  }
  const products = list<any>('products').filter((p) => !p.isDeleted);
  const productCode =
    String(body?.productCode || '').trim() ||
    `SP-${String(products.length + 1).padStart(4, '0')}`;

  if (products.some((p) => (p.productCode || p.sku || '').toLowerCase() === productCode.toLowerCase())) {
    return fail(400, `Mã hàng "${productCode}" đã tồn tại.`, 'DUPLICATE_SKU');
  }

  const cat = find<any>('categories', body?.categoryId);
  const sellingPrice = Number(body?.sellingPrice ?? 0);
  const baseUnit = String(body?.baseUnit || 'Cái').trim() || 'Cái';
  const status = normalizeProductStatus(body?.status);
  const newId = `prod-${Date.now()}`;

  const created = insert<any>('products', {
    id: newId,
    productId: newId,
    productCode,
    sku: productCode,
    barcode: String(body?.barcode || '').trim() || `893${String(Date.now()).slice(-10)}`,
    name,
    categoryId: body?.categoryId || cat?.id || '',
    categoryName: cat?.name || 'Khác',
    baseUnit,
    unitName: baseUnit,
    sellingPrice,
    retailPrice: sellingPrice,
    basePrice: sellingPrice,
    price: sellingPrice,
    costPrice: body?.costPrice != null ? Number(body.costPrice) : null,
    importPrice: body?.costPrice != null ? Number(body.costPrice) : 0,
    minStock: Number(body?.minStock ?? 15),
    minStockThreshold: Number(body?.minStock ?? 15),
    maxStock: Number(body?.maxStock ?? 500),
    vatRate: body?.vatRate ?? 8,
    taxCategory: body?.taxCategory || 'STANDARD',
    eligibleForVatReduction: Boolean(body?.eligibleForVatReduction),
    status,
    isActive: status === 'Active',
    isSelling: status === 'Active',
    imageUrl: body?.imageUrl ?? null,
    imageUrls: Array.isArray(body?.imageUrls) ? body.imageUrls : [],
    description: body?.description ?? null,
    internalNote: body?.internalNote ?? null,
    hasBatches: body?.hasBatches !== false,
    nearExpiryThresholdDays: body?.nearExpiryThresholdDays ?? 30,
    allowRepack: Boolean(body?.allowRepack),
    isRawMaterial: Boolean(body?.isRawMaterial),
    sellRawByWeight: Boolean(body?.sellRawByWeight),
    productType: body?.productType || (Array.isArray(body?.comboComponents) && body.comboComponents.length > 0 ? 'MANUFACTURED' : 'STANDARD'),
    comboComponents: Array.isArray(body?.comboComponents) ? body.comboComponents : [],
    processedSellingPricePerKg: body?.processedSellingPricePerKg ?? null,
    isFavorite: Boolean(body?.isFavorite),
    isBaseUnitPurchaseUnit: body?.isBaseUnitPurchaseUnit ?? true,
    purchaseUnit: baseUnit,
    units: [],
  });

  insert('productUnits', {
    id: `pu-${newId}-base`,
    productId: newId,
    unitName: baseUnit,
    conversionRate: 1,
    price: sellingPrice,
    barcode: created.barcode,
    isBaseUnit: true,
    isPurchaseUnit: body?.isBaseUnitPurchaseUnit ?? true,
    updatedAt: null,
  });

  return ok(mapProductToDto(created), 'Tạo hàng hóa thành công.');
});

register('PUT', '/products/:id', ({ params, body }) => {
  const existing = find<any>('products', params.id);
  if (!existing || existing.isDeleted) {
    return fail(404, 'Không tìm thấy hàng hóa.', 'NOT_FOUND');
  }
  const cat = body?.categoryId ? find<any>('categories', body.categoryId) : undefined;
  const oldPrice = Number(existing.sellingPrice ?? existing.retailPrice ?? 0);
  const newPrice =
    body?.sellingPrice !== undefined ? Number(body.sellingPrice) : oldPrice;
  const status = body?.status ? normalizeProductStatus(body.status) : normalizeProductStatus(existing.status);
  const baseUnit = body?.baseUnit ? String(body.baseUnit).trim() : existing.baseUnit;

  const updated = update<any>('products', params.id, {
    name: body?.name !== undefined ? String(body.name).trim() : existing.name,
    categoryId: body?.categoryId ?? existing.categoryId,
    categoryName: cat?.name ?? existing.categoryName,
    barcode: body?.barcode !== undefined ? body.barcode : existing.barcode,
    baseUnit,
    unitName: baseUnit,
    sellingPrice: newPrice,
    retailPrice: newPrice,
    basePrice: newPrice,
    price: newPrice,
    costPrice: body?.costPrice !== undefined ? body.costPrice : existing.costPrice,
    minStock: body?.minStock !== undefined ? Number(body.minStock) : existing.minStock,
    minStockThreshold: body?.minStock !== undefined ? Number(body.minStock) : existing.minStockThreshold,
    maxStock: body?.maxStock !== undefined ? Number(body.maxStock) : existing.maxStock,
    vatRate: body?.vatRate !== undefined ? body.vatRate : existing.vatRate,
    taxCategory: body?.taxCategory !== undefined ? body.taxCategory : existing.taxCategory,
    eligibleForVatReduction:
      body?.eligibleForVatReduction !== undefined
        ? Boolean(body.eligibleForVatReduction)
        : existing.eligibleForVatReduction,
    status,
    isActive: status === 'Active',
    imageUrl: body?.imageUrl !== undefined ? body.imageUrl : existing.imageUrl,
    imageUrls: body?.imageUrls !== undefined ? body.imageUrls : existing.imageUrls,
    description: body?.description !== undefined ? body.description : existing.description,
    internalNote: body?.internalNote !== undefined ? body.internalNote : existing.internalNote,
    hasBatches: body?.hasBatches !== undefined ? Boolean(body.hasBatches) : existing.hasBatches,
    nearExpiryThresholdDays:
      body?.nearExpiryThresholdDays !== undefined
        ? body.nearExpiryThresholdDays
        : existing.nearExpiryThresholdDays,
    allowRepack: body?.allowRepack !== undefined ? Boolean(body.allowRepack) : existing.allowRepack,
    isRawMaterial:
      body?.isRawMaterial !== undefined ? Boolean(body.isRawMaterial) : Boolean(existing.isRawMaterial),
    sellRawByWeight:
      body?.sellRawByWeight !== undefined ? Boolean(body.sellRawByWeight) : existing.sellRawByWeight,
    productType: body?.productType !== undefined ? body.productType : existing.productType,
    comboComponents:
      body?.comboComponents !== undefined ? body.comboComponents : existing.comboComponents ?? [],
    processedSellingPricePerKg:
      body?.processedSellingPricePerKg !== undefined
        ? body.processedSellingPricePerKg
        : existing.processedSellingPricePerKg,
    isFavorite: body?.isFavorite !== undefined ? Boolean(body.isFavorite) : existing.isFavorite,
    isBaseUnitPurchaseUnit:
      body?.isBaseUnitPurchaseUnit !== undefined
        ? Boolean(body.isBaseUnitPurchaseUnit)
        : existing.isBaseUnitPurchaseUnit,
  });

  // Sync base unit row & record price history if selling price changed
  const baseUnitRow = list<any>('productUnits').find(
    (u) => u.productId === params.id && u.isBaseUnit
  );
  if (baseUnitRow) {
    update('productUnits', baseUnitRow.id, {
      unitName: baseUnit,
      price: newPrice,
      barcode: updated?.barcode ?? baseUnitRow.barcode,
      ...(body?.isBaseUnitPurchaseUnit !== undefined
        ? { isPurchaseUnit: Boolean(body.isBaseUnitPurchaseUnit) }
        : {}),
    });
  }

  if (newPrice !== oldPrice) {
    insert('productPriceHistories', {
      id: `pph-${Date.now()}`,
      productId: params.id,
      branchId: null,
      branchName: null,
      productUnitId: baseUnitRow?.id ?? null,
      productUnitName: baseUnit,
      priceScope: 'MASTER',
      priceType: 'SELLING_PRICE',
      oldPrice,
      newPrice,
      costPriceSnapshot: updated?.costPrice ?? null,
      isBelowCost: updated?.costPrice != null && newPrice < Number(updated.costPrice),
      managerApprovedBy: null,
      managerApprovalReason: null,
      changedByUserId: 'a1000000-0000-4000-8000-000000000001',
      changedByUserName: 'Trần Minh Chủ Tiệm',
      reason: 'Cập nhật giá bán trên danh mục hàng hóa',
    });
  }

  return ok(mapProductToDto(updated), 'Cập nhật hàng hóa thành công.');
});

register('DELETE', '/products/:id', ({ params }) => {
  const existing = find<any>('products', params.id);
  if (!existing || existing.isDeleted) {
    return fail(404, 'Không tìm thấy hàng hóa.', 'NOT_FOUND');
  }
  update('products', params.id, { isDeleted: true, status: 'Inactive', isActive: false });
  return ok({ deleted: true }, 'Đã xóa hàng hóa.');
});

register('GET', '/products/:productId/units', ({ params }) => {
  const units = list<any>('productUnits')
    .filter((u) => u.productId === params.productId)
    .sort((a, b) => Number(a.conversionRate || 1) - Number(b.conversionRate || 1));
  return ok(units);
});

register('POST', '/products/:productId/units', ({ params, body }) => {
  const product = find<any>('products', params.productId);
  if (!product || product.isDeleted) {
    return fail(404, 'Không tìm thấy hàng hóa.', 'NOT_FOUND');
  }
  const unitName = String(body?.unitName || '').trim();
  if (!unitName) {
    return fail(400, 'Tên đơn vị tính không được để trống.', 'VALIDATION_ERROR');
  }
  if (body?.isPurchaseUnit) {
    list<any>('productUnits')
      .filter((u) => u.productId === params.productId && u.isPurchaseUnit)
      .forEach((u) => {
        u.isPurchaseUnit = false;
      });
  }

  const created = insert<any>('productUnits', {
    id: `pu-${params.productId}-${Date.now()}`,
    productId: params.productId,
    unitName,
    conversionRate: Number(body?.conversionRate ?? 1) || 1,
    price: Number(body?.price ?? 0),
    barcode: body?.barcode ?? null,
    isBaseUnit: Boolean(body?.isBaseUnit),
    isPurchaseUnit: Boolean(body?.isPurchaseUnit),
    updatedAt: null,
  });
  return ok(created, 'Thêm đơn vị tính thành công.');
});

register('PUT', '/product-units/:id', ({ params, body }) => {
  const existing = find<any>('productUnits', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy đơn vị tính.', 'NOT_FOUND');
  }
  if (body?.isPurchaseUnit) {
    list<any>('productUnits')
      .filter((u) => u.productId === existing.productId && u.id !== params.id)
      .forEach((u) => {
        u.isPurchaseUnit = false;
      });
  }
  const oldPrice = Number(existing.price ?? 0);
  const newPrice = body?.price !== undefined ? Number(body.price) : oldPrice;

  const updated = update<any>('productUnits', params.id, {
    unitName: body?.unitName !== undefined ? String(body.unitName).trim() : existing.unitName,
    conversionRate:
      body?.conversionRate !== undefined ? Number(body.conversionRate) : existing.conversionRate,
    price: newPrice,
    barcode: body?.barcode !== undefined ? body.barcode : existing.barcode,
    isBaseUnit: body?.isBaseUnit !== undefined ? Boolean(body.isBaseUnit) : existing.isBaseUnit,
    isPurchaseUnit:
      body?.isPurchaseUnit !== undefined ? Boolean(body.isPurchaseUnit) : existing.isPurchaseUnit,
  });

  if (newPrice !== oldPrice) {
    insert('productPriceHistories', {
      id: `pph-${Date.now()}`,
      productId: existing.productId,
      branchId: null,
      branchName: null,
      productUnitId: params.id,
      productUnitName: updated?.unitName || existing.unitName,
      priceScope: 'MASTER',
      priceType: 'SELLING_PRICE',
      oldPrice,
      newPrice,
      costPriceSnapshot: null,
      isBelowCost: false,
      managerApprovedBy: null,
      managerApprovalReason: null,
      changedByUserId: 'a1000000-0000-4000-8000-000000000001',
      changedByUserName: 'Trần Minh Chủ Tiệm',
      reason: `Điều chỉnh giá đơn vị "${updated?.unitName || existing.unitName}"`,
    });
  }

  return ok(updated, 'Cập nhật đơn vị tính thành công.');
});

register('DELETE', '/product-units/:id', ({ params }) => {
  const existing = find<any>('productUnits', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy đơn vị tính.', 'NOT_FOUND');
  }
  if (existing.isBaseUnit) {
    return fail(400, 'Không thể xóa đơn vị tính cơ bản.', 'CANNOT_DELETE_BASE_UNIT');
  }
  remove('productUnits', params.id);
  return ok({ deleted: true }, 'Đã xóa đơn vị tính.');
});

register('GET', '/products/:id/price-history', (ctx) => {
  const productId = ctx.params.id;
  const branchId = getQueryParam(ctx, 'branchId');
  const productUnitId = getQueryParam(ctx, 'productUnitId');
  const priceScope = getQueryParam(ctx, 'priceScope');
  const fromDate = getQueryParam(ctx, 'fromDate');
  const toDate = getQueryParam(ctx, 'toDate');
  const searchTerm = getQueryParam(ctx, 'searchTerm');
  const page = getQueryNumber(ctx, 1, 'page', 'PageIndex');
  const pageSize = getQueryNumber(ctx, 15, 'pageSize', 'PageSize');

  const rows = list<any>('productPriceHistories')
    .filter((h) => {
      if (h.productId !== productId) return false;
      if (branchId && h.branchId && h.branchId !== branchId) return false;
      if (productUnitId && h.productUnitId !== productUnitId) return false;
      if (priceScope && h.priceScope !== priceScope) return false;
      if (fromDate && new Date(h.createdAt).getTime() < new Date(fromDate).getTime()) return false;
      if (toDate && new Date(h.createdAt).getTime() > new Date(toDate).getTime()) return false;
      if (searchTerm) {
        const kw = normText(searchTerm);
        const hit =
          normText(h.reason).includes(kw) ||
          normText(h.changedByUserName).includes(kw) ||
          normText(h.productUnitName).includes(kw) ||
          normText(h.branchName).includes(kw);
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const paged = paginate(rows, page, pageSize);
  return ok({
    items: paged.items,
    page: paged.page,
    pageSize: paged.pageSize,
    totalItems: paged.totalItems,
  });
});

// ============================================================================
// 3. storeProductApi.ts (/branches/...)
// ============================================================================

function filterStoreProducts(ctx: MockRequestContext, branchIdOverride?: string) {
  const searchTerm = getQueryParam(ctx, 'SearchTerm', 'searchTerm');
  const skus = getQueryArray(ctx, 'Skus', 'skus');
  const names = getQueryArray(ctx, 'Names', 'names');
  const branchCodes = getQueryArray(ctx, 'BranchCodes', 'branchCodes');
  const branchNames = getQueryArray(ctx, 'BranchNames', 'branchNames');
  const supplierCodes = getQueryArray(ctx, 'SupplierCodes', 'supplierCodes');
  const supplierNames = getQueryArray(ctx, 'SupplierNames', 'supplierNames');
  const status = getQueryParam(ctx, 'Status', 'status');
  const stockAlertFilter = getQueryParam(ctx, 'StockAlertFilter', 'stockAlertFilter');

  return list<any>('storeProducts').filter((sp) => {
    if (branchIdOverride && sp.branchId !== branchIdOverride) return false;
    if (status && status.toUpperCase() !== 'ALL') {
      if (normalizeProductStatus(status) !== normalizeProductStatus(sp.status)) return false;
    }
    if (stockAlertFilter && stockAlertFilter !== 'ALL') {
      const stock = Number(sp.currentStock ?? 0);
      const min = Number(sp.minStockLevel ?? 0);
      if (stockAlertFilter === 'OUT_OF_STOCK' && stock > 0) return false;
      if (stockAlertFilter === 'LOW' && !(stock > 0 && stock <= min)) return false;
      if (stockAlertFilter === 'NORMAL' && stock <= min) return false;
    }
    if (!matchTokens(sp.sku, skus)) return false;
    if (!matchTokens(sp.name, names)) return false;
    if (!matchTokens(sp.branchCode, branchCodes)) return false;
    if (!matchTokens(sp.branchName, branchNames)) return false;
    if (supplierCodes.length > 0) {
      const codeHit =
        matchTokens(sp.primarySupplierCode, supplierCodes) ||
        (Array.isArray(sp.suppliers) &&
          sp.suppliers.some((s: any) => matchTokens(s.supplierCode, supplierCodes)));
      if (!codeHit) return false;
    }
    if (supplierNames.length > 0) {
      const nameHit =
        matchTokens(sp.primarySupplierName, supplierNames) ||
        (Array.isArray(sp.suppliers) &&
          sp.suppliers.some((s: any) => matchTokens(s.supplierName, supplierNames)));
      if (!nameHit) return false;
    }
    if (searchTerm) {
      const kw = normText(searchTerm);
      const hit =
        normText(sp.name).includes(kw) ||
        normText(sp.sku).includes(kw) ||
        normText(sp.barcode).includes(kw) ||
        normText(sp.primarySupplierName).includes(kw);
      if (!hit) return false;
    }
    return true;
  });
}

register('GET', '/branches/summaries', () => {
  const branches = list<any>('branches').filter((b) => b.isActive !== false);
  const storeProducts = list<any>('storeProducts');
  const summaries = branches.map((b) => {
    const items = storeProducts.filter((sp) => sp.branchId === b.id);
    const totalStock = items.reduce((sum, sp) => sum + Number(sp.currentStock ?? 0), 0);
    const lowStockCount = items.filter(
      (sp) => Number(sp.currentStock ?? 0) <= Number(sp.minStockLevel ?? 0)
    ).length;
    return {
      id: b.id,
      code: b.code,
      name: b.name,
      address: b.address || '',
      managerName: b.managerName || '',
      phone: b.phone || '',
      totalProducts: items.length,
      totalStock,
      lowStockCount,
    };
  });
  return ok(summaries);
});

register('GET', '/branches/products', (ctx) => {
  const pageIndex = getQueryNumber(ctx, 1, 'PageIndex', 'pageIndex');
  const pageSize = getQueryNumber(ctx, 20, 'PageSize', 'pageSize');
  const filtered = filterStoreProducts(ctx);
  const paged = paginate(filtered, pageIndex, pageSize);
  return ok({
    items: paged.items,
    page: paged.page,
    pageSize: paged.pageSize,
    totalItems: paged.totalItems,
  });
});

register('GET', '/branches/:branchId/assignable-products', ({ params }) => {
  const branchId = params.branchId;
  const products = list<any>('products').filter(
    (p) => !p.isDeleted && normalizeProductStatus(p.status) === 'Active'
  );
  const assignedIds = new Set(
    list<any>('storeProducts')
      .filter((sp) => sp.branchId === branchId)
      .map((sp) => sp.productId)
  );
  const supLinks = list<any>('supplierProducts').filter((sl) => sl.isActive !== false);
  const allUnits = list<any>('productUnits');

  const result = products.map((p) => {
    const link =
      supLinks.find((sl) => sl.productId === p.id && sl.isPrimarySupplier) ||
      supLinks.find((sl) => sl.productId === p.id);
    const sup = link ? find<any>('suppliers', link.supplierId) : list<any>('suppliers')[0];
    const units = allUnits.filter((u) => u.productId === p.id);

    return {
      id: p.id,
      productId: p.id,
      sku: p.productCode || p.sku || '',
      barcode: p.barcode || '',
      name: p.name,
      categoryName: p.categoryName || 'Khác',
      baseUoM: p.baseUnit || 'Cái',
      imageUrl: p.imageUrl ?? undefined,
      costPrice: Number(link?.costPrice ?? p.costPrice ?? 0),
      sellingPrice: Number(p.sellingPrice ?? p.retailPrice ?? 0),
      moq: Number(link?.minOrderQuantity ?? 1),
      supplierId: sup?.id || '',
      supplierCode: sup?.code || '',
      supplierName: sup?.name || '',
      isAlreadyAssigned: assignedIds.has(p.id),
      unitPrices: units.map((u) => ({
        unitName: u.unitName,
        conversionRate: u.conversionRate,
        price: u.price,
        isBaseUnit: u.isBaseUnit,
      })),
    };
  });

  return ok(result);
});

register('GET', '/branches/:branchId/products/export', (ctx) => {
  const branchId = ctx.params.branchId;
  const items = filterStoreProducts(ctx, branchId === 'ALL' ? undefined : branchId);
  const rows = items.map((sp, idx) => ({
    STT: idx + 1,
    'Chi nhánh': sp.branchName,
    SKU: sp.sku,
    'Tên sản phẩm': sp.name,
    'Giá bán lẻ': sp.retailPrice,
    'Bảng giá ĐVT': (sp.unitPrices || [])
      .map((u: any) => `${u.unitName}: ${u.price}`)
      .join(' | '),
    'Tồn hiện tại': sp.currentStock,
    'Trạng thái': sp.status,
  }));
  return buildXlsxResponse(
    [{ name: 'SanPhamChiNhanh', rows }],
    `SP_Theo_CH_${branchId}.xlsx`
  );
});

register('POST', '/branches/:branchId/products/import', async (ctx) => {
  const branchId = ctx.params.branchId;
  const previewOnly = getQueryParam(ctx, 'previewOnly') === 'true';
  const branch = find<any>('branches', branchId);
  const { fileName, rows: rawRows } = await readWorkbookFromFormData(ctx.body);
  const dataRows = rawRows.length > 1 ? rawRows.slice(1).filter((r) => r.some((c) => String(c || '').trim() !== '')) : [];
  const storeProducts = list<any>('storeProducts').filter((sp) => sp.branchId === branchId);

  const resultRows: any[] = [];
  let successCount = 0;
  let failedCount = 0;

  dataRows.forEach((cols, idx) => {
    const row = idx + 2;
    const sku = String(cols[2] ?? cols[0] ?? '').trim();
    const retailPrice = Number(cols[4] ?? cols[1] ?? 0);
    const sp = storeProducts.find((item) => item.sku.toLowerCase() === sku.toLowerCase());
    if (!sp || !Number.isFinite(retailPrice) || retailPrice <= 0) {
      failedCount += 1;
      resultRows.push({
        row,
        sku,
        productName: sp?.name || String(cols[3] ?? ''),
        unitPricesSummary: null,
        status: 'ERROR',
        message: sp ? 'Giá bán không hợp lệ.' : 'Không tìm thấy sản phẩm trong chi nhánh.',
      });
      return;
    }

    successCount += 1;
    if (!previewOnly) {
      update('storeProducts', sp.id, { retailPrice });
    }
    resultRows.push({
      row,
      productId: sp.productId,
      sku: sp.sku,
      productName: sp.name,
      unitPricesSummary: `${sp.stockUnit}: ${retailPrice.toLocaleString('vi-VN')}đ`,
      status: 'OK',
      message: previewOnly ? 'Hợp lệ (xem trước)' : 'Đã cập nhật giá bán',
    });
  });

  if (!previewOnly) saveDb();

  return ok({
    isPreview: previewOnly,
    fileName,
    branchId,
    branchCode: branch?.code || branchId,
    branchName: branch?.name || 'Chi nhánh',
    summary: {
      totalRows: resultRows.length,
      successCount,
      failedCount,
    },
    rows: resultRows,
  });
});

register('GET', '/branches/:branchId/products', (ctx) => {
  const branchId = ctx.params.branchId;
  const pageIndex = getQueryNumber(ctx, 1, 'PageIndex', 'pageIndex');
  const pageSize = getQueryNumber(ctx, 20, 'PageSize', 'pageSize');
  const filtered = filterStoreProducts(ctx, branchId);
  const allProducts = list<any>('products');
  const allBatches = list<any>('batches');
  const allUnits = list<any>('productUnits');
  const productById = new Map(allProducts.map((p) => [p.id, p]));

  const enriched = filtered.map((sp) => {
    const master = productById.get(sp.productId);
    const prodBatches = allBatches
      .filter((b) => b.productId === sp.productId && b.branchId === branchId && Number(b.remainingQuantity ?? b.quantity ?? 0) > 0)
      .sort((a, b) => {
        const ta = a.expiryDate ? new Date(a.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        const tb = b.expiryDate ? new Date(b.expiryDate).getTime() : Number.POSITIVE_INFINITY;
        return ta - tb;
      });
    const hasBatches =
      sp.hasBatches !== undefined
        ? Boolean(sp.hasBatches)
        : master?.hasBatches !== undefined
        ? Boolean(master.hasBatches)
        : master?.categoryId !== 'c1000000-0000-4000-8000-000000000006';
    const unitBarcodeMap = new Map(
      allUnits
        .filter((u) => u.productId === sp.productId)
        .map((u) => [String(u.unitName || '').trim().toLowerCase(), u.barcode || undefined])
    );
    const unitPrices = Array.isArray(sp.unitPrices)
      ? sp.unitPrices.map((u: any) => ({
          ...u,
          barcode: u.barcode || unitBarcodeMap.get(String(u.unitName || '').trim().toLowerCase()),
        }))
      : sp.unitPrices;

    return {
      ...sp,
      hasBatches,
      batchCode: sp.batchCode || prodBatches[0]?.batchCode || master?.batchCode || undefined,
      expiryDate: sp.expiryDate || prodBatches[0]?.expiryDate || master?.expiryDate || undefined,
      unitPrices,
    };
  });

  const paged = paginate(enriched, pageIndex, pageSize);
  return ok({
    items: paged.items,
    page: paged.page,
    pageSize: paged.pageSize,
    totalItems: paged.totalItems,
  });
});

register('POST', '/branches/:branchId/products', ({ params, body }) => {
  const branchId = params.branchId;
  const branch = find<any>('branches', branchId);
  if (!branch) {
    return fail(404, 'Không tìm thấy chi nhánh.', 'NOT_FOUND');
  }

  const itemsInput: Array<{ productId: string; supplierId?: string }> =
    Array.isArray(body?.items) && body.items.length > 0
      ? body.items
      : Array.isArray(body?.productIds)
        ? body.productIds.map((pid: string) => ({ productId: pid }))
        : [];

  const existing = list<any>('storeProducts').filter((sp) => sp.branchId === branchId);
  const allUnits = list<any>('productUnits');
  let assignedCount = 0;

  for (const entry of itemsInput) {
    if (existing.some((sp) => sp.productId === entry.productId)) continue;
    const product = find<any>('products', entry.productId);
    if (!product || product.isDeleted) continue;

    const units = allUnits.filter((u) => u.productId === product.id);
    const purchaseUnit = units.find((u) => u.isPurchaseUnit) || units[0];

    // Copy basic master fields + source selling price; stock/cost start at 0 and status defaults to Inactive
    const defaultRetailPrice = Number(product.sellingPrice ?? product.retailPrice ?? 0);
    insert('storeProducts', {
      id: `sp-${branchId}-${product.id}`,
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      productId: product.id,
      name: product.name,
      sku: product.productCode || product.sku || '',
      barcode: product.barcode || '',
      category: product.categoryName || 'Khác',
      categoryId: product.categoryId || '',
      unit: purchaseUnit?.unitName || product.baseUnit,
      deliveryUoM: purchaseUnit?.unitName || product.baseUnit,
      baseUoM: product.baseUnit,
      stockUnit: product.baseUnit,
      purchaseToStockRate: purchaseUnit?.conversionRate || 1,
      imageUrl: product.imageUrl ?? undefined,
      retailPrice: defaultRetailPrice,
      costPrice: 0,
      averageCost: 0,
      minOrderQuantity: 1,
      currentStock: 0,
      minStockLevel: 0,
      supplierId: '',
      primarySupplierCode: '',
      primarySupplierName: '',
      isPrimarySupplier: false,
      hasActiveSupplierSource: false,
      lostSupplierSource: false,
      suppliers: [],
      supplierCount: 0,
      status: 'Inactive',
      shelfLocation: '',
      assignedDate: new Date().toISOString().slice(0, 10),
      unitPrices: units.map((u) => ({
        unitId: u.id,
        unitName: u.unitName,
        conversionRate: u.conversionRate,
        price: Number(u.price ?? 0),
        isBaseUnit: u.isBaseUnit,
      })),
      allowRepack: Boolean(product.allowRepack),
      processedSellingPricePerKg: null,
    });
    assignedCount += 1;
  }

  return ok({ assignedCount }, `Đã gán ${assignedCount} sản phẩm vào chi nhánh.`);
});

register('PUT', '/branches/:branchId/products/:productId', ({ params, body }) => {
  const sp = list<any>('storeProducts').find(
    (x) =>
      x.branchId === params.branchId &&
      (x.productId === params.productId || x.id === params.productId)
  );
  if (!sp) {
    return fail(404, 'Không tìm thấy sản phẩm tại chi nhánh.', 'NOT_FOUND');
  }

  const oldPrice = Number(sp.retailPrice ?? 0);
  const newPrice = body?.retailPrice !== undefined ? Number(body.retailPrice) : oldPrice;
  const nextUnitPrices =
    body?.unitPrices !== undefined
      ? body.unitPrices
      : body?.retailPrice !== undefined && Array.isArray(sp.unitPrices)
        ? sp.unitPrices.map((u: any) => (u.isBaseUnit ? { ...u, price: newPrice } : u))
        : sp.unitPrices;

  const updated = update<any>('storeProducts', sp.id, {
    name: typeof body?.name === 'string' && body.name.trim() ? body.name.trim() : sp.name,
    retailPrice: newPrice,
    unitPrices: nextUnitPrices,
    status: body?.status ?? sp.status,
    shelfLocation: body?.shelfLocation !== undefined ? body.shelfLocation : sp.shelfLocation,
    processedSellingPricePerKg:
      body?.processedSellingPricePerKg !== undefined
        ? body.processedSellingPricePerKg
        : sp.processedSellingPricePerKg,
  });

  if (newPrice !== oldPrice) {
    insert('productPriceHistories', {
      id: `pph-${Date.now()}`,
      productId: sp.productId,
      branchId: sp.branchId,
      branchName: sp.branchName,
      productUnitId: sp.unitPrices?.find((u: any) => u.isBaseUnit)?.unitId ?? null,
      productUnitName: sp.stockUnit || sp.unit,
      priceScope: 'BRANCH',
      priceType: 'SELLING_PRICE',
      oldPrice,
      newPrice,
      costPriceSnapshot: sp.costPrice ?? null,
      isBelowCost: sp.costPrice != null && newPrice < Number(sp.costPrice),
      managerApprovedBy: null,
      managerApprovalReason: null,
      changedByUserId: 'a1000000-0000-4000-8000-000000000001',
      changedByUserName: 'Trần Minh Chủ Tiệm',
      reason: `Điều chỉnh giá bán tại ${sp.branchName}`,
    });
  }

  return ok(updated, 'Cập nhật sản phẩm chi nhánh thành công.');
});

register('PATCH', '/branches/:branchId/products/:productId/status', ({ params, body }) => {
  const sp = list<any>('storeProducts').find(
    (x) =>
      x.branchId === params.branchId &&
      (x.productId === params.productId || x.id === params.productId)
  );
  if (!sp) {
    return fail(404, 'Không tìm thấy sản phẩm tại chi nhánh.', 'NOT_FOUND');
  }
  const updated = update<any>('storeProducts', sp.id, {
    status: body?.status === 'Inactive' ? 'Inactive' : 'Active',
  });
  return ok(updated, 'Cập nhật trạng thái thành công.');
});

register('DELETE', '/branches/:branchId/products/:productId', ({ params }) => {
  const sp = list<any>('storeProducts').find(
    (x) =>
      x.branchId === params.branchId &&
      (x.productId === params.productId || x.id === params.productId)
  );
  if (!sp) {
    return fail(404, 'Không tìm thấy sản phẩm tại chi nhánh.', 'NOT_FOUND');
  }
  remove('storeProducts', sp.id);
  return ok({ deleted: true }, 'Đã gỡ sản phẩm khỏi chi nhánh.');
});

// ============================================================================
// 4. supplierVisitApi.ts (/inventory/supplier-visits/...)
// ============================================================================

function resolveBranch(branchId?: string | null) {
  const branches = list<any>('branches').filter((b) => b.isActive !== false);
  if (branchId) {
    const found = branches.find((b) => b.id === branchId);
    if (found) return found;
  }
  return branches.find((b) => b.isMain) || branches[0];
}

function getUnitOptionsForProduct(productId: string, baseUnit: string) {
  const units = list<any>('productUnits').filter((u) => u.productId === productId);
  if (units.length === 0) {
    return [{ unitName: baseUnit || 'Cái', conversionRate: 1, isBaseUnit: true }];
  }
  return units.map((u) => ({
    unitName: u.unitName,
    conversionRate: Number(u.conversionRate || 1) || 1,
    isBaseUnit: Boolean(u.isBaseUnit),
  }));
}

function buildSupplierVisitPreview(
  supplierId: string,
  branchId: string | undefined,
  lines: any[]
) {
  const supplier = find<any>('suppliers', supplierId);
  const branch = resolveBranch(branchId);
  const products = list<any>('products').filter((p) => !p.isDeleted);
  const supLinks = list<any>('supplierProducts').filter((sl) => sl.supplierId === supplierId);
  const allBatches = getAllBatchRecords().map((r) => normalizeBatchDto(r.raw));

  const rows: any[] = [];
  const globalErrors: string[] = [];
  let errorCount = 0;
  let warningCount = 0;
  let validActiveLineCount = 0;
  let totalRestockQty = 0;
  let totalReturnQty = 0;
  let totalExchangeReceivedQty = 0;
  let totalRestockAmount = 0;
  let totalExchangeAdjustment = 0;

  lines.forEach((line, idx) => {
    const rowNumber = line.rowNumber || idx + 1;
    const product =
      (line.productId ? products.find((p) => p.id === line.productId) : undefined) ||
      products.find(
        (p) => (p.productCode || p.sku || '').toLowerCase() === String(line.productCode || '').toLowerCase()
      );
    const batch = line.branchStockId
      ? allBatches.find((b) => b.id === line.branchStockId)
      : undefined;
    const link = product ? supLinks.find((sl) => sl.productId === product.id) : undefined;
    const baseUnit = product?.baseUnit || batch?.stockUnit || 'Cái';
    const agreedUnitPrice = Number(link?.agreedUnitPrice ?? link?.costPrice ?? product?.costPrice ?? 0);
    const maxReturnableQty = batch ? batch.qtyAvailable : 0;

    const restockQty = Math.max(0, Number(line.restockQty || 0));
    const importUnitPrice = Math.max(0, Number(line.importUnitPrice ?? agreedUnitPrice));
    const returnQty = Math.max(0, Number(line.returnQty || 0));
    const exchangeReceivedQty = Math.max(0, Number(line.exchangeReceivedQty || 0));
    const exchangeFeeOrDiff = Number(line.exchangeFeeOrDiff || 0);

    const messages: string[] = [];
    let level: 'OK' | 'WARNING' | 'ERROR' = 'OK';

    if (!product) {
      level = 'ERROR';
      messages.push('Không tìm thấy sản phẩm theo mã SKU.');
    } else if (line.lineType === 'EXCHANGE') {
      if (returnQty > maxReturnableQty) {
        level = 'ERROR';
        messages.push(`Số lượng trả (${returnQty}) vượt quá tồn khả dụng của lô (${maxReturnableQty}).`);
      }
      if (returnQty <= 0 && exchangeReceivedQty <= 0) {
        level = 'WARNING';
        messages.push('Chưa nhập số lượng trả hoặc nhận đổi.');
      }
    } else if (restockQty <= 0) {
      level = 'WARNING';
      messages.push('Chưa nhập số lượng nhập bổ sung.');
    }

    if (level === 'ERROR') errorCount += 1;
    else if (level === 'WARNING') warningCount += 1;

    const isActive =
      level !== 'ERROR' &&
      ((line.lineType === 'RESTOCK' && restockQty > 0) ||
        (line.lineType === 'EXCHANGE' && (returnQty > 0 || exchangeReceivedQty > 0)));
    if (isActive) validActiveLineCount += 1;

    const restockAmount = Math.round(restockQty * importUnitPrice);
    const netLinePayable = line.lineType === 'RESTOCK' ? restockAmount : exchangeFeeOrDiff;

    totalRestockQty += restockQty;
    totalReturnQty += returnQty;
    totalExchangeReceivedQty += exchangeReceivedQty;
    totalRestockAmount += restockAmount;
    if (line.lineType === 'EXCHANGE') {
      totalExchangeAdjustment += exchangeFeeOrDiff;
    }

    rows.push({
      rowNumber,
      level,
      lineType: line.lineType || 'RESTOCK',
      productId: product?.id ?? line.productId ?? null,
      productCode: product?.productCode || product?.sku || line.productCode || '',
      productName: product?.name || batch?.productName || 'Sản phẩm',
      baseUnit,
      hasBatches: product?.hasBatches !== false,
      branchStockId: batch?.id ?? line.branchStockId ?? null,
      oldBatchCode: batch?.batchCode ?? line.oldBatchCode ?? null,
      oldExpiryDate: batch?.expiryDate ?? null,
      maxReturnableQty,
      agreedUnitPrice,
      restockQty,
      importUnitPrice,
      newExpiryDate: line.newExpiryDate ?? null,
      returnQty,
      exchangeReceivedQty,
      exchangeNewExpiryDate: line.exchangeNewExpiryDate ?? null,
      exchangeFeeOrDiff,
      restockAmount,
      netLinePayable,
      note: line.note ?? '',
      messages,
      unitOptions: product ? getUnitOptionsForProduct(product.id, baseUnit) : undefined,
    });
  });

  const currentSupplierDebt = Number(supplier?.currentDebt ?? 0);
  const netPayableAmount = totalRestockAmount + totalExchangeAdjustment;

  return {
    branchId: branch?.id || '',
    branchCode: branch?.code || '',
    branchName: branch?.name || '',
    supplierId: supplier?.id || supplierId,
    supplierCode: supplier?.code || '',
    supplierName: supplier?.name || '',
    canConfirm: errorCount === 0 && validActiveLineCount > 0,
    errorCount,
    warningCount,
    validActiveLineCount,
    globalErrors,
    rows,
    summary: {
      totalRestockQty,
      totalReturnQty,
      totalExchangeReceivedQty,
      totalRestockAmount,
      totalExchangeAdjustment,
      netPayableAmount,
      currentSupplierDebt,
      projectedDebtIfCredit: Math.max(0, currentSupplierDebt + netPayableAmount),
    },
  };
}

register('GET', '/inventory/supplier-visits/eligibility', () => {
  const branches = list<any>('branches').filter((b) => b.isActive !== false);
  const suppliers = list<any>('suppliers').filter((s) => s.isActive !== false);
  const firstBranch = branches.find((b) => b.isMain) || branches[0];

  return ok({
    isSingleBranchTenant: branches.length === 1,
    isEligible: branches.length > 0,
    activeBranchCount: branches.length,
    singleBranchId: firstBranch?.id ?? null,
    singleBranchCode: firstBranch?.code || '',
    singleBranchName: firstBranch?.name || '',
    branches: branches.map((b) => ({
      id: b.id,
      code: b.code,
      name: b.name,
    })),
    suppliers: suppliers.map((s) => ({
      id: s.id,
      code: s.code,
      name: s.name,
      phone: s.phone ?? null,
      currentDebt: Number(s.currentDebt ?? 0),
      paymentTermDays: 15,
    })),
  });
});

register('GET', '/inventory/supplier-visits/scope', (ctx) => {
  const supplierId = getQueryParam(ctx, 'supplierId');
  const branchId = getQueryParam(ctx, 'branchId');
  const supplier = supplierId ? find<any>('suppliers', supplierId) : undefined;
  const branch = resolveBranch(branchId);

  if (!supplier || !branch) {
    return fail(404, 'Không tìm thấy nhà cung cấp hoặc chi nhánh.', 'NOT_FOUND');
  }

  const supLinks = list<any>('supplierProducts').filter(
    (sl) => sl.supplierId === supplier.id && sl.isActive !== false
  );
  const products = list<any>('products').filter((p) => !p.isDeleted);
  const storeProducts = list<any>('storeProducts').filter((sp) => sp.branchId === branch.id);
  const branchBatches = getAllBatchRecords()
    .map((r) => normalizeBatchDto(r.raw))
    .filter((b) => b.branchId === branch.id);

  const lowStockItems: any[] = [];
  const otherSupplierProducts: any[] = [];

  for (const link of supLinks) {
    const product = products.find((p) => p.id === link.productId);
    if (!product) continue;
    const sp = storeProducts.find((item) => item.productId === product.id);
    const prodBatches = branchBatches.filter((b) => b.productId === product.id && b.qtyAvailable > 0);
    const availableQty =
      prodBatches.length > 0
        ? prodBatches.reduce((sum, b) => sum + b.qtyAvailable, 0)
        : Number(sp?.currentStock ?? 0);
    const minStock = Number(sp?.minStockLevel ?? product.minStock ?? 15);
    const maxStock = Number(product.maxStock ?? 200);
    const isLowStock = availableQty <= minStock;
    const defaultBatch = prodBatches.sort((a, b) => a.daysLeft - b.daysLeft)[0];

    const candidate = {
      productId: product.id,
      productCode: product.productCode || product.sku || '',
      productName: product.name,
      baseUnit: product.baseUnit,
      hasBatches: product.hasBatches !== false,
      availableQty,
      minStock,
      maxStock,
      agreedUnitPrice: Number(link.agreedUnitPrice ?? link.costPrice ?? product.costPrice ?? 0),
      suggestedRestockQty: Math.max(10, maxStock - availableQty),
      isLowStock,
      defaultReturnBranchStockId: defaultBatch?.id ?? null,
      defaultReturnBatchCode: defaultBatch?.batchCode ?? null,
      defaultReturnExpiryDate: defaultBatch?.expiryDate ?? null,
      maxReturnableQty: defaultBatch?.qtyAvailable ?? 0,
      unitOptions: getUnitOptionsForProduct(product.id, product.baseUnit),
    };

    if (isLowStock) lowStockItems.push(candidate);
    else otherSupplierProducts.push(candidate);
  }

  const supProductIds = new Set(supLinks.map((sl) => sl.productId));
  const nearExpiryBatches: any[] = [];
  const otherReturnableBatches: any[] = [];

  for (const b of branchBatches) {
    if (b.qtyAvailable <= 0) continue;
    if (b.supplierId !== supplier.id && !supProductIds.has(b.productId)) continue;
    const product = products.find((p) => p.id === b.productId);
    const link = supLinks.find((sl) => sl.productId === b.productId);
    const threshold = Number(product?.nearExpiryThresholdDays ?? 30);

    const row = {
      branchStockId: b.id,
      productId: b.productId,
      productCode: b.sku,
      productName: b.productName,
      baseUnit: b.stockUnit,
      hasBatches: product?.hasBatches !== false,
      batchCode: b.batchCode,
      expiryDate: b.expiryDate || null,
      daysLeft: b.daysLeft,
      quantityOnHand: b.qtyCurrent,
      maxReturnableQty: b.qtyAvailable,
      landedCostPerUnit: b.costPrice,
      agreedUnitPrice: Number(link?.agreedUnitPrice ?? link?.costPrice ?? b.costPrice),
      hasMultipleSuppliers:
        list<any>('supplierProducts').filter((sl) => sl.productId === b.productId).length > 1,
      unitOptions: getUnitOptionsForProduct(b.productId, b.stockUnit),
      nearExpiryThresholdDays: threshold,
    };

    if (b.daysLeft <= threshold) nearExpiryBatches.push(row);
    else otherReturnableBatches.push(row);
  }

  return ok({
    branchId: branch.id,
    branchCode: branch.code,
    branchName: branch.name,
    supplierId: supplier.id,
    supplierCode: supplier.code,
    supplierName: supplier.name,
    currentDebt: Number(supplier.currentDebt ?? 0),
    paymentTermDays: 15,
    lowStockItems,
    otherSupplierProducts,
    nearExpiryBatches,
    otherReturnableBatches,
  });
});

register('POST', '/inventory/supplier-visits/export-excel', ({ body }) => {
  const supplier = find<any>('suppliers', body?.supplierId);
  const restockIds: string[] = Array.isArray(body?.restockProductIds) ? body.restockProductIds : [];
  const exchangeIds: string[] = Array.isArray(body?.exchangeBranchStockIds)
    ? body.exchangeBranchStockIds
    : [];
  const products = list<any>('products');
  const allBatches = getAllBatchRecords().map((r) => normalizeBatchDto(r.raw));

  const rows: any[] = [];
  restockIds.forEach((pid) => {
    const p = products.find((item) => item.id === pid);
    if (p) {
      rows.push({
        'Loại dòng': 'RESTOCK',
        'Mã SKU': p.productCode || p.sku,
        'Tên sản phẩm': p.name,
        'Mã lô cũ': '',
        'SL nhập': 20,
        'Đơn giá nhập': p.costPrice ?? 0,
        'SL trả': 0,
        'SL nhận đổi': 0,
      });
    }
  });
  exchangeIds.forEach((bsId) => {
    const b = allBatches.find((item) => item.id === bsId);
    if (b) {
      rows.push({
        'Loại dòng': 'EXCHANGE',
        'Mã SKU': b.sku,
        'Tên sản phẩm': b.productName,
        'Mã lô cũ': b.batchCode,
        'SL nhập': 0,
        'Đơn giá nhập': b.costPrice,
        'SL trả': Math.min(5, b.qtyAvailable),
        'SL nhận đổi': Math.min(5, b.qtyAvailable),
      });
    }
  });

  const fileName = `Sales_NCC_${supplier?.code || 'NCC'}_${new Date().toISOString().slice(0, 10)}.xlsx`;
  return buildXlsxResponse([{ name: 'DoiSoatSalesNCC', rows }], fileName);
});

register('POST', '/inventory/supplier-visits/import-preview', async ({ body }) => {
  const supplierId = body instanceof FormData ? String(body.get('supplierId') || '') : '';
  const branchId = body instanceof FormData ? String(body.get('branchId') || '') || undefined : undefined;
  const { rows: rawRows } = await readWorkbookFromFormData(body);
  const dataRows = rawRows.length > 1 ? rawRows.slice(1).filter((r) => r.some((c) => String(c || '').trim() !== '')) : [];
  const allBatches = getAllBatchRecords().map((r) => normalizeBatchDto(r.raw));

  const lines = dataRows.map((cols, idx) => {
    const lineType = String(cols[0] ?? 'RESTOCK').trim().toUpperCase() === 'EXCHANGE' ? 'EXCHANGE' : 'RESTOCK';
    const productCode = String(cols[1] ?? '').trim();
    const oldBatchCode = String(cols[3] ?? '').trim() || null;
    const matchedBatch = oldBatchCode
      ? allBatches.find((b) => b.batchCode.toLowerCase() === oldBatchCode.toLowerCase())
      : undefined;
    return {
      rowNumber: idx + 1,
      lineType,
      productCode,
      branchStockId: matchedBatch?.id ?? null,
      oldBatchCode,
      restockQty: Number(cols[4] ?? 0) || 0,
      importUnitPrice: Number(cols[5] ?? 0) || 0,
      returnQty: Number(cols[6] ?? 0) || 0,
      exchangeReceivedQty: Number(cols[7] ?? 0) || 0,
      exchangeFeeOrDiff: 0,
    };
  });

  return ok(buildSupplierVisitPreview(supplierId, branchId, lines));
});

register('POST', '/inventory/supplier-visits/preview-lines', ({ body }) => {
  const supplierId = String(body?.supplierId || '');
  const branchId = body?.branchId || undefined;
  const lines = Array.isArray(body?.lines) ? body.lines : [];
  return ok(buildSupplierVisitPreview(supplierId, branchId, lines));
});

register('POST', '/inventory/supplier-visits/confirm', ({ body }) => {
  const supplierId = String(body?.supplierId || '');
  const supplier = find<any>('suppliers', supplierId);
  const branch = resolveBranch(body?.branchId);

  if (!supplier || !branch) {
    return fail(404, 'Không tìm thấy nhà cung cấp hoặc chi nhánh.', 'NOT_FOUND');
  }

  const lines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const preview = buildSupplierVisitPreview(supplierId, branch.id, lines);
  if (!preview.canConfirm) {
    return fail(400, 'Dữ liệu đối soát có lỗi hoặc chưa có dòng hợp lệ.', 'INVALID_LINES');
  }

  let hasRestock = false;
  let hasReturn = false;
  const nowIso = new Date().toISOString();
  const dateTag = nowIso.slice(0, 10).replace(/-/g, '');

  for (const row of preview.rows) {
    if (row.level === 'ERROR' || !row.productId) continue;
    const product = find<any>('products', row.productId);

    if (row.lineType === 'RESTOCK' && row.restockQty > 0) {
      hasRestock = true;
      const newExpiry =
        row.newExpiryDate || new Date(Date.now() + 120 * 86400000).toISOString().slice(0, 10);
      insert('extraBatches', {
        id: `batch-sv-${Date.now()}-${row.rowNumber}`,
        batchCode: `LOT-SV-${dateTag.slice(4)}-${row.rowNumber}`,
        batchNumber: `LOT-SV-${dateTag.slice(4)}-${row.rowNumber}`,
        productId: row.productId,
        productName: row.productName,
        sku: row.productCode,
        barcode: product?.barcode || '',
        categoryName: product?.categoryName || 'Chung',
        branchId: branch.id,
        branchName: branch.name,
        supplierId: supplier.id,
        supplierName: supplier.name,
        mfgDate: nowIso.slice(0, 10),
        manufacturingDate: nowIso.slice(0, 10),
        expiryDate: newExpiry,
        daysRemaining: calcDaysLeft(newExpiry, 120),
        quantity: row.restockQty,
        initialQuantity: row.restockQty,
        remainingQuantity: row.restockQty,
        qtyReserved: 0,
        qtyQuarantined: 0,
        unitName: row.baseUnit,
        stockUnit: row.baseUnit,
        purchaseToStockRate: 1,
        costPrice: row.importUnitPrice,
        zoneArea: 'Ambient (Kệ thường)',
        shelfLocation: 'Kệ chính',
        originalGrnNo: `GRN-SV-${dateTag}-${row.rowNumber}`,
        status: toBatchStatus(calcDaysLeft(newExpiry, 120)),
      });
      adjustStoreProductStock(branch.id, row.productId, row.restockQty);
    }

    if (row.lineType === 'EXCHANGE') {
      if (row.returnQty > 0 && row.branchStockId) {
        hasReturn = true;
        const batchRec = findBatchRecord(row.branchStockId);
        if (batchRec) {
          const prevQty = Number(
            batchRec.raw.qtyCurrent ?? batchRec.raw.remainingQuantity ?? batchRec.raw.quantity ?? 0
          );
          const nextQty = Math.max(0, prevQty - row.returnQty);
          updateBatchRecord(batchRec.raw.id, {
            qtyCurrent: nextQty,
            remainingQuantity: nextQty,
            quantity: nextQty,
          });
        }
        adjustStoreProductStock(branch.id, row.productId, -row.returnQty);
      }

      if (row.exchangeReceivedQty > 0) {
        hasRestock = true;
        const exExpiry =
          row.exchangeNewExpiryDate ||
          new Date(Date.now() + 150 * 86400000).toISOString().slice(0, 10);
        insert('extraBatches', {
          id: `batch-ex-${Date.now()}-${row.rowNumber}`,
          batchCode: `LOT-EX-${dateTag.slice(4)}-${row.rowNumber}`,
          batchNumber: `LOT-EX-${dateTag.slice(4)}-${row.rowNumber}`,
          productId: row.productId,
          productName: row.productName,
          sku: row.productCode,
          barcode: product?.barcode || '',
          categoryName: product?.categoryName || 'Chung',
          branchId: branch.id,
          branchName: branch.name,
          supplierId: supplier.id,
          supplierName: supplier.name,
          mfgDate: nowIso.slice(0, 10),
          manufacturingDate: nowIso.slice(0, 10),
          expiryDate: exExpiry,
          daysRemaining: calcDaysLeft(exExpiry, 150),
          quantity: row.exchangeReceivedQty,
          initialQuantity: row.exchangeReceivedQty,
          remainingQuantity: row.exchangeReceivedQty,
          qtyReserved: 0,
          qtyQuarantined: 0,
          unitName: row.baseUnit,
          stockUnit: row.baseUnit,
          purchaseToStockRate: 1,
          costPrice: row.agreedUnitPrice,
          zoneArea: 'Ambient (Kệ thường)',
          shelfLocation: 'Kệ chính',
          originalGrnNo: `GRN-EX-${dateTag}-${row.rowNumber}`,
          status: toBatchStatus(calcDaysLeft(exExpiry, 150)),
        });
        adjustStoreProductStock(branch.id, row.productId, row.exchangeReceivedQty);
      }
    }
  }

  const paymentMethod = String(body?.paymentMethod || 'AP');
  const netPayable = preview.summary.netPayableAmount;
  const settledAmount =
    paymentMethod === 'AP'
      ? Number(body?.paidAmount ?? 0)
      : Number(body?.paidAmount ?? Math.max(0, netPayable));
  const supplierDebtAfter = Math.max(
    0,
    Number(supplier.currentDebt ?? 0) + netPayable - settledAmount
  );

  update('suppliers', supplier.id, { currentDebt: supplierDebtAfter });

  const visitId = `sv-${Date.now()}`;
  const result = {
    goodsReceiptId: hasRestock ? `grn-${visitId}` : null,
    goodsReceiptCode: hasRestock ? `GRN-SV-${dateTag}-01` : null,
    supplierReturnId: hasReturn ? `sr-${visitId}` : null,
    supplierReturnCode: hasReturn ? `SR-SV-${dateTag}-01` : null,
    totalRestockAmount: preview.summary.totalRestockAmount,
    totalExchangeAdjustment: preview.summary.totalExchangeAdjustment,
    netPayableAmount: netPayable,
    paymentMethod,
    supplierDebtAfter,
    settledAmount,
  };

  insert('supplierVisits', {
    id: visitId,
    supplierId: supplier.id,
    branchId: branch.id,
    ...result,
  });
  saveDb();

  return ok(result, 'Xác nhận giao dịch Sales NCC thành công.');
});

// ============================================================================
// 5. inventoryApi.ts (/inventory, /inventory/:productId/batches)
// ============================================================================

register('GET', '/inventory/:productId/batches', (ctx) => {
  const productId = ctx.params.productId;
  const branchId = getQueryParam(ctx, 'branchId');

  const batches = getAllBatchRecords()
    .map((r) => normalizeBatchDto(r.raw))
    .filter((b) => b.productId === productId && (!branchId || b.branchId === branchId))
    .sort((a, b) => a.daysLeft - b.daysLeft)
    .map((b) => ({
      batchId: b.id,
      id: b.id,
      batchCode: b.batchCode,
      mfgDate: b.mfgDate || null,
      expiryDate: b.expiryDate || null,
      daysLeft: b.daysLeft,
      availableQty: b.qtyAvailable,
      status: b.status,
    }));

  return ok(batches);
});

register('GET', '/inventory', (ctx) => {
  ensureProductionDemoData();
  const skus = getQueryArray(ctx, 'skus');
  const names = getQueryArray(ctx, 'names');
  const branchCodes = getQueryArray(ctx, 'branchCodes');
  const branchNames = getQueryArray(ctx, 'branchNames');
  const branchId = getQueryParam(ctx, 'branchId', 'BranchId');
  const keyword = getQueryParam(ctx, 'Keyword', 'keyword', 'search');
  const category = getQueryParam(ctx, 'category');
  const locationShelf = getQueryParam(ctx, 'locationShelf');
  const statusFilter = getQueryParam(ctx, 'status');
  const pageIndex = getQueryNumber(ctx, 1, 'pageIndex', 'PageIndex');
  const pageSize = getQueryNumber(ctx, 10, 'pageSize', 'PageSize');

  const products = list<any>('products').filter((p) => !p.isDeleted);
  const branches = list<any>('branches');
  const storeProducts = list<any>('storeProducts');
  const allBatches = getAllBatchRecords().map((r) => normalizeBatchDto(r.raw));

  const groupMap = new Map<string, any>();

  // Seed groups from storeProducts
  for (const sp of storeProducts) {
    const key = `${sp.productId}::${sp.branchId}`;
    const product = products.find((p) => p.id === sp.productId);
    const branch = branches.find((b) => b.id === sp.branchId);
    if (!product || !branch) continue;

    groupMap.set(key, {
      productId: product.id,
      sku: product.productCode || product.sku || '',
      barcode: product.barcode || '',
      productName: product.name,
      categoryName: product.categoryName || 'Chung',
      category: product.categoryName || 'Chung',
      branchId: branch.id,
      branchName: branch.name,
      branchCode: branch.code || '',
      locationShelf: sp.shelfLocation || '—',
      unit: product.baseUnit || 'Cái',
      minStock: Number(sp.minStockLevel ?? product.minStock ?? 15),
      avgCost: Number(sp.averageCost ?? sp.costPrice ?? product.costPrice ?? 0),
      nearExpiryThreshold: Number(product.nearExpiryThresholdDays ?? 30),
      fallbackStock: Number(sp.currentStock ?? 0),
      batches: [] as any[],
    });
  }

  // Merge batches into groups
  for (const b of allBatches) {
    const key = `${b.productId}::${b.branchId}`;
    if (!groupMap.has(key)) {
      const product = products.find((p) => p.id === b.productId);
      const branch = branches.find((br) => br.id === b.branchId);
      groupMap.set(key, {
        productId: b.productId,
        sku: b.sku,
        barcode: product?.barcode || '',
        productName: b.productName,
        categoryName: b.categoryName,
        category: b.categoryName,
        branchId: b.branchId,
        branchName: branch?.name || b.branchName,
        branchCode: branch?.code || '',
        locationShelf: b.shelfLocation || '—',
        unit: b.stockUnit || b.unit,
        minStock: Number(product?.minStock ?? 15),
        avgCost: Number(b.costPrice ?? product?.costPrice ?? 0),
        nearExpiryThreshold: Number(product?.nearExpiryThresholdDays ?? 30),
        fallbackStock: 0,
        batches: [] as any[],
      });
    }
    groupMap.get(key).batches.push(b);
  }

  const allItems = Array.from(groupMap.values()).map((g) => {
    const hasBatches = g.batches.length > 0;
    const physicalQty = hasBatches
      ? g.batches.reduce((s: number, b: any) => s + b.qtyCurrent, 0)
      : g.fallbackStock;
    const reservedQty = g.batches.reduce((s: number, b: any) => s + b.qtyReserved, 0);
    const quarantinedQty = g.batches.reduce((s: number, b: any) => s + b.qtyQuarantined, 0);
    const expiredQty = g.batches
      .filter((b: any) => b.daysLeft <= 0)
      .reduce((s: number, b: any) => s + b.qtyCurrent, 0);
    const availableQty = Math.max(0, physicalQty - reservedQty - quarantinedQty - expiredQty);
    const hasNearExpiry = g.batches.some(
      (b: any) => b.qtyCurrent > 0 && b.daysLeft > 0 && b.daysLeft <= g.nearExpiryThreshold
    );

    let status: 'LOW_STOCK' | 'OUT_OF_STOCK' | 'NEAR_EXPIRY' | 'OK' = 'OK';
    if (availableQty <= 0) status = 'OUT_OF_STOCK';
    else if (availableQty <= g.minStock) status = 'LOW_STOCK';
    else if (hasNearExpiry) status = 'NEAR_EXPIRY';

    return {
      id: `${g.productId}-${g.branchId}`,
      productId: g.productId,
      sku: g.sku,
      barcode: g.barcode || '',
      productName: g.productName,
      categoryName: g.categoryName,
      category: g.category,
      branchId: g.branchId,
      branchName: g.branchName,
      branchCode: g.branchCode,
      locationShelf: g.locationShelf,
      unit: g.unit,
      physicalQty,
      reservedQty,
      quarantinedQty,
      availableQty,
      onOrderQty: 0,
      minStock: g.minStock,
      avgCost: g.avgCost,
      totalValue: Math.round(physicalQty * g.avgCost),
      status,
      batchCount: g.batches.filter((b: any) => b.qtyCurrent > 0).length,
      expiredQty,
      damagedQty: 0,
      pendingReturnQty: 0,
      hasNearExpiry,
      batches: g.batches.map((b: any) => ({
        batchId: b.id,
        batchCode: b.batchCode,
        mfgDate: b.mfgDate || null,
        expiryDate: b.expDate || null,
        daysLeft: b.daysLeft,
        quantityOnHand: b.qtyCurrent,
        reservedQty: b.qtyReserved,
        availableQty: Math.max(0, b.qtyCurrent - b.qtyReserved - b.qtyQuarantined),
        status: b.daysLeft <= 0 ? 'Expired' : b.daysLeft <= 7 ? 'Critical' : b.daysLeft <= 15 ? 'Warning' : 'Normal',
        fefoDiscountPercent: b.fefoDiscountPercent || 0,
        isFefoDiscountActive: Boolean(b.isFefoDiscountActive),
      })),
    };
  });

  // Apply non-status filters first for KPI calculation
  const preStatusFiltered = allItems.filter((item) => {
    if (branchId && branchId !== 'ALL' && item.branchId !== branchId) return false;
    if (keyword) {
      const kw = normText(keyword);
      const hit =
        normText(item.productName).includes(kw) ||
        normText(item.sku).includes(kw) ||
        normText(item.barcode).includes(kw);
      if (!hit) return false;
    }
    if (category && normText(item.categoryName) !== normText(category)) return false;
    if (locationShelf && !normText(item.locationShelf).includes(normText(locationShelf))) return false;
    if (!matchTokens(item.sku, skus)) return false;
    if (!matchTokens(item.productName, names)) return false;
    if (!matchTokens(item.branchCode, branchCodes)) return false;
    if (!matchTokens(item.branchName, branchNames)) return false;
    return true;
  });

  const kpiSummary = {
    totalSkus: new Set(preStatusFiltered.map((x) => x.productId)).size,
    totalValue: preStatusFiltered.reduce((s, x) => s + x.totalValue, 0),
    totalOnOrder: preStatusFiltered.reduce((s, x) => s + x.onOrderQty, 0),
    lowStockCount: preStatusFiltered.filter((x) => x.status === 'LOW_STOCK').length,
    outOfStockCount: preStatusFiltered.filter((x) => x.status === 'OUT_OF_STOCK').length,
    expiryWarningCount: preStatusFiltered.filter((x) => x.hasNearExpiry || x.expiredQty > 0).length,
  };

  const finalItems = statusFilter
    ? preStatusFiltered.filter((x) => x.status === statusFilter)
    : preStatusFiltered;

  const paged = paginate(finalItems, pageIndex, pageSize);

  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
    kpiSummary,
  });
});

// ============================================================================
// 6. batchApi.ts (/batches)
// ============================================================================

register('GET', '/batches', (ctx) => {
  const keyword = getQueryParam(ctx, 'Keyword', 'keyword');
  const status = getQueryParam(ctx, 'Status', 'status');
  const branchId = getQueryParam(ctx, 'BranchId', 'branchId');
  const pageIndex = getQueryNumber(ctx, 1, 'PageIndex', 'pageIndex');
  const pageSize = getQueryNumber(ctx, 20, 'PageSize', 'pageSize');

  const tokens = keyword ? keyword.split(/\s+/).map((t) => t.trim()).filter(Boolean) : [];

  const preStatus = getAllBatchRecords()
    .map((r) => normalizeBatchDto(r.raw))
    .filter((b) => {
      if (branchId && branchId !== 'ALL' && b.branchId !== branchId) return false;
      if (tokens.length > 0) {
        const haystack = normText(
          `${b.productName} ${b.sku} ${b.batchCode} ${b.supplierName} ${b.categoryName}`
        );
        const allMatch = tokens.every((tok) => haystack.includes(normText(tok)));
        if (!allMatch) return false;
      }
      return true;
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);

  const kpiSummary = {
    totalBatches: preStatus.length,
    expiredCount: preStatus.filter((b) => b.status === 'Expired').length,
    criticalCount: preStatus.filter((b) => b.status === 'Critical').length,
    warningCount: preStatus.filter((b) => b.status === 'Warning').length,
    normalCount: preStatus.filter((b) => b.status === 'Normal').length,
    expiredValue: preStatus
      .filter((b) => b.status === 'Expired')
      .reduce((sum, b) => sum + b.totalValuation, 0),
  };

  const filtered =
    status && status !== 'ALL' ? preStatus.filter((b) => b.status === status) : preStatus;
  const paged = paginate(filtered, pageIndex, pageSize);

  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
    kpiSummary,
  });
});

register('GET', '/batches/:id', ({ params }) => {
  const rec = findBatchRecord(params.id);
  if (!rec) {
    return fail(404, 'Không tìm thấy lô hàng.', 'NOT_FOUND');
  }
  return ok(normalizeBatchDto(rec.raw));
});

register('PATCH', '/batches/:id/fefo-discount', ({ params, body }) => {
  const rec = findBatchRecord(params.id);
  if (!rec) {
    return fail(404, 'Không tìm thấy lô hàng.', 'NOT_FOUND');
  }

  const discountPercent = Math.max(0, Math.min(99, Number(body?.discountPercent ?? 0)));
  const isActive = Boolean(body?.isActive) && discountPercent > 0;
  const startDaysBeforeExpiry = Number(body?.startDaysBeforeExpiry ?? 0);
  const startTime = String(body?.startTime || '00:00:00');

  let startAtUtc: string | null = null;
  let endAtUtc: string | null = null;
  let fefoDiscountStatus: 'None' | 'Scheduled' | 'Active' | 'Completed' = 'None';

  if (isActive) {
    const exp = rec.raw.expiryDate ? new Date(rec.raw.expiryDate) : new Date(Date.now() + 7 * 86400000);
    const start = new Date(exp.getTime() - startDaysBeforeExpiry * 86400000);
    const [hh, mm] = startTime.split(':').map(Number);
    if (Number.isFinite(hh) && Number.isFinite(mm)) {
      start.setHours(hh, mm, 0, 0);
    }
    startAtUtc = start.toISOString();
    endAtUtc = exp.toISOString();
    fefoDiscountStatus = start.getTime() > Date.now() ? 'Scheduled' : 'Active';
  }

  updateBatchRecord(params.id, {
    fefoDiscountPercent: discountPercent,
    isFefoDiscountActive: isActive,
    fefoDiscountStartAtUtc: startAtUtc,
    fefoDiscountEndAtUtc: endAtUtc,
    fefoDiscountStatus,
  });

  return ok({
    batchId: params.id,
    discountPercent,
    isActive,
    startAtUtc,
    endAtUtc,
    status: fefoDiscountStatus,
  });
});

// ============================================================================
// 7. repackApi.ts (/branch-stocks/:branchStockId/packages, /packages/*, /repack-orders)
// ============================================================================

register('GET', '/branch-stocks/:branchStockId/packages', ({ params }) => {
  const rec = findBatchRecord(params.branchStockId);
  if (!rec) {
    return fail(404, 'Không tìm thấy lô hàng.', 'NOT_FOUND');
  }
  const batch = normalizeBatchDto(rec.raw);
  const packages = list<any>('repackPackages')
    .filter((pkg) => pkg.branchStockId === batch.id)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const sp = list<any>('storeProducts').find(
    (x) => x.branchId === batch.branchId && x.productId === batch.productId
  );
  const product = find<any>('products', batch.productId);
  const suggestPricePerKg =
    Number(sp?.processedSellingPricePerKg || product?.processedSellingPricePerKg || rec.raw.suggestPricePerKg || 0) ||
    Math.round(batch.costPrice * 1.35);

  return ok({
    branchStockId: batch.id,
    productId: batch.productId,
    productName: batch.productName,
    batchCode: batch.batchCode,
    unit: batch.unit,
    isWeightProduct: batch.isWeightProduct,
    allowRepack: batch.allowRepack,
    quantityOnHand: batch.qtyCurrent,
    quantityReserved: batch.qtyReserved,
    quantityQuarantined: batch.qtyQuarantined,
    packagedQty: batch.packagedQty,
    packageCount: batch.packageCount,
    rawSellableQty: batch.rawSellableQty,
    expiryDate: batch.expiryDate || null,
    landedCostPerUnit: batch.costPrice,
    suggestPricePerKg,
    packages,
  });
});

register('GET', '/packages/search', (ctx) => {
  const branchId = getQueryParam(ctx, 'branchId');
  const q = normText(getQueryParam(ctx, 'q'));
  const limit = getQueryNumber(ctx, 20, 'limit');

  const results = list<any>('repackPackages')
    .filter((pkg) => {
      if (pkg.status !== 'AVAILABLE') return false;
      if (branchId && pkg.branchId !== branchId) return false;
      const product = find<any>('products', pkg.productId);
      const batch = findBatchRecord(pkg.branchStockId)?.raw;
      if (!q) return true;
      return (
        normText(pkg.internalCode).includes(q) ||
        normText(pkg.barcode).includes(q) ||
        normText(pkg.name).includes(q) ||
        normText(product?.name).includes(q) ||
        normText(batch?.batchCode).includes(q)
      );
    })
    .slice(0, limit)
    .map((pkg) => {
      const product = find<any>('products', pkg.productId);
      const batch = findBatchRecord(pkg.branchStockId)?.raw;
      return {
        package: pkg,
        productName: product?.name || pkg.name || 'Sản phẩm',
        batchCode: batch?.batchCode || '—',
        batchExpiryDate: batch?.expiryDate || pkg.expiryDate || null,
      };
    });

  return ok(results);
});

register('POST', '/repack-orders', ({ body }) => {
  const branchStockId = String(body?.branchStockId || '');
  const rec = findBatchRecord(branchStockId);
  if (!rec) {
    return fail(404, 'Không tìm thấy lô hàng cần đóng khay.', 'NOT_FOUND');
  }

  const batch = normalizeBatchDto(rec.raw);
  const inputWeight = Number(body?.inputWeight ?? 0);
  const wasteWeight = Math.max(0, Number(body?.wasteWeight ?? 0));
  const pkgLines: any[] = Array.isArray(body?.packages) ? body.packages : [];

  if (inputWeight <= 0 || pkgLines.length === 0) {
    return fail(400, 'Khối lượng đầu vào và danh sách khay không hợp lệ.', 'VALIDATION_ERROR');
  }
  if (inputWeight > batch.rawSellableQty + 0.0001) {
    return fail(400, 'Khối lượng đầu vào vượt quá lượng hàng xá khả dụng.', 'INSUFFICIENT_STOCK');
  }

  const orderId = `repack-order-${Date.now()}`;
  const todayTag = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const orderCount = list<any>('repackOrders').length + 1;
  const orderCode = `RP-${todayTag}-${String(orderCount).padStart(3, '0')}`;
  const nowIso = new Date().toISOString();

  const existingPkgCount = list<any>('repackPackages').length;
  const createdPackages = pkgLines.map((line, idx) => {
    const seq = existingPkgCount + idx + 1;
    const pkg = {
      id: `pkg-${Date.now()}-${idx}`,
      branchStockId: batch.id,
      productId: batch.productId,
      branchId: batch.branchId,
      internalCode: `KHAY-${todayTag.slice(4)}-${String(seq).padStart(3, '0')}`,
      name: line.name || `${batch.productName} ${line.netWeight} kg`,
      barcode: line.barcode || `2000${String(Date.now()).slice(-6)}${String(seq).padStart(3, '0')}`,
      netWeight: Number(line.netWeight),
      sellingPrice: Number(line.sellingPrice),
      manufactureDate: line.manufactureDate || nowIso.slice(0, 10),
      expiryDate: line.expiryDate || batch.expiryDate || null,
      repackType: body?.repackType || 'PORTIONING',
      status: 'AVAILABLE',
      repackOrderId: orderId,
      repackOrderCode: orderCode,
      soldAt: null,
      createdAt: nowIso,
    };
    insert('repackPackages', pkg);
    return pkg;
  });

  if (wasteWeight > 0) {
    const nextQty = Math.max(0, batch.qtyCurrent - wasteWeight);
    updateBatchRecord(batch.id, {
      qtyCurrent: nextQty,
      remainingQuantity: nextQty,
      quantity: nextQty,
    });
    adjustStoreProductStock(batch.branchId, batch.productId, -wasteWeight);
  }

  const order = insert<any>('repackOrders', {
    id: orderId,
    code: orderCode,
    branchStockId: batch.id,
    repackType: body?.repackType || 'PORTIONING',
    inputWeight,
    wasteWeight,
    wasteCostAmount: Math.round(wasteWeight * batch.costPrice),
    completedAt: nowIso,
    packages: createdPackages,
  });

  return ok(order, 'Đóng khay thành công.');
});

register('PATCH', '/packages/:id/price', ({ params, body }) => {
  const pkg = find<any>('repackPackages', params.id);
  if (!pkg) return fail(404, 'Không tìm thấy khay.', 'NOT_FOUND');
  const sellingPrice = Number(body?.sellingPrice ?? 0);
  if (!(sellingPrice > 0)) {
    return fail(400, 'Giá bán phải lớn hơn 0.', 'VALIDATION_ERROR');
  }
  const updated = update('repackPackages', params.id, { sellingPrice });
  return ok(updated, 'Cập nhật giá khay thành công.');
});

register('POST', '/packages/:id/quarantine', ({ params }) => {
  const pkg = find<any>('repackPackages', params.id);
  if (!pkg) return fail(404, 'Không tìm thấy khay.', 'NOT_FOUND');
  const updated = update('repackPackages', params.id, { status: 'QUARANTINED' });
  return ok(updated, 'Đã đưa khay vào cách ly.');
});

register('POST', '/packages/:id/release', ({ params }) => {
  const pkg = find<any>('repackPackages', params.id);
  if (!pkg) return fail(404, 'Không tìm thấy khay.', 'NOT_FOUND');
  const updated = update('repackPackages', params.id, { status: 'AVAILABLE' });
  return ok(updated, 'Đã bỏ cách ly khay.');
});

register('POST', '/packages/:id/void', ({ params, body }) => {
  const pkg = find<any>('repackPackages', params.id);
  if (!pkg) return fail(404, 'Không tìm thấy khay.', 'NOT_FOUND');
  const mode = body?.mode || 'UNPACK_TO_RAW';
  const updated = update('repackPackages', params.id, {
    status: 'VOID',
    voidReason: body?.reason || null,
  });

  if (mode === 'WRITE_OFF') {
    const rec = findBatchRecord(pkg.branchStockId);
    if (rec) {
      const prevQty = Number(
        rec.raw.qtyCurrent ?? rec.raw.remainingQuantity ?? rec.raw.quantity ?? 0
      );
      const nextQty = Math.max(0, prevQty - Number(pkg.netWeight || 0));
      updateBatchRecord(rec.raw.id, {
        qtyCurrent: nextQty,
        remainingQuantity: nextQty,
        quantity: nextQty,
      });
      adjustStoreProductStock(pkg.branchId, pkg.productId, -Number(pkg.netWeight || 0));
    }
  }

  return ok(updated, 'Đã hủy khay.');
});

// ============================================================================
// 8. stocktakeApi.ts (/stocktakes)
// ============================================================================

function buildStocktakeLineRecord(input: any, index: number, existingLine?: any) {
  const batchRec = input.branchStockId ? findBatchRecord(input.branchStockId) : undefined;
  const batch = batchRec ? normalizeBatchDto(batchRec.raw) : undefined;
  const product = find<any>('products', input.productId || batch?.productId);

  const goodQty = Number(input.goodQty ?? 0);
  const defectiveQty = Number(input.defectiveQty ?? 0);
  const damagedQty = Number(input.damagedQty ?? 0);
  const nearExpiryQty = Number(input.nearExpiryQty ?? 0);
  const expiredQty = Number(input.expiredQty ?? 0);
  const actualQty = goodQty + defectiveQty + damagedQty + nearExpiryQty + expiredQty;
  const systemQty =
    existingLine?.systemQty !== undefined
      ? Number(existingLine.systemQty)
      : batch
        ? batch.qtyCurrent
        : actualQty;
  const varianceQty = actualQty - systemQty;

  const damagedAction =
    input.damagedAction ?? existingLine?.damagedAction ?? (damagedQty > 0 ? 'WRITE_OFF' : null);
  const expiredAction =
    input.expiredAction ?? existingLine?.expiredAction ?? (expiredQty > 0 ? 'WRITE_OFF' : null);
  const nearExpiryAction = input.nearExpiryAction ?? existingLine?.nearExpiryAction ?? null;

  const eligibleReturnQty =
    defectiveQty +
    (nearExpiryAction === 'NEAR_EXPIRY_RETURN' || nearExpiryAction === 'RETURN_SUPPLIER'
      ? nearExpiryQty
      : 0) +
    (damagedAction === 'RETURN_SUPPLIER' ? damagedQty : 0) +
    (expiredAction === 'RETURN_SUPPLIER' ? expiredQty : 0);

  return {
    id: input.id || existingLine?.id || `stkl-${Date.now()}-${index}`,
    branchStockId: input.branchStockId ?? existingLine?.branchStockId ?? null,
    productId: input.productId || batch?.productId || existingLine?.productId || '',
    sku: batch?.sku || product?.productCode || product?.sku || existingLine?.sku || '',
    productName: batch?.productName || product?.name || existingLine?.productName || '',
    unit: batch?.stockUnit || product?.baseUnit || existingLine?.unit || 'Cái',
    batchCode: batch?.batchCode ?? existingLine?.batchCode ?? null,
    expiryDate: batch?.expiryDate || existingLine?.expiryDate || null,
    shelfLocation: batch?.shelfLocation || existingLine?.shelfLocation || null,
    supplierId: batch?.supplierId ?? existingLine?.supplierId ?? null,
    supplierName: batch?.supplierName ?? existingLine?.supplierName ?? null,
    originalGrnId: batch?.originalGrnId ?? existingLine?.originalGrnId ?? null,
    originalGrnCode: batch?.originalGrnNo ?? existingLine?.originalGrnCode ?? null,
    originalGrnLineId: existingLine?.originalGrnLineId ?? null,
    unitCost: batch?.costPrice ?? Number(product?.costPrice ?? existingLine?.unitCost ?? 0),
    systemQty,
    goodQty,
    defectiveQty,
    damagedQty,
    nearExpiryQty,
    expiredQty,
    actualQty,
    varianceQty,
    defectiveReasonCode: input.defectiveReasonCode ?? null,
    defectiveReasonDetail: input.defectiveReasonDetail ?? existingLine?.defectiveReasonDetail ?? null,
    nearExpiryAction,
    damagedAction,
    expiredAction,
    discountPercent: existingLine?.discountPercent ?? null,
    returnedQty: Number(existingLine?.returnedQty ?? 0),
    eligibleReturnQty,
    evidenceUrl: input.evidenceUrl ?? null,
    note: input.note ?? null,
  };
}

function recomputeStocktakeSummary(stk: any) {
  const lines: any[] = stk.lines || [];
  const anomalyLines = lines.filter(
    (l) =>
      l.defectiveQty > 0 ||
      l.damagedQty > 0 ||
      l.nearExpiryQty > 0 ||
      l.expiredQty > 0 ||
      l.varianceQty !== 0
  ).length;
  const returnEligibleLines = lines.filter(
    (l) => Math.max(0, Number(l.eligibleReturnQty || 0) - Number(l.returnedQty || 0)) > 0
  ).length;

  return {
    ...stk,
    totalLines: lines.length,
    lineCount: lines.length,
    anomalyLines,
    abnormalLineCount: anomalyLines,
    returnEligibleLines,
    totalDefectiveQty: lines.reduce((s, l) => s + Number(l.defectiveQty || 0), 0),
    totalDamagedAndExpiredQty: lines.reduce(
      (s, l) => s + Number(l.damagedQty || 0) + Number(l.expiredQty || 0),
      0
    ),
    totalVarianceQty: lines.reduce((s, l) => s + Number(l.varianceQty || 0), 0),
  };
}

register('GET', '/stocktakes', (ctx) => {
  const keyword = normText(getQueryParam(ctx, 'keyword'));
  const branchId = getQueryParam(ctx, 'branchId');
  const status = getQueryParam(ctx, 'status');
  const pageIndex = getQueryNumber(ctx, 1, 'pageIndex', 'PageIndex');
  const pageSize = getQueryNumber(ctx, 20, 'pageSize', 'PageSize');

  const rows = list<any>('stocktakes')
    .map(recomputeStocktakeSummary)
    .filter((s) => {
      if (branchId && branchId !== 'ALL' && s.branchId !== branchId) return false;
      if (status && s.status !== status) return false;
      if (keyword) {
        const hit =
          normText(s.code).includes(keyword) ||
          normText(s.createdByName).includes(keyword) ||
          normText(s.branchName).includes(keyword) ||
          normText(s.scopeReference).includes(keyword);
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const paged = paginate(rows, pageIndex, pageSize);
  return ok({
    items: paged.items,
    totalCount: paged.totalItems,
    totalItems: paged.totalItems,
    page: paged.page,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
  });
});

register('GET', '/stocktakes/:id', ({ params }) => {
  const stk = find<any>('stocktakes', params.id);
  if (!stk) {
    return fail(404, 'Không tìm thấy phiếu kiểm kê.', 'NOT_FOUND');
  }
  return ok(recomputeStocktakeSummary(stk));
});

register('POST', '/stocktakes', ({ body }) => {
  const branch = resolveBranch(body?.branchId);
  if (!branch) {
    return fail(400, 'Chi nhánh không hợp lệ.', 'VALIDATION_ERROR');
  }
  const rawLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const lines = rawLines.map((l, idx) => buildStocktakeLineRecord(l, idx));
  const nowIso = new Date().toISOString();
  const todayTag = nowIso.slice(0, 10).replace(/-/g, '');
  const seq = list<any>('stocktakes').length + 1;
  const code = `KK-${todayTag}-${String(seq).padStart(3, '0')}`;
  const autoSubmit = Boolean(body?.autoSubmit);

  const created = insert<any>(
    'stocktakes',
    recomputeStocktakeSummary({
      id: `stk-${Date.now()}`,
      code,
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      scope: body?.scope || 'LOT',
      scopeType: body?.scope === 'ALL' ? 'FULL_BRANCH' : body?.scope === 'CATEGORY' ? 'BY_CATEGORY' : 'SELECTED_ITEMS',
      scopeReference: body?.scopeReference || null,
      status: autoSubmit ? 'PENDING_APPROVAL' : 'DRAFT',
      createdByName: body?.createdByName || 'Nhân viên kiểm kê',
      startedAt: nowIso,
      createdAt: nowIso,
      submittedAt: autoSubmit ? nowIso : null,
      reviewedByName: null,
      approvedByName: null,
      reviewedAt: null,
      approvedAt: null,
      note: body?.note ?? null,
      reviewNote: null,
      rejectionReason: null,
      lines,
    })
  );

  return ok(created, 'Tạo phiếu kiểm kê thành công.');
});

register('PUT', '/stocktakes/:id', ({ params, body }) => {
  const existing = find<any>('stocktakes', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy phiếu kiểm kê.', 'NOT_FOUND');
  }
  const rawLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const lines = rawLines.map((l, idx) => {
    const prev = (existing.lines || []).find(
      (x: any) =>
        (l.branchStockId && x.branchStockId === l.branchStockId) ||
        (l.productId && x.productId === l.productId)
    );
    return buildStocktakeLineRecord(l, idx, prev);
  });

  const autoSubmit = Boolean(body?.autoSubmit);
  const nextStatus = autoSubmit ? 'PENDING_APPROVAL' : existing.status;
  const nowIso = new Date().toISOString();

  const updated = update<any>(
    'stocktakes',
    params.id,
    recomputeStocktakeSummary({
      ...existing,
      note: body?.note !== undefined ? body.note : existing.note,
      status: nextStatus,
      submittedAt: autoSubmit ? nowIso : existing.submittedAt,
      lines,
    })
  );
  return ok(updated, 'Cập nhật phiếu kiểm kê thành công.');
});

register('POST', '/stocktakes/:id/submit', ({ params }) => {
  const existing = find<any>('stocktakes', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy phiếu kiểm kê.', 'NOT_FOUND');
  }
  const updated = update<any>('stocktakes', params.id, {
    status: 'PENDING_APPROVAL',
    submittedAt: new Date().toISOString(),
  });
  return ok(recomputeStocktakeSummary(updated), 'Đã gửi duyệt phiếu kiểm kê.');
});

register('POST', '/stocktakes/:id/review', ({ params, body }) => {
  const existing = find<any>('stocktakes', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy phiếu kiểm kê.', 'NOT_FOUND');
  }

  const decision = String(body?.decision || 'APPROVE');
  const nextStatus =
    decision === 'APPROVE'
      ? 'APPROVED'
      : decision === 'NEEDS_RECOUNT'
        ? 'NEEDS_RECOUNT'
        : 'REJECTED';

  const lineActionMap = new Map<string, any>();
  if (Array.isArray(body?.lineActions)) {
    body.lineActions.forEach((a: any) => {
      if (a.stocktakeLineId) lineActionMap.set(a.stocktakeLineId, a);
    });
  }

  const updatedLines = (existing.lines || []).map((l: any) => {
    const act = lineActionMap.get(l.id);
    const damagedAction = act?.damagedAction ?? l.damagedAction ?? null;
    const expiredAction = act?.expiredAction ?? l.expiredAction ?? null;
    const eligibleReturnQty =
      Number(l.defectiveQty || 0) +
      (l.nearExpiryAction === 'NEAR_EXPIRY_RETURN' || l.nearExpiryAction === 'RETURN_SUPPLIER'
        ? Number(l.nearExpiryQty || 0)
        : 0) +
      (damagedAction === 'RETURN_SUPPLIER' ? Number(l.damagedQty || 0) : 0) +
      (expiredAction === 'RETURN_SUPPLIER' ? Number(l.expiredQty || 0) : 0);

    return {
      ...l,
      damagedAction,
      expiredAction,
      eligibleReturnQty,
    };
  });

  if (nextStatus === 'APPROVED') {
    for (const l of updatedLines) {
      if (!l.branchStockId) continue;
      const writeOffQty =
        (l.damagedAction === 'WRITE_OFF' ? Number(l.damagedQty || 0) : 0) +
        (l.expiredAction === 'WRITE_OFF' ? Number(l.expiredQty || 0) : 0);
      const delta = Number(l.varianceQty || 0) - writeOffQty;
      if (delta !== 0) {
        const batchRec = findBatchRecord(l.branchStockId);
        if (batchRec) {
          const prevQty = Number(
            batchRec.raw.qtyCurrent ?? batchRec.raw.remainingQuantity ?? batchRec.raw.quantity ?? 0
          );
          const nextQty = Math.max(0, prevQty + delta);
          updateBatchRecord(l.branchStockId, {
            qtyCurrent: nextQty,
            remainingQuantity: nextQty,
            quantity: nextQty,
          });
        }
        adjustStoreProductStock(existing.branchId, l.productId, delta);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const reviewer = String(body?.reviewedByName || '').trim() || 'Trần Minh Chủ Tiệm';

  const updated = update<any>(
    'stocktakes',
    params.id,
    recomputeStocktakeSummary({
      ...existing,
      status: nextStatus,
      reviewedByName: reviewer,
      approvedByName: reviewer,
      reviewedAt: nowIso,
      approvedAt: nowIso,
      reviewNote: body?.reviewNote ?? null,
      rejectionReason: body?.reviewNote ?? null,
      lines: updatedLines,
    })
  );

  saveDb();
  return ok(updated, 'Đã xử lý duyệt phiếu kiểm kê.');
});

register('POST', '/stocktakes/:id/create-return', ({ params, body }) => {
  const existing = find<any>('stocktakes', params.id);
  if (!existing) {
    return fail(404, 'Không tìm thấy phiếu kiểm kê.', 'NOT_FOUND');
  }

  const reqLines: any[] = Array.isArray(body?.lines) ? body.lines : [];
  const nextLines = (existing.lines || []).map((l: any) => {
    const match = reqLines.find((r) => r.stocktakeLineId === l.id);
    if (!match) return l;
    const reqQty = Math.max(0, Number(match.requestedQty || 0));
    const maxAllowed = Math.max(0, Number(l.eligibleReturnQty || 0) - Number(l.returnedQty || 0));
    const applied = Math.min(reqQty, maxAllowed);
    return {
      ...l,
      returnedQty: Number(l.returnedQty || 0) + applied,
    };
  });

  update<any>(
    'stocktakes',
    params.id,
    recomputeStocktakeSummary({
      ...existing,
      lines: nextLines,
    })
  );

  const createdReturnId = `sr-stk-${Date.now()}`;
  return ok([{ id: createdReturnId }], 'Đã tạo phiếu trả hàng NCC từ phiếu kiểm kê.');
});

// ============================================================================
// 9. productionApi.ts (/productions — Sản xuất: +tồn thành phẩm, -tồn nguyên liệu)
// ============================================================================

function ensureProductionDemoData() {
  const products = list<any>('products');
  if (products.some((p) => p.id === 'prod-sx-duahau-khay')) {
    return;
  }

  const branches = list<any>('branches');
  const q1 = branches.find((b) => b.code === 'CN-Q1') || branches[0];
  const q7 = branches.find((b) => b.code === 'CN-Q7') || branches[1];
  const wh = branches.find((b) => b.code === 'KHO-TT') || branches[2];
  const catFresh =
    list<any>('categories').find((c) => c.code === 'ĐONGLANH') ||
    list<any>('categories')[0];
  const catId = catFresh?.id || 'c1000000-0000-4000-8000-000000000008';
  const catName = catFresh?.name || 'Thực phẩm mát & Đông lạnh';
  const nowIso = new Date().toISOString();

  const seedDefs: Array<{
    id: string;
    code: string;
    name: string;
    unit: string;
    cost: number;
    sell: number;
    isRawMaterial: boolean;
    sellRawByWeight: boolean;
    productType: string;
    stockByBranch: Record<string, number>;
    comboComponents?: any[];
  }> = [
    {
      id: 'prod-nl-khay-vua',
      code: 'NL-KHAY-VUA',
      name: 'Khay Xốp cỡ vừa',
      unit: 'cái',
      cost: 1000,
      sell: 2000,
      isRawMaterial: true,
      sellRawByWeight: false,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 50 } : {}),
        ...(q7 ? { [q7.id]: 40 } : {}),
        ...(wh ? { [wh.id]: 200 } : {}),
      },
    },
    {
      id: 'prod-nl-dua-hau',
      code: 'NL-DUA-HAU',
      name: 'Dưa hấu táo mini Hàn Quốc',
      unit: 'kg',
      cost: 32000,
      sell: 45000,
      isRawMaterial: true,
      sellRawByWeight: true,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 7.5 } : {}),
        ...(q7 ? { [q7.id]: 12 } : {}),
        ...(wh ? { [wh.id]: 40 } : {}),
      },
    },
    {
      id: 'prod-nl-thit-heo',
      code: 'NL-THIT-HEO',
      name: 'Thịt heo xay tươi',
      unit: 'kg',
      cost: 120000,
      sell: 145000,
      isRawMaterial: true,
      sellRawByWeight: true,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 15 } : {}),
        ...(q7 ? { [q7.id]: 8 } : {}),
        ...(wh ? { [wh.id]: 30 } : {}),
      },
    },
    {
      id: 'prod-nl-gia-vi',
      code: 'NL-GIA-VI',
      name: 'Gói gia vị ướp thịt 50g',
      unit: 'gói',
      cost: 8000,
      sell: 12000,
      isRawMaterial: true,
      sellRawByWeight: false,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 40 } : {}),
        ...(q7 ? { [q7.id]: 25 } : {}),
        ...(wh ? { [wh.id]: 100 } : {}),
      },
    },
    {
      id: 'prod-nl-mang-boc',
      code: 'NL-MANG-BOC',
      name: 'Màng bọc thực phẩm cắt sẵn',
      unit: 'tờ',
      cost: 500,
      sell: 1000,
      isRawMaterial: true,
      sellRawByWeight: false,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 0 } : {}),
        ...(q7 ? { [q7.id]: 100 } : {}),
        ...(wh ? { [wh.id]: 500 } : {}),
      },
    },
    {
      id: 'prod-nl-xoai-cat',
      code: 'NL-XOAI-CAT',
      name: 'Xoài cát Hòa Lộc nguyên trái',
      unit: 'kg',
      cost: 45000,
      sell: 65000,
      isRawMaterial: true,
      sellRawByWeight: true,
      productType: 'STANDARD',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 10 } : {}),
        ...(q7 ? { [q7.id]: 6 } : {}),
        ...(wh ? { [wh.id]: 25 } : {}),
      },
    },
    {
      id: 'prod-sx-duahau-khay',
      code: 'SX-DUAHAU-KHAY',
      name: 'Dưa hấu gọt sẵn đóng khay 300g',
      unit: 'Khay',
      cost: 10600,
      sell: 25000,
      isRawMaterial: false,
      sellRawByWeight: false,
      productType: 'MANUFACTURED',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 5 } : {}),
        ...(q7 ? { [q7.id]: 4 } : {}),
      },
      comboComponents: [
        {
          id: 'bom-dh-1',
          productId: 'prod-nl-khay-vua',
          productCode: 'NL-KHAY-VUA',
          productName: 'Khay Xốp cỡ vừa',
          quantity: 1,
          costPrice: 1000,
          sellingPrice: 2000,
        },
        {
          id: 'bom-dh-2',
          productId: 'prod-nl-dua-hau',
          productCode: 'NL-DUA-HAU',
          productName: 'Dưa hấu táo mini Hàn Quốc',
          quantity: 0.3,
          costPrice: 32000,
          sellingPrice: 45000,
        },
      ],
    },
    {
      id: 'prod-sx-thit-uop',
      code: 'SX-THIT-UOP',
      name: 'Thịt heo ướp gia vị khay 500g',
      unit: 'Khay',
      cost: 69000,
      sell: 89000,
      isRawMaterial: false,
      sellRawByWeight: false,
      productType: 'MANUFACTURED',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 8 } : {}),
        ...(q7 ? { [q7.id]: 3 } : {}),
      },
      comboComponents: [
        {
          id: 'bom-tu-1',
          productId: 'prod-nl-khay-vua',
          productCode: 'NL-KHAY-VUA',
          productName: 'Khay Xốp cỡ vừa',
          quantity: 1,
          costPrice: 1000,
          sellingPrice: 2000,
        },
        {
          id: 'bom-tu-2',
          productId: 'prod-nl-thit-heo',
          productCode: 'NL-THIT-HEO',
          productName: 'Thịt heo xay tươi',
          quantity: 0.5,
          costPrice: 120000,
          sellingPrice: 145000,
        },
        {
          id: 'bom-tu-3',
          productId: 'prod-nl-gia-vi',
          productCode: 'NL-GIA-VI',
          productName: 'Gói gia vị ướp thịt 50g',
          quantity: 1,
          costPrice: 8000,
          sellingPrice: 12000,
        },
      ],
    },
    {
      id: 'prod-sx-xoai-khay',
      code: 'SX-XOAI-KHAY',
      name: 'Xoài cát gọt sẵn bọc màng 400g',
      unit: 'Khay',
      cost: 19500,
      sell: 39000,
      isRawMaterial: false,
      sellRawByWeight: false,
      productType: 'MANUFACTURED',
      stockByBranch: {
        ...(q1 ? { [q1.id]: 0 } : {}),
        ...(q7 ? { [q7.id]: 2 } : {}),
      },
      comboComponents: [
        {
          id: 'bom-xk-1',
          productId: 'prod-nl-khay-vua',
          productCode: 'NL-KHAY-VUA',
          productName: 'Khay Xốp cỡ vừa',
          quantity: 1,
          costPrice: 1000,
          sellingPrice: 2000,
        },
        {
          id: 'bom-xk-2',
          productId: 'prod-nl-xoai-cat',
          productCode: 'NL-XOAI-CAT',
          productName: 'Xoài cát Hòa Lộc nguyên trái',
          quantity: 0.4,
          costPrice: 45000,
          sellingPrice: 65000,
        },
        {
          id: 'bom-xk-3',
          productId: 'prod-nl-mang-boc',
          productCode: 'NL-MANG-BOC',
          productName: 'Màng bọc thực phẩm cắt sẵn',
          quantity: 1,
          costPrice: 500,
          sellingPrice: 1000,
        },
      ],
    },
  ];

  const existingIds = new Set(products.map((p) => p.id));
  const storeProducts = list<any>('storeProducts');
  const existingSpKeys = new Set(storeProducts.map((sp) => `${sp.branchId}::${sp.productId}`));

  for (const def of seedDefs) {
    if (!existingIds.has(def.id)) {
      insert<any>('products', {
        id: def.id,
        productId: def.id,
        productCode: def.code,
        sku: def.code,
        barcode: `893990${def.code.replace(/[^A-Z0-9]/g, '').slice(-6)}`,
        name: def.name,
        categoryId: catId,
        categoryName: catName,
        baseUnit: def.unit,
        unitName: def.unit,
        sellingPrice: def.sell,
        retailPrice: def.sell,
        basePrice: def.sell,
        price: def.sell,
        costPrice: def.cost,
        importPrice: def.cost,
        minStock: 5,
        minStockThreshold: 5,
        maxStock: 500,
        vatRate: 5,
        taxCategory: 'STANDARD',
        eligibleForVatReduction: false,
        status: 'Active',
        isActive: true,
        isSelling: true,
        imageUrl: null,
        imageUrls: [],
        description: def.isRawMaterial
          ? 'Hàng nguyên liệu dùng cho sản xuất / chế biến.'
          : 'Sản phẩm tự sản xuất từ nguyên liệu tại cửa hàng.',
        internalNote: null,
        hasBatches: false,
        nearExpiryThresholdDays: 30,
        allowRepack: false,
        isRawMaterial: def.isRawMaterial,
        sellRawByWeight: def.sellRawByWeight,
        productType: def.productType,
        comboComponents: def.comboComponents || [],
        processedSellingPricePerKg: null,
        isFavorite: false,
        isBaseUnitPurchaseUnit: true,
        purchaseUnit: def.unit,
        units: [],
        createdAt: nowIso,
      });

      insert<any>('productUnits', {
        id: `pu-${def.id}-base`,
        productId: def.id,
        unitName: def.unit,
        conversionRate: 1,
        price: def.sell,
        barcode: null,
        isBaseUnit: true,
        isPurchaseUnit: true,
        createdAt: nowIso,
        updatedAt: null,
      });
    }

    for (const [bId, stock] of Object.entries(def.stockByBranch)) {
      const spKey = `${bId}::${def.id}`;
      if (existingSpKeys.has(spKey)) continue;
      const br = branches.find((b) => b.id === bId);
      insert<any>('storeProducts', {
        id: `sp-seed-${bId.slice(-4)}-${def.id}`,
        branchId: bId,
        branchCode: br?.code || '',
        branchName: br?.name || 'Chi nhánh',
        productId: def.id,
        sku: def.code,
        barcode: '',
        name: def.name,
        category: catName,
        unit: def.unit,
        stockUnit: def.unit,
        purchaseToStockRate: 1,
        imageUrl: null,
        retailPrice: def.sell,
        costPrice: def.cost,
        averageCost: def.cost,
        currentStock: stock,
        minStockLevel: 5,
        status: 'Active',
        shelfLocation: def.isRawMaterial ? 'Kho nguyên liệu' : 'Quầy chế biến',
        assignedDate: nowIso.slice(0, 10),
        createdAt: nowIso,
      });
      existingSpKeys.add(spKey);
    }
  }

  // Seed 2 phiếu sản xuất mẫu nếu chưa có phiếu nào
  const existingOrders = list<any>('productionOrders');
  if (existingOrders.length === 0 && q1) {
    const yesterday = new Date(Date.now() - 86400000).toISOString();
    insert<any>('productionOrders', {
      id: 'prod-order-seed-001',
      code: 'SX-20261202-001',
      productId: 'prod-sx-duahau-khay',
      productCode: 'SX-DUAHAU-KHAY',
      productName: 'Dưa hấu gọt sẵn đóng khay 300g',
      baseUnit: 'Khay',
      branchId: q1.id,
      branchName: q1.name,
      quantity: 5,
      productStockBefore: 0,
      productStockAfter: 5,
      totalCost: 53000,
      note: 'Đợt gọt sáng trưng bày quầy mát',
      status: 'Completed',
      createdBy: 'Trần Minh Chủ Tiệm',
      createdAt: yesterday,
      components: [
        {
          productId: 'prod-nl-khay-vua',
          productCode: 'NL-KHAY-VUA',
          productName: 'Khay Xốp cỡ vừa',
          baseUnit: 'cái',
          perUnitQty: 1,
          requiredQty: 5,
          stockBefore: 55,
          stockAfter: 50,
          costPrice: 1000,
        },
        {
          productId: 'prod-nl-dua-hau',
          productCode: 'NL-DUA-HAU',
          productName: 'Dưa hấu táo mini Hàn Quốc',
          baseUnit: 'kg',
          perUnitQty: 0.3,
          requiredQty: 1.5,
          stockBefore: 9,
          stockAfter: 7.5,
          costPrice: 32000,
        },
      ],
    });

    insert<any>('productionOrders', {
      id: 'prod-order-seed-002',
      code: 'SX-20261203-002',
      productId: 'prod-sx-thit-uop',
      productCode: 'SX-THIT-UOP',
      productName: 'Thịt heo ướp gia vị khay 500g',
      baseUnit: 'Khay',
      branchId: q1.id,
      branchName: q1.name,
      quantity: 8,
      productStockBefore: 0,
      productStockAfter: 8,
      totalCost: 552000,
      note: 'Đóng khay bán buổi trưa',
      status: 'Completed',
      createdBy: 'Trần Minh Chủ Tiệm',
      createdAt: nowIso,
      components: [
        {
          productId: 'prod-nl-khay-vua',
          productCode: 'NL-KHAY-VUA',
          productName: 'Khay Xốp cỡ vừa',
          baseUnit: 'cái',
          perUnitQty: 1,
          requiredQty: 8,
          stockBefore: 58,
          stockAfter: 50,
          costPrice: 1000,
        },
        {
          productId: 'prod-nl-thit-heo',
          productCode: 'NL-THIT-HEO',
          productName: 'Thịt heo xay tươi',
          baseUnit: 'kg',
          perUnitQty: 0.5,
          requiredQty: 4,
          stockBefore: 19,
          stockAfter: 15,
          costPrice: 120000,
        },
        {
          productId: 'prod-nl-gia-vi',
          productCode: 'NL-GIA-VI',
          productName: 'Gói gia vị ướp thịt 50g',
          baseUnit: 'gói',
          perUnitQty: 1,
          requiredQty: 8,
          stockBefore: 48,
          stockAfter: 40,
          costPrice: 8000,
        },
      ],
    });
  }

  saveDb();
}

function getAvailableStockForBranchProduct(branchId: string, productId: string): number {
  const batches = getAllBatchRecords()
    .map((r) => normalizeBatchDto(r.raw))
    .filter((b) => b.branchId === branchId && b.productId === productId);

  if (batches.length > 0) {
    const physicalQty = batches.reduce((s, b) => s + b.qtyCurrent, 0);
    const reservedQty = batches.reduce((s, b) => s + b.qtyReserved, 0);
    const quarantinedQty = batches.reduce((s, b) => s + b.qtyQuarantined, 0);
    const expiredQty = batches
      .filter((b) => b.daysLeft <= 0)
      .reduce((s, b) => s + b.qtyCurrent, 0);
    return Math.max(0, Math.round((physicalQty - reservedQty - quarantinedQty - expiredQty) * 1000) / 1000);
  }

  const sp = list<any>('storeProducts').find(
    (x) => x.branchId === branchId && x.productId === productId
  );
  return Math.max(0, Number(sp?.currentStock ?? 0));
}

function deductBranchProductStock(branchId: string, productId: string, qtyToDeduct: number) {
  let remaining = qtyToDeduct;

  // 1. Trừ FEFO trên các lô khả dụng nếu sản phẩm đang có lô tại chi nhánh
  const branchBatches = getAllBatchRecords()
    .filter((r) => r.raw.branchId === branchId && r.raw.productId === productId)
    .map((r) => ({ ...r, dto: normalizeBatchDto(r.raw) }))
    .filter((r) => r.dto.qtyAvailable > 0 && r.dto.daysLeft > 0)
    .sort((a, b) => a.dto.daysLeft - b.dto.daysLeft);

  for (const b of branchBatches) {
    if (remaining <= 1e-9) break;
    const take = Math.min(b.dto.qtyAvailable, remaining);
    const nextQtyCurrent = Math.max(0, Math.round((b.dto.qtyCurrent - take) * 1000) / 1000);
    updateBatchRecord(b.raw.id, {
      qtyCurrent: nextQtyCurrent,
      quantityOnHand: nextQtyCurrent,
    });
    remaining = Math.max(0, Math.round((remaining - take) * 1000) / 1000);
  }

  // 2. Đồng bộ giảm currentStock trên storeProducts
  adjustStoreProductStock(branchId, productId, -qtyToDeduct);
}

function addProducedProductStock(branchId: string, product: any, qtyToAdd: number, unitCost: number) {
  const sps = list<any>('storeProducts');
  let sp = sps.find((x) => x.branchId === branchId && x.productId === product.id);
  const branch = find<any>('branches', branchId);

  if (sp) {
    sp.currentStock = Math.round((Number(sp.currentStock || 0) + qtyToAdd) * 1000) / 1000;
    if (unitCost > 0) {
      sp.costPrice = unitCost;
      sp.averageCost = unitCost;
    }
    sp.updatedAt = new Date().toISOString();
  } else {
    sp = insert<any>('storeProducts', {
      id: `sp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      branchId,
      branchCode: branch?.code || '',
      branchName: branch?.name || 'Chi nhánh',
      productId: product.id,
      sku: product.productCode || product.sku || '',
      barcode: product.barcode || '',
      name: product.name,
      category: product.categoryName || 'Khác',
      unit: product.baseUnit || 'Cái',
      stockUnit: product.baseUnit || 'Cái',
      purchaseToStockRate: 1,
      imageUrl: product.imageUrl ?? null,
      retailPrice: Number(product.sellingPrice ?? product.retailPrice ?? 0),
      costPrice: unitCost || Number(product.costPrice ?? 0),
      averageCost: unitCost || Number(product.costPrice ?? 0),
      currentStock: qtyToAdd,
      minStockLevel: Number(product.minStock ?? 5),
      status: 'Active',
      shelfLocation: 'Khu sản xuất',
      assignedDate: new Date().toISOString().slice(0, 10),
      createdAt: new Date().toISOString(),
    });
  }

  // Nếu sản phẩm đã có lô tại chi nhánh → tạo thêm lô sản xuất mới để GET /inventory phản ánh đúng +qtyToAdd
  const hasExistingBatches = getAllBatchRecords().some(
    (r) => r.raw.branchId === branchId && r.raw.productId === product.id
  );
  if (hasExistingBatches) {
    const today = new Date();
    const expiry = new Date(today.getTime() + 90 * 86400000);
    insert<any>('extraBatches', {
      id: `batch-prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      batchCode: `SX-${today.toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(Math.random() * 900) + 100)}`,
      productId: product.id,
      sku: product.productCode || product.sku || '',
      productName: product.name,
      categoryName: product.categoryName || 'Khác',
      branchId,
      branchName: branch?.name || 'Chi nhánh',
      mfgDate: today.toISOString().slice(0, 10),
      expiryDate: expiry.toISOString().slice(0, 10),
      qtyInitial: qtyToAdd,
      qtyCurrent: qtyToAdd,
      qtyReserved: 0,
      qtyQuarantined: 0,
      unit: product.baseUnit || 'Cái',
      stockUnit: product.baseUnit || 'Cái',
      costPrice: unitCost || Number(product.costPrice ?? 0),
      status: 'Normal',
      createdAt: today.toISOString(),
    });
  }
}

register('GET', '/productions', (ctx) => {
  ensureProductionDemoData();
  const pageIndex = getQueryNumber(ctx, 1, 'PageIndex', 'pageIndex');
  const pageSize = getQueryNumber(ctx, 20, 'PageSize', 'pageSize');
  const searchTerm = getQueryParam(ctx, 'SearchTerm', 'searchTerm');
  const branchId = getQueryParam(ctx, 'BranchId', 'branchId');

  const orders = [...list<any>('productionOrders')]
    .filter((o) => {
      if (branchId && branchId !== 'ALL' && o.branchId !== branchId) return false;
      if (searchTerm) {
        const kw = normText(searchTerm);
        const hit =
          normText(o.code).includes(kw) ||
          normText(o.productCode).includes(kw) ||
          normText(o.productName).includes(kw) ||
          normText(o.branchName).includes(kw);
        if (!hit) return false;
      }
      return true;
    })
    .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

  const paged = paginate(orders, pageIndex, pageSize);
  return ok({
    items: paged.items,
    pageIndex: paged.page,
    pageSize: paged.pageSize,
    totalCount: paged.totalItems,
    totalPages: Math.max(1, Math.ceil(paged.totalItems / paged.pageSize)),
    hasPreviousPage: paged.page > 1,
    hasNextPage: paged.page * paged.pageSize < paged.totalItems,
  });
});

register('POST', '/productions', ({ body }) => {
  const productId = String(body?.productId || '').trim();
  const branchId = String(body?.branchId || '').trim();
  const quantity = Number(body?.quantity ?? 0);
  const componentsInput: any[] = Array.isArray(body?.components) ? body.components : [];

  if (!productId) {
    return fail(400, 'Vui lòng chọn sản phẩm cần sản xuất.', 'MISSING_PRODUCT');
  }
  if (!branchId) {
    return fail(400, 'Vui lòng chọn chi nhánh sản xuất.', 'MISSING_BRANCH');
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return fail(400, 'Số lượng sản xuất phải lớn hơn 0.', 'INVALID_QUANTITY');
  }
  if (componentsInput.length === 0) {
    return fail(400, 'Sản phẩm chưa có hàng thành phần (nguyên liệu).', 'EMPTY_COMPONENTS');
  }

  const product = find<any>('products', productId);
  if (!product || product.isDeleted) {
    return fail(404, 'Không tìm thấy sản phẩm sản xuất.', 'PRODUCT_NOT_FOUND');
  }
  const branch = find<any>('branches', branchId);
  if (!branch) {
    return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');
  }

  // Bước 1: Kiểm tra tồn kho khả dụng của TẤT CẢ hàng thành phần trước khi trừ
  const plannedComponents: any[] = [];
  const shortages: string[] = [];

  for (const c of componentsInput) {
    const compProduct = find<any>('products', c.productId);
    const perUnitQty = Number(c.perUnitQty ?? c.quantity ?? 0);
    if (!Number.isFinite(perUnitQty) || perUnitQty <= 0) {
      return fail(400, 'Định mức hàng thành phần phải lớn hơn 0.', 'INVALID_COMPONENT_QTY');
    }
    const requiredQty = Math.round(perUnitQty * quantity * 1000) / 1000;
    const stockBefore = getAvailableStockForBranchProduct(branchId, c.productId);
    const code = c.productCode || compProduct?.productCode || compProduct?.sku || '—';
    const name = c.productName || compProduct?.name || 'Thành phần';
    const unit = c.baseUnit || compProduct?.baseUnit || 'Cái';
    const costPrice = Number(c.costPrice ?? compProduct?.costPrice ?? 0);

    if (requiredQty > stockBefore + 1e-9) {
      shortages.push(`${code} - ${name} (cần ${requiredQty}, tồn ${stockBefore})`);
    }

    plannedComponents.push({
      productId: c.productId,
      productCode: code,
      productName: name,
      baseUnit: unit,
      perUnitQty,
      requiredQty,
      stockBefore,
      stockAfter: Math.max(0, Math.round((stockBefore - requiredQty) * 1000) / 1000),
      costPrice,
    });
  }

  if (shortages.length > 0) {
    return fail(
      400,
      `Không đủ tồn kho nguyên liệu để sản xuất: ${shortages.join('; ')}.`,
      'INSUFFICIENT_STOCK'
    );
  }

  // Bước 2: Trừ tồn kho các hàng nguyên liệu & tăng tồn kho sản phẩm đã sản xuất
  const productStockBefore = getAvailableStockForBranchProduct(branchId, productId);
  for (const comp of plannedComponents) {
    deductBranchProductStock(branchId, comp.productId, comp.requiredQty);
  }

  const totalCost = Math.round(
    plannedComponents.reduce((sum, comp) => sum + comp.requiredQty * comp.costPrice, 0)
  );
  const unitCost = quantity > 0 ? Math.round(totalCost / quantity) : 0;

  addProducedProductStock(branchId, product, quantity, unitCost);
  const productStockAfter = Math.round((productStockBefore + quantity) * 1000) / 1000;

  const existingOrders = list<any>('productionOrders');
  const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const code = `SX-${todayStr}-${String(existingOrders.length + 1).padStart(3, '0')}`;

  const created = insert<any>('productionOrders', {
    id: `prod-order-${Date.now()}`,
    code,
    productId: product.id,
    productCode: product.productCode || product.sku || '',
    productName: product.name,
    baseUnit: product.baseUnit || 'Cái',
    branchId: branch.id,
    branchName: branch.name,
    quantity,
    productStockBefore,
    productStockAfter,
    totalCost,
    note: String(body?.note || '').trim() || null,
    status: 'Completed',
    createdBy: 'Chủ cửa hàng',
    createdAt: new Date().toISOString(),
    components: plannedComponents,
  });

  saveDb();
  return ok(created, `Đã sản xuất ${quantity} ${product.baseUnit || 'sản phẩm'} "${product.name}" thành công.`);
});
