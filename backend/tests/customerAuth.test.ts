import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';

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

describe('Customer Authentication Module (/api/v1/auth/*)', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        await app.close();
      }
    }
  });

  it('fails closed with 503 AUTH_SERVICE_UNCONFIGURED when Supabase credentials are absent', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'aarav@example.com', password: 'Password@123' },
    });

    expect(res.statusCode).toBe(503);
    expect(res.json()).toEqual({
      success: false,
      data: null,
      error: {
        code: 'AUTH_SERVICE_UNCONFIGURED',
        message: expect.stringMatching(/not configured/i),
        details: null,
      },
    });
  });

  it('registers customer, sets isolated HttpOnly cookie, verifies contact OTP, and hydrates /auth/session', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    const regRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Aarav Sharma',
        email: 'Aarav@Example.com',
        mobile: '9876543210',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });

    expect(regRes.statusCode).toBe(201);
    const regJson = regRes.json();
    expect(regJson.success).toBe(true);
    expect(regJson.data.verificationRequired).toBe(true);
    expect(regJson.data.user).toEqual({
      id: expect.any(String),
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      mobile: '+919876543210',
      emailVerified: false,
      mobileVerified: false,
      role: 'customer',
    });

    // Does NOT emit pre-verified session cookie when verificationRequired is true
    expect(regRes.headers['set-cookie']).toBeUndefined();

    // Contact verification OTP sent cleanly
    const verifyNotification = harness.sentNotifications.find((n) => n.kind === 'contact_verify');
    expect(verifyNotification).toBeDefined();

    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/verify-contact',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'aarav@example.com',
        verificationCode: verifyNotification!.code,
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.emailVerified).toBe(true);

    // Login sets isolated HttpOnly cookie and hydrates /auth/session
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'aarav@example.com', password: 'Password@123' },
    });
    expect(loginRes.statusCode).toBe(200);

    const rawSetCookie = loginRes.headers['set-cookie'];
    const setCookieStr = Array.isArray(rawSetCookie) ? rawSetCookie.join('; ') : String(rawSetCookie ?? '');
    expect(setCookieStr).toContain(`${CUSTOMER_SESSION_COOKIE}=`);
    expect(setCookieStr).toContain('HttpOnly');
    expect(setCookieStr).toContain('SameSite=Lax');
    expect(setCookieStr).toContain('Path=/api/v1');

    const sessionCookie = extractCookieValue(rawSetCookie, CUSTOMER_SESSION_COOKIE)!;
    expect(sessionCookie.length).toBeGreaterThan(20);

    // Session endpoint authenticates via cookie
    const sessRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      cookies: { [CUSTOMER_SESSION_COOKIE]: sessionCookie },
    });
    expect(sessRes.statusCode).toBe(200);
    expect(sessRes.json().data.user.email).toBe('aarav@example.com');

    // Duplicate registration rejected with 409 ACCOUNT_EXISTS
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Duplicate User',
        email: 'aarav@example.com',
        mobile: '+919876543211',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('ACCOUNT_EXISTS');
  });

  it('supports login by email or mobile, rotates session on login, revokes on logout, and enforces lockout', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({
      NODE_ENV: 'test',
      AUTH_MAX_FAILED_ATTEMPTS: '3',
      AUTH_LOCKOUT_SECONDS: '300',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Meera Nair',
        email: 'meera@example.com',
        mobile: '+919811122233',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });

    // Login via Indian mobile format without +91
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: '9811122233',
        password: 'Password@123',
      },
    });
    expect(loginRes.statusCode).toBe(200);
    const cookie1 = extractCookieValue(loginRes.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    // Logout revokes session so reusing cookie1 fails with 401
    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie1 },
      payload: {},
    });
    expect(logoutRes.statusCode).toBe(200);
    expect(logoutRes.json()).toEqual({ success: true, data: null, error: null });

    const afterLogoutRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie1 },
    });
    expect(afterLogoutRes.statusCode).toBe(401);

    // 3 failed attempts trigger 423 ACCOUNT_LOCKED
    for (let i = 0; i < 2; i += 1) {
      const bad = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin: CUSTOMER_ORIGIN },
        payload: { identifier: 'meera@example.com', password: 'WrongPassword@1' },
      });
      expect(bad.statusCode).toBe(401);
      expect(bad.json().error.code).toBe('INVALID_CREDENTIALS');
    }

    const lockedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'meera@example.com', password: 'WrongPassword@1' },
    });
    expect(lockedRes.statusCode).toBe(423);
    expect(lockedRes.json().error.code).toBe('ACCOUNT_LOCKED');
  });

  it('recovers password via hashed OTP and revokes all active customer sessions upon reset', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Rohan Das',
        email: 'rohan@example.com',
        mobile: '+919822334455',
        password: 'OldPassword@1',
        acceptedTerms: true,
      },
    });
    const oldLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'rohan@example.com', password: 'OldPassword@1' },
    });
    const oldCookie = extractCookieValue(oldLogin.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    const forgotRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'rohan@example.com' },
    });
    expect(forgotRes.statusCode).toBe(200);

    const otpEvent = harness.sentNotifications.find((n) => n.kind === 'customer_recovery');
    expect(otpEvent).toBeDefined();

    // Ensure OTP is stored hashed (never plaintext)
    const latestChallenge = harness.otpChallenges[harness.otpChallenges.length - 1]!;
    expect(latestChallenge.codeHash).not.toBe(otpEvent!.code);

    // Wrong OTP increments attempts and fails with 422
    const badOtp = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'rohan@example.com',
        verificationCode: '000000',
        newPassword: 'NewPassword@2',
      },
    });
    expect(badOtp.statusCode).toBe(422);

    // Valid OTP resets password and revokes old session
    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'rohan@example.com',
        verificationCode: otpEvent!.code,
        newPassword: 'NewPassword@2',
      },
    });
    expect(resetRes.statusCode).toBe(200);

    // Prior session must be immediately revoked
    const staleSessionRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/session',
      cookies: { [CUSTOMER_SESSION_COOKIE]: oldCookie },
    });
    expect(staleSessionRes.statusCode).toBe(401);

    // Old password rejected, new password works
    const oldLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'rohan@example.com', password: 'OldPassword@1' },
    });
    expect(oldLoginRes.statusCode).toBe(401);

    const newLoginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'rohan@example.com', password: 'NewPassword@2' },
    });
    expect(newLoginRes.statusCode).toBe(200);
  });

  it('blocks CSRF attacks with disallowed origins, missing origin on cookie mutations, or form content types', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'CSRF Tester',
        email: 'csrf@example.com',
        mobile: '+919833445566',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });
    const loginForCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'csrf@example.com', password: 'Password@123' },
    });
    const cookie = extractCookieValue(loginForCsrf.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    // 1. Disallowed cross-origin request rejected
    const evilOriginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: 'https://evil.example.com' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {},
    });
    expect(evilOriginRes.statusCode).toBe(403);
    expect(evilOriginRes.json().error.code).toBe('CSRF_ORIGIN_REJECTED');

    // 2. Cookie-bearing POST with no Origin or Referer rejected
    const missingOriginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {},
    });
    expect(missingOriginRes.statusCode).toBe(403);
    expect(missingOriginRes.json().error.code).toBe('CSRF_ORIGIN_REQUIRED');

    // 3. HTML form Content-Type rejected
    const formCsrfRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'content-type': 'application/x-www-form-urlencoded',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: 'a=1',
    });
    expect(formCsrfRes.statusCode).toBe(403);
    expect(formCsrfRes.json().error.code).toBe('CSRF_CONTENT_TYPE_REJECTED');
  });

  it('invalidates prior OTP challenges on re-issue, resets lockout after expiry, and clears stale cookies on logout when unconfigured', async () => {
    const harness = createInMemoryAuthHarness();
    const env = parseEnv({
      NODE_ENV: 'test',
      AUTH_MAX_FAILED_ATTEMPTS: '3',
      AUTH_LOCKOUT_SECONDS: '60',
    });
    const app = await buildApp({ env, logger: false, enableOpenApi: false, authDependencies: harness.deps });
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Security Edge Case',
        email: 'edge@example.com',
        mobile: '+919844556677',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });

    // Issue OTP #1 then OTP #2; OTP #1 must immediately become unusable
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'edge@example.com' },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'edge@example.com' },
    });

    const recoveryOtps = harness.sentNotifications.filter((n) => n.kind === 'customer_recovery');
    expect(recoveryOtps).toHaveLength(2);
    const oldOtp = recoveryOtps[0]!.code;
    const newOtp = recoveryOtps[1]!.code;

    const replayOldOtpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'edge@example.com',
        verificationCode: oldOtp,
        newPassword: 'UpdatedPassword@123',
      },
    });
    expect(replayOldOtpRes.statusCode).toBe(422);

    const validNewOtpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        identifier: 'edge@example.com',
        verificationCode: newOtp,
        newPassword: 'UpdatedPassword@123',
      },
    });
    expect(validNewOtpRes.statusCode).toBe(200);

    // Expired lockout window resets failedLoginAttempts baseline back to 1 instead of immediate re-lock
    const customer = (await harness.deps.customers.findByEmail('edge@example.com'))!;
    customer.failedLoginAttempts = 3;
    customer.lockedUntil = new Date(Date.now() - 10_000).toISOString();

    const firstFailureAfterLockExpiry = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'edge@example.com', password: 'WrongPassword@1' },
    });
    expect(firstFailureAfterLockExpiry.statusCode).toBe(401);
    expect(customer.failedLoginAttempts).toBe(1);
    expect(customer.lockedUntil).toBeNull();

    // Logout when Supabase is unconfigured still clears stale cookies cleanly
    const unconfiguredApp = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(unconfiguredApp);

    const staleLogoutRes = await unconfiguredApp.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: 'stale-token-value' },
      payload: {},
    });
    expect(staleLogoutRes.statusCode).toBe(200);
    const clearedHeader = String(staleLogoutRes.headers['set-cookie'] ?? '');
    expect(clearedHeader).toContain(`${CUSTOMER_SESSION_COOKIE}=;`);
    expect(clearedHeader).toContain('Path=/api/v1');
  });
});
