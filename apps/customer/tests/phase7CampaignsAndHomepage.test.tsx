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

import { StorefrontProvider } from '@/context/StorefrontContext';
import { CustomerAuthProvider } from '@/context/CustomerAuthContext';
import { HomePage } from '@/pages/HomePage';
import {
  type HomepageCampaignSlide,
  MAX_HERO_CAMPAIGN_SLIDES,
  selectActivePublicHeroSlides,
} from '@/services/campaignService';

const SAMPLE_CAMPAIGNS: HomepageCampaignSlide[] = [
  {
    id: 'cmp-draft',
    name: 'Secret Draft',
    desktopBannerUrl: '/images/hero-sale-campaign.jpg',
    mobileBannerUrl: '/images/hero-sale-campaign.jpg',
    headline: 'Hidden Draft',
    supportingText: 'Must never publish',
    ctaLabel: 'Shop',
    ctaDestination: '/collections/all',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 99,
    status: 'draft',
  },
  {
    id: 'cmp-paused',
    name: 'Paused Slide',
    desktopBannerUrl: '/images/hero-campaign-transit.jpg',
    mobileBannerUrl: '/images/hero-campaign-transit.jpg',
    headline: 'Paused',
    supportingText: 'Must never publish',
    ctaLabel: 'Shop',
    ctaDestination: '/collections/all',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 80,
    status: 'paused',
  },
  {
    id: 'cmp-expired',
    name: 'Expired Slide',
    desktopBannerUrl: '/images/hero-campaign-transit.jpg',
    mobileBannerUrl: '/images/hero-campaign-transit.jpg',
    headline: 'Expired',
    supportingText: 'Must never publish',
    ctaLabel: 'Shop',
    ctaDestination: '/collections/all',
    startDateIst: '2025-01-01T00:00:00Z',
    endDateIst: '2025-12-31T23:59:59Z',
    priority: 90,
    status: 'published',
  },
  {
    id: 'cmp-live-1',
    name: 'Live 1',
    desktopBannerUrl: '/images/hero-sale-campaign.jpg',
    mobileBannerUrl: '/images/hero-sale-campaign.jpg',
    headline: 'Active Drop 1',
    supportingText: 'Winter outerwear',
    ctaLabel: 'Shop Drops',
    ctaDestination: '/collections/new-drops',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 10,
    status: 'published',
  },
  {
    id: 'cmp-live-2',
    name: 'Live 2',
    desktopBannerUrl: '/images/hero-campaign-transit.jpg',
    mobileBannerUrl: '/images/hero-campaign-transit.jpg',
    headline: 'Active Drop 2',
    supportingText: 'Transit tailoring',
    ctaLabel: 'Shop Tailoring',
    ctaDestination: '/collections/tailoring',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 50,
    status: 'published',
  },
  {
    id: 'cmp-live-3',
    name: 'Live 3',
    desktopBannerUrl: '/images/hero-campaign-streetwear.jpg',
    mobileBannerUrl: '/images/hero-campaign-streetwear.jpg',
    headline: 'Active Drop 3',
    supportingText: '520GSM Streetwear',
    ctaLabel: 'Shop Streetwear',
    ctaDestination: '/collections/streetwear',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 30,
    status: 'published',
  },
  {
    id: 'cmp-live-4',
    name: 'Live 4 Over Cap',
    desktopBannerUrl: '/images/cat-tailoring.jpg',
    mobileBannerUrl: '/images/cat-tailoring.jpg',
    headline: 'Active Drop 4',
    supportingText: 'Should be capped at 3',
    ctaLabel: 'Explore',
    ctaDestination: '/collections/all',
    startDateIst: '2026-01-01T00:00:00Z',
    endDateIst: '2027-01-01T00:00:00Z',
    priority: 5,
    status: 'published',
  },
];

test('Phase 7.1: selectActivePublicHeroSlides filters drafts/paused/expired, sorts by priority, and caps at 3 slides', () => {
  const nowMs = Date.parse('2026-12-13T10:00:00Z');
  const active = selectActivePublicHeroSlides(SAMPLE_CAMPAIGNS, nowMs);

  assert.equal(active.length, MAX_HERO_CAMPAIGN_SLIDES);
  assert.equal(active.length, 3);
  assert.deepEqual(
    active.map((c) => c.id),
    ['cmp-live-2', 'cmp-live-3', 'cmp-live-1']
  );
  assert.equal(active.some((c) => c.id === 'cmp-draft'), false);
  assert.equal(active.some((c) => c.id === 'cmp-paused'), false);
  assert.equal(active.some((c) => c.id === 'cmp-expired'), false);
});

test('Phase 7.2: HomePage renders sections 1-4 consecutively (Hero -> TRY THE LOOK -> Winterwear & Live Drops -> Sequential Release Windows) without removing downstream bands', () => {
  const html = renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: ['/'] },
      React.createElement(
        CustomerAuthProvider,
        null,
        React.createElement(StorefrontProvider, null, React.createElement(HomePage))
      )
    )
  );

  const heroPos = html.indexOf('aria-label="VIDEYA Winter Campaign Hero"');
  const lookbookPos = html.indexOf('id="lookbook-studio"');
  const tryTheLookPos = html.indexOf('TRY THE LOOK.');
  const winterwearPos = html.indexOf('id="deals-pedestal-heading"');
  const flipDeckPos = html.indexOf('h-[520px] bg-white/10');
  const categoryPos = html.indexOf('Shop by Category');
  const sizeMatrixPos = html.indexOf('Shop By Size');
  const listingPos = html.indexOf('New Drop &amp; Ready Catalog');
  const galleryPos = html.indexOf('id="style-gallery"');
  const valuePos = html.indexOf('340–560 GSM TEXTILES');

  assert.ok(heroPos > -1, 'HeroBannerBand must render');
  assert.ok(lookbookPos > heroPos && tryTheLookPos > lookbookPos, 'TRY THE LOOK must appear directly after HeroBannerBand');
  assert.ok(winterwearPos > tryTheLookPos, 'Winterwear & Live Drops must appear after TRY THE LOOK');
  assert.ok(flipDeckPos > winterwearPos, 'Sequential Release Windows (FlipWindowDeck) must appear after Winterwear & Live Drops');
  assert.ok(categoryPos > flipDeckPos, 'CategoryGridBand must appear after Sequential Release Windows (nothing inserted between 1-4)');
  assert.ok(sizeMatrixPos > categoryPos, 'SizeMatrixBand preserved');
  assert.ok(listingPos > sizeMatrixPos, 'ProductListingBand preserved');
  assert.equal(galleryPos, -1, 'StyleGallerySection deferred cleanly in v1.0');
  assert.ok(valuePos > listingPos, 'ValueStripBand preserved');
});
