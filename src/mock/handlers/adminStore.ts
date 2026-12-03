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
import { DEMO_TENANT_ID, dateOnlyFromNow, daysFromNowIso } from '../seed/core';
import { seedAdminStore } from '../seed/adminStore';
import { mockMonthlyAnalytics } from '../../features/admin/data/mockAdminData';

registerSeed(seedAdminStore);

function appendAuditLog(entry: {
  actionType: string;
  actionTitle: string;
  targetType: string;
  targetId: string;
  targetName: string;
  riskLevel?: 'INFO' | 'WARNING' | 'DANGER';
  reason?: string;
  oldValue?: unknown;
  newValue?: unknown;
  changesSummary?: string;
  tenantId?: string | null;
}) {
  const now = new Date().toISOString();
  insert('adminAuditLogs', {
    id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    timestamp: now,
    actorName: 'Nguyễn Quản Trị',
    actorEmail: 'admin@demo.vn',
    actorRole: 'SUPER_ADMIN',
    actionType: entry.actionType,
    actionTitle: entry.actionTitle,
    targetType: entry.targetType,
    targetId: entry.targetId,
    targetName: entry.targetName,
    tenantId: entry.tenantId ?? null,
    riskLevel: entry.riskLevel || 'INFO',
    ipAddress: '113.190.234.52',
    userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'Mozilla/5.0',
    location: 'TP. Hồ Chí Minh, Việt Nam',
    reason: entry.reason || 'Thao tác quản trị hệ thống',
    details: {
      oldValue: entry.oldValue ?? null,
      newValue: entry.newValue ?? null,
      changesSummary: entry.changesSummary || entry.actionTitle,
    },
  });
}

function getStoreProfileRecord(): any {
  const profiles = list<any>('storeProfile');
  if (profiles.length > 0) return profiles[0];
  const fallback = seedAdminStore().storeProfile[0];
  profiles.push(fallback);
  saveDb();
  return fallback;
}

function getWalletRecord(): any {
  const wallets = list<any>('storeWallet');
  if (wallets.length > 0) return wallets[0];
  const fallback = seedAdminStore().storeWallet[0];
  wallets.push(fallback);
  saveDb();
  return fallback;
}

function getSettingsRecord(): any {
  const settings = list<any>('adminSettings');
  if (settings.length > 0) return settings[0];
  const fallback = seedAdminStore().adminSettings[0];
  settings.push(fallback);
  saveDb();
  return fallback;
}

function formatDateVi(iso?: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleDateString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
}

function toTrialStatusDto(profile: any) {
  const state = profile?.subscriptionState || 'PAID';
  const isExpired = state === 'EXPIRED';
  const isNoPlan = state === 'ELIGIBLE' || state === 'REVIEW_REQUIRED';
  const isLocked = Boolean(profile?.lockType || profile?.status === 'LOCKED');
  return {
    state,
    planCode: profile?.currentPlan || 'PRO',
    subscriptionStatus: profile?.subscriptionStatus || 'ACTIVE',
    subscriptionExpiresAt: profile?.subscriptionExpiresAt || daysFromNowIso(185),
    trialStartedAt: profile?.trialStartedAt || null,
    trialExpiresAt: profile?.trialExpiresAt || null,
    isExpired,
    isNoPlan,
    isLocked,
    destination: isNoPlan ? 'SUBSCRIPTIONS' : isExpired ? 'SUBSCRIPTIONS' : 'DASHBOARD',
  };
}

function mapTenantSummary(t: any) {
  return {
    id: t.id,
    subdomain: t.subdomain,
    name: t.name,
    taxCode: t.taxCode || null,
    city: t.city || null,
    ownerName: t.ownerName || 'Chủ cửa hàng',
    ownerEmail: t.ownerEmail || `${t.subdomain}@mtgrms.vn`,
    ownerPhone: t.ownerPhone || t.hotline || '',
    plan: t.planName || t.plan || t.currentPlan || 'Chưa chọn gói',
    branchCount: t.branchCount ?? 1,
    maxBranches: t.maxBranches ?? 1,
    staffCount: t.staffCount ?? 1,
    maxStaff: t.maxStaff ?? 3,
    expiryDate: t.subscriptionExpiresAt || t.expiryDate || null,
    status: String(t.status || 'ACTIVE').toUpperCase(),
    lockType: t.lockType || null,
    graceDaysRemaining: t.graceDaysRemaining ?? null,
    daysUntilExpiry: t.daysUntilExpiry ?? null,
  };
}

function mapTenantDetail(t: any) {
  const coreBranches = list<any>('branches');
  const coreEmployees = list<any>('employees');
  const isDemoTenant = t.id === DEMO_TENANT_ID;
  const branches = isDemoTenant
    ? coreBranches.map((b) => ({
        id: b.id,
        branchCode: b.code || b.branchCode || 'CN',
        name: b.name,
        address: b.address || null,
        phone: b.phone || null,
        isActive: b.isActive !== false && String(b.status || '').toUpperCase() !== 'INACTIVE',
      }))
    : Array.isArray(t.branches)
      ? t.branches
      : [];

  return {
    id: t.id,
    subdomain: t.subdomain,
    name: t.name,
    code: t.code || `TNT-${String(t.id).slice(-4).toUpperCase()}`,
    taxCode: t.taxCode || null,
    hotline: t.hotline || t.ownerPhone || null,
    address: t.address || null,
    city: t.city || null,
    status: String(t.status || 'ACTIVE').toUpperCase(),
    currentPlan: t.currentPlan || null,
    planName: t.planName || t.plan || 'Chưa chọn gói',
    subscriptionExpiresAt: t.subscriptionExpiresAt || t.expiryDate || null,
    gracePeriodExpiresAt: t.gracePeriodExpiresAt || null,
    lockType: t.lockType || null,
    lockReason: t.lockReason || null,
    lockedAt: t.lockedAt || null,
    lockedBy: t.lockedBy || null,
    branchCount: isDemoTenant ? coreBranches.length : (t.branchCount ?? branches.length),
    maxBranches: t.maxBranches ?? 1,
    staffCount: isDemoTenant ? coreEmployees.length : (t.staffCount ?? 1),
    maxStaff: t.maxStaff ?? 3,
    branches,
    createdAt: t.createdAt || new Date().toISOString(),
    updatedAt: t.updatedAt || null,
  };
}

function mapBranchItem(b: any) {
  const active = b.isActive !== false && String(b.status || '').toUpperCase() !== 'INACTIVE';
  const pendingTransfers = list<any>('transfers').filter(
    (tr) => (tr.fromBranchId === b.id || tr.toBranchId === b.id) && (tr.status === 'Pending' || tr.status === 'InTransit'),
  );
  return {
    id: b.id,
    code: b.code || b.branchCode || '',
    name: b.name,
    address: b.address || '',
    phone: b.phone || '',
    email: b.email || `${String(b.code || b.id).toLowerCase()}@mtmart.vn`,
    managerName: b.managerName || '',
    isHeadquarter: Boolean(b.isHeadquarter ?? b.isMain),
    status: active ? 'Active' : 'Inactive',
    pendingOrdersCount: pendingTransfers.length,
    lastOrderDate: b.lastOrderDate || b.updatedAt || b.createdAt,
    createdAt: b.createdAt || new Date().toISOString(),
  };
}

// ============================================================================
// 1. ADMIN PLANS (/admin/plans)
// ============================================================================

register('GET', '/admin/plans/kpis', () => {
  const plans = list<any>('adminPlans');
  const activePlans = plans.filter((p) => String(p.status).toUpperCase() === 'ACTIVE');
  const totalActiveTenants = plans.reduce((sum, p) => sum + Number(p.activeTenantCount || 0), 0);
  const estimatedMrr = plans.reduce(
    (sum, p) => sum + Number(p.monthlyPrice || 0) * Number(p.activeTenantCount || 0),
    0,
  );
  return ok({
    totalPlans: plans.length,
    activePlans: activePlans.length,
    totalActiveTenants,
    estimatedMrr,
  });
});

register('GET', '/admin/plans', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const status = String(queryObject.status || '').trim().toUpperCase();
  let items = [...list<any>('adminPlans')];

  if (keyword) {
    items = items.filter(
      (p) =>
        String(p.name || '').toLowerCase().includes(keyword) ||
        String(p.code || '').toLowerCase().includes(keyword) ||
        String(p.description || '').toLowerCase().includes(keyword),
    );
  }
  if (status && status !== 'ALL') {
    items = items.filter((p) => String(p.status || '').toUpperCase() === status);
  }
  return ok(items);
});

register('GET', '/admin/plans/:id', ({ params }) => {
  const plan = list<any>('adminPlans').find(
    (p) => p.id === params.id || String(p.code).toUpperCase() === String(params.id).toUpperCase(),
  );
  if (!plan) return fail(404, 'Không tìm thấy gói dịch vụ.', 'PLAN_NOT_FOUND');
  return ok(plan);
});

register('POST', '/admin/plans', ({ body }) => {
  const code = String(body?.code || '').trim().toUpperCase();
  const existing = list<any>('adminPlans').find((p) => String(p.code).toUpperCase() === code);
  if (existing) {
    return fail(409, `Mã gói ${code} đã tồn tại.`, 'DUPLICATE_PLAN_CODE');
  }
  const created = insert('adminPlans', {
    id: `plan-${Date.now()}`,
    code: code || `PLAN_${Date.now()}`,
    name: body?.name || 'Gói dịch vụ mới',
    description: body?.description || '',
    monthlyPrice: Number(body?.monthlyPrice ?? 0),
    yearlyPrice: Number(body?.yearlyPrice ?? 0),
    status: body?.isActive === false ? 'INACTIVE' : 'ACTIVE',
    activeTenantCount: 0,
    quotas: body?.quotas || {
      maxBranches: 1,
      maxEmployees: 5,
      maxStorageGb: 10,
      backupFrequency: 'Daily',
    },
    features: body?.features || {
      fefoExpiryAlert: true,
      multiUnitConversion: true,
      vietQrDynamic: true,
      debtZaloBook: false,
      barcodeScanning: true,
      financialReporting: false,
    },
    tenants: [],
  });
  appendAuditLog({
    actionType: 'PLAN_CREATE',
    actionTitle: `Tạo gói dịch vụ ${created.name}`,
    targetType: 'PLAN',
    targetId: created.id,
    targetName: created.name,
    newValue: { code: created.code, monthlyPrice: created.monthlyPrice },
  });
  return ok(created, 'Tạo gói dịch vụ thành công.');
});

register('PUT', '/admin/plans/:id', ({ params, body }) => {
  const existing = find<any>('adminPlans', params.id);
  if (!existing) return fail(404, 'Không tìm thấy gói dịch vụ.', 'PLAN_NOT_FOUND');
  const updated = update('adminPlans', params.id, {
    name: body?.name ?? existing.name,
    description: body?.description ?? existing.description,
    monthlyPrice: body?.monthlyPrice !== undefined ? Number(body.monthlyPrice) : existing.monthlyPrice,
    yearlyPrice: body?.yearlyPrice !== undefined ? Number(body.yearlyPrice) : existing.yearlyPrice,
    quotas: body?.quotas ? { ...existing.quotas, ...body.quotas } : existing.quotas,
    features: body?.features ? { ...existing.features, ...body.features } : existing.features,
  });
  appendAuditLog({
    actionType: 'PLAN_PRICE_CHANGE',
    actionTitle: `Cập nhật cấu hình gói ${existing.name}`,
    targetType: 'PLAN',
    targetId: existing.id,
    targetName: updated?.name || existing.name,
    riskLevel: 'WARNING',
    oldValue: { monthlyPrice: existing.monthlyPrice, yearlyPrice: existing.yearlyPrice },
    newValue: { monthlyPrice: updated?.monthlyPrice, yearlyPrice: updated?.yearlyPrice },
  });
  return ok(updated, 'Cập nhật gói dịch vụ thành công.');
});

