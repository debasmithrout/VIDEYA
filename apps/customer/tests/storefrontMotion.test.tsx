import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import { HeroBannerBand, HERO_SLIDES } from '../src/components/home/HeroBannerBand';
import { OrderFeedback, paymentOutcome } from '../src/components/checkout/OrderFeedback';
import { registrationNotice } from '../src/components/common/Feedback';
import { timeRemaining } from '../src/components/home/ReleaseClock';
import { getVariantStock } from '../src/components/lookbook/lookbookBagUtils';
import { LOOKBOOK_OUTFITS } from '../src/components/lookbook/lookbookFixtures';

test('only the first stacked campaign requests media before it is ready', () => {
  const html = renderToStaticMarkup(<MemoryRouter><HeroBannerBand /></MemoryRouter>);
  const slides = html.match(/<picture>[\s\S]*?<\/picture>/g) ?? [];
  assert.equal(slides.length, HERO_SLIDES.length);
  assert.ok(slides[0].includes(' src="' + HERO_SLIDES[0].src + '"'));
  assert.ok(slides[0].includes(HERO_SLIDES[0].webpSrc!));
  for (const slide of slides.slice(1)) assert.doesNotMatch(slide, /\ssrc(?:set)?=/i);
});

test('verification requires paid status, confirmation and the requested order', () => {
  const response = { orderId:'a', orderNumber:'1', invoiceNumber:null, orderStatus:'confirmed',
    paymentStatus:'paid', verified:true };
  assert.equal(paymentOutcome(response,'a'),'payment_successful');
  assert.throws(() => paymentOutcome(response,'b'));
  assert.equal(paymentOutcome({...response, verified:false},'a'),'payment_pending');
  for (const status of ['pending', 'refunded', 'unknown', 'refund_required']) {
    assert.equal(paymentOutcome({...response, paymentStatus:status},'a'),'payment_pending');
  }
  for (const status of ['cancelled','failed','canceled']) {
    assert.equal(paymentOutcome({...response, paymentStatus:status},'a'),'payment_failed');
  }
});

test('only online confirmation draws the paid check', () => {
  const props = {cod:false, cancelled:false, verifying:false};
  const render = (overrides: Partial<React.ComponentProps<typeof OrderFeedback>>) =>
    renderToStaticMarkup(<OrderFeedback state="payment_successful" {...props} {...overrides} />);
  assert.match(render({}), /order-check/);
  assert.match(render({cod:true, state:'order_created_pending_confirm'}),/Cash on delivery/);
  assert.match(render({state:'payment_failed', cancelled:true}),/Payment cancelled/);
  assert.match(render({state:'payment_failed'}),/Payment failed/);
  assert.match(render({verifying:true}),/Verifying payment/);
  assert.match(render({state:'payment_pending'}), /verification pending/);
  for (const state of ['payment_failed','order_creation_failed','order_created_pending_confirm','payment_pending'] as const) {
    assert.doesNotMatch(render({state}), /order-check/);
  }
  assert.doesNotMatch(render({cod:true}), /order-check/);
});

test('verification pending suppresses registration welcome', () => {
  assert.equal(registrationNotice('Local Shopper',true), null);
  assert.equal(registrationNotice('Local Shopper',false), 'Account created. Welcome, Local.');
});

test('countdown never invents a deadline or advances release status', () => {
  const now = Date.parse('2027-01-01T00:00:00Z');
  assert.equal(timeRemaining('2027-01-02T06:31:05+05:30',now),'1d 01:01:05');
  for (const date of ['2027-01-01T00:00:00Z','2027-01-02','later','2026-12-05T00:00:00Z']) {
    assert.equal(timeRemaining(date,now),null);
  }
});

test('a sold or missing colour cannot borrow inventory from a different variant', () => {
  const product = LOOKBOOK_OUTFITS[0].products[0];
  const variant = product.variants[0];
  assert.ok(variant);
  assert.equal(getVariantStock(product,variant.size,'unknown-colour'),0);
});
