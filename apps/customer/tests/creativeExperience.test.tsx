import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { FlipWindowDeck } from '../src/components/home/FlipWindowDeck';
import { DealsPedestalStrip } from '../src/components/home/DealsPedestalStrip';
import { FLIP_WINDOW_FIXTURES, DEALS_PEDESTAL_FIXTURES } from '../src/data/catalogFixtures';
import { settleTilt } from '../src/components/lookbook/bagGesture';
import { OrderFeedback } from '../src/components/checkout/OrderFeedback';
import { HeroBannerBand } from '../src/components/home/HeroBannerBand';

const render = (element: React.ReactElement) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);

test('drag lean is bounded, damps at rest and stops on reduced motion or entry', () => {
  let angle = 0;
  for (let i = 0; i < 60; i++) angle = settleTilt(angle, 1000, false);
  assert.ok(angle > 0 && angle <= 6);
  assert.equal(settleTilt(angle, -500, true), 0);
  assert.ok(settleTilt(0, -20, false) < 0);
  for (let i = 0; i < 15; i++) angle = settleTilt(angle, 0, false);
  assert.ok(Math.abs(angle) < .01);
});

test('archive still has numbered navigation and collection links without fixture urgency', () => {
  const html = render(<FlipWindowDeck windows={FLIP_WINDOW_FIXTURES} editorial />);
  assert.ok(html.includes('Release schedule unavailable'));
  assert.equal((html.match(/class="window-tab"/g) ?? []).length, FLIP_WINDOW_FIXTURES.length);
  assert.ok(html.includes(FLIP_WINDOW_FIXTURES[0].target_route.replaceAll('&', '&amp;')));
  assert.doesNotMatch(html, /PIECES LEFT|LIVE NOW|DISPATCHING|READY TO SHIP|PRIORITY RESERVE|ALLOCATED SIZES|role="timer"/i);
});

test('live timeline retains backend status and release time', () => {
  const window = {...FLIP_WINDOW_FIXTURES[0], deal_badge: 'LIVE', release_date_label: '22 Mar 2099',
    schedule:{phase:'live' as const, launch:'2026-01-01T12:00:00Z',end:'2099-03-22T12:00:00Z'}};
  const html = render(<FlipWindowDeck windows={[window]} />);
  assert.match(html, /data-phase="live"/);
  assert.match(html, /Ends in/);
  assert.doesNotMatch(html, /DESIGN PREVIEW/);
});

test('winter editorial previews retain the shop and spec controls without shipping promises', () => {
  const html = render(<DealsPedestalStrip deals={DEALS_PEDESTAL_FIXTURES} editorial />);
  assert.match(html,/Shop All Winterwear/);
  assert.match(html,/SPEC/);
  assert.doesNotMatch(html,/READY DISPATCH|READY TO SHIP|LIMITED BATCH|24H Express/i);
});

test('only the confirmed online variant receives the payment seal', () => {
  const feedback = (cod:boolean, verifying:boolean, cancelled:boolean) =>
    render(<OrderFeedback state={cancelled ? 'payment_failed' : 'payment_successful'}
      cod={cod} verifying={verifying} cancelled={cancelled} />);
  assert.match(feedback(false,false,false), /paid-seal/);
  for (const variant of [feedback(true,false,false),feedback(false,true,false),feedback(false,false,true)]) {
    assert.doesNotMatch(variant,/paid-seal/);
  }
});

test('campaign keeps independent slide buttons and navigable actions', () => {
  const html = render(<HeroBannerBand />);
  assert.match(html, /THE NEXT DIMENSION/);
  assert.match(html, /Pause campaign rotation/);
  for (const path of ['/collections/all','/men-all-products','/collections/deals','/lookbook']) {
    assert.ok(html.includes('href="' + path + '"'));
  }
});

test('the campaign opens with a responsive local portrait and the original mark', () => {
  const html = render(<HeroBannerBand />);
  assert.match(html, /look-05-cutout-512.webp/);
  assert.match(html, /look-05-cutout-848.webp/);
  assert.match(html, /videya-wordmark-ivory.png/);
  assert.match(html, /data-hero-slide="runway-cover" data-active="true"/);
  assert.doesNotMatch(html, /\.mp4|novaire/i);
});

test('editorial categories never manufacture a purchasable product', () => {
  const html = render(<DealsPedestalStrip deals={DEALS_PEDESTAL_FIXTURES} editorial />);
  assert.doesNotMatch(html, /winter-tools|Choose options and add|aria-label="Wishlist/);
  assert.equal((html.match(/class="winter-model"/g) ?? []).length, 4);
  for (const deal of DEALS_PEDESTAL_FIXTURES.slice(0,4)) {
    assert.ok(html.includes(deal.target_route.replaceAll('&', '&amp;')));
  }
});
