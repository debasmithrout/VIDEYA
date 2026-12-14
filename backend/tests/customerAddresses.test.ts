import { afterEach, describe, expect, it } from 'vitest';
import type { SupabaseClient } from '@supabase/supabase-js';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import type { CustomerAddressRepositoryPort } from '../src/modules/customer-addresses/ports.js';
import { SupabaseCustomerAddressRepository } from '../src/modules/customer-addresses/supabaseRepository.js';
import { ConflictError } from '../src/utils/errors.js';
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

  it('1-3: unsetting current default (isDefault: false) unsets old default FIRST, promotes replacement SECOND, and maintains <=1 default at every step', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    const trace: Array<{ op: string; defaultIds: string[] }> = [];

    const snapshotDefaults = () =>
      Array.from(p3Harness.addressesById.values())
        .filter((a) => a.isDefault)
        .map((a) => a.id);

    const trackedRepo: CustomerAddressRepositoryPort = {
      ...p3Harness.deps.addressRepo,
      createAddress: async (customerId, input) => {
        const res = await p3Harness.deps.addressRepo.createAddress(customerId, input);
        const defaultIds = snapshotDefaults();
        trace.push({ op: `createAddress(${res.id},isDefault=${input.isDefault})`, defaultIds });
        expect(defaultIds.length).toBeLessThanOrEqual(1);
        return res;
      },
      updateAddressForCustomer: async (addressId, customerId, patch) => {
        const res = await p3Harness.deps.addressRepo.updateAddressForCustomer(
          addressId,
          customerId,
          patch
        );
        const defaultIds = snapshotDefaults();
        trace.push({
          op: `updateAddressForCustomer(${addressId},isDefault=${String(patch.isDefault)})`,
          defaultIds,
        });
        expect(defaultIds.length).toBeLessThanOrEqual(1);
        return res;
      },
      unsetDefaultAddresses: async (customerId) => {
        await p3Harness.deps.addressRepo.unsetDefaultAddresses(customerId);
        const defaultIds = snapshotDefaults();
        trace.push({ op: 'unsetDefaultAddresses', defaultIds });
        expect(defaultIds.length).toBeLessThanOrEqual(1);
      },
    };

    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test' }),
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: { ...p3Harness.deps, addressRepo: trackedRepo },
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Meera Nair',
      email: 'meera@example.com',
      mobile: '+919822200001',
      password: 'Password@123',
    });

    const a1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: 'Home Primary', isDefault: true },
      })
    ).json().data as { id: string; isDefault: boolean };

    const a2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: 'Office Secondary', isDefault: false },
      })
    ).json().data as { id: string; isDefault: boolean };

    const a3 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: 'Newest Replacement', isDefault: false },
      })
    ).json().data as { id: string; isDefault: boolean };

    trace.length = 0;

    // Customer unsets current default (a1) via PATCH with isDefault: false
    const unsetRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${a1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { isDefault: false, city: 'Mysuru' },
    });

    expect(unsetRes.statusCode).toBe(200);
    expect(unsetRes.json().data.isDefault).toBe(false);
    expect(unsetRes.json().data.city).toBe('Mysuru');

    // Exact step order: unset a1 FIRST (0 defaults briefly), then promote newest a3 SECOND
    expect(trace.map((step) => step.op)).toEqual([
      `updateAddressForCustomer(${a1.id},isDefault=false)`,
      `updateAddressForCustomer(${a3.id},isDefault=true)`,
    ]);
    expect(trace[0].defaultIds).toEqual([]);
    expect(trace[1].defaultIds).toEqual([a3.id]);

    const listAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/addresses',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    const finalAddresses = listAfter.json().data as Array<{ id: string; isDefault: boolean }>;
    expect(finalAddresses.filter((x) => x.isDefault).map((x) => x.id)).toEqual([a3.id]);
    expect(finalAddresses.find((x) => x.id === a2.id)?.isDefault).toBe(false);
  });

  it('3b: hardened in-memory repository throws SQLSTATE 23505 (uq_customer_addresses_one_default) if a duplicate default is written without unsetting first', async () => {
    const p3Harness = createInMemoryPhase3Harness();
    const customerId = 'cust-invariant-check';

    const first = await p3Harness.deps.addressRepo.createAddress(customerId, {
      ...VALID_ADDRESS,
      isDefault: true,
    });
    const second = await p3Harness.deps.addressRepo.createAddress(customerId, {
      ...VALID_ADDRESS,
      isDefault: false,
    });

    await expect(
      p3Harness.deps.addressRepo.createAddress(customerId, { ...VALID_ADDRESS, isDefault: true })
    ).rejects.toMatchObject({
      code: 'DEFAULT_ADDRESS_CONFLICT',
      sqlState: '23505',
      constraint: 'uq_customer_addresses_one_default',
    });

    await expect(
      p3Harness.deps.addressRepo.updateAddressForCustomer(second.id, customerId, {
        isDefault: true,
      })
    ).rejects.toMatchObject({
      code: 'DEFAULT_ADDRESS_CONFLICT',
      sqlState: '23505',
      constraint: 'uq_customer_addresses_one_default',
    });

    expect(p3Harness.addressesById.get(first.id)?.isDefault).toBe(true);
    expect(p3Harness.addressesById.get(second.id)?.isDefault).toBe(false);
  });

  it('4-6: switches default via PATCH isDefault:true, creates new default with prior unset, and updates non-default without disturbing default', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test' }),
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Rohan Verma',
      email: 'rohan@example.com',
      mobile: '+919822200002',
      password: 'Password@123',
    });

    // Scenario 5a: First address created with isDefault: false becomes default
    const a1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, isDefault: false },
      })
    ).json().data as { id: string; isDefault: boolean };
    expect(a1.isDefault).toBe(true);

    // Scenario 5b: Creating new address with isDefault: true unsets a1 cleanly first (zero 23505)
    const a2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: 'Rohan Work', isDefault: true },
      })
    ).json().data as { id: string; isDefault: boolean };
    expect(a2.isDefault).toBe(true);

    // Scenario 6a: Update non-default address omitting isDefault -> keeps a2 default
    const updateNonDefOmit = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${a1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { landmark: 'Beside Art Gallery' },
    });
    expect(updateNonDefOmit.statusCode).toBe(200);
    expect(updateNonDefOmit.json().data.isDefault).toBe(false);

    // Scenario 6b: Update non-default address explicitly passing isDefault: false -> keeps a2 default
    const updateNonDefFalse = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${a1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { isDefault: false, city: 'Hubballi' },
    });
    expect(updateNonDefFalse.statusCode).toBe(200);
    expect(updateNonDefFalse.json().data.isDefault).toBe(false);

    let listed = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/customer/addresses',
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      })
    ).json().data as Array<{ id: string; isDefault: boolean }>;
    expect(listed.filter((x) => x.isDefault).map((x) => x.id)).toEqual([a2.id]);

    // Scenario 4: Explicit switch back to a1 via PATCH /:addressId { isDefault: true }
    const switchRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${a1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { isDefault: true },
    });
    expect(switchRes.statusCode).toBe(200);
    expect(switchRes.json().data.isDefault).toBe(true);

    listed = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/customer/addresses',
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      })
    ).json().data as Array<{ id: string; isDefault: boolean }>;
    expect(listed.filter((x) => x.isDefault).map((x) => x.id)).toEqual([a1.id]);
  });

  it('7: customer with no eligible replacement keeps sole remaining address as default when PATCHing isDefault: false', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test' }),
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Sole Owner',
      email: 'sole@example.com',
      mobile: '+919822200003',
      password: 'Password@123',
    });

    const sole = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, isDefault: true },
      })
    ).json().data as { id: string; isDefault: boolean };

    const res = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${sole.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { isDefault: false, city: 'Pune' },
    });

    expect(res.statusCode).toBe(200);
    expect(res.json().data.isDefault).toBe(true);
    expect(res.json().data.city).toBe('Pune');
  });

  it('8: mid-transition failure when promoting replacement surfaces error cleanly and restores previous default state', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    let failPromotionOnce = true;

    const faultInjectedRepo: CustomerAddressRepositoryPort = {
      ...p3Harness.deps.addressRepo,
      updateAddressForCustomer: async (addressId, customerId, patch) => {
        if (failPromotionOnce && patch.isDefault === true) {
          const current = await p3Harness.deps.addressRepo.findByIdForCustomer(addressId, customerId);
          // Fail specifically when promoting replacement (which is currently non-default)
          if (current && !current.isDefault) {
            failPromotionOnce = false;
            throw new Error('Simulated transient Postgres timeout while promoting replacement.');
          }
        }
        return p3Harness.deps.addressRepo.updateAddressForCustomer(addressId, customerId, patch);
      },
    };

    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test' }),
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: { ...p3Harness.deps, addressRepo: faultInjectedRepo },
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Rollback Check',
      email: 'rollback@example.com',
      mobile: '+919822200004',
      password: 'Password@123',
    });

    const a1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, city: 'Original City', isDefault: true },
      })
    ).json().data as { id: string; isDefault: boolean };

    const a2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, city: 'Mumbai', isDefault: false },
      })
    ).json().data as { id: string; isDefault: boolean };

    // Simulate failure mid-transition during unset of a1 + promote of a2
    const failedRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/addresses/${a1.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { isDefault: false, city: 'Partially Mutated City' },
    });

    expect(failedRes.statusCode).toBe(500);
    expect(failedRes.json().success).toBe(false);

    // Compensating rollback restored a1 as default and kept city consistent (never 0 defaults)
    const listAfterFailure = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/addresses',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    const rows = listAfterFailure.json().data as Array<{
      id: string;
      isDefault: boolean;
      city: string;
    }>;
    expect(rows.filter((r) => r.isDefault).map((r) => r.id)).toEqual([a1.id]);
    expect(rows.find((r) => r.id === a1.id)?.city).toBe('Original City');
    expect(rows.find((r) => r.id === a2.id)?.isDefault).toBe(false);
  });

  it('9: serializes concurrent Promise.all default-address switches and unsets with zero 23505 conflicts', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    let maxDefaultsObserved = 0;

    const recordDefaults = () => {
      const count = Array.from(p3Harness.addressesById.values()).filter((a) => a.isDefault).length;
      if (count > maxDefaultsObserved) maxDefaultsObserved = count;
      expect(count).toBeLessThanOrEqual(1);
    };

    // Add artificial micro-yields to amplify interleaving if serialization were missing
    const delayTick = async () => new Promise<void>((resolve) => setTimeout(resolve, 2));

    const racyRepo: CustomerAddressRepositoryPort = {
      ...p3Harness.deps.addressRepo,
      createAddress: async (customerId, input) => {
        await delayTick();
        const res = await p3Harness.deps.addressRepo.createAddress(customerId, input);
        recordDefaults();
        return res;
      },
      updateAddressForCustomer: async (addressId, customerId, patch) => {
        await delayTick();
        const res = await p3Harness.deps.addressRepo.updateAddressForCustomer(
          addressId,
          customerId,
          patch
        );
        recordDefaults();
        return res;
      },
      unsetDefaultAddresses: async (customerId) => {
        await delayTick();
        await p3Harness.deps.addressRepo.unsetDefaultAddresses(customerId);
        recordDefaults();
      },
    };

    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test' }),
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: { ...p3Harness.deps, addressRepo: racyRepo },
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Concurrent User',
      email: 'concurrent@example.com',
      mobile: '+919822200005',
      password: 'Password@123',
    });

    const createdIds: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: `Address ${i}`, isDefault: i === 0 },
      });
      createdIds.push(res.json().data.id as string);
    }

    const responses = await Promise.all([
      app.inject({
        method: 'PATCH',
        url: `/api/v1/customer/addresses/${createdIds[0]}`,
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { isDefault: false },
      }),
      app.inject({
        method: 'PATCH',
        url: `/api/v1/customer/addresses/${createdIds[1]}/default`,
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: {},
      }),
      app.inject({
        method: 'PATCH',
        url: `/api/v1/customer/addresses/${createdIds[2]}`,
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { isDefault: true },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/customer/addresses',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: { ...VALID_ADDRESS, fullName: 'Concurrent New Default', isDefault: true },
      }),
    ]);

    for (const r of responses) {
      expect([200, 201]).toContain(r.statusCode);
    }
    expect(maxDefaultsObserved).toBe(1);

    const finalList = (
      await app.inject({
        method: 'GET',
        url: '/api/v1/customer/addresses',
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      })
    ).json().data as Array<{ id: string; isDefault: boolean }>;

    expect(finalList).toHaveLength(4);
    expect(finalList.filter((a) => a.isDefault)).toHaveLength(1);
  });

  it('SupabaseCustomerAddressRepository uses atomic RPC when deployed, falls back cleanly on PGRST202, and maps 23505 to ConflictError', async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];

    const mockRow = {
      id: 'addr-1',
      customer_id: 'cust-1',
      full_name: 'Aarav',
      mobile_number: '+919876543210',
      house_flat_number: '10',
      street_area: 'MG Road',
      landmark: null,
      city: 'Bengaluru',
      state: 'Karnataka',
      pin_code: '560001',
      country: 'India',
      address_type: 'Home',
      is_default: false,
      lat: null,
      lng: null,
      selected_location_label: null,
      created_at: '2026-12-12T00:00:00.000Z',
      updated_at: '2026-12-12T00:00:00.000Z',
    };

    const deployedClient = {
      rpc: (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        return {
          maybeSingle: async () => ({ data: mockRow, error: null }),
          single: async () => ({ data: mockRow, error: null }),
        };
      },
    } as unknown as SupabaseClient;

    const repoWithRpc = new SupabaseCustomerAddressRepository(deployedClient);
    const atomicRes = await repoWithRpc.updateAddressAtomic('addr-1', 'cust-1', {
      isDefault: false,
    });
    expect(atomicRes.executed).toBe(true);
    if (atomicRes.executed) {
      expect(atomicRes.result?.id).toBe('addr-1');
    }
    expect(rpcCalls[0]?.fn).toBe('update_customer_address_atomic');

    // Missing RPC (PGRST202) degrades cleanly to executed: false so service fallback runs
    const undeployedClient = {
      rpc: () => ({
        maybeSingle: async () => ({
          data: null,
          error: { code: 'PGRST202', message: 'Could not find the function' },
        }),
      }),
      from: () => ({
        update: () => ({
          eq: () => ({
            eq: () => ({
              select: () => ({
                maybeSingle: async () => ({
                  data: null,
                  error: {
                    code: '23505',
                    message:
                      'duplicate key value violates unique constraint "uq_customer_addresses_one_default"',
                  },
                }),
              }),
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const repoWithoutRpc = new SupabaseCustomerAddressRepository(undeployedClient);
    const fallbackFlag = await repoWithoutRpc.updateAddressAtomic('addr-1', 'cust-1', {
      isDefault: false,
    });
    expect(fallbackFlag).toEqual({ executed: false });

    await expect(
      repoWithoutRpc.updateAddressForCustomer('addr-1', 'cust-1', { isDefault: true })
    ).rejects.toBeInstanceOf(ConflictError);
  });
});
