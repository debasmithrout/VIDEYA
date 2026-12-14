import { createHmac, randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { OutboxRelayWorker } from '../src/modules/outbox/worker.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';
import { createInMemoryPhase5Harness } from './helpers/inMemoryPhase5Deps.js';
import { createInMemoryPhase6Harness } from './helpers/inMemoryPhase6Deps.js';

const CUSTOMER_ORIGIN = 'https://customer.videya.shop';
const ADMIN_ORIGIN = 'https://admin.videya.shop';
const CASHFREE_WEBHOOK_SECRET = 'test_cf_stage6_webhook_secret_key_123456';

function extractCookie(headers: Record<string, unknown>, name: string): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  for (const item of list) {
    if (item.startsWith(`${name}=`)) {
      return item.slice(name.length + 1).split(';')[0] ?? '';
    }
  }
  return '';
}

function extractRawSetCookieLine(headers: Record<string, unknown>, name: string): string {
  const raw = headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  return list.find((item) => item.startsWith(`${name}=`)) ?? '';
}

function signCashfreeWebhook(rawBody: string, timestampMs: string, secret = CASHFREE_WEBHOOK_SECRET): string {
  return createHmac('sha256', secret).update(`${timestampMs}${rawBody}`, 'utf8').digest('base64');
}

