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
      location: { origin: 'http://localhost:5173', pathname: '/', search: '' },
    },
    configurable: true,
  });
}

import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { FlipWindowDeck } from '@/components/home/FlipWindowDeck';
import { HeroBannerBand } from '@/components/home/HeroBannerBand';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { resolveCompleteTheFitPieces } from '@/components/pdp/CompleteTheFitSection';
import { InThisLookPanel } from '@/components/lookbook/InThisLookPanel';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { StorefrontProvider } from '@/context/StorefrontContext';
import {
  fetchCatalogProducts,
  fetchDealsPedestal,
  fetchProductBySlug,
  fetchUpcomingDropWindows,
  searchCatalogSuggestions,
} from '@/services/catalogService';
import { fetchLookbookOutfits } from '@/services/lookbookService';

function jsonRes(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

test('Stage B catalog isolation: offline/503 API never falls back to PRODUCT_FIXTURES, deals, drops, or lookbook fixtures', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => {
    return jsonRes(503, {
      success: false,
      data: null,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'Backend catalog offline' },
    });
  });

  const list = await fetchCatalogProducts({
    collection: 'all',
    categories: [],
    sizes: [],
    colors: [],
    sort: 'featured',
    page: 1,
    limit: 12,
  });
  assert.equal(list.usingFallback, false);
  assert.deepEqual(list.products, []);
  assert.equal(list.total, 0);
  assert.equal(list.errorMessage, 'Backend catalog offline');

  const search = await searchCatalogSuggestions('blazer', 5);
  assert.equal(search.usingFallback, false);
  assert.deepEqual(search.products, []);
  assert.equal(search.totalMatches, 0);
  assert.equal(search.errorMessage, 'Backend catalog offline');

  const deals = await fetchDealsPedestal();
  assert.equal(deals.usingFallback, false);
  assert.deepEqual(deals.data, []);
  assert.equal(deals.errorMessage, 'Backend catalog offline');

  const drops = await fetchUpcomingDropWindows();
  assert.equal(drops.usingFallback, false);
  assert.deepEqual(drops.data, []);
  assert.equal(drops.errorMessage, 'Backend catalog offline');

  const lookbook = await fetchLookbookOutfits();
  assert.equal(lookbook.usingFallback, false);
  assert.deepEqual(lookbook.data, []);
  assert.equal(lookbook.errorMessage, 'Backend catalog offline');
});

test('Stage B catalog isolation: genuine empty 200 responses preserve [] without injecting fixtures', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('/deals')) {
      return jsonRes(200, { success: true, data: { items: [] }, error: null });
    }
    if (url.includes('/drops/upcoming') || url.includes('/catalog/drops')) {
      return jsonRes(200, { success: true, data: { items: [] }, error: null });
    }
    if (url.includes('/lookbook')) {
      return jsonRes(200, { success: true, data: [], error: null });
    }
    return jsonRes(200, { success: true, data: { items: [] }, meta: { total: 0 }, error: null });
  });

  const deals = await fetchDealsPedestal();
  assert.equal(deals.usingFallback, false);
  assert.deepEqual(deals.data, []);
  assert.equal(deals.errorMessage, null);

  const drops = await fetchUpcomingDropWindows();
  assert.equal(drops.usingFallback, false);
  assert.deepEqual(drops.data, []);
  assert.equal(drops.errorMessage, null);

  const lookbook = await fetchLookbookOutfits();
  assert.equal(lookbook.usingFallback, false);
  assert.deepEqual(lookbook.data, []);
  assert.equal(lookbook.errorMessage, null);
});

