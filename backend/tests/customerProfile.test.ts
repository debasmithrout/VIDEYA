import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';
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

async function registerAndLoginCustomer(
  app: Awaited<ReturnType<typeof buildApp>>,
  input: { fullName: string; email: string; mobile: string; password: string }
): Promise<{ id: string; cookie: string }> {
  const reg = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { ...input, acceptedTerms: true },
  });
  expect(reg.statusCode).toBe(201);
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: input.email, password: input.password },
  });
  expect(login.statusCode).toBe(200);
  return {
    id: reg.json().data.user.id as string,
    cookie: extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!,
  };
}

describe('Customer Profile Module (/api/v1/customer/profile)', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('rejects unauthenticated and wrong-portal (Admin) access to /customer/profile', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    authHarness.seedAdminStaff({
      id: 'adm-owner-01',
      name: 'Owner',
      email: 'owner@videya.in',
      password: 'OwnerPassword@2026',
      role: 'OWNER',
      active: true,
    });

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const noAuthGet = await app.inject({ method: 'GET', url: '/api/v1/customer/profile' });
    expect(noAuthGet.statusCode).toBe(401);

    const noAuthPatch = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { fullName: 'Blocked Update' },
    });
    expect(noAuthPatch.statusCode).toBe(401);

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner@videya.in', password: 'OwnerPassword@2026' },
    });
    const adminCookie = extractCookieValue(adminLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const adminToCustomer = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/profile',
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
    });
    expect(adminToCustomer.statusCode).toBe(401);
  });

  it('retrieves authenticated customer profile and updates permitted fields while respecting verification state', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const { id: custId, cookie } = await registerAndLoginCustomer(app, {
      fullName: 'Ananya Verma',
      email: 'ananya@example.com',
      mobile: '9876543210',
      password: 'Password@123',
    });

    // Simulate pre-verified email & mobile
    const stored = authHarness.customersById.get(custId)!;
    stored.emailVerified = true;
    stored.mobileVerified = true;

    const getRes = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/profile',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(getRes.statusCode).toBe(200);
    expect(getRes.json().data).toEqual({
      id: custId,
      fullName: 'Ananya Verma',
      email: 'ananya@example.com',
      mobile: '+919876543210',
      avatarUrl: null,
      emailVerified: true,
      mobileVerified: true,
      joinedAt: expect.any(String),
    });

    // Updating only fullName + same mobile preserves mobileVerified: true and emailVerified: true
    const patchSameMobile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        fullName: 'Ananya S. Verma',
        mobile: '+919876543210',
        avatarUrl: 'https://res.cloudinary.com/videya/image/upload/v1/avatar.jpg',
      },
    });
    expect(patchSameMobile.statusCode).toBe(200);
    expect(patchSameMobile.json().data).toMatchObject({
      fullName: 'Ananya S. Verma',
      mobile: '+919876543210',
      avatarUrl: 'https://res.cloudinary.com/videya/image/upload/v1/avatar.jpg',
      emailVerified: true,
      mobileVerified: true,
    });

    // Changing mobile number normalizes to E.164 and resets mobileVerified = false
    const patchNewMobile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        mobile: '9811122299',
      },
    });
    expect(patchNewMobile.statusCode).toBe(200);
    expect(patchNewMobile.json().data).toMatchObject({
      mobile: '+919811122299',
      emailVerified: true,
      mobileVerified: false,
    });

    // Changing email normalizes lowercase and resets emailVerified = false
    const patchNewEmail = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        email: '  Ananya.New@Example.COM ',
      },
    });
    expect(patchNewEmail.statusCode).toBe(200);
    expect(patchNewEmail.json().data).toMatchObject({
      email: 'ananya.new@example.com',
      emailVerified: false,
    });
  });

  it('rejects protected field mass assignment, unsafe avatar URLs, invalid data, and enforces customer isolation', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const custA = await registerAndLoginCustomer(app, {
      fullName: 'Customer Alpha',
      email: 'alpha@example.com',
      mobile: '+919800011111',
      password: 'Password@123',
    });
    const custB = await registerAndLoginCustomer(app, {
      fullName: 'Customer Beta',
      email: 'beta@example.com',
      mobile: '+919800022222',
      password: 'Password@123',
    });

    // Customer A cannot escalate role, forge verification, or swap ID
    const massAssignRole = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custA.cookie },
      payload: {
        fullName: 'Hacker',
        role: 'OWNER',
      },
    });
    expect(massAssignRole.statusCode).toBe(400);
    expect(massAssignRole.json().error.code).toBe('VALIDATION_ERROR');

    const massAssignVerified = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custA.cookie },
      payload: {
        emailVerified: true,
        id: custB.id,
      },
    });
    expect(massAssignVerified.statusCode).toBe(400);

    // Reject javascript: XSS URL in avatarUrl
    const unsafeAvatar = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custA.cookie },
      payload: {
        avatarUrl: 'javascript:alert(1)',
      },
    });
    expect(unsafeAvatar.statusCode).toBe(400);

    // Reject invalid mobile
    const badMobile = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custA.cookie },
      payload: {
        mobile: '12345',
      },
    });
    expect(badMobile.statusCode).toBe(400);

    // Customer B cannot take Customer A's unique email or mobile
    const dupConflict = await app.inject({
      method: 'PATCH',
      url: '/api/v1/customer/profile',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custB.cookie },
      payload: {
        mobile: '+919800011111',
      },
    });
    expect(dupConflict.statusCode).toBe(409);
    expect(dupConflict.json().error.code).toBe('ACCOUNT_EXISTS');

    // Customer B only reads Customer B profile
    const betaProfile = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/profile',
      cookies: { [CUSTOMER_SESSION_COOKIE]: custB.cookie },
    });
    expect(betaProfile.statusCode).toBe(200);
    expect(betaProfile.json().data.id).toBe(custB.id);
    expect(betaProfile.json().data.email).toBe('beta@example.com');
  });
});
