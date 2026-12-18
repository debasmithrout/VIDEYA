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
    location: { origin: 'http://localhost:5173', pathname: '/collections/all', search: '' },
  },
  configurable: true,
});

import { PredictiveSearchDropdown } from '@/components/catalog/PredictiveSearchDropdown';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { CollectionPage } from '@/pages/CollectionPage';
import {
  applyLocalFiltersAndSort,
  clearRecentSearches,
  getRecentSearches,
  saveRecentSearch,
  searchCatalogSuggestions,
} from '@/services/catalogService';

test('Phase 1.1: Filtering by category, fit, style, min/max price, and availability returns accurate results & size groups', () => {
  const trousersRes = applyLocalFiltersAndSort(PRODUCT_FIXTURES, {
    categories: ['trousers'],
    sizes: [],
    colors: [],
    sort: 'featured',
    page: 1,
    limit: 24,
  });
  assert.ok(trousersRes.total > 0);
  assert.ok(trousersRes.items.every((p) => p.category === 'trousers'));
  assert.equal(
    trousersRes.facets.sizes.some((s) => s.group === 'footwear'),
    false,
    'Trousers facet must not show footwear shoe sizes'
  );

  const customPrice = applyLocalFiltersAndSort(PRODUCT_FIXTURES, {
    categories: [],
    sizes: [],
    colors: [],
    minPrice: 8000,
    maxPrice: 15000,
    inStockOnly: true,
    sort: 'price_asc',
    page: 1,
    limit: 24,
  });
  assert.ok(customPrice.items.every((p) => p.price_inr >= 8000 && p.price_inr <= 15000));
  for (let i = 1; i < customPrice.items.length; i++) {
    assert.ok(customPrice.items[i].price_inr >= customPrice.items[i - 1].price_inr);
  }
});

test('Phase 1.2: Best Selling sorting honestly flags when backend sales volume is absent & availability sort works', () => {
  const res = applyLocalFiltersAndSort(PRODUCT_FIXTURES, {
    categories: [],
    sizes: [],
    colors: [],
    sort: 'best_selling',
    page: 1,
    limit: 12,
  });
  assert.equal(res.bestSellingDataAvailable, false);

  const soldSample = PRODUCT_FIXTURES.map((p, idx) => ({ ...p, total_sold_count: idx * 5 }));
  const realSalesRes = applyLocalFiltersAndSort(soldSample, {
    categories: [],
    sizes: [],
    colors: [],
    sort: 'best_selling',
    page: 1,
    limit: 12,
  });
  assert.equal(realSalesRes.bestSellingDataAvailable, true);
  assert.ok((realSalesRes.items[0].total_sold_count ?? 0) >= (realSalesRes.items[1].total_sold_count ?? 0));
});

test('Phase 1.3: Predictive search returns matching products/counts & manages recent searches', async (t) => {
  // This case asserts merino in PRODUCT_FIXTURES. A running development
  // catalog may legitimately have no merino, so exercise local fallback.
  t.mock.method(globalThis, 'fetch', async () => { throw new TypeError('offline'); });
  mockStorage.clear();
  saveRecentSearch('merino');
  saveRecentSearch('trench');
  assert.deepEqual(getRecentSearches(), ['trench', 'merino']);

  const hit = await searchCatalogSuggestions('merino', 5);
  assert.equal(hit.usingFallback, true);
  assert.ok(hit.products.length > 0);
  assert.ok(hit.totalMatches >= hit.products.length);

  const empty = await searchCatalogSuggestions('zzzzunmatched999', 5);
  assert.equal(empty.products.length, 0);
  assert.equal(empty.totalMatches, 0);

  clearRecentSearches();
  assert.deepEqual(getRecentSearches(), []);

  const dropdownHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(PredictiveSearchDropdown, {
        query: '',
        open: true,
        activeIndex: -1,
        onPickQueryText: () => {},
        onSelectDestination: () => {},
      }),
    ),
  );
  assert.equal(dropdownHtml.includes('Popular Silhouettes'), true);
});

test('Phase 1.4: CollectionPage syncs filter chips from URL parameters cleanly', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/collections/all?category=outerwear&in_stock=true&sort=price_desc'] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(CollectionPage, { collectionKey: 'all' }),
      ),
    ),
  );
  assert.equal(html.includes('Category: outerwear'), true);
  assert.equal(html.includes('In Stock Only'), true);
  assert.equal(html.includes('Clear All'), true);
});

test('Predictive search respects an empty successful catalog result', async (t) => {
  t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL) => {
    const url = new URL(String(input));
    assert.equal(url.searchParams.get('q'), 'merino');
    return Response.json({success:true, data:{items:[]}, meta:{total:0}, error:null});
  });
  const result = await searchCatalogSuggestions('merino', 5);
  assert.equal(result.usingFallback, false);
  assert.equal(result.totalMatches, 0);
  assert.deepEqual(result.products, []);
});
