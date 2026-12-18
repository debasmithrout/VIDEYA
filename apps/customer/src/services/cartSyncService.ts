import type { CartItem } from '@/context/StorefrontContext';
import { apiClient, ApiClientError } from '@/lib/apiClient';
import type { GarmentSize } from '@/types/catalog';

export interface GuestCartMergeResult {
  merged: boolean;
  items: CartItem[] | null;
  statusMessage?: string;
}

interface BackendCartItemShape {
  id?: string;
  productId?: string;
  variantId?: string;
  slug?: string;
  title?: string;
  subtitle?: string;
  size?: GarmentSize;
  availableSizes?: GarmentSize[];
  colorName?: string;
  priceInr?: number;
  sellingUnitInr?: number;
  quantity?: number;
  publicId?: string;
  tone?: CartItem['tone'];
  silhouette?: CartItem['silhouette'];
}

export interface ServerCartEnvelopeData {
  items?: unknown;
}

export function normalizeServerCartItems(rawItems: unknown): CartItem[] | null {
  if (!Array.isArray(rawItems)) return null;
  return rawItems
    .filter((entry): entry is BackendCartItemShape => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
      ...(typeof entry.id === 'string' && entry.id.trim().length > 0 ? { id: entry.id.trim() } : {}),
      ...(typeof entry.variantId === 'string' && entry.variantId.trim().length > 0
        ? { variantId: entry.variantId.trim() }
        : {}),
      productId: String(entry.productId ?? ''),
      slug: String(entry.slug ?? ''),
      title: String(entry.title ?? ''),
      subtitle: String(entry.subtitle ?? ''),
      size: (entry.size as GarmentSize) || 'M',
      availableSizes: Array.isArray(entry.availableSizes) ? entry.availableSizes : undefined,
      colorName: String(entry.colorName || 'Default'),
      priceInr:
        typeof entry.priceInr === 'number' && Number.isFinite(entry.priceInr)
          ? entry.priceInr
          : typeof entry.sellingUnitInr === 'number' && Number.isFinite(entry.sellingUnitInr)
            ? entry.sellingUnitInr
            : 0,
      quantity:
        typeof entry.quantity === 'number' && Number.isFinite(entry.quantity)
          ? Math.max(1, Math.floor(entry.quantity))
          : 1,
      publicId: String(entry.publicId ?? ''),
      tone: entry.tone,
      silhouette: entry.silhouette,
    }))
    .filter((i) => i.productId.length > 0);
}

function unwrapCartItems(data: ServerCartEnvelopeData | undefined | null): CartItem[] {
  const items = normalizeServerCartItems(data?.items);
  if (!items) {
    throw new ApiClientError('Server returned an unexpected cart format.', 500, 'INVALID_RESPONSE');
  }
  return items;
}

export async function fetchServerCart(): Promise<CartItem[]> {
  const res = await apiClient.get<ServerCartEnvelopeData>('/cart', {
    credentials: 'include',
    timeoutMs: 4000,
  });
  return unwrapCartItems(res.data);
}

export async function addServerCartItem(input: {
  productId: string;
  variantId?: string;
  size: GarmentSize;
  colorName?: string;
  quantity: number;
}): Promise<CartItem[]> {
  const payload: Record<string, unknown> = {
    productId: input.productId,
    size: input.size,
    quantity: Math.max(1, Math.floor(input.quantity)),
  };
  if (input.variantId && input.variantId.trim().length > 0) {
    payload.variantId = input.variantId.trim();
  }
  if (input.colorName && input.colorName.trim().length > 0 && input.colorName.trim() !== 'Default') {
    payload.colorName = input.colorName.trim();
  }
  const res = await apiClient.post<ServerCartEnvelopeData>('/cart/items', payload, {
    credentials: 'include',
    timeoutMs: 5000,
  });
  return unwrapCartItems(res.data);
}

export async function updateServerCartItemQuantity(
  itemId: string,
  quantity: number
): Promise<CartItem[]> {
  const res = await apiClient.patch<ServerCartEnvelopeData>(
    `/cart/items/${encodeURIComponent(itemId)}`,
    { quantity: Math.max(1, Math.floor(quantity)) },
    { credentials: 'include', timeoutMs: 5000 }
  );
  return unwrapCartItems(res.data);
}

