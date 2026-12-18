import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// Minimal global shims for Node SSR test execution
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

import { ProductCard } from '@/components/catalog/ProductCard';
import { ProductQuickViewModal } from '@/components/catalog/ProductQuickViewModal';
import { CategoryGridBand } from '@/components/home/CategoryGridBand';
import { DealsPedestalStrip } from '@/components/home/DealsPedestalStrip';
import { ProductListingBand } from '@/components/home/ProductListingBand';
import { SizeMatrixBand } from '@/components/home/SizeMatrixBand';
import { ValueStripBand } from '@/components/home/ValueStripBand';
import { MobileBottomNav } from '@/components/layout/MobileBottomNav';
import { DEALS_PEDESTAL_FIXTURES, PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { StorefrontProvider } from '@/context/StorefrontContext';

test('1. MobileBottomNav renders 5 primary tabs on standard routes and hides cleanly on /checkout', () => {
  const homeHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(StorefrontProvider, null, React.createElement(MobileBottomNav)),
      ),
    ),
  );
  assert.equal(homeHtml.includes('data-testid="mobile-bottom-nav"'), true);

  const checkoutHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/checkout'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(StorefrontProvider, null, React.createElement(MobileBottomNav)),
      ),
    ),
  );
  assert.equal(checkoutHtml.includes('data-testid="mobile-bottom-nav"'), false);
});

test('2. ProductCard renders touch-friendly mobile size strip, Quick View trigger, Wishlist & rounded CTA', () => {
  const product = PRODUCT_FIXTURES[0];
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(StorefrontProvider, null, React.createElement(ProductCard, { product })),
    ),
  );

  assert.equal(html.includes(product.title), true);
  assert.equal(html.includes(`Quick view ${product.title}`), true);
  assert.equal(html.includes(`Select size ${product.available_sizes[0]} for ${product.title}`), true);
  assert.equal(html.includes(`Add ${product.title} to bag`), true);
  assert.equal(html.includes('rounded-full'), true);

  const quickViewHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(ProductQuickViewModal, { product, onClose: () => {} }),
      ),
    ),
  );
  assert.equal(quickViewHtml.includes('QUICK VIEW //'), true);
  assert.equal(quickViewHtml.includes('Full Product Details &amp; Fit Assistant'), true);
});

test('3. Homepage bands use responsive mobile horizontal snap carousels, asymmetric category bento, and New Drop presentation', () => {
  const dealsHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(DealsPedestalStrip, { deals: DEALS_PEDESTAL_FIXTURES, loading: false }),
    ),
  );
  assert.equal(dealsHtml.includes('snap-x snap-mandatory'), true);
  assert.equal(dealsHtml.includes('Winterwear &amp; Live Drops'), true);

  const catHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(CategoryGridBand),
    ),
  );
  assert.equal(catHtml.includes('Shop by Category'), true);
  assert.equal(catHtml.includes('col-span-2 aspect-[16/10]'), true);
  assert.equal(catHtml.includes('lg:grid-cols-2 lg:auto-rows-[255px]'), true);
  assert.equal(catHtml.includes('data-desktop-role="featured-left"'), true);
  assert.equal(catHtml.includes('data-desktop-role="stacked-right"'), true);
  assert.equal(catHtml.includes('lg:aspect-[4/4]'), false);
  assert.equal(catHtml.includes('href="/collections/all?category=streetwear"'), true);
  assert.equal(catHtml.includes('href="/collections/all?category=knitwear"'), true);
  assert.equal(catHtml.includes('href="/collections/all?category=trousers"'), true);
  assert.equal(catHtml.includes('href="/collections/all?category=outerwear"'), true);
  assert.equal(catHtml.includes('href="/collections/all?category=accessories"'), true);
  assert.equal(catHtml.includes('href="/collections/new-drops"'), true);

  const listingHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(ProductListingBand, {
          products: PRODUCT_FIXTURES.slice(0, 12),
          loading: false,
          selectedCategory: 'all',
          onSelectCategory: () => {},
          onClearSize: () => {},
          sort: 'featured',
          onChangeSort: () => {},
        }),
      ),
    ),
  );
  assert.equal(listingHtml.includes('WINTER SALE PRIVILEGE'), false, 'Duplicate Winter Sale strip removed from ProductListingBand');
  assert.equal(listingHtml.includes('SWIPE NEW DROPS'), true);
  assert.equal(listingHtml.includes('New Drop &amp; Ready Catalog'), true);

  const sizeHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(SizeMatrixBand, { onSelectSize: () => {} }),
    ),
  );
  assert.equal(sizeHtml.includes('Shop By Size'), true);

  const valueHtml = renderToStaticMarkup(
    React.createElement(ValueStripBand),
  );
  assert.equal(valueHtml.includes('GARMENT DETAILS'), true);
  assert.equal(valueHtml.includes('340–560 GSM TEXTILES'), false);
});
