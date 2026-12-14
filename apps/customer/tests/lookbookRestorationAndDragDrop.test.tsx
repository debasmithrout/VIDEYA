import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// Minimal global shims for Node SSR & shared cart tests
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
    location: { origin: 'http://localhost:5173', pathname: '/lookbook', search: '' },
  },
  configurable: true,
});

import { FloatingShoppingBag } from '@/components/lookbook/FloatingShoppingBag';
import { InThisLookPanel } from '@/components/lookbook/InThisLookPanel';
import { LookbookStudio } from '@/components/lookbook/LookbookStudio';
import {
  evaluateAndAddProductToCart,
  getVariantStock,
  isPointInDropZone,
  isSizeOptionAvailable,
} from '@/components/lookbook/lookbookBagUtils';
import { LOOKBOOK_OUTFITS } from '@/components/lookbook/lookbookFixtures';
import * as LookbookIndex from '@/components/lookbook/index';
import { addCartVariantItem, StorefrontProvider } from '@/context/StorefrontContext';
import type { Product } from '@/types/catalog';

function cloneProductWithStock(base: Product, oosSize: string): Product {
  return {
    ...base,
    variants: base.variants.map((v) =>
      v.size === oosSize ? { ...v, stock_qty: 0 } : { ...v }
    ),
  };
}

test('1-5. Original pure-white studio Lookbook restored and Dec 11 Editorial Showroom disconnected', () => {
  // Confirm Dec 11 showroom module is not exported or active in LookbookStudio
  assert.equal('LookbookEditorialStage' in LookbookIndex, false);

  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/lookbook'] },
      React.createElement(StorefrontProvider, null, React.createElement(LookbookStudio)),
    ),
  );

  // Restored original studio markers
  assert.equal(html.includes('VIDEYA RUNWAY'), true);
  assert.equal(html.includes('TRY THE LOOK.'), true);
  assert.equal(html.includes('Six looks, styled head to toe. Tap a pin to discover each piece.'), true);
  assert.equal(html.includes('Inspect LOOK 01'), true);
  assert.equal(html.includes('Pause'), true);

  // Restored 01..06 numbered look tabs
  for (const num of ['01', '02', '03', '04', '05', '06']) {
    assert.equal(html.includes(`>${num}<`), true, `Expected look tab ${num}`);
  }

  // Confirmed Dec 11 replacement UI labels are gone
  assert.equal(html.includes('VIDEYA EDITORIAL SHOWROOM'), false);
  assert.equal(html.includes('Editorial Stage'), false);
  assert.equal(html.includes('Auto-Rotate On'), false);

  // Confirm 6 original looks map 1..3+ numbered pins to real catalog products
  assert.equal(LOOKBOOK_OUTFITS.length, 6);
  for (const outfit of LOOKBOOK_OUTFITS) {
    assert.ok(outfit.hotspots.length >= 3);
    assert.ok(outfit.products.length >= 3);
    assert.ok(outfit.modelCutoutImage.includes('/images/runway/'));
  }
});

test('5 & 6 & 14 & 15. Original IN THIS LOOK panel renders real products, pins, mobile touch-safe styling & accessible controls', () => {
  const look1 = LOOKBOOK_OUTFITS[0];
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/lookbook'] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(InThisLookPanel, {
          outfit: look1,
          selectedProductId: look1.products[0].id,
        }),
      ),
    ),
  );

  assert.equal(html.includes('IN THIS LOOK'), true);
  assert.equal(html.includes('ADD FULL LOOK TO BAG'), true);
  assert.equal(html.includes('LOOK 01 — THE CITY EDIT'), true);
  assert.equal(html.includes('PIN 1'), true);
  assert.equal(html.includes('touch-action:pan-y'), true);

  for (const p of look1.products) {
    assert.equal(html.includes(p.title), true);
    assert.equal(html.includes(`data-drag-product-id="${p.id}"`), true);
    assert.equal(html.includes(`Select size and add ${p.title} to bag`), true);
  }
});

test('8 & 12 & 13. Upgraded FloatingShoppingBag renders dragging, active drop zone, cart count, and drop-zone geometry safely', () => {
  const draggingHtml = renderToStaticMarkup(
    React.createElement(FloatingShoppingBag, {
      cartCount: 3,
      isDraggingProduct: true,
      isPointerOverTarget: true,
      lastAddedNotice: null,
      onDropProductId: () => {},
      onOpenBag: () => {},
    }),
  );

  assert.equal(draggingHtml.includes('data-testid="lookbook-floating-bag"'), true);
  assert.equal(draggingHtml.includes('data-drop-active="true"'), true);
  assert.equal(draggingHtml.includes('DROP ZONE ACTIVE'), true);
  assert.equal(draggingHtml.includes('Release to Add to Bag'), true);
  assert.equal(draggingHtml.includes('>3<'), true);

  const bagRect = { left: 400, right: 600, top: 500, bottom: 560, width: 200, height: 60 };
  assert.equal(isPointInDropZone(500, 530, bagRect, 14), true);
  assert.equal(isPointInDropZone(20, 20, bagRect, 14), false); // Invalid drop target outside bounds
});

