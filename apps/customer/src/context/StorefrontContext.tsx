import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useOptionalCustomerAuth } from '@/context/CustomerAuthContext';
import { ApiClientError } from '@/lib/apiClient';
import { trackStorefrontEvent } from '@/lib/telemetry';
import type { GarmentSilhouette } from '@/lib/cloudinary';
import {
  addServerCartItem,
  clearServerCart,
  fetchServerCart,
  isCartTimeoutError,
  reconcileAuthenticatedCart,
  recoverCartFromMutationFailure,
  removeServerCartItem,
  updateServerCartItemQuantity,
} from '@/services/cartSyncService';
import type { GarmentSize, Product } from '@/types/catalog';

export interface CartItem {
  id?: string;
  variantId?: string;
  productId: string;
  slug: string;
  title: string;
  subtitle: string;
  size: GarmentSize;
  availableSizes?: GarmentSize[];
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
  savedForLater: CartItem[];
  wishlistIds: string[];
  wishlistProducts: Product[];
  activeDrawer: ActiveDrawer;
  openDrawer: (drawer: ActiveDrawer) => void;
  closeDrawer: () => void;
  addToCart: (
    product: Product,
    size?: GarmentSize,
    colorName?: string,
    quantity?: number
  ) => void;
  updateCartQuantity: (
    productId: string,
    size: GarmentSize,
    delta: number,
    colorName?: string
  ) => void;
  updateCartItemVariant: (
    productId: string,
    oldSize: GarmentSize,
    newSize: GarmentSize,
    oldColorName?: string,
    newColorName?: string
  ) => void;
  removeFromCart: (productId: string, size: GarmentSize, colorName?: string) => void;
  saveItemForLater: (productId: string, size: GarmentSize, colorName?: string) => void;
  moveSavedToCart: (productId: string, size: GarmentSize, colorName?: string) => void;
  removeSavedItem: (productId: string, size: GarmentSize, colorName?: string) => void;
  replaceCartItems: (items: CartItem[]) => void;
  clearCart: () => void;
  toggleWishlist: (productId: string, productSnapshot?: Product) => void;
  setWishlistFromServer: (ids: string[], snapshots?: Product[]) => void;
  isWishlisted: (productId: string) => boolean;
  cartCount: number;
  cartSubtotalInr: number;
  cartSyncPending?: boolean;
  cartSyncError?: string | null;
  clearCartSyncError?: () => void;
  refreshServerCart?: () => Promise<void>;
}

const StorefrontContext = createContext<StorefrontContextValue | undefined>(undefined);

