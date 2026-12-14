import assert from 'node:assert/strict';
import test from 'node:test';

Object.defineProperty(globalThis, 'window', {
  value: {
    setTimeout,
    clearTimeout,
    location: { origin: 'http://localhost:5174', pathname: '/reviews', search: '' },
  },
  configurable: true,
});

import {
  syncHomepageSchemaToBackend,
  validateCampaignWindow,
} from '@/services/campaignAdminService';
import {
  getAdminStyleGallery,
  updateAdminGalleryStatus,
} from '@/services/galleryModerationService';
import { fetchAdminRestockDemand } from '@/services/inventoryRestockService';

test('Admin Phase 5: Style Gallery service strips PII and updates via PATCH without crashing on 503', async () => {
  const originalFetch = globalThis.fetch;
  let capturedMethod = '';
  let capturedUrl = '';

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = String(init?.method ?? 'GET');
    if (capturedMethod === 'GET') {
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                id: 'gal-1',
                imageUrl: '/img.jpg',
                caption: 'Test',
                customerHandle: '@user',
                customerId: 'c1',
                customerEmail: 'secret@example.com',
                productId: 'p1',
                productName: 'Blazer',
                status: 'pending',
                featured: false,
                createdAt: '2026-12-10',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ success: false, error: { message: 'Offline' } }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const listRes = await getAdminStyleGallery();
    assert.equal(listRes.source, 'backend_api');
    assert.equal('customerEmail' in listRes.items[0], false);

    const patchRes = await updateAdminGalleryStatus('gal-1', { status: 'approved', featured: true });
    assert.equal(capturedMethod, 'PATCH');
    assert.equal(capturedUrl.endsWith('/api/v1/admin/gallery/gal-1/status'), true);
    assert.equal(patchRes.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin Phase 6: Restock demand service fails honestly when 503 offline', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: false }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const res = await fetchAdminRestockDemand();
    assert.equal(res.source, 'backend_offline');
    assert.equal(res.items.length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Admin Phase 7: Campaign window validator catches reversed dates and live sync reports backend unavailability', async () => {
  const badDateErr = validateCampaignWindow({
    id: 'c1',
    name: 'Winter Campaign',
    internalDescription: '',
    desktopBannerUrl: '/hero.jpg',
    mobileBannerUrl: '/hero.jpg',
    headline: 'Ready',
    supportingText: 'Text',
    ctaLabel: 'Shop',
    ctaDestination: '/collections/all',
    startDateIst: '2026-12-20T00:00',
    endDateIst: '2026-12-10T00:00',
    priority: 1,
    status: 'scheduled',
  });
  assert.ok(badDateErr && badDateErr.includes('End date'));

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: false }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const res = await syncHomepageSchemaToBackend('publish', {
      schemaVersion: '1.0.0',
      status: 'published',
      lastSavedAtIst: '',
      lastPublishedAtIst: '',
      saleBanner: {
        enabled: true,
        badgeText: 'SALE',
        message: 'M',
        ctaLabel: 'Shop',
        ctaDestination: '/collections/deals',
      },
      hero: {
        backgroundImageUrl: '/hero.jpg',
        offerBadgeText: 'WINTER',
        offerHeadline: 'Sale',
        heading: 'Ready',
        description: 'Desc',
        primaryCtaLabel: 'Shop',
        primaryCtaHref: '/collections/all',
        secondaryCtaLabel: 'Archive',
        secondaryCtaHref: '/men-all-products',
      },
      featuredProductIds: [],
      featuredCollectionSlugs: [],
      categoryImages: {
        tailoring: '',
        streetwear: '',
        outerwear: '',
        trousers: '',
        knitwear: '',
        dresses: '',
        accessories: '',
      },
      lookbookCampaign: { enabled: true, eyebrow: '', heading: '', subtitle: '' },
      dealsSectionVisible: true,
      sections: [],
    });
    assert.equal(res.ok, false);
    assert.equal(res.persistedRemotely, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
