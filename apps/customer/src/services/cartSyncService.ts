import type { CartItem } from '@/context/StorefrontContext';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import type { GarmentSize } from '@/types/catalog';

export interface GuestCartMergeResult {
  merged: boolean;
  items: CartItem[] | null;
  statusMessage?: string;
}

interface BackendCartItemShape {
  productId?: string;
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

function normalizeServerCartItems(rawItems: unknown): CartItem[] | null {
  if (!Array.isArray(rawItems)) return null;
  return rawItems
    .filter((entry): entry is BackendCartItemShape => Boolean(entry && typeof entry === 'object'))
    .map((entry) => ({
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

/**
 * Reconciles guest localStorage bag lines with authenticated server cart on sign-in.
 * Prefers POST /api/v1/cart/merge; when absent (404) against Phase 3 backend,
 * replays guest items to POST /api/v1/cart/items and reads GET /api/v1/cart.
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
    const res = await apiClient.post<{ items?: unknown }>(
      '/cart/merge',
      {
        items: guestItems.map((item) => ({
          productId: item.productId,
          size: item.size,
          colorName: item.colorName,
          quantity: item.quantity,
        })),
      },
      { credentials: 'include', timeoutMs: 3000 }
    );
    const mergedItems = normalizeServerCartItems(res.data?.items);
    return {
      merged: Boolean(mergedItems),
      items: mergedItems,
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 404) {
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

    return {
      merged: false,
      items: null,
      statusMessage: 'Cart merge endpoint pending backend; local bag preserved cleanly.',
    };
  }
}
