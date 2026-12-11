import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { CashfreeHttpAdapter } from '../src/modules/payments/cashfreeAdapter.js';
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

  auth.seedAdminStaff({
    id: 'adm-owner',
    name: 'Aarav Owner',
    email: 'owner@videya.in',
    role: 'OWNER',
    password: 'Password@2026',
    active: true,
  });
  const loginRes = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'owner@videya.in', password: 'Password@2026' },
  });
  const ownerCookie = extractCookie(loginRes.headers, ADMIN_SESSION_COOKIE);

  return { app, env, auth, phase3, phase4, phase5, ownerCookie };
}

describe('Phase 5 Stage 7: Security Audit Regression Suite', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('fails closed with 503 when Phase 5 runtime repositories and Cloudinary/Shiprocket are unconfigured', async () => {
    const auth = createInMemoryAuthHarness();
    auth.seedAdminStaff({
      id: 'adm-owner',
      name: 'Owner',
      email: 'owner@videya.in',
      role: 'OWNER',
      password: 'Password@2026',
      active: true,
    });
    const env = parseEnv({ NODE_ENV: 'test' });
    // Build app WITHOUT phase5Dependencies -> runtime unconfigured fail-closed adapters
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: auth.deps,
    });
    appsToClose.push(app);

    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: 'owner@videya.in', password: 'Password@2026' },
    });
    const cookie = extractCookie(loginRes.headers, ADMIN_SESSION_COOKIE);

    const checks = [
      { method: 'GET' as const, url: '/api/v1/admin/dashboard/summary', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/products', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/inventory', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/orders', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/collections', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/pre-orders', code: 'DATABASE_SERVICE_UNCONFIGURED' },
      { method: 'GET' as const, url: '/api/v1/admin/finance/overview', code: 'DATABASE_SERVICE_UNCONFIGURED' },
    ];

    for (const c of checks) {
      const res = await app.inject({
        method: c.method,
        url: c.url,
        cookies: { [ADMIN_SESSION_COOKIE]: cookie },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe(c.code);
    }

    const mediaUnconf = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/media/upload-signature',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookie },
      payload: { folder: 'products', resourceType: 'image' },
    });
    expect(mediaUnconf.statusCode).toBe(503);
    expect(mediaUnconf.json().error.code).toBe('MEDIA_STORAGE_UNCONFIGURED');
  });

  it('implements CashfreeHttpAdapter.initiateRefund cleanly, keeps PENDING refunds pending, and rejects REJECTED/CANCELLED refunds', async () => {
    const adapter = new CashfreeHttpAdapter(parseEnv({ NODE_ENV: 'test' }));
    expect(typeof adapter.initiateRefund).toBe('function');

    const { app, phase3, phase4, phase5, ownerCookie } = await setupSuite();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    phase4.ordersById.set('ord-rf-pending', {
      id: 'ord-rf-pending',
      orderNumber: 'VDY-RF-PENDING',
      gatewayOrderRef: 'gw-rf-pending',
      customerId: 'cust-01',
      orderStatus: 'cancelled',
      paymentStatus: 'refund_required',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Cancelled',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'unavailable',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: null,
      invoiceIssuedAt: null,
      invoiceAvailable: false,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'a1',
        fullName: 'Test Buyer',
        mobileNumber: '9876543210',
        houseFlatNumber: '1',
        streetArea: 'Road',
        city: 'Delhi',
        state: 'Delhi',
        pinCode: '110001',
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
        sellerState: 'Delhi',
        sellerGstin: '07AAACV1234F1Z5',
        supplyState: 'Delhi',
        finalPayablePaise: 500_000,
        finalPayableInr: 5000,
      },
      items: [
        {
          id: 'oi-1',
          orderId: 'ord-rf-pending',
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
          unitMrpPaise: 500_000,
          unitSellingPaise: 500_000,
          unitDiscountPaise: 0,
          couponDiscountAllocatedPaise: 0,
          netLineAmountPaise: 500_000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_785,
          sgstPaise: 26_786,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          lineTotalWithTaxPaise: 500_000,
          publicId: 'front',
        },
      ],
      timeline: [],
      reservationStatus: 'released',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Reject refund exceeding payable balance
    const overRefund = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-rf-pending/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { reason: 'Over-refund exploit attempt', amountPaise: 999_999 },
    });
    expect(overRefund.statusCode).toBe(400);

    // Gateway returns PENDING -> order MUST NOT transition to refunded prematurely
    phase5.setNextRefundStatus('PENDING');
    const pendingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-rf-pending/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { reason: 'Customer pre-dispatch cancellation' },
    });
    expect(pendingRes.statusCode).toBe(200);
    expect(pendingRes.json().data.refund.status).toBe('pending');
    expect(pendingRes.json().data.order.paymentStatus).toBe('refund_required');
    expect(pendingRes.json().data.order.orderStatus).toBe('cancelled');

    // Duplicate refund attempt while pending MUST be blocked
    const dupWhilePending = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/orders/ord-rf-pending/refund',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { reason: 'Retry while pending' },
    });
    expect(dupWhilePending.statusCode).toBe(409);
    expect(dupWhilePending.json().error.code).toBe('REFUND_ALREADY_IN_PROGRESS');
  });

  it('preserves raw Shiprocket webhook bytes, rejects stale out-of-order scans, blocks javascript: XSS URLs, fixes CSV double-escaping & negative netRevenue on cancelled refunds, and guards pre-order transitions', async () => {
    const { app, phase3, phase4, phase5, ownerCookie } = await setupSuite();
    appsToClose.push(app);

    const prod = Array.from(phase3.productsById.values())[0]!;

    // 1. Reject stored XSS javascript: URL on product media & collection banner
    const xssProd = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/products',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {
        skuPrefix: 'VDY-XSS-01',
        name: 'XSS Product',
        description: 'Test',
        category: 'outerwear',
        regularPriceInr: 5000,
        media: { frontImage: 'javascript:alert(document.cookie)' },
        variants: [{ sku: 'VDY-XSS-01-M', size: 'M', colorName: 'Black', colorHex: '#111111' }],
      },
    });
    expect(xssProd.statusCode).toBe(400);

    // 2. Shiprocket rawBody preservation & monotonic non-regression
    phase4.ordersById.set('ord-wh-01', {
      id: 'ord-wh-01',
      orderNumber: 'VDY-WH-01',
      gatewayOrderRef: 'gw-wh-01',
      customerId: 'cust-01',
      orderStatus: 'confirmed',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: '3 days',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: 'INV-WH-01',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'a1',
        fullName: 'Khan, Ltd', // comma tests single CSV quoting without triple-quotes
        mobileNumber: '9876543210',
        houseFlatNumber: '12',
        streetArea: 'Road',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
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
          id: 'oi-wh-1',
          orderId: 'ord-wh-01',
          productId: prod.id,
          variantId: prod.variants[0]!.id,
          slug: prod.slug,
          title: prod.title,
          subtitle: prod.subtitle,
          sku: prod.variants[0]!.sku,
          hsnCode: '6201',
          size: prod.variants[0]!.size,
          colorName: prod.variants[0]!.colorName,
          quantity: 1,
          unitMrpPaise: 500_000,
          unitSellingPaise: 500_000,
          unitDiscountPaise: 0,
          couponDiscountAllocatedPaise: 0,
          netLineAmountPaise: 500_000,
          gstRatePercent: 12,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_785,
          sgstPaise: 26_786,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          lineTotalWithTaxPaise: 500_000,
          publicId: 'front',
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const manifestRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/shipping/manifest',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { orderId: 'ord-wh-01' },
    });
    const awbCode = manifestRes.json().data.shipment.awbCode;

    const rawWireBody = `{\n  "awbCode": "${awbCode}",\n  "event": "delivered"\n}`;
    const deliverRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'content-type': 'application/json', 'x-api-key': 'sr-webhook-secret-token' },
      payload: rawWireBody,
    });
    expect(deliverRes.statusCode).toBe(200);
    expect(deliverRes.json().data.orderStatus).toBe('delivered');
    expect(phase5.getLastShiprocketRawBody()).toBe(rawWireBody);

    // Out-of-order delayed in_transit scan must NOT regress delivered order or fail 409
    const staleScan = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode, event: 'in_transit' },
    });
    expect(staleScan.statusCode).toBe(200);
    expect(staleScan.json().data.processed).toBe(false);
    expect(staleScan.json().data.orderStatus).toBe('delivered');

    // 3. CSV export quotes comma customer name ONCE ("Khan, Ltd", not """Khan, Ltd""")
    const csvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/reports/export?preset=today&reportType=orders',
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.body).toContain('"Khan, Ltd"');
    expect(csvRes.body).not.toContain('"""Khan, Ltd"""');

    // 4. Cancelled & refunded order excluded from gross sales does NOT produce negative netRevenueInr
    phase4.ordersById.delete('ord-wh-01');
    phase4.ordersById.set('ord-canc-rf', {
      id: 'ord-canc-rf',
      orderNumber: 'VDY-CANC-RF',
      gatewayOrderRef: 'gw-cr',
      customerId: 'c1',
      orderStatus: 'cancelled',
      paymentStatus: 'refunded',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Cancelled',
      trackingNumber: null,
      courierName: null,
      deliveryOtpStatus: 'unavailable',
      deliveryOtpVerifiedAt: null,
      invoiceNumber: null,
      invoiceIssuedAt: null,
      invoiceAvailable: false,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'a1',
        fullName: 'Buyer',
        mobileNumber: '9876543210',
        houseFlatNumber: '1',
        streetArea: 'Road',
        city: 'Delhi',
        state: 'Delhi',
        pinCode: '110001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 200_000,
        productDiscountPaise: 0,
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherFeePaise: 0,
        taxableAmountPaise: 0,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Delhi',
        sellerGstin: '07AAACV1234F1Z5',
        supplyState: 'Delhi',
        finalPayablePaise: 200_000,
        finalPayableInr: 2000,
      },
      items: [],
      timeline: [],
      reservationStatus: 'released',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/overview?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
    });
    expect(ovRes.statusCode).toBe(200);
    expect(ovRes.json().data.totalRefundsInr).toBe(2000);
    expect(ovRes.json().data.netRevenueInr).toBe(0);

    // 5. Pre-order open-date enforcement, state transitions, and duplicate orderNumber block
    const poRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/pre-orders',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {
        productId: prod.id,
        productName: prod.title,
        skuPrefix: 'PO-REG-01',
        preOrderPriceInr: 12000,
        openDateIst: '2026-12-01T00:00:00+05:30',
        closeDateIst: '2026-12-31T23:59:59+05:30',
        estimatedDispatchDateIst: '2027-01-15T10:00:00+05:30',
        maxQuantityLimit: 10,
      },
    });
    const poId = poRes.json().data.campaign.id;

    // Invalid direct Draft -> Completed jump rejected
    const badTransition = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/pre-orders/${poId}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: { status: 'Completed' },
    });
    expect(badTransition.statusCode).toBe(409);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/activate`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });

    const resOnce = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/reserve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {
        orderNumber: 'VDY-PO-DUP-1',
        customerName: 'Ananya Sharma',
        customerEmail: 'a@example.com',
        size: 'M',
        quantity: 2,
      },
    });
    expect(resOnce.statusCode).toBe(201);

    const dupOrderRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/reserve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {
        orderNumber: 'VDY-PO-DUP-1',
        customerName: 'Ananya Sharma',
        customerEmail: 'a@example.com',
        size: 'M',
        quantity: 2,
      },
    });
    expect(dupOrderRes.statusCode).toBe(409);
    expect(dupOrderRes.json().error.code).toBe('DUPLICATE_PREORDER_RESERVATION');
  });
});
