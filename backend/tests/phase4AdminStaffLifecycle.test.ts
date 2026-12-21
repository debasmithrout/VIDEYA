import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { SupabaseSupportTicketRepository } from '../src/modules/support/supabaseRepository.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';

const ADMIN_ORIGIN = 'http://localhost:5174';

function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  cookieName: string
): string | null {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const item of list) {
    if (item.startsWith(`${cookieName}=`)) {
      return item.slice(cookieName.length + 1).split(';')[0] ?? null;
    }
  }
  return null;
}

describe('Phase 4 — Admin Staff Lifecycle & Support Persistence Repository', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  async function createTestApp(harness: ReturnType<typeof createInMemoryAuthHarness>) {
    const env = parseEnv({
      NODE_ENV: 'test',
      SESSION_COOKIE_SECRET: 'test-cookie-secret-key-0123456789abcdef',
      OTP_HASH_SECRET: 'test-otp-hash-secret-0123456789abcdef',
      EMAIL_PROVIDER: 'mock',
      EMAIL_LIVE_SEND_ENABLED: 'false',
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

  async function seedAndLoginAdmin(
    app: Awaited<ReturnType<typeof buildApp>>,
    harness: ReturnType<typeof createInMemoryAuthHarness>,
    params: { id: string; email: string; name: string; role: 'OWNER' | 'MANAGER'; password: string }
  ): Promise<string> {
    await harness.seedAdminStaff({
      id: params.id,
      email: params.email,
      name: params.name,
      role: params.role,
      password: params.password,
      active: true,
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { identifier: params.email, password: params.password },
    });
    expect(loginRes.statusCode).toBe(200);
    const cookie = extractCookieValue(loginRes.headers['set-cookie'], ADMIN_SESSION_COOKIE);
    expect(cookie).toBeTruthy();
    return cookie!;
  }

  it('completes secure staff invite -> accept -> login, rejects reused invite & enforces resend/revoke', async () => {
    const harness = createInMemoryAuthHarness();
    const app = await createTestApp(harness);
    const ownerCookie = await seedAndLoginAdmin(app, harness, {
      id: 'adm-own-01',
      email: 'owner@videya.test',
      name: 'Owner Test',
      role: 'OWNER',
      password: 'OwnerPass#2026!',
    });

    // 1. OWNER invites MANAGER staff
    const inviteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      headers: {
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
      payload: { name: 'Rohan Staff', email: 'rohan@videya.test', role: 'MANAGER' },
    });
    expect(inviteRes.statusCode).toBe(201);
    const staffId = inviteRes.json().data.staffId as string;
    const firstToken = harness.sentNotifications.at(-1)?.code;
    expect(firstToken).toBeTruthy();

    // 2. Resend invalidates old token and issues a new token
    const resendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/staff/${staffId}/invite/resend`,
      headers: {
        origin: ADMIN_ORIGIN,
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
    });
    expect(resendRes.statusCode).toBe(200);
    const secondToken = harness.sentNotifications.at(-1)?.code;
    expect(secondToken).toBeTruthy();
    expect(secondToken).not.toBe(firstToken);

    // Old token rejected
    const oldAccept = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: {
        email: 'rohan@videya.test',
        inviteToken: firstToken,
        newPassword: 'StaffPass#2026!',
      },
    });
    expect(oldAccept.statusCode).toBe(422);

    // 3. Valid token activates staff with individual password
    const acceptRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: {
        email: 'rohan@videya.test',
        inviteToken: secondToken,
        newPassword: 'StaffPass#2026!',
      },
    });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.json().data.staffId).toBe(staffId);

    // Reused token rejected
    const reuseRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: {
        email: 'rohan@videya.test',
        inviteToken: secondToken,
        newPassword: 'StaffPass#2027!',
      },
    });
    expect(reuseRes.statusCode).toBe(422);

    // Invited staff can now log in
    const staffLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { identifier: 'rohan@videya.test', password: 'StaffPass#2026!' },
    });
    expect(staffLogin.statusCode).toBe(200);
    const staffCookie = extractCookieValue(staffLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    // 4. Invite revocation blocks pending invitation
    const invite2 = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/invite',
      headers: {
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
      payload: { name: 'Revoked Staff', email: 'revoked@videya.test', role: 'CONTENT_STAFF' },
    });
    expect(invite2.statusCode).toBe(201);
    const revokedId = invite2.json().data.staffId as string;
    const revokedToken = harness.sentNotifications.at(-1)?.code;

    const revokeRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/staff/${revokedId}/invite/revoke`,
      headers: {
        origin: ADMIN_ORIGIN,
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
    });
    expect(revokeRes.statusCode).toBe(200);
    expect(revokeRes.json().data.inviteRevoked).toBe(true);

    const revokedAccept = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/accept-invite',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: {
        email: 'revoked@videya.test',
        inviteToken: revokedToken,
        newPassword: 'StaffPass#2026!',
      },
    });
    expect(revokedAccept.statusCode).toBe(422);

    // 5. Non-OWNER (MANAGER) denied 403 on role change, reset-password, and session revoke
    const mgrRoleAttempt = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/staff/${staffId}/role`,
      headers: {
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
        cookie: `${ADMIN_SESSION_COOKIE}=${staffCookie}`,
      },
      payload: { role: 'OWNER' },
    });
    expect(mgrRoleAttempt.statusCode).toBe(403);
  });

  it('supports OWNER role reassignment, password reset initiation, session revocation & protects final OWNER', async () => {
    const harness = createInMemoryAuthHarness();
    const app = await createTestApp(harness);
    const ownerCookie = await seedAndLoginAdmin(app, harness, {
      id: 'adm-own-01',
      email: 'owner@videya.test',
      name: 'Owner Test',
      role: 'OWNER',
      password: 'OwnerPass#2026!',
    });
    const mgrCookie = await seedAndLoginAdmin(app, harness, {
      id: 'adm-mgr-01',
      email: 'mgr@videya.test',
      name: 'Manager Test',
      role: 'MANAGER',
      password: 'ManagerPass#2026!',
    });

    // Final active OWNER cannot demote self
    const demoteLastOwner = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/staff/adm-own-01/role',
      headers: {
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
      payload: { role: 'MANAGER' },
    });
    expect(demoteLastOwner.statusCode).toBe(409);
    expect(demoteLastOwner.json().error.code).toBe('LAST_OWNER_PROTECTED');

    // Reassign MANAGER -> ORDER_STAFF revokes manager's active session immediately
    const reassignRes = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/staff/adm-mgr-01/role',
      headers: {
        origin: ADMIN_ORIGIN,
        'content-type': 'application/json',
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
      payload: { role: 'ORDER_STAFF' },
    });
    expect(reassignRes.statusCode).toBe(200);
    expect(reassignRes.json().data.staff.role).toBe('ORDER_STAFF');
    expect(reassignRes.json().data.sessionsRevoked).toBe(1);

    const oldMgrSession = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${mgrCookie}` },
    });
    expect(oldMgrSession.statusCode).toBe(401);

    // Log manager back in, then OWNER initiates password reset -> revokes session & dispatches recovery token
    const relogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN, 'content-type': 'application/json' },
      payload: { identifier: 'mgr@videya.test', password: 'ManagerPass#2026!' },
    });
    const reloginCookie = extractCookieValue(relogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const resetInit = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/adm-mgr-01/reset-password',
      headers: {
        origin: ADMIN_ORIGIN,
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
    });
    expect(resetInit.statusCode).toBe(200);
    expect(resetInit.json().data.resetInitiated).toBe(true);
    expect(resetInit.json().data.sessionsRevoked).toBe(1);

    const afterResetSession = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/auth/session',
      headers: { cookie: `${ADMIN_SESSION_COOKIE}=${reloginCookie}` },
    });
    expect(afterResetSession.statusCode).toBe(401);

    // Explicit per-user session revoke returns 200 with revoked count
    const revokeSess = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/staff/adm-mgr-01/sessions/revoke',
      headers: {
        origin: ADMIN_ORIGIN,
        cookie: `${ADMIN_SESSION_COOKIE}=${ownerCookie}`,
      },
    });
    expect(revokeSess.statusCode).toBe(200);
    expect(revokeSess.json().data.sessionsRevoked).toBe(0);
  });

  it('SupabaseSupportTicketRepository returns persisted=false when support_tickets table is missing (PGRST205)', async () => {
    const fakeClient = {
      from: () => ({
        insert: () => ({
          select: () => ({
            single: async () => ({
              data: null,
              error: { code: 'PGRST205', message: "Could not find the table 'public.support_tickets' in the schema cache" },
            }),
          }),
        }),
      }),
    };
    const repo = new SupabaseSupportTicketRepository(fakeClient as never);
    const result = await repo.createTicket({
      ticketReference: 'VDY-SUP-2026-11223344',
      name: 'Test',
      email: 'test@example.com',
      category: 'general',
      subject: 'Hello',
      message: 'Testing graceful missing table fallback.',
    });
    expect(result).toEqual({ persisted: false, unsupportedBySchema: true });
  });
});
