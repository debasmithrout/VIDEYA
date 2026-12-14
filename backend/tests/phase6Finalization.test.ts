import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE, CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { SupabaseDeliveryOtpRepository } from '../src/modules/delivery-otp/supabaseRepository.js';
import { OrderService } from '../src/modules/orders/service.js';
import type { OrderRecord } from '../src/modules/orders/types.js';
import {
  SupabaseReturnPolicyRepository,
  SupabaseReturnRepository,
} from '../src/modules/returns/supabaseRepository.js';
import { createUnconfiguredReviewsRepository } from '../src/modules/reviews/ports.js';
import { SupabaseReviewsRepository } from '../src/modules/reviews/supabaseRepository.js';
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

async function setupPhase6App() {
  const env = parseEnv({
    NODE_ENV: 'test',
    OTP_HASH_SECRET: 'test_otp_hash_secret_for_phase6_finalization_only',
  });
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
      fullName: 'Ananya Sharma',
      email: 'ananya.p6@example.com',
      mobile: '+919811112222',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const custLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'ananya.p6@example.com', password: 'Password@2026' },
  });
  const customerCookie = extractCookie(custLogin.headers, CUSTOMER_SESSION_COOKIE);
  const customerId = custLogin.json().data.user.id as string;

  const staffRoles = [
    { id: 'adm-owner', name: 'Aarav Owner', email: 'owner@videya.in', role: 'OWNER' as const },
    { id: 'adm-mgr', name: 'Meera Manager', email: 'manager@videya.in', role: 'MANAGER' as const },
    { id: 'adm-cnt', name: 'Zoya Content', email: 'content@videya.in', role: 'CONTENT_STAFF' as const },
  ];

  const adminCookies: Record<string, string> = {};
  for (const s of staffRoles) {
    auth.seedAdminStaff({ ...s, password: 'Password@2026', active: true });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: s.email, password: 'Password@2026' },
    });
    adminCookies[s.role] = extractCookie(loginRes.headers, ADMIN_SESSION_COOKIE);
  }

  return {
    app,
    auth,
    phase3,
    phase4,
    phase5,
    phase6,
    customerCookie,
    customerId,
    adminCookies,
  };
}

