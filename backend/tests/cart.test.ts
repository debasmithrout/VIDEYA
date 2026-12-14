import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { CUSTOMER_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
import { createInMemoryAuthHarness } from './helpers/inMemoryAuthDeps.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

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

async function registerAndLoginCustomer(
  app: Awaited<ReturnType<typeof buildApp>>,
  input: { fullName: string; email: string; mobile: string; password: string }
): Promise<string> {
  await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { ...input, acceptedTerms: true },
  });
  const login = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { origin: CUSTOMER_ORIGIN },
    payload: { identifier: input.email, password: input.password },
  });
  return extractCookieValue(login.headers['set-cookie'], CUSTOMER_SESSION_COOKIE)!;
}

describe('Authenticated Shopping Cart (/api/v1/cart)', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('requires customer auth and fails closed with 503 when database is unconfigured', async () => {
    const authHarness = createInMemoryAuthHarness();
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
    });
    appsToClose.push(app);

    const noAuthCart = await app.inject({ method: 'GET', url: '/api/v1/cart' });
    expect(noAuthCart.statusCode).toBe(401);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Unconf Cart',
      email: 'unconf-cart@example.com',
      mobile: '+919811155555',
      password: 'Password@123',
    });

    const unconfGet = await app.inject({
      method: 'GET',
      url: '/api/v1/cart',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(unconfGet.statusCode).toBe(503);
    expect(unconfGet.json().error.code).toBe('DATABASE_SERVICE_UNCONFIGURED');
  });

  it('adds variants with server-side pricing & integer paise totals, prevents duplicates, updates, removes, and clears cart', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Shopper One',
      email: 'shopper1@example.com',
      mobile: '+919822211111',
      password: 'Password@123',
    });

    // Empty cart starts clean
    const emptyRes = await app.inject({
      method: 'GET',
      url: '/api/v1/cart',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(emptyRes.statusCode).toBe(200);
    expect(emptyRes.json().data).toMatchObject({
      currency: 'INR',
      items: [],
      itemCount: 0,
      subtotalInr: 0,
      subtotalPaise: 0,
    });

    // Add variant by (productId, size, colorName) -> quantity 2 * 18990 = 37980 INR
    const add1 = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        size: 'M',
        colorName: 'Midnight Navy',
        quantity: 2,
      },
    });
    expect(add1.statusCode).toBe(201);
    expect(add1.body).not.toContain('cost_price_inr');
    expect(add1.json().data).toMatchObject({
      itemCount: 2,
      lineCount: 1,
      mrpTotalInr: 45980,
      discountTotalInr: 8000,
      subtotalInr: 37980,
      subtotalPaise: 3_798_000,
    });

    // Adding same variant merges line cleanly (qty 2 + 1 = 3)
    const addDup = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-m-navy',
        quantity: 1,
      },
    });
    expect(addDup.statusCode).toBe(201);
    expect(addDup.json().data.lineCount).toBe(1);
    expect(addDup.json().data.itemCount).toBe(3);
    expect(addDup.json().data.subtotalInr).toBe(56970);

    // Add variant with price_override_inr (19990 instead of 18990)
    const addOverride = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-l-navy',
        quantity: 1,
      },
    });
    expect(addOverride.statusCode).toBe(201);
    const items = addOverride.json().data.items as Array<{
      id: string;
      variantId: string;
      sellingUnitInr: number;
      lineTotalInr: number;
    }>;
    expect(items).toHaveLength(2);
    const overrideLine = items.find((i) => i.variantId === 'var-coat-l-navy')!;
    expect(overrideLine.sellingUnitInr).toBe(19990);
    expect(addOverride.json().data.subtotalInr).toBe(56970 + 19990);

    // Update quantity on first item from 3 to 1
    const firstItemId = items.find((i) => i.variantId === 'var-coat-m-navy')!.id;
    const patchQty = await app.inject({
      method: 'PATCH',
      url: `/api/v1/cart/items/${firstItemId}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: { quantity: 1 },
    });
    expect(patchQty.statusCode).toBe(200);
    expect(patchQty.json().data.subtotalInr).toBe(18990 + 19990);

    // Remove one line item
    const delOne = await app.inject({
      method: 'DELETE',
      url: `/api/v1/cart/items/${overrideLine.id}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(delOne.statusCode).toBe(200);
    expect(delOne.json().data.lineCount).toBe(1);
    expect(delOne.json().data.subtotalInr).toBe(18990);

    // Clear entire cart
    const clearRes = await app.inject({
      method: 'DELETE',
      url: '/api/v1/cart',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
    });
    expect(clearRes.statusCode).toBe(200);
    expect(clearRes.json().data.items).toEqual([]);
    expect(clearRes.json().data.subtotalInr).toBe(0);
  });

  it('rejects price tampering, unpublished products, inactive variants, mismatched variants, invalid quantities, and stock excess', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const cookie = await registerAndLoginCustomer(app, {
      fullName: 'Guard Tester',
      email: 'guard@example.com',
      mobile: '+919822233333',
      password: 'Password@123',
    });

    // Reject client-supplied price or subtotal manipulation
    const tamperRes = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-m-navy',
        quantity: 1,
        priceInr: 1,
        subtotalInr: 1,
      },
    });
    expect(tamperRes.statusCode).toBe(400);

    // Reject draft and archived products
    const draftAdd = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-draft',
        variantId: 'var-draft-m',
        quantity: 1,
      },
    });
    expect(draftAdd.statusCode).toBe(404);

    // Reject disabled/inactive variant
    const inactiveAdd = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-xl-disabled',
        quantity: 1,
      },
    });
    expect(inactiveAdd.statusCode).toBe(422);
    expect(inactiveAdd.json().error.code).toBe('VARIANT_UNAVAILABLE');

    // Reject variant belonging to a different product
    const mismatchVariant = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-knit-s-ivory',
        quantity: 1,
      },
    });
    expect(mismatchVariant.statusCode).toBe(404);

    // Reject 0 / negative / fractional / >10 quantities
    for (const badQty of [0, -2, 1.5, 11]) {
      const qtyRes = await app.inject({
        method: 'POST',
        url: '/api/v1/cart/items',
        headers: { origin: CUSTOMER_ORIGIN },
        cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
        payload: {
          productId: 'prod-vdy-01',
          variantId: 'var-coat-m-navy',
          quantity: badQty,
        },
      });
      expect(qtyRes.statusCode).toBe(400);
    }

    // Reject stock shortage (var-coat-l-navy only has stockQty = 2)
    const stockShortage = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-01',
        variantId: 'var-coat-l-navy',
        quantity: 3,
      },
    });
    expect(stockShortage.statusCode).toBe(409);
    expect(stockShortage.json().error.code).toBe('INSUFFICIENT_STOCK');
    expect(stockShortage.json().error.details).toEqual({ availableQty: 2, requestedQty: 3 });

    // Reject out-of-stock variant (stockQty = 0)
    const oosRes = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookie },
      payload: {
        productId: 'prod-vdy-02',
        variantId: 'var-knit-m-oos',
        quantity: 1,
      },
    });
    expect(oosRes.statusCode).toBe(409);
    expect(oosRes.json().error.code).toBe('INSUFFICIENT_STOCK');
  });

  it('recalculates totals when product prices change and flags post-add stock drops or unpublishing, while isolating carts across customers', async () => {
    const authHarness = createInMemoryAuthHarness();
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      authDependencies: authHarness.deps,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const cookieA = await registerAndLoginCustomer(app, {
      fullName: 'Customer A',
      email: 'cartA@example.com',
      mobile: '+919833300001',
      password: 'Password@123',
    });
    const cookieB = await registerAndLoginCustomer(app, {
      fullName: 'Customer B',
      email: 'cartB@example.com',
      mobile: '+919833300002',
      password: 'Password@123',
    });

    // Customer A adds 2 coats and 3 knits
    await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
      payload: { productId: 'prod-vdy-01', variantId: 'var-coat-m-navy', quantity: 2 },
    });
    const addKnit = await app.inject({
      method: 'POST',
      url: '/api/v1/cart/items',
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
      payload: { productId: 'prod-vdy-02', variantId: 'var-knit-s-ivory', quantity: 3 },
    });
    const lineItemIdA = addKnit.json().data.items[0].id as string;

    // Customer B has completely isolated cart and cannot read/modify/delete A's line items
    const cartB = await app.inject({
      method: 'GET',
      url: '/api/v1/cart',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
    });
    expect(cartB.json().data.items).toEqual([]);

    const crossPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/cart/items/${lineItemIdA}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
      payload: { quantity: 1 },
    });
    expect(crossPatch.statusCode).toBe(404);

    const crossDel = await app.inject({
      method: 'DELETE',
      url: `/api/v1/cart/items/${lineItemIdA}`,
      headers: { origin: CUSTOMER_ORIGIN },
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieB },
    });
    expect(crossDel.statusCode).toBe(404);

    // Mutate catalog backend prices & stock after Customer A added items:
    // 1. Reduce prod-vdy-02 price from 8990 to 7500 INR (still stock 12 >= 3)
    // 2. Drop prod-vdy-01 stock to 1 (insufficient for Customer A's qty 2!)
    const coat = p3Harness.productsById.get('prod-vdy-01')!;
    coat.variants.find((v) => v.id === 'var-coat-m-navy')!.stockQty = 1;
    const knit = p3Harness.productsById.get('prod-vdy-02')!;
    knit.priceInr = 7500;

    const refreshed = await app.inject({
      method: 'GET',
      url: '/api/v1/cart',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
    });
    expect(refreshed.statusCode).toBe(200);
    const data = refreshed.json().data;
    expect(data.hasAvailabilityIssues).toBe(true);
    expect(data.unavailableLineCount).toBe(1);
    // Only purchasable knit line counts in subtotal: 3 * 7500 = 22500
    expect(data.subtotalInr).toBe(22500);
    expect(data.subtotalPaise).toBe(2_250_000);
    const coatLine = data.items.find((i: { productId: string }) => i.productId === 'prod-vdy-01');
    expect(coatLine.purchasable).toBe(false);
    expect(coatLine.availabilityStatus).toBe('insufficient_stock');
    expect(coatLine.availableQty).toBe(1);

    // Unpublish prod-vdy-02 -> now both lines are flagged unpurchasable & subtotal = 0
    knit.status = 'draft';
    const afterUnpublish = await app.inject({
      method: 'GET',
      url: '/api/v1/cart',
      cookies: { [CUSTOMER_SESSION_COOKIE]: cookieA },
    });
    expect(afterUnpublish.json().data.unavailableLineCount).toBe(2);
    expect(afterUnpublish.json().data.subtotalInr).toBe(0);
  });
});
