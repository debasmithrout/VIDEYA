import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { GarmentSilhouette } from '@/lib/cloudinary';
import type { GarmentSize, Product } from '@/types/catalog';

export interface CartItem {
  productId: string;
  slug: string;
  title: string;
  subtitle: string;
  size: GarmentSize;
  colorName: string;
  priceInr: number;
  quantity: number;
  publicId: string;
  tone?: 'navy' | 'obsidian' | 'ivory' | 'slate';
  silhouette?: GarmentSilhouette;
}

export type ActiveDrawer = 'cart' | 'wishlist' | 'account' | null;

interface StorefrontContextValue {
  cart: CartItem[];
  wishlistIds: string[];
  wishlistProducts: Product[];
  activeDrawer: ActiveDrawer;
  openDrawer: (drawer: ActiveDrawer) => void;
  closeDrawer: () => void;
  addToCart: (product: Product, size?: GarmentSize, colorName?: string) => void;
  updateCartQuantity: (
    productId: string,
    size: GarmentSize,
    delta: number,
    colorName?: string
  ) => void;
  removeFromCart: (productId: string, size: GarmentSize, colorName?: string) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string, productSnapshot?: Product) => void;
  isWishlisted: (productId: string) => boolean;
  cartCount: number;
  cartSubtotalInr: number;
}

const StorefrontContext = createContext<StorefrontContextValue | undefined>(undefined);

const CART_STORAGE_KEY = 'videya_customer_cart_v1';
const WISHLIST_STORAGE_KEY = 'videya_customer_wishlist_v1';
const WISHLIST_SNAPSHOTS_KEY = 'videya_customer_wishlist_snapshots_v1';
const LEGACY_DEFAULT_CART_COLOR = 'Default';

export function normalizeCartColor(colorName?: string | null): string {
  return typeof colorName === 'string' ? colorName.trim().toLowerCase() : '';
}

export function getCartItemKey(item: Pick<CartItem, 'productId' | 'size' | 'colorName'>): string {
  return `${item.productId}::${item.size}::${normalizeCartColor(item.colorName) || 'default'}`;
}

function isMatchingCartVariant(
  item: CartItem,
  productId: string,
  size: GarmentSize,
  colorName?: string
): boolean {
  if (item.productId !== productId || item.size !== size) {
    return false;
  }
  if (colorName === undefined) {
    return true;
  }
  return normalizeCartColor(item.colorName) === normalizeCartColor(colorName);
}

/**
 * Safely hydrates persisted cart entries from localStorage, preserving legacy entries
 * created before colorName was tracked strictly per cart row.
 */
export function sanitizePersistedCart(rawItems: unknown): CartItem[] {
  if (!Array.isArray(rawItems)) return [];
  const normalized = rawItems
    .filter((entry): entry is Record<string, unknown> => Boolean(entry && typeof entry === 'object'))
    .map((entry) => {
      const safeColor =
        typeof entry.colorName === 'string' && entry.colorName.trim().length > 0
          ? entry.colorName.trim()
          : LEGACY_DEFAULT_CART_COLOR;
      const qty =
        typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
          ? Math.max(1, Math.floor(entry.quantity))
          : 1;
      const priceInr =
        typeof entry.priceInr === 'number' && Number.isFinite(entry.priceInr)
          ? entry.priceInr
          : 0;
      return {
        productId: String(entry.productId ?? ''),
        slug: String(entry.slug ?? ''),
        title: String(entry.title ?? ''),
        subtitle: String(entry.subtitle ?? ''),
        size: (entry.size as GarmentSize) || 'M',
        colorName: safeColor,
        priceInr,
        quantity: qty,
        publicId: String(entry.publicId ?? ''),
        tone: entry.tone as CartItem['tone'],
        silhouette: entry.silhouette as CartItem['silhouette'],
      };
    })
    .filter((item) => item.productId.length > 0);

  // Deduplicate corrupted storage rows sharing the same productId + size + color key.
  const deduped = new Map<string, CartItem>();
  for (const item of normalized) {
    const key = getCartItemKey(item);
    const existing = deduped.get(key);
    if (existing) {
      deduped.set(key, { ...existing, quantity: existing.quantity + item.quantity });
    } else {
      deduped.set(key, item);
    }
  }
  return Array.from(deduped.values());
}

function sanitizePersistedWishlistIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(raw.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0))
  );
}

function sanitizePersistedWishlistSnapshots(raw: unknown): Record<string, Product> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const result: Record<string, Product> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    if (val && typeof val === 'object' && typeof (val as Product).id === 'string') {
      result[key] = val as Product;
    }
  }
  return result;
}

