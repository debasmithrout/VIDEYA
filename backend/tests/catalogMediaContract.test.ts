import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { sanitizePublicMediaUrl } from '../src/modules/catalog/service.js';
import type { CatalogProductRecord } from '../src/modules/catalog/types.js';
import { SupabaseCatalogRepository } from '../src/modules/catalog/supabaseRepository.js';
import { createInMemoryPhase3Harness } from './helpers/inMemoryPhase3Deps.js';

function makeProduct(overrides: Partial<CatalogProductRecord> = {}): CatalogProductRecord {
  return {
    id: 'prod-media-1',
    slug: 'atelier-wool-coat',
    skuPrefix: 'AWC',
    title: 'Atelier Wool Coat',
    subtitle: 'Double-faced wool',
    fabricSpec: '100% Virgin Wool',
    category: 'outerwear',
    collectionTags: ['winterwear', 'all'],
    priceInr: 12999,
    compareAtPriceInr: 14999,
    isNewDrop: true,
    isFeaturedDeal: false,
    status: 'published',
    createdAt: '2026-12-01T00:00:00.000Z',
    images: [
      {
        id: 'img-primary',
        public_id: 'videya/products/awc-front',
        url: 'https://res.cloudinary.com/demo/image/upload/v1/videya/products/awc-front.webp',
        alt: 'Atelier Wool Coat Front',
        is_primary: true,
        variant: 'front',
      },
      {
        id: 'img-detail',
        public_id: 'videya/products/awc-detail',
        url: 'https://res.cloudinary.com/demo/image/upload/v1/videya/products/awc-detail.webp',
        alt: 'Atelier Wool Coat Detail',
        is_primary: false,
        variant: 'detail',
      },
    ],
    variants: [
      {
        id: 'var-1',
        productId: 'prod-media-1',
        sku: 'AWC-M-BLK',
        size: 'M',
        colorName: 'Obsidian',
        colorHex: '#111111',
        stockQty: 5,
        lowStockThreshold: 2,
        priceOverrideInr: null,
        active: true,
      },
    ],
    ...overrides,
  };
}

