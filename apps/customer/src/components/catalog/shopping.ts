import { productImageSource } from '@/types/catalog';
import type { GarmentSize, Product } from '@/types/catalog';

export function cardMedia(images: Product['images']) {
  const usable = images.filter(image => productImageSource(image));
  const primaryImage = usable.find(image => image.is_primary) ?? usable[0];
  const secondaryImage = usable.find(image => productImageSource(image) !== productImageSource(primaryImage));
  return { primaryImage, secondaryImage };
}

export function needsSelection(product: Product, size?: GarmentSize) {
  if (product.available_sizes.length && !size) return true;
  if (product.available_colors.length > 1) return true;
  if (!product.variants?.length) return false;
  return !product.variants.some(v => (!size || v.size === size) && v.stock_qty > 0);
}

export async function confirmedAdd(action: () => Promise<boolean> | void) {
  try { return (await action()) === true; }
  catch { return false; }
}
