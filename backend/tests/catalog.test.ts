import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

describe('Public Product Catalog, Categories & Variants (/api/v1/products, /api/v1/categories)', () => {
  const appsToClose: Array<Awaited<ReturnType<typeof buildApp>>> = [];

  afterEach(async () => {
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) await app.close();
    }
  });

  it('fails closed with 503 DATABASE_SERVICE_UNCONFIGURED when Supabase is not configured', async () => {
    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({ env, logger: false, enableOpenApi: false });
    appsToClose.push(app);

    const res = await app.inject({ method: 'GET', url: '/api/v1/products' });
    expect(res.statusCode).toBe(503);
    expect(res.json().error.code).toBe('DATABASE_SERVICE_UNCONFIGURED');
  });

  it('returns only published products, never leaks cost_price_inr or confidential fields, and hides inactive variants', async () => {
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    const listRes = await app.inject({ method: 'GET', url: '/api/v1/products' });
    expect(listRes.statusCode).toBe(200);
    const body = listRes.json();

    expect(body.success).toBe(true);
    expect(body.meta).toEqual({
      page: 1,
      limit: 12,
      total: 2,
      total_pages: 1,
    });

    const ids = body.data.items.map((p: { id: string }) => p.id);
    expect(ids).toEqual(['prod-vdy-01', 'prod-vdy-02']);
    expect(ids).not.toContain('prod-vdy-draft');
    expect(ids).not.toContain('prod-vdy-archived');

    // Never leak cost_price_inr, costPriceInr, or supplierNotes anywhere in JSON
    const serialized = listRes.body;
    expect(serialized).not.toContain('cost_price_inr');
    expect(serialized).not.toContain('costPriceInr');
    expect(serialized).not.toContain('supplierNotes');
    expect(serialized).not.toContain('Confidential internal margin');

    // Inactive XL variant on prod-vdy-01 must not appear publicly
    const coat = body.data.items[0];
    expect(coat.variants.map((v: { id: string }) => v.id)).toEqual([
      'var-coat-m-navy',
      'var-coat-l-navy',
    ]);
    expect(coat.available_sizes).toEqual(['M', 'L']);
    expect(coat.available_sizes).not.toContain('XL');
  });

  it('supports search, category/size/price filters, safe sorting, pagination, and rejects invalid query inputs', async () => {
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    // Search + price ascending sort + pagination limit 1
    const sortedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/products?sort=price_asc&page=1&limit=1',
    });
    expect(sortedRes.statusCode).toBe(200);
    expect(sortedRes.json().data.items).toHaveLength(1);
    expect(sortedRes.json().data.items[0].id).toBe('prod-vdy-02');
    expect(sortedRes.json().meta).toEqual({
      page: 1,
      limit: 1,
      total: 2,
      total_pages: 2,
    });

    // Filter by category and search term
    const searchRes = await app.inject({
      method: 'GET',
      url: '/api/v1/products?category=outerwear&q=Merino',
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().data.items).toHaveLength(1);
    expect(searchRes.json().data.items[0].slug).toBe('merino-double-breasted-coat');

    // Reject arbitrary DB sort field injection
    const badSort = await app.inject({
      method: 'GET',
      url: '/api/v1/products?sort=cost_price_inr',
    });
    expect(badSort.statusCode).toBe(400);
    expect(badSort.json().error.code).toBe('VALIDATION_ERROR');

    // Reject inverted min_price > max_price
    const badRange = await app.inject({
      method: 'GET',
      url: '/api/v1/products?min_price=20000&max_price=5000',
    });
    expect(badRange.statusCode).toBe(400);

    // Reject invalid category filter
    const badCategory = await app.inject({
      method: 'GET',
      url: '/api/v1/products?category=invalid_cat',
    });
    expect(badCategory.statusCode).toBe(400);

    // Categories endpoints reflect only published counts
    for (const catUrl of ['/api/v1/categories', '/api/v1/products/categories']) {
      const catRes = await app.inject({ method: 'GET', url: catUrl });
      expect(catRes.statusCode).toBe(200);
      const cats = catRes.json().data as Array<{ value: string; count: number }>;
      expect(cats.find((c) => c.value === 'outerwear')?.count).toBe(1);
      expect(cats.find((c) => c.value === 'knitwear')?.count).toBe(1);
      // Draft & archived tailoring must not appear
      expect(cats.find((c) => c.value === 'tailoring')?.count).toBe(0);
    }
  });

  it('retrieves product details by slug/id and validates variant ownership and availability', async () => {
    const p3Harness = createInMemoryPhase3Harness();
    p3Harness.seedDefaultCatalog();

    const env = parseEnv({ NODE_ENV: 'test' });
    const app = await buildApp({
      env,
      logger: false,
      enableOpenApi: false,
      phase3Dependencies: p3Harness.deps,
    });
    appsToClose.push(app);

    // Published product accessible by slug without authentication
    const bySlug = await app.inject({
      method: 'GET',
      url: '/api/v1/products/merino-double-breasted-coat',
    });
    expect(bySlug.statusCode).toBe(200);
    expect(bySlug.json().data.id).toBe('prod-vdy-01');
    expect(bySlug.body).not.toContain('cost_price_inr');

    // Draft and archived products return 404 NOT_FOUND
    const draftRes = await app.inject({
      method: 'GET',
      url: '/api/v1/products/unreleased-prototype-parka',
    });
    expect(draftRes.statusCode).toBe(404);

    const archivedVariants = await app.inject({
      method: 'GET',
      url: '/api/v1/products/prod-vdy-archived/variants',
    });
    expect(archivedVariants.statusCode).toBe(404);

    // Valid active variant with price_override_inr reflects effective_price_inr
    const validVariant = await app.inject({
      method: 'GET',
      url: '/api/v1/products/merino-double-breasted-coat/variants/var-coat-l-navy',
    });
    expect(validVariant.statusCode).toBe(200);
    expect(validVariant.json().data).toMatchObject({
      id: 'var-coat-l-navy',
      size: 'L',
      price_override_inr: 19990,
      effective_price_inr: 19990,
      purchasable: true,
    });

    // Zero-stock active variant reports purchasable: false cleanly
    const oosVariant = await app.inject({
      method: 'GET',
      url: '/api/v1/products/cashmere-ribbed-turtleneck/variants/var-knit-m-oos',
    });
    expect(oosVariant.statusCode).toBe(200);
    expect(oosVariant.json().data.purchasable).toBe(false);
    expect(oosVariant.json().data.stock_qty).toBe(0);

    // Disabled variant returns 404
    const disabledVariant = await app.inject({
      method: 'GET',
      url: '/api/v1/products/prod-vdy-01/variants/var-coat-xl-disabled',
    });
    expect(disabledVariant.statusCode).toBe(404);

    // Cross-product variant mismatch (variant belongs to prod-vdy-02, not prod-vdy-01) returns 404
    const crossVariant = await app.inject({
      method: 'GET',
      url: '/api/v1/products/prod-vdy-01/variants/var-knit-s-ivory',
    });
    expect(crossVariant.statusCode).toBe(404);
  });
});
