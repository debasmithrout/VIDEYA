import test from 'node:test';
import assert from 'node:assert/strict';
import { HERO_SLIDES } from '../src/components/home/HeroBannerBand';
import { buildCloudinaryUrl, resolveLocalEditorialPhoto } from '../src/lib/cloudinary';

test('the architectural cover leads five distinct shots with the runway still available', () => {
  assert.equal(HERO_SLIDES[0].webpSrc, '/images/hero-campaign-streetwear.webp');
  assert.equal(new Set(HERO_SLIDES.map(shot => shot.id)).size, 5);
  assert.ok(HERO_SLIDES.some(shot => shot.id === 'runway-cover'));
});

test('offline media never guesses a SKU or a release from a filename', () => {
  for (const id of ['videya/catalog/vdy-14-transit-folio-front', 'videya/catalog/vdy-01-kuro-blazer-alt',
    'videya/windows/vdy-05-solis-window', 'other/vdy-10-trench', 'other/knit']) {
    assert.equal(resolveLocalEditorialPhoto(id), null);
  }
  assert.equal(resolveLocalEditorialPhoto('videya/categories/vdy-jackets-outerwear'), '/images/hero-campaign-streetwear.webp');
});

test('direct product assets retain their front and back URLs', () => {
  for (const view of ['front','back']) {
    const src = 'https://example.invalid/catalog/coat-' + view + '.webp';
    assert.equal(buildCloudinaryUrl(src), src);
  }
});
