import {
  AdminApiError,
  adminApiClient,
  isDevFixtureModeEnabled,
} from '@/services/adminApiClient';
import type { GarmentSize } from '@/types/admin';

export interface RestockDemandEntry {
  productId: string;
  productName: string;
  skuPrefix: string;
  variantId: string;
  size: GarmentSize;
  colorName: string;
  subscriberCount: number;
  currentStockQty: number;
  lastRequestedAt: string;
  isDevFixture?: boolean;
}

export interface RestockDemandResult {
  items: RestockDemandEntry[];
  totalWaitingSubscribers: number;
  source: 'backend_api' | 'dev_fixture' | 'backend_offline';
  message?: string;
}

const DEV_RESTOCK_DEMAND_FIXTURE: RestockDemandEntry[] =
  import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__
    ? [
        {
          productId: 'prod-vdy-02',
          productName: 'Monolith Storm Overcoat',
          skuPrefix: 'VDY-OW-02',
          variantId: 'var-02-m',
          size: 'M',
          colorName: 'Midnight Navy',
          subscriberCount: 38,
          currentStockQty: 0,
          lastRequestedAt: '2026-12-12T11:20:00Z',
          isDevFixture: true,
        },
        {
          productId: 'prod-vdy-03',
          productName: 'Kinetics Double-Pleat Trouser',
          skuPrefix: 'VDY-TR-03',
          variantId: 'var-03-32',
          size: '32',
          colorName: 'Charcoal Slate',
          subscriberCount: 24,
          currentStockQty: 0,
          lastRequestedAt: '2026-12-11T16:45:00Z',
          isDevFixture: true,
        },
      ]
    : [];

/**
 * Fetches anonymized size-variant waitlist demand counts for Inventory & Analytics teams.
 * Customer PII (emails/mobiles) is NEVER returned or rendered here.
 * Contract: GET /api/v1/admin/inventory/restock-demand
 */
export async function fetchAdminRestockDemand(): Promise<RestockDemandResult> {
  if (isDevFixtureModeEnabled()) {
    const total = DEV_RESTOCK_DEMAND_FIXTURE.reduce((s, r) => s + r.subscriberCount, 0);
    return {
      items: DEV_RESTOCK_DEMAND_FIXTURE,
      totalWaitingSubscribers: total,
      source: 'dev_fixture',
      message: 'DEMO / MOCK PREVIEW — Size-wise restock demand waitlist fixtures.',
    };
  }

  try {
    const res = await adminApiClient.get<{
      items: RestockDemandEntry[];
      totalWaitingSubscribers?: number;
    }>('/admin/inventory/restock-demand', { timeoutMs: 3000 });
    const items = Array.isArray(res.data?.items) ? res.data.items : [];
    const total =
      typeof res.data?.totalWaitingSubscribers === 'number'
        ? res.data.totalWaitingSubscribers
        : items.reduce((s, r) => s + r.subscriberCount, 0);
    return {
      items,
      totalWaitingSubscribers: total,
      source: 'backend_api',
    };
  } catch (err) {
    return {
      items: [],
      totalWaitingSubscribers: 0,
      source: 'backend_offline',
      message:
        err instanceof AdminApiError
          ? err.message
          : 'Restock demand endpoint (/api/v1/admin/inventory/restock-demand) awaiting backend.',
    };
  }
}