describe('VIDEYA Stage 6 Integration Readiness, Security Gates & Route Parity', () => {
  const appsToClose: FastifyInstance[] = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()!.close();
    }
  });

  async function setupStage6Suite(envOverrides: Record<string, string> = {}) {
    const env = parseEnv({
      NODE_ENV: 'test',
      CORS_ORIGINS: `${CUSTOMER_ORIGIN},${ADMIN_ORIGIN},http://localhost:5173,http://localhost:5174`,
      CASHFREE_APP_ID: 'cf_test_stage6_app',
      CASHFREE_SECRET_KEY: 'cf_test_stage6_secret',
      CASHFREE_WEBHOOK_SECRET,
      ...envOverrides,
    });
    const auth = createInMemoryAuthHarness();
    const phase3 = createInMemoryPhase3Harness();
    phase3.seedDefaultCatalog();
    const phase4 = createInMemoryPhase4Harness(env, phase3);
    phase4.seedDefaultTaxAndCoupons();
    const phase5 = createInMemoryPhase5Harness({ phase3, phase4 });
    const phase6 = createInMemoryPhase6Harness({ auth, phase4, phase5 });

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: auth.deps,
      phase3Dependencies: phase3.deps,
      phase4Dependencies: phase4.deps,
      phase5Dependencies: phase5.deps,
      phase6Dependencies: phase6.deps,
    });

    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        fullName: 'Ananya Deshmukh',
        email: 'ananya.s6@example.com',
        mobile: '+919822222222',
        password: 'Password@2026',
        acceptedTerms: true,
      },
    });
    const custLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: { identifier: 'ananya.s6@example.com', password: 'Password@2026' },
    });
    const custCookie = extractCookie(custLogin.headers, CUSTOMER_SESSION_COOKIE);
    const customerId = custLogin.json().data.user.id as string;

    auth.seedAdminStaff({
      id: 'adm-owner-s6',
      name: 'Dev Owner',
      email: 'owner.s6@videya.shop',
      role: 'OWNER',
      password: 'Password@2026',
      active: true,
    });
    auth.seedAdminStaff({
      id: 'adm-ord-s6',
      name: 'Neha Orders',
      email: 'orders.s6@videya.shop',
      role: 'ORDER_STAFF',
      password: 'Password@2026',
      active: true,
    });
    const ownerLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner.s6@videya.shop', password: 'Password@2026' },
    });
    const orderStaffLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'orders.s6@videya.shop', password: 'Password@2026' },
    });

    return {
      env,
      app,
      auth,
      phase3,
      phase4,
      phase5,
      phase6,
      customerId,
      custCookie,
      custLoginHeaders: custLogin.headers as Record<string, unknown>,
      ownerCookie: extractCookie(ownerLogin.headers, ADMIN_SESSION_COOKIE),
      ownerLoginHeaders: ownerLogin.headers as Record<string, unknown>,
      orderStaffCookie: extractCookie(orderStaffLogin.headers, ADMIN_SESSION_COOKIE),
    };
  }

  it('1. Cashfree REFUND_STATUS_WEBHOOK routes RFND-* and RET-RFND-* settlements atomically with dedupe & failure handling', async () => {
    const { app, phase3, phase4, phase5, phase6, customerId } = await setupStage6Suite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;

    // Direct order refund (`RFND-...`) pending settlement
    const directOrderId = 'ord-rf-wh-1';
    phase4.ordersById.set(directOrderId, {
      id: directOrderId,
      orderNumber: 'VDY-S6-RF1',
      gatewayOrderRef: 'gw-s6-rf1',
      customerId,
      orderStatus: 'cancelled',
      paymentStatus: 'refund_initiated',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Cancelled',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'unavailable',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: 'INV-S6-1',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'addr-1',
        fullName: 'Ananya Deshmukh',
        mobileNumber: '9822222222',
        houseFlatNumber: '12B',
        streetArea: 'Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400050',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 400_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 357_143,
        cgstPaise: 21_428,
        sgstPaise: 21_429,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Maharashtra',
        finalPayablePaise: 400_000,
        finalPayableInr: 4000,
      },
      items: [
        {
          id: 'oi-rf-1',
          orderId: directOrderId,
          productId: firstProd.id,
          variantId: firstVar.id,
          slug: firstProd.slug,
          title: firstProd.title,
          subtitle: firstProd.subtitle,
          sku: firstVar.sku,
          hsnCode: '620111',
          size: firstVar.size,
          colorName: firstVar.colorName,
          quantity: 1,
          unitPriceInr: 4000,
          discountInr: 0,
          lineTotalInr: 4000,
          gstRatePercent: 12,
          taxableAmountPaise: 357_143,
          cgstPaise: 21_428,
          sgstPaise: 21_429,
          igstPaise: 0,
          totalTaxPaise: 42_857,
          publicId: firstProd.images[0]!.public_id,
          eligibleForReview: false,
        },
      ],
      timeline: [],
      reservationStatus: 'released',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await phase5.deps.adminOrdersRepo.createRefundRecord({
      orderId: directOrderId,
      orderNumber: 'VDY-S6-RF1',
      gatewayOrderRef: 'gw-s6-rf1',
      refundId: 'RFND-VDY-S6-RF1',
      cfRefundId: null,
      cfPaymentId: 'cfpay-s6-1',
      outboxDedupKey: null,
      amountPaise: 400_000,
      status: 'pending',
      reason: 'Customer requested cancellation',
      initiatedByAdminId: 'adm-owner-s6',
    });

    const ts = String(Date.now());
    const badSigBody = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: {
        refund: {
          refund_id: 'RFND-VDY-S6-RF1',
          order_id: 'gw-s6-rf1',
          refund_amount: 4000,
          refund_currency: 'INR',
          refund_status: 'SUCCESS',
        },
      },
    });
    const invalidSigRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': 'invalid-hmac-sig',
      },
      payload: badSigBody,
    });
    expect(invalidSigRes.statusCode).toBe(401);

    // Mismatched amount rejected WITHOUT persisting webhook_events dedupe
    const mismatchBody = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: {
        refund: {
          refund_id: 'RFND-VDY-S6-RF1',
          order_id: 'gw-s6-rf1',
          refund_amount: 3999,
          refund_currency: 'INR',
          refund_status: 'SUCCESS',
        },
      },
    });
    const mismatchRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(mismatchBody, ts),
      },
      payload: mismatchBody,
    });
    expect(mismatchRes.statusCode).toBe(422);
    expect(phase4.webhookEvents.size).toBe(0);

    // Valid Cashfree RFND-* SUCCESS webhook settles order_refunds + order -> refunded
    const orderSuccessBody = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: {
        refund: {
          refund_id: 'RFND-VDY-S6-RF1',
          cf_refund_id: 'cf_rfnd_901',
          cf_payment_id: 'cfpay-s6-1',
          order_id: 'gw-s6-rf1',
          refund_amount: 4000,
          refund_currency: 'INR',
          refund_status: 'SUCCESS',
        },
      },
    });
    const okOrderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(orderSuccessBody, ts),
      },
      payload: orderSuccessBody,
    });
    expect(okOrderRes.statusCode).toBe(200);
    expect(okOrderRes.json().data.processed).toBe(true);
    expect(okOrderRes.json().data.duplicate).toBe(false);
    expect(phase4.allOrderRefunds.find((r) => r.refundId === 'RFND-VDY-S6-RF1')?.status).toBe('completed');
    expect(phase4.ordersById.get(directOrderId)?.paymentStatus).toBe('refunded');

    // Duplicate replay suppressed cleanly
    const dupOrderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(orderSuccessBody, ts),
      },
      payload: orderSuccessBody,
    });
    expect(dupOrderRes.statusCode).toBe(200);
    expect(dupOrderRes.json().data.duplicate).toBe(true);
    expect(dupOrderRes.json().data.processed).toBe(false);

    // Return refund (`RET-RFND-...`) routing
    const returnOrderId = 'ord-ret-wh-1';
    phase4.ordersById.set(returnOrderId, {
      ...structuredClone(phase4.ordersById.get(directOrderId)!),
      id: returnOrderId,
      orderNumber: 'VDY-S6-RET1',
      gatewayOrderRef: 'gw-s6-ret1',
      orderStatus: 'delivered',
      paymentStatus: 'paid',
      deliveryOtpStatus: 'delivery_completed',
      reservationStatus: 'committed',
    });

    const retCreated = await phase6.deps.returnRepo.createReturnWithQuantityLockAtomic({
      returnNumber: 'RET-S6-001',
      orderId: returnOrderId,
      orderNumber: 'VDY-S6-RET1',
      customerId,
      customerName: 'Ananya Deshmukh',
      reason: 'size_exchange',
      resolutionType: 'refund',
      status: 'Inspection Passed',
      evidenceUrls: [],
      idempotencyKey: 'ret-s6-k1',
      items: [
        {
          orderItemId: 'oi-ret-s6-1',
          productId: firstProd.id,
          variantId: firstVar.id,
          sku: firstVar.sku,
          title: firstProd.title,
          size: firstVar.size,
          colorName: firstVar.colorName,
          category: firstProd.category,
          purchasedQty: 1,
          requestedQty: 1,
          lineTotalWithTaxPaise: 400_000,
          taxableAmountPaise: 357_143,
          cgstPaise: 21_428,
          sgstPaise: 21_429,
          igstPaise: 0,
          totalTaxPaise: 42_857,
        },
      ],
      initialEvent: {
        id: 'ev-s6-1',
        timestampIst: new Date().toISOString(),
        status: 'Inspection Passed',
        actorType: 'admin',
        actorId: 'adm-owner-s6',
        actorName: 'Dev Owner',
        note: 'Passed QC',
      },
    });
    await phase6.deps.returnRepo.recordRefundAtomic({
      returnId: retCreated.record.id,
      nextReturnStatus: 'Refund Pending',
      refund: {
        refundId: 'RET-RFND-S6-001',
        cfRefundId: 'cf_ret_pending_1',
        itemsSubtotalPaise: 357_143,
        gstReversalPaise: 42_857,
        shippingRefundPaise: 0,
        totalRefundPaise: 400_000,
        status: 'pending',
        initiatedByAdminId: 'adm-owner-s6',
        createdAtIst: new Date().toISOString(),
        confirmedAtIst: null,
      },
      event: {
        id: 'ev-s6-2',
        timestampIst: new Date().toISOString(),
        status: 'Refund Pending',
        actorType: 'admin',
        actorId: 'adm-owner-s6',
        actorName: 'Dev Owner',
        note: 'Initiated pending refund',
      },
    });

    const retWebhookBody = JSON.stringify({
      type: 'REFUND_STATUS_WEBHOOK',
      data: {
        refund: {
          refund_id: 'RET-RFND-S6-001',
          cf_refund_id: 'cf_ret_settled_1',
          order_id: 'gw-s6-ret1',
          refund_amount: 4000,
          refund_currency: 'INR',
          refund_status: 'SUCCESS',
        },
      },
    });
    const okRetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/cashfree',
      headers: {
        'content-type': 'application/json',
        'x-webhook-timestamp': ts,
        'x-webhook-signature': signCashfreeWebhook(retWebhookBody, ts),
      },
      payload: retWebhookBody,
    });
    expect(okRetRes.statusCode).toBe(200);
    expect(okRetRes.json().data.processed).toBe(true);
    const updatedRet = await phase6.deps.returnRepo.findById(retCreated.record.id);
    expect(updatedRet?.status).toBe('Refunded');
    expect(updatedRet?.refund?.status).toBe('completed');
    expect(phase4.ordersById.get(returnOrderId)?.paymentStatus).toBe('refunded');
    expect(phase4.ordersById.get(returnOrderId)?.orderStatus).toBe('returned');
  });

  it('2. OutboxRelayWorker skips polling when notifications are unconfigured and defers without incrementing attempts or dead-lettering', async () => {
    const { app, phase4, auth } = await setupStage6Suite();
    appsToClose.push(app);

    const eventId = 'evt-s6-defer-1';
    phase4.outboxEventsById.set(eventId, {
      id: eventId,
      aggregateType: 'order',
      aggregateId: 'ord-s6-outbox',
      eventType: 'order_confirmed',
      dedupKey: 'order_confirmed:ord-s6-outbox',
      payload: { orderId: 'ord-s6-outbox', orderNumber: 'VDY-S6-OUT1', customerId: 'c1', amountPaise: 500_000 },
      status: 'pending',
      attempts: 2,
      maxAttempts: 3,
      availableAt: '2026-12-13T10:00:00.000Z',
      leaseToken: null,
      lockedUntil: null,
      lastError: null,
      processedAt: null,
      createdAt: '2026-12-13T10:00:00.000Z',
      updatedAt: '2026-12-13T10:00:00.000Z',
    });

    // Unconfigured notifications -> runOnce skips claiming without consuming retry budget
    const workerUnconf = new OutboxRelayWorker({
      outboxRepo: phase4.deps.outboxRepo,
      notifications: {
        ...auth.deps.notifications,
        isConfigured: () => false,
      },
    });
    const skippedRun = await workerUnconf.runOnce('2026-12-13T10:00:05.000Z');
    expect(skippedRun.claimed).toBe(0);
    expect(phase4.outboxEventsById.get(eventId)?.status).toBe('pending');
    expect(phase4.outboxEventsById.get(eventId)?.attempts).toBe(2);

    // Direct processEvent on an already-claimed event when dispatchToHandler sees unconfigured provider -> defer cleanly (attempts stays 2, status stays pending, never dead_letter)
    const claimed = await phase4.deps.outboxRepo.claimEvents({
      limit: 1,
      leaseSeconds: 60,
      nowIso: '2026-12-13T10:00:10.000Z',
    });
    expect(claimed).toHaveLength(1);
    expect(claimed[0]!.attempts).toBe(3); // claim temporarily incremented attempts to maxAttempts

    const outcome = await workerUnconf.processEvent(claimed[0]!, '2026-12-13T10:00:10.000Z');
    expect(outcome).toBe('deferred');

    const afterDefer = phase4.outboxEventsById.get(eventId)!;
    expect(afterDefer.status).toBe('pending');
    expect(afterDefer.attempts).toBe(2); // deferred cleanly back to pre-claim attempt count!
    expect(afterDefer.leaseToken).toBeNull();
    expect(afterDefer.lockedUntil).toBeNull();
    expect(phase4.outboxReceiptsByKey.size).toBe(0);

    // Once provider becomes configured and availableAt passes -> delivers normally!
    const deliveredIds: string[] = [];
    const workerConf = new OutboxRelayWorker({
      outboxRepo: phase4.deps.outboxRepo,
      notifications: {
        ...auth.deps.notifications,
        isConfigured: () => true,
        sendOrderConfirmedNotice: async (params) => {
          deliveredIds.push(params.orderId);
          return { providerRef: 'resend_msg_s6_1' };
        },
      },
    });
    const liveRun = await workerConf.runOnce('2026-12-13T10:05:00.000Z');
    expect(liveRun).toEqual({ claimed: 1, processed: 1, deduped: 0, retried: 0, deadLettered: 0 });
    expect(deliveredIds).toEqual(['ord-s6-outbox']);
    expect(phase4.outboxEventsById.get(eventId)?.status).toBe('processed');
  });

  it('3. Delivery OTP verify_delivery_otp_atomic marks COD orders paid in one atomic TX, keeps coupons committed, and syncs active shipments', async () => {
    const { app, phase3, phase4, phase5, phase6, customerId, custCookie, orderStaffCookie } =
      await setupStage6Suite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    const codOrderId = 'ord-cod-otp-s6';

    phase4.ordersById.set(codOrderId, {
      id: codOrderId,
      orderNumber: 'VDY-S6-COD1',
      gatewayOrderRef: 'gw-s6-cod1',
      customerId,
      orderStatus: 'out_for_delivery',
      paymentStatus: 'pending',
      paymentMethod: 'cod',
      estimatedDeliveryText: 'Out for delivery',
      trackingNumber: 'AWB-COD-S6',
      courierName: 'BlueDart',
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: null,
      invoiceIssuedAt: null,
      invoiceAvailable: false,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      shippingAddress: {
        id: 'addr-cod',
        fullName: 'Ananya Deshmukh',
        mobileNumber: '9822222222',
        houseFlatNumber: '12B',
        streetArea: 'Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400050',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 50_000,
        couponCode: 'ATELIER10',
        couponDiscountPaise: 50_000,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 401_786,
        cgstPaise: 24_107,
        sgstPaise: 24_107,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Maharashtra',
        finalPayablePaise: 450_000,
        finalPayableInr: 4500,
      },
      items: [
        {
          id: 'oi-cod-s6',
          orderId: codOrderId,
          productId: firstProd.id,
          variantId: firstVar.id,
          slug: firstProd.slug,
          title: firstProd.title,
          subtitle: firstProd.subtitle,
          sku: firstVar.sku,
          hsnCode: '620111',
          size: firstVar.size,
          colorName: firstVar.colorName,
          quantity: 1,
          unitPriceInr: 5000,
          discountInr: 500,
          lineTotalInr: 4500,
          gstRatePercent: 12,
          taxableAmountPaise: 401_786,
          cgstPaise: 24_107,
          sgstPaise: 24_107,
          igstPaise: 0,
          totalTaxPaise: 48_214,
          publicId: firstProd.images[0]!.public_id,
          eligibleForReview: false,
        },
      ],
      timeline: [],
      reservationStatus: 'reserved',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    phase4.couponRedemptionsByOrderId.set(codOrderId, {
      id: 'cred-s6-cod',
      couponId: 'cpn-atelier10',
      orderId: codOrderId,
      customerId,
      status: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    await phase5.deps.adminOrdersRepo.createShipmentRecord({
      orderId: codOrderId,
      orderNumber: 'VDY-S6-COD1',
      provider: 'shiprocket',
      providerShipmentId: 'sr-cod-s6',
      courierName: 'BlueDart',
      awbCode: 'AWB-COD-S6',
      trackingNumber: 'AWB-COD-S6',
      trackingUrl: 'https://shiprocket.co/tracking/AWB-COD-S6',
      dispatchStatus: 'dispatched',
      deliveryStatus: 'out_for_delivery',
    });

    const issueRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${codOrderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: orderStaffCookie },
      payload: {},
    });
    expect(issueRes.statusCode).toBe(201);
    const otpCode = phase6.sentDeliveryOtps[0]!.otpCode;

    // Customer cannot self-verify OTP
    const selfVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: { orderId: codOrderId, otpCode },
    });
    expect(selfVerify.statusCode).toBe(401);

    // Courier verifies OTP -> single atomic transition updates order, COD payment_status, shipment, challenge & timeline
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: {
        orderId: codOrderId,
        otpCode,
        courierActor: 'BlueDart Rider #S6',
        location: 'Bandra West, Mumbai',
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.verified).toBe(true);
    expect(verifyRes.json().data.orderStatus).toBe('delivered');

    const updatedOrder = phase4.ordersById.get(codOrderId)!;
    expect(updatedOrder.orderStatus).toBe('delivered');
    expect(updatedOrder.deliveryOtpStatus).toBe('delivery_completed');
    expect(updatedOrder.paymentStatus).toBe('paid');
    expect(updatedOrder.deliveryOtpVerifiedAt).toBeTruthy();
    expect(phase4.couponRedemptionsByOrderId.get(codOrderId)?.status).toBe('committed');
    expect(phase5.shipmentsByOrderId.get(codOrderId)?.deliveryStatus).toBe('delivered');
  });

  it('4. Cloudinary review media /sign & /confirm enforce videya/reviews prefix, ownership, MIME, size <= 5MB, XSS alt & max 4 limit', async () => {
    const { app, phase3, phase4, customerId, custCookie } = await setupStage6Suite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    const delivOrderId = 'ord-rev-media-s6';

    phase4.ordersById.set(delivOrderId, {
      id: delivOrderId,
      orderNumber: 'VDY-S6-REV1',
      gatewayOrderRef: 'gw-s6-rev1',
      customerId,
      orderStatus: 'delivered',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Delivered',
      trackingNumber: 'AWB-REV-1',
      courierName: 'BlueDart',
      deliveryOtpStatus: 'delivery_completed',
      deliveryOtpVerifiedAt: new Date().toISOString(),
      invoiceNumber: 'INV-REV-1',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'addr-rev',
        fullName: 'Ananya Deshmukh',
        mobileNumber: '9822222222',
        houseFlatNumber: '12B',
        streetArea: 'Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400050',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 446_429,
        cgstPaise: 26_785,
        sgstPaise: 26_786,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Maharashtra',
        finalPayablePaise: 500_000,
        finalPayableInr: 5000,
      },
      items: [
        {
          id: 'oi-rev-s6',
          orderId: delivOrderId,
          productId: firstProd.id,
          variantId: firstVar.id,
          slug: firstProd.slug,
          title: firstProd.title,
          subtitle: firstProd.subtitle,
          sku: firstVar.sku,
          hsnCode: '620111',
          size: firstVar.size,
          colorName: firstVar.colorName,
          quantity: 1,
          unitPriceInr: 5000,
          discountInr: 0,
          lineTotalInr: 5000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_785,
          sgstPaise: 26_786,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          publicId: firstProd.images[0]!.public_id,
          eligibleForReview: true,
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const revRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        productId: firstProd.id,
        orderId: delivOrderId,
        orderItemId: 'oi-rev-s6',
        rating: 5,
        comment: 'Tailoring and heavy wool drape are extraordinary in person.',
      },
    });
    expect(revRes.statusCode).toBe(201);
    const reviewId = revRes.json().data.review.id as string;

    // Sign review media -> folder MUST be videya/reviews
    const signRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/sign',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        filename: 'coat.webp',
        mimeType: 'image/webp',
        sizeBytes: 1_250_000,
      },
    });
    expect(signRes.statusCode).toBe(200);
    expect(signRes.json().data.upload.folder).toBe('videya/reviews');

    // Reject untrusted host, invalid prefix, unsupported MIME, oversize, & XSS alt
    const badHost = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/reviews/coat-1',
        secureUrl: 'https://evil.example.com/videya-test-cloud/image/upload/videya/reviews/coat-1.webp',
        mimeType: 'image/webp',
        sizeBytes: 100_000,
      },
    });
    expect(badHost.statusCode).toBe(400);

    const badFolderPrefix = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/products/coat-1',
        secureUrl: 'https://res.cloudinary.com/videya-test-cloud/image/upload/videya/products/coat-1.webp',
        mimeType: 'image/webp',
        sizeBytes: 100_000,
      },
    });
    expect(badFolderPrefix.statusCode).toBe(400);

    const badSize = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/reviews/coat-big',
        secureUrl: 'https://res.cloudinary.com/videya-test-cloud/image/upload/videya/reviews/coat-big.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 6_000_000,
      },
    });
    expect(badSize.statusCode).toBe(400);

    const xssAlt = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/reviews/coat-xss',
        secureUrl: 'https://res.cloudinary.com/videya-test-cloud/image/upload/videya/reviews/coat-xss.jpg',
        mimeType: 'image/jpeg',
        sizeBytes: 100_000,
        alt: '<script>alert(1)</script>',
      },
    });
    expect(xssAlt.statusCode).toBe(400);

    // Valid confirm persists up to 4 images cleanly and blocks 5th
    for (let i = 1; i <= 4; i++) {
      const okConfirm = await app.inject({
        method: 'POST',
        url: '/api/v1/customer/reviews/media/confirm',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
        payload: {
          reviewId,
          publicId: `videya/reviews/review-${i}`,
          secureUrl: `https://res.cloudinary.com/videya-test-cloud/image/upload/v1/videya/reviews/review-${i}.webp`,
          mimeType: 'image/webp',
          sizeBytes: 500_000,
          alt: `Wool coat angle ${i}`,
        },
      });
      expect(okConfirm.statusCode).toBe(201);
      expect(okConfirm.json().data.imagesCount).toBe(i);
    }

    const overflowConfirm = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews/media/confirm',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        reviewId,
        publicId: 'videya/reviews/review-5',
        secureUrl: 'https://res.cloudinary.com/videya-test-cloud/image/upload/v1/videya/reviews/review-5.webp',
        mimeType: 'image/webp',
        sizeBytes: 500_000,
      },
    });
    expect(overflowConfirm.statusCode).toBe(400);
  });

  it('5. Shiprocket delivered webhook enforces Delivery OTP gate & COD RTO releases stock/coupon atomically once', async () => {
    const { app, phase3, phase4, phase5, customerId, orderStaffCookie } = await setupStage6Suite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    const initialStock = firstVar.stockQty;

    // Seed COD order with committed coupon and manifested shipment
    const rtoOrderId = 'ord-cod-rto-s6';
    firstVar.stockQty = initialStock - 2;
    phase4.ordersById.set(rtoOrderId, {
      id: rtoOrderId,
      orderNumber: 'VDY-S6-RTO1',
      gatewayOrderRef: 'gw-s6-rto1',
      customerId,
      orderStatus: 'confirmed',
      paymentStatus: 'pending',
      paymentMethod: 'cod',
      estimatedDeliveryText: '2-4 business days',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: null,
      invoiceIssuedAt: null,
      invoiceAvailable: false,
      expiresAt: new Date(Date.now() + 86_400_000).toISOString(),
      shippingAddress: {
        id: 'addr-rto',
        fullName: 'Ananya Deshmukh',
        mobileNumber: '9822222222',
        houseFlatNumber: '12B',
        streetArea: 'Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400050',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 0,
        couponCode: 'ATELIER10',
        couponDiscountPaise: 50_000,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 401_786,
        cgstPaise: 24_107,
        sgstPaise: 24_107,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Maharashtra',
        finalPayablePaise: 450_000,
        finalPayableInr: 4500,
      },
      items: [
        {
          id: 'oi-rto-s6',
          orderId: rtoOrderId,
          productId: firstProd.id,
          variantId: firstVar.id,
          slug: firstProd.slug,
          title: firstProd.title,
          subtitle: firstProd.subtitle,
          sku: firstVar.sku,
          hsnCode: '620111',
          size: firstVar.size,
          colorName: firstVar.colorName,
          quantity: 2,
          unitPriceInr: 2500,
          discountInr: 250,
          lineTotalInr: 4500,
          gstRatePercent: 12,
          taxableAmountPaise: 401_786,
          cgstPaise: 24_107,
          sgstPaise: 24_107,
          igstPaise: 0,
          totalTaxPaise: 48_214,
          publicId: firstProd.images[0]!.public_id,
          eligibleForReview: false,
        },
      ],
      timeline: [],
      reservationStatus: 'reserved',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    const coupon = phase4.couponsByCode.get('ATELIER10')!;
    coupon.currentGlobalUses = 1;
    phase4.couponRedemptionsByOrderId.set(rtoOrderId, {
      id: 'cred-s6-rto',
      couponId: coupon.id,
      orderId: rtoOrderId,
      customerId,
      status: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const manifestRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/shipping/manifest',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: orderStaffCookie },
      payload: { orderId: rtoOrderId },
    });
    expect(manifestRes.statusCode).toBe(201);
    const awbCode = manifestRes.json().data.shipment.awbCode as string;

    // Delivered webhook blocked while Delivery OTP is pending
    const blockedDeliver = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode, event: 'delivered', occurredAt: '2026-12-13T12:00:00+05:30' },
    });
    expect(blockedDeliver.statusCode).toBe(200);
    expect(blockedDeliver.json().data.processed).toBe(false);
    expect(blockedDeliver.json().data.reason).toBe('delivery_otp_pending');
    expect(phase4.ordersById.get(rtoOrderId)?.orderStatus).toBe('shipped');
    expect(phase4.ordersById.get(rtoOrderId)?.paymentStatus).toBe('pending');

    // RTO webhook releases unpaid COD reserved stock & coupon once
    const rtoRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode, event: 'rto', location: 'Mumbai RTO Hub', occurredAt: '2026-12-13T18:00:00+05:30' },
    });
    expect(rtoRes.statusCode).toBe(200);
    expect(rtoRes.json().data.processed).toBe(true);
    expect(rtoRes.json().data.orderStatus).toBe('returned');
    expect(firstVar.stockQty).toBe(initialStock);
    expect(phase4.couponRedemptionsByOrderId.get(rtoOrderId)?.status).toBe('released');
    expect(coupon.currentGlobalUses).toBe(0);
  });

  it('6. Env validates provider vars + rejects SameSite=none with insecure cookies, and emits SameSite=None; Secure; Domain cookies', async () => {
    expect(() =>
      parseEnv({
        NODE_ENV: 'development',
        AUTH_COOKIE_SAME_SITE: 'none',
        AUTH_COOKIE_SECURE: 'false',
      })
    ).toThrow(/AUTH_COOKIE_SAME_SITE=none requires AUTH_COOKIE_SECURE=true/);

    const { app, env, custLoginHeaders, ownerLoginHeaders, custCookie } = await setupStage6Suite({
      AUTH_COOKIE_SECURE: 'true',
      AUTH_COOKIE_SAME_SITE: 'none',
      AUTH_COOKIE_DOMAIN: '.videya.shop',
      SHIPROCKET_WEBHOOK_TOKEN: 'sr_tok_live',
      SHIPROCKET_WEBHOOK_SECRET: 'sr_sec_live',
      RESEND_API_KEY: 're_live_123456',
      RESEND_FROM_EMAIL: 'VIDEYA <concierge@videya.shop>',
      MSG91_AUTH_KEY: 'msg91_key_live',
      MSG91_SENDER_ID: 'VIDEYA',
      MSG91_RECOVERY_OTP_TEMPLATE_ID: 'tpl_rec',
      MSG91_CONTACT_VERIFY_TEMPLATE_ID: 'tpl_cnt',
      MSG91_DELIVERY_OTP_TEMPLATE_ID: 'tpl_del',
    });
    appsToClose.push(app);

    expect(env.shiprocket.webhookToken).toBe('sr_tok_live');
    expect(env.shiprocket.webhookSecret).toBe('sr_sec_live');
    expect(env.notifications.resendFromEmail).toBe('VIDEYA <concierge@videya.shop>');
    expect(env.notifications.msg91DeliveryOtpTemplateId).toBe('tpl_del');
    expect(env.notifications.configured).toBe(true);
    expect(env.auth.cookieSameSite).toBe('none');
    expect(env.auth.cookieDomain).toBe('.videya.shop');

    const custCookieHeader = extractRawSetCookieLine(custLoginHeaders, CUSTOMER_SESSION_COOKIE);
    expect(custCookieHeader).toContain('SameSite=None');
    expect(custCookieHeader).toContain('Secure');
    expect(custCookieHeader).toContain('HttpOnly');
    expect(custCookieHeader).toContain('Domain=.videya.shop');

    const adminCookieHeader = extractRawSetCookieLine(ownerLoginHeaders, ADMIN_SESSION_COOKIE);
    expect(adminCookieHeader).toContain('SameSite=None');
    expect(adminCookieHeader).toContain('Secure');
    expect(adminCookieHeader).toContain('HttpOnly');
    expect(adminCookieHeader).toContain('Domain=.videya.shop');

    const logoutRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {},
    });
    expect(logoutRes.statusCode).toBe(200);
    const clearedHeader = extractRawSetCookieLine(
      logoutRes.headers as Record<string, unknown>,
      CUSTOMER_SESSION_COOKIE
    );
    expect(clearedHeader).toContain('Domain=.videya.shop');
    expect(clearedHeader).toContain('SameSite=None');
  });

  it('7. Exposes /api/v1/customer/overview, /api/v1/drops/upcoming, and /api/v1/deals with strict visibility and auth boundaries', async () => {
    const { app, phase3, phase4, phase5, customerId, custCookie, ownerCookie } =
      await setupStage6Suite();
    appsToClose.push(app);

    // Seed address + order for customer overview
    await phase3.deps.addressRepo.createAddress(customerId, {
      fullName: 'Ananya Deshmukh',
      mobileNumber: '9822222222',
      houseFlatNumber: '12B',
      streetArea: 'Bandra West',
      city: 'Mumbai',
      state: 'Maharashtra',
      pinCode: '400050',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    });
    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    phase4.ordersById.set('ord-ov-1', {
      id: 'ord-ov-1',
      orderNumber: 'VDY-S6-OV1',
      gatewayOrderRef: 'gw-s6-ov1',
      customerId,
      orderStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: '3 days',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: 'INV-OV-1',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'addr-ov',
        fullName: 'Ananya Deshmukh',
        mobileNumber: '9822222222',
        houseFlatNumber: '12B',
        streetArea: 'Bandra West',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400050',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 500_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 446_429,
        cgstPaise: 26_785,
        sgstPaise: 26_786,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Maharashtra',
        sellerGstin: '27AAACV1234F1Z5',
        supplyState: 'Maharashtra',
        finalPayablePaise: 500_000,
        finalPayableInr: 5000,
      },
      items: [
        {
          id: 'oi-ov-1',
          orderId: 'ord-ov-1',
          productId: firstProd.id,
          variantId: firstVar.id,
          slug: firstProd.slug,
          title: firstProd.title,
          subtitle: firstProd.subtitle,
          sku: firstVar.sku,
          hsnCode: '620111',
          size: firstVar.size,
          colorName: firstVar.colorName,
          quantity: 2,
          unitPriceInr: 2500,
          discountInr: 0,
          lineTotalInr: 5000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_785,
          sgstPaise: 26_786,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          publicId: firstProd.images[0]!.public_id,
          eligibleForReview: false,
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: '2026-12-13T11:00:00.000Z',
      updatedAt: '2026-12-13T11:00:00.000Z',
    });

    // Unauthenticated & wrong-portal access denied on /customer/overview
    const unauthOv = await app.inject({ method: 'GET', url: '/api/v1/customer/overview' });
    expect(unauthOv.statusCode).toBe(401);
    const wrongPortalOv = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/overview',
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
    });
    expect(wrongPortalOv.statusCode).toBe(401);

    const okOv = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/overview',
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(okOv.statusCode).toBe(200);
    expect(okOv.json().data.profile.email).toBe('ananya.s6@example.com');
    expect(okOv.json().data.ordersSummary.totalOrders).toBe(1);
    expect(okOv.json().data.ordersSummary.activeOrders).toBe(1);
    expect(okOv.json().data.savedAddressesCount).toBe(1);
    expect(okOv.json().data.defaultAddress.city).toBe('Mumbai');
    expect(okOv.json().data.recentOrders[0].itemsCount).toBe(2);

    // Seed published upcoming, unpublished upcoming, and live drops
    phase5.dropsById.set('drp-pub-soon', {
      id: 'drp-pub-soon',
      code: 'DROP-SOON',
      title: 'Winter Atelier Preview',
      phase: 'upcoming',
      launchDateIst: '2026-12-20T18:00:00+05:30',
      endDateIst: '2026-12-25T23:59:59+05:30',
      productIds: [],
      preOrderEnabled: true,
      published: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    phase5.dropsById.set('drp-priv-draft', {
      id: 'drp-priv-draft',
      code: 'DROP-DRAFT',
      title: 'Internal Draft Drop',
      phase: 'upcoming',
      launchDateIst: '2026-12-18T18:00:00+05:30',
      endDateIst: '2026-12-22T23:59:59+05:30',
      productIds: [],
      preOrderEnabled: false,
      published: false,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    phase5.dropsById.set('drp-live', {
      id: 'drp-live',
      code: 'DROP-LIVE',
      title: 'Live Drop',
      phase: 'live',
      launchDateIst: '2026-12-10T18:00:00+05:30',
      endDateIst: '2026-12-30T23:59:59+05:30',
      productIds: [],
      preOrderEnabled: false,
      published: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const dropsRes = await app.inject({ method: 'GET', url: '/api/v1/drops/upcoming' });
    expect(dropsRes.statusCode).toBe(200);
    expect(dropsRes.json().data.items).toHaveLength(1);
    expect(dropsRes.json().data.items[0].code).toBe('DROP-SOON');

    // Mark first product as featured deal and check GET /api/v1/deals
    firstProd.isFeaturedDeal = true;
    const dealsRes = await app.inject({ method: 'GET', url: '/api/v1/deals' });
    expect(dealsRes.statusCode).toBe(200);
    const dealItems = dealsRes.json().data.items as Array<Record<string, unknown>>;
    expect(dealItems.length).toBeGreaterThanOrEqual(1);
    for (const item of dealItems) {
      expect(item.is_featured_deal).toBe(true);
      expect(item).not.toHaveProperty('cost_price_inr');
    }
    void randomUUID;
  });
});
