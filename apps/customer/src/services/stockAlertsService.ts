import { ApiClientError, apiClient } from '@/lib/apiClient';
import type { GarmentSize } from '@/types/catalog';

export interface StockAlertSubscriptionPayload {
  productId: string;
  variantId: string;
  size: GarmentSize;
  colorName: string;
  email: string;
}

export interface StockAlertSubscriptionResult {
  subscribed: boolean;
  alreadySubscribed?: boolean;
  pendingBackendConnection?: boolean;
  message: string;
}

export interface CustomerStockAlertRecord {
  id: string;
  productId: string;
  productSlug: string;
  productTitle: string;
  variantId: string;
  size: GarmentSize;
  colorName: string;
  status: 'active' | 'notified' | 'cancelled';
  createdAt: string;
}

export function isValidNotificationEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Registers customer interest for a specific out-of-stock variant (productId + variantId).
 * Contract: POST /api/v1/products/:idOrSlug/variants/:variantId/notify-me
 * Never claims email/SMS dispatch occurred when backend returns 404/503/network failure.
 */
export async function subscribeVariantRestockAlert(
  payload: StockAlertSubscriptionPayload
): Promise<StockAlertSubscriptionResult> {
  const email = payload.email.trim();
  if (!isValidNotificationEmail(email)) {
    return {
      subscribed: false,
      message: 'Enter a valid email address so we can send a restock notification.',
    };
  }
  if (!payload.productId || !payload.variantId) {
    return {
      subscribed: false,
      message: 'Select a specific size and colorway variant before subscribing.',
    };
  }

  try {
    const res = await apiClient.post<{ id?: string; message?: string }>(
      `/products/${encodeURIComponent(payload.productId)}/variants/${encodeURIComponent(
        payload.variantId
      )}/notify-me`,
      {
        size: payload.size,
        colorName: payload.colorName,
        email,
        channel: 'email',
      },
      { credentials: 'include', timeoutMs: 3000 }
    );
    return {
      subscribed: true,
      message:
        res.data?.message ||
        `Registered! You will be notified at ${email} if Size ${payload.size} (${payload.colorName}) restocks.`,
    };
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 409) {
      return {
        subscribed: true,
        alreadySubscribed: true,
        message: `You are already subscribed for restock updates on Size ${payload.size} (${payload.colorName}).`,
      };
    }
    if (err instanceof ApiClientError && (err.status === 400 || err.status === 422)) {
      return {
        subscribed: false,
        message: err.message,
      };
    }

    const detail =
      err instanceof ApiClientError
        ? err.message
        : 'Back-in-stock API unreachable.';
    return {
      subscribed: false,
      pendingBackendConnection: true,
      message: `Unable to save restock alert on backend (/notify-me unavailable): ${detail}`,
    };
  }
}

export async function fetchMyStockAlerts(): Promise<{
  alerts: CustomerStockAlertRecord[];
  backendOnline: boolean;
}> {
  try {
    const res = await apiClient.get<{ alerts: CustomerStockAlertRecord[] }>(
      '/customer/stock-alerts',
      { credentials: 'include', timeoutMs: 2500 }
    );
    return {
      alerts: Array.isArray(res.data?.alerts) ? res.data.alerts : [],
      backendOnline: true,
    };
  } catch {
    return { alerts: [], backendOnline: false };
  }
}

export async function cancelMyStockAlert(alertId: string): Promise<boolean> {
  try {
    await apiClient.delete(`/customer/stock-alerts/${encodeURIComponent(alertId)}`, {
      credentials: 'include',
      timeoutMs: 2500,
    });
    return true;
  } catch {
    return false;
  }
}
