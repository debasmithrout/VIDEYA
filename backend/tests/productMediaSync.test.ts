import { describe, expect, it } from 'vitest';
import { SupabaseAdminCatalogRepository } from '../src/modules/admin-catalog/supabaseRepository.js';
import { SupabaseCatalogRepository } from '../src/modules/catalog/supabaseRepository.js';

interface MemRow extends Record<string, unknown> {
  id: string;
}

/** Minimal stateful in-memory Supabase query builder for behavioral media sync tests. */
function createInMemorySupabase() {
  const tables: Record<string, MemRow[]> = {
    products: [],
    product_images: [],
    product_variants: [],
  };

  function makeBuilder(tableName: string) {
    let op: 'select' | 'insert' | 'update' | 'delete' = 'select';
    let payload: unknown = null;
    const filters: Array<(row: MemRow) => boolean> = [];
    const orders: Array<{ col: string; asc: boolean }> = [];

    const applyFilters = () =>
      (tables[tableName] ?? []).filter((r) => filters.every((fn) => fn(r)));

    const applyOrders = (rows: MemRow[]) => {
      if (orders.length === 0) return rows;
      return [...rows].sort((a, b) => {
        for (const o of orders) {
          const av = a[o.col];
          const bv = b[o.col];
          if (av === bv) continue;
          if (typeof av === 'boolean' && typeof bv === 'boolean') {
            return o.asc ? Number(av) - Number(bv) : Number(bv) - Number(av);
          }
          if (typeof av === 'number' && typeof bv === 'number') {
            return o.asc ? av - bv : bv - av;
          }
          return o.asc
            ? String(av ?? '').localeCompare(String(bv ?? ''))
            : String(bv ?? '').localeCompare(String(av ?? ''));
        }
        return 0;
      });
    };

    const exec = async () => {
      const store = tables[tableName] ?? (tables[tableName] = []);
      if (op === 'insert') {
        const items = (Array.isArray(payload) ? payload : [payload]).map((x) => ({
          ...(x as MemRow),
        }));
        store.push(...items);
        return { data: items, error: null };
      }
      if (op === 'update') {
        const matched = applyFilters();
        const updated = matched.map((r) => Object.assign(r, payload as Record<string, unknown>));
        return { data: updated, error: null };
      }
      if (op === 'delete') {
        const matched = applyFilters();
        const ids = new Set(matched.map((m) => m.id));
        tables[tableName] = store.filter((r) => !ids.has(r.id));
        return { data: matched, error: null };
      }
      return { data: applyOrders(applyFilters()), error: null };
    };

    const builder: Record<string, unknown> = {
      select: () => builder,
      insert: (data: unknown) => {
        op = 'insert';
        payload = data;
        return builder;
      },
      update: (data: unknown) => {
        op = 'update';
        payload = data;
        return builder;
      },
      delete: () => {
        op = 'delete';
        return builder;
      },
      eq: (col: string, val: unknown) => {
        filters.push((r) => r[col] === val);
        return builder;
      },
      in: (col: string, vals: unknown[]) => {
        filters.push((r) => vals.includes(r[col]));
        return builder;
      },
      order: (col: string, opts?: { ascending?: boolean }) => {
        orders.push({ col, asc: opts?.ascending !== false });
        return builder;
      },
      returns: () => builder,
      single: async () => {
        const res = await exec();
        return { data: res.data[0] ?? null, error: res.error };
      },
      maybeSingle: async () => {
        const res = await exec();
        return { data: res.data[0] ?? null, error: res.error };
      },
      then: (
        onFulfilled: (v: { data: MemRow[]; error: null }) => unknown,
        onRejected?: (e: unknown) => unknown
      ) => exec().then(onFulfilled, onRejected),
    };
    return builder;
  }

  return {
    tables,
    client: { from: (tableName: string) => makeBuilder(tableName) } as never,
  };
}