register('PATCH', '/admin/plans/:id/status', ({ params }) => {
  const existing = find<any>('adminPlans', params.id);
  if (!existing) return fail(404, 'Không tìm thấy gói dịch vụ.', 'PLAN_NOT_FOUND');
  const nextStatus = String(existing.status).toUpperCase() === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
  update('adminPlans', params.id, { status: nextStatus });
  return ok(true, 'Đã cập nhật trạng thái gói dịch vụ.');
});

register('DELETE', '/admin/plans/:id', ({ params }) => {
  const okDel = remove('adminPlans', params.id);
  if (!okDel) return fail(404, 'Không tìm thấy gói dịch vụ.', 'PLAN_NOT_FOUND');
  return ok(true, 'Đã xóa gói dịch vụ.');
});

// ============================================================================
// 2. ADMIN TENANTS (/admin/tenants) & TENANT RECORDS
// ============================================================================

register('GET', '/admin/tenants', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const status = String(queryObject.status || '').trim().toUpperCase();
  const planCode = String(queryObject.planCode || '').trim().toLowerCase();
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 20);

  let items = [...list<any>('adminTenants')];

  if (keyword) {
    items = items.filter((t) =>
      [t.name, t.subdomain, t.taxCode, t.ownerName, t.ownerEmail, t.ownerPhone, t.city]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword)),
    );
  }
  if (status && status !== 'ALL') {
    items = items.filter((t) => {
      const s = String(t.status || '').toUpperCase();
      if (status === 'GRACE') return s === 'GRACE' || s === 'GRACE_PERIOD';
      return s === status;
    });
  }
  if (planCode && planCode !== 'all') {
    items = items.filter(
      (t) =>
        String(t.currentPlan || '').toLowerCase().includes(planCode) ||
        String(t.planName || t.plan || '').toLowerCase().includes(planCode),
    );
  }

  const paged = paginate(items.map(mapTenantSummary), page, pageSize);
  return ok(paged);
});

register('POST', '/admin/tenants', ({ body }) => {
  const subdomain = String(body?.subdomain || '').trim().toLowerCase();
  if (!subdomain) {
    return fail(400, 'Vui lòng nhập mã subdomain.', 'INVALID_SUBDOMAIN');
  }
  const dup = list<any>('adminTenants').find((t) => String(t.subdomain).toLowerCase() === subdomain);
  if (dup) {
    return fail(409, `Subdomain "${subdomain}" đã tồn tại.`, 'SUBDOMAIN_EXISTS');
  }

  const id = `tnt-${Date.now()}`;
  const created = insert('adminTenants', {
    id,
    subdomain,
    name: body?.name || 'Cửa hàng mới',
    code: `TNT-${String(list<any>('adminTenants').length + 1).padStart(4, '0')}`,
    taxCode: body?.taxCode || null,
    hotline: body?.ownerPhone || null,
    address: body?.address || null,
    city: body?.city || null,
    ownerName: body?.ownerName || 'Chủ cửa hàng',
    ownerEmail: body?.ownerEmail || '',
    ownerPhone: body?.ownerPhone || '',
    currentPlan: null,
    plan: 'Chưa chọn gói',
    planName: 'Chưa chọn gói',
    branchCount: 1,
    maxBranches: 1,
    staffCount: 1,
    maxStaff: 3,
    expiryDate: null,
    subscriptionExpiresAt: null,
    gracePeriodExpiresAt: null,
    status: 'PENDING',
    lockType: null,
    lockReason: null,
    branches: [
      {
        id: `${id}-b1`,
        branchCode: 'CN-01',
        name: `${body?.name || 'Cửa hàng'} - Cơ sở chính`,
        address: body?.address || '',
        phone: body?.ownerPhone || '',
        isActive: true,
      },
    ],
  });

  appendAuditLog({
    actionType: 'TENANT_CREATE',
    actionTitle: `Tạo mới cửa hàng ${created.name}`,
    targetType: 'TENANT',
    targetId: created.id,
    targetName: created.name,
    tenantId: created.id,
  });

  return ok({ id: created.id }, 'Tạo cửa hàng thành công.');
});

register('GET', '/admin/tenants/:id/records', ({ params, queryObject }) => {
  const page = Number(queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 10);

  const tenant = list<any>('adminTenants').find(
    (t) => t.id === params.id || t.subdomain === params.id,
  );
  const targetId = tenant?.id || params.id;

  const subs = list<any>('adminSubscriptions').filter((s) => s.tenantId === targetId);
  const rows = subs.map((s) => ({
    id: s.id,
    code: s.code,
    amount: Number(s.totalAmount ?? s.amount ?? 0),
    description: s.planName || s.description || 'Mua gói dịch vụ',
    paymentMethod: s.paymentMethod || 'WALLET',
    status: s.status || 'SUCCESS',
    createdAt: s.createdAt,
  }));

  return ok(paginate(rows, page, pageSize));
});

register('GET', '/admin/tenants/:id', ({ params }) => {
  const tenant = list<any>('adminTenants').find(
    (t) => t.id === params.id || t.subdomain === params.id,
  );
  if (!tenant) return fail(404, 'Không tìm thấy khách hàng.', 'TENANT_NOT_FOUND');
  return ok(mapTenantDetail(tenant));
});

register('PUT', '/admin/tenants/:id', ({ params, body }) => {
  const tenant = find<any>('adminTenants', params.id);
  if (!tenant) return fail(404, 'Không tìm thấy khách hàng.', 'TENANT_NOT_FOUND');
  const updated = update('adminTenants', params.id, {
    name: body?.name ?? tenant.name,
    taxCode: body?.taxCode !== undefined ? body.taxCode : tenant.taxCode,
    hotline: body?.hotline !== undefined ? body.hotline : tenant.hotline,
    address: body?.address !== undefined ? body.address : tenant.address,
    city: body?.city !== undefined ? body.city : tenant.city,
  });
  return ok(mapTenantDetail(updated));
});

register('POST', '/admin/tenants/:id/lock', ({ params, body }) => {
  const tenant = find<any>('adminTenants', params.id);
  if (!tenant) return fail(404, 'Không tìm thấy khách hàng.', 'TENANT_NOT_FOUND');
  const lockType = String(body?.lockType || 'SOFT').toUpperCase();
  const reason = body?.reason || 'Khóa dịch vụ bởi Quản trị viên';
  update('adminTenants', params.id, {
    status: 'LOCKED',
    lockType,
    lockReason: reason,
    lockedAt: new Date().toISOString(),
    lockedBy: 'admin@demo.vn',
  });
  if (params.id === DEMO_TENANT_ID) {
    const profile = getStoreProfileRecord();
    profile.status = 'LOCKED';
    profile.lockType = lockType;
    profile.lockReason = reason;
    saveDb();
  }
  appendAuditLog({
    actionType: 'TENANT_LOCK',
    actionTitle: `Khóa chuỗi gian hàng (${lockType})`,
    targetType: 'TENANT',
    targetId: tenant.id,
    targetName: tenant.name,
    tenantId: tenant.id,
    riskLevel: 'DANGER',
    reason,
    oldValue: { status: tenant.status, lockType: tenant.lockType },
    newValue: { status: 'LOCKED', lockType, lockReason: reason },
  });
  return ok(true, 'Đã khóa dịch vụ cửa hàng.');
});

register('POST', '/admin/tenants/:id/unlock', ({ params }) => {
  const tenant = find<any>('adminTenants', params.id);
  if (!tenant) return fail(404, 'Không tìm thấy khách hàng.', 'TENANT_NOT_FOUND');
  update('adminTenants', params.id, {
    status: 'ACTIVE',
    lockType: null,
    lockReason: null,
    lockedAt: null,
    lockedBy: null,
  });
  if (params.id === DEMO_TENANT_ID) {
    const profile = getStoreProfileRecord();
    profile.status = 'ACTIVE';
    profile.lockType = null;
    profile.lockReason = null;
    saveDb();
  }
  appendAuditLog({
    actionType: 'TENANT_UNLOCK',
    actionTitle: 'Mở khóa gian hàng & Phục hồi dịch vụ',
    targetType: 'TENANT',
    targetId: tenant.id,
    targetName: tenant.name,
    tenantId: tenant.id,
    riskLevel: 'INFO',
    reason: 'Admin mở khóa tài khoản cửa hàng',
  });
  return ok(true, 'Đã mở khóa dịch vụ cửa hàng.');
});

register('POST', '/admin/tenants/:id/extend-grace', ({ params, body }) => {
  const tenant = find<any>('adminTenants', params.id);
  if (!tenant) return fail(404, 'Không tìm thấy khách hàng.', 'TENANT_NOT_FOUND');
  const additionalDays = Math.max(1, Number(body?.additionalDays || 7));
  const currentGrace = Number(tenant.graceDaysRemaining || 0);
  const nextGrace = currentGrace + additionalDays;
  const baseDate = tenant.gracePeriodExpiresAt ? new Date(tenant.gracePeriodExpiresAt) : new Date();
  baseDate.setDate(baseDate.getDate() + additionalDays);

  update('adminTenants', params.id, {
    status: 'GRACE',
    lockType: null,
    graceDaysRemaining: nextGrace,
    gracePeriodExpiresAt: baseDate.toISOString(),
  });
  appendAuditLog({
    actionType: 'SUBSCRIPTION_EXTEND',
    actionTitle: `Gia hạn ân hạn thêm +${additionalDays} ngày`,
    targetType: 'TENANT',
    targetId: tenant.id,
    targetName: tenant.name,
    tenantId: tenant.id,
    riskLevel: 'WARNING',
    reason: body?.reason || 'Gia hạn thời gian ân hạn',
    oldValue: { graceDaysRemaining: currentGrace },
    newValue: { graceDaysRemaining: nextGrace },
  });
  return ok(true, 'Đã gia hạn thời gian ân hạn.');
});

// ============================================================================
// 3. ADMIN DASHBOARD (/admin/dashboard/*)
// ============================================================================

register('GET', '/admin/dashboard/kpis', () => {
  const tenants = list<any>('adminTenants');
  const plans = list<any>('adminPlans');
  const activeCount = tenants.filter((t) => String(t.status).toUpperCase() === 'ACTIVE').length;
  const attentionCount = tenants.filter((t) =>
    ['EXPIRING', 'GRACE', 'GRACE_PERIOD', 'LOCKED'].includes(String(t.status).toUpperCase()),
  ).length;
  const estimatedMrr = plans.reduce(
    (sum, p) => sum + Number(p.monthlyPrice || 0) * Number(p.activeTenantCount || 0),
    0,
  );
  const mrrFormatted = new Intl.NumberFormat('vi-VN').format(estimatedMrr);
  const subsCount = list<any>('adminSubscriptions').filter((s) => s.status === 'SUCCESS').length;

  return ok([
    {
      id: 'total_tenants',
      title: 'TỔNG CỬA HÀNG (TENANTS)',
      value: String(tenants.length),
      subText: `${activeCount} đang hoạt động ổn định`,
      trendText: '+2 mới tuần này',
      trendType: 'up',
      icon: 'store',
      iconBg: 'var(--bg-soft-blue)',
      iconColor: 'var(--text-muted)',
    },
    {
      id: 'active_tenants',
      title: 'ĐANG HOẠT ĐỘNG (ACTIVE)',
      value: String(activeCount),
      subText: `Tỷ lệ ${tenants.length ? Math.round((activeCount / tenants.length) * 100) : 0}% toàn hệ thống`,
      icon: 'check-circle',
      iconBg: 'var(--bg-soft-blue)',
      iconColor: 'var(--text-muted)',
    },
    {
      id: 'attention_needed',
      title: 'CẦN CAN THIỆP / SẮP HẾT HẠN',
      value: String(attentionCount),
      subText: 'Sắp hết hạn, ân hạn hoặc đang khóa',
      icon: 'alert-triangle',
      iconBg: 'var(--bg-soft-blue)',
      iconColor: 'var(--text-muted)',
    },
    {
      id: 'mrr',
      title: 'DOANH THU ĐỊNH KỲ (MRR)',
      value: mrrFormatted,
      unit: 'đ',
      subText: `${subsCount} giao dịch gói thành công`,
      trendText: '+14.2%',
      trendType: 'up',
      icon: 'trending-up',
      iconBg: 'var(--bg-soft-blue)',
      iconColor: 'var(--text-muted)',
    },
  ]);
});