test('Stage B catalog isolation: fetchProductBySlug distinguishes 404 from 503/network errors', async (t) => {
  let mode: '404' | '503' | 'network' = '404';
  t.mock.method(globalThis, 'fetch', async () => {
    if (mode === '404') {
      return jsonRes(404, {
        success: false,
        data: null,
        error: { code: 'NOT_FOUND', message: 'Product not found' },
      });
    }
    if (mode === '503') {
      return jsonRes(503, {
        success: false,
        data: null,
        error: { code: 'DB_OFFLINE', message: 'Database unreachable' },
      });
    }
    throw new TypeError('Failed to fetch');
  });

  const notFoundRes = await fetchProductBySlug('atelier-sculpted-wool-blazer');
  assert.equal(notFoundRes.usingFallback, false);
  assert.equal(notFoundRes.data, null);
  assert.equal(notFoundRes.notFound, true);
  assert.equal(notFoundRes.errorMessage, null);

  mode = '503';
  const err503 = await fetchProductBySlug('atelier-sculpted-wool-blazer');
  assert.equal(err503.usingFallback, false);
  assert.equal(err503.data, null);
  assert.equal(err503.notFound, false);
  assert.equal(err503.errorMessage, 'Database unreachable');

  mode = 'network';
  const errNet = await fetchProductBySlug('atelier-sculpted-wool-blazer');
  assert.equal(errNet.usingFallback, false);
  assert.equal(errNet.data, null);
  assert.equal(errNet.notFound, false);
  assert.ok(errNet.errorMessage?.includes('Unable to load garment details'));
});

test('Stage B merchandising components default empty without fabricating discounts, outfits, or retry-less errors', () => {
  const heroHtml = renderToStaticMarkup(
    React.createElement(MemoryRouter, null, React.createElement(HeroBannerBand))
  );
  assert.equal(heroHtml.includes('UP TO 20% OFF'), false);
  assert.equal(heroHtml.includes('UP TO 30% OFF'), false);

  const emptyPairings = resolveCompleteTheFitPieces(PRODUCT_FIXTURES[0]);
  assert.deepEqual(emptyPairings.items, []);

  const dealsErrHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(DealsPedestalStrip, {
        deals: [],
        loading: false,
        errorMessage: 'Deals API offline',
        onRetry: () => {},
      })
    )
  );
  assert.equal(dealsErrHtml.includes('LIVE DROPS UNAVAILABLE'), true);
  assert.equal(dealsErrHtml.includes('Retry Live Drops'), true);

  const dealsEmptyHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(DealsPedestalStrip, { deals: [], loading: false })
    )
  );
  assert.equal(dealsEmptyHtml.includes('No active winterwear drops or live deal offers'), true);

  const dropsErrHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(FlipWindowDeck, {
        windows: [],
        loading: false,
        errorMessage: 'Schedule offline',
        onRetry: () => {},
      })
    )
  );
  assert.equal(dropsErrHtml.includes('SCHEDULE UNAVAILABLE'), true);
  assert.equal(dropsErrHtml.includes('Retry Schedule'), true);

  const listingErrHtml = renderToStaticMarkup(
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
  assert.equal(listingErrHtml.includes('CATALOG UNAVAILABLE'), true);
  assert.equal(listingErrHtml.includes('Retry Catalog'), true);

  const lookPanelUnavailableHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(InThisLookPanel, {
          outfit: {
            id: 'look-01',
            lookNumber: '01',
            lookCode: 'LOOK 01',
            title: 'THE CITY EDIT',
            subtitle: 'Editorial',
            editorialDescription: 'Studio editorial frame',
            modelCutoutImage: '/images/runway/look-01-cutout.png',
            modelImage: '/images/runway/look-01.jpg',
            model3dUrl: null,
            badge: 'LOOK 01',
            seasonTag: 'AW26',
            products: [],
            hotspots: [],
          },
          unavailableMessage: 'Live lookbook pricing is unavailable.',
          onRetry: () => {},
        })
      )
    )
  );
  assert.equal(lookPanelUnavailableHtml.includes('LIVE GARMENTS UNAVAILABLE'), true);
  assert.equal(lookPanelUnavailableHtml.includes('ADD FULL LOOK TO BAG'), false);
  assert.equal(lookPanelUnavailableHtml.includes('Retry Lookbook'), true);
});