function seedDeliveredOrder(
  phase4: ReturnType<typeof createInMemoryPhase4Harness>,
  phase3: ReturnType<typeof createInMemoryPhase3Harness>,
  params: {
    orderId: string;
    customerId: string;
    quantity?: number;
    paymentMethod?: 'cashfree_online' | 'cod';
    orderStatus?: OrderRecord['orderStatus'];
  }
): OrderRecord {
  const prod = Array.from(phase3.productsById.values())[0]!;
  const variant = prod.variants[0]!;
  const qty = params.quantity ?? 2;
  const nowIso = new Date().toISOString();

  const order: OrderRecord = {
    id: params.orderId,
    orderNumber: `VDY-${params.orderId.toUpperCase()}`,
    gatewayOrderRef: `gw-${params.orderId}`,
    customerId: params.customerId,
    orderStatus: params.orderStatus ?? 'delivered',
    paymentStatus: params.paymentMethod === 'cod' ? 'pending' : 'paid',
    paymentMethod: params.paymentMethod ?? 'cashfree_online',
    estimatedDeliveryText: 'Delivered',
    trackingNumber: `AWB-${params.orderId}`,
    courierName: 'Delhivery',
    deliveryOtpStatus:
      (params.orderStatus ?? 'delivered') === 'delivered' ? 'otp_verified' : 'verification_pending',
    deliveryOtpVerifiedAt:
      (params.orderStatus ?? 'delivered') === 'delivered' ? nowIso : null,
    invoiceNumber: `INV-${params.orderId}`,
    invoiceIssuedAt: nowIso,
    invoiceAvailable: true,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    shippingAddress: {
      id: 'addr-p6-1',
      fullName: 'Ananya Sharma',
      mobileNumber: '9811112222',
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
      productSubtotalPaise: 500_000 * qty,
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 10_000,
      packagingFeePaise: 0,
      otherFeePaise: 0,
      taxableAmountPaise: Math.round((500_000 * qty) / 1.12),
      cgstPaise: Math.round((500_000 * qty - (500_000 * qty) / 1.12) / 2),
      sgstPaise: Math.round((500_000 * qty - (500_000 * qty) / 1.12) / 2),
      igstPaise: 0,
      roundingAdjustmentInr: 0,
      taxInclusive: true,
      taxMode: 'intra_state',
      sellerState: 'Delhi',
      sellerGstin: '07AAACV1234F1Z5',
      supplyState: 'Delhi',
      finalPayablePaise: 500_000 * qty + 10_000,
      finalPayableInr: Number(((500_000 * qty + 10_000) / 100).toFixed(2)),
    },
    items: [
      {
        id: `oi-${params.orderId}-1`,
        orderId: params.orderId,
        productId: prod.id,
        variantId: variant.id,
        slug: prod.slug,
        title: prod.title,
        subtitle: prod.subtitle,
        sku: variant.sku,
        hsnCode: '6201',
        size: variant.size,
        colorName: variant.colorName,
        quantity: qty,
        unitMrpPaise: 500_000,
        unitSellingPaise: 500_000,
        unitDiscountPaise: 0,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: 500_000 * qty,
        gstRatePercent: 12,
        taxableAmountPaise: Math.round((500_000 * qty) / 1.12),
        cgstPaise: Math.round((500_000 * qty - (500_000 * qty) / 1.12) / 2),
        sgstPaise: Math.round((500_000 * qty - (500_000 * qty) / 1.12) / 2),
        igstPaise: 0,
        totalTaxPaise: Math.round(500_000 * qty - (500_000 * qty) / 1.12),
        lineTotalWithTaxPaise: 500_000 * qty,
        publicId: 'front',
      },
    ],
    timeline: [
      {
        key: 'delivered',
        label: 'Delivered',
        status: 'completed',
        timestamp: nowIso,
        description: 'Delivered cleanly',
        locationOrHub: 'Delhi',
      },
    ],
    reservationStatus: 'committed',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  phase4.ordersById.set(order.id, order);
  return order;
}

describe('Phase 6 Finalization & Database Handoff Regression Suite', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('1-3: enforces closed-return quantity locking, idempotency, QC RESTOCK replay safety, COD refund block, deterministic RET-RFND IDs, OWNER reconciliation & stale webhook guard', async () => {
    const { app, phase3, phase4, phase5, customerCookie, customerId, adminCookies } =
      await setupPhase6App();
    appsToClose.push(app);

    const onlineOrder = seedDeliveredOrder(phase4, phase3, {
      orderId: 'ord-p6-ret-1',
      customerId,
      quantity: 2,
      paymentMethod: 'cashfree_online',
    });
    const orderItemId = onlineOrder.items[0]!.id;
    const variantId = onlineOrder.items[0]!.variantId;
    const stockBefore = phase5.productsById.get(onlineOrder.items[0]!.productId)!.variants[0]!.stockQty;

    // 1. Idempotent return creation
    const req1 = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-idem-p6-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        orderId: onlineOrder.id,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'First unit runs too tight in shoulders',
        items: [{ orderItemId, quantity: 1 }],
      },
    });
    expect(req1.statusCode).toBe(201);
    const ret1Id = req1.json().data.returnRequest.id as string;
    const ret1ItemId = req1.json().data.returnRequest.items[0].id as string;

    const reqReplay = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-idem-p6-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        orderId: onlineOrder.id,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'First unit runs too tight in shoulders',
        items: [{ orderItemId, quantity: 1 }],
      },
    });
    expect(reqReplay.statusCode).toBe(200);
    expect(reqReplay.json().data.returnRequest.id).toBe(ret1Id);

    // Progress ret1 through approve -> pickup -> webhook -> receive -> inspect -> restock -> pending refund -> OWNER reconcile -> close
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    const pickupRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/pickup`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    expect(pickupRes.statusCode).toBe(201);
    const pickupAwb = pickupRes.json().data.returnRequest.pickup.awbCode as string;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: { receivedItems: [{ returnItemId: ret1ItemId, receivedQty: 1 }] },
    });

    // Stale reverse-pickup webhook once return is already Inspection Pending must NOT revert status
    const staleHook = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket/returns',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { awbCode: pickupAwb, event: 'in_transit' },
    });
    expect(staleHook.statusCode).toBe(200);
    expect(staleHook.json().data.processed).toBe(false);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {
        inspectionNote: 'Tags intact, like new sellable stock',
        itemOutcomes: [
          {
            returnItemId: ret1ItemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'seal_intact',
          },
        ],
      },
    });

    // 2. Idempotent RESTOCK (replay must not double-increment stock)
    const restock1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: {},
    });
    expect(restock1.statusCode).toBe(200);
    expect(restock1.json().data.restockedUnits).toBe(1);

    const restockReplay = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/restock`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: {},
    });
    expect(restockReplay.statusCode).toBe(200);
    expect(restockReplay.json().data.alreadyRestocked).toBe(true);
    expect(phase5.productsById.get(onlineOrder.items[0]!.productId)!.variants.find((v) => v.id === variantId)!.stockQty).toBe(stockBefore + 1);

    // 3. Deterministic RET-RFND-... & OWNER-only reconciliation
    phase5.setNextRefundStatus('PENDING');
    const initRefund = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: {},
    });
    expect(initRefund.statusCode).toBe(200);
    expect(initRefund.json().data.returnRequest.refund.refundId).toMatch(/^RET-RFND-/);
    expect(initRefund.json().data.returnRequest.status).toBe('Refund Pending');

    // Non-OWNER cannot reconcile pending return refund
    const mgrReconcile = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund/reconcile`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    expect(mgrReconcile.statusCode).toBe(403);

    phase5.setNextRefundStatus('SUCCESS');
    const ownerReconcile = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/refund/reconcile`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: {},
    });
    expect(ownerReconcile.statusCode).toBe(200);
    expect(ownerReconcile.json().data.returnRequest.status).toBe('Refunded');

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${ret1Id}/close`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: { note: 'Completed and closed' },
    });

    // Closed refunded return still locks the 1 already-refunded unit; trying qty 2 fails with 409
    const overClaimAfterClose = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-over-closed' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        orderId: onlineOrder.id,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'Attempting to re-return refunded quantity',
        items: [{ orderItemId, quantity: 2 }],
      },
    });
    expect(overClaimAfterClose.statusCode).toBe(409);

    // COD return refund blocked cleanly
    const codOrder = seedDeliveredOrder(phase4, phase3, {
      orderId: 'ord-p6-cod-1',
      customerId,
      quantity: 1,
      paymentMethod: 'cod',
    });
    const codReq = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/returns',
      headers: { origin: CUSTOMER_ORIGIN, 'idempotency-key': 'ret-cod-1' },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        orderId: codOrder.id,
        requestType: 'return',
        reason: 'size_fit',
        customerNote: 'COD size mismatch return test',
        items: [{ orderItemId: codOrder.items[0]!.id, quantity: 1 }],
      },
    });
    const codRetId = codReq.json().data.returnRequest.id as string;
    const codItemId = codReq.json().data.returnRequest.items[0].id as string;
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${codRetId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${codRetId}/receive`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: { receivedItems: [{ returnItemId: codItemId, receivedQty: 1 }] },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${codRetId}/inspect`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {
        inspectionNote: 'COD inspection passed',
        itemOutcomes: [
          {
            returnItemId: codItemId,
            restockablePassedQty: 1,
            defectClaimPassedQty: 0,
            rejectedDamagedQty: 0,
            conditionGrade: 'like_new',
          },
        ],
      },
    });
    const codRefundBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/returns/${codRetId}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
      payload: {},
    });
    expect(codRefundBlocked.statusCode).toBe(409);
    expect(codRefundBlocked.json().error.code).toBe('REFUND_METHOD_UNSUPPORTED');
  });

  it('4: SupabaseReturnPolicyRepository reads active DB policy cleanly and fails closed with 503 in production when absent', async () => {
    const missingPolicyClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: null, error: null }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    // Production fails closed with 503
    const prodRepo = new SupabaseReturnPolicyRepository(missingPolicyClient, true);
    expect(prodRepo.isConfigured()).toBe(true);
    await expect(prodRepo.getPolicy()).rejects.toMatchObject({
      statusCode: 503,
      code: 'RETURN_POLICY_NOT_CONFIGURED',
    });

    // Non-production falls back safely when DB policy is not seeded yet
    const devRepo = new SupabaseReturnPolicyRepository(missingPolicyClient, false);
    const fallbackPolicy = await devRepo.getPolicy();
    expect(fallbackPolicy.returnWindowDays).toBe(30);

    // Configured active DB row overrides fallback in production too
    const activeClient = {
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({
              data: {
                return_window_days: 14,
                non_returnable_categories: ['thermals', 'accessories'],
                allow_exchange: false,
                require_evidence_for_reasons: ['defective_damaged'],
                refund_shipping_fee_on_defect_only: true,
                restock_eligible_grades: ['seal_intact'],
                refund_timeline_text: '3-5 business days',
              },
              error: null,
            }),
          }),
        }),
      }),
    } as unknown as SupabaseClient;

    const livePolicyRepo = new SupabaseReturnPolicyRepository(activeClient, true);
    const policy = await livePolicyRepo.getPolicy();
    expect(policy.returnWindowDays).toBe(14);
    expect(policy.allowExchange).toBe(false);
    expect(policy.nonReturnableCategories).toEqual(['thermals', 'accessories']);
  });

  it('5: Delivery OTP pre-consume AWB/order check avoids burning OTP, enforces 60s cooldown & 5-attempt lockout', async () => {
    const { app, phase3, phase4, phase5, phase6, customerId, adminCookies } =
      await setupPhase6App();
    appsToClose.push(app);

    const shipOrder = seedDeliveredOrder(phase4, phase3, {
      orderId: 'ord-p6-otp-1',
      customerId,
      orderStatus: 'out_for_delivery',
    });
    await phase5.deps.adminOrdersRepo.createShipmentRecord({
      orderId: shipOrder.id,
      orderNumber: shipOrder.orderNumber,
      provider: 'shiprocket',
      providerShipmentId: 'sr-p6-otp',
      courierName: 'Delhivery',
      awbCode: 'AWB-P6-VALID',
      trackingNumber: 'AWB-P6-VALID',
      trackingUrl: 'https://shiprocket.co/t/AWB-P6-VALID',
      dispatchStatus: 'dispatched',
      deliveryStatus: 'out_for_delivery',
    });
    await phase5.deps.adminOrdersRepo.createShipmentRecord({
      orderId: 'other-ord-p6',
      orderNumber: 'VDY-OTHER-P6',
      provider: 'shiprocket',
      providerShipmentId: 'sr-p6-other',
      courierName: 'Delhivery',
      awbCode: 'AWB-P6-WRONG',
      trackingNumber: 'AWB-P6-WRONG',
      trackingUrl: 'https://shiprocket.co/t/AWB-P6-WRONG',
      dispatchStatus: 'dispatched',
      deliveryStatus: 'out_for_delivery',
    });

    const issueRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${shipOrder.id}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    expect(issueRes.statusCode).toBe(201);
    const otpCode = phase6.sentDeliveryOtps[0]!.otpCode;

    // Immediate resend blocked by 60s cooldown (429)
    const cooldownRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${shipOrder.id}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });
    expect(cooldownRes.statusCode).toBe(429);

    // Wrong AWB mismatch rejected BEFORE consuming OTP or incrementing attempts
    const mismatchRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId: shipOrder.id, awbCode: 'AWB-P6-WRONG', otpCode },
    });
    expect(mismatchRes.statusCode).toBe(400);
    expect(phase6.otpChallenges[0]!.attempts).toBe(0);
    expect(phase6.otpChallenges[0]!.status).toBe('sent');

    // 5 failed attempts lock out the challenge
    for (let i = 0; i < 5; i += 1) {
      const badTry = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/delivery-otp/verify',
        headers: { 'x-api-key': 'sr-webhook-secret-token' },
        payload: { orderId: shipOrder.id, awbCode: 'AWB-P6-VALID', otpCode: '000000' },
      });
      expect(badTry.statusCode).toBe(401);
    }

    const lockedTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId: shipOrder.id, awbCode: 'AWB-P6-VALID', otpCode },
    });
    expect(lockedTry.statusCode).toBe(409);
    expect(lockedTry.json().error.code).toBe('OTP_ATTEMPTS_EXCEEDED');
  });

  it('6-7: enforces verified purchase, duplicate order_item_id 409, zero-PII public DTOs, withdrawn immutability, reported edit block, and batch existingReviewId hydration on customer orders', async () => {
    const { app, phase3, phase4, phase6, customerCookie, customerId, adminCookies } =
      await setupPhase6App();
    appsToClose.push(app);

    const deliveredOrder = seedDeliveredOrder(phase4, phase3, {
      orderId: 'ord-p6-rev-1',
      customerId,
      quantity: 1,
    });
    const orderItemId = deliveredOrder.items[0]!.id;
    const productId = deliveredOrder.items[0]!.productId;

    // Before submitting review -> existingReviewId is null
    const orderBefore = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${deliveredOrder.id}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
    });
    expect(orderBefore.statusCode).toBe(200);
    expect(orderBefore.json().data.items[0].existingReviewId).toBeNull();

    // Create review
    const createRev = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        productId,
        orderId: deliveredOrder.id,
        orderItemId,
        rating: 5,
        fitting: 'True to Fit',
        title: 'Heritage knit excellence',
        comment: 'Exceptional heavyweight knitwear finish and breathable winter warmth.',
      },
    });
    expect(createRev.statusCode).toBe(201);
    const reviewId = createRev.json().data.review.id as string;

    // Duplicate review for same orderItemId rejected with 409
    const dupRev = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: {
        productId,
        orderId: deliveredOrder.id,
        orderItemId,
        rating: 4,
        comment: 'Second submission on same purchased item must be blocked cleanly.',
      },
    });
    expect(dupRev.statusCode).toBe(409);

    // Customer order detail & list now populate existingReviewId cleanly via batch lookup
    const orderDetailAfter = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${deliveredOrder.id}`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
    });
    expect(orderDetailAfter.statusCode).toBe(200);
    expect(orderDetailAfter.json().data.items[0].existingReviewId).toBe(reviewId);

    const orderListAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/orders',
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
    });
    expect(orderListAfter.statusCode).toBe(200);
    expect(orderListAfter.json().data[0].items[0].existingReviewId).toBe(reviewId);

    // OrderService gracefully falls back to existingReviewId = null when reviewsRepo is unconfigured
    const unconfiguredOrderService = new OrderService(
      phase4.deps.orderRepo,
      createUnconfiguredReviewsRepository()
    );
    const safeDto = await unconfiguredOrderService.getCustomerOrder(customerId, deliveredOrder.id);
    expect(safeDto.items[0]!.existingReviewId).toBeNull();

    // Approve -> Public reviews must NEVER expose PII (email/orderId/internalNote)
    const approveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.CONTENT_STAFF! },
      payload: {},
    });
    expect(approveRes.statusCode).toBe(200);

    const pubRes = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${productId}/reviews`,
    });
    expect(pubRes.statusCode).toBe(200);
    const pubJson = JSON.stringify(pubRes.json());
    expect(pubJson).not.toContain('ananya.p6@example.com');
    expect(pubJson).not.toContain('internalNote');
    expect(pubJson).not.toContain(orderItemId);

    // Reported review blocks customer edits
    const storedRev = phase6.reviewsById.get(reviewId)!;
    storedRev.adminStatus = 'reported';
    const editReported = await app.inject({
      method: 'PATCH',
      url: `/api/v1/customer/reviews/${reviewId}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
      payload: { comment: 'Trying to edit a review currently flagged as reported.' },
    });
    expect(editReported.statusCode).toBe(409);

    // Withdrawn review is immutable for admin moderation too
    const withdrawRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/customer/reviews/${reviewId}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: customerCookie },
    });
    expect(withdrawRes.statusCode).toBe(200);

    const modWithdrawn = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.CONTENT_STAFF! },
      payload: {},
    });
    expect(modWithdrawn.statusCode).toBe(409);
  });

  it('8: Supabase Phase 6 adapters call exact canonical tables, public-safe columns, RPC signatures, and error mappings', async () => {
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const tableQueries: Array<{ table: string; selected?: string }> = [];

    const mockClient = {
      rpc: async (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        if (fn === 'create_return_request_atomic') {
          return {
            data: {
              replayed: false,
              record: {
                id: 'ret-1',
                return_number: 'RET-1',
                order_id: 'ord-1',
                order_number: 'VDY-1',
                customer_id: 'cust-1',
                customer_name: 'Ananya',
                request_type: 'return',
                reason: 'size_fit',
                customer_note: 'Too small',
                evidence_urls: [],
                status: 'Requested',
                items: [],
                timeline: [],
                created_at: '2026-12-10T00:00:00Z',
                updated_at: '2026-12-10T00:00:00Z',
              },
            },
            error: null,
          };
        }
        if (fn === 'restock_return_items_atomic') {
          return {
            data: {
              already_restocked: false,
              record: {
                id: 'ret-1',
                return_number: 'RET-1',
                order_id: 'ord-1',
                order_number: 'VDY-1',
                customer_id: 'cust-1',
                customer_name: 'Ananya',
                request_type: 'return',
                reason: 'size_fit',
                customer_note: 'Too small',
                evidence_urls: [],
                status: 'Inspection Passed',
                restocked_at_ist: '2026-12-10T10:00:00+05:30',
                items: [],
                timeline: [],
                created_at: '2026-12-10T00:00:00Z',
                updated_at: '2026-12-10T00:00:00Z',
              },
            },
            error: null,
          };
        }
        if (fn === 'verify_delivery_otp_atomic') {
          if (params.p_action === 'consume') {
            return {
              data: {
                consumed: true,
                challenge: {
                  id: 'ch-1',
                  order_id: 'ord-1',
                  order_number: 'VDY-1',
                  customer_id: 'cust-1',
                  recipient_mobile: '9811112222',
                  code_hash: 'hash',
                  attempts: 0,
                  max_attempts: 5,
                  status: 'consumed',
                  expires_at: '2026-12-10T12:00:00Z',
                  sent_at: '2026-12-10T11:00:00Z',
                  consumed_at: '2026-12-10T11:10:00Z',
                  verified_by_actor: 'Courier',
                  created_at: '2026-12-10T11:00:00Z',
                },
              },
              error: null,
            };
          }
          return { data: { attempts: 1, exhausted: false }, error: null };
        }
        if (fn === 'issue_delivery_otp_atomic') {
          return {
            data: {
              id: 'ch-1',
              order_id: 'ord-1',
              order_number: 'VDY-1',
              customer_id: 'cust-1',
              recipient_mobile: '9811112222',
              code_hash: 'hash',
              attempts: 0,
              max_attempts: 5,
              status: 'generated',
              expires_at: '2026-12-10T12:00:00Z',
              sent_at: null,
              consumed_at: null,
              verified_by_actor: null,
              created_at: '2026-12-10T11:00:00Z',
            },
            error: null,
          };
        }
        return {
          data: {
            id: 'rev-1',
            product_id: 'prod-1',
            product_slug: 'sweater',
            product_title: 'Sweater',
            customer_display_name: 'Ananya',
            rating: 5,
            comment: 'Great knitwear finish for winter evenings.',
            verified_purchase: true,
            moderation_status: 'Published',
            admin_status: 'published',
            created_at: '2026-12-10T00:00:00Z',
            updated_at: '2026-12-10T00:00:00Z',
          },
          error: null,
        };
      },
      from: (table: string) => {
        const entry: { table: string; selected?: string } = { table };
        tableQueries.push(entry);
        const chain: Record<string, unknown> = {
          select: (cols?: string) => {
            entry.selected = cols;
            return chain;
          },
          insert: () => ({
            select: () => ({
              single: async () => ({
                data: null,
                error: { code: '23505', message: 'duplicate key value violates unique constraint' },
              }),
            }),
          }),
          update: () => chain,
          eq: () => chain,
          in: () => chain,
          is: () => chain,
          order: () => chain,
          limit: () => chain,
          maybeSingle: async () => ({ data: null, error: null }),
          then: (resolve: (val: unknown) => void) => resolve({ data: [], error: null }),
        };
        return chain;
      },
    } as unknown as SupabaseClient;

    const returnRepo = new SupabaseReturnRepository(mockClient);
    const otpRepo = new SupabaseDeliveryOtpRepository(mockClient);
    const reviewsRepo = new SupabaseReviewsRepository(mockClient);

    await returnRepo.createReturnWithQuantityLockAtomic({
      returnNumber: 'RET-1',
      orderId: 'ord-1',
      orderNumber: 'VDY-1',
      customerId: 'cust-1',
      customerName: 'Ananya',
      requestType: 'return',
      reason: 'size_fit',
      customerNote: 'Too small',
      evidenceUrls: [],
      items: [],
      initialEvent: {
        id: 'ev-1',
        timestampIst: '2026-12-10T10:00:00+05:30',
        status: 'Requested',
        actorType: 'customer',
        actorId: 'cust-1',
        actorName: 'Ananya',
        note: 'Requested',
      },
    });
    await returnRepo.markRestockedOnceAtomic({
      returnId: 'ret-1',
      restockedAtIst: '2026-12-10T10:00:00+05:30',
      event: {
        id: 'ev-2',
        timestampIst: '2026-12-10T10:00:00+05:30',
        status: 'Inspection Passed',
        actorType: 'admin',
        actorId: 'adm-1',
        actorName: 'Owner',
        note: 'Restocked',
      },
    });

    await otpRepo.createChallengeAndInvalidatePreviousAtomic({
      orderId: 'ord-1',
      orderNumber: 'VDY-1',
      customerId: 'cust-1',
      recipientMobile: '9811112222',
      codeHash: 'hash',
      maxAttempts: 5,
      expiresAt: '2026-12-10T12:00:00Z',
    });
    await otpRepo.consumeChallengeAtomic({
      challengeId: 'ch-1',
      consumedAt: '2026-12-10T11:10:00Z',
      verifiedByActor: 'Courier',
      event: {
        orderId: 'ord-1',
        challengeId: 'ch-1',
        outcome: 'verified',
        courierActor: 'Courier',
        occurredAtIst: '2026-12-10T16:40:00+05:30',
      },
    });

    await reviewsRepo.listPublicPublishedByProduct('prod-1');
    await reviewsRepo.findReviewIdsByOrderItemIds('cust-1', ['oi-1', 'oi-2']);
    await reviewsRepo.updateAdminModeration({
      reviewId: 'rev-1',
      moderationStatus: 'Published',
      adminStatus: 'published',
      historyEntry: {
        reviewId: 'rev-1',
        action: 'approve',
        previousStatus: 'pending',
        nextStatus: 'published',
        actorId: 'adm-1',
        actorName: 'Zoya',
        actorRole: 'CONTENT_STAFF',
        timestampIst: '2026-12-10T10:00:00+05:30',
      },
    });

    // Verify SQLSTATE 23505 on createReviewAtomic maps cleanly to 409 DUPLICATE_REVIEW
    await expect(
      reviewsRepo.createReviewAtomic({
        customerId: 'cust-1',
        customerDisplayName: 'Ananya',
        customerEmail: 'a@example.com',
        orderId: 'ord-1',
        orderNumber: 'VDY-1',
        orderItemId: 'oi-1',
        purchaseDateIst: '2026-12-09T10:00:00+05:30',
        productId: 'prod-1',
        productSlug: 'sweater',
        productTitle: 'Sweater',
        productSku: 'VDY-SW-M',
        productCategory: 'sweaters',
        productImagePublicId: 'front',
        purchasedSize: 'M',
        purchasedColor: 'Black',
        rating: 5,
        comment: 'Duplicate test comment minimum length passed cleanly.',
        verifiedPurchase: true,
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_REVIEW' });

    // Verify public review query omits customer_email and internal_note columns
    const publicQuery = tableQueries.find(
      (q) => q.table === 'product_reviews' && q.selected?.includes('customer_display_name')
    );
    expect(publicQuery?.selected).toBeDefined();
    expect(publicQuery?.selected).not.toContain('customer_email');
    expect(publicQuery?.selected).not.toContain('internal_note');

    expect(rpcCalls.map((c) => c.fn)).toEqual([
      'create_return_request_atomic',
      'restock_return_items_atomic',
      'issue_delivery_otp_atomic',
      'verify_delivery_otp_atomic',
      'moderate_product_review_atomic',
    ]);
  });
});
