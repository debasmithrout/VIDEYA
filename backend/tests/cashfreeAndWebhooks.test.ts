import { createHmac } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { GatewayTimeoutError, BadGatewayError } from '../src/utils/errors.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';
const TEST_CF_SECRET = 'cf_test_secret_key_for_hmac_verification_only';

function buildPhase4TestEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    CASHFREE_APP_ID: 'cf_test_app_12345',
    CASHFREE_SECRET_KEY: TEST_CF_SECRET,
    CASHFREE_ENV: 'TEST',
    CASHFREE_WEBHOOK_TOLERANCE_SECONDS: '300',
  });
}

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

function signCashfreeWebhook(rawBody: string, timestampMs: string, secret = TEST_CF_SECRET): string {
  return createHmac('sha256', secret)
    .update(`${timestampMs}${rawBody}`, 'utf8')
    .digest('base64');
}

async function createPendingCashfreeOrder(
  app: Awaited<ReturnType<typeof buildApp>>,
  email: string,
  mobile: string,
  idemKey: string
): Promise<{ cookie: string; orderId: string; gatewayOrderRef: string; amountInr: number }> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Payment Buyer',
      email,
      mobile,
      password: 'Password@123',
      acceptedTerms: true,
    },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: email, password: 'Password@123' },
  });
  const cookie = extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

  const addrRes = await app.inject({
    method: 'POST',
    url: '/api/v1/customer/addresses',
    headers: { origin: CUSTOMER_ORIGIN },
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    payload: {
      fullName: 'Payment Buyer',
      mobileNumber: mobile,
      houseFlatNumber: '99 Linking Road',
      streetArea: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400050',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
  });
  const addressId = addrRes.json().data.id as string;

  const submit = await app.inject({
    method: 'POST',
    url: '/api/v1/checkout/orders',
    headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': idemKey },
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    payload: {
      addressId,
      paymentMethod: 'cashfree_online',
      acceptedTerms: true,
      items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
    },
  });
  expect(submit.statusCode).toBe(201);
  const orderId = submit.json().data.orderId as string;

  const orderDetail = await app.inject({
    method: 'GET',
    url: `/api/v1/customer/orders/${orderId}`,
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
  });

  return {
    cookie,
    orderId,
    gatewayOrderRef: '',
    amountInr: orderDetail.json().data.billing.finalPayableInr as number,
  };
}

