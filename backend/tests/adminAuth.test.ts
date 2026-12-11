import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';

const ADMIN_ORIGIN = 'http://localhost:5174';
const CUSTOMER_ORIGIN = 'http://localhost:5173';

function extractCookieValue(setCookieHeader: string | string[] | undefined, cookieName: string): string | null {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const item of list) {
    if (item.startsWith(`${cookieName}=`)) {
      const valuePart = item.slice(cookieName.length + 1).split(';')[0];
      return valuePart ?? null;
    }
  }
  return null;
}

describe('Admin Authentication, Cross-Portal Isolation, RBAC & Session Revocation', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('rejects unauthenticated requests to protected Admin endpoints and exposes no /admin/auth/register route', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    const noAuthSession = await app.inject({ method: 'GET', url: '/api/v1/admin/auth/session' });
    expect(noAuthSession.statusCode).toBe(401);
    expect(noAuthSession.json().error.code).toBe('UNAUTHORIZED');

    const noAuthStaff = await app.inject({ method: 'GET', url: '/api/v1/admin/staff' });
    expect(noAuthStaff.statusCode).toBe(401);

    const noAuthLogs = await app.inject({ method: 'GET', url: '/api/v1/admin/logs' });
    expect(noAuthLogs.statusCode).toBe(401);

    const noPublicRegister = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/register',
      headers: { origin: ADMIN_ORIGIN },
      payload: { email: 'attacker@example.com', password: 'Password@123' },
    });
    expect(noPublicRegister.statusCode).toBe(404);
  });

  it('enforces strict cross-portal Customer <-> Admin session isolation', async () => {
    const harness = createInMemoryAuthHarness();
    harness.seedAdminStaff({
      id: 'adm-owner-01',
      name: 'Aarav Mehta',
      email: 'owner@videya.in',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    // 1. Register & log in Customer and capture customer cookie
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Store Customer',
        email: 'shopper@example.com',
        mobile: '+919876500001',
        password: 'CustomerPass@123',
        acceptedTerms: true,
      },
    });
    const custLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'shopper@example.com', password: 'CustomerPass@123' },
    });
    const customerCookie = extractCookieValue(custLogin.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    // 2. Customer cookie MUST NOT unlock Admin endpoints (neither under cust cookie nor forged admin cookie)
    const custToAdminAsCustCookie = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
    });
    expect(custToAdminAsCustCookie.statusCode).toBe(401);

    const custToAdminForgedCookie = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      cookies: { [ADMIN_SESSION_COOKIE]: customerCookie },
    });
    expect(custToAdminForgedCookie.statusCode).toBe(401);

    // 3. Login Admin (via Customer /admin-access gateway origin) and verify isolated Admin cookie
    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'adm-owner-01',
        password: 'OwnerPassword@2026',
      },
    });
    expect(adminLogin.statusCode).toBe(200);
    expect(adminLogin.json().data).toEqual({
      adminId: 'adm-owner-01',
      name: 'Aarav Mehta',
      email: 'owner@videya.in',
      role: 'OWNER',
      redirectPath: '/',
      expiresAt: expect.any(String),
    });

    const rawSetCookie = adminLogin.headers['set-cookie'];
    const setCookieStr = Array.isArray(rawSetCookie) ? rawSetCookie.join('; ') : String(rawSetCookie ?? '');
    expect(setCookieStr).toContain(`${ADMIN_SESSION_COOKIE}=`);
    expect(setCookieStr).toContain('HttpOnly');
    expect(setCookieStr).toContain('Path=/api/v1/admin');

    const adminCookie = extractCookieValue(rawSetCookie, ADMIN_SESSION_COOKIE)!;

    // 4. Admin cookie MUST NOT unlock Customer endpoints
    const adminToCustomerAsAdminCookie = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
    });
    expect(adminToCustomerAsAdminCookie.statusCode).toBe(401);

    const adminToCustomerForgedCookie = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      cookies: { [CUSTOMER_SESSION_COOKIE]: adminCookie },
    });
    expect(adminToCustomerForgedCookie.statusCode).toBe(401);
  });

  it('enforces server-side RBAC across all 5 roles, OWNER-only staff invite, and logs:read gating', async () => {
    const harness = createInMemoryAuthHarness();
    const staffAccounts = [
      { id: 'adm-owner-01', name: 'Owner', email: 'owner@videya.in', role: 'OWNER' as const },
      { id: 'adm-mgr-02', name: 'Manager', email: 'manager@videya.in', role: 'MANAGER' as const },
      { id: 'adm-inv-03', name: 'Inventory', email: 'inventory@videya.in', role: 'INVENTORY_STAFF' as const },
      { id: 'adm-ord-04', name: 'Orders', email: 'orders@videya.in', role: 'ORDER_STAFF' as const },
      { id: 'adm-cnt-05', name: 'Content', email: 'content@videya.in', role: 'CONTENT_STAFF' as const },
    ];

    for (const acc of staffAccounts) {
      harness.seedAdminStaff({
        ...acc,
        password: 'StaffPassword@2026',
        active: true,
      });
    }

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    const cookiesByRole = new Map<string, string>();
    for (const acc of staffAccounts) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/login',
        headers: { origin: ADMIN_ORIGIN },
        payload: { identifier: acc.email, password: 'StaffPassword@2026' },
      });
      expect(res.statusCode).toBe(200);
      cookiesByRole.set(acc.role, extractCookieValue(res.headers['set-cookie'], ADMIN_SESSION_COOKIE)!);
    }

    // Only OWNER can list or invite staff
    for (const nonOwnerRole of ['MANAGER', 'INVENTORY_STAFF', 'ORDER_STAFF', 'CONTENT_STAFF']) {
      const cookie = cookiesByRole.get(nonOwnerRole)!;

      const listRes = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/staff',
        cookies: { [ADMIN_SESSION_COOKIE]: cookie },
      });
      expect(listRes.statusCode).toBe(403);
      expect(listRes.json().error.code).toBe('FORBIDDEN_ROLE');

      const inviteRes = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/staff/invite',
        headers: { origin: ADMIN_ORIGIN },
        cookies: { [ADMIN_SESSION_COOKIE]: cookie },
        payload: {
          name: 'Attempted Escalation',
          email: `new-${nonOwnerRole.toLowerCase()}@videya.in`,
          role: 'MANAGER',
        },
      });
      expect(inviteRes.statusCode).toBe(403);
      expect(inviteRes.json().error.code).toBe('FORBIDDEN_ROLE');
    }

    // OWNER invite succeeds and persists STAFF_INVITED audit log
    const ownerCookie = cookiesByRole.get('OWNER')!;
    const ownerInvite = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {
        name: 'Kiran Patel',
        email: 'kiran@videya.in',
        role: 'INVENTORY_STAFF',
      },
    });
    expect(ownerInvite.statusCode).toBe(201);
    expect(ownerInvite.json().data).toEqual({
      staffId: expect.stringMatching(/^adm-inv-/),
      email: 'kiran@videya.in',
      role: 'INVENTORY_STAFF',
      inviteSent: true,
    });
    expect(harness.sentNotifications.some((n) => n.kind === 'staff_invite' && n.email === 'kiran@videya.in')).toBe(
      true
    );

    // Newly invited inactive staff CANNOT log in before activation
    const invitedStaffRecord = await harness.deps.adminStaff.findByEmail('kiran@videya.in');
    expect(invitedStaffRecord?.active).toBe(false);
    const cred = harness.identityUsersByEmail.get('kiran@videya.in')!;
    const inactiveLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'kiran@videya.in', password: cred.password },
    });
    expect(inactiveLogin.statusCode).toBe(403);
    expect(inactiveLogin.json().error.code).toBe('FORBIDDEN_ROLE');

    // logs:read allowed for OWNER, MANAGER, INVENTORY_STAFF; denied for ORDER_STAFF, CONTENT_STAFF
    for (const allowedRole of ['OWNER', 'MANAGER', 'INVENTORY_STAFF']) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/logs',
        cookies: { [ADMIN_SESSION_COOKIE]: cookiesByRole.get(allowedRole)! },
      });
      expect(res.statusCode).toBe(200);
    }
    for (const deniedRole of ['ORDER_STAFF', 'CONTENT_STAFF']) {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/admin/logs',
        cookies: { [ADMIN_SESSION_COOKIE]: cookiesByRole.get(deniedRole)! },
      });
      expect(res.statusCode).toBe(403);
    }
  });

  it('revokes sessions immediately on staff deactivation, logout, and admin password reset, and enforces lockouts', async () => {
    const harness = createInMemoryAuthHarness();
    harness.seedAdminStaff({
      id: 'adm-owner-01',
      name: 'Owner',
      email: 'owner@videya.in',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });
    harness.seedAdminStaff({
      id: 'adm-mgr-02',
      name: 'Manager',
      email: 'manager@videya.in',
      password: 'ManagerPassword@2026',
      role: 'MANAGER',
      active: true,
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      AUTH_MAX_FAILED_ATTEMPTS: '3',
      AUTH_LOCKOUT_SECONDS: '300',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    const ownerLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner@videya.in', password: 'OwnerPassword@2026' },
    });
    const ownerCookie = extractCookieValue(ownerLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const mgrLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'manager@videya.in', password: 'ManagerPassword@2026' },
    });
    const mgrCookie = extractCookieValue(mgrLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    // Deactivating Manager revokes Manager's active session immediately
    const deactivateRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/staff/adm-mgr-02/status',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { active: false },
    });
    expect(deactivateRes.statusCode).toBe(200);
    expect(deactivateRes.json().data.active).toBe(false);

    const mgrAfterDeactivation = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
    });
    expect(mgrAfterDeactivation.statusCode).toBe(401);

    // Owner recovery & reset-password revokes Owner's active session too
    const recoverRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/recover',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'adm-owner-01' },
    });
    expect(recoverRes.statusCode).toBe(200);

    const recoveryNotice = harness.sentNotifications.find((n) => n.kind === 'admin_recovery')!;
    expect(recoveryNotice).toBeDefined();

    // Weak 8-char password rejected by 10-char admin password policy
    const weakResetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/reset-password',
      headers: { origin: ADMIN_ORIGIN },
      payload: {
        identifier: 'owner@videya.in',
        recoveryToken: recoveryNotice.code,
        newPassword: 'Short@1a',
      },
    });
    expect(weakResetRes.statusCode).toBe(400);

    const validResetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/reset-password',
      headers: { origin: ADMIN_ORIGIN },
      payload: {
        identifier: 'owner@videya.in',
        recoveryToken: recoveryNotice.code,
        newPassword: 'NewOwnerPass@2026',
      },
    });
    expect(validResetRes.statusCode).toBe(200);

    // Old Owner session revoked after password reset
    const ownerSessionAfterReset = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
    });
    expect(ownerSessionAfterReset.statusCode).toBe(401);

    // 3 failed logins lock account cleanly (423 ACCOUNT_LOCKED)
    for (let i = 0; i < 2; i += 1) {
      const fail = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/login',
        headers: { origin: ADMIN_ORIGIN },
        payload: { identifier: 'owner@videya.in', password: 'WrongPass@2026' },
      });
      expect(fail.statusCode).toBe(401);
    }
    const locked = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner@videya.in', password: 'WrongPass@2026' },
    });
    expect(locked.statusCode).toBe(423);
    expect(harness.auditLogs.some((log) => log.action === 'ACCOUNT_LOCKED')).toBe(true);
  });

  it('fails closed with 503 when notification provider is unconfigured or production auth secrets are missing', async () => {
    const harnessNoNotif = createInMemoryAuthHarness({ notificationsConfigured: false });
    harnessNoNotif.seedAdminStaff({
      id: 'adm-owner-01',
      name: 'Owner',
      email: 'owner@videya.in',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
    });

    const devEnv = parseEnv({ NODE_ENV: 'test' });
    const devApp = await buildApp({
      env: devEnv,
      logger: false,
      enableOpenApi: false,
      authDependencies: harnessNoNotif.deps,
    });
    appsToClose.push(devApp);

    const forgotNoNotif = await devApp.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'anyone@example.com' },
    });
    expect(forgotNoNotif.statusCode).toBe(503);
    expect(forgotNoNotif.json().error.code).toBe('NOTIFICATIONS_NOT_CONFIGURED');

    // Production without AUTH_COOKIE_SECRET / OTP_HASH_SECRET fails closed even if deps are provided
    const prodEnvMissingSecrets = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://www.videya.shop,https://admin.videya.shop',
    });
    expect(prodEnvMissingSecrets.auth.secretsConfigured).toBe(false);

    const prodApp = await buildApp({
      env: prodEnvMissingSecrets,
      logger: false,
      enableOpenApi: false,
      authDependencies: harnessNoNotif.deps,
    });
    appsToClose.push(prodApp);

    const prodLoginRes = await prodApp.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: 'https://admin.videya.shop' },
      payload: { identifier: 'owner@videya.in', password: 'OwnerPassword@2026' },
    });
    expect(prodLoginRes.statusCode).toBe(503);
    expect(prodLoginRes.json().error.code).toBe('AUTH_SERVICE_UNCONFIGURED');
  });

  it('enforces CSRF on Admin mutations and clears cookies cleanly on logout', async () => {
    const harness = createInMemoryAuthHarness();
    harness.seedAdminStaff({
      id: 'adm-owner-01',
      name: 'Owner',
      email: 'owner@videya.in',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner@videya.in', password: 'OwnerPassword@2026' },
    });
    const adminCookie = extractCookieValue(loginRes.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    // Missing Origin/Referer on Admin invite blocked by CSRF
    const missingOriginInvite = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: { name: 'Blocked Invite', email: 'blocked@videya.in', role: 'MANAGER' },
    });
    expect(missingOriginInvite.statusCode).toBe(403);
    expect(missingOriginInvite.json().error.code).toBe('CSRF_ORIGIN_REQUIRED');

    // Malformed Origin header rejected by CSRF
    const malformedOriginLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/logout',
      headers: { origin: 'not-a-valid-origin' },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(malformedOriginLogout.statusCode).toBe(403);
    expect(malformedOriginLogout.json().error.code).toBe('CSRF_ORIGIN_REJECTED');

    // Valid logout clears videya_admin_session cookie with exact Path=/api/v1/admin and HttpOnly
    const validLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/logout',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(validLogout.statusCode).toBe(200);
    const setCookieStr = String(validLogout.headers['set-cookie'] ?? '');
    expect(setCookieStr).toContain(`${ADMIN_SESSION_COOKIE}=;`);
    expect(setCookieStr).toContain('Path=/api/v1/admin');
    expect(setCookieStr).toContain('HttpOnly');
  });
});
