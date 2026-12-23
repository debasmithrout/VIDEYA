import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { OrderService } from '../src/modules/orders/service.js';
import { assertValidOrderTransition } from '../src/modules/orders/stateMachine.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';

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

function buildPhase4TestEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    CASHFREE_APP_ID: 'cf_test_app_12345',
    CASHFREE_SECRET_KEY: 'cf_test_secret_key_for_hmac_verification_only',
    CASHFREE_ENV: 'TEST',
  });
}

async function setupCustomer(
  app: Awaited<ReturnType<typeof buildApp>>,
  input: { fullName: string; email: string; mobile: string }
): Promise<{ cookie: string; addressId: string }> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { ...input, password: 'Password@123', acceptedTerms: true },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: input.email, password: 'Password@123' },
  });
  const cookie = extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

  const addrRes = await app.inject({
    method: 'POST',
    url: '/api/v1/customer/addresses',
    headers: { origin: CUSTOMER_ORIGIN },
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    payload: {
      fullName: input.fullName,
      mobileNumber: input.mobile,
      houseFlatNumber: '101 Marine Drive',
      streetArea: 'Churchgate',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400020',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
  });
  return { cookie, addressId: addrRes.json().data.id as string };
}

describe('Orders, Immutable Snapshots, Inventory Concurrency & Checkout Idempotency', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('creates order with frozen snapshots & GST, preserves history after catalog edits, and enforces customer isolation', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const userA = await setupCustomer(app, {
      fullName: 'Aarav Buyer',
      email: 'aarav-ord@example.com',
      mobile: '+919820010001',
    });
    const userB = await setupCustomer(app, {
      fullName: 'Other Customer',
      email: 'other-ord@example.com',
      mobile: '+919820010002',
    });

    const submitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_order_snapshot_001',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {
        addressId: userA.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 2 }],
      },
    });

    expect(submitRes.statusCode).toBe(201);
    const created = submitRes.json().data;
    expect(created.submissionState).toBe('payment_pending');
    expect(created.paymentSessionId).toMatch(/^session_/);

    // Stock reserved from 8 -> 6 atomically
    const coat = p3Harness.productsById.get('prod-vdy-01')!;
    expect(coat.variants.find((v) => v.id === 'var-coat-m-navy')!.stockQty).toBe(6);

    // Mutate catalog price & title & archive product + update address AFTER purchase
    coat.priceInr = 25000;
    coat.title = 'Mutated Future Title';
    coat.status = 'archived';

    // User A reads historical order -> values remain frozen from purchase time, cost_price_inr absent
    const detailA = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${created.orderId}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
    });
    expect(detailA.statusCode).toBe(200);
    expect(detailA.body).not.toContain('cost_price_inr');
    const orderDto = detailA.json().data;
    expect(orderDto.items[0].title).toBe('Merino Double-Breasted Overcoat');
    expect(orderDto.items[0].unitPriceInr).toBe(18990);
    expect(orderDto.billing.finalPayableInr).toBe(37980 + 49);

    // Invoice is not available until payment is confirmed
    const unpaidInv = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${created.orderId}/invoice`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
    });
    expect(unpaidInv.statusCode).toBe(409);
    expect(unpaidInv.json().error.code).toBe('INVOICE_NOT_AVAILABLE');

    // User B & unauthenticated users cannot read or cancel User A's order
    const unauthRes = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${created.orderId}`,
    });
    expect(unauthRes.statusCode).toBe(401);

    const crossGet = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${created.orderId}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: userB.cookie },
    });
    expect(crossGet.statusCode).toBe(404);

    const crossCancel = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${created.orderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userB.cookie },
      payload: {},
    });
    expect(crossCancel.statusCode).toBe(404);

    // User A cancels order -> stock restored from 6 -> 8 exactly once
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${created.orderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {},
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.orderStatus).toBe('cancelled');
    expect(coat.variants.find((v) => v.id === 'var-coat-m-navy')!.stockQty).toBe(8);
    expect(p4Harness.stockReleaseCountByOrderId.get(created.orderId)).toBe(1);

    // Second cancel attempt rejected by state machine (cancelled -> cancelled invalid), no double release
    const secondCancel = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${created.orderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {},
    });
    expect(secondCancel.statusCode).toBe(409);
    expect(secondCancel.json().error.code).toBe('INVALID_ORDER_TRANSITION');
    expect(coat.variants.find((v) => v.id === 'var-coat-m-navy')!.stockQty).toBe(8);
    expect(p4Harness.stockReleaseCountByOrderId.get(created.orderId)).toBe(1);
  });

  it('enforces strict checkout idempotency for replay, conflict, and concurrent submissions', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const user = await setupCustomer(app, {
      fullName: 'Idemp Tester',
      email: 'idemp@example.com',
      mobile: '+919820010003',
    });

    const payload = {
      addressId: user.addressId,
      paymentMethod: 'cashfree_online' as const,
      acceptedTerms: true as const,
      items: [{ productId: 'prod-vdy-01', size: 'M' as const, colorName: 'Midnight Navy', quantity: 1 }],
    };

    // Concurrent duplicate submission while payment initiation is in flight -> [201, 409 IDEMPOTENCY_IN_PROGRESS] and ONLY 1 order
    p4Harness.setMockCreateOrderImpl(async (input) => {
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        cfOrderId: 'cf_delayed_mock',
        gatewayOrderRef: input.gatewayOrderRef,
        paymentSessionId: 'session_delayed_mock',
        paymentGatewayUrl: null,
        orderStatus: 'ACTIVE',
      };
    });

    const [r1, r2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_idemp_concurrent_1' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
        payload,
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_idemp_concurrent_1' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
        payload,
      }),
    ]);

    const statuses = [r1.statusCode, r2.statusCode].sort();
    expect(statuses).toEqual([201, 409]);
    expect(p4Harness.ordersById.size).toBe(1);

    // Repeating same key & payload after completion replays stored 200 result
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_idemp_concurrent_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload,
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().data.orderId).toBe(
      (r1.statusCode === 201 ? r1 : r2).json().data.orderId
    );
    expect(p4Harness.ordersById.size).toBe(1);

    // Reusing same key with DIFFERENT quantity rejects with 409 IDEMPOTENCY_KEY_CONFLICT
    const conflict = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_idemp_concurrent_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: {
        ...payload,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 2 }],
      },
    });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().error.code).toBe('IDEMPOTENCY_KEY_CONFLICT');
  });

  it('prevents overselling under concurrent checkout competition and expires stale pending reservations safely', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const user1 = await setupCustomer(app, {
      fullName: 'Race One',
      email: 'race1@example.com',
      mobile: '+919820010011',
    });
    const user2 = await setupCustomer(app, {
      fullName: 'Race Two',
      email: 'race2@example.com',
      mobile: '+919820010012',
    });

    // var-coat-l-navy has ONLY 2 units in stock. Both users try to buy 2 concurrently!
    const [res1, res2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_race_user1_1234' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: user1.cookie },
        payload: {
          addressId: user1.addressId,
          paymentMethod: 'cashfree_online',
          acceptedTerms: true,
          items: [{ productId: 'prod-vdy-01', size: 'L', colorName: 'Midnight Navy', quantity: 2 }],
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_race_user2_1234' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: user2.cookie },
        payload: {
          addressId: user2.addressId,
          paymentMethod: 'cashfree_online',
          acceptedTerms: true,
          items: [{ productId: 'prod-vdy-01', size: 'L', colorName: 'Midnight Navy', quantity: 2 }],
        },
      }),
    ]);

    const codes = [res1.statusCode, res2.statusCode].sort();
    expect(codes).toEqual([201, 409]);

    const variantL = p3Harness.productsById
      .get('prod-vdy-01')!
      .variants.find((v) => v.id === 'var-coat-l-navy')!;
    // Never goes negative!
    expect(variantL.stockQty).toBe(0);

    // Expiration worker releases stale pending reservation after expiresAt passes
    const orderService = new OrderService(p4Harness.deps.orderRepo);
    const futureIso = new Date(Date.now() + 20 * 60 * 1000).toISOString();
    const expiredResult = await orderService.expireStalePendingOrders(futureIso);
    expect(expiredResult.expiredCount).toBe(1);
    expect(variantL.stockQty).toBe(2);

    // State machine rejects backward transition
    expect(() => assertValidOrderTransition('delivered', 'payment_pending')).toThrow(
      /Invalid order state transition/i
    );
  });
});