register('GET', '/admin/dashboard/plan-distribution', () => {
  const plans = list<any>('adminPlans').filter((p) => Number(p.activeTenantCount || 0) > 0 || p.code !== 'TRIAL');
  const total = Math.max(
    1,
    plans.reduce((sum, p) => sum + Number(p.activeTenantCount || 0), 0),
  );
  const colors = ['#0066FF', '#00C2FF', '#0F766E', '#6366F1'];

  return ok(
    plans.map((p, idx) => {
      const count = Number(p.activeTenantCount || 0);
      const pct = Math.round((count / total) * 1000) / 10;
      const rev = count * Number(p.monthlyPrice || 0);
      return {
        id: p.id,
        planName: p.name,
        subtitle: `${count} tenants (${pct}%)`,
        tenantCount: count,
        percentage: pct,
        revenueText: `${(rev / 1_000_000).toFixed(1)}M đ/th`,
        color: colors[idx % colors.length],
      };
    }),
  );
});

register('GET', '/admin/dashboard/urgent-alerts', () => {
  const tenants = list<any>('adminTenants');
  const alerts = tenants
    .filter((t) => ['EXPIRING', 'GRACE', 'GRACE_PERIOD', 'LOCKED'].includes(String(t.status).toUpperCase()))
    .slice(0, 10)
    .map((t) => {
      const st = String(t.status).toUpperCase();
      const statusType = st === 'LOCKED' ? 'locked' : st.startsWith('GRACE') ? 'grace' : 'expiring';
      const statusText =
        statusType === 'locked'
          ? `Bị khóa (${t.lockType || 'SOFT'})`
          : statusType === 'grace'
            ? `Đang ân hạn (${t.graceDaysRemaining ?? 3}d)`
            : 'Sắp hết hạn';
      const expiryNotice =
        statusType === 'locked'
          ? t.lockReason || `Hết hạn ${formatDateVi(t.subscriptionExpiresAt)}`
          : statusType === 'grace'
            ? `Còn ${t.graceDaysRemaining ?? 3} ngày ân hạn`
            : `${formatDateVi(t.subscriptionExpiresAt)} (Còn ${t.daysUntilExpiry ?? 5} ngày)`;
      return {
        id: t.id,
        subdomain: t.subdomain,
        name: t.name,
        ownerName: t.ownerName,
        hotline: t.ownerPhone || t.hotline || '',
        planText: t.planName || t.plan || t.currentPlan || 'Gói Thường',
        expiryNotice,
        statusText,
        statusType,
      };
    });
  return ok(alerts);
});

register('GET', '/admin/dashboard/analytics', () => {
  return ok(mockMonthlyAnalytics);
});

register('GET', '/admin/dashboard/overview', ({ queryObject }) => {
  const period = String(queryObject.period || 'thisMonth');
  const tenants = list<any>('adminTenants');
  const activeTenants = tenants.filter((t) => String(t.status).toUpperCase() === 'ACTIVE').length;
  const totalBranches = tenants.reduce((sum, t) => sum + Number(t.branchCount || 0), 0);
  const averageBranches = tenants.length ? Math.round((totalBranches / tenants.length) * 10) / 10 : 0;
  const activePercentage = tenants.length ? Math.round((activeTenants / tenants.length) * 1000) / 10 : 0;

  const multiplier = period === 'lastMonth' ? 0.85 : period === 'thisQuarter' ? 2.6 : period === 'thisYear' ? 8.4 : 1;
  const subs = list<any>('adminSubscriptions').filter((s) => s.status === 'SUCCESS');
  const basePurchaseAmount = subs.reduce((sum, s) => sum + Number(s.totalAmount || s.amount || 0), 0);
  const purchaseAmount = Math.round(basePurchaseAmount * multiplier);
  const purchaseCount = Math.max(1, Math.round(subs.length * multiplier));
  const newBranches = period === 'thisYear' ? 18 : period === 'thisQuarter' ? 7 : period === 'lastMonth' ? 3 : 4;

  const today = new Date();
  const points: Array<{ date: string; amount: number }> = [];
  const sampleAmounts = [0, 330000, 1650000, 0, 528000, 0, 3300000, 110000, 0, 5940000, 0, 660000, 1650000, 0];
  for (let i = 13; i >= 0; i -= 1) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const dateStr = d.toISOString().slice(0, 10);
    const val = sampleAmounts[(13 - i) % sampleAmounts.length];
    points.push({ date: dateStr, amount: Math.round(val * (period === 'thisYear' ? 1.5 : 1)) });
  }

  return ok({
    activeTenants,
    totalBranches,
    newBranches,
    averageBranches,
    activePercentage,
    purchaseAmount,
    purchaseCount,
    points,
  });
});

// ============================================================================
// 4. PLATFORM SETTINGS (/admin/settings & /platform/public-config)
// ============================================================================

register('GET', '/admin/settings', () => {
  return ok(getSettingsRecord());
});

register('PUT', '/admin/settings', ({ body }) => {
  const current = getSettingsRecord();
  const updated = {
    ...current,
    ...body,
    id: current.id || 1,
    updatedAt: new Date().toISOString(),
    updatedBy: 'admin@demo.vn',
  };
  const arr = list<any>('adminSettings');
  arr[0] = updated;
  saveDb();
  appendAuditLog({
    actionType: 'SYSTEM_CONFIG',
    actionTitle: 'Cập nhật cấu hình nền tảng MT-GRMS',
    targetType: 'SYSTEM',
    targetId: 'platform_settings',
    targetName: 'Cấu hình nền tảng',
    riskLevel: 'WARNING',
    oldValue: { isMaintenanceMode: current.isMaintenanceMode, trialDays: current.trialDays },
    newValue: { isMaintenanceMode: updated.isMaintenanceMode, trialDays: updated.trialDays },
  });
  return ok(updated, 'Đã lưu cấu hình nền tảng.');
});

register('GET', '/platform/public-config', () => {
  const s = getSettingsRecord();
  return ok({
    defaultTrialDays: s.trialDays ?? 3,
    masterBankCode: s.masterBankCode,
    masterBankName: s.masterBankName,
    masterAccountNumber: s.masterAccountNumber,
    masterAccountName: s.masterAccountName,
    supportHotline: s.supportHotline,
    supportEmail: s.supportEmail,
    supportZalo: s.supportZalo,
    isMaintenanceMode: Boolean(s.isMaintenanceMode),
    maintenanceMessage: s.maintenanceMessage ?? null,
    maintenanceExpectedEndTime: s.maintenanceExpectedEndTime ?? null,
  });
});

// ============================================================================
// 5. AUDIT LOGS (/admin/audit-logs)
// ============================================================================

register('GET', '/admin/audit-logs', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const actionType = String(queryObject.actionType || 'ALL').trim();
  const riskLevel = String(queryObject.riskLevel || 'ALL').trim().toUpperCase();
  const dateRange = String(queryObject.dateRange || 'all').trim();
  const page = Math.max(1, Number(queryObject.page || 1));
  const pageSize = Math.max(1, Number(queryObject.pageSize || 20));

  const allLogs = list<any>('adminAuditLogs');
  const actionTypes = Array.from(new Set(allLogs.map((l) => l.actionType).filter(Boolean))).sort();

  let filtered = [...allLogs].sort(
    (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime(),
  );

  if (keyword) {
    filtered = filtered.filter((log) =>
      [
        log.id,
        log.actorName,
        log.actorEmail,
        log.actionType,
        log.actionTitle,
        log.targetId,
        log.targetName,
        log.ipAddress,
        log.reason,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword)),
    );
  }

  if (actionType && actionType !== 'ALL') {
    filtered = filtered.filter((log) => log.actionType === actionType);
  }

  if (riskLevel && riskLevel !== 'ALL') {
    filtered = filtered.filter((log) => String(log.riskLevel || 'INFO').toUpperCase() === riskLevel);
  }

  if (dateRange !== 'all') {
    const now = Date.now();
    const todayPrefix = new Date().toISOString().slice(0, 10);
    filtered = filtered.filter((log) => {
      if (dateRange === 'today') return String(log.timestamp).startsWith(todayPrefix);
      const ts = new Date(log.timestamp).getTime();
      if (dateRange === '7d') return now - ts <= 7 * 24 * 60 * 60 * 1000;
      if (dateRange === '30d') return now - ts <= 30 * 24 * 60 * 60 * 1000;
      return true;
    });
  }

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  const items = filtered.slice(start, start + pageSize);

  return ok({
    items,
    total,
    page,
    pageSize,
    actionTypes,
  });
});

// ============================================================================
// 6. ADMIN BILLING (/admin/billing/*)
// ============================================================================

register('GET', '/admin/billing/transactions', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const type = String(queryObject.type || 'ALL').trim().toUpperCase();
  const status = String(queryObject.status || 'ALL').trim().toUpperCase();
  const dateRange = String(queryObject.dateRange || 'all').trim();

  let items = [...list<any>('adminBillingTransactions')];

  if (keyword) {
    items = items.filter((t) =>
      [
        t.transactionCode,
        t.invoiceCode,
        t.tenantName,
        t.tenantSubdomain,
        t.ownerName,
        t.referenceCode,
      ]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword)),
    );
  }

  if (type && type !== 'ALL') {
    items = items.filter((t) => String(t.type).toUpperCase() === type);
  }

  if (status && status !== 'ALL') {
    items = items.filter((t) => String(t.status).toUpperCase() === status);
  }

  if (dateRange && dateRange !== 'all') {
    const now = new Date();
    items = items.filter((t) => {
      if (dateRange === 'today') return String(t.createdAt).startsWith(now.toISOString().slice(0, 10));
      if (dateRange === '7days') return now.getTime() - new Date(t.createdAt).getTime() <= 7 * 86400000;
      if (dateRange === 'month') return String(t.createdAt).startsWith(now.toISOString().slice(0, 7));
      return true;
    });
  }

  return ok({
    items,
    total: items.length,
  });
});

register('GET', '/admin/billing/kpi', () => {
  const all = list<any>('adminBillingTransactions');
  const successful = all.filter((t) => t.status === 'SUCCESS');
  const pending = all.filter((t) => t.status === 'PENDING');
  const totalRevenue = successful.reduce(
    (sum, t) => sum + (t.type === 'REFUND' ? -Number(t.totalAmount || 0) : Number(t.totalAmount || 0)),
    0,
  );
  const currentMonth = new Date().toISOString().slice(0, 7);
  const revenueThisMonth = successful
    .filter((t) => String(t.createdAt).startsWith(currentMonth))
    .reduce((sum, t) => sum + (t.type === 'REFUND' ? -Number(t.totalAmount || 0) : Number(t.totalAmount || 0)), 0);
  const pendingAmount = pending.reduce((sum, t) => sum + Number(t.totalAmount || 0), 0);

  return ok({
    totalRevenue,
    revenueThisMonth: revenueThisMonth || totalRevenue,
    totalTransactions: all.length,
    successRate: all.length > 0 ? Math.round((successful.length / all.length) * 1000) / 10 : 100,
    pendingCount: pending.length,
    pendingAmount,
  });
});

register('POST', '/admin/billing/reconcile/:id', ({ params, body }) => {
  const tx = find<any>('adminBillingTransactions', params.id);
  if (!tx) {
    return fail(404, 'Không tìm thấy giao dịch yêu cầu.', 'TRANSACTION_NOT_FOUND');
  }
  const now = new Date().toISOString();
  const noteText = body?.note
    ? `${tx.note ? `${tx.note} | ` : ''}[Duyệt đối soát]: ${body.note}`
    : 'Đã duyệt đối soát khớp tiền thủ công từ Admin Portal.';
  const updated = update('adminBillingTransactions', params.id, {
    status: 'SUCCESS',
    completedAt: now,
    note: noteText,
    reconciledBy: 'Nguyễn Quản Trị',
    reconciledAt: now,
  });
  appendAuditLog({
    actionType: 'BILLING_RECONCILE',
    actionTitle: `Duyệt đối soát giao dịch ${tx.transactionCode}`,
    targetType: 'SUBSCRIPTION',
    targetId: tx.id,
    targetName: tx.transactionCode,
    tenantId: tx.tenantId,
    reason: body?.note || 'Duyệt đối soát thủ công',
  });
  return {
    success: true,
    message: `Đã duyệt đối soát thành công cho giao dịch ${tx.transactionCode}.`,
    data: updated,
  };
});

