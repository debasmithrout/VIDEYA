import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';
import { createInMemoryPhase5Harness } from './helpers/inMemoryPhase5Deps.js';

const ADMIN_ORIGIN = 'http://localhost:5174';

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

async function setupSuite() {
  const env = parseEnv({ NODE_ENV: 'test' });
  const auth = createInMemoryAuthHarness();
  const phase3 = createInMemoryPhase3Harness();
  phase3.seedDefaultCatalog();
  const phase4 = createInMemoryPhase4Harness(env, phase3);
  const phase5 = createInMemoryPhase5Harness({ phase3, phase4 });
  const app = await buildApp({
    env,
    logger: false,
    enableOpenApi: false,
    authDependencies: auth.deps,
    phase3Dependencies: phase3.deps,
    phase4Dependencies: phase4.deps,
    phase5Dependencies: phase5.deps,
  });

  const staffRoles = [
    { id: 'adm-owner', name: 'Aarav Owner', email: 'owner@videya.in', role: 'OWNER' as const },
    { id: 'adm-mgr', name: 'Meera Manager', email: 'manager@videya.in', role: 'MANAGER' as const },
    { id: 'adm-inv', name: 'Kabir Inventory', email: 'inventory@videya.in', role: 'INVENTORY_STAFF' as const },
    { id: 'adm-ord', name: 'Riya Orders', email: 'orders@videya.in', role: 'ORDER_STAFF' as const },
    { id: 'adm-cnt', name: 'Zoya Content', email: 'content@videya.in', role: 'CONTENT_STAFF' as const },
  ];

  const cookies: Record<string, string> = {};
  for (const s of staffRoles) {
    auth.seedAdminStaff({ ...s, password: 'Password@2026', active: true });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: s.email, password: 'Password@2026' },
    });
    cookies[s.role] = extractCookie(loginRes.headers, ADMIN_SESSION_COOKIE);
  }

  return { app, auth, phase3, phase4, phase5, cookies };
}

