import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';
import { createInMemoryPhase4Harness } from './helpers/inMemoryPhase4Deps.js';

const CUSTOMER_ORIGIN = 'http://localhost:5173';

function extractCookieValue(
  setCookieHeader: string | string[] | undefined,
  cookieName: string
): string | null {
  const list = Array.isArray(setCookieHeader)
    ? setCookieHeader
    : setCookieHeader
      ? [setCookieHeader]
      : [];
  for (const item of list) {
    if (item.startsWith(`${cookieName}=`)) {
      return item.slice(cookieName.length + 1).split(';')[0] ?? null;
    }
  }
  return null;
}

function buildPhase4TestEnv() {
  return parseEnv({
    NODE_ENV: 'test',
    CASHFREE_APP_ID: 'cf_test_app_12345',
    CASHFREE_SECRET_KEY: 'cf_test_secret_key_for_hmac_verification_only',
    CASHFREE_ENV: 'TEST',
  });
}

async function registerLoginAndSaveAddress(
  app: Awaited<ReturnType<typeof buildApp>>,
  input: { fullName: string; email: string; mobile: string; state: string; pinCode: string }
): Promise<{ cookie: string; addressId: string }> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: {
      fullName: input.fullName,
      email: input.email,
      mobile: input.mobile,
      password: 'Password@123',
      acceptedTerms: true,
    },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: input.email, password: 'Password@123' },
  });
  const cookie = extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;

  const addrRes = await app.inject({
    method: 'POST',
    url: '/api/v1/customer/addresses',
    headers: { origin: CUSTOMER_ORIGIN },
    cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    payload: {
      fullName: input.fullName,
      mobileNumber: input.mobile,
      houseFlatNumber: '42-B Atelier Lane',
      streetArea: 'Fashion District',
      city: input.state === 'Maharashtra' ? 'Mumbai' : 'Bengaluru',
      state: input.state,
      pinCode: input.pinCode,
      country: 'India',
      addressType: 'Home',
      isDefault: true,
    },
  });
  expect(addrRes.statusCode).toBe(201);
  return { cookie, addressId: addrRes.json().data.id as string };
}