export async function removeServerCartItem(itemId: string): Promise<CartItem[]> {
  const res = await apiClient.delete<ServerCartEnvelopeData>(
    `/cart/items/${encodeURIComponent(itemId)}`,
    { credentials: 'include', timeoutMs: 5000 }
  );
  return unwrapCartItems(res.data);
}

export async function clearServerCart(): Promise<CartItem[]> {
  const res = await apiClient.delete<ServerCartEnvelopeData>('/cart', {
    credentials: 'include',
    timeoutMs: 5000,
  });
  return unwrapCartItems(res.data);
}

/**
 * Reconciles authenticated customer cart on login or page reload without double-posting
 * previously synced items on refresh.
 * - Reload (`prevSyncedUserId === userId`) -> fetches authoritative `GET /cart`.
 * - Account switch (`prevSyncedUserId && prevSyncedUserId !== userId`) -> discards old account cache and fetches `GET /cart`.
 * - Guest -> Auth transition (`!prevSyncedUserId` & guest items present) -> posts guest items once then fetches `GET /cart`.
 */
export async function reconcileAuthenticatedCart(params: {
  userId: string;
  currentItems: CartItem[];
  prevSyncedUserId: string | null;
}): Promise<GuestCartMergeResult> {
  const { userId, currentItems, prevSyncedUserId } = params;

  if (prevSyncedUserId === userId || (prevSyncedUserId !== null && prevSyncedUserId !== userId)) {
    try {
      const items = await fetchServerCart();
      return { merged: true, items };
    } catch {
      return { merged: false, items: null };
    }
  }

  if (currentItems.length === 0) {
    try {
      const items = await fetchServerCart();
      return { merged: true, items };
    } catch {
      return { merged: false, items: null };
    }
  }

  let partialFailureMsg: string | undefined;
  let networkOrAuthAbort = false;
  let lastServerItems: CartItem[] | null = null;

  for (const item of currentItems) {
    try {
      lastServerItems = await addServerCartItem({
        productId: item.productId,
        variantId: item.variantId,
        size: item.size,
        colorName: item.colorName,
        quantity: item.quantity,
      });
    } catch (err) {
      if (err instanceof ApiClientError && (err.status === 0 || err.status === 401 || err.status >= 500)) {
        networkOrAuthAbort = true;
        break;
      }
      partialFailureMsg =
        err instanceof Error
          ? err.message
          : 'Some bag items exceeded available stock and were reconciled with the server.';
    }
  }

  if (networkOrAuthAbort) {
    return {
      merged: false,
      items: null,
      statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
    };
  }

  // Only perform an extra GET /cart if a line failed after previous lines succeeded (or nothing returned yet)
  if (!lastServerItems || partialFailureMsg) {
    try {
      const items = await fetchServerCart();
      return {
        merged: true,
        items,
        ...(partialFailureMsg ? { statusMessage: partialFailureMsg } : {}),
      };
    } catch {
      return {
        merged: false,
        items: null,
        statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
      };
    }
  }

  return {
    merged: true,
    items: lastServerItems,
  };
}

/**
 * Reconciles guest localStorage bag lines with authenticated server cart on sign-in.
 * Authoritative v1.0 contract: POST /api/v1/cart/items + GET /api/v1/cart
 * (`/cart/merge` is intentionally excluded from v1.0 scope).
 * Never discards local guest items when backend endpoints are offline or unavailable.
 */
export async function syncGuestCartOnLogin(
  guestItems: CartItem[]
): Promise<GuestCartMergeResult> {
  if (guestItems.length === 0) {
    try {
      const res = await apiClient.get<{ items?: unknown }>('/cart', {
        credentials: 'include',
        timeoutMs: 2500,
      });
      const items = normalizeServerCartItems(res.data?.items);
      return { merged: Boolean(items), items };
    } catch {
      return { merged: false, items: null };
    }
  }

  try {
    for (const item of guestItems) {
      await apiClient.post(
        '/cart/items',
        {
          productId: item.productId,
          size: item.size,
          colorName: item.colorName,
          quantity: item.quantity,
        },
        { credentials: 'include', timeoutMs: 2500 }
      );
    }
    const serverCart = await apiClient.get<{ items?: unknown }>('/cart', {
      credentials: 'include',
      timeoutMs: 2500,
    });
    const items = normalizeServerCartItems(serverCart.data?.items);
    return {
      merged: Boolean(items),
      items,
    };
  } catch {
    return {
      merged: false,
      items: null,
      statusMessage: 'Cart sync unavailable; local bag preserved cleanly.',
    };
  }
}
