import { createHmac } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { SupabaseCouponRepository } from '../src/modules/checkout/supabaseRepository.js';
import { SupabaseProductTaxRepository } from '../src/modules/gst/supabaseRepository.js';
import { OrderService } from '../src/modules/orders/service.js';
import { SupabaseOrderRepository } from '../src/modules/orders/supabaseRepository.js';
import { OutboxRelayWorker } from '../src/modules/outbox/worker.js';
import { SupabasePaymentRepository } from '../src/modules/payments/supabaseRepository.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';
const ADMIN_ORIGIN = 'http://localhost:5174';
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
  return createHmac('sha256', secret).update(`${timestampMs}${rawBody}`, 'utf8').digest('base64');
}

function buildWebhookPayload(params: {
  gatewayOrderRef: string;
  amountInr: number;
  cfPaymentId: string;
  type?: string;
  paymentStatus?: string;
}) {
  return JSON.stringify({
    type: params.type ?? 'PAYMENT_SUCCESS_WEBHOOK',
    event_time: new Date().toISOString(),
    data: {
      order: {
        order_id: params.gatewayOrderRef,
        order_amount: params.amountInr,
        order_currency: 'INR',
      },
      payment: {
        cf_payment_id: params.cfPaymentId,
        payment_status: params.paymentStatus ?? 'SUCCESS',
        payment_amount: params.amountInr,
        payment_currency: 'INR',
      },
    },
  });
}

async function setupCustomerAndAddress(
  app: Awaited<ReturnType<typeof buildApp>>,
  email: string,
  mobile: string
): Promise<{ cookie: string; customerId: string; addressId: string }> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Phase4 Tester',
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
  const customerId = (login.json().data.customer?.id ?? login.json().data.user?.id) as string;
  const cookie = extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

  const addrRes = await app.inject({
    method: 'POST',
    url: '/api/v1/customer/addresses',
    headers: { origin: CUSTOMER_ORIGIN },
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    payload: {
      fullName: 'Phase4 Tester',
      mobileNumber: mobile,
      houseFlatNumber: '22 Atelier Way',
      streetArea: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400050',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
  });
  return { cookie, customerId, addressId: addrRes.json().data.id as string };
}