// ============================================================================
// 7. MASTER CATALOG (/admin/master-catalog/* & /products/lookup-master)
// ============================================================================

register('GET', '/admin/master-catalog/kpis', () => {
  const items = list<any>('masterCatalogItems').filter((item) => item.isActive !== false);
  const brands = new Set(items.map((i) => i.brand).filter(Boolean));
  const totalUsage = items.reduce((sum, i) => sum + Number(i.usageCount || 0), 0);
  const withImg = items.filter((i) => Boolean(i.imageUrl && String(i.imageUrl).trim())).length;
  const imageCoveragePercent = items.length ? Math.round((withImg / items.length) * 1000) / 10 : 0;

  return ok({
    totalProducts: items.length,
    totalBrands: brands.size,
    totalUsage,
    imageCoveragePercent,
  });
});

register('GET', '/admin/master-catalog/brands', () => {
  const items = list<any>('masterCatalogItems').filter((item) => item.isActive !== false);
  const brands = Array.from(new Set(items.map((i) => i.brand).filter(Boolean))).sort();
  return ok(brands);
});

register('GET', '/admin/master-catalog/categories', () => {
  const items = list<any>('masterCatalogItems').filter((item) => item.isActive !== false);
  const categories = Array.from(new Set(items.map((i) => i.categoryName).filter(Boolean))).sort();
  return ok(categories);
});

register('GET', '/admin/master-catalog/export-template', () => {
  const csvHeader = 'Barcode,Name,Brand,CategoryName,BaseUnit,SuggestedRetailPrice,VatRate,TaxCategory,ImageUrl\n';
  const sampleRow = '8935049500123,Nước ngọt Coca-Cola lon 320ml,Coca-Cola,Nước & Đồ uống,Lon,10000,8,Đồ uống có ga,\n';
  return {
    status: 200,
    data: '\uFEFF' + csvHeader + sampleRow,
    headers: {
      'content-type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    },
  };
});

register('POST', '/admin/master-catalog/import-excel', () => {
  const items = list<any>('masterCatalogItems');
  const sampleBarcode = `8939999${String(items.length + 101).padStart(6, '0')}`;
  const created = insert('masterCatalogItems', {
    id: `mc-${Date.now()}`,
    barcode: sampleBarcode,
    name: 'Trà Ô Long TEA+ Plus chai 450ml (Imported)',
    brand: 'Suntory PepsiCo',
    categoryName: 'Nước & Đồ uống',
    baseUnit: 'Chai',
    suggestedRetailPrice: 11000,
    vatRate: 8,
    taxCategory: 'Trà đóng chai',
    imageUrl: null,
    description: 'Sản phẩm nhập từ tệp Excel mẫu Master Catalog.',
    usageCount: 0,
    isActive: true,
    units: [
      { id: `mcu-${Date.now()}-1`, unitName: 'Thùng (24 Chai)', conversionRate: 24, barcode: `${sampleBarcode}9`, isPurchaseUnit: true },
    ],
  });

  return ok({
    totalRows: 1,
    successCount: 1,
    failedCount: 0,
    errorMessages: [],
    rows: [
      {
        rowNumber: 2,
        barcode: created.barcode,
        name: created.name,
        brand: created.brand,
        categoryName: created.categoryName,
        baseUnit: created.baseUnit,
        suggestedPrice: created.suggestedRetailPrice,
        vatRate: created.vatRate,
        imageUrl: created.imageUrl,
        packagingSpecs: 'Thùng (24 Chai)',
        isSuccess: true,
        errorMessage: null,
      },
    ],
  });
});

register('GET', '/admin/master-catalog', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const brand = String(queryObject.brand || '').trim();
  const categoryName = String(queryObject.categoryName || '').trim();
  const pageIndex = Number(queryObject.pageIndex || queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 15);

  let items = list<any>('masterCatalogItems').filter((item) => item.isActive !== false);

  if (keyword) {
    items = items.filter((item) =>
      [item.barcode, item.name, item.brand, item.categoryName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword)),
    );
  }
  if (brand && brand !== 'ALL') {
    items = items.filter((item) => item.brand === brand);
  }
  if (categoryName && categoryName !== 'ALL') {
    items = items.filter((item) => item.categoryName === categoryName);
  }

  return ok(paginate(items, pageIndex, pageSize));
});

register('GET', '/admin/master-catalog/:id', ({ params }) => {
  const item = find<any>('masterCatalogItems', params.id);
  if (!item || item.isActive === false) {
    return fail(404, 'Không tìm thấy sản phẩm mẫu.', 'MASTER_PRODUCT_NOT_FOUND');
  }
  return ok(item);
});

register('POST', '/admin/master-catalog', ({ body }) => {
  const barcode = String(body?.barcode || '').trim();
  const dup = list<any>('masterCatalogItems').find(
    (i) => i.isActive !== false && String(i.barcode).trim() === barcode,
  );
  if (dup) {
    return fail(409, `Mã vạch ${barcode} đã tồn tại trong danh mục chuẩn.`, 'DUPLICATE_BARCODE');
  }
  const units = Array.isArray(body?.units)
    ? body.units.map((u: any, idx: number) => ({
        id: `mcu-${Date.now()}-${idx}`,
        unitName: u.unitName,
        conversionRate: Number(u.conversionRate || 1),
        barcode: u.barcode ?? null,
        isPurchaseUnit: Boolean(u.isPurchaseUnit),
      }))
    : [];
  const created = insert('masterCatalogItems', {
    id: `mc-${Date.now()}`,
    barcode,
    name: body?.name || '',
    brand: body?.brand || '',
    categoryName: body?.categoryName || '',
    baseUnit: body?.baseUnit || 'Cái',
    suggestedRetailPrice: body?.suggestedRetailPrice ?? null,
    vatRate: Number(body?.vatRate ?? 8),
    taxCategory: body?.taxCategory || 'Hàng hóa thông thường',
    imageUrl: body?.imageUrl ?? null,
    description: body?.description ?? null,
    usageCount: 0,
    isActive: true,
    units,
  });
  return ok(created, 'Đã thêm sản phẩm mẫu thành công.');
});

register('PUT', '/admin/master-catalog/:id', ({ params, body }) => {
  const existing = find<any>('masterCatalogItems', params.id);
  if (!existing) return fail(404, 'Không tìm thấy sản phẩm mẫu.', 'MASTER_PRODUCT_NOT_FOUND');

  const units = Array.isArray(body?.units)
    ? body.units.map((u: any, idx: number) => ({
        id: u.id || `mcu-${Date.now()}-${idx}`,
        unitName: u.unitName,
        conversionRate: Number(u.conversionRate || 1),
        barcode: u.barcode ?? null,
        isPurchaseUnit: Boolean(u.isPurchaseUnit),
      }))
    : existing.units;

  const updated = update('masterCatalogItems', params.id, {
    name: body?.name ?? existing.name,
    brand: body?.brand ?? existing.brand,
    categoryName: body?.categoryName ?? existing.categoryName,
    baseUnit: body?.baseUnit ?? existing.baseUnit,
    suggestedRetailPrice:
      body?.suggestedRetailPrice !== undefined ? body.suggestedRetailPrice : existing.suggestedRetailPrice,
    vatRate: body?.vatRate !== undefined ? Number(body.vatRate) : existing.vatRate,
    taxCategory: body?.taxCategory ?? existing.taxCategory,
    imageUrl: body?.imageUrl !== undefined ? body.imageUrl : existing.imageUrl,
    description: body?.description !== undefined ? body.description : existing.description,
    isActive: body?.isActive !== undefined ? Boolean(body.isActive) : existing.isActive,
    units,
  });
  return ok(updated, 'Cập nhật sản phẩm mẫu thành công.');
});

register('DELETE', '/admin/master-catalog/:id', ({ params }) => {
  const existing = find<any>('masterCatalogItems', params.id);
  if (!existing) return fail(404, 'Không tìm thấy sản phẩm mẫu.', 'MASTER_PRODUCT_NOT_FOUND');
  update('masterCatalogItems', params.id, { isActive: false });
  return ok(true, 'Đã xóa sản phẩm mẫu.');
});

register('GET', '/products/lookup-master', ({ queryObject }) => {
  const barcode = String(queryObject.barcode || '').trim();
  if (!barcode) return ok(null);
  const found = list<any>('masterCatalogItems').find(
    (item) =>
      item.isActive !== false &&
      (String(item.barcode).trim() === barcode ||
        (Array.isArray(item.units) && item.units.some((u: any) => String(u.barcode || '').trim() === barcode))),
  );
  if (!found) return ok(null);
  return ok({
    masterProductId: found.id,
    barcode: found.barcode,
    name: found.name,
    brand: found.brand,
    categoryName: found.categoryName,
    baseUnit: found.baseUnit,
    suggestedRetailPrice: found.suggestedRetailPrice ?? null,
    vatRate: found.vatRate,
    taxCategory: found.taxCategory,
    imageUrl: found.imageUrl ?? null,
    units: found.units || [],
  });
});

// ============================================================================
// 8. STORE INFO, SUBSCRIPTIONS & ADD-ONS (/tenant/*)
// ============================================================================

register('GET', '/tenant/store-info', () => {
  const profile = getStoreProfileRecord();
  const wallet = getWalletRecord();
  const branches = list<any>('branches');
  const employees = list<any>('employees');
  return ok({
    ...profile,
    branchCount: branches.length,
    staffCount: employees.length,
    walletBalance: wallet.walletBalance,
  });
});

register('PUT', '/tenant/store-info', ({ body }) => {
  const profile = getStoreProfileRecord();
  const updated = {
    ...profile,
    name: body?.name ?? profile.name,
    taxCode: body?.taxCode ?? profile.taxCode,
    hotline: body?.hotline ?? profile.hotline,
    address: body?.address ?? profile.address,
    city: body?.city ?? profile.city,
  };
  list<any>('storeProfile')[0] = updated;

  const tenant = find<any>('adminTenants', profile.id || DEMO_TENANT_ID);
  if (tenant) {
    update('adminTenants', tenant.id, {
      name: updated.name,
      taxCode: updated.taxCode,
      hotline: updated.hotline,
      address: updated.address,
      city: updated.city,
    });
  }
  saveDb();

  const wallet = getWalletRecord();
  return ok({
    ...updated,
    branchCount: list<any>('branches').length,
    staffCount: list<any>('employees').length,
    walletBalance: wallet.walletBalance,
  });
});

register('GET', '/tenant/pricing-plans', () => {
  const allPlans = list<any>('adminPlans');
  const storePlanCodes = new Set(['TRIAL', 'STANDARD', 'PRO']);
  const storePlans = allPlans.filter((p) => storePlanCodes.has(String(p.code || '').toUpperCase()));
  return ok(storePlans.length > 0 ? storePlans : allPlans);
});

register('GET', '/tenant/subscriptions/trial-status', () => {
  const profile = getStoreProfileRecord();
  return ok(toTrialStatusDto(profile));
});

register('GET', '/tenant/subscriptions/access-status', () => {
  const profile = getStoreProfileRecord();
  return ok(toTrialStatusDto(profile));
});

register('POST', '/tenant/subscriptions/trial', () => {
  const profile = getStoreProfileRecord();
  if (profile.trialStartedAt || profile.subscriptionState === 'PAID') {
    return fail(400, 'Tài khoản hoặc cửa hàng này đã sử dụng gói dịch vụ.', 'TRIAL_ALREADY_USED');
  }
  const nowIso = new Date().toISOString();
  const expIso = daysFromNowIso(3);
  profile.currentPlan = 'TRIAL';
  profile.planName = 'Gói Dùng Thử (Trải Nghiệm)';
  profile.subscriptionState = 'ACTIVE';
  profile.subscriptionStatus = 'ACTIVE';
  profile.trialStartedAt = nowIso;
  profile.trialExpiresAt = expIso;
  profile.subscriptionExpiresAt = expIso;
  profile.staffManagementLocked = false;
  saveDb();
  return ok(toTrialStatusDto(profile), 'Kích hoạt dùng thử 3 ngày thành công.');
});