describe('Cashfree Payments, Server Verification & Webhook Security', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('compensates and releases reserved stock when Cashfree initiation times out or fails', async () => {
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

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Timeout User',
        email: 'timeout@example.com',
        mobile: '+919820088801',
        password: 'Password@123',
        acceptedTerms: true,
      },
    });
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'timeout@example.com', password: 'Password@123' },
    });
    const cookie = extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

    const addrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/addresses',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        fullName: 'Timeout User',
        mobileNumber: '+919820088801',
        houseFlatNumber: '12 PG Road',
        streetArea: 'Camp',
        city: 'Pune',
        state: 'Maharashtra',
        pinCode: '411001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
    });
    const addressId = addrRes.json().data.id as string;

    const variantM = p3Harness.productsById
      .get('prod-vdy-01')!
      .variants.find((v) => v.id === 'var-coat-m-navy')!;
    expect(variantM.stockQty).toBe(8);

    // 1. Mock Cashfree timeout -> 504 + stock MUST return back to 8
    p4Harness.setMockCreateOrderImpl(async () => {
      throw new GatewayTimeoutError('Cashfree request timed out');
    });

    const timeoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_cf_timeout_123' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 2 }],
      },
    });
    expect(timeoutRes.statusCode).toBe(504);
    expect(timeoutRes.json().error.code).toBe('PAYMENT_PROVIDER_TIMEOUT');
    expect(variantM.stockQty).toBe(8);

    // 2. Mock Cashfree 5xx -> 502 + stock MUST return back to 8
    p4Harness.setMockCreateOrderImpl(async () => {
      throw new BadGatewayError('Cashfree gateway returned HTTP 502');
    });

    const failRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_cf_failure_123' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 2 }],
      },
    });
    expect(failRes.statusCode).toBe(502);
    expect(variantM.stockQty).toBe(8);
  });

  it('verifies Cashfree webhook raw-body HMAC signatures, rejects tampered/replayed/mismatched webhooks, deduplicates duplicates, and ignores out-of-order downgrades', async () => {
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

    const created = await createPendingCashfreeOrder(
      app,
      'webhook@example.com',
      '+919820077701',
      'chk_wh_test_0001'
    );
    const storedOrder = p4Harness.ordersById.get(created.orderId)!;
    const nowTs = String(Date.now());

    const validBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      event_time: new Date().toISOString(),
      data: {
        order: {
          order_id: storedOrder.gatewayOrderRef,
          order_amount: created.amountInr,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_987654',
          payment_status: 'SUCCESS',
          payment_amount: created.amountInr,
          payment_currency: 'INR',
        },
      },
    });

    // 1. Invalid signature rejected with 401
    const invalidSigRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': nowTs,
        'x-webhook-signature': 'tampered-invalid-signature',
      },
      payload: validBody,
    });
    expect(invalidSigRes.statusCode).toBe(401);
    expect(invalidSigRes.json().error.code).toBe('WEBHOOK_SIGNATURE_INVALID');

    // 2. Replayed stale timestamp (> 300s) rejected with 401
    const staleTs = String(Date.now() - 10 * 60 * 1000);
    const staleSig = signCashfreeWebhook(validBody, staleTs);
    const staleRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': staleTs,
        'x-webhook-signature': staleSig,
      },
      payload: validBody,
    });
    expect(staleRes.statusCode).toBe(401);

    // 3. Valid signature for tampered amount fails 422 PAYMENT_VERIFICATION_MISMATCH
    const tamperedAmountBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: storedOrder.gatewayOrderRef,
          order_amount: 1, // forged lower amount
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_tampered',
          payment_status: 'SUCCESS',
          payment_amount: 1,
          payment_currency: 'INR',
        },
      },
    });
    const tamperedAmountRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': nowTs,
        'x-webhook-signature': signCashfreeWebhook(tamperedAmountBody, nowTs),
      },
      payload: tamperedAmountBody,
    });
    expect(tamperedAmountRes.statusCode).toBe(422);
    expect(tamperedAmountRes.json().error.code).toBe('PAYMENT_VERIFICATION_MISMATCH');
    expect(p4Harness.ordersById.get(created.orderId)!.paymentStatus).toBe('pending');

    // 4. Genuine signed webhook confirms payment, commits stock, and issues invoice
    const genuineRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': nowTs,
        'x-webhook-signature': signCashfreeWebhook(validBody, nowTs),
      },
      payload: validBody,
    });
    expect(genuineRes.statusCode).toBe(200);
    expect(genuineRes.json().data).toEqual({
      received: true,
      duplicate: false,
      processed: true,
      orderId: created.orderId,
    });

    const afterPaid = p4Harness.ordersById.get(created.orderId)!;
    expect(afterPaid.orderStatus).toBe('confirmed');
    expect(afterPaid.paymentStatus).toBe('paid');
    expect(afterPaid.reservationStatus).toBe('committed');
    expect(afterPaid.invoiceAvailable).toBe(true);

    // Customer can now fetch issued GST invoice summary
    const invoiceRes = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${created.orderId}/invoice`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: created.cookie },
    });
    expect(invoiceRes.statusCode).toBe(200);
    expect(invoiceRes.json().data.invoiceNumber).toMatch(/^INV-/);

    // 5. Duplicate event is safely ignored idempotently
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': nowTs,
        'x-webhook-signature': signCashfreeWebhook(validBody, nowTs),
      },
      payload: validBody,
    });
    expect(dupRes.statusCode).toBe(200);
    expect(dupRes.json().data).toEqual({
      received: true,
      duplicate: true,
      processed: false,
    });

    // 6. Out-of-order failure webhook cannot downgrade already-confirmed order
    const outOfOrderFailBody = JSON.stringify({
      type: 'PAYMENT_FAILED_WEBHOOK',
      data: {
        order: {
          order_id: storedOrder.gatewayOrderRef,
          order_amount: created.amountInr,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_earlier_fail',
          payment_status: 'FAILED',
          payment_amount: created.amountInr,
          payment_currency: 'INR',
          payment_message: 'Bank declined earlier attempt',
        },
      },
    });
    const outOfOrderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': nowTs,
        'x-webhook-signature': signCashfreeWebhook(outOfOrderFailBody, nowTs),
      },
      payload: outOfOrderFailBody,
    });
    expect(outOfOrderRes.statusCode).toBe(200);
    expect(p4Harness.ordersById.get(created.orderId)!.orderStatus).toBe('confirmed');
    expect(p4Harness.ordersById.get(created.orderId)!.paymentStatus).toBe('paid');
  });

  it('reconciles active /checkout/payments/verify mismatches, retries failed payments safely, and guards delayed success against overselling', async () => {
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

    const created = await createPendingCashfreeOrder(
      app,
      'verify-flow@example.com',
      '+919820066601',
      'chk_verify_flow_1'
    );
    const order = p4Harness.ordersById.get(created.orderId)!;

    // 1. Wrong currency USD detected on /checkout/payments/verify -> 422
    p4Harness.setMockFetchStatusImpl(async (ref) => ({
      gatewayOrderRef: ref,
      cfOrderId: 'cf_123',
      cfPaymentId: 'pay_usd',
      orderAmountPaise: order.billing.finalPayablePaise,
      orderCurrency: 'USD',
      paymentStatus: 'PAID',
    }));

    const currencyMismatch = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/payments/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: created.cookie },
      payload: { orderId: created.orderId },
    });
    expect(currencyMismatch.statusCode).toBe(422);
    expect(currencyMismatch.json().error.code).toBe('PAYMENT_VERIFICATION_MISMATCH');

    // 2. FAILED verification releases stock & marks order failed
    p4Harness.setMockFetchStatusImpl(async (ref) => ({
      gatewayOrderRef: ref,
      cfOrderId: 'cf_123',
      cfPaymentId: 'pay_fail',
      orderAmountPaise: order.billing.finalPayablePaise,
      orderCurrency: 'INR',
      paymentStatus: 'FAILED',
      paymentMessage: 'Insufficient funds',
    }));

    const failVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/payments/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: created.cookie },
      payload: { orderId: created.orderId },
    });
    expect(failVerify.statusCode).toBe(200);
    expect(failVerify.json().data.verified).toBe(false);
    expect(failVerify.json().data.paymentStatus).toBe('failed');
    expect(p4Harness.ordersById.get(created.orderId)!.reservationStatus).toBe('released');

    // 3. Customer retries failed payment while stock is back (12) -> succeeds & re-reserves!
    const retryRes = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${created.orderId}/retry-payment`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: created.cookie },
      payload: {},
    });
    expect(retryRes.statusCode).toBe(200);
    expect(retryRes.json().data.paymentSessionId).toMatch(/^session_/);
    expect(p4Harness.ordersById.get(created.orderId)!.reservationStatus).toBe('reserved');

    // 4. Genuine PAID verification completes order cleanly
    p4Harness.setMockFetchStatusImpl(async (ref) => ({
      gatewayOrderRef: ref,
      cfOrderId: 'cf_123',
      cfPaymentId: 'pay_success_final',
      orderAmountPaise: order.billing.finalPayablePaise,
      orderCurrency: 'INR',
      paymentStatus: 'PAID',
    }));

    const paidVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/payments/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: created.cookie },
      payload: { orderId: created.orderId },
    });
    expect(paidVerify.statusCode).toBe(200);
    expect(paidVerify.json().data.verified).toBe(true);
    expect(paidVerify.json().data.paymentStatus).toBe('paid');
    expect(paidVerify.json().data.invoiceNumber).toMatch(/^INV-/);

    // 5. Delayed PAID callback after another failed order ran out of stock sets refund_required instead of overselling
    const second = await createPendingCashfreeOrder(
      app,
      'delayed@example.com',
      '+919820066602',
      'chk_delayed_1'
    );
    const secondStored = p4Harness.ordersById.get(second.orderId)!;
    // Fail second order (releases 1 knit back), then deplete remaining knit stock to 0
    await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${second.orderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: second.cookie },
      payload: {},
    });
    p3Harness.productsById
      .get('prod-vdy-02')!
      .variants.find((v) => v.id === 'var-knit-s-ivory')!.stockQty = 0;

    // Retrying payment must now reject 409 INSUFFICIENT_STOCK
    // First simulate order in failed state with released stock
    const retrySoldOut = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${second.orderId}/retry-payment`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: second.cookie },
      payload: {},
    });
    expect(retrySoldOut.statusCode).toBe(409);

    // Late webhook arrives for cancelled & depleted order -> never oversells, flags refund_required!
    const latePaidBody = JSON.stringify({
      type: 'PAYMENT_SUCCESS_WEBHOOK',
      data: {
        order: {
          order_id: secondStored.gatewayOrderRef,
          order_amount: second.amountInr,
          order_currency: 'INR',
        },
        payment: {
          cf_payment_id: 'cf_pay_late_after_cancel',
          payment_status: 'SUCCESS',
          payment_amount: second.amountInr,
          payment_currency: 'INR',
        },
      },
    });
    const ts = String(Date.now());
    const lateWebhookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(latePaidBody, ts),
      },
      payload: latePaidBody,
    });
    expect(lateWebhookRes.statusCode).toBe(200);
    const updatedSecond = p4Harness.ordersById.get(second.orderId)!;
    expect(updatedSecond.paymentStatus).toBe('paid');
    expect(updatedSecond.orderStatus).toBe('cancelled');
    expect(updatedSecond.invoiceAvailable).toBe(false);
    expect(updatedSecond.invoiceNumber).toBeNull();
    expect(
      Array.from(p4Harness.outboxEventsById.values()).some(
        (ev) => ev.aggregateId === second.orderId && ev.eventType === 'order_refund_required'
      )
    ).toBe(true);
    expect(
      p3Harness.productsById
        .get('prod-vdy-02')!
        .variants.find((v) => v.id === 'var-knit-s-ivory')!.stockQty
    ).toBe(0);
  });
});