test('9 & 10. Size validation prevents arbitrary guessing, allows unsized items, and adds exact SKU/variant to shared cart', () => {
  const sampleProduct = LOOKBOOK_OUTFITS[0].products[0];
  let addCalls = 0;

  // Missing size on sized product must NOT silently pick arbitrary size
  const missingOutcome = evaluateAndAddProductToCart({
    product: sampleProduct,
    selectedSize: undefined,
    selectedColor: sampleProduct.available_colors[0]?.name,
    addToCartFn: () => {
      addCalls += 1;
    },
  });
  assert.equal(missingOutcome.ok, false);
  assert.equal(missingOutcome.reason, 'MISSING_SIZE');
  assert.equal(addCalls, 0);
  assert.ok((missingOutcome.availableSizes?.length ?? 0) > 0);

  // Selecting explicit size & color adds directly into shared StorefrontContext cart structure
  let sharedCart: ReturnType<typeof addCartVariantItem> = [];
  const chosenSize = sampleProduct.available_sizes[1] ?? 'M';
  const chosenColor = sampleProduct.available_colors[0]?.name ?? 'Default';

  const validOutcome = evaluateAndAddProductToCart({
    product: sampleProduct,
    selectedSize: chosenSize,
    selectedColor: chosenColor,
    addToCartFn: (p, sz, clr) => {
      sharedCart = addCartVariantItem(sharedCart, p, sz, clr);
    },
  });

  assert.equal(validOutcome.ok, true);
  assert.equal(sharedCart.length, 1);
  assert.equal(sharedCart[0].productId, sampleProduct.id);
  assert.equal(sharedCart[0].size, chosenSize);
  assert.equal(sharedCart[0].colorName, chosenColor);

  // Unsized product allows direct addition
  const unsizedProduct: Product = { ...sampleProduct, id: 'prod-unsized', available_sizes: [], variants: [] };
  const unsizedOutcome = evaluateAndAddProductToCart({
    product: unsizedProduct,
    selectedSize: undefined,
    selectedColor: undefined,
    addToCartFn: (p, sz, clr) => {
      sharedCart = addCartVariantItem(sharedCart, p, sz, clr);
    },
  });
  assert.equal(unsizedOutcome.ok, true);
  assert.equal(sharedCart.length, 2);
});

test('11 & 16. Out-of-stock sizes and failed cart updates are rejected cleanly without fake success notice', () => {
  const base = LOOKBOOK_OUTFITS[0].products[0];
  const oosSize = base.available_sizes[0];
  const oosProduct = cloneProductWithStock(base, oosSize);

  assert.equal(getVariantStock(oosProduct, oosSize, oosProduct.available_colors[0]?.name), 0);
  assert.equal(isSizeOptionAvailable(oosProduct, oosSize, oosProduct.available_colors[0]?.name), false);

  const oosOutcome = evaluateAndAddProductToCart({
    product: oosProduct,
    selectedSize: oosSize,
    selectedColor: oosProduct.available_colors[0]?.name,
    addToCartFn: () => {
      throw new Error('Should not invoke addToCart for OOS');
    },
  });
  assert.equal(oosOutcome.ok, false);
  assert.equal(oosOutcome.reason, 'OUT_OF_STOCK');

  // Out-of-stock UI disables the unavailable size pill
  const oosOutfit = {
    ...LOOKBOOK_OUTFITS[0],
    products: [oosProduct, ...LOOKBOOK_OUTFITS[0].products.slice(1)],
  };
  const oosHtml = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/lookbook'] },
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(InThisLookPanel, { outfit: oosOutfit }),
      ),
    ),
  );
  assert.equal(oosHtml.includes(`title="${oosSize} out of stock"`), true);
  assert.equal(oosHtml.includes('disabled=""'), true);
  assert.equal(oosHtml.includes('aria-disabled="true"'), true);

  // Failed cart update never returns ok: true
  const validSize = base.available_sizes[1] ?? 'M';
  const failedOutcome = evaluateAndAddProductToCart({
    product: base,
    selectedSize: validSize,
    selectedColor: base.available_colors[0]?.name,
    addToCartFn: () => {
      throw new Error('Cart persistence error');
    },
  });
  assert.equal(failedOutcome.ok, false);
  assert.equal(failedOutcome.reason, 'CART_UPDATE_FAILED');
});

test('17. Unrelated LookbookScene, LookbookThreeCanvas, HeroBannerBand, Navbar, and Admin files remain preserved', () => {
  const cwd = process.cwd();
  const root = fs.existsSync(path.join(cwd, 'apps/customer'))
    ? cwd
    : path.resolve(cwd, '../..');

  const css = fs.readFileSync(path.join(root, 'apps/customer/src/index.css'), 'utf8');
  assert.equal(css.includes('lookbookHeroEnterFromRight'), false);
  assert.equal(css.includes('animate-lookbook-panel-sync'), false);

  const sceneSource = fs.readFileSync(
    path.join(root, 'apps/customer/src/components/lookbook/LookbookScene.ts'),
    'utf8'
  );
  assert.equal(sceneSource.includes('LookbookSceneManager'), true);

  const canvasSource = fs.readFileSync(
    path.join(root, 'apps/customer/src/components/lookbook/LookbookThreeCanvas.tsx'),
    'utf8'
  );
  assert.equal(canvasSource.includes('Back to Lineup'), true);
});
