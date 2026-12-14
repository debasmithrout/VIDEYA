import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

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
    location: { origin: 'http://localhost:5173', pathname: '/checkout', search: '' },
  },
  configurable: true,
});

import { FreeShippingProgressBar } from '@/components/checkout/FreeShippingProgressBar';
import {
  type CartItem,
  getCartItemKey,
  moveSavedVariantToCart,
  saveCartVariantForLater,
  updateCartVariantSelection,
} from '@/context/StorefrontContext';
import { syncGuestCartOnLogin } from '@/services/cartSyncService';

const SAMPLE_NAVY_M: CartItem = {
  productId: 'prod-vdy-01',
  slug: 'kuro-blazer',
  title: 'Kuro Architectural Blazer',
  subtitle: '340GSM Wool',
  size: 'M',
  availableSizes: ['S', 'M', 'L'],
  colorName: 'Midnight Navy',
  priceInr: 18990,
  quantity: 1,
  publicId: 'vdy/01',
};

const SAMPLE_BLACK_M: CartItem = {
  ...SAMPLE_NAVY_M,
  colorName: 'Obsidian Black',
};

const SAMPLE_NAVY_L: CartItem = {
  ...SAMPLE_NAVY_M,
  size: 'L',
  quantity: 2,
};

test('Phase 3.1: updateCartVariantSelection changes size without cross-color bleed and merges duplicate target rows', () => {
  const start = [SAMPLE_NAVY_M, SAMPLE_BLACK_M, SAMPLE_NAVY_L];
  // Change Midnight Navy M -> L (should merge with existing Midnight Navy L, leaving Obsidian Black M untouched)
  const after = updateCartVariantSelection(start, 'prod-vdy-01', 'M', 'L', 'Midnight Navy', 'Midnight Navy');
  assert.equal(after.length, 2);
  const navyL = after.find((i) => getCartItemKey(i) === 'prod-vdy-01::L::midnight navy');
  const blackM = after.find((i) => getCartItemKey(i) === 'prod-vdy-01::M::obsidian black');
  assert.equal(navyL?.quantity, 3);
  assert.equal(blackM?.quantity, 1);
});

test('Phase 3.2: saveCartVariantForLater and moveSavedVariantToCart preserve variant color identity', () => {
  const { cart: c1, saved: s1 } = saveCartVariantForLater(
    [SAMPLE_NAVY_M, SAMPLE_BLACK_M],
    [],
    'prod-vdy-01',
    'M',
    'Midnight Navy'
  );
  assert.equal(c1.length, 1);
  assert.equal(c1[0].colorName, 'Obsidian Black');
  assert.equal(s1.length, 1);
  assert.equal(s1[0].colorName, 'Midnight Navy');

  const { cart: c2, saved: s2 } = moveSavedVariantToCart(c1, s1, 'prod-vdy-01', 'M', 'Midnight Navy');
  assert.equal(c2.length, 2);
  assert.equal(s2.length, 0);
});

test('Phase 3.3: FreeShippingProgressBar never invents a free shipping guarantee when threshold is null', () => {
  const unconfiguredHtml = renderToStaticMarkup(
    React.createElement(FreeShippingProgressBar, { subtotalInr: 4500, thresholdInr: null })
  );
  assert.equal(unconfiguredHtml.includes('delivery PIN code at checkout'), true);
  assert.equal(unconfiguredHtml.includes('free standard shipping'), false);

  const configuredHtml = renderToStaticMarkup(
    React.createElement(FreeShippingProgressBar, { subtotalInr: 2000, thresholdInr: 5000 })
  );
  assert.equal(configuredHtml.includes('40%'), true);
  assert.equal(configuredHtml.includes('configured free shipping'), true);
});

test('Phase 3.4: syncGuestCartOnLogin merges server cart when online and preserves guest items cleanly on 503', async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ success: false, data: null }), {
      status: 503,
      headers: { 'content-type': 'application/json' },
    })) as typeof fetch;

  try {
    const offlineRes = await syncGuestCartOnLogin([SAMPLE_NAVY_M]);
    assert.equal(offlineRes.merged, false);
    assert.equal(offlineRes.items, null);

    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          success: true,
          data: { items: [{ ...SAMPLE_NAVY_M, quantity: 3 }] },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      )) as typeof fetch;

    const onlineRes = await syncGuestCartOnLogin([SAMPLE_NAVY_M]);
    assert.equal(onlineRes.merged, true);
    assert.equal(onlineRes.items?.[0].quantity, 3);

    // Also verify 404 from /cart/merge falls back to /cart/items + GET /cart and maps sellingUnitInr -> priceInr
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push(`${init?.method ?? 'GET'} ${url}`);
      if (url.endsWith('/cart/merge')) {
        return new Response(JSON.stringify({ success: false, error: { message: 'Not Found' } }), {
          status: 404,
          headers: { 'content-type': 'application/json' },
        });
      }
      if (url.endsWith('/cart/items')) {
        return new Response(JSON.stringify({ success: true, data: {} }), {
          status: 201,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            items: [
              {
                productId: 'prod-vdy-01',
                slug: 'kuro-blazer',
                title: 'Kuro Architectural Blazer',
                subtitle: '340GSM',
                size: 'M',
                colorName: 'Midnight Navy',
                sellingUnitInr: 18990,
                quantity: 2,
                publicId: 'vdy/01',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const fallbackRes = await syncGuestCartOnLogin([SAMPLE_NAVY_M]);
    assert.equal(fallbackRes.merged, true);
    assert.equal(fallbackRes.items?.[0].priceInr, 18990);
    assert.equal(calls.some((c) => c.includes('/cart/items')), true);
    assert.equal(calls.some((c) => c.startsWith('GET ') && c.endsWith('/cart')), true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