register('POST', '/tenant/subscriptions/pro-quote', ({ body }) => {
  const months = Math.max(0, Number(body?.months ?? 0));
  const extraBranches = Math.max(0, Number(body?.extraBranches ?? 0));
  const profile = getStoreProfileRecord();
  const currentExp = profile.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : new Date();
  const remainingDays = Math.max(0, Math.ceil((currentExp.getTime() - Date.now()) / 86400000));
  const credit = Math.round((remainingDays / 30) * 100000);
  const additionalTerm = Math.round((months || 1) * (250000 + extraBranches * 80000));
  const subTotal = Math.max(0, additionalTerm - credit);
  const total = subTotal + Math.round(subTotal * 0.1);
  const expectedExpiryDate = new Date(Math.max(Date.now(), currentExp.getTime()));
  expectedExpiryDate.setMonth(expectedExpiryDate.getMonth() + months);
  const expectedExpiry = expectedExpiryDate.toISOString();

  return ok({
    quoteAt: new Date().toISOString(),
    expectedExpiry,
    expiresAt: expectedExpiry,
    remainingPro: remainingDays,
    credit,
    additionalTerm,
    branches: 2 + extraBranches,
    total,
  });
});

register('POST', '/tenant/subscriptions/purchase', ({ body }) => {
  const planCode = String(body?.planCode || 'PRO').toUpperCase();
  const months = Math.max(1, Number(body?.months ?? 6));
  const extraBranches = Math.max(0, Number(body?.extraBranches ?? 0));
  const hasStaffAddon = Boolean(body?.hasStaffManagementAddon);

  const plan = list<any>('adminPlans').find((p) => String(p.code).toUpperCase() === planCode);
  const monthlyPrice = plan ? Number(plan.monthlyPrice || 0) : planCode === 'PRO' ? 250000 : 100000;
  const planName = plan?.name || (planCode === 'PRO' ? 'Gói Pro (Chuỗi Cửa Hàng)' : 'Gói Thường (Cửa Hàng Độc Lập)');

  const subTotal =
    monthlyPrice * months +
    (planCode === 'PRO' ? extraBranches * 80000 * months : 0) +
    (planCode !== 'PRO' && hasStaffAddon ? 30000 * months : 0);
  const computedTotal = subTotal + Math.round(subTotal * 0.1);
  const totalAmount = body?.expectedTotal !== undefined ? Number(body.expectedTotal) : computedTotal;

  const wallet = getWalletRecord();
  if (wallet.walletBalance < totalAmount) {
    return fail(
      400,
      'Số dư ví gian hàng không đủ. Vui lòng nạp thêm tiền vào ví.',
      'INSUFFICIENT_WALLET_BALANCE',
    );
  }

  const profile = getStoreProfileRecord();
  const bonusMonths = months === 12 ? 1 : 0;
  const totalMonths = months + bonusMonths;
  const baseExpiry =
    profile.subscriptionExpiresAt && new Date(profile.subscriptionExpiresAt).getTime() > Date.now()
      ? new Date(profile.subscriptionExpiresAt)
      : new Date();
  baseExpiry.setMonth(baseExpiry.getMonth() + totalMonths);
  const nextExpiryIso = baseExpiry.toISOString();
  const daysRemaining = Math.max(1, Math.ceil((baseExpiry.getTime() - Date.now()) / 86400000));

  const balanceBefore = wallet.walletBalance;
  const balanceAfter = balanceBefore - totalAmount;
  wallet.walletBalance = balanceAfter;
  wallet.totalSpent = Number(wallet.totalSpent || 0) + totalAmount;
  wallet.updatedAt = new Date().toISOString();

  const orderCode = `SUB-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${String(Math.floor(100 + Math.random() * 900))}`;

  profile.currentPlan = planCode;
  profile.planName = planName;
  profile.subscriptionExpiresAt = nextExpiryIso;
  profile.subscriptionState = 'PAID';
  profile.subscriptionStatus = 'ACTIVE';
  profile.walletBalance = balanceAfter;
  profile.maxBranches = planCode === 'PRO' ? Math.max(profile.maxBranches || 2, 2 + extraBranches) : 1;
  profile.maxStaff = planCode === 'PRO' ? -1 : hasStaffAddon ? 20 : 1;
  profile.staffManagementLocked = planCode !== 'PRO' && !hasStaffAddon;
  profile.canPurchaseStaffManagementAddon = planCode !== 'PRO' && !hasStaffAddon;

  insert('walletTransactions', {
    id: `wtx-${Date.now()}`,
    transactionCode: orderCode,
    type: 'PURCHASE_PLAN',
    amount: totalAmount,
    balanceBefore,
    balanceAfter,
    description: `Thanh toán ${planName} · ${months} tháng${bonusMonths ? ` (+${bonusMonths} tháng tặng)` : ''}`,
    paymentMethod: 'WALLET',
    status: 'COMPLETED',
    referenceCode: orderCode,
  });

  const orderRecord = {
    id: `sub-ord-${Date.now()}`,
    tenantId: DEMO_TENANT_ID,
    code: orderCode,
    planCode,
    planName: `${planName} · ${months} tháng`,
    startDate: new Date().toISOString(),
    endDate: nextExpiryIso,
    amount: totalAmount,
    totalAmount,
    paymentMethod: 'WALLET',
    status: 'SUCCESS',
  };
  insert('storeSubscriptionOrders', orderRecord);
  insert('adminSubscriptions', orderRecord);

  const tenant = find<any>('adminTenants', DEMO_TENANT_ID);
  if (tenant) {
    update('adminTenants', DEMO_TENANT_ID, {
      currentPlan: planCode,
      plan: planName,
      planName,
      subscriptionExpiresAt: nextExpiryIso,
      expiryDate: nextExpiryIso,
      maxBranches: profile.maxBranches,
      maxStaff: profile.maxStaff,
      status: 'ACTIVE',
    });
  }
  saveDb();

  return ok({
    planCode,
    planName,
    subscriptionExpiresAt: nextExpiryIso,
    daysRemaining,
    totalAmount,
    paymentMethod: 'WALLET',
    message: 'Đăng ký gói dịch vụ thành công.',
  });
});

register('GET', '/tenant/subscriptions/history', () => {
  const orders = list<any>('storeSubscriptionOrders');
  return ok(orders);
});

register('GET', '/tenant/branch-addon/quote', ({ queryObject }) => {
  const extraBranches = Math.max(1, Number(queryObject.extraBranches || 1));
  const profile = getStoreProfileRecord();
  const settings = getSettingsRecord();
  const unitPrice = Number(settings.branchAddonPriceMonthly || 80000);
  const exp = profile.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : new Date(Date.now() + 30 * 86400000);
  const remainingMonths = Math.max(1, Math.ceil((exp.getTime() - Date.now()) / (30 * 86400000)));
  const subtotal = extraBranches * unitPrice * remainingMonths;
  const vat = Math.round(subtotal * 0.1);
  return ok({
    extraBranches,
    subtotal,
    vat,
    total: subtotal + vat,
    expiresAt: exp.toISOString(),
  });
});

register('POST', '/tenant/branch-addon/purchase', ({ body }) => {
  const extraBranches = Math.max(1, Number(body?.extraBranches || 1));
  const profile = getStoreProfileRecord();
  const settings = getSettingsRecord();
  const unitPrice = Number(settings.branchAddonPriceMonthly || 80000);
  const exp = profile.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : new Date(Date.now() + 30 * 86400000);
  const remainingMonths = Math.max(1, Math.ceil((exp.getTime() - Date.now()) / (30 * 86400000)));
  const subtotal = extraBranches * unitPrice * remainingMonths;
  const vat = Math.round(subtotal * 0.1);
  const total = subtotal + vat;

  const wallet = getWalletRecord();
  if (wallet.walletBalance < total) {
    return fail(400, 'Số dư ví gian hàng không đủ.', 'INSUFFICIENT_WALLET_BALANCE');
  }

  const balanceBefore = wallet.walletBalance;
  const balanceAfter = balanceBefore - total;
  wallet.walletBalance = balanceAfter;
  wallet.totalSpent = Number(wallet.totalSpent || 0) + total;
  wallet.updatedAt = new Date().toISOString();

  profile.walletBalance = balanceAfter;
  profile.maxBranches = Number(profile.maxBranches || 2) + extraBranches;

  const code = `ADD-BR-${Date.now().toString().slice(-6)}`;
  insert('walletTransactions', {
    id: `wtx-${Date.now()}`,
    transactionCode: code,
    type: 'PURCHASE_ADDON',
    amount: total,
    balanceBefore,
    balanceAfter,
    description: `Mua thêm ${extraBranches} chi nhánh mở rộng`,
    paymentMethod: 'WALLET',
    status: 'COMPLETED',
    referenceCode: code,
  });

  const orderRecord = {
    id: `sub-ord-${Date.now()}`,
    tenantId: DEMO_TENANT_ID,
    code,
    planCode: profile.currentPlan || 'PRO',
    planName: `Mua thêm ${extraBranches} Chi nhánh mở rộng`,
    startDate: new Date().toISOString(),
    endDate: exp.toISOString(),
    amount: total,
    totalAmount: total,
    paymentMethod: 'WALLET',
    status: 'SUCCESS',
  };
  insert('storeSubscriptionOrders', orderRecord);
  insert('adminSubscriptions', orderRecord);
  saveDb();

  return ok({
    extraBranches,
    subtotal,
    vat,
    total,
    expiresAt: exp.toISOString(),
  });
});

register('GET', '/tenant/subscriptions/staff-addon/quote', () => {
  const profile = getStoreProfileRecord();
  const exp = profile.subscriptionExpiresAt ? new Date(profile.subscriptionExpiresAt) : new Date(Date.now() + 30 * 86400000);
  const remainingMonths = Math.max(1, Math.ceil((exp.getTime() - Date.now()) / (30 * 86400000)));
  const subtotal = 30000 * remainingMonths;
  const vat = Math.round(subtotal * 0.1);
  return ok({
    subtotal,
    vat,
    total: subtotal + vat,
    expiresAt: exp.toISOString(),
  });
});

register('POST', '/tenant/subscriptions/staff-addon/purchase', ({ body }) => {
  const total = Math.max(0, Number(body?.total || 33000));
  const wallet = getWalletRecord();
  if (wallet.walletBalance < total) {
    return fail(400, 'Số dư ví gian hàng không đủ.', 'INSUFFICIENT_WALLET_BALANCE');
  }
  const balanceBefore = wallet.walletBalance;
  const balanceAfter = balanceBefore - total;
  wallet.walletBalance = balanceAfter;
  wallet.totalSpent = Number(wallet.totalSpent || 0) + total;
  wallet.updatedAt = new Date().toISOString();

  const profile = getStoreProfileRecord();
  profile.walletBalance = balanceAfter;
  profile.staffManagementLocked = false;
  profile.canPurchaseStaffManagementAddon = false;
  profile.maxStaff = 20;

  const code = `ADD-STF-${Date.now().toString().slice(-6)}`;
  insert('walletTransactions', {
    id: `wtx-${Date.now()}`,
    transactionCode: code,
    type: 'PURCHASE_ADDON',
    amount: total,
    balanceBefore,
    balanceAfter,
    description: 'Mở khóa tính năng Quản lý & Phân quyền nhân viên',
    paymentMethod: 'WALLET',
    status: 'COMPLETED',
    referenceCode: code,
  });
  saveDb();

  return ok({ walletBalance: balanceAfter });
});

// ============================================================================
// 9. STORE WALLET (/tenant/wallet/*)
// ============================================================================

