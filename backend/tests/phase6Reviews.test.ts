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

  // Two customers: Buyer & Non-Purchaser
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Meera Kapoor',
      email: 'meera.buyer@example.com',
      mobile: '+919844444444',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const bLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'meera.buyer@example.com', password: 'Password@2026' },
  });
  const buyerCookie = extractCookie(bLogin.headers, CUSTOMER_SESSION_COOKIE);
  const buyerId = bLogin.json().data.user.id;

  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Random Nonbuyer',
      email: 'nonbuyer@example.com',
      mobile: '+919855555555',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const nbLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'nonbuyer@example.com', password: 'Password@2026' },
  });
  const nonBuyerCookie = extractCookie(nbLogin.headers, CUSTOMER_SESSION_COOKIE);

  // Admin roles
  const roles = [
    { id: 'adm-owner', name: 'Aarav Owner', email: 'owner@videya.in', role: 'OWNER' as const },
    { id: 'adm-mgr', name: 'Meera Manager', email: 'manager@videya.in', role: 'MANAGER' as const },
    { id: 'adm-inv', name: 'Kabir Inventory', email: 'inv@videya.in', role: 'INVENTORY_STAFF' as const },
    { id: 'adm-ord', name: 'Riya Orders', email: 'orders@videya.in', role: 'ORDER_STAFF' as const },
    { id: 'adm-cnt', name: 'Zoya Content', email: 'content@videya.in', role: 'CONTENT_STAFF' as const },
  ];
  const adminCookies: Record<string, string> = {};
  for (const s of roles) {
    auth.seedAdminStaff({ ...s, password: 'Password@2026', active: true });
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/auth/login',
      headers: { origin: ADMIN_ORIGIN },
      payload: { identifier: s.email, password: 'Password@2026' },
    });
    adminCookies[s.role] = extractCookie(res.headers, ADMIN_SESSION_COOKIE);
  }

  const prods = Array.from(phase3.productsById.values());
  const p1 = prods[0]!;
  const p2 = prods[1] ?? p1;

  // Delivered order + shipped (undelivered) order for buyer
  phase4.ordersById.set('ord-deliv-1', {
    id: 'ord-deliv-1',
    orderNumber: 'VDY-DELIV-01',
    gatewayOrderRef: 'gw-d1',
    customerId: buyerId,
    orderStatus: 'delivered',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: 'Delivered',
    trackingNumber: 'AWB-1',
    courierName: 'Delhivery',
    deliveryOtpStatus: 'delivery_completed',
    deliveryOtpVerifiedAt: new Date().toISOString(),
    invoiceNumber: 'INV-1',
    invoiceIssuedAt: new Date().toISOString(),
    invoiceAvailable: true,
    expiresAt: new Date().toISOString(),
    shippingAddress: {
      id: 'a1',
      fullName: 'Meera Kapoor',
      mobileNumber: '9844444444',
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
        id: 'oi-deliv-1',
        orderId: 'ord-deliv-1',
        productId: p1.id,
        variantId: p1.variants[0]!.id,
        slug: p1.slug,
        title: p1.title,
        subtitle: p1.subtitle,
        sku: p1.variants[0]!.sku,
        hsnCode: '6201',
        size: p1.variants[0]!.size,
        colorName: p1.variants[0]!.colorName,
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

  phase4.ordersById.set('ord-undeliv-1', {
    ...phase4.ordersById.get('ord-deliv-1')!,
    id: 'ord-undeliv-1',
    orderNumber: 'VDY-SHIP-01',
    orderStatus: 'shipped',
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    items: [
      {
        ...phase4.ordersById.get('ord-deliv-1')!.items[0]!,
        id: 'oi-undeliv-1',
        orderId: 'ord-undeliv-1',
        productId: p2.id,
        variantId: p2.variants[0]!.id,
      },
    ],
  });

  return { app, buyerCookie, nonBuyerCookie, adminCookies, p1, p2 };
}

describe('Phase 6: Verified-Purchase Reviews, XSS Protection, Public Visibility & Admin Moderation RBAC', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('enforces server-side verified purchase eligibility, duplicate uniqueness, HTML/XSS sanitization, and upload intent checks', async () => {
    const { app, buyerCookie, nonBuyerCookie, p1, p2 } = await setupSuite();
    appsToClose.push(app);

    // 1. Non-purchaser cannot submit review even passing orderId claim
    const nonBuyerTry = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: nonBuyerCookie },
      payload: {
        productId: p1.id,
        orderId: 'ord-deliv-1',
        orderItemId: 'oi-deliv-1',
        rating: 5,
        comment: 'Trying to fake a verified purchase review.',
      },
    });
    expect(nonBuyerTry.statusCode).toBe(403);
    expect(nonBuyerTry.json().error.code).toBe('VERIFIED_PURCHASE_REQUIRED');

    // 2. Undelivered order cannot submit review
    const undelivTry = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        productId: p2.id,
        orderId: 'ord-undeliv-1',
        orderItemId: 'oi-undeliv-1',
        rating: 5,
        comment: 'Order has not been delivered yet.',
      },
    });
    expect(undelivTry.statusCode).toBe(409);
    expect(undelivTry.json().error.code).toBe('REVIEW_ORDER_NOT_DELIVERED');

    // 3. Rejects HTML/script XSS injection and short comment
    const xssTry = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        productId: p1.id,
        orderId: 'ord-deliv-1',
        orderItemId: 'oi-deliv-1',
        rating: 5,
        title: '<script>alert(1)</script>',
        comment: 'Clean wool overcoat fit and heavy tailoring.',
      },
    });
    expect(xssTry.statusCode).toBe(400);

    // 4. Eligible items lists only oi-deliv-1
    const eligRes = await app.inject({
      method: 'GET',
      url: '/api/v1/customer/reviews/eligible-items',
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
    });
    expect(eligRes.statusCode).toBe(200);
    expect(eligRes.json().data.items.length).toBe(1);
    expect(eligRes.json().data.items[0].orderItemId).toBe('oi-deliv-1');

    // 5. Verified buyer submits review -> queued in Submitted (NOT public yet!)
    const submitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        productId: p1.id,
        orderId: 'ord-deliv-1',
        orderItemId: 'oi-deliv-1',
        rating: 5,
        fabricRating: 5,
        qualityRating: 5,
        fitting: 'True to Fit',
        title: 'Tailored architectural silhouette',
        comment: 'Excellent heavyweight wool drape and crisp lapel construction.',
      },
    });
    expect(submitRes.statusCode).toBe(201);
    const reviewId = submitRes.json().data.review.id;
    expect(submitRes.json().data.review.verifiedPurchase).toBe(true);
    expect(submitRes.json().data.review.moderationStatus).toBe('Submitted');

    // Public reviews MUST exclude pending/Submitted reviews!
    const pubBeforeApprove = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${p1.id}/reviews`,
    });
    expect(pubBeforeApprove.statusCode).toBe(200);
    expect(pubBeforeApprove.json().data.reviews.length).toBe(0);
    expect(pubBeforeApprove.json().data.summary.averageRating).toBeNull();

    // 6. Duplicate review for same orderItemId blocked with 409
    const dupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        productId: p1.id,
        orderId: 'ord-deliv-1',
        orderItemId: 'oi-deliv-1',
        rating: 4,
        comment: 'Trying to submit a duplicate review for the same order item.',
      },
    });
    expect(dupRes.statusCode).toBe(409);
    expect(dupRes.json().error.code).toBe('DUPLICATE_REVIEW');

    // 7. Signed upload intent checks MIME & size limits
    const badMime = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/reviews/${reviewId}/images/upload-intent`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        files: [{ filename: 'exploit.svg', mimeType: 'image/svg+xml', sizeBytes: 1024 }],
      },
    });
    expect(badMime.statusCode).toBe(400);

    const goodUploadIntent = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/reviews/${reviewId}/images/upload-intent`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        files: [{ filename: 'fit-photo.webp', mimeType: 'image/webp', sizeBytes: 250_000 }],
      },
    });
    expect(goodUploadIntent.statusCode).toBe(200);
    expect(goodUploadIntent.json().data.uploads[0].signature).toBeTypeOf('string');
  });

  it('enforces Admin review moderation RBAC across all 5 roles, masks customer PII unless OWNER, publishes safely, and supports official responses', async () => {
    const { app, buyerCookie, adminCookies, p1 } = await setupSuite();
    appsToClose.push(app);

    const sub = await app.inject({
      method: 'POST',
      url: '/api/v1/customer/reviews',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: buyerCookie },
      payload: {
        productId: p1.id,
        orderId: 'ord-deliv-1',
        orderItemId: 'oi-deliv-1',
        rating: 5,
        title: 'Clean seams and warm lining',
        comment: 'Delivered on time and feels sturdy in sub-zero gusts.',
      },
    });
    const reviewId = sub.json().data.review.id;

    // 1. INVENTORY_STAFF denied across admin reviews (403)
    const invBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/reviews',
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.INVENTORY_STAFF! },
    });
    expect(invBlocked.statusCode).toBe(403);

    // 2. ORDER_STAFF can read (masked email) but cannot approve/respond (403)
    const ordRead = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/reviews/${reviewId}`,
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.ORDER_STAFF! },
    });
    expect(ordRead.statusCode).toBe(200);
    expect(ordRead.json().data.review.customerEmail).toBe('me***@example.com');

    const ordApproveBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.ORDER_STAFF! },
      payload: {},
    });
    expect(ordApproveBlocked.statusCode).toBe(403);

    // 3. OWNER sees unmasked customerEmail
    const ownerRead = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/reviews/${reviewId}`,
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.OWNER! },
    });
    expect(ownerRead.statusCode).toBe(200);
    expect(ownerRead.json().data.review.customerEmail).toBe('meera.buyer@example.com');

    // 4. CONTENT_STAFF approves & responds
    const appRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/approve`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.CONTENT_STAFF! },
      payload: {},
    });
    expect(appRes.statusCode).toBe(200);
    expect(appRes.json().data.review.moderationStatus).toBe('published');

    const respRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/response`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.CONTENT_STAFF! },
      payload: { message: 'Thank you for sharing your winter layering feedback!' },
    });
    expect(respRes.statusCode).toBe(201);

    // Public reviews now display published review with masked reviewer name and official response
    const pubAfterApprove = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${p1.id}/reviews`,
    });
    expect(pubAfterApprove.statusCode).toBe(200);
    expect(pubAfterApprove.json().data.reviews.length).toBe(1);
    expect(pubAfterApprove.json().data.reviews[0].reviewerName).toBe('Meera K.');
    expect(pubAfterApprove.json().data.reviews[0].customerEmail).toBeUndefined();
    expect(pubAfterApprove.json().data.reviews[0].officialResponse.message).toContain(
      'winter layering feedback'
    );
    expect(pubAfterApprove.json().data.summary.averageRating).toBe(5);

    // 5. Reject with empty reason fails (400), Hide excludes review publicly, Restore re-publishes
    const badHide = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/hide`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: { reason: 'no' },
    });
    expect(badHide.statusCode).toBe(400);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/hide`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: { reason: 'Temporarily reviewing attachment clarity' },
    });

    const pubAfterHide = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${p1.id}/reviews`,
    });
    expect(pubAfterHide.json().data.reviews.length).toBe(0);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/reviews/${reviewId}/restore`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
      payload: {},
    });

    const pubAfterRestore = await app.inject({
      method: 'GET',
      url: `/api/v1/products/${p1.id}/reviews`,
    });
    expect(pubAfterRestore.json().data.reviews.length).toBe(1);

    // 6. Moderation history & insights endpoint
    const histRes = await app.inject({
      method: 'GET',
      url: `/api/v1/admin/reviews/${reviewId}/history`,
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookies.MANAGER! },
    });
    expect(histRes.statusCode).toBe(200);
    expect(histRes.json().data.history.length).toBe(4);
  });
});