const CART_STORAGE_KEY = 'videya_customer_cart_v1';
const CART_SYNC_OWNER_KEY = 'videya_cart_sync_owner_v1';
const SAVED_FOR_LATER_STORAGE_KEY = 'videya_saved_for_later_v1';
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
        ...(typeof entry.id === 'string' && entry.id.trim().length > 0 ? { id: entry.id.trim() } : {}),
        ...(typeof entry.variantId === 'string' && entry.variantId.trim().length > 0
          ? { variantId: entry.variantId.trim() }
          : {}),
        productId: String(entry.productId ?? ''),
        slug: String(entry.slug ?? ''),
        title: String(entry.title ?? ''),
        subtitle: String(entry.subtitle ?? ''),
        size: (entry.size as GarmentSize) || 'M',
        availableSizes: Array.isArray(entry.availableSizes)
          ? (entry.availableSizes.filter((s): s is GarmentSize => typeof s === 'string') as GarmentSize[])
          : undefined,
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
  colorName?: string,
  quantity = 1
): CartItem[] {
  const safeQty = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;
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
    updated[idx] = { ...updated[idx], quantity: updated[idx].quantity + safeQty };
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
      availableSizes: product.available_sizes,
      colorName: resolvedColor,
      priceInr: product.price_inr,
      quantity: safeQty,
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

export function updateCartVariantSelection(
  prev: CartItem[],
  productId: string,
  oldSize: GarmentSize,
  newSize: GarmentSize,
  oldColorName?: string,
  newColorName?: string
): CartItem[] {
  const sourceIdx = prev.findIndex((item) =>
    isMatchingCartVariant(item, productId, oldSize, oldColorName)
  );
  if (sourceIdx < 0) return prev;
  const source = prev[sourceIdx];
  const resolvedColor =
    newColorName && newColorName.trim().length > 0 ? newColorName.trim() : source.colorName;
  if (source.size === newSize && normalizeCartColor(source.colorName) === normalizeCartColor(resolvedColor)) {
    return prev;
  }

  const nextItem: CartItem = {
    ...source,
    size: newSize,
    colorName: resolvedColor,
  };
  const nextKey = getCartItemKey(nextItem);
  const filtered = prev.filter((_, i) => i !== sourceIdx);
  const dupIdx = filtered.findIndex((item) => getCartItemKey(item) === nextKey);
  if (dupIdx >= 0) {
    const merged = [...filtered];
    merged[dupIdx] = { ...merged[dupIdx], quantity: merged[dupIdx].quantity + nextItem.quantity };
    return merged;
  }
  const result = [...filtered];
  result.splice(sourceIdx, 0, nextItem);
  return result;
}

export function saveCartVariantForLater(
  cart: CartItem[],
  saved: CartItem[],
  productId: string,
  size: GarmentSize,
  colorName?: string
): { cart: CartItem[]; saved: CartItem[] } {
  const target = cart.find((item) => isMatchingCartVariant(item, productId, size, colorName));
  if (!target) return { cart, saved };
  const nextCart = removeCartVariantItem(cart, productId, size, colorName);
  const key = getCartItemKey(target);
  const existingIdx = saved.findIndex((item) => getCartItemKey(item) === key);
  if (existingIdx >= 0) {
    const nextSaved = [...saved];
    nextSaved[existingIdx] = {
      ...nextSaved[existingIdx],
      quantity: nextSaved[existingIdx].quantity + target.quantity,
    };
    return { cart: nextCart, saved: nextSaved };
  }
  return { cart: nextCart, saved: [target, ...saved] };
}

export function moveSavedVariantToCart(
  cart: CartItem[],
  saved: CartItem[],
  productId: string,
  size: GarmentSize,
  colorName?: string
): { cart: CartItem[]; saved: CartItem[] } {
  const target = saved.find((item) => isMatchingCartVariant(item, productId, size, colorName));
  if (!target) return { cart, saved };
  const nextSaved = removeCartVariantItem(saved, productId, size, colorName);
  const key = getCartItemKey(target);
  const existingIdx = cart.findIndex((item) => getCartItemKey(item) === key);
  if (existingIdx >= 0) {
    const nextCart = [...cart];
    nextCart[existingIdx] = {
      ...nextCart[existingIdx],
      quantity: nextCart[existingIdx].quantity + target.quantity,
    };
    return { cart: nextCart, saved: nextSaved };
  }
  return { cart: [...cart, target], saved: nextSaved };
}

function readStorage<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function readCartSyncOwner(): string | null {
  try {
    const raw = window.localStorage.getItem(CART_SYNC_OWNER_KEY);
    return raw && raw.trim().length > 0 ? raw.trim() : null;
  } catch {
    return null;
  }
}

function writeCartSyncOwner(userId: string | null): void {
  try {
    if (userId) {
      window.localStorage.setItem(CART_SYNC_OWNER_KEY, userId);
    } else {
      window.localStorage.removeItem(CART_SYNC_OWNER_KEY);
    }
  } catch {
    // Ignore storage quota restrictions
  }
}

function mergeServerCartMetadata(serverItems: CartItem[], referenceItems: CartItem[]): CartItem[] {
  if (referenceItems.length === 0) return serverItems;
  const sizesByProductId = new Map<string, GarmentSize[]>();
  for (const ref of referenceItems) {
    if (ref.availableSizes && ref.availableSizes.length > 0) {
      sizesByProductId.set(ref.productId, ref.availableSizes);
    }
  }
  return serverItems.map((item) => {
    const knownSizes = item.availableSizes ?? sizesByProductId.get(item.productId);
    return knownSizes && knownSizes.length > 0 ? { ...item, availableSizes: knownSizes } : item;
  });
}

export function formatCartMutationError(err: unknown): string {
  if (err instanceof ApiClientError) {
    if (err.status === 401) {
      return 'Your session expired. Sign in again to save shopping bag changes.';
    }
    if (isCartTimeoutError(err)) {
      return 'Shopping bag sync timed out before server state could be confirmed. Please refresh and try again.';
    }
    if (err.status === 0) {
      return 'Network unavailable. Your shopping bag could not be updated on the server.';
    }
    return err.message || 'Unable to update your shopping bag.';
  }
  return err instanceof Error && err.message
    ? err.message
    : 'Unable to update your shopping bag.';
}

export interface CartSessionSnapshot {
  userId: string | null;
  epoch: number;
}

/**
 * Verifies before committing any awaited server-cart response or failure recovery that the
 * active customer session has neither signed out nor switched accounts/epochs.
 */
export function canCommitCartSessionOutcome(
  captured: CartSessionSnapshot,
  currentUserId: string | null,
  currentEpoch: number
): boolean {
  return (
    Boolean(captured.userId) &&
    captured.userId === currentUserId &&
    captured.epoch === currentEpoch
  );
}

export function StorefrontProvider({ children }: { children: React.ReactNode }) {
  const auth = useOptionalCustomerAuth();
  const authUserId = auth?.isAuthenticated && !auth.isDevPreview && auth.user?.id ? auth.user.id : null;
  const isCheckingSession = auth?.isCheckingSession ?? false;
  const authEndReason = auth?.authEndReason ?? null;

  const [cart, setCart] = useState<CartItem[]>(() =>
    sanitizePersistedCart(readStorage<unknown>(CART_STORAGE_KEY, []))
  );
  const [savedForLater, setSavedForLater] = useState<CartItem[]>(() =>
    sanitizePersistedCart(readStorage<unknown>(SAVED_FOR_LATER_STORAGE_KEY, []))
  );
  const [wishlistIds, setWishlistIds] = useState<string[]>(() =>
    sanitizePersistedWishlistIds(readStorage<unknown>(WISHLIST_STORAGE_KEY, []))
  );
  const [wishlistSnapshots, setWishlistSnapshots] = useState<Record<string, Product>>(() =>
    sanitizePersistedWishlistSnapshots(readStorage<unknown>(WISHLIST_SNAPSHOTS_KEY, {}))
  );
  const [activeDrawer, setActiveDrawer] = useState<ActiveDrawer>(null);
  const [cartSyncPending, setCartSyncPending] = useState(false);
  const [cartSyncError, setCartSyncError] = useState<string | null>(null);

  const cartRef = useRef<CartItem[]>(cart);
  cartRef.current = cart;
  const savedRef = useRef<CartItem[]>(savedForLater);
  savedRef.current = savedForLater;
  const serverSnapshotRef = useRef<CartItem[]>(cart);
  const mutationQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingOpsRef = useRef(0);
  const reconciledUserIdRef = useRef<string | null>(null);
  const prevAuthUserIdRef = useRef<string | null>(null);
  const authUserIdRef = useRef<string | null>(authUserId);
  authUserIdRef.current = authUserId;
  const cartSessionEpochRef = useRef(0);
  const prevEpochUserIdRef = useRef<string | null>(authUserId);
  if (prevEpochUserIdRef.current !== authUserId) {
    prevEpochUserIdRef.current = authUserId;
    cartSessionEpochRef.current += 1;
  }
  const productSizesCacheRef = useRef<Map<string, GarmentSize[]>>(new Map());

  const captureCartSession = useCallback((): CartSessionSnapshot => {
    return {
      userId: authUserIdRef.current,
      epoch: cartSessionEpochRef.current,
    };
  }, []);

  const isSameCartSession = useCallback((captured: CartSessionSnapshot): boolean => {
    return canCommitCartSessionOutcome(
      captured,
      authUserIdRef.current,
      cartSessionEpochRef.current
    );
  }, []);

  const applyCartState = useCallback((nextItems: CartItem[], isServerAuthoritative = false) => {
    const withMeta = mergeServerCartMetadata(nextItems, [
      ...cartRef.current,
      ...Array.from(productSizesCacheRef.current.entries()).map(
        ([productId, availableSizes]) =>
          ({ productId, availableSizes } as CartItem)
      ),
    ]);
    cartRef.current = withMeta;
    if (isServerAuthoritative) {
      serverSnapshotRef.current = withMeta;
    }
    setCart(withMeta);
  }, []);

  const clearCartSyncError = useCallback(() => {
    setCartSyncError(null);
  }, []);

  const enqueueCartMutation = useCallback((task: () => Promise<void>) => {
    pendingOpsRef.current += 1;
    setCartSyncPending(true);
    const run = mutationQueueRef.current.then(task, task).finally(() => {
      pendingOpsRef.current = Math.max(0, pendingOpsRef.current - 1);
      if (pendingOpsRef.current === 0) {
        setCartSyncPending(false);
      }
    });
    mutationQueueRef.current = run;
    return run;
  }, []);

  const resolveServerLineId = useCallback(
    async (
      productId: string,
      size: GarmentSize,
      colorName?: string,
      expectedSession?: CartSessionSnapshot
    ): Promise<CartItem | null> => {
      const fromServerSnapshot = serverSnapshotRef.current.find((i) =>
        isMatchingCartVariant(i, productId, size, colorName)
      );
      if (fromServerSnapshot?.id) return fromServerSnapshot;

      const latestItems = await fetchServerCart();
      if (expectedSession && !isSameCartSession(expectedSession)) {
        return null;
      }
      applyCartState(latestItems, true);
      return (
        latestItems.find((i) => isMatchingCartVariant(i, productId, size, colorName)) ?? null
      );
    },
    [applyCartState, isSameCartSession]
  );

  const reconcileFromServerOnFailure = useCallback(
    async (err: unknown, fallbackSnapshot: CartItem[], expectedSession?: CartSessionSnapshot) => {
      if (expectedSession && !isSameCartSession(expectedSession)) {
        return;
      }
      const recovery = await recoverCartFromMutationFailure(err, fallbackSnapshot);
      if (expectedSession && !isSameCartSession(expectedSession)) {
        return;
      }
      applyCartState(recovery.items, recovery.isServerAuthoritative);
      setCartSyncError(recovery.recoveredFromTimeout ? null : formatCartMutationError(err));
    },
    [applyCartState, isSameCartSession]
  );

  const refreshServerCart = useCallback(async () => {
    if (!authUserIdRef.current || pendingOpsRef.current > 0) return;
    const sessionSnapshot = captureCartSession();
    try {
      const items = await fetchServerCart();
      if (pendingOpsRef.current === 0 && isSameCartSession(sessionSnapshot)) {
        applyCartState(items, true);
      }
    } catch {
      // Keep current cart state cleanly on background refresh errors
    }
  }, [applyCartState, captureCartSession, isSameCartSession]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [cart]);

  useEffect(() => {
    try {
      window.localStorage.setItem(SAVED_FOR_LATER_STORAGE_KEY, JSON.stringify(savedForLater));
    } catch {
      // Ignore storage quota restrictions
    }
  }, [savedForLater]);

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

  // Multi-tab guest cart synchronization via storage events
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== CART_STORAGE_KEY || authUserIdRef.current || pendingOpsRef.current > 0) {
        return;
      }
      try {
        const parsed = e.newValue ? JSON.parse(e.newValue) : [];
        const sanitized = sanitizePersistedCart(parsed);
        cartRef.current = sanitized;
        setCart(sanitized);
      } catch {
        // Ignore malformed storage values
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  // Reconcile guest cart once on sign-in, pull authoritative server cart on reload,
  // and clear user-owned bag cleanly when signed out.
  useEffect(() => {
    if (isCheckingSession) return;

    const prevUserId = prevAuthUserIdRef.current;
    prevAuthUserIdRef.current = authUserId;

    if (!authUserId) {
      reconciledUserIdRef.current = null;
      if (prevUserId !== null && authEndReason !== 'expired') {
        writeCartSyncOwner(null);
        applyCartState([], true);
      }
      return;
    }

    if (reconciledUserIdRef.current === authUserId) return;
    reconciledUserIdRef.current = authUserId;
    setCartSyncError(null);

    const sessionSnapshot = captureCartSession();
    const prevSyncedUserId = readCartSyncOwner();
    const initialLocalItems = sanitizePersistedCart(readStorage<unknown>(CART_STORAGE_KEY, cartRef.current));

    void enqueueCartMutation(async () => {
      if (!isSameCartSession(sessionSnapshot)) return;
      const result = await reconcileAuthenticatedCart({
        userId: authUserId,
        currentItems: initialLocalItems,
        prevSyncedUserId,
      });
      if (!isSameCartSession(sessionSnapshot)) return;
      if (result.merged && result.items) {
        writeCartSyncOwner(authUserId);
        applyCartState(result.items, true);
      }
      if (result.statusMessage) {
        setCartSyncError(result.statusMessage);
      }
    });
  }, [
    authUserId,
    authEndReason,
    isCheckingSession,
    enqueueCartMutation,
    applyCartState,
    captureCartSession,
    isSameCartSession,
  ]);

  const openDrawer = useCallback(
    (drawer: ActiveDrawer) => {
      setActiveDrawer(drawer);
      if (drawer === 'cart') {
        const count = cart.reduce((sum, item) => sum + item.quantity, 0);
        trackStorefrontEvent({ name: 'cart_opened', payload: { source: 'header', itemCount: count } });
        void refreshServerCart();
      }
    },
    [cart, refreshServerCart]
  );

  const closeDrawer = useCallback(() => {
    setActiveDrawer(null);
  }, []);

  const addToCart = useCallback(
    (product: Product, size?: GarmentSize, colorName?: string, quantity = 1) => {
      if (product.available_sizes?.length > 0) {
        productSizesCacheRef.current.set(product.id, product.available_sizes);
      }
      const safeQty = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;
      const resolvedSize = size ?? product.available_sizes[0] ?? 'M';
      const resolvedColor =
        (typeof colorName === 'string' && colorName.trim().length > 0 ? colorName.trim() : null) ??
        product.available_colors[0]?.name ??
        LEGACY_DEFAULT_CART_COLOR;

      if (!authUserIdRef.current) {
        setCartSyncError(null);
        applyCartState(addCartVariantItem(cartRef.current, product, resolvedSize, resolvedColor, safeQty));
        setActiveDrawer('cart');
        return;
      }

      setCartSyncError(null);
      applyCartState(addCartVariantItem(cartRef.current, product, resolvedSize, resolvedColor, safeQty));
      setActiveDrawer('cart');

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const serverItems = await addServerCartItem({
            productId: product.id,
            size: resolvedSize,
            colorName: resolvedColor,
            quantity: safeQty,
          });
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
    ]
  );

  const updateCartQuantity = useCallback(
    (productId: string, size: GarmentSize, delta: number, colorName?: string) => {
      if (!authUserIdRef.current) {
        applyCartState(updateCartVariantQty(cartRef.current, productId, size, delta, colorName));
        return;
      }

      setCartSyncError(null);
      applyCartState(updateCartVariantQty(cartRef.current, productId, size, delta, colorName));

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const serverLine = await resolveServerLineId(
            productId,
            size,
            colorName,
            sessionSnapshot
          );
          if (!isSameCartSession(sessionSnapshot)) return;
          if (!serverLine?.id) {
            applyCartState(snapshot, true);
            return;
          }
          const nextQty = serverLine.quantity + delta;
          const serverItems =
            nextQty <= 0
              ? await removeServerCartItem(serverLine.id)
              : await updateServerCartItemQuantity(serverLine.id, nextQty);
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
      resolveServerLineId,
    ]
  );

  const removeFromCart = useCallback(
    (productId: string, size: GarmentSize, colorName?: string) => {
      if (!authUserIdRef.current) {
        applyCartState(removeCartVariantItem(cartRef.current, productId, size, colorName));
        return;
      }

      setCartSyncError(null);
      applyCartState(removeCartVariantItem(cartRef.current, productId, size, colorName));

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const serverLine = await resolveServerLineId(
            productId,
            size,
            colorName,
            sessionSnapshot
          );
          if (!isSameCartSession(sessionSnapshot)) return;
          if (!serverLine?.id) {
            applyCartState(snapshot, true);
            return;
          }
          const serverItems = await removeServerCartItem(serverLine.id);
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
      resolveServerLineId,
    ]
  );

  const updateCartItemVariant = useCallback(
    (
      productId: string,
      oldSize: GarmentSize,
      newSize: GarmentSize,
      oldColorName?: string,
      newColorName?: string
    ) => {
      if (!authUserIdRef.current) {
        applyCartState(
          updateCartVariantSelection(
            cartRef.current,
            productId,
            oldSize,
            newSize,
            oldColorName,
            newColorName
          )
        );
        return;
      }

      const source = cartRef.current.find((i) =>
        isMatchingCartVariant(i, productId, oldSize, oldColorName)
      );
      if (!source) return;
      const resolvedColor =
        newColorName && newColorName.trim().length > 0 ? newColorName.trim() : source.colorName;
      if (
        source.size === newSize &&
        normalizeCartColor(source.colorName) === normalizeCartColor(resolvedColor)
      ) {
        return;
      }

      setCartSyncError(null);
      applyCartState(
        updateCartVariantSelection(
          cartRef.current,
          productId,
          oldSize,
          newSize,
          oldColorName,
          resolvedColor
        )
      );

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const oldLine = await resolveServerLineId(
            productId,
            oldSize,
            oldColorName,
            sessionSnapshot
          );
          if (!isSameCartSession(sessionSnapshot)) return;
          if (!oldLine?.id) {
            applyCartState(snapshot, true);
            return;
          }
          // Add target variant first so out-of-stock rejection never destroys the original line
          await addServerCartItem({
            productId,
            size: newSize,
            colorName: resolvedColor,
            quantity: oldLine.quantity,
          });
          if (!isSameCartSession(sessionSnapshot)) return;
          const serverItems = await removeServerCartItem(oldLine.id);
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
      resolveServerLineId,
    ]
  );

  const saveItemForLater = useCallback(
    (productId: string, size: GarmentSize, colorName?: string) => {
      const target = cartRef.current.find((item) =>
        isMatchingCartVariant(item, productId, size, colorName)
      );
      if (!target) return;

      if (!authUserIdRef.current) {
        const { cart: nextCart, saved: nextSaved } = saveCartVariantForLater(
          cartRef.current,
          savedRef.current,
          productId,
          size,
          colorName
        );
        setSavedForLater(nextSaved);
        applyCartState(nextCart);
        return;
      }

      setCartSyncError(null);
      const prevSavedSnapshot = savedRef.current;
      const { cart: nextCart, saved: nextSaved } = saveCartVariantForLater(
        cartRef.current,
        prevSavedSnapshot,
        productId,
        size,
        colorName
      );
      setSavedForLater(nextSaved);
      applyCartState(nextCart);

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const serverLine = await resolveServerLineId(
            productId,
            size,
            colorName,
            sessionSnapshot
          );
          if (!isSameCartSession(sessionSnapshot)) return;
          if (!serverLine?.id) {
            applyCartState(snapshot, true);
            return;
          }
          const serverItems = await removeServerCartItem(serverLine.id);
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          if (isSameCartSession(sessionSnapshot)) {
            setSavedForLater(prevSavedSnapshot);
          }
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
      resolveServerLineId,
    ]
  );

  const moveSavedToCart = useCallback(
    (productId: string, size: GarmentSize, colorName?: string) => {
      const target = savedRef.current.find((item) =>
        isMatchingCartVariant(item, productId, size, colorName)
      );
      if (!target) return;

      if (!authUserIdRef.current) {
        const { cart: nextCart, saved: nextSaved } = moveSavedVariantToCart(
          cartRef.current,
          savedRef.current,
          productId,
          size,
          colorName
        );
        setSavedForLater(nextSaved);
        applyCartState(nextCart);
        return;
      }

      setCartSyncError(null);
      const prevSavedSnapshot = savedRef.current;
      const { cart: nextCart, saved: nextSaved } = moveSavedVariantToCart(
        cartRef.current,
        prevSavedSnapshot,
        productId,
        size,
        colorName
      );
      setSavedForLater(nextSaved);
      applyCartState(nextCart);

      const sessionSnapshot = captureCartSession();
      void enqueueCartMutation(async () => {
        if (!isSameCartSession(sessionSnapshot)) return;
        const snapshot = serverSnapshotRef.current;
        try {
          const serverItems = await addServerCartItem({
            productId: target.productId,
            size: target.size,
            colorName: target.colorName,
            quantity: target.quantity,
          });
          if (!isSameCartSession(sessionSnapshot)) return;
          applyCartState(serverItems, true);
        } catch (err) {
          if (isSameCartSession(sessionSnapshot)) {
            setSavedForLater(prevSavedSnapshot);
          }
          await reconcileFromServerOnFailure(err, snapshot, sessionSnapshot);
        }
      });
    },
    [
      applyCartState,
      captureCartSession,
      enqueueCartMutation,
      isSameCartSession,
      reconcileFromServerOnFailure,
    ]
  );

  const removeSavedItem = useCallback(
    (productId: string, size: GarmentSize, colorName?: string) => {
      setSavedForLater((prev) => removeCartVariantItem(prev, productId, size, colorName));
    },
    []
  );

  const replaceCartItems = useCallback(
    (items: CartItem[]) => {
      applyCartState(sanitizePersistedCart(items), Boolean(authUserIdRef.current));
    },
    [applyCartState]
  );

  const clearCart = useCallback(() => {
    if (!authUserIdRef.current) {
      applyCartState([]);
      return;
    }

    setCartSyncError(null);
    applyCartState([], true);

    const sessionSnapshot = captureCartSession();
    void enqueueCartMutation(async () => {
      if (!isSameCartSession(sessionSnapshot)) return;
      try {
        const cleared = await clearServerCart();
        if (!isSameCartSession(sessionSnapshot)) return;
        applyCartState(cleared, true);
      } catch (err) {
        await reconcileFromServerOnFailure(err, serverSnapshotRef.current, sessionSnapshot);
      }
    });
  }, [
    applyCartState,
    captureCartSession,
    enqueueCartMutation,
    isSameCartSession,
    reconcileFromServerOnFailure,
  ]);

  const setWishlistFromServer = useCallback((ids: string[], snapshots?: Product[]) => {
    setWishlistIds(Array.from(new Set(ids)));
    if (Array.isArray(snapshots) && snapshots.length > 0) {
      setWishlistSnapshots((prev) => {
        const next = { ...prev };
        for (const p of snapshots) {
          next[p.id] = p;
        }
        return next;
      });
    }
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
      savedForLater,
      wishlistIds,
      wishlistProducts,
      activeDrawer,
      openDrawer,
      closeDrawer,
      addToCart,
      updateCartQuantity,
      updateCartItemVariant,
      removeFromCart,
      saveItemForLater,
      moveSavedToCart,
      removeSavedItem,
      replaceCartItems,
      clearCart,
      toggleWishlist,
      setWishlistFromServer,
      isWishlisted,
      cartCount,
      cartSubtotalInr,
      cartSyncPending,
      cartSyncError,
      clearCartSyncError,
      refreshServerCart,
    }),
    [
      cart,
      savedForLater,
      wishlistIds,
      wishlistProducts,
      activeDrawer,
      openDrawer,
      closeDrawer,
      addToCart,
      updateCartQuantity,
      updateCartItemVariant,
      removeFromCart,
      saveItemForLater,
      moveSavedToCart,
      removeSavedItem,
      replaceCartItems,
      clearCart,
      toggleWishlist,
      setWishlistFromServer,
      isWishlisted,
      cartCount,
      cartSubtotalInr,
      cartSyncPending,
      cartSyncError,
      clearCartSyncError,
      refreshServerCart,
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