register('POST', '/tenant/wallet/topup-order', ({ body }) => {
  const amount = Math.max(50000, Number(body?.amount || 0));
  const settings = getSettingsRecord();
  const orderCode = `WAL${Date.now().toString().slice(-8)}`;
  const bankCode = settings.masterBankCode || 'MB';
  const accountNumber = settings.masterAccountNumber || '0901000001';
  const accountName = settings.masterAccountName || 'CONG TY CO PHAN MT-GRMS';
  const transferContent = `MTGRMS ${orderCode}`;
  const qrUrl = `https://img.vietqr.io/image/${encodeURIComponent(bankCode)}-${encodeURIComponent(accountNumber)}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(transferContent)}&accountName=${encodeURIComponent(accountName)}`;
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();

  const order = {
    id: orderCode,
    orderCode,
    amount,
    bankCode,
    bankName: settings.masterBankName || 'MB Bank',
    accountNumber,
    accountName,
    transferContent,
    qrUrl,
    expiresAt,
    status: 'PENDING',
    pollCount: 0,
    createdAtMs: Date.now(),
  };

  insert('walletTopupOrders', order);

  return ok({
    orderCode: order.orderCode,
    amount: order.amount,
    bankCode: order.bankCode,
    bankName: order.bankName,
    accountNumber: order.accountNumber,
    accountName: order.accountName,
    transferContent: order.transferContent,
    qrUrl: order.qrUrl,
    expiresAt: order.expiresAt,
  });
});

register('GET', '/tenant/wallet/topup-status/:orderCode', ({ params }) => {
  const orders = list<any>('walletTopupOrders');
  const order = orders.find((o) => o.orderCode === params.orderCode);
  if (!order) {
    return fail(404, 'Không tìm thấy đơn nạp ví.', 'TOPUP_ORDER_NOT_FOUND');
  }

  order.pollCount = Number(order.pollCount || 0) + 1;

  if (order.status === 'PENDING' && (order.pollCount >= 1 && Date.now() - Number(order.createdAtMs || 0) >= 1500)) {
    const wallet = getWalletRecord();
    const balanceBefore = wallet.walletBalance;
    const balanceAfter = balanceBefore + Number(order.amount || 0);
    wallet.walletBalance = balanceAfter;
    wallet.totalTopup = Number(wallet.totalTopup || 0) + Number(order.amount || 0);
    wallet.updatedAt = new Date().toISOString();

    const profile = getStoreProfileRecord();
    profile.walletBalance = balanceAfter;

    order.status = 'COMPLETED';
    order.completedAt = new Date().toISOString();
    order.newBalance = balanceAfter;

    insert('walletTransactions', {
      id: `wtx-${Date.now()}`,
      transactionCode: order.orderCode,
      type: 'TOPUP',
      amount: Number(order.amount),
      balanceBefore,
      balanceAfter,
      description: 'Nạp tiền vào ví gian hàng qua VietQR Napas247',
      paymentMethod: 'VietQR',
      status: 'COMPLETED',
      referenceCode: order.orderCode,
    });
    saveDb();
  }

  return ok({
    orderCode: order.orderCode,
    status: order.status,
    amount: order.amount,
    newBalance: order.newBalance,
    completedAt: order.completedAt,
  });
});

register('GET', '/tenant/wallet/balance', () => {
  const wallet = getWalletRecord();
  return ok({
    walletBalance: Number(wallet.walletBalance || 0),
    totalTopup: Number(wallet.totalTopup || 0),
    totalSpent: Number(wallet.totalSpent || 0),
  });
});

register('GET', '/tenant/wallet/transactions', ({ queryObject }) => {
  const type = String(queryObject.type || 'ALL').trim().toUpperCase();
  let txs = [...list<any>('walletTransactions')];
  if (type && type !== 'ALL') {
    txs = txs.filter((t) => String(t.type).toUpperCase() === type);
  }
  return ok(txs);
});

// ============================================================================
// 10. BRANCH MANAGEMENT (/branches*)
// ============================================================================

register('GET', '/branches/quota', () => {
  const branches = list<any>('branches');
  const profile = getStoreProfileRecord();
  const maxBranches = Number(profile.maxBranches ?? 5);
  const usedBranches = branches.length;
  return ok({
    usedBranches,
    maxBranches,
    canAddMore: maxBranches === -1 || usedBranches < maxBranches,
    currentPlanCode: profile.currentPlan || 'PRO',
    currentPlanName: profile.planName || 'Gói Pro (Chuỗi Cửa Hàng)',
  });
});

register('GET', '/branches', ({ queryObject }) => {
  const keyword = String(queryObject.keyword || '').trim().toLowerCase();
  const branchCode = String(queryObject.branchCode || '').trim().toLowerCase();
  const status = String(queryObject.status || '').trim().toLowerCase();
  const pageIndex = Number(queryObject.pageIndex || queryObject.page || 1);
  const pageSize = Number(queryObject.pageSize || 10);

  let items = list<any>('branches').map(mapBranchItem);

  if (keyword) {
    items = items.filter((b) =>
      [b.code, b.name, b.address, b.phone, b.managerName]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(keyword)),
    );
  }
  if (branchCode) {
    items = items.filter((b) => String(b.code).toLowerCase().includes(branchCode));
  }
  if (status && status !== 'all') {
    items = items.filter((b) => String(b.status).toLowerCase() === status);
  }

  return ok(paginate(items, pageIndex, pageSize));
});

register('GET', '/branches/:id/detail', ({ params }) => {
  const branch = find<any>('branches', params.id);
  if (!branch) return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');

  const mapped = mapBranchItem(branch);
  const products = list<any>('products');
  const employees = list<any>('employees').filter((e) => e.branchId === branch.id);
  const activeEmployees = employees.filter((e) => e.isActive !== false && String(e.status).toUpperCase() === 'ACTIVE');

  let totalStock = 0;
  let lowStockCount = 0;
  const recentProducts = products.slice(0, 8).map((p) => {
    const bs = Array.isArray(p.branchStocks)
      ? p.branchStocks.find((s: any) => s.branchId === branch.id)
      : undefined;
    const qty = Number(bs ? bs.quantity : p.stockQuantity || 0);
    totalStock += qty;
    if (qty <= Number(p.minStockThreshold || 15)) lowStockCount += 1;
    return {
      productId: p.id,
      sku: p.sku,
      barcode: p.barcode,
      productName: p.name,
      unit: p.baseUnit || 'Cái',
      sellingPrice: Number(p.retailPrice || 0),
      status: p.status || 'ACTIVE',
    };
  });

  if (products.length > 8) {
    for (const p of products.slice(8)) {
      const bs = Array.isArray(p.branchStocks)
        ? p.branchStocks.find((s: any) => s.branchId === branch.id)
        : undefined;
      const qty = Number(bs ? bs.quantity : p.stockQuantity || 0);
      totalStock += qty;
      if (qty <= Number(p.minStockThreshold || 15)) lowStockCount += 1;
    }
  }

  return ok({
    id: mapped.id,
    code: mapped.code,
    name: mapped.name,
    address: mapped.address,
    phone: mapped.phone,
    email: mapped.email,
    managerName: mapped.managerName,
    isHeadquarter: mapped.isHeadquarter,
    status: mapped.status,
    createdAt: mapped.createdAt,
    totalProducts: products.length,
    totalStock,
    lowStockCount,
    totalEmployees: employees.length,
    activeEmployees: activeEmployees.length,
    pendingOrdersCount: mapped.pendingOrdersCount,
    lastOrderDate: mapped.lastOrderDate,
    recentEmployees: employees.slice(0, 6).map((e) => ({
      id: e.id,
      employeeCode: e.code || e.employeeCode || 'NV',
      fullName: e.fullName,
      phone: e.phone || '',
      status: e.status || 'ACTIVE',
      startDate: e.hireDate || undefined,
    })),
    recentProducts,
  });
});

register('GET', '/branches/:id', ({ params }) => {
  const branch = find<any>('branches', params.id);
  if (!branch) return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');
  return ok(mapBranchItem(branch));
});

register('POST', '/branches', ({ body }) => {
  const branches = list<any>('branches');
  const profile = getStoreProfileRecord();
  const maxBranches = Number(profile.maxBranches ?? 5);
  if (maxBranches !== -1 && branches.length >= maxBranches) {
    return fail(400, 'Đã đạt giới hạn số chi nhánh của gói dịch vụ hiện tại.', 'BRANCH_QUOTA_EXCEEDED');
  }

  const code = String(body?.branchCode || body?.code || '').trim().toUpperCase();
  if (!code) return fail(400, 'Mã chi nhánh không được để trống.', 'INVALID_BRANCH_CODE');
  if (branches.some((b) => String(b.code || '').toUpperCase() === code)) {
    return fail(409, `Mã chi nhánh ${code} đã tồn tại.`, 'DUPLICATE_BRANCH_CODE');
  }

  if (body?.isHeadquarter) {
    branches.forEach((b) => {
      b.isMain = false;
      b.isHeadquarter = false;
    });
  }

  const created = insert('branches', {
    id: `branch-${Date.now()}`,
    code,
    name: body?.name || 'Chi nhánh mới',
    address: body?.address || '',
    city: 'TP. Hồ Chí Minh',
    phone: body?.phone || '',
    email: body?.email || `${code.toLowerCase()}@mtmart.vn`,
    managerName: body?.managerName || 'Trần Minh Chủ Tiệm',
    isMain: Boolean(body?.isHeadquarter),
    isHeadquarter: Boolean(body?.isHeadquarter),
    isWarehouse: false,
    branchType: 'STORE',
    status: 'ACTIVE',
    isActive: true,
    tenantId: DEMO_TENANT_ID,
  });

  profile.branchCount = list<any>('branches').length;
  saveDb();

  return ok(mapBranchItem(created), 'Tạo chi nhánh mới thành công.');
});

register('PUT', '/branches/:id', ({ params, body }) => {
  const existing = find<any>('branches', params.id);
  if (!existing) return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');

  if (body?.isHeadquarter) {
    list<any>('branches').forEach((b) => {
      if (b.id !== params.id) {
        b.isMain = false;
        b.isHeadquarter = false;
      }
    });
  }

  const updated = update('branches', params.id, {
    name: body?.name ?? existing.name,
    address: body?.address !== undefined ? body.address : existing.address,
    phone: body?.phone !== undefined ? body.phone : existing.phone,
    email: body?.email !== undefined ? body.email : existing.email,
    managerName: body?.managerName !== undefined ? body.managerName : existing.managerName,
    isMain: body?.isHeadquarter !== undefined ? Boolean(body.isHeadquarter) : existing.isMain,
    isHeadquarter: body?.isHeadquarter !== undefined ? Boolean(body.isHeadquarter) : existing.isHeadquarter,
  });

  return ok(mapBranchItem(updated), 'Cập nhật thông tin chi nhánh thành công.');
});

register('PATCH', '/branches/:id/status', ({ params, body }) => {
  const existing = find<any>('branches', params.id);
  if (!existing) return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');
  const nextActive = typeof body?.isActive === 'boolean' ? body.isActive : !(existing.isActive !== false);
  const updated = update('branches', params.id, {
    isActive: nextActive,
    status: nextActive ? 'ACTIVE' : 'INACTIVE',
  });
  return ok(mapBranchItem(updated), 'Đã cập nhật trạng thái chi nhánh.');
});

register('DELETE', '/branches/:id', ({ params }) => {
  const branches = list<any>('branches');
  if (branches.length <= 1) {
    return fail(400, 'Không thể xóa chi nhánh duy nhất của cửa hàng.', 'CANNOT_DELETE_ONLY_BRANCH');
  }
  const existing = find<any>('branches', params.id);
  if (!existing) return fail(404, 'Không tìm thấy chi nhánh.', 'BRANCH_NOT_FOUND');
  if (existing.isMain || existing.isHeadquarter) {
    return fail(400, 'Không thể xóa chi nhánh trụ sở chính.', 'CANNOT_DELETE_HEADQUARTER');
  }
  remove('branches', params.id);
  const profile = getStoreProfileRecord();
  profile.branchCount = list<any>('branches').length;
  saveDb();
  return ok(true, 'Đã xóa chi nhánh.');
});

