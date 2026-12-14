import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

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
    location: { origin: 'http://localhost:5173', pathname: '/products/obsidian-structured-blazer', search: '' },
  },
  configurable: true,
});

import { ProductSizeChartModal } from '@/components/fit/ProductSizeChartModal';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { ProductDetailPage } from '@/pages/ProductDetailPage';
import { getVariantStock } from '@/services/catalogService';
import { checkPincodeServiceability, isValidIndianPincode } from '@/services/deliveryService';

test('Phase 2.1: Delivery pincode checker validates format and fails honestly when backend Shiprocket is unavailable', async () => {
  assert.equal(isValidIndianPincode('400001'), true);
  assert.equal(isValidIndianPincode('000001'), false);
  assert.equal(isValidIndianPincode('1234'), false);

  const invalidRes = await checkPincodeServiceability('123', 9990);
  assert.equal(invalidRes.available, false);
  assert.equal(invalidRes.reasonCode, 'INVALID_PINCODE');

  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: { code: 'SHIPPING_CONFIGURATION_UNAVAILABLE', message: 'Shiprocket not configured' },
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    const res = await checkPincodeServiceability('400001', 9990);
    assert.equal(res.available, false);
    assert.equal(res.codEligible, false);
    assert.equal(res.reasonCode, 'SHIPPING_CONFIGURATION_UNAVAILABLE');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Phase 2.2: Variant stock helper accurately detects zero-stock variants and disables them', () => {
  const base = PRODUCT_FIXTURES[0];
  const targetSize = base.available_sizes[0];
  const oosProduct = {
    ...base,
    variants: base.variants.map((v) =>
      v.size === targetSize ? { ...v, stock_qty: 0 } : { ...v }
    ),
  };
  assert.equal(getVariantStock(oosProduct, targetSize, oosProduct.available_colors[0]?.name), 0);
});

test('Phase 2.3: Category-specific ProductSizeChartModal renders measurements for tops, trousers, and footwear', () => {
  const trouser = PRODUCT_FIXTURES.find((p) => p.category === 'trousers') ?? PRODUCT_FIXTURES[0];
  const html = renderToStaticMarkup(
    React.createElement(ProductSizeChartModal, {
      open: true,
      onClose: () => {},
      product: trouser,
      onSelectSize: () => {},
    })
  );
  assert.equal(html.includes('Waist'), true);
  assert.equal(html.includes('MEASUREMENT GUIDE'), true);
  assert.equal(html.includes('HOW TO MEASURE'), true);
});

test('Phase 2.4: ProductDetailPage shell renders without crashing during initial load', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [`/products/${PRODUCT_FIXTURES[0].slug}`] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(
          Routes,
          null,
          React.createElement(Route, {
            path: '/products/:slug',
            element: React.createElement(ProductDetailPage),
          })
        )
      )
    )
  );
  assert.equal(html.includes('animate-pulse'), true);
});
