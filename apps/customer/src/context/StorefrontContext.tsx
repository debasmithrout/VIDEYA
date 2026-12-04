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
  activeDrawer: ActiveDrawer;
  openDrawer: (drawer: ActiveDrawer) => void;
  closeDrawer: () => void;
  addToCart: (product: Product, size?: GarmentSize, colorName?: string) => void;
  updateCartQuantity: (productId: string, size: GarmentSize, delta: number) => void;
  removeFromCart: (productId: string, size: GarmentSize) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string) => void;
  isWishlisted: (productId: string) => boolean;
  cartCount: number;
  cartSubtotalInr: number;
}

const StorefrontContext = createContext<StorefrontContextValue | undefined>(undefined);

const CART_STORAGE_KEY = 'videya_customer_cart_v1';
const WISHLIST_STORAGE_KEY = 'videya_customer_wishlist_v1';

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(() => readStorage<CartItem[]>(CART_STORAGE_KEY, []));
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    readStorage<string[]>(WISHLIST_STORAGE_KEY, [])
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

  const openDrawer = useCallback((drawer: ActiveDrawer) => {
    setActiveDrawer(drawer);
  }, []);

  const closeDrawer = useCallback(() => {
    setActiveDrawer(null);
  }, []);

  const addToCart = useCallback(
    (product: Product, size?: GarmentSize, colorName?: string) => {
      const resolvedSize = size ?? product.available_sizes[0] ?? 'M';
      const resolvedColor = colorName ?? product.available_colors[0]?.name ?? 'Midnight Navy';
      const primaryImage = product.images.find((img) => img.is_primary) ?? product.images[0];

      setCart((prev) => {
        const idx = prev.findIndex(
          (item) => item.productId === product.id && item.size === resolvedSize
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
      });
      setActiveDrawer('cart');
    },
    []
  );

  const updateCartQuantity = useCallback(
    (productId: string, size: GarmentSize, delta: number) => {
      setCart((prev) =>
        prev
          .map((item) =>
            item.productId === productId && item.size === size
              ? { ...item, quantity: item.quantity + delta }
              : item
          )
          .filter((item) => item.quantity > 0)
      );
    },
    []
  );

  const removeFromCart = useCallback((productId: string, size: GarmentSize) => {
    setCart((prev) =>
      prev.filter((item) => !(item.productId === productId && item.size === size))
    );
  }, []);

  const clearCart = useCallback(() => {
    setCart([]);
  }, []);

  const toggleWishlist = useCallback((productId: string) => {
    setWishlistIds((prev) =>
      prev.includes(productId) ? prev.filter((id) => id !== productId) : [...prev, productId]
    );
  }, []);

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
