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
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
  },
  configurable: true,
});

import { ApiClientError, setCustomerUnauthorizedHandler } from '@/lib/apiClient';
import { addCartVariantItem, type CartItem } from '@/context/StorefrontContext';
import {
  addServerCartItem,
  clearServerCart,
  reconcileAuthenticatedCart,
  removeServerCartItem,
  updateServerCartItemQuantity,
} from '@/services/cartSyncService';
import type { Product } from '@/types/catalog';

function jsonRes(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const sampleItem: CartItem = {
  id: 'line-1',
  variantId: 'var-tee-m',
  productId: 'prod-local-test-tee',
  slug: 'local-test-tee',
  title: 'Local Test T-Shirt',
  subtitle: 'Heavyweight Tee',
  size: 'M',
  colorName: 'Obsidian',
  priceInr: 1999,
  quantity: 1,
  publicId: 'tee-ob',
};

const sampleProduct: Product = {
  id: 'prod-local-test-tee',
  slug: 'local-test-tee',
  title: 'Local Test T-Shirt',
  subtitle: 'Heavyweight Tee',
  category: 't-shirts',
  collection: 'streetwear',
  price_inr: 1999,
  available_sizes: ['M', 'L'],
  available_colors: [{ name: 'Obsidian', hex: '#111111' }],
  stock_by_size: { M: 10, L: 5 },
  variants: [],
  fit: 'Relaxed',
  fabric: 'Cotton',
  description: 'Test product',
  care: ['Wash cold'],
  images: [{ public_id: 'tee-ob', alt: 'Tee', is_primary: true }],
  featured: false,
  is_new_drop: false,
};

test('CartSync 1: Reload for already-synced user fetches GET /cart ONLY without double-POSTing quantities', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; url: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ method, url });
    return jsonRes({ success: true, data: { items: [sampleItem] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-1',
      currentItems: [sampleItem],
      prevSyncedUserId: 'cust-1',
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.length, 1);
    assert.equal(result.items?.[0]?.id, 'line-1');
    assert.deepEqual(
      calls.map((c) => `${c.method} ${new URL(c.url).pathname}`),
      ['GET /api/v1/cart']
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 2: Switching accounts never merges previous customer bag into new account', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; path: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    calls.push({ method, path: new URL(url).pathname });
    return jsonRes({ success: true, data: { items: [] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-2',
      currentItems: [sampleItem],
      prevSyncedUserId: 'cust-1',
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.length, 0);
    assert.deepEqual(calls, [{ method: 'GET', path: '/api/v1/cart' }]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 3: Guest-to-authenticated login pushes guest lines once and merges partial stock notices cleanly', async () => {
  const originalFetch = globalThis.fetch;
  const calls: Array<{ method: string; path: string; body?: string }> = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    calls.push({ method, path, body: init?.body ? String(init.body) : undefined });
    if (method === 'POST' && path === '/api/v1/cart/items') {
      return jsonRes(
        { success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null },
        201
      );
    }
    return jsonRes({ success: true, data: { items: [{ ...sampleItem, quantity: 2 }] }, error: null });
  }) as typeof fetch;

  try {
    const result = await reconcileAuthenticatedCart({
      userId: 'cust-1',
      currentItems: [{ ...sampleItem, quantity: 2 }],
      prevSyncedUserId: null,
    });
    assert.equal(result.merged, true);
    assert.equal(result.items?.[0]?.quantity, 2);
    assert.equal(calls.filter((c) => c.method === 'POST').length, 1);
    assert.equal(calls.filter((c) => c.method === 'GET').length, 0);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 4: Add, quantity update, remove, and clear call exact backend cart endpoints', async () => {
  const originalFetch = globalThis.fetch;
  const log: string[] = [];
  globalThis.fetch = (async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const method = init?.method ?? 'GET';
    const path = new URL(url).pathname;
    log.push(`${method} ${path}`);
    assert.equal(init?.credentials, 'include');
    if (method === 'DELETE' && path === '/api/v1/cart') {
      return jsonRes({ success: true, data: { items: [] }, error: null });
    }
    if (method === 'DELETE' && path === '/api/v1/cart/items/line-1') {
      return jsonRes({ success: true, data: { items: [] }, error: null });
    }
    return jsonRes({ success: true, data: { items: [sampleItem] }, error: null }, method === 'POST' ? 201 : 200);
  }) as typeof fetch;

  try {
    const added = await addServerCartItem({
      productId: 'prod-local-test-tee',
      size: 'M',
      colorName: 'Obsidian',
      quantity: 3,
    });
    assert.equal(added[0]?.id, 'line-1');

    const patched = await updateServerCartItemQuantity('line-1', 4);
    assert.equal(patched.length, 1);

    const removed = await removeServerCartItem('line-1');
    assert.equal(removed.length, 0);

    const cleared = await clearServerCart();
    assert.equal(cleared.length, 0);

    assert.deepEqual(log, [
      'POST /api/v1/cart/items',
      'PATCH /api/v1/cart/items/line-1',
      'DELETE /api/v1/cart/items/line-1',
      'DELETE /api/v1/cart',
    ]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 5: Backend 409 stock rejection, 401 session expiry, and network failure propagate honestly', async () => {
  const originalFetch = globalThis.fetch;
  let unauthorizedCalled = 0;
  setCustomerUnauthorizedHandler(() => {
    unauthorizedCalled += 1;
  });

  try {
    globalThis.fetch = (async () =>
      jsonRes(
        {
          success: false,
          data: null,
          error: { code: 'INSUFFICIENT_STOCK', message: 'Only 10 unit(s) in stock.', details: null },
        },
        409
      )) as typeof fetch;

    await assert.rejects(
      () => updateServerCartItemQuantity('line-1', 11),
      (err: unknown) => err instanceof ApiClientError && err.status === 409 && err.code === 'INSUFFICIENT_STOCK'
    );

    globalThis.fetch = (async () =>
      jsonRes(
        {
          success: false,
          data: null,
          error: { code: 'UNAUTHORIZED', message: 'Session expired.', details: null },
        },
        401
      )) as typeof fetch;

    await assert.rejects(
      () => removeServerCartItem('line-1'),
      (err: unknown) => err instanceof ApiClientError && err.status === 401
    );
    assert.equal(unauthorizedCalled, 1);

    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () =>
        addServerCartItem({
          productId: 'prod-local-test-tee',
          size: 'M',
          colorName: 'Obsidian',
          quantity: 1,
        }),
      (err: unknown) => err instanceof ApiClientError && err.status === 0
    );
  } finally {
    setCustomerUnauthorizedHandler(null);
    globalThis.fetch = originalFetch;
  }
});

test('CartSync 6: Multi-unit addCartVariantItem applies exact quantity cleanly in one line', () => {
  const updated = addCartVariantItem([], sampleProduct, 'M', 'Obsidian', 3);
  assert.equal(updated.length, 1);
  assert.equal(updated[0]?.quantity, 3);
  const incremented = addCartVariantItem(updated, sampleProduct, 'M', 'Obsidian', 2);
  assert.equal(incremented.length, 1);
  assert.equal(incremented[0]?.quantity, 5);
});
