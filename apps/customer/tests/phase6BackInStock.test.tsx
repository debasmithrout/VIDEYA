import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

Object.defineProperty(globalThis, 'window', {
  value: {
    setTimeout,
    clearTimeout,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5173', pathname: '/products/test', search: '' },
  },
  configurable: true,
});

import { BackInStockNotifyCard } from '@/components/catalog/BackInStockNotifyCard';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import {
  isValidNotificationEmail,
  subscribeVariantRestockAlert,
} from '@/services/stockAlertsService';

test('Phase 6.1: subscribeVariantRestockAlert validates email and handles 409/503 without claiming fake dispatch', async () => {
  assert.equal(isValidNotificationEmail('client@videya.in'), true);
  assert.equal(isValidNotificationEmail('bad-email'), false);

  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({ success: false, error: { code: 'ALREADY_SUBSCRIBED', message: 'Duplicate' } }),
      { status: 409, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    const dup = await subscribeVariantRestockAlert({
      productId: 'prod-vdy-01',
      variantId: 'var-01-m',
      size: 'M',
      colorName: 'Midnight Navy',
      email: 'client@videya.in',
    });
    assert.equal(dup.alreadySubscribed, true);

    globalThis.fetch = (async () =>
      new Response(JSON.stringify({ success: false }), {
        status: 503,
        headers: { 'content-type': 'application/json' },
      })) as typeof fetch;

    const offline = await subscribeVariantRestockAlert({
      productId: 'prod-vdy-01',
      variantId: 'var-01-m',
      size: 'M',
      colorName: 'Midnight Navy',
      email: 'client@videya.in',
    });
    assert.equal(offline.subscribed, false);
    assert.equal(offline.pendingBackendConnection, true);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('Phase 6.2: BackInStockNotifyCard renders neutral OOS notice in v1.0 without broken alert signup form', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      CustomerAuthProvider,
      null,
      React.createElement(BackInStockNotifyCard, {
        product: PRODUCT_FIXTURES[0],
        selectedSize: 'M',
        selectedColor: 'Midnight Navy',
      })
    )
  );
  assert.equal(html.includes('Out of Stock'), true);
  assert.equal(html.includes('Size M'), true);
  assert.equal(html.includes('v1.1'), true);
  assert.equal(html.includes('Notify Me'), false);
});
