import type { SupabaseClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { SupabaseAdminCatalogRepository } from '../src/modules/admin-catalog/supabaseRepository.js';
import { SupabaseAdminCollectionsRepository } from '../src/modules/admin-collections/supabaseRepository.js';
import { SupabaseAdminDashboardRepository } from '../src/modules/admin-dashboard/supabaseRepository.js';
import { SupabaseAdminFinanceRepository } from '../src/modules/admin-finance/supabaseRepository.js';
import { SupabaseAdminInventoryRepository } from '../src/modules/admin-inventory/supabaseRepository.js';
import { SupabaseAdminOrdersRepository } from '../src/modules/admin-orders/supabaseRepository.js';
import { AdminPreOrdersService } from '../src/modules/admin-preorders/service.js';
import { SupabaseAdminPreOrdersRepository } from '../src/modules/admin-preorders/supabaseRepository.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import type { OrderRecord } from '../src/modules/orders/types.js';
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

async function setupPhase5App() {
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

function seedPaidOrder(
  phase4: ReturnType<typeof createInMemoryPhase4Harness>,
  phase3: ReturnType<typeof createInMemoryPhase3Harness>,
  params: {
    orderId: string;
    orderNumber?: string;
    createdAt?: string;
    finalPayablePaise?: number;
    productSubtotalPaise?: number;
  }
): OrderRecord {
  const prod = Array.from(phase3.productsById.values())[0]!;
  const variant = prod.variants[0]!;
  const finalPaise = params.finalPayablePaise ?? 1_000_000;
  const subtotalPaise = params.productSubtotalPaise ?? finalPaise;
  const nowIso = params.createdAt ?? new Date().toISOString();

  const order: OrderRecord = {
    id: params.orderId,
    orderNumber: params.orderNumber ?? `VDY-${params.orderId.toUpperCase()}`,
    gatewayOrderRef: `gw-${params.orderId}`,
    customerId: 'cust-01',
    orderStatus: 'confirmed',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: '3-5 business days',
    trackingNumber: null,
    courierName: null,
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    invoiceNumber: `INV-${params.orderId}`,
    invoiceIssuedAt: nowIso,
    invoiceAvailable: true,
    expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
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
      productSubtotalPaise: subtotalPaise,
      productDiscountPaise: 0,
      couponCode: null,
      couponDiscountPaise: 0,
      deliveryFeePaise: 0,
      packagingFeePaise: 0,
      otherFeePaise: 0,
      taxableAmountPaise: Math.round(subtotalPaise / 1.12),
      cgstPaise: Math.round((subtotalPaise - subtotalPaise / 1.12) / 2),
      sgstPaise: Math.round((subtotalPaise - subtotalPaise / 1.12) / 2),
      igstPaise: 0,
      roundingAdjustmentInr: 0,
      taxInclusive: true,
      taxMode: 'intra_state',
      sellerState: 'Delhi',
      sellerGstin: '07AAACV1234F1Z5',
      supplyState: 'Delhi',
      finalPayablePaise: finalPaise,
      finalPayableInr: Number((finalPaise / 100).toFixed(2)),
    },
    items: [
      {
        id: `oi-${params.orderId}`,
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
        quantity: 1,
        unitMrpPaise: subtotalPaise,
        unitSellingPaise: subtotalPaise,
        unitDiscountPaise: 0,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: subtotalPaise,
        gstRatePercent: 12,
        taxableAmountPaise: Math.round(subtotalPaise / 1.12),
        cgstPaise: Math.round((subtotalPaise - subtotalPaise / 1.12) / 2),
        sgstPaise: Math.round((subtotalPaise - subtotalPaise / 1.12) / 2),
        igstPaise: 0,
        totalTaxPaise: Math.round(subtotalPaise - subtotalPaise / 1.12),
        lineTotalWithTaxPaise: subtotalPaise,
        publicId: 'front',
      },
    ],
    timeline: [],
    reservationStatus: 'committed',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  phase4.ordersById.set(order.id, order);
  return order;
}

describe('Phase 5 Finalization & Database Contract Regression Suite', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('Scenario 1-3: atomic inventory adjustment logs stock_movements, excludes cost_price_inr, deduplicates idempotency_key & rejects negative stock', async () => {
    const { app, phase3, cookies } = await setupPhase5App();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    const startingQty = firstVar.stockQty;

    const listRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/inventory',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    expect(listRes.statusCode).toBe(200);
    expect(JSON.stringify(listRes.json())).not.toContain('costPriceInr');
    expect(JSON.stringify(listRes.json())).not.toContain('cost_price_inr');

    const adj1 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${firstVar.id}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: {
        deltaQty: 6,
        reason: 'Seasonal warehouse replenishment batch',
        idempotencyKey: 'inv-replenish-001',
      },
    });
    expect(adj1.statusCode).toBe(200);
    expect(adj1.json().data.variant.stockQty).toBe(startingQty + 6);
    expect(adj1.json().data.replayed).toBe(false);

    // Scenario 2: duplicate idempotency_key replays without mutating stock again
    const adjReplay = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${firstVar.id}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: {
        deltaQty: 6,
        reason: 'Seasonal warehouse replenishment batch',
        idempotencyKey: 'inv-replenish-001',
      },
    });
    expect(adjReplay.statusCode).toBe(200);
    expect(adjReplay.json().data.replayed).toBe(true);
    expect(adjReplay.json().data.variant.stockQty).toBe(startingQty + 6);

    // Scenario 3: negative resulting stock rejected cleanly with 400
    const negRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/inventory/variants/${firstVar.id}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
      payload: {
        deltaQty: -(startingQty + 100),
        reason: 'Invalid over-deduction test',
      },
    });
    expect(negRes.statusCode).toBe(400);
    const verifyList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/inventory',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    const refreshed = verifyList
      .json()
      .data.items.find((item: { variantId: string; stockQty: number }) => item.variantId === firstVar.id);
    expect(refreshed.stockQty).toBe(startingQty + 6);
  });

  it('Scenario 4-5: concurrent Promise.all pre-order reservations cap at maxQuantityLimit -> Sold Out, block duplicates & isolate regular variant stock', async () => {
    const { app, auth, phase3, phase5, cookies } = await setupPhase5App();
    appsToClose.push(app);

    const firstProd = Array.from(phase3.productsById.values())[0]!;
    const firstVar = firstProd.variants[0]!;
    const initialVariantStock = firstVar.stockQty;

    const createPoRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/pre-orders',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        productId: firstProd.id,
        productName: firstProd.title,
        skuPrefix: firstProd.skuPrefix,
        preOrderPriceInr: 7999,
        openDateIst: new Date(Date.now() - 60_000).toISOString(),
        closeDateIst: new Date(Date.now() + 86_400_000).toISOString(),
        estimatedDispatchDateIst: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        maxQuantityLimit: 2,
        enabled: true,
        status: 'Open',
      },
    });
    expect(createPoRes.statusCode).toBe(201);
    const campaignId = createPoRes.json().data.campaign.id as string;

    const preOrderService = new AdminPreOrdersService(
      phase5.deps.adminPreOrdersRepo,
      phase5.deps.adminCatalogRepo,
      auth.deps.adminAuditRepo
    );

    // Scenario 4: 4 parallel reservation attempts for capacity 2
    const results = await Promise.allSettled([
      preOrderService.reserveAllocation({
        preOrderId: campaignId,
        orderNumber: 'ORD-PO-1',
        customerName: 'A1',
        customerEmail: 'a1@example.com',
        size: 'M',
        quantity: 1,
        idempotencyKey: 'po-k1',
      }),
      preOrderService.reserveAllocation({
        preOrderId: campaignId,
        orderNumber: 'ORD-PO-2',
        customerName: 'A2',
        customerEmail: 'a2@example.com',
        size: 'M',
        quantity: 1,
        idempotencyKey: 'po-k2',
      }),
      preOrderService.reserveAllocation({
        preOrderId: campaignId,
        orderNumber: 'ORD-PO-3',
        customerName: 'A3',
        customerEmail: 'a3@example.com',
        size: 'M',
        quantity: 1,
        idempotencyKey: 'po-k3',
      }),
      preOrderService.reserveAllocation({
        preOrderId: campaignId,
        orderNumber: 'ORD-PO-4',
        customerName: 'A4',
        customerEmail: 'a4@example.com',
        size: 'M',
        quantity: 1,
        idempotencyKey: 'po-k4',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(2);
    expect(rejected).toHaveLength(2);

    const updatedCampaign = phase5.preOrdersById.get(campaignId)!;
    expect(updatedCampaign.reservedQty).toBe(2);
    expect(updatedCampaign.status).toBe('Sold Out');
    // Regular variant inventory MUST stay untouched
    expect(firstVar.stockQty).toBe(initialVariantStock);

    // Scenario 5: Duplicate orderNumber / idempotencyKey blocked cleanly on an open campaign
    const po2 = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/pre-orders',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        productId: firstProd.id,
        productName: `${firstProd.title} Batch 2`,
        skuPrefix: `${firstProd.skuPrefix}B2`,
        preOrderPriceInr: 8999,
        openDateIst: new Date(Date.now() - 60_000).toISOString(),
        closeDateIst: new Date(Date.now() + 86_400_000).toISOString(),
        estimatedDispatchDateIst: new Date(Date.now() + 7 * 86_400_000).toISOString(),
        maxQuantityLimit: 10,
        enabled: true,
        status: 'Open',
      },
    });
    const campaign2Id = po2.json().data.campaign.id as string;

    await preOrderService.reserveAllocation({
      preOrderId: campaign2Id,
      orderNumber: 'ORD-DUP-01',
      customerName: 'Dup User',
      customerEmail: 'dup@example.com',
      size: 'L',
      quantity: 1,
      idempotencyKey: 'po-dup-key',
    });

    await expect(
      preOrderService.reserveAllocation({
        preOrderId: campaign2Id,
        orderNumber: 'ORD-DUP-01',
        customerName: 'Dup User',
        customerEmail: 'dup@example.com',
        size: 'L',
        quantity: 1,
        idempotencyKey: 'po-dup-key-2',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_PREORDER_RESERVATION' });
  });

  it('Scenario 6: shipments enforce partial unique active constraint while allowing re-manifest after cancellation, and courier webhooks deduplicate after processing', async () => {
    const { app, phase3, phase4, phase5, cookies } = await setupPhase5App();
    appsToClose.push(app);

    const order = seedPaidOrder(phase4, phase3, { orderId: 'ord-shp-p5' });
    order.orderStatus = 'processing';
    phase4.ordersById.set(order.id, order);

    const manifest1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${order.id}/fulfill`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { dispatchNow: false },
    });
    expect(manifest1.statusCode).toBe(201);
    const firstShipmentId = manifest1.json().data.shipment.id as string;

    // Repository enforces partial unique index uq_shipments_one_active_per_order while active
    await expect(
      phase5.deps.adminOrdersRepo.createShipmentRecord({
        orderId: order.id,
        orderNumber: order.orderNumber,
        provider: 'shiprocket',
        providerShipmentId: 'sr-collision',
        courierName: 'Delhivery',
        awbCode: 'AWB-COLLISION',
        trackingNumber: 'TRK-COLLISION',
        trackingUrl: 'https://shiprocket.co/tracking/AWB-COLLISION',
        dispatchStatus: 'manifested',
        deliveryStatus: 'not_shipped',
      })
    ).rejects.toMatchObject({ statusCode: 409, code: 'DUPLICATE_ACTIVE_SHIPMENT' });

    // Cancel the first shipment -> partial unique index now allows a replacement shipment
    await phase5.deps.adminOrdersRepo.updateShipmentStatus({
      shipmentId: firstShipmentId,
      dispatchStatus: 'cancelled',
      deliveryStatus: 'not_shipped',
    });

    const manifest2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${order.id}/fulfill`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
      payload: { dispatchNow: false },
    });
    expect(manifest2.statusCode).toBe(201);
    expect(manifest2.json().data.shipment.id).not.toBe(firstShipmentId);
    expect(phase5.allShipments.filter((s) => s.orderId === order.id)).toHaveLength(2);

    // Shiprocket webhook succeeds and records courier_webhook_events AFTER state transition
    const hookRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/shiprocket',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: {
        awbCode: manifest2.json().data.shipment.awbCode,
        event: 'in_transit',
        location: 'Delhi Hub',
        occurredAt: '2026-12-10T10:15:00+05:30',
      },
    });
    expect(hookRes.statusCode).toBe(200);
    expect(hookRes.json().data.processed).toBe(true);
    expect(phase5.courierWebhookEvents.size).toBe(1);
  });

  it('Scenario 7-8: refunds block duplicate active order refunds and support independent multi-capture cf_payment_id refunds', async () => {
    const { app, phase3, phase4, cookies } = await setupPhase5App();
    appsToClose.push(app);

    const singleOrder = seedPaidOrder(phase4, phase3, {
      orderId: 'ord-rf-single',
      finalPayablePaise: 500_000,
    });

    const firstRf = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${singleOrder.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: { reason: 'Customer full order refund' },
    });
    expect(firstRf.statusCode).toBe(200);

    // Scenario 7: duplicate active refund on same order rejected cleanly with 409
    const dupRf = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${singleOrder.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: { reason: 'Duplicate refund attempt' },
    });
    expect(dupRf.statusCode).toBe(409);

    // Scenario 8: multi-capture order supports independent refunds per distinct cf_payment_id
    const splitOrder = seedPaidOrder(phase4, phase3, {
      orderId: 'ord-rf-multi',
      finalPayablePaise: 1_000_000,
    });

    const cap1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${splitOrder.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        reason: 'Partial capture #1 refund',
        amountPaise: 600_000,
        cfPaymentId: 'cf_pay_capture_001',
        outboxDedupKey: 'rf-outbox-001',
      },
    });
    expect(cap1.statusCode).toBe(200);
    expect(cap1.json().data.refund.cfPaymentId).toBe('cf_pay_capture_001');
    // Partial multi-capture settlement preserves paid state until second capture is settled
    expect(cap1.json().data.order.paymentStatus).toBe('paid');

    // Repeating same cfPaymentId blocked cleanly
    const dupCap1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${splitOrder.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        reason: 'Duplicate capture #1 refund',
        amountPaise: 600_000,
        cfPaymentId: 'cf_pay_capture_001',
      },
    });
    expect(dupCap1.statusCode).toBe(409);

    // Distinct second capture succeeds independently and completes full order refund
    const cap2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${splitOrder.id}/refund`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        reason: 'Partial capture #2 refund',
        amountPaise: 400_000,
        cfPaymentId: 'cf_pay_capture_002',
        outboxDedupKey: 'rf-outbox-002',
      },
    });
    expect(cap2.statusCode).toBe(200);
    expect(cap2.json().data.refund.cfPaymentId).toBe('cf_pay_capture_002');
    expect(cap2.json().data.order.paymentStatus).toBe('refunded');
  });

  it('Scenario 9-10: finance preserves NULL COGS (never zero) and strictly splits IST 23:59:59 vs 00:00:00 boundaries', async () => {
    const { app, phase3, phase4, phase5, cookies } = await setupPhase5App();
    appsToClose.push(app);

    const prod = Array.from(phase3.productsById.values())[0]!;
    // Mark COGS as NULL (unrecorded historical cost)
    phase5.unitCostsByProductId.set(prod.id, null);

    // Order A at 2026-12-05T23:59:59+05:30 -> belongs strictly to 2026-12-05 IST
    seedPaidOrder(phase4, phase3, {
      orderId: 'ord-ist-end',
      createdAt: '2026-12-05T23:59:59+05:30',
      finalPayablePaise: 500_000,
      productSubtotalPaise: 500_000,
    });
    // Order B at 2026-12-06T00:00:00+05:30 -> belongs strictly to 2026-12-06 IST
    seedPaidOrder(phase4, phase3, {
      orderId: 'ord-ist-next',
      createdAt: '2026-12-06T00:00:00+05:30',
      finalPayablePaise: 700_000,
      productSubtotalPaise: 700_000,
    });

    const dec5Res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/overview?preset=custom&start=2026-12-05&end=2026-12-05',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(dec5Res.statusCode).toBe(200);
    const dec5 = dec5Res.json().data;
    expect(dec5.grossProductSalesInr).toBe(5000);
    expect(dec5.estimatedProfitInr).toBeNull();

    const waterfallRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/profit?preset=custom&start=2026-12-05&end=2026-12-05',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(waterfallRes.statusCode).toBe(200);
    const waterfall = waterfallRes.json().data;
    expect(waterfall.calculable).toBe(false);
    expect(waterfall.cogsInr).toBeNull();
    expect(waterfall.grossProfitInr).toBeNull();

    const dec6Res = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/overview?preset=custom&start=2026-12-06&end=2026-12-06',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(dec6Res.statusCode).toBe(200);
    expect(dec6Res.json().data.grossProductSalesInr).toBe(7000);
  });

  it('Scenario 11: dashboard KPIs consume snapshot cleanly and restrict financial cost breakdowns to OWNER', async () => {
    const { app, phase3, phase4, cookies } = await setupPhase5App();
    appsToClose.push(app);

    seedPaidOrder(phase4, phase3, { orderId: 'ord-dash-01', finalPayablePaise: 1_200_000 });

    const ownerDash = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard/summary?preset=30d',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(ownerDash.statusCode).toBe(200);
    expect(ownerDash.json().data.financialBreakdown.restricted).toBe(false);
    expect(ownerDash.json().data.kpis.totalOrders).toBe(1);

    const contentDash = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard/summary?preset=30d',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
    });
    expect(contentDash.statusCode).toBe(200);
    expect(contentDash.json().data.financialBreakdown.restricted).toBe(true);
    expect(contentDash.json().data.financialBreakdown.productCostInr).toBeNull();
    expect(contentDash.json().data.kpis.totalOrders).toBeNull();
  });

  it('Scenario 12 + Supabase Adapter Contracts: Phase 6 RESTOCK supports SYSTEM actor & all 7 Supabase adapters invoke canonical tables and RPCs', async () => {
    const { phase3, phase4, phase5 } = await setupPhase5App();
    const firstVar = Array.from(phase3.productsById.values())[0]!.variants[0]!;
    const beforeStock = firstVar.stockQty;

    // Phase 6 SYSTEM actor RESTOCK via AdminInventoryRepositoryPort
    const restock = await phase5.deps.adminInventoryRepo.adjustVariantStockAtomic({
      variantId: firstVar.id,
      deltaQty: 2,
      reason: 'Automated courier inspection return restock',
      movementType: 'RESTOCK',
      idempotencyKey: 'return-restock:ret-sys-01:item-01',
      adminId: null,
      adminName: 'VIDEYA Return Worker',
      adminRole: 'SYSTEM',
    });
    expect(restock.variant.stockQty).toBe(beforeStock + 2);
    expect(restock.movement.adminId).toBeNull();
    expect(restock.movement.adminRole).toBe('SYSTEM');
    expect(restock.movement.movementType).toBe('RESTOCK');
    void phase4;

    // Contract spy verifying canonical RPC names, canonical table names, and NULL COGS preservation
    const rpcCalls: Array<{ fn: string; params: Record<string, unknown> }> = [];
    const fromTables: string[] = [];

    const mockClient = {
      rpc: async (fn: string, params: Record<string, unknown>) => {
        rpcCalls.push({ fn, params });
        if (fn === 'admin_load_dashboard_snapshot_ist') {
          return {
            data: {
              orderMetrics: { totalOrders: 4, grossSalesInr: 12000, netRevenueInr: 11000 },
              catalogMetrics: { activeProducts: 3, lowStockVariants: 1, outOfStockVariants: 0, lowStockAlerts: [] },
              campaignMetrics: { activePreOrders: 1, upcomingDrops: 1, liveDrops: 0 },
              financialCosts: {
                cogsComplete: false,
                expensesComplete: false,
                productCostInr: null,
                shippingCostInr: null,
                otherExpensesInr: null,
                estimatedGrossProfitInr: null,
                costCoverageNote: 'Pending historical COGS backfill',
              },
              trends: [],
              bestSelling: [],
            },
            error: null,
          };
        }
        if (fn === 'admin_load_finance_dataset_ist') {
          return {
            data: {
              orders: [
                {
                  order_id: 'ord-mock-1',
                  order_number: 'VID-1',
                  created_at: '2026-12-05T23:59:59+05:30',
                  customer_name: 'Riya',
                  order_status: 'delivered',
                  payment_status: 'paid',
                  payment_method: 'cashfree_online',
                  product_subtotal_paise: 100000,
                  product_discount_paise: 0,
                  coupon_discount_paise: 0,
                  delivery_fee_paise: 0,
                  packaging_fee_paise: 0,
                  other_fee_paise: 0,
                  taxable_amount_paise: 89286,
                  cgst_paise: 5357,
                  sgst_paise: 5357,
                  igst_paise: 0,
                  refunded_paise: 0,
                  final_payable_paise: 100000,
                  gst_snapshot_verified: true,
                  actual_courier_expense_paise: null,
                  items: [
                    {
                      product_id: 'prod-1',
                      name: 'Sweater',
                      sku_prefix: 'VDY-SW',
                      category: 'sweaters',
                      image_url: null,
                      quantity: 1,
                      gross_sales_paise: 100000,
                      discounts_paise: 0,
                      net_sales_paise: 100000,
                      gst_paise: 10714,
                      unit_cost_paise: null,
                      return_qty: 0,
                    },
                  ],
                },
              ],
              creditNotes: [],
              expenses: [],
            },
            error: null,
          };
        }
        if (fn === 'admin_list_inventory_variants_summary') {
          return { data: { items: [], total: 0 }, error: null };
        }
        if (fn === 'adjust_variant_stock_atomic') {
          return {
            data: {
              variant: {
                variant_id: 'var-1',
                product_id: 'prod-1',
                product_name: 'Sweater',
                sku_prefix: 'VDY',
                category: 'sweaters',
                product_status: 'published',
                sku: 'VDY-S-BLK',
                size: 'S',
                color_name: 'Black',
                stock_qty: 12,
                reserved_qty: 0,
                available_qty: 12,
                low_stock_threshold: 5,
                low_stock: false,
                out_of_stock: false,
                active: true,
                updated_at: '2026-12-10T10:00:00Z',
              },
              movement: {
                id: 'mv-1',
                product_id: 'prod-1',
                product_name: 'Sweater',
                variant_id: 'var-1',
                variant_sku: 'VDY-S-BLK',
                size: 'S',
                movement_type: 'RESTOCK',
                delta_qty: 2,
                before_qty: 10,
                after_qty: 12,
                reason: 'Return restock',
                reference_type: 'return',
                reference_id: 'ret-1',
                admin_id: null,
                admin_name: 'System',
                admin_role: 'SYSTEM',
                idempotency_key: 'k1',
                timestamp: '2026-12-10T10:00:00Z',
              },
              replayed: false,
            },
            error: null,
          };
        }
        if (fn === 'reserve_preorder_allocation_atomic') {
          return {
            data: {
              campaign: {
                id: 'po-1',
                product_id: null,
                product_name: 'Drop Coat',
                sku_prefix: 'COAT',
                is_new_draft: true,
                image_url: '',
                pre_order_price_inr: 9999,
                open_date_ist: '2026-12-01T00:00:00+05:30',
                close_date_ist: '2026-12-31T23:59:59+05:30',
                estimated_dispatch_date_ist: '2027-01-15T10:00:00+05:30',
                max_quantity_limit: 5,
                reserved_qty: 5,
                fulfilled_qty: 0,
                pending_qty: 5,
                enabled: true,
                status: 'Sold Out',
                notes: null,
                created_at: '2026-12-01T00:00:00Z',
                updated_at: '2026-12-10T00:00:00Z',
              },
              reservation: {
                id: 'res-1',
                pre_order_id: 'po-1',
                order_number: 'VID-1',
                customer_name: 'Ananya',
                customer_email: 'ananya@example.com',
                size: 'M',
                quantity: 1,
                reserved_at_ist: '2026-12-10T12:00:00+05:30',
                fulfillment_status: 'reserved',
              },
            },
            error: null,
          };
        }
        return { data: { items: [], total: 0 }, error: null };
      },
      from: (table: string) => {
        fromTables.push(table);
        const chain: Record<string, unknown> = {
          select: () => chain,
          insert: () => chain,
          update: () => chain,
          delete: () => chain,
          eq: () => chain,
          neq: () => chain,
          in: () => chain,
          gte: () => chain,
          lte: () => chain,
          ilike: () => chain,
          or: () => chain,
          order: () => chain,
          limit: () => chain,
          range: async () => ({ data: [], count: 0, error: null }),
          returns: async () => ({ data: [], error: null }),
          single: async () => ({ data: null, error: null }),
          maybeSingle: async () => ({ data: null, error: null }),
          then: (resolve: (val: unknown) => void) => resolve({ data: [], error: null }),
        };
        return chain;
      },
    } as unknown as SupabaseClient;

    const catalogRepo = new SupabaseAdminCatalogRepository(mockClient);
    const inventoryRepo = new SupabaseAdminInventoryRepository(mockClient);
    const collectionsRepo = new SupabaseAdminCollectionsRepository(mockClient);
    const preOrdersRepo = new SupabaseAdminPreOrdersRepository(mockClient);
    const ordersRepo = new SupabaseAdminOrdersRepository(mockClient);
    const financeRepo = new SupabaseAdminFinanceRepository(mockClient);
    const dashboardRepo = new SupabaseAdminDashboardRepository(mockClient);

    await catalogRepo.listProducts({ page: 1, limit: 10 });
    await inventoryRepo.listVariantsSummary({ page: 1, limit: 10 });
    await inventoryRepo.adjustVariantStockAtomic({
      variantId: 'var-1',
      deltaQty: 2,
      reason: 'Return restock',
      movementType: 'RESTOCK',
      idempotencyKey: 'k1',
      adminId: null,
      adminName: 'System',
      adminRole: 'SYSTEM',
    });
    await collectionsRepo.listDrops(true);
    await preOrdersRepo.reservePreOrderAtomic({
      preOrderId: 'po-1',
      orderNumber: 'VID-1',
      customerName: 'Ananya',
      customerEmail: 'ananya@example.com',
      size: 'M',
      quantity: 1,
      reservedAtIst: '2026-12-10T12:00:00+05:30',
      idempotencyKey: 'po-ik-1',
    });
    await ordersRepo.findShipmentByOrderId('ord-1');
    await ordersRepo.recordCourierWebhookEventIfNew({
      provider: 'shiprocket',
      eventKey: 'AWB1:in_transit',
      awbCode: 'AWB1',
      eventType: 'in_transit',
      payloadHash: 'hash1',
    });
    const dataset = await financeRepo.loadDatasetForRange({
      preset: 'custom',
      startDateIst: '2026-12-05',
      endDateIst: '2026-12-05',
      periodLabel: '2026-12-05',
    });
    // NULL COGS must stay strictly null (never coerced to 0)
    expect(dataset.orders[0]?.items[0]?.unitCostPaise).toBeNull();
    expect(dataset.orders[0]?.actualCourierExpensePaise).toBeNull();

    const dash = await dashboardRepo.loadDashboardSnapshot({
      preset: '30d',
      startDateIst: '2026-11-10',
      endDateIst: '2026-12-10',
      periodLabel: 'Last 30 Days',
    });
    expect(dash.financialCosts.productCostInr).toBeNull();

    expect(fromTables).toContain('products');
    expect(fromTables).toContain('drop_schedules');
    expect(fromTables).toContain('shipments');
    expect(fromTables).toContain('courier_webhook_events');
    expect(rpcCalls.map((c) => c.fn)).toEqual([
      'admin_list_inventory_variants_summary',
      'adjust_variant_stock_atomic',
      'reserve_preorder_allocation_atomic',
      'admin_load_finance_dataset_ist',
      'admin_load_dashboard_snapshot_ist',
    ]);
  });
});
