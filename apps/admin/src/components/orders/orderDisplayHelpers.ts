import type { BadgeTone } from '@/components/common/AdminPrimitives';
import type { AdminOrder, OrderStatus, PaymentStatus } from '@/types/admin';

export type OrderShippingStatus = AdminOrder['shippingStatus'];

export const NEXT_ALLOWED_ACTIONS: Record<
  OrderStatus,
  { next: OrderStatus; label: string; tone?: 'primary' | 'danger' }[]
> = {
  payment_pending: [
    { next: 'confirmed', label: 'Confirm Payment (Verified)' },
    { next: 'cancelled', label: 'Cancel Order', tone: 'danger' },
    { next: 'failed', label: 'Mark Failed', tone: 'danger' },
  ],
  confirmed: [
    { next: 'processing', label: 'Move to Processing' },
    { next: 'packed', label: 'Mark Packed' },
    { next: 'cancelled', label: 'Cancel Order', tone: 'danger' },
  ],
  processing: [
    { next: 'packed', label: 'Mark Packed' },
    { next: 'cancelled', label: 'Cancel Order', tone: 'danger' },
  ],
  packed: [{ next: 'shipped', label: 'Mark Dispatched' }],
  shipped: [
    { next: 'out_for_delivery', label: 'Out for Delivery' },
    { next: 'delivered', label: 'Mark Delivered' },
  ],
  out_for_delivery: [{ next: 'delivered', label: 'Mark Delivered' }],
  delivered: [{ next: 'returned', label: 'Mark Returned', tone: 'danger' }],
  cancelled: [],
  failed: [],
  returned: [{ next: 'refunded', label: 'Mark Refunded' }],
  refunded: [],
};

export const ORDER_STATUS_META: Record<OrderStatus, { label: string; tone: BadgeTone }> = {
  payment_pending: { label: 'Payment Pending', tone: 'warning' },
  confirmed: { label: 'Confirmed', tone: 'accent' },
  processing: { label: 'Processing', tone: 'accent' },
  packed: { label: 'Packed', tone: 'navy' },
  shipped: { label: 'Shipped', tone: 'accent' },
  out_for_delivery: { label: 'Out for Delivery', tone: 'warning' },
  delivered: { label: 'Delivered', tone: 'success' },
  cancelled: { label: 'Cancelled', tone: 'error' },
  failed: { label: 'Failed', tone: 'error' },
  returned: { label: 'Returned', tone: 'warning' },
  refunded: { label: 'Refunded', tone: 'neutral' },
};

export const PAYMENT_STATUS_META: Record<PaymentStatus, { label: string; tone: BadgeTone }> = {
  pending: { label: 'Pending', tone: 'warning' },
  authorized: { label: 'Authorized', tone: 'accent' },
  paid: { label: 'Paid', tone: 'success' },
  refunded: { label: 'Refunded', tone: 'neutral' },
  refund_required: { label: 'Refund Required', tone: 'warning' },
  failed: { label: 'Failed', tone: 'error' },
};

export const SHIPPING_STATUS_META: Record<OrderShippingStatus, { label: string; tone: BadgeTone }> = {
  pending_pickup: { label: 'Pending Pickup', tone: 'neutral' },
  manifested: { label: 'Manifested', tone: 'accent' },
  dispatched: { label: 'Dispatched', tone: 'accent' },
  cancelled: { label: 'Cancelled', tone: 'error' },
  not_shipped: { label: 'Not Shipped', tone: 'neutral' },
  in_transit: { label: 'In Transit', tone: 'accent' },
  out_for_delivery: { label: 'Out for Delivery', tone: 'warning' },
  delivered: { label: 'Delivered', tone: 'success' },
  rto: { label: 'RTO', tone: 'error' },
};

export type OrderSortOption = 'newest' | 'oldest' | 'highest_total' | 'lowest_total';

export interface OrderFilterCriteria {
  query: string;
  orderStatus: 'all' | OrderStatus;
  paymentStatus: 'all' | PaymentStatus;
  shippingStatus: 'all' | OrderShippingStatus;
  dateFrom: string;
  dateTo: string;
  sort: OrderSortOption;
}

export interface OrderLoadedMetrics {
  totalLoaded: number;
  awaitingDispatchCount: number;
  inTransitCount: number;
  deliveredCount: number;
  attentionCount: number;
  paidRevenueInr: number;
}

export function parseIstOrIsoTimestamp(raw: string): number {
  if (!raw) return 0;
  const normalized = raw.replace(/\s+IST$/i, '').replace(/,/g, '');
  const parsed = Date.parse(normalized);
  return Number.isNaN(parsed) ? 0 : parsed;
}

export function computeOrderMetrics(orders: AdminOrder[]): OrderLoadedMetrics {
  let awaitingDispatchCount = 0;
  let inTransitCount = 0;
  let deliveredCount = 0;
  let attentionCount = 0;
  let paidRevenueInr = 0;

  for (const order of orders) {
    if (
      order.orderStatus === 'confirmed' ||
      order.orderStatus === 'processing' ||
      order.orderStatus === 'packed'
    ) {
      awaitingDispatchCount += 1;
    }
    if (order.orderStatus === 'shipped' || order.orderStatus === 'out_for_delivery') {
      inTransitCount += 1;
    }
    if (order.orderStatus === 'delivered') {
      deliveredCount += 1;
    }
    if (
      order.orderStatus === 'payment_pending' ||
      order.orderStatus === 'cancelled' ||
      order.orderStatus === 'failed' ||
      order.orderStatus === 'returned'
    ) {
      attentionCount += 1;
    }
    if (order.paymentStatus === 'paid') {
      paidRevenueInr += order.totalAmountInr;
    }
  }

  return {
    totalLoaded: orders.length,
    awaitingDispatchCount,
    inTransitCount,
    deliveredCount,
    attentionCount,
    paidRevenueInr,
  };
}

export function filterAndSortOrders(
  orders: AdminOrder[],
  criteria: OrderFilterCriteria
): AdminOrder[] {
  const q = criteria.query.trim().toLowerCase();
  const fromMs = criteria.dateFrom ? new Date(`${criteria.dateFrom}T00:00:00`).getTime() : null;
  const toMs = criteria.dateTo ? new Date(`${criteria.dateTo}T23:59:59.999`).getTime() : null;

  const filtered = orders.filter((order) => {
    if (criteria.orderStatus !== 'all' && order.orderStatus !== criteria.orderStatus) {
      return false;
    }
    if (criteria.paymentStatus !== 'all' && order.paymentStatus !== criteria.paymentStatus) {
      return false;
    }
    if (criteria.shippingStatus !== 'all' && order.shippingStatus !== criteria.shippingStatus) {
      return false;
    }
    if (fromMs !== null || toMs !== null) {
      const createdMs = parseIstOrIsoTimestamp(order.orderDateIst);
      if (createdMs > 0) {
        if (fromMs !== null && createdMs < fromMs) return false;
        if (toMs !== null && createdMs > toMs) return false;
      }
    }
    if (q) {
      const hay = `${order.orderNumber} ${order.customerName} ${order.id} ${order.items
        .map((i) => `${i.productName} ${i.sku}`)
        .join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (criteria.sort === 'highest_total') return b.totalAmountInr - a.totalAmountInr;
    if (criteria.sort === 'lowest_total') return a.totalAmountInr - b.totalAmountInr;
    const aMs = parseIstOrIsoTimestamp(a.orderDateIst);
    const bMs = parseIstOrIsoTimestamp(b.orderDateIst);
    return criteria.sort === 'oldest' ? aMs - bMs : bMs - aMs;
  });
  return sorted;
}
