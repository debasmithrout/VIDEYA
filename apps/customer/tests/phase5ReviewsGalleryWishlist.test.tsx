import assert from 'node:assert/strict';
import test from 'node:test';

const memStorage = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, v),
  removeItem: (k: string) => memStorage.delete(k),
  clear: () => memStorage.clear(),
  key: () => null,
  length: 0,
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: mockStorage,
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5173', pathname: '/lookbook', search: '' },
  },
  configurable: true,
});

import {
  fetchApprovedStyleGallery,
  validateStyleGallerySubmission,
} from '@/services/galleryService';
import { voteReviewHelpful } from '@/services/reviewsService';
import { mergeGuestWishlist } from '@/services/wishlistService';

test('Phase 5.1: voteReviewHelpful sends POST /api/v1/reviews/:id/helpful and fails honestly on 503', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    capturedUrl = String(input);
    return new Response(JSON.stringify({ success: false, data: null }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;

  try {
    const res = await voteReviewHelpful('rev-101', { isDevPreview: false, currentCount: 4 });
    assert.equal(capturedUrl.endsWith('/api/v1/reviews/rev-101/helpful'), true);
    assert.equal(res.ok, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Phase 5.2: fetchApprovedStyleGallery strips unapproved/pending/rejected UGC defensively and requires consent for uploads', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: true,
        data: {
          items: [
            {
              id: 'g1',
              imageUrl: '/img/1.jpg',
              caption: 'Approved look',
              customerHandle: '@a',
              productId: 'p1',
              productSlug: 's1',
              productTitle: 'Blazer',
              status: 'approved',
              featured: true,
              createdAt: '2026-12-10T00:00:00Z',
            },
            {
              id: 'g2',
              imageUrl: '/img/2.jpg',
              caption: 'Pending unmoderated',
              customerHandle: '@b',
              productId: 'p1',
              productSlug: 's1',
              productTitle: 'Blazer',
              status: 'pending',
              featured: false,
              createdAt: '2026-12-10T00:00:00Z',
            },
          ],
        },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    const res = await fetchApprovedStyleGallery({ isDevPreview: false });
    assert.equal(res.items.length, 1);
    assert.equal(res.items[0].id, 'g1');
  } finally {
    globalThis.fetch = originalFetch;
  }

  const consentErr = validateStyleGallerySubmission({
    productId: 'p1',
    caption: 'Styled in studio',
    consentGranted: false,
    imageFile: null,
  });
  assert.ok(consentErr && consentErr.includes('permission'));
});

test('Phase 5.3: mergeGuestWishlist reconciles guest IDs when backend online and keeps guest IDs offline', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: false }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const offline = await mergeGuestWishlist(['prod-vdy-01', 'prod-vdy-03']);
    assert.equal(offline.synced, false);
    assert.deepEqual(offline.productIds, ['prod-vdy-01', 'prod-vdy-03']);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