describe('Phase 4 Finalization — Reconciliation, Coupons, Expiry/COD, Outbox, COGS & Tax Safety', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('1-3 & 14: reconciles Cashfree webhook + concurrent verify into 1 confirmation, 1 invoice, 1 outbox event, and deduplicates repeat webhooks', async () => {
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

    const user = await setupCustomerAndAddress(app, 'conc-pay@example.com', '+919820100001');
    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_conc_verify_wh_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: {
        addressId: user.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(submit.statusCode).toBe(201);
    const orderId = submit.json().data.orderId as string;
    const stored = p4Harness.ordersById.get(orderId)!;

    p4Harness.setMockFetchStatusImpl(async (ref) => ({
      gatewayOrderRef: ref,
      cfOrderId: 'cf_ord_conc_1',
      cfPaymentId: 'cf_pay_conc_1',
      orderAmountPaise: stored.billing.finalPayablePaise,
      orderCurrency: 'INR',
      paymentStatus: 'PAID',
    }));

    const webhookBody = buildWebhookPayload({
      gatewayOrderRef: stored.gatewayOrderRef,
      amountInr: stored.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_conc_1',
    });
    const ts = String(Date.now());

    // Scenario 3 & 14: Concurrent webhook + /checkout/payments/verify race
    const [whRes, verifyRes] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/cashfree',
        headers: {
          'content-type': 'application/json',
          'x-webhook-timestamp': ts,
          'x-webhook-signature': signCashfreeWebhook(webhookBody, ts),
        },
        payload: webhookBody,
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/payments/verify',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
        payload: { orderId },
      }),
    ]);

    expect(whRes.statusCode).toBe(200);
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.verified).toBe(true);

    const confirmed = p4Harness.ordersById.get(orderId)!;
    expect(confirmed.orderStatus).toBe('confirmed');
    expect(confirmed.paymentStatus).toBe('paid');
    expect(confirmed.reservationStatus).toBe('committed');
    expect(confirmed.invoiceNumber).toMatch(/^INV-/);
    const firstInvoice = confirmed.invoiceNumber;
    const firstIssuedAt = confirmed.invoiceIssuedAt;

    // Single confirmation outbox event only
    const outboxForOrder = Array.from(p4Harness.outboxEventsById.values()).filter(
      (ev) => ev.aggregateId === orderId && ev.eventType === 'order_confirmed'
    );
    expect(outboxForOrder).toHaveLength(1);

    // Scenario 2 & 14: Repeat webhook returns 200 duplicate=true and keeps invoice identical
    const dupWh = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(webhookBody, ts),
      },
      payload: webhookBody,
    });
    expect(dupWh.statusCode).toBe(200);
    expect(dupWh.json().data).toEqual({ received: true, duplicate: true, processed: false });

    const verifyAgain = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/payments/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: { orderId },
    });
    expect(verifyAgain.json().data.invoiceNumber).toBe(firstInvoice);
    expect(p4Harness.ordersById.get(orderId)!.invoiceIssuedAt).toBe(firstIssuedAt);
  });

  it('4: transient failure during webhook reconciliation does NOT insert webhook_events so retry succeeds', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    let failOnce = true;
    const realReconcile = p4Harness.deps.paymentRepo.reconcileCashfreePaymentAtomic;
    p4Harness.deps.paymentRepo.reconcileCashfreePaymentAtomic = async (input) => {
      if (failOnce) {
        failOnce = false;
        throw new Error('Transient Postgres deadlock or connection drop.');
      }
      return realReconcile(input);
    };

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const user = await setupCustomerAndAddress(app, 'transient-wh@example.com', '+919820100002');
    const submit = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_transient_wh_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: {
        addressId: user.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    const orderId = submit.json().data.orderId as string;
    const stored = p4Harness.ordersById.get(orderId)!;

    const webhookBody = buildWebhookPayload({
      gatewayOrderRef: stored.gatewayOrderRef,
      amountInr: stored.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_retry_wh_1',
    });
    const ts = String(Date.now());

    const failRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(webhookBody, ts),
      },
      payload: webhookBody,
    });
    expect(failRes.statusCode).toBe(500);
    // Crucial: webhook_events MUST still be empty so retry isn't dropped
    expect(p4Harness.webhookEvents.size).toBe(0);

    // Retry succeeds cleanly and records webhook_events
    const retryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(webhookBody, ts),
      },
      payload: webhookBody,
    });
    expect(retryRes.statusCode).toBe(200);
    expect(retryRes.json().data.processed).toBe(true);
    expect(p4Harness.webhookEvents.size).toBe(1);
    expect(p4Harness.ordersById.get(orderId)!.orderStatus).toBe('confirmed');
  });

  it('5-8: handles late payment after expiry (confirm vs stock/coupon short -> refund_required), post-cancel refund outbox, and duplicate cf_payment_id', async () => {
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

    const user1 = await setupCustomerAndAddress(app, 'late-ok@example.com', '+919820100003');
    const user2 = await setupCustomerAndAddress(app, 'late-cancel@example.com', '+919820100004');
    const user3 = await setupCustomerAndAddress(app, 'late-coupon-short@example.com', '+919820100005');

    // Scenario 5: Late payment after online expiry when stock + coupon are STILL available -> confirms!
    const s5 = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s5_late_ok_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user1.cookie },
      payload: {
        addressId: user1.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    const order5Id = s5.json().data.orderId as string;
    const order5 = p4Harness.ordersById.get(order5Id)!;
    const orderService = new OrderService(p4Harness.deps.orderRepo);
    await orderService.expireStalePendingOrders(new Date(Date.now() + 25 * 60 * 1000).toISOString());
    expect(p4Harness.ordersById.get(order5Id)!.reservationStatus).toBe('released');
    expect(p4Harness.couponRedemptionsByOrderId.get(order5Id)?.status).toBe('released');

    const ts = String(Date.now());
    const wh5 = buildWebhookPayload({
      gatewayOrderRef: order5.gatewayOrderRef,
      amountInr: order5.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_s5_1',
    });
    const res5 = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(wh5, ts),
      },
      payload: wh5,
    });
    expect(res5.statusCode).toBe(200);
    expect(p4Harness.ordersById.get(order5Id)!.orderStatus).toBe('confirmed');
    expect(p4Harness.ordersById.get(order5Id)!.paymentStatus).toBe('paid');
    expect(p4Harness.couponRedemptionsByOrderId.get(order5Id)?.status).toBe('committed');

    // Scenario 8: Duplicate cf_payment_id (cf_pay_s5_2 != cf_pay_s5_1) on already-paid order
    const wh8DupId = buildWebhookPayload({
      gatewayOrderRef: order5.gatewayOrderRef,
      amountInr: order5.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_s5_2_dup',
    });
    const res8 = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(wh8DupId, ts),
      },
      payload: wh8DupId,
    });
    expect(res8.statusCode).toBe(200);
    const outboxDupPay = Array.from(p4Harness.outboxEventsById.values()).filter(
      (e) =>
        e.aggregateId === order5Id &&
        e.eventType === 'duplicate_payment_refund_required' &&
        e.dedupKey === 'duplicate_payment_refund_required:cf_pay_s5_2_dup'
    );
    expect(outboxDupPay).toHaveLength(1);
    expect(p4Harness.ordersById.get(order5Id)!.orderStatus).toBe('confirmed');

    // Scenario 6: Payment captured after explicit cancellation (stock still in catalog)
    const s6 = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s6_cancel_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user2.cookie },
      payload: {
        addressId: user2.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    const order6Id = s6.json().data.orderId as string;
    const order6 = p4Harness.ordersById.get(order6Id)!;
    await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${order6Id}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user2.cookie },
      payload: {},
    });

    const wh6 = buildWebhookPayload({
      gatewayOrderRef: order6.gatewayOrderRef,
      amountInr: order6.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_s6_late_cancel',
    });
    const res6 = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(wh6, ts),
      },
      payload: wh6,
    });
    expect(res6.statusCode).toBe(200);
    const final6 = p4Harness.ordersById.get(order6Id)!;
    expect(final6.orderStatus).toBe('cancelled');
    expect(final6.paymentStatus).toBe('paid');
    expect(final6.invoiceAvailable).toBe(false);
    expect(final6.invoiceNumber).toBeNull();
    expect(
      Array.from(p4Harness.outboxEventsById.values()).some(
        (e) => e.aggregateId === order6Id && e.eventType === 'order_refund_required'
      )
    ).toBe(true);

    // Scenario 7: Delayed payment fails coupon capacity after expiry -> cancelled + paid + no invoice + refund outbox
    const s7 = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s7_coupon_cap_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user3.cookie },
      payload: {
        addressId: user3.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    const order7Id = s7.json().data.orderId as string;
    const order7 = p4Harness.ordersById.get(order7Id)!;
    await orderService.expireStalePendingOrders(new Date(Date.now() + 25 * 60 * 1000).toISOString());

    // Exhaust coupon global uses elsewhere before late payment arrives
    const cpn = p4Harness.couponsByCode.get('ATELIER10')!;
    cpn.maxGlobalUses = cpn.currentGlobalUses;

    const wh7 = buildWebhookPayload({
      gatewayOrderRef: order7.gatewayOrderRef,
      amountInr: order7.billing.finalPayableInr,
      cfPaymentId: 'cf_pay_s7_late_cpn_full',
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(wh7, ts),
      },
      payload: wh7,
    });
    const final7 = p4Harness.ordersById.get(order7Id)!;
    expect(final7.orderStatus).toBe('cancelled');
    expect(final7.paymentStatus).toBe('paid');
    expect(final7.invoiceAvailable).toBe(false);
    expect(
      Array.from(p4Harness.outboxEventsById.values()).some(
        (e) => e.aggregateId === order7Id && e.eventType === 'order_refund_required'
      )
    ).toBe(true);
  });

  it('9-11: enforces coupon global & per-customer limits atomically (409), releases on failure/cancel, and re-reserves on retry', async () => {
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

    const u1 = await setupCustomerAndAddress(app, 'cpn-u1@example.com', '+919820100011');
    const u2 = await setupCustomerAndAddress(app, 'cpn-u2@example.com', '+919820100012');

    // Scenario 9: Global limit = 1 -> concurrent buyers compete, exactly 1 gets 201 and 1 gets 409/422
    const cpn = p4Harness.couponsByCode.get('ATELIER10')!;
    cpn.maxGlobalUses = 1;

    const [g1, g2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_cpn_global_1' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: u1.cookie },
        payload: {
          addressId: u1.addressId,
          couponCode: 'ATELIER10',
          paymentMethod: 'cashfree_online',
          acceptedTerms: true,
          items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/checkout/orders',
        headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_cpn_global_2' },
        cookies: { [CUSTOMER_SESSION_COOKIE]: u2.cookie },
        payload: {
          addressId: u2.addressId,
          couponCode: 'ATELIER10',
          paymentMethod: 'cashfree_online',
          acceptedTerms: true,
          items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
        },
      }),
    ]);
    const winner = g1.statusCode === 201 ? g1 : g2;
    const loser = g1.statusCode === 201 ? g2 : g1;
    expect(winner.statusCode).toBe(201);
    expect([409, 422]).toContain(loser.statusCode);
    expect(cpn.currentGlobalUses).toBe(1);

    const winningOrderId = winner.json().data.orderId as string;
    const winningCookie = g1.statusCode === 201 ? u1.cookie : u2.cookie;

    // Scenario 11: Fail winner's payment via FAILED verify -> coupon & stock released!
    const storedWin = p4Harness.ordersById.get(winningOrderId)!;
    p4Harness.setMockFetchStatusImpl(async (ref) => ({
      gatewayOrderRef: ref,
      cfOrderId: 'cf_fail_cpn',
      cfPaymentId: 'pay_fail_cpn',
      orderAmountPaise: storedWin.billing.finalPayablePaise,
      orderCurrency: 'INR',
      paymentStatus: 'FAILED',
    }));
    await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/payments/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: winningCookie },
      payload: { orderId: winningOrderId },
    });
    expect(p4Harness.couponRedemptionsByOrderId.get(winningOrderId)?.status).toBe('released');
    expect(cpn.currentGlobalUses).toBe(0);

    // Retry re-reserves coupon cleanly -> global uses 1 and status 'reserved'
    const retryRes = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${winningOrderId}/retry-payment`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: winningCookie },
      payload: {},
    });
    expect(retryRes.statusCode).toBe(200);
    expect(p4Harness.couponRedemptionsByOrderId.get(winningOrderId)?.status).toBe('reserved');
    expect(cpn.currentGlobalUses).toBe(1);

    // Scenario 10: Per-customer limit = 1 -> same user with open redemption rejected
    cpn.maxGlobalUses = 100;
    const dupCust = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_cpn_per_cust_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: winningCookie },
      payload: {
        addressId: g1.statusCode === 201 ? u1.addressId : u2.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    expect([409, 422]).toContain(dupCust.statusCode);
  });

  it('12-13 & 15: separates online expiry from COD lifecycle, exposes admin maintenance expiry, preserves paid COD coupon commits, and hides COGS from OrderRecord', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    authHarness.seedAdminStaff({
      id: 'adm-owner-p4',
      name: 'Owner P4',
      email: 'owner-p4@videya.in',
      password: 'AdminPassword@2026',
      role: 'OWNER',
      active: true,
    });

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

    const adminLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner-p4@videya.in', password: 'AdminPassword@2026' },
    });
    const ownerCookie = extractCookieValue(adminLogin.headers['set-cookie'], ADMIN_SESSION_COOKIE)!;

    const uOnline = await setupCustomerAndAddress(app, 'exp-on@example.com', '+919820100021');
    const uCodCancel = await setupCustomerAndAddress(app, 'cod-cancel@example.com', '+919820100022');
    const uCodPaid = await setupCustomerAndAddress(app, 'cod-paid@example.com', '+919820100023');

    const onlineRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s12_online_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: uOnline.cookie },
      payload: {
        addressId: uOnline.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    const onlineOrderId = onlineRes.json().data.orderId as string;

    // Clear cost_price_inr on prod-vdy-02 to verify NULL COGS snapshot preservation when cost is missing
    const prod2 = p3Harness.productsById.get('prod-vdy-02')!;
    delete prod2.cost_price_inr;
    delete prod2.costPriceInr;

    const codCancelRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s13_cod_cancel_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: uCodCancel.cookie },
      payload: {
        addressId: uCodCancel.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cod',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    const codCancelOrderId = codCancelRes.json().data.orderId as string;

    const codPaidRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'chk_s13_cod_paid_1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: uCodPaid.cookie },
      payload: {
        addressId: uCodPaid.addressId,
        couponCode: 'ATELIER10',
        paymentMethod: 'cod',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    const codPaidOrderId = codPaidRes.json().data.orderId as string;

    // COD starts committed; Online starts reserved
    expect(p4Harness.ordersById.get(onlineOrderId)!.reservationStatus).toBe('reserved');
    expect(p4Harness.ordersById.get(codCancelOrderId)!.reservationStatus).toBe('committed');
    expect(p4Harness.couponRedemptionsByOrderId.get(codCancelOrderId)?.status).toBe('committed');

    // Scenario 15: COGS snapshot captures 640000 paise for prod-vdy-01 and NULL for prod-vdy-02 (no unitCostPaise on OrderRecord)
    const onlineStored = p4Harness.ordersById.get(onlineOrderId)!;
    const codStored = p4Harness.ordersById.get(codCancelOrderId)!;
    expect('unitCostPaise' in onlineStored.items[0]!).toBe(false);
    expect('costPriceInr' in onlineStored.items[0]!).toBe(false);
    expect(p4Harness.orderItemCostSnapshotsByItemId.get(onlineStored.items[0]!.id)?.unitCostPaise).toBe(
      640_000
    );
    expect(p4Harness.orderItemCostSnapshotsByItemId.get(codStored.items[0]!.id)?.unitCostPaise).toBeNull();

    // Scenario 12: Overdue expiry runner expires ONLY online order & NEVER touches COD orders
    p4Harness.ordersById.get(onlineOrderId)!.expiresAt = new Date(Date.now() - 60_000).toISOString();
    p4Harness.ordersById.get(codCancelOrderId)!.expiresAt = new Date(Date.now() - 60_000).toISOString();
    const maintRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/maintenance/expire-pending',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(maintRes.statusCode).toBe(200);
    expect(maintRes.json().data.expiredCount).toBe(1);
    expect(p4Harness.ordersById.get(onlineOrderId)!.orderStatus).toBe('failed');
    expect(p4Harness.ordersById.get(codCancelOrderId)!.orderStatus).toBe('payment_pending');
    expect(p4Harness.ordersById.get(codCancelOrderId)!.reservationStatus).toBe('committed');

    // Scenario 13a: Cancelling unpaid COD order releases stock & coupon ONCE
    const cancelCod = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${codCancelOrderId}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: uCodCancel.cookie },
      payload: {},
    });
    expect(cancelCod.statusCode).toBe(200);
    expect(p4Harness.ordersById.get(codCancelOrderId)!.reservationStatus).toBe('released');
    expect(p4Harness.couponRedemptionsByOrderId.get(codCancelOrderId)?.status).toBe('released');
    expect(p4Harness.couponReleaseCountByOrderId.get(codCancelOrderId)).toBe(1);

    // Scenario 13b: Paid & delivered COD order keeps coupon committed permanently even after release call
    const deliveredCod = p4Harness.ordersById.get(codPaidOrderId)!;
    deliveredCod.orderStatus = 'delivered';
    deliveredCod.paymentStatus = 'paid';
    const orderService = new OrderService(p4Harness.deps.orderRepo);
    const keepCod = await orderService.releaseCodOrderReservations({
      orderId: codPaidOrderId,
      releaseReason: 'rto',
      nextOrderStatus: 'returned',
    });
    expect(keepCod.released).toBe(false);
    expect(p4Harness.couponRedemptionsByOrderId.get(codPaidOrderId)?.status).toBe('committed');
  });

  it('16-18: enforces OutboxRelayWorker post-acceptance consumer receipts, idempotency replay suppression, backoff retry, and dead-lettering', async () => {
    const env = buildPhase4TestEnv();
    const p3Harness = createInMemoryPhase3Harness();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);

    const eventId = 'evt-outbox-1';
    p4Harness.outboxEventsById.set(eventId, {
      id: eventId,
      aggregateType: 'order',
      aggregateId: 'ord-outbox-1',
      eventType: 'order_confirmed',
      dedupKey: 'order_confirmed:ord-outbox-1',
      payload: {
        orderId: 'ord-outbox-1',
        orderNumber: 'VDY-2026-OUTBOX1',
        customerId: 'cust-1',
        invoiceNumber: 'INV-2026-OUT1',
        amountPaise: 500_000,
      },
      status: 'pending',
      attempts: 0,
      maxAttempts: 3,
      availableAt: '2026-12-12T10:00:00.000Z',
      leaseToken: null,
      lockedUntil: null,
      lastError: null,
      processedAt: null,
      createdAt: '2026-12-12T10:00:00.000Z',
      updatedAt: '2026-12-12T10:00:00.000Z',
    });

    const deliveredCalls: Array<{ idempotencyKey?: string }> = [];
    let shouldFailProvider = true;

    const worker = new OutboxRelayWorker({
      outboxRepo: p4Harness.deps.outboxRepo,
      baseBackoffMs: 5_000,
      handlers: {
        order_confirmed: async (ev) => {
          if (shouldFailProvider) {
            throw new Error('SMTP 503 temporary outage');
          }
          deliveredCalls.push({ idempotencyKey: ev.dedupKey });
          return { providerRef: 'msg_ref_1' };
        },
      },
    });

    // Scenario 16: Provider fails BEFORE acceptance -> NO receipt written, event scheduled for retry
    const run1 = await worker.runOnce('2026-12-12T10:00:01.000Z');
    expect(run1).toEqual({ claimed: 1, processed: 0, deduped: 0, retried: 1, deadLettered: 0 });
    expect(p4Harness.outboxReceiptsByKey.size).toBe(0);
    expect(p4Harness.outboxEventsById.get(eventId)?.status).toBe('pending');

    // Before backoff expires -> nothing claimed
    const runTooSoon = await worker.runOnce('2026-12-12T10:00:03.000Z');
    expect(runTooSoon.claimed).toBe(0);

    // After backoff expires, provider succeeds -> receipt written AFTER acceptance & event processed
    shouldFailProvider = false;
    const run2 = await worker.runOnce('2026-12-12T10:00:07.000Z');
    expect(run2).toEqual({ claimed: 1, processed: 1, deduped: 0, retried: 0, deadLettered: 0 });
    expect(deliveredCalls).toEqual([{ idempotencyKey: 'order_confirmed:ord-outbox-1' }]);
    expect(p4Harness.outboxReceiptsByKey.size).toBe(1);
    expect(p4Harness.outboxEventsById.get(eventId)?.status).toBe('processed');

    // Scenario 17: Duplicate outbox row replay with same dedupKey suppressed BEFORE provider call via receipt
    p4Harness.outboxEventsById.set('evt-outbox-replay', {
      ...p4Harness.outboxEventsById.get(eventId)!,
      id: 'evt-outbox-replay',
      status: 'pending',
      attempts: 0,
      availableAt: '2026-12-12T10:01:00.000Z',
    });
    const runReplay = await worker.runOnce('2026-12-12T10:01:05.000Z');
    expect(runReplay).toEqual({ claimed: 1, processed: 0, deduped: 1, retried: 0, deadLettered: 0 });
    expect(deliveredCalls).toHaveLength(1);

    // Scenario 18: Event reaching maxAttempts transitions cleanly to dead_letter
    const dlId = 'evt-outbox-dl';
    p4Harness.outboxEventsById.set(dlId, {
      id: dlId,
      aggregateType: 'order',
      aggregateId: 'ord-dl-1',
      eventType: 'order_refund_required',
      dedupKey: 'order_refund_required:ord-dl-1',
      payload: { orderId: 'ord-dl-1' },
      status: 'pending',
      attempts: 2,
      maxAttempts: 3,
      availableAt: '2026-12-12T10:02:00.000Z',
      leaseToken: null,
      lockedUntil: null,
      lastError: null,
      processedAt: null,
      createdAt: '2026-12-12T10:02:00.000Z',
      updatedAt: '2026-12-12T10:02:00.000Z',
    });
    const dlWorker = new OutboxRelayWorker({
      outboxRepo: p4Harness.deps.outboxRepo,
      handlers: {
        order_refund_required: async () => {
          throw new Error('Permanent downstream rejection');
        },
      },
    });
    const runDl = await dlWorker.runOnce('2026-12-12T10:02:01.000Z');
    expect(runDl).toEqual({ claimed: 1, processed: 0, deduped: 0, retried: 0, deadLettered: 1 });
    expect(p4Harness.outboxEventsById.get(dlId)?.status).toBe('dead_letter');
  });

  it('19 + adapter contracts: fails closed (503) in production on DB GST error/missing row, and maps Supabase RPC/coupon errors accurately', async () => {
    const prodEnvWithEnvTax = parseEnv({
      NODE_ENV: 'production',
      CORS_ORIGINS: 'https://www.videya.shop',
      SELLER_STATE: 'Maharashtra',
      SELLER_GSTIN: '27AAACV1234F1Z5',
      GST_TAX_INCLUSIVE: 'true',
    });

    // Production with null DB client: not configured -> 503 even with SELLER_* env vars present!
    const prodNullRepo = new SupabaseProductTaxRepository(null, prodEnvWithEnvTax);
    expect(prodNullRepo.isConfigured()).toBe(false);
    await expect(prodNullRepo.getSellerTaxConfig()).rejects.toMatchObject({
      statusCode: 503,
      code: 'TAX_CONFIGURATION_UNAVAILABLE',
    });

    // Production with DB returning null / error -> 503 (never falls back to SELLER_* env vars!)
    const dbMissingClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    const prodMissingRowRepo = new SupabaseProductTaxRepository(dbMissingClient, prodEnvWithEnvTax);
    await expect(prodMissingRowRepo.getSellerTaxConfig()).rejects.toMatchObject({
      statusCode: 503,
      code: 'TAX_CONFIGURATION_UNAVAILABLE',
    });

    const dbErrorClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: { message: 'timeout' } }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;
    const prodErrRepo = new SupabaseProductTaxRepository(dbErrorClient, prodEnvWithEnvTax);
    await expect(prodErrRepo.getSellerTaxConfig()).rejects.toMatchObject({
      statusCode: 503,
      code: 'TAX_CONFIGURATION_UNAVAILABLE',
    });

    // Non-production unconfigured-DB mode allows SELLER_* fallback
    const devEnvWithTax = parseEnv({
      NODE_ENV: 'development',
      SELLER_STATE: 'Maharashtra',
      SELLER_GSTIN: '27AAACV1234F1Z5',
      GST_TAX_INCLUSIVE: 'true',
    });
    const devFallbackRepo = new SupabaseProductTaxRepository(null, devEnvWithTax);
    expect(devFallbackRepo.isConfigured()).toBe(true);
    await expect(devFallbackRepo.getSellerTaxConfig()).resolves.toEqual({
      sellerState: 'Maharashtra',
      sellerGstin: '27AAACV1234F1Z5',
      taxInclusive: true,
    });

    // Verify SupabaseOrderRepository maps coupon_limit_exceeded -> 409 & invalid_variant -> 422
    const rpcErrClient = (errMsg: string) =>
      ({
        rpc: async () => ({ data: null, error: { message: errMsg } }),
      }) as unknown as SupabaseClient;
    const orderRepoCouponErr = new SupabaseOrderRepository(rpcErrClient('coupon_limit_exceeded'));
    await expect(
      orderRepoCouponErr.createOrderWithAtomicReservation({} as never)
    ).rejects.toMatchObject({ statusCode: 409, code: 'COUPON_LIMIT_EXCEEDED' });

    const orderRepoVarErr = new SupabaseOrderRepository(rpcErrClient('invalid_variant'));
    await expect(
      orderRepoVarErr.createOrderWithAtomicReservation({} as never)
    ).rejects.toMatchObject({ statusCode: 422, code: 'INVALID_VARIANT' });

    // Verify SupabaseCouponRepository uses canonical `coupons` and `coupon_redemptions`
    const queriedTables: string[] = [];
    const cpnClient = {
      from: (table: string) => {
        queriedTables.push(table);
        return {
          select: () => ({
            eq: () => ({
              eq: () => ({
                in: async () => ({ count: 1, error: null }),
              }),
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        };
      },
    } as unknown as SupabaseClient;
    const cpnRepo = new SupabaseCouponRepository(cpnClient);
    await cpnRepo.findByCode('atelier10');
    const redeemed = await cpnRepo.countCustomerRedemptions('cpn-1', 'cust-1');
    expect(redeemed).toBe(1);
    expect(queriedTables).toEqual(['coupons', 'coupon_redemptions']);

    // Verify SupabasePaymentRepository.reconcileCashfreePaymentAtomic calls reconcile_cashfree_payment_atomic
    let calledFn = '';
    const payClient = {
      rpc: async (fn: string) => {
        calledFn = fn;
        return {
          data: {
            outcome: 'already_reconciled',
            order: { id: 'ord-1' },
            paymentTransaction: null,
            outboxEventQueued: false,
          },
          error: null,
        };
      },
    } as unknown as SupabaseClient;
    const payRepo = new SupabasePaymentRepository(payClient);
    const recon = await payRepo.reconcileCashfreePaymentAtomic({
      orderId: 'ord-1',
      gatewayOrderRef: 'ref-1',
      verifiedState: 'PAID',
      cfOrderId: 'cf-1',
      cfPaymentId: 'pay-1',
      amountPaise: 1000,
      currency: 'INR',
      invoiceNumber: 'INV-1',
      reconciledAtIso: '2026-12-12T10:00:00.000Z',
      fromWebhook: true,
      trackingEvent: null,
    });
    expect(calledFn).toBe('reconcile_cashfree_payment_atomic');
    expect(recon.outcome).toBe('already_reconciled');
  });
});