describe('Catalog public media URL contract', () => {
  it('validates public media URLs and rejects unsafe/private/credentialed values', () => {
    expect(
      sanitizePublicMediaUrl(
        'https://res.cloudinary.com/demo/image/upload/v123/videya/products/coat.webp'
      )
    ).toBe('https://res.cloudinary.com/demo/image/upload/v123/videya/products/coat.webp');

    expect(sanitizePublicMediaUrl(null)).toBeUndefined();
    expect(sanitizePublicMediaUrl(undefined)).toBeUndefined();
    expect(sanitizePublicMediaUrl('')).toBeUndefined();
    expect(sanitizePublicMediaUrl('   ')).toBeUndefined();
    expect(sanitizePublicMediaUrl('not-a-url')).toBeUndefined();
    expect(sanitizePublicMediaUrl('http://res.cloudinary.com/demo/image/upload/v1/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('javascript:alert(1)')).toBeUndefined();
    expect(sanitizePublicMediaUrl('data:image/png;base64,abc')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://user:pass@res.cloudinary.com/demo/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://localhost/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://127.0.0.1/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://10.0.0.5/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://192.168.1.2/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://172.16.0.1/a.png')).toBeUndefined();
    expect(sanitizePublicMediaUrl('https://asset.local/a.png')).toBeUndefined();
    expect(
      sanitizePublicMediaUrl('https://res.cloudinary.com/demo/image/private/v1/secret.png')
    ).toBeUndefined();
    expect(
      sanitizePublicMediaUrl('https://res.cloudinary.com/demo/image/authenticated/v1/secret.png')
    ).toBeUndefined();
    expect(sanitizePublicMediaUrl(`https://res.cloudinary.com/${'a'.repeat(2050)}.png`)).toBeUndefined();
  });

  it('exposes persisted url while preserving id, public_id, alt, is_primary across list, detail, collection and search', async () => {
    const records: CatalogProductRecord[] = [
      makeProduct(),
      makeProduct({
        id: 'prod-legacy',
        slug: 'legacy-tee',
        title: 'Legacy Tee',
        images: [
          {
            id: 'img-legacy',
            public_id: 'videya/legacy/tee-front',
            alt: 'Legacy Tee',
            is_primary: true,
          },
        ],
      }),
      makeProduct({
        id: 'prod-empty-img',
        slug: 'no-image-piece',
        title: 'No Image Piece',
        images: [],
      }),
      makeProduct({
        id: 'prod-bad-url',
        slug: 'bad-url-piece',
        title: 'Bad Url Piece',
        images: [
          {
            id: 'img-unsafe',
            public_id: 'videya/products/unsafe',
            url: 'javascript:alert(1)',
            alt: 'Unsafe URL',
            is_primary: true,
          },
        ],
      }),
    ];

    const p3Harness = createInMemoryPhase3Harness();
    const app = await buildApp({
      env: parseEnv({ NODE_ENV: 'test', LOG_LEVEL: 'silent' }),
      logger: false,
      enableOpenApi: false,
      phase3Dependencies: {
        ...p3Harness.deps,
        catalogRepo: {
          isConfigured: () => true,
          listPublishedProducts: async () => records,
          findPublishedByIdOrSlug: async (idOrSlug: string) =>
            records.find((r) => r.id === idOrSlug || r.slug === idOrSlug) ?? null,
          findVariantById: async () => null,
        },
      },
    });

    try {
      // Product detail
      const detailRes = await app.inject({ method: 'GET', url: '/api/v1/products/atelier-wool-coat' });
      expect(detailRes.statusCode).toBe(200);
      const detailBody = detailRes.json() as {
        data: { images: Array<Record<string, unknown>> };
      };
      expect(detailBody.data.images).toHaveLength(2);
      expect(detailBody.data.images[0]).toMatchObject({
        id: 'img-primary',
        public_id: 'videya/products/awc-front',
        url: 'https://res.cloudinary.com/demo/image/upload/v1/videya/products/awc-front.webp',
        alt: 'Atelier Wool Coat Front',
        is_primary: true,
        variant: 'front',
      });
      expect(detailBody.data.images[1]?.url).toBe(
        'https://res.cloudinary.com/demo/image/upload/v1/videya/products/awc-detail.webp'
      );

      // Listing, collection filter & search
      for (const url of [
        '/api/v1/products',
        '/api/v1/products?collection=winterwear',
        '/api/v1/products?q=Atelier',
      ]) {
        const res = await app.inject({ method: 'GET', url });
        expect(res.statusCode).toBe(200);
        const body = res.json() as {
          data: { items: Array<{ id: string; images: Array<Record<string, unknown>> }> };
        };
        const coat = body.data.items.find((i) => i.id === 'prod-media-1');
        expect(coat?.images[0]?.url).toBe(
          'https://res.cloudinary.com/demo/image/upload/v1/videya/products/awc-front.webp'
        );
      }

      // Legacy product record (missing url keeps public_id, omits url)
      const legacyRes = await app.inject({ method: 'GET', url: '/api/v1/products/legacy-tee' });
      expect(legacyRes.statusCode).toBe(200);
      const legacyImg = (legacyRes.json() as { data: { images: Array<Record<string, unknown>> } })
        .data.images[0];
      expect(legacyImg?.public_id).toBe('videya/legacy/tee-front');
      expect(legacyImg?.url).toBeUndefined();

      // Product without images
      const emptyRes = await app.inject({ method: 'GET', url: '/api/v1/products/no-image-piece' });
      expect(emptyRes.statusCode).toBe(200);
      expect(
        (emptyRes.json() as { data: { images: Array<Record<string, unknown>> } }).data.images
      ).toEqual([]);

      // Invalid URL is stripped safely
      const badRes = await app.inject({ method: 'GET', url: '/api/v1/products/bad-url-piece' });
      expect(badRes.statusCode).toBe(200);
      const badImg = (badRes.json() as { data: { images: Array<Record<string, unknown>> } }).data
        .images[0];
      expect(badImg?.public_id).toBe('videya/products/unsafe');
      expect(badImg?.url).toBeUndefined();

      // Existing auth/RBAC remains fail-closed on Admin image mutation routes
      const unauth = await app.inject({
        method: 'POST',
        url: '/api/v1/admin/products/prod-media-1/images',
        payload: {
          publicId: 'videya/products/unauth',
          url: 'https://res.cloudinary.com/demo/image/upload/v1/x.png',
        },
      });
      expect(unauth.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('orders product_images by primary desc then sort_order asc and selects url in Supabase repository', async () => {
    const orderCalls: Array<[string, { ascending: boolean }]> = [];
    let selectedImageColumns = '';

    const mockClient = {
      from: (table: string) => {
        const builder: Record<string, unknown> = {
          select: (cols: string) => {
            if (table === 'product_images') selectedImageColumns = cols;
            return builder;
          },
          eq: () => builder,
          in: () => builder,
          order: (col: string, opts: { ascending: boolean }) => {
            if (table === 'product_images') orderCalls.push([col, opts]);
            return builder;
          },
          returns: async () => {
            if (table === 'products') {
              return {
                data: [
                  {
                    id: 'p1',
                    slug: 'p1',
                    sku_prefix: 'P1',
                    title: 'P1',
                    subtitle: 'S1',
                    fabric_spec: 'Cotton',
                    category: 'streetwear',
                    collection_tags: [],
                    price_inr: 1999,
                    compare_at_price_inr: null,
                    badge: null,
                    is_new_drop: false,
                    is_featured_deal: false,
                    status: 'published',
                    assets3d: null,
                    created_at: '2026-12-01T00:00:00.000Z',
                  },
                ],
                error: null,
              };
            }
            if (table === 'product_images') {
              return {
                data: [
                  {
                    id: 'i2',
                    product_id: 'p1',
                    public_id: 'videya/products/rep',
                    url: 'https://res.cloudinary.com/demo/image/upload/v2/rep.png',
                    alt: 'Replacement primary',
                    is_primary: true,
                    sort_order: 2,
                    tone: null,
                    silhouette: null,
                    variant: 'front',
                  },
                  {
                    id: 'i1',
                    product_id: 'p1',
                    public_id: 'videya/products/old',
                    url: 'https://res.cloudinary.com/demo/image/upload/v1/old.png',
                    alt: 'Old secondary',
                    is_primary: false,
                    sort_order: 1,
                    tone: null,
                    silhouette: null,
                    variant: 'detail',
                  },
                ],
                error: null,
              };
            }
            return { data: [], error: null };
          },
        };
        return builder;
      },
    };

    const repo = new SupabaseCatalogRepository(mockClient as never);
    const items = await repo.listPublishedProducts();
    expect(selectedImageColumns).toContain('url');
    expect(selectedImageColumns).toContain('sort_order');
    expect(orderCalls).toEqual([
      ['is_primary', { ascending: false }],
      ['sort_order', { ascending: true }],
      ['id', { ascending: true }],
    ]);
    expect(items[0]?.images[0]).toMatchObject({
      id: 'i2',
      is_primary: true,
      url: 'https://res.cloudinary.com/demo/image/upload/v2/rep.png',
    });
  });
});
