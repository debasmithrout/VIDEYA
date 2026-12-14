import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { toIstDateString } from '../src/utils/ist.js';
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

describe('Phase 5: Collections, Drops, Pre-Orders, Selling/GST Analytics & Audit Logs', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('manages collections & IST drop scheduling while keeping unpublished/private drops hidden publicly', async () => {
    const { app, phase3, cookies } = await setupSuite();
    appsToClose.push(app);

    const publishedProd = Array.from(phase3.productsById.values())[0]!;

    // Draft unpublished collection must never appear publicly
    const colDraft = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/collections',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: {
        slug: 'winter-atelier-26',
        title: 'Winter Atelier 26',
        productIds: [publishedProd.id],
        published: false,
        launchDateIst: '2026-12-01T10:00:00+05:30',
      },
    });
    expect(colDraft.statusCode).toBe(201);

    const pubColBefore = await app.inject({ method: 'GET', url: '/api/v1/catalog/collections' });
    expect(pubColBefore.statusCode).toBe(200);
    expect(pubColBefore.json().data.items.length).toBe(0);

    // Invalid drop endDate <= launchDate rejected
    const badDrop = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/drops',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: {
        code: 'DROP-BAD',
        title: 'Bad Dates',
        launchDateIst: '2026-12-10T10:00:00+05:30',
        endDateIst: '2026-12-09T10:00:00+05:30',
        productIds: [publishedProd.id],
      },
    });
    expect(badDrop.statusCode).toBe(400);

    // Valid drop created -> stays hidden until evaluated past launchDateIst
    const dropRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/drops',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: {
        code: 'DROP-AW26-01',
        title: 'Solstice Outerwear Drop',
        launchDateIst: '2026-12-05T09:00:00+05:30',
        endDateIst: '2026-12-20T23:59:59+05:30',
        productIds: [publishedProd.id],
      },
    });
    expect(dropRes.statusCode).toBe(201);
    const dropId = dropRes.json().data.drop.id;

    const pubDropsBefore = await app.inject({ method: 'GET', url: '/api/v1/catalog/drops' });
    expect(pubDropsBefore.json().data.items.length).toBe(0);

    const evalRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/drops/${dropId}/evaluate-schedule`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: { atTimeIso: '2026-12-06T12:00:00+05:30' },
    });
    expect(evalRes.statusCode).toBe(200);
    expect(evalRes.json().data.drop.phase).toBe('live');

    const pubDropsAfter = await app.inject({ method: 'GET', url: '/api/v1/catalog/drops' });
    expect(pubDropsAfter.json().data.items.length).toBe(1);
    expect(pubDropsAfter.json().data.items[0].code).toBe('DROP-AW26-01');
  });

  it('enforces pre-order allocation limits cleanly without mutating regular product_variants.stock_qty', async () => {
    const { app, phase3, phase5, cookies } = await setupSuite();
    appsToClose.push(app);

    const prod = Array.from(phase3.productsById.values())[0]!;
    const variant = prod.variants[0]!;
    const initialStockQty = variant.stockQty;

    // closeDateIst <= openDateIst rejected
    const badPreOrder = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/pre-orders',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        productId: prod.id,
        productName: prod.title,
        skuPrefix: prod.skuPrefix,
        preOrderPriceInr: 14500,
        openDateIst: '2026-12-10T10:00:00+05:30',
        closeDateIst: '2026-12-05T10:00:00+05:30',
        estimatedDispatchDateIst: '2026-12-25T10:00:00+05:30',
        maxQuantityLimit: 5,
      },
    });
    expect(badPreOrder.statusCode).toBe(400);

    const createPo = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/pre-orders',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        productId: prod.id,
        productName: prod.title,
        skuPrefix: `${prod.skuPrefix}-PO`,
        preOrderPriceInr: 14500,
        openDateIst: '2026-12-01T10:00:00+05:30',
        closeDateIst: '2026-12-30T23:59:59+05:30',
        estimatedDispatchDateIst: '2027-01-15T10:00:00+05:30',
        maxQuantityLimit: 3,
      },
    });
    expect(createPo.statusCode).toBe(201);
    const poId = createPo.json().data.campaign.id;

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/activate`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {},
    });

    // Reserve 2 units -> succeeds
    const r1 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/reserve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        orderNumber: 'VDY-PO-101',
        customerName: 'Kavya Nair',
        customerEmail: 'kavya@example.com',
        size: 'M',
        quantity: 2,
      },
    });
    expect(r1.statusCode).toBe(201);
    expect(r1.json().data.campaign.reservedQty).toBe(2);

    // Oversubscription (+2 = 4 > 3 limit) blocked with 409
    const r2 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/reserve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        orderNumber: 'VDY-PO-102',
        customerName: 'Dev Patel',
        customerEmail: 'dev@example.com',
        size: 'M',
        quantity: 2,
      },
    });
    expect(r2.statusCode).toBe(409);
    expect(r2.json().error.code).toBe('PREORDER_ALLOCATION_EXCEEDED');

    // Exact remaining 1 unit -> fills quota to Sold Out AND leaves regular stock untouched!
    const r3 = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/pre-orders/${poId}/reserve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        orderNumber: 'VDY-PO-103',
        customerName: 'Rohan Iyer',
        customerEmail: 'rohan@example.com',
        size: 'M',
        quantity: 1,
      },
    });
    expect(r3.statusCode).toBe(201);
    expect(r3.json().data.campaign.status).toBe('Sold Out');
    expect(phase5.productsById.get(prod.id)!.variants[0]!.stockQty).toBe(initialStockQty);
  });

  it('computes Selling & GST analytics in integer precision, returns null when COGS/expenses incomplete, enforces strict Finance RBAC, and logs mutations with redaction', async () => {
    const { app, phase3, phase4, phase5, cookies } = await setupSuite();
    appsToClose.push(app);

    const prod = Array.from(phase3.productsById.values())[0]!;
    const variant = prod.variants[0]!;
    const todayIst = toIstDateString();

    // Seed verified paid intra-state order (createdAt today)
    phase4.ordersById.set('ord-fin-01', {
      id: 'ord-fin-01',
      orderNumber: 'VDY-FIN-01',
      gatewayOrderRef: 'gw-fin-01',
      customerId: 'cust-01',
      orderStatus: 'delivered',
      paymentStatus: 'paid',
      paymentMethod: 'cashfree_online',
      estimatedDeliveryText: 'Delivered',
      trackingNumber: 'AWB-01',
      courierName: 'Delhivery',
      deliveryOtpStatus: 'delivery_completed',
      deliveryOtpVerifiedAt: new Date().toISOString(),
      invoiceNumber: 'INV-FIN-01',
      invoiceIssuedAt: new Date().toISOString(),
      invoiceAvailable: true,
      expiresAt: new Date().toISOString(),
      shippingAddress: {
        id: 'addr-1',
        fullName: '=HYPERLINK("http://evil")', // also tests CSV formula-injection neutralization!
        mobileNumber: '9876543210',
        houseFlatNumber: '12',
        streetArea: 'MG Road',
        city: 'Bengaluru',
        state: 'Karnataka',
        pinCode: '560001',
        country: 'India',
        addressType: 'Home',
        isDefault: true,
      },
      billing: {
        currency: 'INR',
        productSubtotalPaise: 1_000_000, // 10,000 INR
        productDiscountPaise: 100_000, // 1,000 INR
        couponCode: null,
        couponDiscountPaise: 0,
        deliveryFeePaise: 10_000, // 100 INR customer collection
        packagingFeePaise: 5_000, // 50 INR customer collection
        otherFeePaise: 0,
        taxableAmountPaise: 803_571,
        cgstPaise: 48_214,
        sgstPaise: 48_215,
        igstPaise: 0,
        roundingAdjustmentInr: 0,
        taxInclusive: true,
        taxMode: 'intra_state',
        sellerState: 'Karnataka',
        sellerGstin: '29AAACV1234F1Z5',
        supplyState: 'Karnataka',
        finalPayablePaise: 915_000, // 9,150 INR
        finalPayableInr: 9150,
      },
      items: [
        {
          id: 'oi-fin-01',
          orderId: 'ord-fin-01',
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
          unitMrpPaise: 1_000_000,
          unitSellingPaise: 900_000,
          unitDiscountPaise: 100_000,
          couponDiscountAllocatedPaise: 0,
          netLineAmountPaise: 900_000,
          gstRatePercent: 12,
          taxableAmountPaise: 803_571,
          cgstPaise: 48_214,
          sgstPaise: 48_215,
          igstPaise: 0,
          totalTaxPaise: 96_429,
          lineTotalWithTaxPaise: 900_000,
          publicId: 'front',
        },
      ],
      timeline: [],
      reservationStatus: 'committed',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });

    // Strict Finance RBAC checks
    const contentBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/overview?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
    });
    expect(contentBlocked.statusCode).toBe(403);

    const mgrProfitBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/profit?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
    });
    expect(mgrProfitBlocked.statusCode).toBe(403);

    const orderStaffProdBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/products?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.ORDER_STAFF! },
    });
    expect(orderStaffProdBlocked.statusCode).toBe(403);

    const invStaffOrdersBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/orders?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    expect(invStaffOrdersBlocked.statusCode).toBe(403);

    // INVENTORY_STAFF sees product rows WITHOUT productCostInr or estimatedGrossProfitInr
    const invProdRows = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/products?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    expect(invProdRows.statusCode).toBe(200);
    expect(invProdRows.json().data[0].productCostInr).toBeNull();
    expect(invProdRows.json().data[0].estimatedGrossProfitInr).toBeNull();

    // Missing expense rows -> OWNER profit waterfall MUST return calculable: false & estimatedOperatingProfitInr: null (never fake 0!)
    const missingExpProfit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/profit?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(missingExpProfit.statusCode).toBe(200);
    expect(missingExpProfit.json().data.calculable).toBe(false);
    expect(missingExpProfit.json().data.estimatedOperatingProfitInr).toBeNull();

    // Missing unit cost snapshot -> cogsInr: null
    phase5.unitCostsByProductId.set(prod.id, null);
    const missingCogsProfit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/profit?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(missingCogsProfit.json().data.calculable).toBe(false);
    expect(missingCogsProfit.json().data.cogsInr).toBeNull();

    // Provide unit cost (4,000 INR) + courier expense (200 INR) -> exact integer profit waterfall!
    phase5.unitCostsByProductId.set(prod.id, 400_000);
    const expPost = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/finance/expenses',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        expenseDateIst: todayIst,
        category: 'courier_shiprocket',
        amountInr: 200,
        source: 'Shiprocket Freight',
        explanation: 'Courier shipment charge for VDY-FIN-01',
      },
    });
    expect(expPost.statusCode).toBe(201);

    // netSalesInr = 9000, cogsInr = 4000, grossProfit = 5000, operatingCollections = 150, opEx = 200 -> operatingProfit = 4950
    const completeProfit = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/profit?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(completeProfit.statusCode).toBe(200);
    expect(completeProfit.json().data.calculable).toBe(true);
    expect(completeProfit.json().data.netSalesInr).toBe(9000);
    expect(completeProfit.json().data.cogsInr).toBe(4000);
    expect(completeProfit.json().data.grossProfitInr).toBe(5000);
    expect(completeProfit.json().data.operatingCollectionsInr).toBe(150);
    expect(completeProfit.json().data.recordedOperatingExpensesInr).toBe(200);
    expect(completeProfit.json().data.estimatedOperatingProfitInr).toBe(4950);

    // GST Summary check
    const gstRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/gst-summary?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(gstRes.statusCode).toBe(200);
    expect(gstRes.json().data.available).toBe(true);
    expect(gstRes.json().data.cgstInr).toBe(482.14);
    expect(gstRes.json().data.sgstInr).toBe(482.15);

    // CSV Export neutralizes formula injection (=HYPERLINK -> '=HYPERLINK) & writes audit log
    const csvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/finance/reports/export?preset=today&reportType=orders',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.body).toContain("'=HYPERLINK");

    // Audit Logs stream captures export + expense creation
    const logsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/logs?action=finance.',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(logsRes.statusCode).toBe(200);
    const actions = logsRes.json().data.map((l: { action: string }) => l.action);
    expect(actions).toContain('finance.report_exported');
    expect(actions).toContain('finance.expense_recorded');
  });
});