describe('Behavioral Product Media Persistence & Storefront Resolution', () => {
  it('createProduct persists synchronized product_images; updateProduct swaps front/back with zero duplicates', async () => {
    const { tables, client } = createInMemorySupabase();
    const repo = new SupabaseAdminCatalogRepository(client);

    const created = await repo.createProduct({
      skuPrefix: 'MED-TEST',
      name: 'Media Sync Test Jacket',
      description: 'Test jacket',
      brand: 'VIDEYA',
      category: 'outerwear',
      collection: '',
      regularPriceInr: 4999,
      status: 'published',
      media: {
        frontImage: 'http://localhost:5173/images/front-a.jpg',
        backImage: 'http://localhost:5173/images/back-b.jpg',
        gallery: [],
      },
      specs: { fabric: 'Wool' },
      variants: [],
    });

    // Verify createProduct wrote canonical product_images rows
    expect(tables.product_images).toHaveLength(2);
    expect(tables.product_images[0]).toMatchObject({
      product_id: created.id,
      url: 'http://localhost:5173/images/front-a.jpg',
      variant_type: 'front',
      is_primary: true,
      sort_order: 0,
    });
    expect(tables.product_images[1]).toMatchObject({
      product_id: created.id,
      url: 'http://localhost:5173/images/back-b.jpg',
      variant_type: 'back',
      is_primary: false,
      sort_order: 1,
    });

    // Now swap front and back via updateProduct
    const swapped = await repo.updateProduct(created.id, {
      media: {
        frontImage: 'http://localhost:5173/images/back-b.jpg',
        backImage: 'http://localhost:5173/images/front-a.jpg',
        gallery: [],
      },
    });

    expect(swapped?.media.frontImage).toBe('http://localhost:5173/images/back-b.jpg');
    expect(swapped?.media.backImage).toBe('http://localhost:5173/images/front-a.jpg');
    expect(tables.product_images).toHaveLength(2); // zero duplicates!
    expect(tables.product_images[0]).toMatchObject({
      url: 'http://localhost:5173/images/back-b.jpg',
      variant_type: 'front',
      is_primary: true,
      sort_order: 0,
    });
    expect(tables.product_images[1]).toMatchObject({
      url: 'http://localhost:5173/images/front-a.jpg',
      variant_type: 'back',
      is_primary: false,
      sort_order: 1,
    });

    // Verify Customer catalog repository exposes persisted URLs ordered primary-first
    const catalogRepo = new SupabaseCatalogRepository(client);
    const published = await catalogRepo.listPublishedProducts();
    expect(published).toHaveLength(1);
    expect(published[0]?.images).toHaveLength(2);
    expect(published[0]?.images[0]?.url).toBe('http://localhost:5173/images/back-b.jpg');
    expect(published[0]?.images[0]?.is_primary).toBe(true);
    expect(published[0]?.images[1]?.url).toBe('http://localhost:5173/images/front-a.jpg');
    expect(published[0]?.images[1]?.is_primary).toBe(false);
  });

  it('addImage and removeImage keep products.media strictly synchronized with product_images', async () => {
    const { tables, client } = createInMemorySupabase();
    const repo = new SupabaseAdminCatalogRepository(client);

    const created = await repo.createProduct({
      skuPrefix: 'MED-SYNC',
      name: 'Media Add/Remove Test',
      description: 'Test',
      brand: 'VIDEYA',
      category: 'outerwear',
      collection: '',
      regularPriceInr: 2999,
      status: 'draft',
      media: { frontImage: '', backImage: '', gallery: [] },
      specs: { fabric: 'Cotton' },
      variants: [],
    });

    const first = await repo.addImage({
      productId: created.id,
      publicId: 'pub-front',
      url: 'http://localhost:5173/images/img1.jpg',
      alt: 'Front 1',
      isPrimary: true,
      sortOrder: 0,
      variantType: 'front',
    });

    expect((tables.products[0]?.media as Record<string, unknown>).frontImage).toBe(
      'http://localhost:5173/images/img1.jpg'
    );

    await repo.addImage({
      productId: created.id,
      publicId: 'pub-back',
      url: 'http://localhost:5173/images/img2.jpg',
      alt: 'Back 2',
      isPrimary: false,
      sortOrder: 1,
      variantType: 'back',
    });

    expect((tables.products[0]?.media as Record<string, unknown>).backImage).toBe(
      'http://localhost:5173/images/img2.jpg'
    );

    await repo.removeImage(created.id, first.id);
    // After removing primary img1, img2 becomes frontImage cleanly
    expect((tables.products[0]?.media as Record<string, unknown>).frontImage).toBe(
      'http://localhost:5173/images/img2.jpg'
    );
  });

  it('uses atomic RPCs when available and propagates failure without leaving partial state', async () => {
    const rpcCalls: Array<{ fn: string; args: Record<string, unknown> }> = [];
    const client = {
      rpc: async (fn: string, args: Record<string, unknown>) => {
        rpcCalls.push({ fn, args });
        if (fn === 'admin_add_product_image_atomic' && Number(args.p_sort_order) < 0) {
          return { data: null, error: { code: '22023', message: 'invalid_sort_order' } };
        }
        if (fn === 'admin_set_primary_product_image_atomic' && args.p_image_id === 'missing') {
          return { data: null, error: { code: 'P0002', message: 'product_image_not_found' } };
        }
        return { data: null, error: { code: '23505', message: 'simulated_insert_failure' } };
      },
      from: () => {
        throw new Error('Must not execute non-atomic direct table writes when atomic RPC is available');
      },
    } as never;

    const repo = new SupabaseAdminCatalogRepository(client);

    await expect(
      repo.addImage({
        productId: 'prod-1',
        publicId: 'pub-bad',
        url: 'http://localhost:5173/images/bad.jpg',
        alt: 'Bad',
        isPrimary: true,
        sortOrder: -5,
        variantType: 'front',
      })
    ).rejects.toMatchObject({ statusCode: 400 });

    await expect(repo.setPrimaryImage('prod-1', 'missing')).rejects.toMatchObject({
      statusCode: 404,
    });

    expect(rpcCalls.map((c) => c.fn)).toEqual([
      'admin_add_product_image_atomic',
      'admin_set_primary_product_image_atomic',
    ]);
  });
});