export function addCartVariantItem(
  prev: CartItem[],
  product: Product,
  size?: GarmentSize,
  colorName?: string
): CartItem[] {
  const resolvedSize = size ?? product.available_sizes[0] ?? 'M';
  const resolvedColor =
    (typeof colorName === 'string' && colorName.trim().length > 0 ? colorName.trim() : null) ??
    product.available_colors[0]?.name ??
    LEGACY_DEFAULT_CART_COLOR;
  const primaryImage = product.images.find((img) => img.is_primary) ?? product.images[0];

  const idx = prev.findIndex((item) =>
    isMatchingCartVariant(item, product.id, resolvedSize, resolvedColor)
  );
  if (idx >= 0) {
    const updated = [...prev];
    updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + 1 };
    return updated;
  }
  return [
    ...prev,
    {
      productId: product.id,
      slug: product.slug,
      title: product.title,
      subtitle: product.subtitle,
      size: resolvedSize,
      colorName: resolvedColor,
      priceInr: product.price_inr,
      quantity: 1,
      publicId: primaryImage?.public_id ?? '',
      tone: primaryImage?.tone,
      silhouette: primaryImage?.silhouette,
    },
  ];
}

export function updateCartVariantQty(
  prev: CartItem[],
  productId: string,
  size: GarmentSize,
  delta: number,
  colorName?: string
): CartItem[] {
  return prev
    .map((item) =>
      isMatchingCartVariant(item, productId, size, colorName)
        ? { ...item, quantity: item.quantity + delta }
        : item
    )
    .filter((item) => item.quantity > 0);
}

export function removeCartVariantItem(
  prev: CartItem[],
  productId: string,
  size: GarmentSize,
  colorName?: string
): CartItem[] {
  return prev.filter((item) => !isMatchingCartVariant(item, productId, size, colorName));
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() =>
    sanitizePersistedCart(readStorage<unknown>(CART_STORAGE_KEY, []))
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    sanitizePersistedWishlistIds(readStorage<unknown>(WISHLIST_STORAGE_KEY, []))
  );
  const [wishlistSnapshots, setWishlistSnapshots] = useState<Record<string, Product>>(() =>
    sanitizePersistedWishlistSnapshots(readStorage<unknown>(WISHLIST_SNAPSHOTS_KEY, {}))
  );
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_STORAGE_KEY, JSON.stringify(wishlistIds));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [wishlistIds]);

  useEffect(() => {
    try {
      window.localStorage.setItem(WISHLIST_SNAPSHOTS_KEY, JSON.stringify(wishlistSnapshots));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [wishlistSnapshots]);

  const openDrawer = useCallback((drawer: ActiveDrawer) => {
    setActiveDrawer(drawer);
  }, []);

  const closeDrawer = useCallback(() => {
    setActiveDrawer(null);
  }, []);

  const addToCart = useCallback(
    (product: Product, size?: GarmentSize, colorName?: string) => {
      setCart((prev) => addCartVariantItem(prev, product, size, colorName));
      setActiveDrawer('cart');
    },
    []
  );

  const updateCartQuantity = useCallback(
    (productId: string, size: GarmentSize, delta: number, colorName?: string) => {
      setCart((prev) => updateCartVariantQty(prev, productId, size, delta, colorName));
    },
    []
  );

  const removeFromCart = useCallback(
    (productId: string, size: GarmentSize, colorName?: string) => {
      setCart((prev) => removeCartVariantItem(prev, productId, size, colorName));
    },
    []
  );

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback((productId: string, productSnapshot?: Product) => {
    setWishlistIds((prev) => {
      const exists = prev.includes(productId);
      setWishlistSnapshots((snapPrev) => {
        if (exists) {
          if (!(productId in snapPrev)) return snapPrev;
          const next = { ...snapPrev };
          delete next[productId];
          return next;
        }
        return productSnapshot ? { ...snapPrev, [productId]: productSnapshot } : snapPrev;
      });
      return exists ? prev.filter((id) => id !== productId) : [...prev, productId];
    });
  }, []);

  const wishlistProducts = useMemo(
    () =>
      wishlistIds
        .map((id) => wishlistSnapshots[id])
        .filter((p): p is Product => Boolean(p)),
    [wishlistIds, wishlistSnapshots]
  );

  const isWishlisted = useCallback(
    (productId: string) => wishlistIds.includes(productId),
    [wishlistIds]
  );

  const cartCount = useMemo(
    () => cart.reduce((sum, item) => sum + item.quantity, 0),
    [cart]
  );

  const cartSubtotalInr = useMemo(
    () => cart.reduce((sum, item) => sum + item.priceInr * item.quantity, 0),
    [cart]
  );

  const value = useMemo<StorefrontContextValue>(
    () => ({
      cart,
      wishlistIds,
      wishlistProducts,
      activeDrawer,
      openDrawer,
      closeDrawer,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      cartCount,
      cartSubtotalInr,
    }),
    [
      cart,
      wishlistIds,
      wishlistProducts,
      activeDrawer,
      openDrawer,
      closeDrawer,
      addToCart,
      updateCartQuantity,
      removeFromCart,
      clearCart,
      toggleWishlist,
      isWishlisted,
      cartCount,
      cartSubtotalInr,
    ]
  );

  return <StorefrontContext.Provider value={value}>{children}</StorefrontContext.Provider>;
}

export function useStorefront() {
  const ctx = useContext(StorefrontContext);
  if (!ctx) {
    throw new Error('useStorefront must be used inside StorefrontProvider');
  }
  return ctx;
}
