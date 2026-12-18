import test from 'node:test';
import assert from 'node:assert/strict';
import { galleryMedia } from '../src/lib/galleryMedia';
import { resolveLocalEditorialPhoto } from '../src/lib/cloudinary';
import { HERO_SLIDES } from '../src/components/home/HeroBannerBand';

const title = 'Sample';
const image = (id: string, is_primary = false) => ({ id, public_id: id, alt: '', is_primary });

test('gallery honors the primary, retains order and ignores blanks and duplicate sources', () => {
  const result = galleryMedia({ title, images: [image(' '), image('side'), image('front', true), image('side ')] });
  assert.deepEqual(result.map(i => i.public_id), ['front', 'side']);
  assert.equal(result[0].alt, 'Sample — view 1');
});

test('explicit asset slots supply the front, back, side and detail without video or model URLs', () => {
  const result = galleryMedia({ title, images: [], assets3d: {
    productFrontImage: 'a', productBackImage: 'b', productGallery: ['a','c','d'],
    productVideo: 'clip.mp4', model3DUrl: 'model.glb',
  } });
  assert.deepEqual(result.map(i => i.public_id), ['a','b','c','d']);
  assert.equal(result[1].alt, 'Sample — back');
});

test('missing gallery stays empty and unrelated identifiers do not supply product photography', () => {
  assert.deepEqual(galleryMedia({ title, images: [] }), []);
  assert.equal(resolveLocalEditorialPhoto('videya/catalog/vdy-08-vector-cargo-front'), null);
  assert.equal(resolveLocalEditorialPhoto('other/vdy-01-kuro-blazer-front'), null);
});

test('no development clip is attached to any campaign', () => {
  assert.equal(HERO_SLIDES.length, 5);
  assert.ok(HERO_SLIDES.every(slide => !slide.film));
});
