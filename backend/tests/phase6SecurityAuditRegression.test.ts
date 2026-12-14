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

async function setupAuditSuite() {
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

  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Ananya Roy',
      email: 'ananya.audit@example.com',
      mobile: '+919877777771',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const custLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'ananya.audit@example.com', password: 'Password@2026' },
  });
  const custCookie = extractCookie(custLogin.headers, CUSTOMER_SESSION_COOKIE);
  const custId = custLogin.json().data.user.id as string;

  auth.seedAdminStaff({
    id: 'adm-owner-aud',
    name: 'Aarav Owner',
    email: 'owner.aud@videya.in',
    role: 'OWNER',
    password: 'Password@2026',
    active: true,
  });
  auth.seedAdminStaff({
    id: 'adm-mgr-aud',
    name: 'Meera Manager',
    email: 'mgr.aud@videya.in',
    role: 'MANAGER',
    password: 'Password@2026',
    active: true,
  });
  auth.seedAdminStaff({
    id: 'adm-cnt-aud',
    name: 'Zoya Content',
    email: 'cnt.aud@videya.in',
    role: 'CONTENT_STAFF',
    password: 'Password@2026',
    active: true,
  });

  const oLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'owner.aud@videya.in', password: 'Password@2026' },
  });
  const mLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'mgr.aud@videya.in', password: 'Password@2026' },
  });
  const cLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'cnt.aud@videya.in', password: 'Password@2026' },
  });

  const ownerCookie = extractCookie(oLogin.headers, ADMIN_SESSION_COOKIE);
  const mgrCookie = extractCookie(mLogin.headers, ADMIN_SESSION_COOKIE);
  const cntCookie = extractCookie(cLogin.headers, ADMIN_SESSION_COOKIE);

  const prod = Array.from(phase3.productsById.values())[0]!;
  const variant = prod.variants[0]!;

  // 2-unit delivered online order with deliveryFeePaise (15,000) + packagingFeePaise (5,000) = 20,000
  const orderId = 'ord-audit-01';
  phase4.ordersById.set(orderId, {
    id: orderId,
    orderNumber: 'VDY-AUD-1001',
    gatewayOrderRef: 'gw-aud-1001',
    customerId: custId,
    orderStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: 'Delivered',
    trackingNumber: 'AWB-AUD-01',
    courierName: 'Delhivery',
    deliveryOtpStatus: 'delivery_completed',
    deliveryOtpVerifiedAt: new Date().toISOString(),
    invoiceNumber: 'INV-AUD-1001',
    invoiceIssuedAt: new Date().toISOString(),
    invoiceAvailable: true,
    expiresAt: new Date().toISOString(),
    shippingAddress: {
      id: 'addr-aud-1',
      fullName: 'Ananya Roy',
      mobileNumber: '9877777771',
      houseFlatNumber: '12B',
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
      productSubtotalPaise: 1_000_000,
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 15_000,
      packagingFeePaise: 5_000,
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
      finalPayablePaise: 1_020_000,
      finalPayableInr: 10200,
    },
    items: [
      {
        id: 'oi-aud-1',
        orderId,
        productId: prod.id,
        variantId: variant.id,
        slug: prod.slug,
        title: prod.title,
        subtitle: prod.subtitle,
        sku: variant.sku,
        hsnCode: '6201',
        size: variant.size,
        colorName: variant.colorName,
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
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  phase4.paymentTxById.set('pay-aud-1', {
    id: 'pay-aud-1',
    orderId,
    customerId: custId,
    gatewayOrderRef: 'gw-aud-1001',
    provider: 'cashfree',
    cfOrderId: 'cf-aud-1',
    cfPaymentId: 'cfp-aud-1',
    paymentSessionId: 'ps-aud-1',
    paymentGatewayUrl: null,
    amountPaise: 1_020_000,
    currency: 'INR',
    status: 'paid',
    failureReason: null,
    signatureVerified: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });

  return { app, auth, phase3, phase4, phase5, phase6, custId, custCookie, ownerCookie, mgrCookie, cntCookie, orderId, prod, variant };
}

describe('Phase 6 Stage 7: Security Audit Regression Suite', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('keeps Closed refunded returns deducted from return eligibility, prevents duplicate shipping fee refunds, supports pending refund reconciliation, and rejects COD Cashfree calls', async () => {
    const { app, phase4, phase5, phase6, custCookie, ownerCookie, mgrCookie, orderId } =
      await setupAuditSuite();
    appsToClose.push(app);

    // 1. Return #1: 1 of 2 defective units
    const r1 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId,
        reason: 'defective_damaged',
        customerNote: 'Button cracked on delivery',
        evidenceUrls: ['https://res.cloudinary.com/videya/image/upload/v1/ret1.jpg'],
        items: [{ orderItemId: 'oi-aud-1', quantity: 1 }],
      },
    });
    expect(r1.statusCode).toBe(201);
    const ret1Id = r1.json().data.returnRequest.id as string;
    const ret1ItemId = r1.json().data.returnRequest.items[0].id as string;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: ret1ItemId, receivedQty: 1 }] },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Verified cracked button defect',
        itemOutcomes: [
          {
            returnItemId: ret1ItemId,
            restockablePassedQty: 0,
            defectClaimPassedQty: 1,
            rejectedDamagedQty: 0,
            conditionGrade: 'factory_defective',
          },
        ],
      },
    });

    // Cashfree returns PENDING -> return enters Refund Pending (NOT Refunded), duplicate refund rejected
    phase5.setNextRefundStatus('PENDING');
    const pendingRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(pendingRefund.statusCode).toBe(200);
    expect(pendingRefund.json().data.returnRequest.status).toBe('Refund Pending');
    expect(pendingRefund.json().data.returnRequest.refund.status).toBe('pending');
    expect(pendingRefund.json().data.returnRequest.refund.shippingRefundPaise).toBe(20_000);

    // MANAGER blocked from reconciling refund
    const mgrReconcile = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund/reconcile`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(mgrReconcile.statusCode).toBe(403);

    // OWNER reconciles once Cashfree reports SUCCESS -> Refunded
    phase5.setNextRefundStatus('SUCCESS');
    const okReconcile = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund/reconcile`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(okReconcile.statusCode).toBe(200);
    expect(okReconcile.json().data.returnRequest.status).toBe('Refunded');
    expect(okReconcile.json().data.returnRequest.refund.status).toBe('completed');

    // Simulate return transitioning to 'Closed'
    phase6.returnsById.get(ret1Id)!.status = 'Closed';

    // CRITICAL REGRESSION: Closed refunded unit MUST STILL be deducted from eligibility & creation!
    const eligAfterClosed = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/return-eligibility`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(eligAfterClosed.statusCode).toBe(200);
    expect(eligAfterClosed.json().data.items[0].alreadyReturnedOrPendingQty).toBe(1);
    expect(eligAfterClosed.json().data.items[0].remainingEligibleQty).toBe(1);

    const doubleClaim = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId,
        reason: 'defective_damaged',
        customerNote: 'Trying to return 2 units after 1 already closed+refunded',
        evidenceUrls: ['https://res.cloudinary.com/videya/image/upload/v1/ret2.jpg'],
        items: [{ orderItemId: 'oi-aud-1', quantity: 2 }],
      },
    });
    expect(doubleClaim.statusCode).toBe(409);
    expect(doubleClaim.json().error.code).toBe('RETURN_QUANTITY_EXCEEDED');

    // Return #2 for the remaining 1 defective unit MUST NOT refund shipping fee a second time!
    const r2 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId,
        reason: 'defective_damaged',
        customerNote: 'Second unit also has torn hem',
        evidenceUrls: ['https://res.cloudinary.com/videya/image/upload/v1/ret2b.jpg'],
        items: [{ orderItemId: 'oi-aud-1', quantity: 1 }],
      },
    });
    expect(r2.statusCode).toBe(201);
    const ret2Id = r2.json().data.returnRequest.id as string;
    const ret2ItemId = r2.json().data.returnRequest.items[0].id as string;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret2Id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret2Id}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: ret2ItemId, receivedQty: 1 }] },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret2Id}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Verified second unit factory defect',
        itemOutcomes: [
          {
            returnItemId: ret2ItemId,
            restockablePassedQty: 0,
            defectClaimPassedQty: 1,
            rejectedDamagedQty: 0,
            conditionGrade: 'factory_defective',
          },
        ],
      },
    });

    const refund2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret2Id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(refund2.statusCode).toBe(200);
    expect(refund2.json().data.returnRequest.refund.productRefundPaise).toBe(500_000);
    expect(refund2.json().data.returnRequest.refund.shippingRefundPaise).toBe(0);
    expect(refund2.json().data.returnRequest.refund.totalRefundPaise).toBe(500_000);

    // COD order rejected cleanly for Cashfree PG refund
    const codOrder = {
      ...phase4.ordersById.get(orderId)!,
      id: 'ord-cod-aud',
      orderNumber: 'VDY-COD-AUD',
      orderStatus: 'delivered' as const,
      paymentStatus: 'paid' as const,
      paymentMethod: 'cod' as const,
      items: [{ ...phase4.ordersById.get(orderId)!.items[0]!, id: 'oi-cod-aud', orderId: 'ord-cod-aud', quantity: 1 }],
    };
    phase4.ordersById.set(codOrder.id, codOrder);
    const rCod = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId: codOrder.id,
        reason: 'size_fit',
        customerNote: 'Need another size',
        items: [{ orderItemId: 'oi-cod-aud', quantity: 1 }],
      },
    });
    const rCodId = rCod.json().data.returnRequest.id as string;
    const rCodItemId = rCod.json().data.returnRequest.items[0].id as string;
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${rCodId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${rCodId}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: rCodItemId, receivedQty: 1 }] },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${rCodId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Intact garment',
        itemOutcomes: [
          {
            returnItemId: rCodItemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
        ],
      },
    });
    const codRefundTry = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${rCodId}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: ownerCookie },
      payload: {},
    });
    expect(codRefundTry.statusCode).toBe(409);
    expect(codRefundTry.json().error.code).toBe('REFUND_METHOD_UNSUPPORTED');
  });

  it('guards restock retry safety, rejects duplicate itemOutcomes in inspection, blocks stale pickup webhooks on received returns, and fails closed on unconfigured runtimes', async () => {
    const { app, phase5, phase6, custCookie, mgrCookie, orderId, variant } = await setupAuditSuite();
    appsToClose.push(app);
    const initialStock = phase5.productsById.get(variant.productId)!.variants[0]!.stockQty;

    const rRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        orderId,
        reason: 'size_fit',
        customerNote: 'Fit mismatch on sleeves',
        items: [{ orderItemId: 'oi-aud-1', quantity: 1 }],
      },
    });
    const retId = rRes.json().data.returnRequest.id as string;
    const itemId = rRes.json().data.returnRequest.items[0].id as string;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    const awb = phase6.returnsById.get(retId)!.pickup!.awbCode;

    // Receive at warehouse
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: { receivedItems: [{ returnItemId: itemId, receivedQty: 1 }] },
    });

    // Stale reverse-pickup 'failed' webhook AFTER return is Inspection Pending must not downgrade pickup status
    const staleWh = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket/returns',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode: awb, event: 'failed' },
    });
    expect(staleWh.statusCode).toBe(200);
    expect(staleWh.json().data.processed).toBe(false);
    expect(phase6.returnsById.get(retId)!.pickup!.status).toBe('scheduled');

    // Duplicate itemOutcomes rejected (400)
    const dupOutcome = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Duplicate check',
        itemOutcomes: [
          {
            returnItemId: itemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
          {
            returnItemId: itemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
        ],
      },
    });
    expect(dupOutcome.statusCode).toBe(400);

    // Valid inspection passes
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {
        inspectionNote: 'Verified intact tags',
        itemOutcomes: [
          {
            returnItemId: itemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
        ],
      },
    });

    // Simulate transient error during adjustVariantStockAtomic -> retry MUST NOT skip restock!
    const origAdjust = phase5.deps.adminInventoryRepo.adjustVariantStockAtomic;
    phase5.deps.adminInventoryRepo.adjustVariantStockAtomic = async () => {
      throw new Error('Transient DB connection drop');
    };
    const failedRestock = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(failedRestock.statusCode).toBe(500);
    expect(phase6.returnsById.get(retId)!.restockedAtIst).toBeNull();

    phase5.deps.adminInventoryRepo.adjustVariantStockAtomic = origAdjust;
    const recoveredRestock = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${retId}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    expect(recoveredRestock.statusCode).toBe(200);
    expect(recoveredRestock.json().data.restockedUnits).toBe(1);
    expect(phase5.productsById.get(variant.productId)!.variants[0]!.stockQty).toBe(initialStock + 1);

    // Fail-closed test against default unconfigured runtime app
    const unconfApp = await buildApp({ env: parseEnv({ NODE_ENV: 'test' }), logger: false, enableOpenApi: false });
    appsToClose.push(unconfApp);
    const unconfPubReviews = await unconfApp.inject({ method: 'GET', url: '/api/v1/products/p1/reviews' });
    expect(unconfPubReviews.statusCode).toBe(503);
    expect(unconfPubReviews.json().error.code).toBe('DATABASE_SERVICE_UNCONFIGURED');
  });

  it('prevents Delivery OTP consumption on cancelled/non-dispatched orders and rejects awbCode/orderId mismatch', async () => {
    const { app, phase4, phase5, phase6, custId, mgrCookie, prod, variant } = await setupAuditSuite();
    appsToClose.push(app);

    const ord2Id = 'ord-otp-aud';
    phase4.ordersById.set(ord2Id, {
      ...phase4.ordersById.get('ord-audit-01')!,
      id: ord2Id,
      orderNumber: 'VDY-OTP-AUD',
      orderStatus: 'out_for_delivery',
      deliveryOtpStatus: 'verification_pending',
      deliveryOtpVerifiedAt: null,
      trackingNumber: 'AWB-OTP-AUD',
      items: [{ ...phase4.ordersById.get('ord-audit-01')!.items[0]!, id: 'oi-otp-aud', orderId: ord2Id, productId: prod.id, variantId: variant.id }],
    });
    phase5.shipmentsByOrderId.set(ord2Id, {
      id: 'ship-aud-1',
      orderId: ord2Id,
      orderNumber: 'VDY-OTP-AUD',
      provider: 'shiprocket',
      providerShipmentId: 'sr-1',
      awbCode: 'AWB-OTHER-999',
      trackingNumber: 'AWB-OTHER-999',
      trackingUrl: 'https://shiprocket.co/t/1',
      courierName: 'Delhivery',
      status: 'out_for_delivery',
      pickupScheduled: true,
      manifestGeneratedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    // Actually register shipment belonging to a DIFFERENT orderId to test mismatch
    phase5.shipmentsByOrderId.set('other-order', {
      ...phase5.shipmentsByOrderId.get(ord2Id)!,
      id: 'ship-other',
      orderId: 'other-order',
      awbCode: 'AWB-MISMATCH',
    });

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${ord2Id}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
      payload: {},
    });
    const otp = phase6.sentDeliveryOtps[0]!.otpCode;

    // 1. Reject AWB belonging to another orderId
    const mismatchTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId: ord2Id, awbCode: 'AWB-MISMATCH', otpCode: otp },
    });
    expect(mismatchTry.statusCode).toBe(400);

    // 2. Cancelled order must NOT consume active OTP challenge
    phase4.ordersById.get(ord2Id)!.orderStatus = 'cancelled';
    const cancelledTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId: ord2Id, otpCode: otp },
    });
    expect(cancelledTry.statusCode).toBe(409);
    expect(phase6.otpChallenges[0]!.status).toBe('sent');
    expect(custId).toBeTruthy();
  });

  it('strips Admin internal notes/history/reports from Customer review DTOs, omits order IDs publicly, blocks editing reported or withdrawn reviews, and returns trend in insights', async () => {
    const { app, phase4, phase6, custCookie, cntCookie, mgrCookie, orderId, prod } =
      await setupAuditSuite();
    appsToClose.push(app);

    // Make oi-aud-1 qty=1 for clean review + closed-return eligibility test later
    phase4.ordersById.get(orderId)!.items[0]!.quantity = 1;

    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        productId: prod.id,
        orderId,
        orderItemId: 'oi-aud-1',
        rating: 5,
        title: 'Clean Heavyweight Coat',
        comment: 'Tailored cleanly with thick insulated lining throughout.',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const createdDto = createRes.json().data.review;
    expect(createdDto.internalNote).toBeUndefined();
    expect(createdDto.moderationHistory).toBeUndefined();
    expect(createdDto.reports).toBeUndefined();
    expect(createdDto.adminStatus).toBeUndefined();

    // Admin adds internalNote & report, then rejects or leaves open report
    const stored = phase6.reviewsById.get(createdDto.id)!;
    stored.internalNote = 'CONFIDENTIAL_STAFF_NOTE';
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${createdDto.id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cntCookie },
      payload: {},
    });

    // Attach open report & verify /admin/reviews?status=reported catches it and insights include trend
    phase6.reportsById.set('rep-1', {
      id: 'rep-1',
      reviewId: createdDto.id,
      category: 'Other',
      reasonDetail: 'Check phrasing',
      reportedByRef: 'user-rep',
      reportedAt: new Date().toISOString(),
      status: 'open',
    });
    stored.reports.push(phase6.reportsById.get('rep-1')!);

    const reportedQueue = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/reviews?status=reported',
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
    });
    expect(reportedQueue.statusCode).toBe(200);
    expect(reportedQueue.json().data.reviews.length).toBe(1);

    const insightsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/review-insights',
      cookies: { [ADMIN_SESSION_COOKIE]: mgrCookie },
    });
    expect(insightsRes.statusCode).toBe(200);
    expect(Array.isArray(insightsRes.json().data.insights[0].trend)).toBe(true);
    expect(insightsRes.json().data.insights[0].trend.length).toBe(1);

    // Public PDP DTO must omit orderId, orderItemId, internalNote, customerEmail
    const pubRes = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${prod.id}/reviews`,
    });
    expect(pubRes.statusCode).toBe(200);
    const pubRev = pubRes.json().data.reviews[0];
    expect(pubRev.orderId).toBeUndefined();
    expect(pubRev.orderItemId).toBeUndefined();
    expect(pubRev.internalNote).toBeUndefined();

    // Customer history MUST NOT leak internalNote, reports, or moderationHistory
    const custList = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/reviews',
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(custList.statusCode).toBe(200);
    expect(custList.json().data.reviews[0].internalNote).toBeUndefined();
    expect(custList.json().data.reviews[0].moderationHistory).toBeUndefined();
    expect(custList.json().data.reviews[0].reports).toBeUndefined();

    // Customer withdraws review -> Admin cannot restore/approve a withdrawn review!
    const delRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/customer/reviews/${createdDto.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(delRes.statusCode).toBe(200);

    const approveWithdrawn = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${createdDto.id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cntCookie },
      payload: {},
    });
    expect(approveWithdrawn.statusCode).toBe(409);
    expect(approveWithdrawn.json().error.code).toBe('REVIEW_WITHDRAWN');

    // Returned & Closed order item is invalidated from eligible-items and review submission
    const ordClosedRet = 'ord-closed-rev';
    phase4.ordersById.set(ordClosedRet, {
      ...phase4.ordersById.get(orderId)!,
      id: ordClosedRet,
      orderNumber: 'VDY-REV-RET-01',
      items: [{ ...phase4.ordersById.get(orderId)!.items[0]!, id: 'oi-closed-rev', orderId: ordClosedRet, quantity: 1 }],
    });
    phase6.returnsById.set('ret-closed-rev', {
      id: 'ret-closed-rev',
      returnNumber: 'RET-REV-01',
      orderId: ordClosedRet,
      orderNumber: 'VDY-REV-RET-01',
      customerId: stored.customerId,
      customerName: stored.customerDisplayName,
      requestType: 'return',
      reason: 'size_fit',
      customerNote: 'Returned',
      evidenceUrls: [],
      status: 'Closed',
      rejectionReason: null,
      inspectionNote: 'OK',
      inspectedByAdminId: 'adm-mgr-aud',
      restockedAtIst: new Date().toISOString(),
      idempotencyKey: null,
      items: [
        {
          id: 'reti-cl-1',
          returnId: 'ret-closed-rev',
          orderItemId: 'oi-closed-rev',
          productId: prod.id,
          variantId: phase4.ordersById.get(orderId)!.items[0]!.variantId,
          sku: phase4.ordersById.get(orderId)!.items[0]!.sku,
          title: prod.title,
          size: phase4.ordersById.get(orderId)!.items[0]!.size,
          colorName: phase4.ordersById.get(orderId)!.items[0]!.colorName,
          category: 'outerwear',
          purchasedQty: 1,
          requestedQty: 1,
          approvedQty: 1,
          receivedQty: 1,
          restockablePassedQty: 1,
          defectClaimPassedQty: 0,
          rejectedDamagedQty: 0,
          conditionGrade: 'seal_intact',
          lineTotalWithTaxPaise: 500_000,
          taxableAmountPaise: 446_429,
          cgstPaise: 26_785,
          sgstPaise: 26_786,
          igstPaise: 0,
          totalTaxPaise: 53_571,
          requestedExchangeSize: null,
        },
      ],
      timeline: [],
      pickup: null,
      refund: {
        id: 'rrf-cl-1',
        returnId: 'ret-closed-rev',
        orderId: ordClosedRet,
        refundId: 'RF-CL-1',
        cfRefundId: 'cf-cl-1',
        productRefundPaise: 500_000,
        gstReversalPaise: 53_571,
        shippingRefundPaise: 0,
        totalRefundPaise: 500_000,
        status: 'completed',
        initiatedByAdminId: 'adm-owner-aud',
        createdAtIst: new Date().toISOString(),
        confirmedAtIst: new Date().toISOString(),
      },
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    const eligAfterClosedRet = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/reviews/eligible-items',
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(eligAfterClosedRet.statusCode).toBe(200);
    expect(
      eligAfterClosedRet.json().data.items.some((x: { orderItemId: string }) => x.orderItemId === 'oi-closed-rev')
    ).toBe(false);

    const revReturnedTry = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {
        productId: prod.id,
        orderId: ordClosedRet,
        orderItemId: 'oi-closed-rev',
        rating: 5,
        comment: 'Trying to review a returned and closed item.',
      },
    });
    expect(revReturnedTry.statusCode).toBe(409);
    expect(revReturnedTry.json().error.code).toBe('REVIEW_ITEM_RETURNED');
  });
});
