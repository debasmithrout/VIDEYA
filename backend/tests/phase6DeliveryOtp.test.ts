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

  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: 'Kabir Sen',
      email: 'kabir@example.com',
      mobile: '+919833333333',
      password: 'Password@2026',
      acceptedTerms: true,
    },
  });
  const cLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: 'kabir@example.com', password: 'Password@2026' },
  });
  const custCookie = extractCookie(cLogin.headers, CUSTOMER_SESSION_COOKIE);
  const custId = cLogin.json().data.user.id;

  auth.seedAdminStaff({
    id: 'adm-ord',
    name: 'Riya Orders',
    email: 'orders@videya.in',
    role: 'ORDER_STAFF',
    password: 'Password@2026',
    active: true,
  });
  const aLogin = await app.inject({
    method: 'POST',
    url: '/api/v1/admin/auth/login',
    headers: { origin: ADMIN_ORIGIN },
    payload: { identifier: 'orders@videya.in', password: 'Password@2026' },
  });
  const adminCookie = extractCookie(aLogin.headers, ADMIN_SESSION_COOKIE);

  const firstProd = Array.from(phase3.productsById.values())[0]!;
  const orderId = 'ord-otp-01';
  phase4.ordersById.set(orderId, {
    id: orderId,
    orderNumber: 'VDY-OTP-2001',
    gatewayOrderRef: 'gw-otp-2001',
    customerId: custId,
    orderStatus: 'out_for_delivery',
    paymentStatus: 'paid',
    paymentMethod: 'cashfree_online',
    estimatedDeliveryText: 'Arriving today',
    trackingNumber: 'AWB-OTP-01',
    courierName: 'BlueDart',
    deliveryOtpStatus: 'verification_pending',
    deliveryOtpVerifiedAt: null,
    invoiceNumber: 'INV-2001',
    invoiceIssuedAt: new Date().toISOString(),
    invoiceAvailable: true,
    expiresAt: new Date().toISOString(),
    shippingAddress: {
      id: 'addr-1',
      fullName: 'Kabir Sen',
      mobileNumber: '9833333333',
      houseFlatNumber: '42',
      streetArea: 'Park Street',
      city: 'Kolkata',
      state: 'West Bengal',
      pinCode: '700016',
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
      cgstPaise: 0,
      sgstPaise: 0,
      igstPaise: 53_571,
      roundingAdjustmentInr: 0,
      taxInclusive: true,
      taxMode: 'inter_state',
      sellerState: 'Delhi',
      sellerGstin: '07AAACV1234F1Z5',
      supplyState: 'West Bengal',
      finalPayablePaise: 500_000,
      finalPayableInr: 5000,
    },
    items: [
      {
        id: 'oi-otp-1',
        orderId,
        productId: firstProd.id,
        variantId: firstProd.variants[0]!.id,
        slug: firstProd.slug,
        title: firstProd.title,
        subtitle: firstProd.subtitle,
        sku: firstProd.variants[0]!.sku,
        hsnCode: '6201',
        size: firstProd.variants[0]!.size,
        colorName: firstProd.variants[0]!.colorName,
        quantity: 1,
        unitMrpPaise: 500_000,
        unitSellingPaise: 500_000,
        unitDiscountPaise: 0,
        couponDiscountAllocatedPaise: 0,
        netLineAmountPaise: 500_000,
        gstRatePercent: 12,
        taxableAmountPaise: 446_429,
        cgstPaise: 0,
        sgstPaise: 0,
        igstPaise: 53_571,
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

  return { app, auth, phase4, phase6, custCookie, adminCookie, orderId };
}

describe('Phase 6: Secure Delivery OTP Generation, Hashing, Resend & Authorized Courier Verification', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('stores only keyed HMAC hashes, fails closed when notification dispatcher is unconfigured, enforces resend cooldown, and invalidates prior OTPs', async () => {
    const { app, phase4, phase6, custCookie, adminCookie, orderId } = await setupSuite();
    appsToClose.push(app);

    // 1. Fails closed with 503 if notifications unconfigured
    phase6.setDeliveryNotificationsConfigured(false);
    const failIssue = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${orderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(failIssue.statusCode).toBe(503);
    expect(failIssue.json().error.code).toBe('NOTIFICATIONS_NOT_CONFIGURED');

    // 2. Rejects issuing OTP if order is not out_for_delivery / shipped
    phase6.setDeliveryNotificationsConfigured(true);
    phase4.ordersById.get(orderId)!.orderStatus = 'confirmed';
    const earlyIssue = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${orderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(earlyIssue.statusCode).toBe(409);

    phase4.ordersById.get(orderId)!.orderStatus = 'out_for_delivery';

    // 3. Issue 6-digit OTP -> API response & stored record MUST NOT expose plaintext OTP
    const issueRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${orderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    expect(issueRes.statusCode).toBe(201);
    expect(issueRes.json().data.sent).toBe(true);
    expect(issueRes.json().data.otpCode).toBeUndefined();

    expect(phase6.sentDeliveryOtps.length).toBe(1);
    const issuedOtp = phase6.sentDeliveryOtps[0]!.otpCode;
    expect(issuedOtp).toMatch(/^\d{6}$/);
    expect(phase6.otpChallenges[0]!.codeHash).not.toContain(issuedOtp);

    // 4. Customer status endpoint omits OTP & hash completely
    const statusRes = await app.inject({
      method: 'GET',
      url: `/api/v1/customer/orders/${orderId}/delivery-otp/status`,
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
    });
    expect(statusRes.statusCode).toBe(200);
    expect(statusRes.json().data.deliveryOtpStatus).toBe('verification_pending');
    expect(statusRes.json().data.canResend).toBe(false);
    expect(JSON.stringify(statusRes.json())).not.toContain(issuedOtp);

    // 5. Resend within cooldown window rejected with 429
    const cooldownRes = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${orderId}/delivery-otp/resend`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {},
    });
    expect(cooldownRes.statusCode).toBe(429);

    // Backdate sentAt past cooldown -> resend invalidates first challenge & issues new OTP
    phase6.otpChallenges[0]!.sentAt = new Date(Date.now() - 120_000).toISOString();
    const resendOk = await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${orderId}/delivery-otp/resend`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {},
    });
    expect(resendOk.statusCode).toBe(200);
    expect(phase6.otpChallenges[0]!.status).toBe('invalidated');
    const secondOtp = phase6.sentDeliveryOtps[1]!.otpCode;
    expect(secondOtp).toMatch(/^\d{6}$/);

    // First invalidated OTP fails courier verification
    const oldOtpTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId, otpCode: issuedOtp === secondOtp ? '000000' : issuedOtp },
    });
    expect(oldOtpTry.statusCode).toBe(401);
  });

  it('rejects unauthenticated or customer self-verification attempts, locks after max wrong attempts, and atomically completes delivery on authorized courier verification', async () => {
    const { app, phase4, phase6, custCookie, adminCookie, orderId } = await setupSuite();
    appsToClose.push(app);

    await app.inject({
      method: 'POST',
      url: `/api/v1/admin/orders/${orderId}/delivery-otp/issue`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: adminCookie },
      payload: {},
    });
    const validOtp = phase6.sentDeliveryOtps[0]!.otpCode;

    // 1. Customer attempting to verify own delivery rejected (`401` / missing courier signature)
    const selfConfirm = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: { orderId, otpCode: validOtp },
    });
    expect(selfConfirm.statusCode).toBe(401);
    expect(phase4.ordersById.get(orderId)!.orderStatus).toBe('out_for_delivery');

    // 2. Wrong OTP attempts lock after 5 tries
    const wrongOtp = validOtp === '111111' ? '222222' : '111111';
    for (let i = 0; i < 5; i++) {
      const badTry = await app.inject({
        method: 'POST',
        url: '/api/v1/webhooks/delivery-otp/verify',
        headers: { 'x-api-key': 'sr-webhook-secret-token' },
        payload: { orderId, otpCode: wrongOtp },
      });
      expect(badTry.statusCode).toBe(401);
    }

    const lockedTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId, otpCode: validOtp },
    });
    expect(lockedTry.statusCode).toBe(409);
    expect(lockedTry.json().error.code).toBe('OTP_ATTEMPTS_EXCEEDED');

    // Issue fresh challenge after lock & test expiry
    phase6.otpChallenges[phase6.otpChallenges.length - 1]!.sentAt = new Date(
      Date.now() - 120_000
    ).toISOString();
    await app.inject({
      method: 'POST',
      url: `/api/v1/customer/orders/${orderId}/delivery-otp/resend`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: custCookie },
      payload: {},
    });
    const freshOtp = phase6.sentDeliveryOtps[1]!.otpCode;
    const latestChallenge = phase6.otpChallenges[phase6.otpChallenges.length - 1]!;
    latestChallenge.expiresAt = new Date(Date.now() - 10_000).toISOString();

    const expiredTry = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId, otpCode: freshOtp },
    });
    expect(expiredTry.statusCode).toBe(409);
    expect(expiredTry.json().error.code).toBe('OTP_EXPIRED');

    // Restore future expiry & verify cleanly by authorized courier
    latestChallenge.expiresAt = new Date(Date.now() + 600_000).toISOString();
    latestChallenge.status = 'sent';
    latestChallenge.attempts = 0;

    const verifyOk = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: {
        orderId,
        otpCode: freshOtp,
        courierActor: 'BlueDart Rider #442',
        location: 'Park Street, Kolkata',
      },
    });
    expect(verifyOk.statusCode).toBe(200);
    expect(verifyOk.json().data.verified).toBe(true);
    expect(verifyOk.json().data.orderStatus).toBe('delivered');
    expect(phase4.ordersById.get(orderId)!.deliveryOtpStatus).toBe('delivery_completed');
    expect(phase6.sentDeliveryConfirmations.length).toBe(1);

    // Consumed OTP cannot be reused; returns idempotent alreadyDelivered
    const replayOk = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/delivery-otp/verify',
      headers: { 'x-api-key': 'sr-webhook-secret-token' },
      payload: { orderId, otpCode: freshOtp },
    });
    expect(replayOk.statusCode).toBe(200);
    expect(replayOk.json().data.alreadyDelivered).toBe(true);
  });
});
