import { ApiClientError, apiClient } from '@/lib/apiClient';
import type { Product } from '@/types/catalog';

export interface WishlistSyncResult {
  synced: boolean;
  productIds: string[];
  products?: Product[];
  message?: string;
}

/**
 * Reads authenticated customer wishlist from backend.
 * Contract: GET /api/v1/customer/wishlist
 */
export async function fetchCustomerWishlist(): Promise<WishlistSyncResult> {
  try {
    const res = await apiClient.get<{
      productIds?: string[];
      products?: Product[];
    }>('/customer/wishlist', { credentials: 'include', timeoutMs: 2500 });

    const productIds = Array.isArray(res.data?.productIds)
      ? res.data.productIds
      : Array.isArray(res.data?.products)
      ? res.data.products.map((p) => p.id)
      : [];

    return {
      synced: true,
      productIds,
      products: Array.isArray(res.data?.products) ? res.data.products : undefined,
    };
  } catch (err) {
    return {
      synced: false,
      productIds: [],
      message:
        err instanceof ApiClientError
          ? err.message
          : 'Wishlist sync endpoint (/api/v1/customer/wishlist) offline.',
    };
  }
}

/**
 * Reconciles guest local wishlist IDs into the signed-in account.
 * Contract: POST /api/v1/customer/wishlist/merge
 */
export async function mergeGuestWishlist(guestIds: string[]): Promise<WishlistSyncResult> {
  if (guestIds.length === 0) {
    return fetchCustomerWishlist();
  }
  try {
    const res = await apiClient.post<{
      productIds?: string[];
      products?: Product[];
    }>(
      '/customer/wishlist/merge',
      { productIds: guestIds },
      { credentials: 'include', timeoutMs: 3000 }
    );
    const productIds = Array.isArray(res.data?.productIds)
      ? res.data.productIds
      : guestIds;
    return {
      synced: true,
      productIds,
      products: Array.isArray(res.data?.products) ? res.data.products : undefined,
    };
  } catch {
    return {
      synced: false,
      productIds: guestIds,
      message: 'Wishlist merge endpoint pending backend; local wishlist preserved.',
    };
  }
}

export async function addCustomerWishlistItem(productId: string): Promise<boolean> {
  try {
    await apiClient.post(
      `/customer/wishlist/${encodeURIComponent(productId)}`,
      {},
      { credentials: 'include', timeoutMs: 2500 }
    );
    return true;
  } catch {
    return false;
  }
}

export async function removeCustomerWishlistItem(productId: string): Promise<boolean> {
  try {
    await apiClient.delete(`/customer/wishlist/${encodeURIComponent(productId)}`, {
      credentials: 'include',
      timeoutMs: 2500,
    });
    return true;
  } catch {
    return false;
  }
}
