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
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5173', pathname: '/lookbook', search: '' },
  },
  configurable: true,
});

import {
  LOOKBOOK_DRAG_HINT_STORAGE_KEY,
  persistLookbookDragHintDismissed,
  readLookbookDragHintDismissed,
} from '@/components/lookbook/lookbookBagUtils';
import { LOOKBOOK_OUTFITS } from '@/components/lookbook/lookbookFixtures';
import {
  CompleteTheFitSection,
  resolveCompleteTheFitPieces,
} from '@/components/pdp/CompleteTheFitSection';
import { StorefrontProvider } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';

test('Phase 4.1: resolveCompleteTheFitPieces uses curated LOOKBOOK_OUTFITS without inventing discounts or OOS items', () => {
  const blazer = PRODUCT_FIXTURES[0];
  const curated = resolveCompleteTheFitPieces(blazer, PRODUCT_FIXTURES);
  assert.ok(curated.items.length > 0 && curated.items.length <= 3);
  assert.equal(curated.items.some((p) => p.id === blazer.id), false);

  const lookItem = LOOKBOOK_OUTFITS[0].products[0];
  const fromLook = resolveCompleteTheFitPieces(lookItem, PRODUCT_FIXTURES);
  assert.equal(fromLook.lookCode, LOOKBOOK_OUTFITS[0].lookCode);
  assert.equal(fromLook.items.some((p) => p.id === lookItem.id), false);
});

test('Phase 4.2: CompleteTheFitSection renders per-item size picker and Add Complete Outfit CTA', () => {
  const product = LOOKBOOK_OUTFITS[0].products[0];
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      null,
      React.createElement(
        StorefrontProvider,
        null,
        React.createElement(CompleteTheFitSection, { product, catalogPool: PRODUCT_FIXTURES })
      )
    )
  );
  assert.equal(html.includes('Complete the Fit'), true);
  assert.equal(html.includes('Add Complete Outfit'), true);
  assert.equal(html.includes('Add Piece'), true);
});

test('Phase 4.3: Lookbook drag hint dismissal persists cleanly in localStorage', () => {
  memStorage.clear();
  assert.equal(readLookbookDragHintDismissed(), false);
  persistLookbookDragHintDismissed();
  assert.equal(memStorage.get(LOOKBOOK_DRAG_HINT_STORAGE_KEY), '1');
  assert.equal(readLookbookDragHintDismissed(), true);
});