describe('Checkout Validation, Authoritative Pricing, GST Quotes & Safeguards', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('computes authoritative intra-state CGST+SGST and inter-state IGST quotes with coupon allocation and never trusts client prices', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const mhUser = await registerLoginAndSaveAddress(app, {
      fullName: 'Mumbai Buyer',
      email: 'mumbai@example.com',
      mobile: '+919820011111',
      state: 'Maharashtra',
      pinCode: '400001',
    });

    const kaUser = await registerLoginAndSaveAddress(app, {
      fullName: 'Bengaluru Buyer',
      email: 'bengaluru@example.com',
      mobile: '+919845022222',
      state: 'Karnataka',
      pinCode: '560038',
    });

    // 1. Validate cart lines endpoint recalculates prices & stock on server
    const cartValRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/cart/validate',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        items: [
          { productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 },
          { productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 },
        ],
      },
    });
    expect(cartValRes.statusCode).toBe(200);
    const valLines = cartValRes.json().data.lines;
    expect(valLines[0].sellingUnitInr).toBe(18990);
    expect(valLines[0].hsnCode).toBe('620111');
    expect(valLines[1].sellingUnitInr).toBe(8990);
    expect(valLines[1].hsnCode).toBe('611020');

    // 2. Intra-state Maharashtra quote with ATELIER10 coupon (10% capped at 3000 -> INR 2798 off 27980 -> 25182 + 49 packaging = 25231)
    const mhQuoteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: mhUser.cookie },
      payload: {
        addressId: mhUser.addressId,
        couponCode: 'ATELIER10',
        items: [
          { productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 },
          { productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 },
        ],
      },
    });
    expect(mhQuoteRes.statusCode).toBe(200);
    const mhQuote = mhQuoteRes.json().data;
    expect(mhQuote.taxMode).toBe('intra_state_cgst_sgst');
    expect(mhQuote.shippingConfigurationAvailable).toBe(true);
    expect(mhQuote.taxConfigurationAvailable).toBe(true);
    expect(mhQuote.couponDiscountInr).toBe(2798);
    expect(mhQuote.subtotalAfterDiscountsInr).toBe(25182);
    expect(mhQuote.deliveryFeeInr).toBe(0); // >= INR 15,000 free shipping
    expect(mhQuote.packagingFeeInr).toBe(49);
    expect(mhQuote.cgstInr).toBeGreaterThan(0);
    expect(mhQuote.sgstInr).toBeGreaterThan(0);
    expect(mhQuote.igstInr).toBe(0);
    expect(mhQuote.finalPayableInr).toBe(25231);

    // 3. Inter-state Karnataka quote calculates IGST only
    const kaQuoteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: kaUser.cookie },
      payload: {
        addressId: kaUser.addressId,
        couponCode: null,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    expect(kaQuoteRes.statusCode).toBe(200);
    const kaQuote = kaQuoteRes.json().data;
    expect(kaQuote.taxMode).toBe('inter_state_igst');
    expect(kaQuote.cgstInr).toBe(0);
    expect(kaQuote.sgstInr).toBe(0);
    expect(kaQuote.igstInr).toBe(428); // 5% inclusive inside INR 8,990 = 428
    expect(kaQuote.deliveryFeeInr).toBe(199); // < 15,000 shipping fee 199
    expect(kaQuote.packagingFeeInr).toBe(49);
    expect(kaQuote.finalPayableInr).toBe(8990 + 199 + 49);

    // 4. Null address returns graceful unavailable quote without guessing GST
    const noAddrQuote = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: kaUser.cookie },
      payload: {
        addressId: null,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    expect(noAddrQuote.statusCode).toBe(200);
    expect(noAddrQuote.json().data.taxMode).toBe('unavailable');
    expect(noAddrQuote.json().data.finalPayableInr).toBeNull();
  });

  it('rejects unauthenticated requests, cross-customer addresses, unpublished products, inactive variants, insufficient stock, and price changes', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();
    const p4Harness = createInMemoryPhase4Harness(env, p3Harness);
    p4Harness.seedDefaultTaxAndCoupons();

    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
      phase4Dependencies: p4Harness.deps,
    });
    appsToClose.push(app);

    const noAuthQuote = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      payload: {
        addressId: 'any',
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(noAuthQuote.statusCode).toBe(401);

    const userA = await registerLoginAndSaveAddress(app, {
      fullName: 'User A',
      email: 'userA@example.com',
      mobile: '+919820033333',
      state: 'Maharashtra',
      pinCode: '400001',
    });
    const userB = await registerLoginAndSaveAddress(app, {
      fullName: 'User B',
      email: 'userB@example.com',
      mobile: '+919820044444',
      state: 'Maharashtra',
      pinCode: '400002',
    });

    // User B cannot check out using User A's saved address ID
    const crossAddressOrder = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_cross_addr_123456',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userB.cookie },
      payload: {
        addressId: userA.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(crossAddressOrder.statusCode).toBe(404);

    // Unpublished draft product blocked
    const draftOrder = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_draft_prod_123456',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {
        addressId: userA.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-draft', size: 'M', colorName: 'Obsidian', quantity: 1 }],
      },
    });
    expect(draftOrder.statusCode).toBe(404);

    // Inactive variant blocked
    const inactiveOrder = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_inactive_var_1234',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {
        addressId: userA.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'XL', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(inactiveOrder.statusCode).toBe(422);
    expect(inactiveOrder.json().error.code).toBe('VARIANT_UNAVAILABLE');

    // Insufficient stock blocked (var-coat-l-navy has stockQty = 2)
    const lowStockOrder = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_low_stock_1234567',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {
        addressId: userA.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'L', colorName: 'Midnight Navy', quantity: 3 }],
      },
    });
    expect(lowStockOrder.statusCode).toBe(409);
    expect(lowStockOrder.json().error.code).toBe('INSUFFICIENT_STOCK');

    // Live price update reflects immediately on quote even if client previously saw older price
    p3Harness.productsById.get('prod-vdy-02')!.priceInr = 9500;
    const repricedQuote = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: userA.cookie },
      payload: {
        addressId: userA.addressId,
        items: [{ productId: 'prod-vdy-02', size: 'S', colorName: 'Ivory', quantity: 1 }],
      },
    });
    expect(repricedQuote.json().data.subtotalAfterDiscountsInr).toBe(9500);
  });

  it('fails closed when shipping or tax dependencies are unconfigured', async () => {
    const env = buildPhase4TestEnv();
    const authHarness = createInMemoryAuthHarness({ defaultMobileVerified: true });
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    // No phase4Dependencies overrides -> taxRepo, shippingProvider, orderRepo are unconfigured
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const user = await registerLoginAndSaveAddress(app, {
      fullName: 'Fail Closed User',
      email: 'failclosed@example.com',
      mobile: '+919820055555',
      state: 'Maharashtra',
      pinCode: '400001',
    });

    const quoteRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/quote',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: {
        addressId: user.addressId,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(quoteRes.statusCode).toBe(200);
    expect(quoteRes.json().data.shippingConfigurationAvailable).toBe(false);
    expect(quoteRes.json().data.taxConfigurationAvailable).toBe(false);
    expect(quoteRes.json().data.finalPayableInr).toBeNull();

    const submitRes = await app.inject({
      method: 'POST',
      url: '/api/v1/checkout/orders',
      headers: {
        origin: CUSTOMER_ORIGIN,
        'idempotency-key': 'chk_fail_closed_1234',
      },
      cookies: { [CUSTOMER_SESSION_COOKIE]: user.cookie },
      payload: {
        addressId: user.addressId,
        paymentMethod: 'cashfree_online',
        acceptedTerms: true,
        items: [{ productId: 'prod-vdy-01', size: 'M', colorName: 'Midnight Navy', quantity: 1 }],
      },
    });
    expect(submitRes.statusCode).toBe(503);
    expect(submitRes.json().error.code).toBe('DATABASE_SERVICE_UNCONFIGURED');
  });
});