// ============================================================================
// 11. INTER-BRANCH TRANSFERS & URGENT REQUESTS (/transfers* & /transfer-requests*)
// ============================================================================

register('GET', '/branches/:branchId/products', ({ params, queryObject }) => {
  const branchId = params.branchId;
  const pageIndex = Number(queryObject.pageIndex || queryObject.PageIndex || 1);
  const pageSize = Number(queryObject.pageSize || queryObject.PageSize || 500);
  const products = list<any>('products');
  const allBatches = list<any>('batches');

  const mapped = products.map((p) => {
    const bs = Array.isArray(p.branchStocks)
      ? p.branchStocks.find((s: any) => s.branchId === branchId)
      : undefined;
    const stock = Number(bs ? bs.quantity : p.stockQuantity || 0);
    const productBatches = allBatches.filter(
      (b) => b.productId === p.id && (!b.branchId || b.branchId === branchId),
    );
    const effectiveBatches =
      productBatches.length > 0
        ? productBatches.map((b) => ({
            id: b.id,
            batchCode: b.batchCode,
            batchNumber: b.batchCode,
            expiryDate: b.expiryDate,
            availableQuantity: Math.min(stock, Number(b.remainingQuantity ?? b.quantity ?? stock)),
            quantityOnHand: Math.min(stock, Number(b.remainingQuantity ?? b.quantity ?? stock)),
          }))
        : p.batchCode
          ? [
              {
                id: `${p.id}-batch`,
                batchCode: p.batchCode,
                batchNumber: p.batchCode,
                expiryDate: p.expiryDate || dateOnlyFromNow(90),
                availableQuantity: stock,
                quantityOnHand: stock,
              },
            ]
          : [];

    return {
      id: p.id,
      productId: p.id,
      sku: p.sku,
      productCode: p.sku,
      code: p.sku,
      name: p.name,
      productName: p.name,
      stockUnit: p.baseUnit || 'Cái',
      baseUnit: p.baseUnit || 'Cái',
      unit: p.baseUnit || 'Cái',
      unitName: p.baseUnit || 'Cái',
      currentStock: stock,
      quantityOnHand: stock,
      landedCostPerUnit: Number(p.costPrice || p.retailPrice || 0),
      averageCost: Number(p.costPrice || 0),
      costPrice: Number(p.costPrice || 0),
      retailPrice: Number(p.retailPrice || 0),
      unitPrice: Number(p.costPrice || p.retailPrice || 0),
      price: Number(p.costPrice || p.retailPrice || 0),
      hasBatches: effectiveBatches.length > 0,
      batches: effectiveBatches,
      status: p.status || 'ACTIVE',
    };
  });

  return ok(paginate(mapped, pageIndex, pageSize));
});

register('GET', '/transfers/stock-batches', ({ queryObject }) => {
  const branchId = String(queryObject.branchId || '').trim();
  const batches = list<any>('batches');
  const products = list<any>('products');

  const result = batches.map((b) => {
    const prod = products.find((p) => p.id === b.productId);
    const bs =
      branchId && Array.isArray(prod?.branchStocks)
        ? prod.branchStocks.find((s: any) => s.branchId === branchId)
        : undefined;
    return {
      id: b.id,
      productId: b.productId,
      batchCode: b.batchCode,
      expiryDate: b.expiryDate,
      availableQuantity: Number(bs ? bs.quantity : b.remainingQuantity ?? b.quantity ?? 0),
    };
  });

  return ok(result);
});

register('GET', '/transfer-requests/available-products', ({ queryObject }) => {
  const toBranchId = String(queryObject.toBranchId || '').trim();
  const products = list<any>('products');

  const available = products.map((p) => {
    const branchStocks = Array.isArray(p.branchStocks) ? p.branchStocks : [];
    const totalAvailableQuantity = branchStocks
      .filter((s: any) => !toBranchId || s.branchId !== toBranchId)
      .reduce((sum: number, s: any) => sum + Number(s.available ?? s.quantity ?? 0), 0);
    return {
      productId: p.id,
      productCode: p.sku,
      productName: p.name,
      baseUnit: p.baseUnit || 'Cái',
      totalAvailableQuantity: branchStocks.length > 0 ? totalAvailableQuantity : Number(p.stockQuantity || 0),
    };
  });

  return ok(available);
});

register('POST', '/transfer-requests/allocation-preview', ({ body }) => {
  const toBranchId = String(body?.toBranchId || '').trim();
  const demandItems = Array.isArray(body?.items) ? body.items : [];
  const products = list<any>('products');
  const branches = list<any>('branches').filter((b) => b.id !== toBranchId);

  const sourceMap = new Map<string, { fromBranchId: string; fromBranchName: string; items: any[] }>();
  const totals: any[] = [];
  let isFullyAllocated = true;

  for (const demand of demandItems) {
    const prod = products.find((p) => p.id === demand.productId);
    const requestedQty = Math.max(0, Number(demand.quantity || 0));
    let remaining = requestedQty;

    const candidateStocks = branches
      .map((b) => {
        const bs = Array.isArray(prod?.branchStocks)
          ? prod.branchStocks.find((s: any) => s.branchId === b.id)
          : undefined;
        return {
          branchId: b.id,
          branchName: b.name,
          available: Number(bs ? bs.available ?? bs.quantity : 0),
        };
      })
      .sort((a, b) => b.available - a.available);

    for (const src of candidateStocks) {
      if (remaining <= 0) break;
      if (src.available <= 0) continue;
      const take = Math.min(remaining, src.available);
      remaining -= take;

      if (!sourceMap.has(src.branchId)) {
        sourceMap.set(src.branchId, {
          fromBranchId: src.branchId,
          fromBranchName: src.branchName,
          items: [],
        });
      }
      sourceMap.get(src.branchId)!.items.push({
        productId: demand.productId,
        productCode: prod?.sku || '',
        productName: prod?.name || 'Sản phẩm',
        requestedQuantity: requestedQty,
        allocatedQuantity: take,
        shortageQuantity: 0,
        unit: demand.unit || prod?.baseUnit || 'Cái',
      });
    }

    const allocated = requestedQty - remaining;
    if (remaining > 0) isFullyAllocated = false;
    totals.push({
      productId: demand.productId,
      productCode: prod?.sku || '',
      productName: prod?.name || 'Sản phẩm',
      requestedQuantity: requestedQty,
      allocatedQuantity: allocated,
      shortageQuantity: remaining,
      unit: demand.unit || prod?.baseUnit || 'Cái',
    });
  }

  return ok({
    toBranchId,
    isFullyAllocated,
    totals,
    sources: Array.from(sourceMap.values()),
  });
});

register('POST', '/transfer-requests', ({ body }) => {
  const toBranchId = String(body?.toBranchId || '').trim();
  const demandItems = Array.isArray(body?.items) ? body.items : [];
  const products = list<any>('products');
  const branches = list<any>('branches');
  const toBranch = branches.find((b) => b.id === toBranchId);
  const sourceBranches = branches.filter((b) => b.id !== toBranchId);

  const bySource = new Map<string, any[]>();
  for (const demand of demandItems) {
    const prod = products.find((p) => p.id === demand.productId);
    let remaining = Math.max(0, Number(demand.quantity || 0));
    const candidates = sourceBranches
      .map((b) => {
        const bs = Array.isArray(prod?.branchStocks)
          ? prod.branchStocks.find((s: any) => s.branchId === b.id)
          : undefined;
        return { branch: b, available: Number(bs ? bs.available ?? bs.quantity : 0) };
      })
      .sort((a, b) => b.available - a.available);

    for (const c of candidates) {
      if (remaining <= 0) break;
      if (c.available <= 0) continue;
      const take = Math.min(remaining, c.available);
      remaining -= take;
      if (!bySource.has(c.branch.id)) bySource.set(c.branch.id, []);
      const unitPrice = Number(prod?.costPrice || prod?.retailPrice || 0);
      bySource.get(c.branch.id)!.push({
        id: `trf-item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        productId: demand.productId,
        productCode: prod?.sku || '',
        productName: prod?.name || 'Sản phẩm',
        unit: demand.unit || prod?.baseUnit || 'Cái',
        sentQuantity: take,
        receivedQuantity: 0,
        damagedQuantity: 0,
        batchCode: prod?.batchCode,
        expiryDate: prod?.expiryDate,
        unitPrice,
        amount: take * unitPrice,
      });
    }
  }

  const createdTransfers: any[] = [];
  const nowIso = new Date().toISOString();
  const requestCode = `REQ-${Date.now().toString().slice(-6)}`;

  bySource.forEach((items, fromBranchId) => {
    const fromBranch = branches.find((b) => b.id === fromBranchId);
    const totalAmount = items.reduce((sum, i) => sum + Number(i.amount || 0), 0);
    const created = insert('transfers', {
      id: `trf-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      transferCode: `TRF-${Date.now().toString().slice(-6)}`,
      fromBranchId,
      fromBranchName: fromBranch?.name || fromBranchId,
      toBranchId,
      toBranchName: toBranch?.name || toBranchId,
      createdBy: 'Nhân viên chi nhánh',
      createdAt: nowIso,
      expectedDeliveryDate: body?.requiredAt || daysFromNowIso(1),
      status: 'Pending',
      origin: 'StaffUrgentRequest',
      priority: 'Urgent',
      submittedAt: nowIso,
      hasDiscrepancy: false,
      totalAmount,
      note: body?.note || `Yêu cầu hàng gấp ${requestCode}`,
      items,
      history: [
        {
          id: `hist-${Date.now()}`,
          toStatus: 'Pending',
          action: 'URGENT_REQUEST_CREATED',
          actorUserId: 'a1000000-0000-4000-8000-000000000002',
          actorName: 'Nhân viên chi nhánh',
          actorBranchId: toBranchId,
          actorRole: 'STAFF',
          createdAt: nowIso,
        },
      ],
    });
    createdTransfers.push(created);
  });

  return ok({
    id: `req-${Date.now()}`,
    requestCode,
    transfers: createdTransfers,
  });
});

register('GET', '/transfers', ({ queryObject }) => {
  const page = Number(queryObject.page || queryObject.pageIndex || 1);
  const pageSize = Number(queryObject.pageSize || 15);
  const search = String(queryObject.search || '').trim().toLowerCase();
  const fromBranchId = String(queryObject.fromBranchId || '').trim();
  const toBranchId = String(queryObject.toBranchId || '').trim();
  const completionResult = String(queryObject.completionResult || '').trim();
  const receiveStatus = String(queryObject.receiveStatus || 'all').trim();
  const dateField = String(queryObject.dateField || 'transfer').trim();
  const fromDate = queryObject.fromDate ? new Date(String(queryObject.fromDate)).getTime() : null;
  const toDate = queryObject.toDate ? new Date(`${String(queryObject.toDate).slice(0, 10)}T23:59:59`).getTime() : null;

  const rawStatuses = queryObject.statuses ?? queryObject.status;
  const statusList: string[] = Array.isArray(rawStatuses)
    ? rawStatuses.map((s) => String(s).trim()).filter(Boolean)
    : typeof rawStatuses === 'string' && rawStatuses.trim()
      ? rawStatuses.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  let items = [...list<any>('transfers')].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );

  if (search) {
    items = items.filter((t) => {
      const matchHeader = [t.transferCode, t.fromBranchName, t.toBranchName, t.note]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(search));
      const matchItem =
        Array.isArray(t.items) &&
        t.items.some(
          (i: any) =>
            String(i.productName || '').toLowerCase().includes(search) ||
            String(i.productCode || '').toLowerCase().includes(search),
        );
      return matchHeader || matchItem;
    });
  }

  if (fromBranchId) {
    items = items.filter((t) => t.fromBranchId === fromBranchId);
  }
  if (toBranchId) {
    items = items.filter((t) => t.toBranchId === toBranchId);
  }
  if (statusList.length > 0 && !statusList.includes('ALL')) {
    items = items.filter((t) => statusList.includes(t.status));
  }
  if (completionResult) {
    items = items.filter((t) => t.completionResult === completionResult);
  }
  if (receiveStatus === 'match') {
    items = items.filter(
      (t) => t.status === 'Completed' && !t.hasDiscrepancy && t.completionResult !== 'ReceivedWithDiscrepancy',
    );
  } else if (receiveStatus === 'mismatch') {
    items = items.filter((t) => Boolean(t.hasDiscrepancy) || t.completionResult === 'ReceivedWithDiscrepancy');
  }

  if (fromDate && !Number.isNaN(fromDate)) {
    items = items.filter((t) => {
      const rawDate = dateField === 'receive' ? t.receivedAt : t.createdAt;
      if (!rawDate) return dateField !== 'receive';
      return new Date(rawDate).getTime() >= fromDate;
    });
  }
  if (toDate && !Number.isNaN(toDate)) {
    items = items.filter((t) => {
      const rawDate = dateField === 'receive' ? t.receivedAt : t.createdAt;
      if (!rawDate) return false;
      return new Date(rawDate).getTime() <= toDate;
    });
  }

  return ok(paginate(items, page, pageSize));
});

