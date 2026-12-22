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

if (!('localStorage' in globalThis)) {
  Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
}
if (!('window' in globalThis)) {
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
      location: { origin: 'http://localhost:5173', pathname: '/account', search: '' },
    },
    configurable: true,
  });
}

import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { AddressFormModal } from '@/components/account/AddressFormModal';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import {
  getGoogleMapsProviderStatus,
  loadGoogleMapsScript,
} from '@/lib/googleMapsProvider';
import { CustomerVipPlaceholderPage } from '@/pages/account/AccountSubSectionPage';
import {
  createCustomerAddress,
  setDefaultCustomerAddress,
  validateCustomerAddress,
} from '@/services/customerAddressService';
import { getMyReviews } from '@/services/reviewsService';
import { listCustomerReturns } from '@/services/returnsService';
import { ALL_RETURN_STATUSES, getReturnStatusMeta } from '@/types/returns';
import type { CustomerAddressInput } from '@/types/account';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const VALID_ADDR: CustomerAddressInput = {
  fullName: 'Test Shopper',
  mobileNumber: '+91 9876543210',
  houseFlatNumber: '12A',
  streetArea: 'MG Road',
  landmark: 'Near Metro',
  city: 'Bengaluru',
  state: 'Karnataka',
  pinCode: '560001',
  country: 'India',
  addressType: 'Home',
  isDefault: true,
  mapCoordinates: { lat: 12.9716, lng: 77.5946 },
  selectedLocationLabel: 'MG Road Bengaluru',
};

test('Stage C 1: Manual address validation checks required fields, PIN, and coordinate bounds', () => {
  assert.equal(validateCustomerAddress(VALID_ADDR), null);
  assert.ok(validateCustomerAddress({ ...VALID_ADDR, pinCode: '00001' })?.includes('PIN'));
  assert.ok(
    validateCustomerAddress({ ...VALID_ADDR, mapCoordinates: { lat: 120, lng: 77 } })?.includes(
      'bounds'
    )
  );
  assert.ok(
    validateCustomerAddress({ ...VALID_ADDR, mapCoordinates: { lat: 12, lng: 210 } })?.includes(
      'bounds'
    )
  );
});

test('Stage C 2: Google Maps helper fails closed when unconfigured (no fake map/pin)', async () => {
  const status = getGoogleMapsProviderStatus();
  assert.equal(status.configured, false);
  assert.ok(status.message.includes('VITE_GOOGLE_MAPS_API_KEY'));
  await assert.rejects(() => loadGoogleMapsScript(), /not configured/i);

  const modalHtml = renderToStaticMarkup(
    React.createElement(AddressFormModal, {
      initialMode: 'maps',
      onSave: async () => {},
      onClose: () => {},
    })
  );
  assert.equal(modalHtml.includes('BLOCKED_PROVIDER'), true);
  assert.equal(modalHtml.includes('Manual address entry remains fully supported'), true);
});

test('Stage C 3: setDefaultCustomerAddress calls PATCH /:id/default and create failure rejects honestly', async (t) => {
  const calls: Array<{ url: string; method: string }> = [];
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const method = (init?.method || 'GET').toUpperCase();
    calls.push({ url, method });
    if (method === 'PATCH' && url.endsWith('/customer/addresses/addr-42/default')) {
      return jsonRes(200, { success: true, data: { ...VALID_ADDR, id: 'addr-42', isDefault: true }, error: null });
    }
    return jsonRes(503, { success: false, data: null, error: { code: 'OFFLINE', message: 'Addresses unavailable' } });
  });

  const defRes = await setDefaultCustomerAddress('addr-42', { isDevPreview: false });
  assert.equal(defRes.source, 'api');
  assert.equal(defRes.data.isDefault, true);
  assert.equal(calls[0]?.method, 'PATCH');
  assert.ok(calls[0]?.url.endsWith('/customer/addresses/addr-42/default'));

  await assert.rejects(
    () => createCustomerAddress(VALID_ADDR, { isDevPreview: false }),
    /Addresses unavailable/
  );
});

test('Stage C 4: DealsPedestalStrip and ProductListingBand suppress fake SALE NOW LIVE & (0) counts on error/empty', () => {
  const errDeals = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(DealsPedestalStrip, {
        deals: [],
        loading: false,
        errorMessage: 'Deals offline',
        onRetry: () => {},
      })
    )
  );
  assert.equal(errDeals.includes('SALE NOW LIVE'), false);
  assert.equal(errDeals.includes('UNAVAILABLE'), true);

  const emptyDeals = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(DealsPedestalStrip, { deals: [], loading: false })
    )
  );
  assert.equal(emptyDeals.includes('SALE NOW LIVE'), false);

  const errListing = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(ProductListingBand, {
        products: [],
        loading: false,
        errorMessage: 'Catalog offline',
        onRetry: () => {},
        selectedCategory: 'all',
        onSelectCategory: () => {},
        onClearSize: () => {},
        sort: 'featured',
        onChangeSort: () => {},
      })
    )
  );
  assert.equal(errListing.includes('View All Products (0)'), false);
  assert.equal(errListing.includes('View All Products'), true);
});

test('Stage C 5: Reviews & Returns services never inject fixtures when QA mode is disabled and handle unknown return status', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    jsonRes(503, { success: false, data: null, error: { code: 'OFFLINE', message: 'Offline' } })
  );

  const rev = await getMyReviews({ isDevPreview: true });
  assert.equal(rev.source, 'backend_offline');
  assert.deepEqual(rev.reviews, []);

  await assert.rejects(() => listCustomerReturns({ isDevPreview: true }), /Offline/);

  assert.equal(ALL_RETURN_STATUSES.length, 13);
  const unknownMeta = getReturnStatusMeta('Future Status' as unknown as (typeof ALL_RETURN_STATUSES)[number]);
  assert.equal(unknownMeta.label, 'Future Status');
  assert.equal(unknownMeta.canCustomerCancel, false);
});

test('Stage C 6: CustomerVipPlaceholderPage never fabricates a VIP tier while loading/pending', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/account/vip'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(CustomerVipPlaceholderPage)
      )
    )
  );
  assert.equal(html.includes('Elite Member'), false);
  assert.equal(html.includes('Loyal Member'), false);
  assert.equal(html.includes('VIP Member (Backend Verified)'), false);
});
