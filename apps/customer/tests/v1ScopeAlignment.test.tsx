import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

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
    matchMedia: () => ({
      matches: false,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
    }),
    location: { origin: 'http://localhost:5173', pathname: '/', search: '' },
  },
  configurable: true,
});

import { ProductReviewsSection } from '@/components/reviews/ProductReviewsSection';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { searchCatalogSuggestions } from '@/services/catalogService';
import { checkPincodeServiceability } from '@/services/deliveryService';

test('v1.0 Scope: all deferred v1.1 customer flags default to false cleanly', () => {
  assert.equal(V1_CUSTOMER_SCOPE.enableWishlistDbSync, false);
  assert.equal(V1_CUSTOMER_SCOPE.enableStyleGallery, false);
  assert.equal(V1_CUSTOMER_SCOPE.enableReviewHelpfulVotes, false);
  assert.equal(V1_CUSTOMER_SCOPE.enableBackInStockAlerts, false);
  assert.equal(V1_CUSTOMER_SCOPE.enableHomepageCms, false);
  assert.equal(V1_CUSTOMER_SCOPE.enableStandalonePincodeServiceability, false);
});

test('v1.0 Contract: searchCatalogSuggestions queries GET /api/v1/products?q=... instead of /products/search/suggest', async () => {
  const originalFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    capturedUrl = String(input);
    return new Response(
      JSON.stringify({
        success: true,
        data: { items: [PRODUCT_FIXTURES[0]] },
        meta: { total: 1 },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const res = await searchCatalogSuggestions('blazer', 4);
    assert.equal(capturedUrl.includes('/api/v1/products?'), true);
    assert.equal(capturedUrl.includes('/products/search/suggest'), false);
    assert.equal(capturedUrl.includes('q=blazer'), true);
    assert.equal(res.products.length, 1);
    assert.equal(res.usingFallback, false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('v1.0 Contract: deliveryService avoids /shipping/serviceability and routes authenticated checks via POST /checkout/quote', async () => {
  const originalFetch = globalThis.fetch;
  const calledUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    calledUrls.push(String(input));
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          shippingConfigurationAvailable: true,
          deliveryFeeInr: 150,
          deliveryMethodLabel: 'Shiprocket Standard Air',
          estimatedDispatchText: 'Dispatches within 24h',
        },
      }),
      { status: 200, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    const unauthCheck = await checkPincodeServiceability('400001', 12990);
    assert.equal(unauthCheck.available, false);
    assert.equal(calledUrls.length, 0, 'Must never call /shipping/serviceability in v1.0');

    const quoteCheck = await checkPincodeServiceability('400001', 12990, {
      isAuthenticated: true,
      addressId: 'addr-1',
      item: {
        productId: PRODUCT_FIXTURES[0].id,
        size: 'M',
        colorName: 'Midnight Navy',
        quantity: 1,
      },
    });
    assert.equal(calledUrls.length, 1);
    assert.equal(calledUrls[0].endsWith('/api/v1/checkout/quote'), true);
    assert.equal(quoteCheck.available, true);
    assert.equal(quoteCheck.deliveryFeeInr, 150);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('v1.0 Scope: ProductReviewsSection hides Helpful vote action cleanly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(
          StorefrontProvider,
          null,
          React.createElement(ProductReviewsSection, {
            productId: PRODUCT_FIXTURES[0].id,
            productTitle: PRODUCT_FIXTURES[0].title,
            productSlug: PRODUCT_FIXTURES[0].slug,
          })
        )
      )
    )
  );
  assert.equal(html.includes('Helpful?'), false);
  assert.equal(html.includes('Most Helpful'), false);
});
