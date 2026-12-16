import type { GarmentSize, Product } from '@/types/catalog';

export interface ProductAdditionEvaluation {
  ok: boolean;
  reason?:
    | 'INVALID_PRODUCT'
    | 'MISSING_SIZE'
    | 'INVALID_VARIANT'
    | 'OUT_OF_STOCK'
    | 'CART_UPDATE_FAILED';
  message?: string;
  resolvedSize?: GarmentSize;
  resolvedColor: string;
  availableSizes?: GarmentSize[];
}

export function doesProductRequireSize(product: Product): boolean {
  return Array.isArray(product.available_sizes) && product.available_sizes.length > 0;
}

export function getVariantStock(
  product: Product,
  size?: GarmentSize,
  colorName?: string
): number | null {
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) {
    return null;
  }
  if (!size) {
    // Check whether at least one variant has positive inventory across all sizes
    const anyAvailable = product.variants.some((v) => v.stock_qty > 0);
    return anyAvailable ? 1 : 0;
  }

  const normalizedColor = (colorName ?? '').trim().toLowerCase();
  if (normalizedColor) {
    const exactMatch = product.variants.find(
      (v) => v.size === size && v.color_name.trim().toLowerCase() === normalizedColor
    );
    return exactMatch?.stock_qty ?? 0;
  }

  const sizeMatches = product.variants.filter((v) => v.size === size);
  if (sizeMatches.length > 0) {
    return Math.max(...sizeMatches.map((v) => v.stock_qty));
  }

  // If product has populated variants list but requested size has no variant entry
  return 0;
}

export function isSizeOptionAvailable(
  product: Product,
  size: GarmentSize,
  colorName?: string
): boolean {
  const stock = getVariantStock(product, size, colorName);
  return stock === null || stock > 0;
}

export function getAvailableSizesForProduct(
  product: Product,
  colorName?: string
): GarmentSize[] {
  if (!Array.isArray(product.available_sizes)) return [];
  return product.available_sizes.filter((sz) => isSizeOptionAvailable(product, sz, colorName));
}

export function evaluateAndAddProductToCart(params: {
  product: Product | null | undefined;
  selectedSize?: GarmentSize;
  selectedColor?: string;
  addToCartFn: (product: Product, size?: GarmentSize, colorName?: string) => void;
}): ProductAdditionEvaluation {
  const { product, selectedSize, selectedColor, addToCartFn } = params;

  if (!product || !product.id || !product.slug || !(product.price_inr > 0)) {
    return {
      ok: false,
      reason: 'INVALID_PRODUCT',
      message: 'This catalog piece is unavailable and cannot be added to your bag.',
      resolvedColor: 'Default',
    };
  }

  const resolvedColor =
    (typeof selectedColor === 'string' && selectedColor.trim().length > 0
      ? selectedColor.trim()
      : null) ??
    product.available_colors?.[0]?.name ??
    'Default';

  if (product.available_colors.length && !product.available_colors.some(c => c.name === resolvedColor)) {
    return { ok: false, reason: 'INVALID_VARIANT', message: 'Select an available colour.', resolvedColor };
  }
  const requiresSize = doesProductRequireSize(product);

  if (requiresSize) {
    if (!selectedSize) {
      const availableSizes = getAvailableSizesForProduct(product, resolvedColor);
      if (availableSizes.length === 0) {
        return {
          ok: false,
          reason: 'OUT_OF_STOCK',
          message: `${product.title} is currently out of stock across all sizes.`,
          resolvedColor,
        };
      }
      return {
        ok: false,
        reason: 'MISSING_SIZE',
        message: `Select a size for ${product.title} before adding to bag.`,
        resolvedColor,
        availableSizes,
      };
    }

    if (!product.available_sizes.includes(selectedSize)) {
      return {
        ok: false,
        reason: 'INVALID_VARIANT',
        message: `Size ${selectedSize} is not offered for ${product.title}.`,
        resolvedColor,
      };
    }
  }

  const stock = getVariantStock(product, selectedSize, resolvedColor);
  if (stock !== null && stock <= 0) {
    const label = selectedSize ? `${product.title} (Size ${selectedSize}, ${resolvedColor})` : product.title;
    return {
      ok: false,
      reason: 'OUT_OF_STOCK',
      message: `${label} is currently out of stock.`,
      resolvedColor,
    };
  }

  try {
    addToCartFn(product, selectedSize, resolvedColor);
  } catch {
    return {
      ok: false,
      reason: 'CART_UPDATE_FAILED',
      message: 'Could not update your shopping bag. Please try again.',
      resolvedColor,
    };
  }

  return {
    ok: true,
    resolvedSize: selectedSize,
    resolvedColor,
    message: selectedSize
      ? `Added ${product.title} (Size ${selectedSize}) to your VIDEYA Bag.`
      : `Added ${product.title} to your VIDEYA Bag.`,
  };
}

export interface RectLike {
  left: number;
  right: number;
  top: number;
  bottom: number;
  width: number;
  height: number;
}

export function isPointInDropZone(
  x: number,
  y: number,
  rect: RectLike | null | undefined,
  marginPx = 18
): boolean {
  if (!rect || rect.width <= 0 || rect.height <= 0) {
    return false;
  }
  return (
    x >= rect.left - marginPx &&
    x <= rect.right + marginPx &&
    y >= rect.top - marginPx &&
    y <= rect.bottom + marginPx
  );
}

export const LOOKBOOK_DRAG_HINT_STORAGE_KEY = 'videya_lookbook_drag_hint_dismissed_v1';

export function readLookbookDragHintDismissed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    return window.localStorage.getItem(LOOKBOOK_DRAG_HINT_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function persistLookbookDragHintDismissed(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return false;
    window.localStorage.setItem(LOOKBOOK_DRAG_HINT_STORAGE_KEY, '1');
    return true;
  } catch {
    return false;
  }
}
