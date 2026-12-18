import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pauseCampaign, HERO_ROTATION_INTERVAL_MS } from '../src/components/home/HeroBannerBand';
import { cardMedia, needsSelection, confirmedAdd } from '../src/components/catalog/shopping';
import { PRODUCT_FIXTURES } from '../src/data/catalogFixtures';

test('a ready campaign resumes only on a visible, unpaused page', () => {
  assert.ok(HERO_ROTATION_INTERVAL_MS >= 5000 && HERO_ROTATION_INTERVAL_MS <= 7000);
  assert.equal(pauseCampaign(false,false,false,false,true,true),false);
  assert.equal(pauseCampaign(true,false,false,false,true,true),true);
  assert.equal(pauseCampaign(false,false,false,false,false,true),true);
  assert.equal(pauseCampaign(false,false,false,false,true,false),true);
});

test('pointer, keyboard focus and reduced motion independently stop rotation', () => {
  assert.ok(pauseCampaign(false,true,false,false,true,true));
  assert.ok(pauseCampaign(false,false,true,false,true,true));
  assert.ok(pauseCampaign(false,false,false,true,true,true));
});

test('empty media and duplicate URLs never produce an alternate', () => {
  assert.equal(cardMedia([]).primaryImage,undefined);
  const first = PRODUCT_FIXTURES[0].images[0];
  assert.equal(cardMedia([first,first]).secondaryImage,undefined);
  const alternate = {...first,public_id:'alternate',is_primary:false};
  assert.equal(cardMedia([first,alternate]).secondaryImage,alternate);
});

test('quick add requires a size and a real choice of colour', () => {
  const p = PRODUCT_FIXTURES.find(item => item.available_sizes.length)!;
  assert.ok(needsSelection(p));
  assert.ok(needsSelection({...p, available_colors:[...p.available_colors,...p.available_colors]},p.available_sizes[0]));
});

test('cart feedback waits for exactly one confirmation and handles rejection', async () => {
  let calls = 0;
  assert.equal(await confirmedAdd(async () => { calls++; return true; }),true);
  assert.equal(calls,1);
  assert.equal(await confirmedAdd(async () => false),false);
  assert.equal(await confirmedAdd(async () => {throw new Error('offline');}),false);
  assert.equal(await confirmedAdd(() => undefined),false);
});
