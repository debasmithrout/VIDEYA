import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';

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
): Promise<string> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { ...input, acceptedTerms: true },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: input.email, password: input.password },
  });
  return extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;
}

const VALID_ADDRESS = {
  fullName: 'Aarav Sharma',
  mobileNumber: '9876543210',
  houseFlatNumber: '402, Crest Residency',
  streetArea: '12th Main Road, Indiranagar',
  landmark: 'Near Metro Station',
  city: 'Bengaluru',
  state: 'Karnataka',
  pinCode: '560038',
  country: 'India',
  addressType: 'Home',
  isDefault: false,
  mapCoordinates: { lat: 12.9784, lng: 77.6408 },
};

describe('Customer Saved Addresses (/api/v1/customer/addresses)', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('rejects unauthenticated requests and fails closed when database is unconfigured', async () => {
    const authHarness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
    });
    appsToClose.push(app);

    const noAuth = await app.inject({ method: 'GET', url: '/api/v1/customer/addresses' });
    expect(noAuth.statusCode).toBe(401);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Unconfigured User',
      email: 'unconf@example.com',
      mobile: '+919800099999',
      password: 'Password@123',
    });

    const unconfRes = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/addresses',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(unconfRes.statusCode).toBe(503);
    expect(unconfRes.json().error.code).toBe('DATABASE_SERVICE_UNCONFIGURED');
  });

  it('creates, lists, retrieves, updates, switches default, and deletes addresses with consistent default invariant', async () => {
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

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Aarav Sharma',
      email: 'aarav@example.com',
      mobile: '+919876543210',
      password: 'Password@123',
    });

    // First address auto-becomes default even when isDefault: false
    const create1 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: VALID_ADDRESS,
    });
    expect(create1.statusCode).toBe(201);
    const addr1 = create1.json().data;
    expect(addr1.isDefault).toBe(true);
    expect(addr1.mobileNumber).toBe('+919876543210');

    // Create second address with isDefault: true -> atomically clears addr1.isDefault
    const create2 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        ...VALID_ADDRESS,
        fullName: 'Aarav Office',
        addressType: 'Work',
        pinCode: '400001',
        city: 'Mumbai',
        state: 'Maharashtra',
        isDefault: true,
      },
    });
    expect(create2.statusCode).toBe(201);
    const addr2 = create2.json().data;
    expect(addr2.isDefault).toBe(true);

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/addresses',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(listRes.statusCode).toBe(200);
    const listed = listRes.json().data as Array<{ id: string; isDefault: boolean }>;
    expect(listed).toHaveLength(2);
    expect(listed.find((a) => a.id === addr1.id)?.isDefault).toBe(false);
    expect(listed.find((a) => a.id === addr2.id)?.isDefault).toBe(true);

    // Retrieve individual address
    const getOne = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/addresses/${addr1.id}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(getOne.statusCode).toBe(200);
    expect(getOne.json().data.id).toBe(addr1.id);

    // Promote addr1 back via PATCH /:addressId/default
    const promote = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${addr1.id}/default`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {},
    });
    expect(promote.statusCode).toBe(200);
    expect(promote.json().data.isDefault).toBe(true);

    // Update city & PIN on addr2 via PATCH /:addressId
    const patchAddr2 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${addr2.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { pinCode: '400021', streetArea: 'Nariman Point Tower B' },
    });
    expect(patchAddr2.statusCode).toBe(200);
    expect(patchAddr2.json().data.pinCode).toBe('400021');

    // Deleting current default (addr1) promotes remaining addr2 to default automatically
    const delDefault = await app.inject({
      method: 'DELETE',
      url: `/api/v1/customer/addresses/${addr1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(delDefault.statusCode).toBe(200);

    const remainingList = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/addresses',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(remainingList.json().data).toHaveLength(1);
    expect(remainingList.json().data[0].id).toBe(addr2.id);
    expect(remainingList.json().data[0].isDefault).toBe(true);
  });

  it('rejects invalid Indian PIN codes, invalid mobiles, mass assignment, and cross-customer address access', async () => {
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

    const cookieA = await registerAndLoginCustomer(app, {
      fullName: 'Owner A',
      email: 'ownerA@example.com',
      mobile: '+919811100001',
      password: 'Password@123',
    });
    const cookieB = await registerAndLoginCustomer(app, {
      fullName: 'Attacker B',
      email: 'attackerB@example.com',
      mobile: '+919811100002',
      password: 'Password@123',
    });

    // Reject invalid Indian PIN starting with 0 or wrong length
    for (const badPin of ['012345', '5600', 'ABCDEF']) {
      const badPinRes = await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
        payload: { ...VALID_ADDRESS, pinCode: badPin },
      });
      expect(badPinRes.statusCode).toBe(400);
    }

    // Reject invalid mobile & mass-assigned customerId
    const badMobileRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
      payload: { ...VALID_ADDRESS, mobileNumber: '999' },
    });
    expect(badMobileRes.statusCode).toBe(400);

    const massAssignRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
      payload: { ...VALID_ADDRESS, customerId: 'forged-customer-id' },
    });
    expect(massAssignRes.statusCode).toBe(400);

    // Create valid address owned by Customer A
    const createA = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
      payload: VALID_ADDRESS,
    });
    const addrIdA = createA.json().data.id as string;

    // Customer B cannot read, update, promote, or delete Customer A's address
    const getB = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/addresses/${addrIdA}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
    });
    expect(getB.statusCode).toBe(404);

    const patchB = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${addrIdA}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
      payload: { city: 'Hijacked' },
    });
    expect(patchB.statusCode).toBe(404);

    const delB = await app.inject({
      method: 'DELETE',
      url: `/api/v1/customer/addresses/${addrIdA}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
    });
    expect(delB.statusCode).toBe(404);
  });
});