register('GET', '/transfers/:id', ({ params }) => {
  const transfer = list<any>('transfers').find(
    (t) => t.id === params.id || t.transferCode === params.id,
  );
  if (!transfer) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');
  return ok(transfer);
});

register('POST', '/transfers', ({ body }) => {
  const branches = list<any>('branches');
  const products = list<any>('products');
  const fromBranch = branches.find((b) => b.id === body?.fromBranchId);
  const toBranch = branches.find((b) => b.id === body?.toBranchId);

  if (!body?.fromBranchId || !body?.toBranchId) {
    return fail(400, 'Vui lòng chọn đầy đủ chi nhánh xuất và chi nhánh nhận.', 'INVALID_BRANCHES');
  }
  if (body.fromBranchId === body.toBranchId) {
    return fail(400, 'Chi nhánh xuất và chi nhánh nhận phải khác nhau.', 'SAME_BRANCH');
  }

  const rawItems = Array.isArray(body?.items) ? body.items : [];
  const items = rawItems.map((line: any, idx: number) => {
    const prod = products.find((p) => p.id === line.productId);
    const qty = Math.max(1, Number(line.quantity ?? line.sentQty ?? 1));
    const unitPrice = Number(line.unitPrice ?? prod?.costPrice ?? prod?.retailPrice ?? 0);
    return {
      id: `trf-item-${Date.now()}-${idx}`,
      productId: line.productId,
      productCode: prod?.sku || '',
      productName: prod?.name || 'Sản phẩm',
      unit: line.unit || prod?.baseUnit || 'Cái',
      sentQuantity: qty,
      receivedQuantity: 0,
      damagedQuantity: 0,
      batchCode: line.batchCode || prod?.batchCode,
      expiryDate: line.expiryDate || prod?.expiryDate,
      unitPrice,
      amount: qty * unitPrice,
    };
  });

  const totalAmount = items.reduce((sum: number, i: any) => sum + Number(i.amount || 0), 0);
  const submitImmediately = Boolean(body?.submitImmediately);
  const nowIso = new Date().toISOString();

  const created = insert('transfers', {
    id: `trf-${Date.now()}`,
    transferCode: `TRF-${Date.now().toString().slice(-6)}`,
    fromBranchId: body.fromBranchId,
    fromBranchName: fromBranch?.name || body.fromBranchId,
    toBranchId: body.toBranchId,
    toBranchName: toBranch?.name || body.toBranchId,
    createdBy: 'Trần Minh Chủ Tiệm',
    createdAt: nowIso,
    status: submitImmediately ? 'Pending' : 'Draft',
    origin: body?.origin || 'OwnerAllocation',
    priority: body?.priority || 'Normal',
    submittedAt: submitImmediately ? nowIso : undefined,
    hasDiscrepancy: false,
    totalAmount,
    note: body?.note || '',
    items,
    history: [
      {
        id: `hist-${Date.now()}`,
        toStatus: submitImmediately ? 'Pending' : 'Draft',
        action: submitImmediately ? 'SUBMITTED' : 'CREATED',
        actorUserId: 'a1000000-0000-4000-8000-000000000001',
        actorName: 'Trần Minh Chủ Tiệm',
        actorRole: 'STORE_OWNER',
        createdAt: nowIso,
      },
    ],
  });

  return ok(created, 'Tạo phiếu điều chuyển thành công.');
});

register('POST', '/transfers/:id/submit', ({ params }) => {
  const tr = find<any>('transfers', params.id);
  if (!tr) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');
  const nowIso = new Date().toISOString();
  const history = [
    ...(tr.history || []),
    {
      id: `hist-${Date.now()}`,
      fromStatus: tr.status,
      toStatus: 'Pending',
      action: 'SUBMITTED',
      actorUserId: 'a1000000-0000-4000-8000-000000000001',
      actorName: 'Trần Minh Chủ Tiệm',
      actorRole: 'STORE_OWNER',
      createdAt: nowIso,
    },
  ];
  const updated = update('transfers', params.id, {
    status: 'Pending',
    submittedAt: nowIso,
    history,
  });
  return ok(updated, 'Đã gửi duyệt phiếu điều chuyển.');
});

register('POST', '/transfers/:id/dispatch', ({ params }) => {
  const tr = find<any>('transfers', params.id);
  if (!tr) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');

  // Deduct sender branch stock in core products
  const products = list<any>('products');
  for (const line of tr.items || []) {
    const prod = products.find((p) => p.id === line.productId);
    if (prod && Array.isArray(prod.branchStocks)) {
      const bs = prod.branchStocks.find((s: any) => s.branchId === tr.fromBranchId);
      if (bs) {
        bs.quantity = Math.max(0, Number(bs.quantity || 0) - Number(line.sentQuantity || 0));
        bs.available = bs.quantity;
        if (tr.fromBranchId === 'b1000000-0000-4000-8000-000000000001') {
          prod.stockQuantity = bs.quantity;
          prod.quantityOnHand = bs.quantity;
          prod.availableQuantity = bs.quantity;
        }
      }
    }
  }

  const nowIso = new Date().toISOString();
  const history = [
    ...(tr.history || []),
    {
      id: `hist-${Date.now()}`,
      fromStatus: tr.status,
      toStatus: 'InTransit',
      action: 'DISPATCHED',
      actorUserId: 'a1000000-0000-4000-8000-000000000001',
      actorName: 'Trần Minh Chủ Tiệm',
      actorBranchId: tr.fromBranchId,
      actorRole: 'STORE_OWNER',
      createdAt: nowIso,
    },
  ];
  const updated = update('transfers', params.id, {
    status: 'InTransit',
    dispatchedAt: nowIso,
    history,
  });
  saveDb();
  return ok(updated, 'Đã xuất kho điều chuyển.');
});

register('PUT', '/transfers/:id/receive', ({ params, body }) => {
  const tr = find<any>('transfers', params.id);
  if (!tr) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');

  const inputItems = Array.isArray(body?.items) ? body.items : [];
  let hasDiscrepancy = false;

  const updatedItems = (tr.items || []).map((line: any) => {
    const match = inputItems.find((i: any) => i.detailId === line.id || i.id === line.id);
    const receivedQuantity = match ? Number(match.receivedQuantity ?? line.sentQuantity) : Number(line.sentQuantity);
    const damagedQuantity = match ? Number(match.damagedQuantity ?? 0) : 0;
    const discrepancyReason = match?.discrepancyReason || line.discrepancyReason;

    if (damagedQuantity > 0 || receivedQuantity !== Number(line.sentQuantity)) {
      hasDiscrepancy = true;
    }

    return {
      ...line,
      receivedQuantity,
      damagedQuantity,
      discrepancyReason,
    };
  });

  // Add received quantity to destination branch stock in core products
  const products = list<any>('products');
  for (const line of updatedItems) {
    const prod = products.find((p) => p.id === line.productId);
    if (prod && Array.isArray(prod.branchStocks)) {
      let bs = prod.branchStocks.find((s: any) => s.branchId === tr.toBranchId);
      if (!bs) {
        bs = { branchId: tr.toBranchId, branchName: tr.toBranchName, quantity: 0, available: 0 };
        prod.branchStocks.push(bs);
      }
      bs.quantity = Number(bs.quantity || 0) + Number(line.receivedQuantity || 0);
      bs.available = bs.quantity;
      if (tr.toBranchId === 'b1000000-0000-4000-8000-000000000001') {
        prod.stockQuantity = bs.quantity;
        prod.quantityOnHand = bs.quantity;
        prod.availableQuantity = bs.quantity;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const completionResult = hasDiscrepancy ? 'ReceivedWithDiscrepancy' : 'Received';
  const history = [
    ...(tr.history || []),
    {
      id: `hist-${Date.now()}`,
      fromStatus: tr.status,
      toStatus: 'Completed',
      action: hasDiscrepancy ? 'RECEIVED_WITH_DISCREPANCY' : 'RECEIVED',
      actorUserId: 'a1000000-0000-4000-8000-000000000002',
      actorName: 'Nhân viên nhận hàng',
      actorBranchId: tr.toBranchId,
      actorRole: 'STAFF',
      reason: body?.note || undefined,
      createdAt: nowIso,
    },
  ];

  const updated = update('transfers', params.id, {
    status: 'Completed',
    completionResult,
    hasDiscrepancy,
    receivedAt: nowIso,
    discrepancyNote: body?.note || tr.discrepancyNote,
    items: updatedItems,
    history,
  });
  saveDb();
  return ok(updated, 'Đã xác nhận nhận hàng điều chuyển.');
});

register('POST', '/transfers/:id/cancel', ({ params, body }) => {
  const tr = find<any>('transfers', params.id);
  if (!tr) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');
  const nowIso = new Date().toISOString();
  const history = [
    ...(tr.history || []),
    {
      id: `hist-${Date.now()}`,
      fromStatus: tr.status,
      toStatus: 'Cancelled',
      action: 'CANCELLED',
      actorUserId: 'a1000000-0000-4000-8000-000000000001',
      actorName: 'Trần Minh Chủ Tiệm',
      actorRole: 'STORE_OWNER',
      reason: body?.reason || 'Hủy phiếu điều chuyển',
      createdAt: nowIso,
    },
  ];
  const updated = update('transfers', params.id, {
    status: 'Cancelled',
    cancelReason: body?.reason || 'Hủy phiếu điều chuyển',
    history,
  });
  return ok(updated, 'Đã hủy phiếu điều chuyển.');
});

register('POST', '/transfers/:id/return', ({ params, body }) => {
  const tr = find<any>('transfers', params.id);
  if (!tr) return fail(404, 'Không tìm thấy phiếu điều chuyển.', 'TRANSFER_NOT_FOUND');

  // Restore sender branch stock
  const products = list<any>('products');
  for (const line of tr.items || []) {
    const prod = products.find((p) => p.id === line.productId);
    if (prod && Array.isArray(prod.branchStocks)) {
      const bs = prod.branchStocks.find((s: any) => s.branchId === tr.fromBranchId);
      if (bs) {
        bs.quantity = Number(bs.quantity || 0) + Number(line.sentQuantity || 0);
        bs.available = bs.quantity;
      }
    }
  }

  const nowIso = new Date().toISOString();
  const history = [
    ...(tr.history || []),
    {
      id: `hist-${Date.now()}`,
      fromStatus: tr.status,
      toStatus: 'Completed',
      action: 'RETURNED_TO_SOURCE',
      actorUserId: 'a1000000-0000-4000-8000-000000000002',
      actorName: 'Nhân viên chi nhánh',
      actorBranchId: tr.toBranchId,
      actorRole: 'STAFF',
      reason: body?.reason || 'Hoàn trả kho nguồn',
      createdAt: nowIso,
    },
  ];
  const updated = update('transfers', params.id, {
    status: 'Completed',
    completionResult: 'Returned',
    hasDiscrepancy: true,
    discrepancyNote: body?.reason || 'Hoàn trả kho nguồn',
    receivedAt: nowIso,
    history,
  });
  saveDb();
  return ok(updated, 'Đã hoàn trả hàng về kho nguồn.');
});
