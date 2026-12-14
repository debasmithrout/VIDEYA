import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

import {
  HERO_ROTATION_INTERVAL_MS,
  HERO_SLIDES,
  HeroBannerBand,
} from '@/components/home/HeroBannerBand';
import { Navbar } from '@/components/layout/Navbar';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { StorefrontProvider } from '@/context/StorefrontContext';

test('1. Top announcement bar is completely removed from Navbar while keeping navigation intact', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(StorefrontProvider, null, React.createElement(Navbar)),
      ),
    ),
  );

  assert.equal(html.includes('LIMITED TIME OFFER'), false);
  assert.equal(html.includes('UP TO 30% OFF SELECTED STYLES'), false);
  assert.equal(html.includes('SHOP NOW'), false);

  assert.equal(html.includes('VIDEYA'), true);
  assert.equal(html.includes('New Drops'), true);
  assert.equal(html.includes('/collections/deals'), true);
  assert.equal(html.includes('/lookbook'), true);
});

test('2. HeroBannerBand configures 4-second to 5-second auto-rotation across verified campaign assets', () => {
  assert.ok(HERO_SLIDES.length >= 3, 'Hero carousel must include at least 3 slides');
  assert.ok(
    HERO_ROTATION_INTERVAL_MS >= 4000 && HERO_ROTATION_INTERVAL_MS <= 5000,
    `Expected rotation interval 4000-5000ms, received ${HERO_ROTATION_INTERVAL_MS}`,
  );

  const directPublic = path.resolve(process.cwd(), 'public');
  const publicDir = fs.existsSync(directPublic)
    ? directPublic
    : path.resolve(process.cwd(), 'apps/customer/public');
  for (const slide of HERO_SLIDES) {
    const assetPath = path.join(publicDir, slide.src.replace(/^\//, ''));
    assert.equal(
      fs.existsSync(assetPath),
      true,
      `Missing hero slide asset on disk: ${assetPath}`,
    );
  }
});

test('3. HeroBannerBand merges Winter Sale cleanly, removes top badge pill, and preserves all hero CTAs', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(HeroBannerBand),
    ),
  );

  // All slides render stacked without layout shifts; only first is active initially
  for (let i = 0; i < HERO_SLIDES.length; i++) {
    const slide = HERO_SLIDES[i];
    assert.equal(html.includes(slide.src), true);
    assert.equal(
      html.includes(`data-hero-slide="${slide.id}" data-active="${i === 0 ? 'true' : 'false'}"`),
      true,
    );
    assert.equal(html.includes(`Show slide ${i + 1} of ${HERO_SLIDES.length}`), true);
  }

  // Preserved copy & destinations
  assert.equal(html.includes('The State of'), true);
  assert.equal(html.includes('Being Ready.'), true);
  assert.equal(html.includes('Explore Collection'), true);
  assert.equal(html.includes('href="/collections/all"'), true);
  assert.equal(html.includes('Shop Men&#x27;s Archive') || html.includes("Shop Men's Archive"), true);
  assert.equal(html.includes('href="/men-all-products"'), true);
  assert.equal(html.includes('AW26 CAMPAIGN'), true);
  assert.equal(html.includes('VIEW LOOKBOOK'), true);
  assert.equal(html.includes('href="/lookbook"'), true);

  // Winter Sale merged cleanly inside hero AFTER H1 (not a floating badge before H1), linked to /collections/deals
  const h1Pos = html.indexOf('<h1');
  const winterSalePos = html.indexOf('WINTER SALE');
  assert.ok(h1Pos !== -1 && winterSalePos !== -1 && winterSalePos > h1Pos, 'Winter Sale must sit cleanly beneath H1 rather than as a separate badge above it');
  assert.equal(html.includes('href="/collections/deals"'), true);
  assert.equal(html.includes('Shop Sale'), true);
  assert.equal(html.includes('LIMITED TIME — UP TO 30% OFF SELECTED STYLES'), true);
});
