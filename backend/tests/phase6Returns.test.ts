import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';
import { createInMemoryPhase5Harness } from './helpers/inMemoryPhase5Deps.js';
import { createInMemoryPhase6Harness } from './helpers/inMemoryPhase6Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';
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

  // Register and log in 2 customers (ownership isolation)
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Ananya Verma',
      email: 'ananya@example.com',
      mobile: '+919811111111',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const loginC1 = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'ananya@example.com', password: 'Password@2026' },
  });
  const c1Cookie = extractCookie(loginC1.headers, CUSTOMER_SESSION_COOKIE);
  const c1Id = loginC1.json().data.user.id;

  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Rohan Das',
      email: 'rohan@example.com',
      mobile: '+919822222222',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const loginC2 = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'rohan@example.com', password: 'Password@2026' },
  });
  const c2Cookie = extractCookie(loginC2.headers, CUSTOMER_SESSION_COOKIE);

  // Seed Admin OWNER and MANAGER
  auth.seedAdminStaff({
    id: 'adm-owner',
    name: 'Aarav Owner',
    email: 'owner@videya.in',
    role: 'OWNER',
    password: 'Password@2026',
    active: true,
  });
  auth.seedAdminStaff({
    id: 'adm-mgr',
    name: 'Meera Manager',
    email: 'manager@videya.in',
    role: 'MANAGER',
    password: 'Password@2026',
    active: true,
  });
  const ownerLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'owner@videya.in', password: 'Password@2026' },
  });
  const mgrLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'manager@videya.in', password: 'Password@2026' },
  });

  const ownerCookie = extractCookie(ownerLogin.headers, ADMIN_SESSION_COOKIE);
  const mgrCookie = extractCookie(mgrLogin.headers, ADMIN_SESSION_COOKIE);

  // Seed a delivered order with 2 items (qty 2 of SKU1 + qty 1 of SKU2) for c1
  const products = Array.from(phase3.productsById.values());
  const prod1 = products[0]!;
  const var1 = prod1.variants[0]!;
  const orderId = 'ord-ret-01';
  phase4.ordersById.set(orderId, {
    id: orderId,
    orderNumber: 'VDY-RET-1001',
    gatewayOrderRef: 'gw-ret-1001',
    customerId: c1Id,
    orderStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: 'Delivered',
    trackingNumber: 'AWB-DEL-01',
    courierName: 'Delhivery',
    deliveryOtpStatus: 'delivery_completed',
    deliveryOtpVerifiedAt: new Date(Date.now() - 2 * 24 * 3600_000).toISOString(),
    invoiceNumber: 'INV-1001',
    invoiceIssuedAt: new Date().toISOString(),
    invoiceAvailable: true,
    expiresAt: new Date().toISOString(),
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Ananya Verma',
      mobileNumber: '9811111111',
      houseFlatNumber: '10A',
      streetArea: 'Hauz Khas',
      city: 'New Delhi',
      state: 'Delhi',
      pinCode: '110016',
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
    billing: {
      currency: 'INR',
      productSubtotalPaise: 1_000_000, // 10,000 INR
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 10_000, // 100 INR
      packagingFeePaise: 0,
      otherFeePaise: 0,
      taxableAmountPaise: 892_857,
      cgstPaise: 53_571,
      sgstPaise: 53_572,
      igstPaise: 0,
      roundingAdjustmentInr: 0,
      taxInclusive: true,
      taxMode: 'intra_state',
      sellerState: 'Delhi',
      sellerGstin: '07AAACV1234F1Z5',
      supplyState: 'Delhi',
      finalPayablePaise: 1_010_000,
      finalPayableInr: 10100,
    },
    items: [
      {
        id: 'oi-ret-1',
        orderId,
        productId: prod1.id,
        variantId: var1.id,
        slug: prod1.slug,
        title: prod1.title,
        subtitle: prod1.subtitle,
        sku: var1.sku,
        hsnCode: '6201',
        size: var1.size,
        colorName: var1.colorName,
        quantity: 2,
        unitMrpPaise: 500_000,
        unitSellingPaise: 500_000,
        unitDiscountPaise: 0,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: 1_000_000,
        gstRatePercent: 12,
        taxableAmountPaise: 892_857,
        cgstPaise: 53_571,
        sgstPaise: 53_572,
        igstPaise: 0,
        totalTaxPaise: 107_143,
        lineTotalWithTaxPaise: 1_000_000,
        publicId: 'front',
      },
    ],
    timeline: [],
    reservationStatus: 'committed',
    createdAt: new Date(Date.now() - 4 * 24 * 3600_000).toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { app, auth, phase3, phase4, phase5, phase6, c1Cookie, c2Cookie, ownerCookie, mgrCookie, orderId, prod1, var1 };
}

describe('Phase 6: Customer & Admin Returns, Partial Returns, Pickup, Inspection, Restock & Cashfree Refunds', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('fails closed when ReturnPolicyPort is unconfigured, enforces customer ownership, expiry window, non-returnable categories, evidence, and partial quantity bounds', async () => {
    const { app, phase4, phase5, phase6, c1Cookie, c2Cookie, orderId, prod1 } = await setupSuite();
    appsToClose.push(app);

    // 1. Fail closed if return policy unconfigured
    phase6.setPolicyConfigured(false);
    const unconfElig = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/return-eligibility`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
    });
    expect(unconfElig.statusCode).toBe(503);
    expect(unconfElig.json().error.code).toBe('RETURN_POLICY_NOT_CONFIGURED');

    phase6.setPolicyConfigured(true);

    // 2. Wrong customer ownership blocked
    const wrongCust = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/return-eligibility`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: c2Cookie },
    });
    expect(wrongCust.statusCode).toBe(404);

    // 3. Defective item requires evidence URL & rejects javascript: XSS evidence
    const missingEv = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        requestType: 'return',
        reason: 'defective_damaged',
        customerNote: 'Seam ripped on cuff',
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    expect(missingEv.statusCode).toBe(400);

    const xssEv = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        requestType: 'return',
        reason: 'defective_damaged',
        customerNote: 'Seam ripped',
        evidenceUrls: ['javascript:alert(1)'],
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    expect(xssEv.statusCode).toBe(400);

    // 4. Quantity > purchased rejected
    const excessQty = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Too large across shoulders',
        items: [{ orderItemId: 'oi-ret-1', quantity: 3 }],
      },
    });
    expect(excessQty.statusCode).toBe(409);
    expect(excessQty.json().error.code).toBe('RETURN_QUANTITY_EXCEEDED');

    // 5. Partial return (1 of 2 units) with Idempotency-Key succeeds & replays cleanly
    const partial1 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-idem-001' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Returning one medium size unit',
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    expect(partial1.statusCode).toBe(201);
    expect(partial1.json().data.replayed).toBe(false);

    const replay1 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-idem-001' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Returning one medium size unit',
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    expect(replay1.statusCode).toBe(200);
    expect(replay1.json().data.replayed).toBe(true);

    // 6. Second overlapping return requesting 2 units (when 1 is active) blocked (1 + 2 > 2 purchased)
    const overlapExcess = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Trying to exceed purchased qty across requests',
        items: [{ orderItemId: 'oi-ret-1', quantity: 2 }],
      },
    });
    expect(overlapExcess.statusCode).toBe(409);
    expect(overlapExcess.json().error.code).toBe('RETURN_QUANTITY_EXCEEDED');

    // 7. Expired window & non-returnable category checks
    phase4.ordersById.get(orderId)!.deliveryOtpVerifiedAt = new Date(
      Date.now() - 45 * 24 * 3600_000
    ).toISOString();
    const expiredElig = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/return-eligibility`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
    });
    expect(expiredElig.json().data.eligible).toBe(false);

    // Restore date, test non-returnable accessories
    phase4.ordersById.get(orderId)!.deliveryOtpVerifiedAt = new Date().toISOString();
    phase5.productsById.get(prod1.id)!.category = 'accessories';
    const nonReturnableElig = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/return-eligibility`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
    });
    expect(nonReturnableElig.json().data.eligible).toBe(false);
  });

  it('executes complete return lifecycle: approve -> idempotent pickup -> receive -> inspect -> single restock ONLY for sellable units -> OWNER-only Cashfree prorated refund with PENDING/SUCCESS reconciliation', async () => {
    const { app, phase5, phase6, c1Cookie, ownerCookie, mgrCookie, orderId, var1 } = await setupSuite();
    appsToClose.push(app);

    const stockBeforeReturn = phase5.productsById.get(var1.productId)!.variants[0]!.stockQty;

    // Customer submits partial return for 1 of 2 units (5,000 INR item out of 10,000 INR order + 100 INR shipping)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Swapping to different piece',
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    const ret = createRes.json().data.returnRequest;
    const retItemId = ret.items[0].id;

    // Restock & Refund MUST fail before Inspection Passed
    const earlyRestock = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(earlyRestock.statusCode).toBe(409);

    const earlyRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(earlyRefund.statusCode).toBe(409);

    // Approve return -> stock unchanged
    const appRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { note: 'Approved within 30-day window' },
    });
    expect(appRes.statusCode).toBe(200);
    expect(phase5.productsById.get(var1.productId)!.variants[0]!.stockQty).toBe(stockBeforeReturn);

    // Reverse pickup unconfigured -> fail closed 503
    phase6.setReversePickupConfigured(false);
    const unconfPkp = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(unconfPkp.statusCode).toBe(503);

    phase6.setReversePickupConfigured(true);
    const pkp1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { preferredCourier: 'BlueDart Reverse' },
    });
    expect(pkp1.statusCode).toBe(201);
    const awb = pkp1.json().data.returnRequest.pickup.awbCode;

    // Duplicate pickup call returns existing pickup cleanly
    const pkp2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(pkp2.statusCode).toBe(200);
    expect(pkp2.json().data.created).toBe(false);
    expect(phase6.getReversePickupCalls()).toBe(1);

    // Customer cannot cancel once Pickup Scheduled
    const lateCancel = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/returns/${ret.id}/cancel`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {},
    });
    expect(lateCancel.statusCode).toBe(409);

    // Shiprocket reverse pickup webhook moves In Transit -> Received
    const whInTransit = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket/returns',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode: awb, event: 'in_transit' },
    });
    expect(whInTransit.statusCode).toBe(200);
    expect(whInTransit.json().data.returnStatus).toBe('In Transit');

    // Admin confirms received -> Inspection Pending
    const recvRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: retItemId, receivedQty: 1 }] },
    });
    expect(recvRes.statusCode).toBe(200);
    expect(recvRes.json().data.returnRequest.status).toBe('Inspection Pending');

    // Inspect Passed (seal_intact -> 1 restockable unit)
    const inspectRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Tags intact, unworn condition verified',
        itemOutcomes: [
          {
            returnItemId: retItemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
        ],
      },
    });
    expect(inspectRes.statusCode).toBe(200);
    expect(inspectRes.json().data.returnRequest.status).toBe('Inspection Passed');

    // Restock passed items once (+1); replay returns alreadyRestocked without incrementing twice!
    const restock1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(restock1.statusCode).toBe(200);
    expect(restock1.json().data.restockedUnits).toBe(1);
    expect(phase5.productsById.get(var1.productId)!.variants[0]!.stockQty).toBe(stockBeforeReturn + 1);

    const restock2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(restock2.statusCode).toBe(200);
    expect(restock2.json().data.alreadyRestocked).toBe(true);
    expect(phase5.productsById.get(var1.productId)!.variants[0]!.stockQty).toBe(stockBeforeReturn + 1);

    // MANAGER blocked from Cashfree refund (`403`)
    const mgrRefundAttempt = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(mgrRefundAttempt.statusCode).toBe(403);

    // OWNER executes refund: 1 of 2 items -> prorated 500,000 paise (shipping excluded for size_fit per policy)
    phase5.setNextRefundStatus('SUCCESS');
    const ownerRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(ownerRefund.statusCode).toBe(200);
    expect(ownerRefund.json().data.returnRequest.status).toBe('Refunded');
    expect(ownerRefund.json().data.returnRequest.refund.productRefundPaise).toBe(500_000);
    expect(ownerRefund.json().data.returnRequest.refund.shippingRefundPaise).toBe(0);
    expect(ownerRefund.json().data.returnRequest.refund.totalRefundPaise).toBe(500_000);

    // Duplicate refund attempt rejected cleanly
    const dupRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(dupRefund.statusCode).toBe(409);
  });

  it('blocks refund and inventory restocking when inspection fails due to customer-damaged item', async () => {
    const { app, phase5, c1Cookie, ownerCookie, mgrCookie, orderId, var1 } = await setupSuite();
    appsToClose.push(app);
    const stockBefore = phase5.productsById.get(var1.productId)!.variants[0]!.stockQty;

    const cRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: c1Cookie },
      payload: {
        orderId,
        reason: 'changed_mind',
        customerNote: 'Changed mind',
        items: [{ orderItemId: 'oi-ret-1', quantity: 1 }],
      },
    });
    const retId = cRes.json().data.returnRequest.id;
    const itemId = cRes.json().data.returnRequest.items[0].id;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: itemId, receivedQty: 1 }] },
    });

    const failInspect = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Heavy stain and missing tags caused by customer',
        itemOutcomes: [
          {
            returnItemId: itemId,
            restockablePassedQty: 0,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 1,
            conditionGrade: 'customer_damaged',
          },
        ],
      },
    });
    expect(failInspect.statusCode).toBe(200);
    expect(failInspect.json().data.returnRequest.status).toBe('Inspection Failed');

    const blockedRestock = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(blockedRestock.statusCode).toBe(409);
    expect(phase5.productsById.get(var1.productId)!.variants[0]!.stockQty).toBe(stockBefore);

    const blockedRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(blockedRefund.statusCode).toBe(409);
  });
});
