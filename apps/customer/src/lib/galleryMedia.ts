import { productImageSource } from '@/types/catalog';
import type { Product, ProductImage } from '@/types/catalog';

/** Keep server order after the explicit primary. Only use assets owned by this product. */
export function galleryMedia(product: Pick<Product, 'images' | 'assets3d' | 'title'>) {
  const images: ProductImage[] = [];
  const seen = new Set<string>();
  function append(image: ProductImage) {
    const id = productImageSource(image);
    if (!id || seen.has(id)) return;
    seen.add(id);
    images.push({ ...image, public_id: image.public_id?.trim() || '', alt: image.alt?.trim() || product.title + ' — view ' + (images.length + 1) });
  }
  const primary = product.images.find(image => image.is_primary && productImageSource(image));
  if (primary) append(primary);
  product.images.forEach(append);
  const assets = product.assets3d;
  if (assets) {
    [assets.productFrontImage, assets.productBackImage, ...(assets.productGallery ?? [])].forEach((src, index) => {
      if (!src) return;
      const view = index === 0 ? 'front' : index === 1 ? 'back' : 'view ' + (index + 1);
      append({ id: 'asset-' + index, public_id: src, alt: product.title + ' — ' + view, is_primary: !images.length });
    });
  }
  return images;
}
