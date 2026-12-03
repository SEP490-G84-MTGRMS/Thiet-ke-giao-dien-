import { register } from '../router';
import { fail, find, insert, list, ok, saveDb, update } from '../db';
import { DEMO_TENANT_ID, type DemoAccountDef } from '../seed/core';

const SESSION_KEY = 'mtgrms_demo_session';

function getCurrentUser(): DemoAccountDef | undefined {
  try {
    const userId = localStorage.getItem(SESSION_KEY);
    if (!userId) return undefined;
    return find<DemoAccountDef>('users', userId);
  } catch {
    return undefined;
  }
}

function setCurrentUser(userId: string | null) {
  try {
    if (userId) {
      localStorage.setItem(SESSION_KEY, userId);
    } else {
      localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

function toBackendUser(u: DemoAccountDef) {
  return {
    id: u.id,
    username: u.username || u.email,
    fullName: u.fullName,
    email: u.email,
    roleName: u.roleName,
    role: u.roleName,
    branchId: u.branchId || null,
    tenantId: u.tenantId || DEMO_TENANT_ID,
    tenantName: u.tenantName,
    phone: u.phone,
    isAdmin: Boolean(u.isAdmin || u.roleName === 'ADMIN'),
    isTwoFactorEnabled: Boolean(u.isTwoFactorEnabled),
  };
}

function findUserByIdentifier(identifier: string): DemoAccountDef | undefined {
  const norm = (identifier || '').trim().toLowerCase();
  if (!norm) return undefined;
  return list<DemoAccountDef>('users').find(
    (u) =>
      u.email.toLowerCase() === norm ||
      u.username.toLowerCase() === norm ||
      (u.phone && u.phone === norm)
  );
}

const pendingLoginTokens = new Map<string, string>();

// POST /auth/login
register('POST', '/auth/login', ({ body }) => {
  const idInput = body?.usernameOrEmail || body?.email || body?.username || '';
  const password = body?.password || '';
  const user = findUserByIdentifier(idInput);

  if (!user || user.password !== password) {
    return fail(401, 'Tài khoản hoặc mật khẩu không chính xác.', 'UNAUTHORIZED');
  }

  setCurrentUser(user.id);
  return ok({
    accessToken: `demo-access-token-${user.id}`,
    refreshToken: `demo-refresh-token-${user.id}`,
    user: toBackendUser(user),
  });
});

// POST /auth/login/send-otp
register('POST', '/auth/login/send-otp', ({ body }) => {
  const idInput = body?.usernameOrEmail || body?.email || body?.username || '';
  const password = body?.password || '';
  const user = findUserByIdentifier(idInput);

  if (!user || user.password !== password) {
    return fail(401, 'Tài khoản hoặc mật khẩu không chính xác.', 'UNAUTHORIZED');
  }

  // Demo mode: log straight in if 2FA disabled, or provide OTP bypass
  if (!user.isTwoFactorEnabled) {
    setCurrentUser(user.id);
    return ok({
      requiresOtp: false,
      user: toBackendUser(user),
      tempToken: '',
      maskedEmail: user.email,
      targetEmail: user.email,
      expiresInSeconds: 300,
      isRealEmailSent: false,
      message: 'Đăng nhập thành công (Demo).',
    });
  }

  const tempToken = `demo-otp-token-${user.id}-${Date.now()}`;
  pendingLoginTokens.set(tempToken, user.id);

  return ok({
    requiresOtp: true,
    tempToken,
    maskedEmail: user.email,
    targetEmail: user.email,
    expiresInSeconds: 300,
    isRealEmailSent: false,
    devOtpCode: '123456',
    message: 'Mã OTP demo là 123456.',
  });
});

// POST /auth/login/verify-otp
register('POST', '/auth/login/verify-otp', ({ body }) => {
  const tempToken = body?.tempToken || '';
  const otpCode = String(body?.otpCode || '').trim();
  if (!/^\d{6}$/.test(otpCode)) {
    return fail(400, 'Mã xác thực Email OTP phải gồm 6 chữ số.', 'OTP_INVALID');
  }

  const userId = pendingLoginTokens.get(tempToken);
  const user = userId ? find<DemoAccountDef>('users', userId) : list<DemoAccountDef>('users')[0];
  if (!user) {
    return fail(401, 'Phiên OTP đã hết hạn.', 'OTP_EXPIRED');
  }

  pendingLoginTokens.delete(tempToken);
  setCurrentUser(user.id);
  return ok({
    accessToken: `demo-access-token-${user.id}`,
    refreshToken: `demo-refresh-token-${user.id}`,
    user: toBackendUser(user),
  });
});

// GET /auth/me
register('GET', '/auth/me', () => {
  const user = getCurrentUser();
  if (!user) {
    return fail(401, 'Chưa đăng nhập hoặc phiên đã hết hạn.', 'UNAUTHORIZED');
  }
  return ok(toBackendUser(user));
});

// POST /auth/refresh
register('POST', '/auth/refresh', () => {
  const user = getCurrentUser();
  if (!user) {
    return fail(401, 'Phiên làm việc đã hết hạn.', 'UNAUTHORIZED');
  }
  return ok({
    accessToken: `demo-access-token-${user.id}`,
    user: toBackendUser(user),
  });
});

// POST /auth/logout
register('POST', '/auth/logout', () => {
  setCurrentUser(null);
  return ok({ loggedOut: true }, 'Đăng xuất thành công.');
});

// GET /auth/me/2fa
register('GET', '/auth/me/2fa', () => {
  const user = getCurrentUser();
  if (!user) return fail(401, 'Chưa đăng nhập.', 'UNAUTHORIZED');
  return ok({
    enabled: Boolean(user.isTwoFactorEnabled),
    maskedEmail: user.email,
    isEmailVerified: true,
  });
});

// POST /auth/me/2fa/challenge
register('POST', '/auth/me/2fa/challenge', ({ body }) => {
  const user = getCurrentUser();
  if (!user) return fail(401, 'Chưa đăng nhập.', 'UNAUTHORIZED');
  if (body?.currentPassword && body.currentPassword !== user.password) {
    return fail(400, 'Mật khẩu hiện tại không chính xác.', 'INVALID_CURRENT_PASSWORD');
  }
  return ok({
    challengeToken: `demo-2fa-${Date.now()}`,
    maskedEmail: user.email,
    devOtpCode: '123456',
    pendingEnabled: Boolean(body?.enabled),
  });
});

// POST /auth/me/2fa/confirm
register('POST', '/auth/me/2fa/confirm', ({ body }) => {
  const user = getCurrentUser();
  if (!user) return fail(401, 'Chưa đăng nhập.', 'UNAUTHORIZED');
  const nextEnabled = typeof body?.enabled === 'boolean' ? body.enabled : !user.isTwoFactorEnabled;
  update<DemoAccountDef>('users', user.id, { isTwoFactorEnabled: nextEnabled });
  return ok({ enabled: nextEnabled, message: 'Cập nhật xác thực 2 bước thành công (Demo).' });
});

// POST /auth/me/change-password
register('POST', '/auth/me/change-password', ({ body }) => {
  const user = getCurrentUser();
  if (!user) return fail(401, 'Chưa đăng nhập.', 'UNAUTHORIZED');
  if (body?.currentPassword !== user.password) {
    return fail(400, 'Mật khẩu hiện tại không chính xác.', 'INVALID_CURRENT_PASSWORD');
  }
  if (!body?.newPassword || body.newPassword === user.password) {
    return fail(400, 'Mật khẩu mới không được trùng mật khẩu cũ.', 'PASSWORD_SAME_AS_OLD');
  }
  const updated = update<DemoAccountDef>('users', user.id, { password: body.newPassword });
  return ok(
    { user: updated ? toBackendUser(updated) : toBackendUser(user) },
    'Đổi mật khẩu thành công (Demo).'
  );
});

// PUT /auth/me/profile
register('PUT', '/auth/me/profile', ({ body }) => {
  const user = getCurrentUser();
  if (!user) return fail(401, 'Chưa đăng nhập.', 'UNAUTHORIZED');
  const updated = update<DemoAccountDef>('users', user.id, {
    fullName: body?.fullName || user.fullName,
    phone: body?.phone ?? user.phone,
  });
  saveDb();
  return ok(updated ? toBackendUser(updated) : toBackendUser(user), 'Cập nhật hồ sơ thành công.');
});

// POST /auth/register/send-otp
register('POST', '/auth/register/send-otp', ({ body }) => {
  const email = (body?.email || '').trim();
  const existing = findUserByIdentifier(email);
  if (existing) {
    return fail(400, 'Email này đã tồn tại trên hệ thống.', 'EMAIL_EXISTS');
  }
  return ok({
    success: true,
    message: 'Đã gửi mã OTP demo: 123456',
    maskedEmail: email,
    expiresInSeconds: 300,
    isRealEmailSent: false,
    devOtpCode: '123456',
    challengeId: `demo-reg-${Date.now()}`,
  });
});

// POST /auth/register
register('POST', '/auth/register', ({ body }) => {
  const email = (body?.email || `${body?.phone || 'user'}@demo.vn`).trim();
  const newUser: DemoAccountDef = {
    id: `user-demo-${Date.now()}`,
    username: email,
    email,
    password: body?.password || 'Demo@123',
    fullName: body?.fullName || 'Chủ cửa hàng mới',
    roleName: 'STORE_OWNER',
    roleLabel: 'Chủ cửa hàng',
    description: 'Tài khoản đăng ký demo',
    isAdmin: false,
    tenantId: DEMO_TENANT_ID,
    tenantName: body?.storeName || 'Cửa hàng tạp hóa Demo',
    branchId: 'b1000000-0000-4000-8000-000000000001',
    phone: body?.phone || '0909000999',
    isTwoFactorEnabled: false,
  };
  insert('users', newUser);
  setCurrentUser(newUser.id);
  return ok({
    accessToken: `demo-access-token-${newUser.id}`,
    refreshToken: `demo-refresh-token-${newUser.id}`,
    user: toBackendUser(newUser),
  });
});

// POST /auth/forgot-password
register('POST', '/auth/forgot-password', () => ({
  success: true,
  message: 'Mã OTP khôi phục mật khẩu demo là: 123456',
}));

// POST /auth/verify-otp
register('POST', '/auth/verify-otp', ({ body }) => {
  const code = String(body?.otpCode || '').trim();
  if (!/^\d{6}$/.test(code)) {
    return fail(400, 'Mã OTP phải gồm 6 chữ số.', 'OTP_INVALID');
  }
  return { success: true, message: 'Xác thực OTP thành công.' };
});

// POST /auth/reset-password
register('POST', '/auth/reset-password', ({ body }) => {
  const user = findUserByIdentifier(body?.email || '');
  if (user && body?.newPassword) {
    update<DemoAccountDef>('users', user.id, { password: body.newPassword });
  }
  return { success: true, message: 'Đặt lại mật khẩu thành công (Demo).' };
});
