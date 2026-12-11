import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { ADMIN_SESSION_COOKIE } from '../src/modules/auth/cookies.js';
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
    expect(loginRes.statusCode).toBe(200);
    cookies[s.role] = extractCookie(loginRes.headers, ADMIN_SESSION_COOKIE);
  }

  return { app, auth, phase3, phase4, phase5, cookies };
}

describe('Phase 5: Admin Dashboard, Catalog, Categories, Variants & Media RBAC', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      await appsToClose.pop()?.close();
    }
  });

  it('rejects unauthenticated access and slices dashboard financial breakdown strictly to OWNER', async () => {
    const { app, cookies } = await setupSuite();
    appsToClose.push(app);

    const noAuth = await app.inject({ method: 'GET', url: '/api/v1/admin/dashboard/summary' });
    expect(noAuth.statusCode).toBe(401);

    const mgrRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard/summary?preset=30d',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
    });
    expect(mgrRes.statusCode).toBe(200);
    const mgrData = mgrRes.json().data;
    expect(mgrData.kpis.totalOrders).toBeTypeOf('number');
    expect(mgrData.financialBreakdown.restricted).toBe(true);
    expect(mgrData.financialBreakdown.productCostInr).toBeNull();
    expect(mgrData.financialBreakdown.estimatedGrossProfitInr).toBeNull();

    // INVENTORY_STAFF has dashboard:view & inventory:read, not orders:read
    const invRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard/summary?preset=today',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.INVENTORY_STAFF! },
    });
    expect(invRes.statusCode).toBe(200);
    expect(invRes.json().data.kpis.totalOrders).toBeNull();
    expect(invRes.json().data.kpis.activeProducts).toBeTypeOf('number');
    expect(invRes.json().data.financialBreakdown.restricted).toBe(true);

    const ownerRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/dashboard/summary?preset=30d',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(ownerRes.statusCode).toBe(200);
    expect(ownerRes.json().data.financialBreakdown.restricted).toBe(false);
  });

  it('strictly hides costPriceInr from non-OWNER staff and enforces pricing, publish lifecycle, variant & category safety', async () => {
    const { app, cookies } = await setupSuite();
    appsToClose.push(app);

    // MANAGER cannot read costPriceInr or supply costPriceInr on product creation
    const mgrList = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/products',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
    });
    expect(mgrList.statusCode).toBe(200);
    expect(mgrList.json().data.items.length).toBeGreaterThan(0);
    expect('costPriceInr' in mgrList.json().data.items[0]).toBe(false);

    const mgrCostWriteAttempt = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/products',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {
        skuPrefix: 'VDY-MGR-TRY',
        name: 'Blocked Cost Coat',
        description: 'Should fail on costPriceInr write',
        category: 'outerwear',
        regularPriceInr: 18000,
        costPriceInr: 6000,
        variants: [{ sku: 'VDY-MGR-TRY-M', size: 'M', colorName: 'Black', colorHex: '#111111' }],
      },
    });
    expect(mgrCostWriteAttempt.statusCode).toBe(403);
    expect(mgrCostWriteAttempt.json().error.code).toBe('FORBIDDEN_COST_FIELD');

    // OWNER creates product with valid costPriceInr and invalid salePrice >= regularPrice rejected
    const badPrice = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/products',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        skuPrefix: 'VDY-BAD-PRC',
        name: 'Invalid Sale Price',
        description: 'Test',
        category: 'outerwear',
        regularPriceInr: 10000,
        salePriceInr: 10000,
        costPriceInr: 4000,
        variants: [{ sku: 'VDY-BAD-M', size: 'M', colorName: 'Black', colorHex: '#111111' }],
      },
    });
    expect(badPrice.statusCode).toBe(400);

    // Create draft without frontImage -> publish must fail until primary media exists
    const createDraft = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/products',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {
        skuPrefix: 'VDY-ALP-01',
        name: 'Alpine Merino Trench',
        description: 'Structured trench coat',
        category: 'outerwear',
        regularPriceInr: 22000,
        salePriceInr: 18500,
        costPriceInr: 8200,
        variants: [{ sku: 'VDY-ALP-01-L', size: 'L', colorName: 'Obsidian', colorHex: '#151515' }],
      },
    });
    expect(createDraft.statusCode).toBe(201);
    const createdProduct = createDraft.json().data.product;
    expect(createdProduct.costPriceInr).toBe(8200);
    const variantId = createdProduct.variants[0].id;

    const failPublish = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/products/${createdProduct.id}/publish`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: {},
    });
    expect(failPublish.statusCode).toBe(400);

    // Add primary image & upload signature, then publish cleanly
    const sigRes = await app.inject({
      method: 'POST',
      url: '/api/v1/admin/media/upload-signature',
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: { folder: 'products', publicIdPrefix: 'alpine-trench', resourceType: 'image' },
    });
    expect(sigRes.statusCode).toBe(200);
    expect(sigRes.json().data.upload.signature).toBeTypeOf('string');

    const imgAdd = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/products/${createdProduct.id}/images`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.CONTENT_STAFF! },
      payload: {
        publicId: 'videya/products/alpine-front',
        url: 'https://res.cloudinary.com/videya/image/upload/alpine-front.jpg',
        isPrimary: true,
        variantType: 'front',
      },
    });
    expect(imgAdd.statusCode).toBe(201);

    const publishRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/products/${createdProduct.id}/publish`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {},
    });
    expect(publishRes.statusCode).toBe(200);
    expect(publishRes.json().data.product.status).toBe('published');
    // MANAGER still must never receive costPriceInr after publish
    expect('costPriceInr' in publishRes.json().data.product).toBe(false);

    // Variant endpoint rejects direct stockQty mutation
    const directStockTamper = await app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/variants/${variantId}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
      payload: { stockQty: 999 },
    });
    expect(directStockTamper.statusCode).toBe(400);

    // Duplicate resets variant stock strictly to 0 and status to draft
    const dupRes = await app.inject({
      method: 'POST',
      url: `/api/v1/admin/products/${createdProduct.id}/duplicate`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
      payload: {},
    });
    expect(dupRes.statusCode).toBe(201);
    expect(dupRes.json().data.product.status).toBe('draft');
    expect(dupRes.json().data.product.variants[0].stockQty).toBe(0);

    // Category deletion rejects when referenced by products (no orphans)
    const catsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/admin/categories',
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.MANAGER! },
    });
    const outerwearCat = catsRes.json().data.items.find((c: { slug: string }) => c.slug === 'outerwear');
    const delCat = await app.inject({
      method: 'DELETE',
      url: `/api/v1/admin/categories/${outerwearCat.id}`,
      headers: { origin: ADMIN_ORIGIN },
      cookies: { [ADMIN_SESSION_COOKIE]: cookies.OWNER! },
    });
    expect(delCat.statusCode).toBe(409);
    expect(delCat.json().error.code).toBe('CATEGORY_HAS_PRODUCTS');
  });
});