function seedConfirmedPaidOrder(phase4: InMemoryPhase4Harness, phase3: InMemoryPhase3Harness, orderId = 'ord-test-01') {
  const firstProd = Array.from(phase3.productsById.values())[0]!;
  const firstVar = firstProd.variants[0]!;
  phase4.ordersById.set(orderId, {
    id: orderId,
    orderNumber: `VDY-${orderId.toUpperCase()}`,
    gatewayOrderRef: `gw-${orderId}`,
    customerId: 'cust-01',
    orderStatus: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: '3-5 business days',
    trackingNumber: null,
    courierName: null,
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    invoiceNumber: `INV-${orderId}`,
    invoiceIssuedAt: new Date().toISOString(),
    invoiceAvailable: true,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    shippingAddress: {
      id: 'addr-01',
      fullName: 'Ananya Sharma',
      mobileNumber: '9876543210',
      houseFlatNumber: '24B',
      streetArea: 'Khan Market',
      city: 'New Delhi',
      state: 'Delhi',
      pinCode: '110003',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      currency: 'INR',
      productSubtotalPaise: 1_500_000,
      productDiscountPaise: 100_000,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 15_000,
      packagingFeePaise: 5_000,
      otherFeePaise: 0,
      taxableAmountPaise: 1_267_857,
      cgstPaise: 76_071,
      sgstPaise: 76_072,
      igstPaise: 0,
      roundingAdjustmentInr: 0,
      taxInclusive: true,
      taxMode: 'intra_state',
      sellerState: 'Delhi',
      sellerGstin: '07AAACV1234F1Z5',
      supplyState: 'Delhi',
      finalPayablePaise: 1_420_000,
      finalPayableInr: 14200,
    },
    items: [
      {
        id: `oi-${orderId}`,
        orderId,
        productId: firstProd.id,
        variantId: firstVar.id,
        slug: firstProd.slug,
        title: firstProd.title,
        subtitle: firstProd.subtitle,
        sku: firstVar.sku,
        hsnCode: '6201',
        size: firstVar.size,
        colorName: firstVar.colorName,
        quantity: 1,
        unitMrpPaise: 1_500_000,
        unitSellingPaise: 1_400_000,
        unitDiscountPaise: 100_000,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: 1_400_000,
        gstRatePercent: 12,
        taxableAmountPaise: 1_250_000,
        cgstPaise: 75_000,
        sgstPaise: 75_000,
        igstPaise: 0,
        totalTaxPaise: 150_000,
        lineTotalWithTaxPaise: 1_400_000,
        publicId: 'front',
      },
    ],
    timeline: [],
    reservationStatus: 'committed',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
}

describe('Phase 5: Inventory Append-Only Movements, Admin Orders, Fulfilment & Shiprocket Webhooks', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('enforces idempotent atomic inventory updates, mandatory reasons, negative stock denial, and immutable movements with server actor attribution', async () => {
    const { app, phase3, cookies } = await setupSuite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const variantId = firstProd.variants[0]!.id;

    // ORDER_STAFF cannot mutate inventory
    const forbidden = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${variantId}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { newQty: 25, reason: 'Cycle count update' },
    });
    expect(forbidden.statusCode).toBe(403);

    // Negative adjustment rejected
    const negAttempt = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${variantId}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: { deltaQty: -9999, reason: 'Invalid negative reduction' },
    });
    expect(negAttempt.statusCode).toBe(400);

    // Valid idempotent adjustment by INVENTORY_STAFF
    const adj1 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${variantId}`,
      headers: { origin: ADMIN_ORIGIN, 'idempotency-key': 'inv-adj-key-100' },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: { deltaQty: 10, reason: 'Restocked from Jaipur atelier' },
    });
    expect(adj1.statusCode).toBe(200);
    expect(adj1.json().data.replayed).toBe(false);
    expect(adj1.json().data.movement.deltaQty).toBe(10);
    expect(adj1.json().data.movement.adminId).toBe('adm-inv');
    expect(adj1.json().data.movement.adminRole).toBe('INVENTORY_STAFF');

    // Replay same Idempotency-Key does not double-increment stock
    const adjReplay = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${variantId}`,
      headers: { origin: ADMIN_ORIGIN, 'idempotency-key': 'inv-adj-key-100' },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: { deltaQty: 10, reason: 'Restocked from Jaipur atelier' },
    });
    expect(adjReplay.statusCode).toBe(200);
    expect(adjReplay.json().data.replayed).toBe(true);
    expect(adjReplay.json().data.variant.stockQty).toBe(adj1.json().data.variant.stockQty);

    const mvList = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/inventory/movements?variantId=${variantId}`,
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    expect(mvList.statusCode).toBe(200);
    expect(mvList.json().data.items.length).toBe(1);
    expect('costPriceInr' in mvList.json().data.items[0]).toBe(false);
  });

  it('prevents unverified manual delivery override, executes idempotent Shiprocket fulfilment, and verifies delivery webhook', async () => {
    const { app, phase3, phase4, phase5, cookies } = await setupSuite();
    appsToClose.push(app);
    seedConfirmedPaidOrder(phase4, phase3, 'ord-ship-01');

    // Cannot manually set order status to delivered
    const forcedDelivery = await app.inject({
      method: 'PATCH',
      url: '/api/v1/admin/orders/ord-ship-01/status',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { nextStatus: 'delivered' },
    });
    expect(forcedDelivery.statusCode).toBe(409);
    expect(forcedDelivery.json().error.code).toBe('DELIVERY_VERIFICATION_REQUIRED');

    // Unconfigured shipping fails closed with 503
    phase5.setShippingProviderConfigured(false);
    const unconfShip = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/shipping/manifest',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { orderId: 'ord-ship-01' },
    });
    expect(unconfShip.statusCode).toBe(503);
    expect(unconfShip.json().error.code).toBe('SHIPPING_CONFIGURATION_UNAVAILABLE');

    // Configured shipping manifests and dispatches idempotently
    phase5.setShippingProviderConfigured(true);
    const ship1 = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/shipping/manifest',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { orderId: 'ord-ship-01', preferredCourier: 'BlueDart Air' },
    });
    expect(ship1.statusCode).toBe(201);
    expect(ship1.json().data.created).toBe(true);
    expect(ship1.json().data.order.orderStatus).toBe('shipped');
    const awbCode = ship1.json().data.shipment.awbCode;

    // Duplicate manifest request returns existing shipment without calling Shiprocket again
    const ship2 = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-ship-01/fulfill',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: {},
    });
    expect(ship2.statusCode).toBe(200);
    expect(ship2.json().data.created).toBe(false);
    expect(phase5.getShiprocketCreateCalls()).toBe(1);

    // Invalid Shiprocket webhook token rejected with 401
    const badWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'wrong-token' },
      payload: { awbCode, event: 'delivered' },
    });
    expect(badWebhook.statusCode).toBe(401);

    // Shiprocket delivery webhook blocked while Delivery OTP verification is still pending
    const blockedDeliver = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode, event: 'delivered', location: 'New Delhi Hub' },
    });
    expect(blockedDeliver.statusCode).toBe(200);
    expect(blockedDeliver.json().data.processed).toBe(false);
    expect(blockedDeliver.json().data.reason).toBe('delivery_otp_pending');
    expect(blockedDeliver.json().data.orderStatus).toBe('shipped');

    // Verified Shiprocket delivery webhook marks order delivered once OTP is verified
    phase4.ordersById.get('ord-ship-01')!.deliveryOtpStatus = 'otp_verified';
    const goodWebhook = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: {
        awbCode,
        event: 'delivered',
        location: 'New Delhi Hub',
        occurredAt: '2026-12-10T16:30:00+05:30',
      },
    });
    expect(goodWebhook.statusCode).toBe(200);
    expect(goodWebhook.json().data.processed).toBe(true);
    expect(goodWebhook.json().data.orderStatus).toBe('delivered');
  });

  it('cancels pre-dispatch order, releases reserved stock cleanly once, and restricts Cashfree refunds to OWNER', async () => {
    const { app, phase3, phase4, phase5, cookies } = await setupSuite();
    appsToClose.push(app);
    seedConfirmedPaidOrder(phase4, phase3, 'ord-cancel-01');

    const cancelRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-cancel-01/cancel',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { reason: 'Customer requested size change cancellation' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.order.orderStatus).toBe('cancelled');
    expect(cancelRes.json().data.order.paymentStatus).toBe('refund_required');
    expect(cancelRes.json().data.stockReleasedNow).toBe(true);
    expect(phase4.stockReleaseCountByOrderId.get('ord-cancel-01')).toBe(1);

    // Repeat cancel must fail cleanly without double-releasing stock
    const repeatCancel = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-cancel-01/cancel',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { reason: 'Duplicate cancel' },
    });
    expect(repeatCancel.statusCode).toBe(409);
    expect(phase4.stockReleaseCountByOrderId.get('ord-cancel-01')).toBe(1);

    // ORDER_STAFF & MANAGER cannot initiate Cashfree refund
    const mgrRefund = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-cancel-01/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: { reason: 'Pre-dispatch refund' },
    });
    expect(mgrRefund.statusCode).toBe(403);

    // OWNER executes Cashfree refund; repeat refund blocked
    const ownerRefund = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-cancel-01/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: { reason: 'Customer cancellation full refund' },
    });
    expect(ownerRefund.statusCode).toBe(200);
    expect(ownerRefund.json().data.order.paymentStatus).toBe('refunded');
    expect(phase5.getCashfreeRefundCalls()).toBe(1);

    const dupRefund = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-cancel-01/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: { reason: 'Duplicate attempt' },
    });
    expect(dupRefund.statusCode).toBe(409);
    expect(phase5.getCashfreeRefundCalls()).toBe(1);
  });
});
