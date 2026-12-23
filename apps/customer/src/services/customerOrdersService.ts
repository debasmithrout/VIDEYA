import {
  DEV_CUSTOMER_ORDERS_FIXTURE,
  DEV_CUSTOMER_REVIEWS_FIXTURE,
} from '@/data/accountDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type {
  AccountDataResult,
  CustomerOrder,
  OrderFilterTab,
  OrderSortOrder,
  OrderTrackingStage,
  OrderTrackingStageKey,
  ProductReviewInput,
  ProductReviewRecord,
} from '@/types/account';

export const CANONICAL_ORDER_STAGES: Array<{
  key: OrderTrackingStageKey;
  label: string;
  fallbackDesc: string;
}> = [
  { key: 'order_placed', label: 'Order Placed', fallbackDesc: 'Awaiting order confirmation.' },
  {
    key: 'payment_confirmed',
    label: 'Payment Confirmed',
    fallbackDesc: 'Awaiting payment webhook confirmation.',
  },
  { key: 'processing', label: 'Processing', fallbackDesc: 'Atelier garment prep & QC.' },
  { key: 'packed', label: 'Packed', fallbackDesc: 'Sealed packaging & invoice enclosure.' },
  { key: 'shipped', label: 'Shipped', fallbackDesc: 'Courier pickup & AWB tracking.' },
  {
    key: 'out_for_delivery',
    label: 'Out for Delivery',
    fallbackDesc: 'Assigned for doorstep delivery.',
  },
  {
    key: 'delivered',
    label: 'Delivered',
    fallbackDesc: 'Requires backend Delivery OTP completion event.',
  },
];

/**
 * Normalizes tracking stages from backend events without fabricating timestamps or
 * falsely marking orders as Delivered if no delivered event exists.
 */
export function buildTrackingTimeline(
  backendEvents: OrderTrackingStage[]
): OrderTrackingStage[] {
  const safeEvents = Array.isArray(backendEvents) ? backendEvents : [];
  const byKey = new Map(safeEvents.map((ev) => [ev.key, ev]));
  return CANONICAL_ORDER_STAGES.map((stage) => {
    const match = byKey.get(stage.key);
    if (match) return match;
    return {
      key: stage.key,
      label: stage.label,
      status: 'upcoming',
      timestamp: null,
      description: stage.fallbackDesc,
      locationOrHub: null,
    };
  });
}

export function filterAndSortOrders(
  orders: CustomerOrder[],
  filter: OrderFilterTab,
  searchQuery: string,
  sort: OrderSortOrder
): CustomerOrder[] {
  const q = searchQuery.trim().toLowerCase();
  const safeOrders = Array.isArray(orders) ? orders : [];

  const filtered = safeOrders.filter((order) => {
    if (filter === 'active') {
      if (['delivered', 'cancelled', 'returned'].includes(order.orderStatus)) return false;
    } else if (filter === 'delivered' && order.orderStatus !== 'delivered') {
      return false;
    } else if (filter === 'cancelled' && order.orderStatus !== 'cancelled') {
      return false;
    } else if (filter === 'returned' && order.orderStatus !== 'returned') {
      return false;
    }

    if (!q) return true;
    const matchesOrderNum = order.orderNumber.toLowerCase().includes(q);
    const matchesItem = order.items.some((item) => item.title.toLowerCase().includes(q));
    return matchesOrderNum || matchesItem;
  });

  return [...filtered].sort((a, b) => {
    const tA = new Date(a.orderDate).getTime();
    const tB = new Date(b.orderDate).getTime();
    return sort === 'newest' ? tB - tA : tA - tB;
  });
}

export async function fetchCustomerOrders(options: {
  isDevPreview: boolean;
  simulateEmpty?: boolean;
}): Promise<AccountDataResult<CustomerOrder[]>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: options.simulateEmpty ? [] : DEV_CUSTOMER_ORDERS_FIXTURE,
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<CustomerOrder[]>('/customer/orders', {
    credentials: 'include',
  });
  if (!Array.isArray(res.data)) {
    throw new ApiClientError('Malformed orders response from backend (expected list).', 502, 'INVALID_RESPONSE');
  }
  return { data: res.data, source: 'api' };
}

export async function fetchCustomerOrderDetail(
  orderId: string,
  options: { isDevPreview: boolean; simulateEmpty?: boolean }
): Promise<AccountDataResult<CustomerOrder | null>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    if (options.simulateEmpty) return { data: null, source: 'dev_fixture' };
    const found =
      DEV_CUSTOMER_ORDERS_FIXTURE.find(
        (o) => o.id === orderId || o.orderNumber === orderId
      ) ?? null;
    return { data: found, source: 'dev_fixture' };
  }

  const res = await apiClient.get<CustomerOrder>(
    `/customer/orders/${encodeURIComponent(orderId)}`,
    { credentials: 'include' }
  );
  return { data: res.data, source: 'api' };
}

export async function fetchOrderTrackingTimeline(
  orderId: string,
  options: { isDevPreview: boolean }
): Promise<AccountDataResult<OrderTrackingStage[]>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    const found = DEV_CUSTOMER_ORDERS_FIXTURE.find((o) => o.id === orderId);
    return {
      data: buildTrackingTimeline(found?.timeline ?? []),
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<OrderTrackingStage[]>(
    `/customer/orders/${encodeURIComponent(orderId)}/tracking`,
    { credentials: 'include' }
  );
  return { data: buildTrackingTimeline(res.data), source: 'api' };
}

export async function fetchCustomerReviews(options: {
  isDevPreview: boolean;
  simulateEmpty?: boolean;
}): Promise<AccountDataResult<ProductReviewRecord[]>> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return {
      data: options.simulateEmpty ? [] : DEV_CUSTOMER_REVIEWS_FIXTURE,
      source: 'dev_fixture',
    };
  }

  const res = await apiClient.get<ProductReviewRecord[]>('/customer/reviews', {
    credentials: 'include',
  });
  return { data: res.data, source: 'api' };
}

/**
 * Proposed review submission interface prepared for Phase 5 backend review moderation.
 * Client never fabricates verified purchase approval.
 */
export async function submitCustomerProductReview(
  input: ProductReviewInput
): Promise<ProductReviewRecord> {
  const res = await apiClient.post<ProductReviewRecord>('/customer/reviews', input, {
    credentials: 'include',
  });
  return res.data;
}
