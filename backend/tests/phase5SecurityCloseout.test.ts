import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import type { TransactionalEmailPayload } from '../src/modules/auth/ports.js';
import { hashWithSecret } from '../src/modules/auth/crypto.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';

const ADMIN_ORIGIN = 'http://localhost:5174';
const CUSTOMER_ORIGIN = 'http://localhost:5173';
const COOKIE_SECRET = 'test-cookie-secret-key-0123456789abcdef';
const OTP_SECRET = 'test-otp-hash-secret-0123456789abcdef';

function extractCookie(setCookie: string | string[] | undefined, name: string): string | null {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  for (const item of list) {
    if (item.startsWith(`${name}=`)) return item.slice(name.length + 1).split(';')[0] ?? null;
  }
  return null;
}

describe('Phase 5.1 — Atomic OTP, Partial Failure Recovery, Final-OWNER & Support Alert Regression', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  async function setupApp(harness: ReturnType<typeof createInMemoryAuthHarness>, extraEnv: Record<string, string> = {}) {
    const env = parseEnv({
      NODE_ENV: 'test',
      SESSION_COOKIE_SECRET: COOKIE_SECRET,
      OTP_HASH_SECRET: OTP_SECRET,
      EMAIL_PROVIDER: 'mock',
      EMAIL_LIVE_SEND_ENABLED: 'false',
      SUPPORT_EMAIL: 'support@videya.test',
      OPS_ALERT_EMAIL: 'ops-alert@videya.test',
      ...extraEnv,
    });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: harness.deps,
    });
    appsToClose.push(app);
    return app;
  }

  async function loginAdmin(app: Awaited<ReturnType<typeof buildApp>>, identifier: string, password: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { identifier, password },
    });
    expect(res.statusCode).toBe(200);
    return extractCookie(res.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;
  }

  it('enforces single-winner concurrent accept-invite and rejects expired/consumed tokens', async () => {
    const harness = createInMemoryAuthHarness();
    const app = await setupApp(harness);
    await harness.seedAdminStaff({
      id: 'adm-own-01',
      email: 'owner@videya.test',
      name: 'Owner',
      role: 'OWNER',
      password: 'OwnerPass#2026!',
      active: true,
    });
    const ownerCookie = await loginAdmin(app, 'owner@videya.test', 'OwnerPass#2026!');

    const inviteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}` },
      payload: { name: 'Race Staff', email: 'race@videya.test', role: 'MANAGER' },
    });
    expect(inviteRes.statusCode).toBe(201);
    const inviteToken = harness.sentNotifications.at(-1)!.code;

    // Concurrent accept-invite: exactly ONE 200 and ONE 422
    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/accept-invite',
        headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
        payload: { email: 'race@videya.test', inviteToken, newPassword: 'StaffPass#2026!' },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/accept-invite',
        headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
        payload: { email: 'race@videya.test', inviteToken, newPassword: 'StaffPass#2026!' },
      }),
    ]);
    expect([r1.statusCode, r2.statusCode].sort()).toEqual([200, 422]);

    // Expired token rejected
    harness.otpChallenges.push({
      id: 'exp-1',
      purpose: 'staff_invite',
      identifierHash: hashWithSecret('staff_invite:expired@videya.test', OTP_SECRET),
      principalId: 'adm-exp-01',
      codeHash: hashWithSecret('staff_invite:expired_tok_1234', OTP_SECRET),
      attempts: 0,
      maxAttempts: 5,
      expiresAt: new Date(Date.now() - 60_000).toISOString(),
      consumedAt: null,
      createdAt: new Date(Date.now() - 120_000).toISOString(),
    });
    const expRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'expired@videya.test', inviteToken: 'expired_tok_1234', newPassword: 'StaffPass#2026!' },
    });
    expect(expRes.statusCode).toBe(422);
  });

  it('uses staff.id hash for OWNER-initiated recovery and allows single-winner concurrent reset-password', async () => {
    const harness = createInMemoryAuthHarness();
    const app = await setupApp(harness);
    await harness.seedAdminStaff({
      id: 'adm-own-01',
      email: 'owner@videya.test',
      name: 'Owner',
      role: 'OWNER',
      password: 'OwnerPass#2026!',
      active: true,
    });
    await harness.seedAdminStaff({
      id: 'adm-mgr-99',
      email: 'mgr99@videya.test',
      name: 'Manager 99',
      role: 'MANAGER',
      password: 'OldMgrPass#2026!',
      active: true,
    });
    const ownerCookie = await loginAdmin(app, 'owner@videya.test', 'OwnerPass#2026!');

    const initRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/adm-mgr-99/reset-password',
      headers: { origin: ADMIN_ORIGIN, cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}` },
    });
    expect(initRes.statusCode).toBe(200);
    const recoveryToken = harness.sentNotifications.at(-1)!.code;

    // Verify stored challenge is hashed with staff.id (NOT staff.email)
    const expectedIdHash = hashWithSecret('admin_recovery:adm-mgr-99', OTP_SECRET);
    expect(harness.otpChallenges.some((c) => c.identifierHash === expectedIdHash && c.consumedAt === null)).toBe(true);

    // Concurrent reset-password: exactly ONE 200 and ONE 422
    const [res1, res2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/reset-password',
        headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
        payload: { identifier: 'mgr99@videya.test', recoveryToken, newPassword: 'NewMgrPass#2026!' },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/admin/auth/reset-password',
        headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
        payload: { identifier: 'mgr99@videya.test', recoveryToken, newPassword: 'NewMgrPass#2026!' },
      }),
    ]);
    expect([res1.statusCode, res2.statusCode].sort()).toEqual([200, 422]);
  });

  it('partial failure recovery: failed updatePassword keeps staff inactive, token consumed, and allows invite/resend recovery', async () => {
    const harness = createInMemoryAuthHarness();
    const origUpdatePassword = harness.deps.identityProvider.updatePassword;
    let shouldFail = true;
    harness.deps.identityProvider.updatePassword = async (authUserId, newPassword) => {
      if (shouldFail) throw new Error('Simulated Supabase Auth failure');
      return origUpdatePassword(authUserId, newPassword);
    };

    const app = await setupApp(harness);
    await harness.seedAdminStaff({
      id: 'adm-own-01',
      email: 'owner@videya.test',
      name: 'Owner',
      role: 'OWNER',
      password: 'OwnerPass#2026!',
      active: true,
    });
    const ownerCookie = await loginAdmin(app, 'owner@videya.test', 'OwnerPass#2026!');

    const inv = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json', cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}` },
      payload: { name: 'Partial Fail', email: 'pf@videya.test', role: 'ORDER_STAFF' },
    });
    const staffId = inv.json().data.staffId as string;
    const token1 = harness.sentNotifications.at(-1)!.code;

    // 1. Failing identity update returns 500 (never misleading 200), leaves account inactive
    const failAccept = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'pf@videya.test', inviteToken: token1, newPassword: 'StaffPass#2026!' },
    });
    expect(failAccept.statusCode).toBe(500);
    expect(harness.staffById.get(staffId)?.active).toBe(false);

    // 2. Consumed token cannot be reused even after failure
    shouldFail = false;
    const reuseAfterFail = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'pf@videya.test', inviteToken: token1, newPassword: 'StaffPass#2026!' },
    });
    expect(reuseAfterFail.statusCode).toBe(422);

    // 3. OWNER recovers via invite/resend -> staff activates cleanly with new token
    const resend = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/staff/${staffId}/invite/resend`,
      headers: { origin: ADMIN_ORIGIN, cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}` },
    });
    expect(resend.statusCode).toBe(200);
    const token2 = harness.sentNotifications.at(-1)!.code;
    const okAccept = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { email: 'pf@videya.test', inviteToken: token2, newPassword: 'StaffPass#2026!' },
    });
    expect(okAccept.statusCode).toBe(200);
    expect(harness.staffById.get(staffId)?.active).toBe(true);
  });

  it('support internal alert routing, reply-to, HTML escaping & failure isolation (mock transport)', async () => {
    const dispatched: TransactionalEmailPayload[] = [];
    const harness = createInMemoryAuthHarness();
    let failSecond = false;
    harness.deps.notifications = {
      ...harness.deps.notifications,
      isConfigured: () => true,
      sendTransactionalEmail: async (payload) => {
        if (failSecond && dispatched.length === 1) {
          throw new Error('Simulated SMTP rejection on internal alert');
        }
        dispatched.push(payload);
        return { provider: 'mock', messageId: `mock-${dispatched.length}`, delivered: true };
      },
    };
    const app = await setupApp(harness);

    // 1. Both ack + internal alert succeed with proper replyTo and HTML escaping
    const okRes = await app.inject({
      method: 'POST',
      url: '/api/v1/support/tickets',
      headers: { origin: CUSTOMER_ORIGIN, 'content-type': 'application/json' },
      payload: {
        name: 'Test User',
        email: 'customer@example.com',
        category: 'shipping_delivery',
        subject: 'Where is my parcel?',
        message: 'Checking <script>alert(1)</script> delivery ETA.',
        orderNumber: 'VDY-2026-TEST',
      },
    });
    expect(okRes.statusCode).toBe(201);
    expect(okRes.json().data.acknowledgementSent).toBe(true);
    expect(okRes.json().data.internalAlertSent).toBe(true);
    expect(okRes.json().data.persisted).toBe(false);
    expect(dispatched[1]!.to).toBe('ops-alert@videya.test');
    expect(dispatched[1]!.replyTo).toBe('customer@example.com');
    expect(dispatched[1]!.html).not.toContain('<script>');
    expect(dispatched[1]!.html).toContain('&lt;script&gt;');

    // 2. Failure on internal alert degrades gracefully without 500
    dispatched.length = 0;
    failSecond = true;
    const partialRes = await app.inject({
      method: 'POST',
      url: '/api/v1/support/tickets',
      headers: { origin: CUSTOMER_ORIGIN, 'content-type': 'application/json' },
      payload: {
        name: 'Test User',
        email: 'customer@example.com',
        category: 'general',
        subject: 'Retry test',
        message: 'Internal alert fails gracefully without 500.',
      },
    });
    expect(partialRes.statusCode).toBe(201);
    expect(partialRes.json().data.acknowledgementSent).toBe(true);
    expect(partialRes.json().data.internalAlertSent).toBe(false);
  });
});
