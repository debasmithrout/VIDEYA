import test from 'node:test';
import assert from 'node:assert/strict';
import { productImageSource, adaptProductTo3DAssets, type Product } from '../src/types/catalog';
import { cardMedia } from '../src/components/catalog/shopping';
import { galleryMedia } from '../src/lib/galleryMedia';
import { buildCloudinaryUrl, resolveLocalEditorialPhoto } from '../src/lib/cloudinary';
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

test('persisted catalog/PDP URLs override public IDs and survive replacement and swap', () => {
  const front = { ...image('provider-front', true), url: 'http://localhost:5173/images/front.jpg' };
  const back = { ...image('provider-back'), url: 'http://localhost:5173/images/back.jpg' };
  const original = [front, back];
  const initial = cardMedia(original);
  assert.equal(productImageSource(initial.primaryImage), front.url);
  assert.equal(buildCloudinaryUrl(productImageSource(initial.primaryImage), { width: 640 }), front.url);
  assert.equal(productImageSource(initial.secondaryImage), back.url);
  const replacement = { ...front, url: 'http://localhost:5173/images/replacement.jpg' };
  const swapped = [{ ...back, is_primary: true }, { ...replacement, is_primary: false }];
  const result = galleryMedia({ title, images: swapped, assets3d: { productFrontImage: back.url } });
  assert.deepEqual(result.map(productImageSource), [back.url, replacement.url]);
  assert.equal(result[0].public_id, 'provider-back');
  const selected = cardMedia(swapped);
  assert.equal(productImageSource(selected.primaryImage), back.url);
  assert.equal(productImageSource(selected.secondaryImage), replacement.url);
  assert.equal(buildCloudinaryUrl(productImageSource(selected.secondaryImage)), replacement.url);
  const assetProduct = { title, images: swapped, fabric_spec: 'cotton', category: 'streetwear' } as Product;
  const assets = adaptProductTo3DAssets(assetProduct);
  assert.equal(assets.productFrontImage, back.url);
  assert.equal(assets.productBackImage, replacement.url);
});

test('legacy Cloudinary IDs remain usable when no explicit URL exists', () => {
  const legacy = image('videya/catalog/example-front', true);
  assert.equal(productImageSource(legacy), legacy.public_id);
  assert.equal(productImageSource({ ...legacy, url: '  ' }), legacy.public_id);
  assert.equal(productImageSource(undefined), '');
});
