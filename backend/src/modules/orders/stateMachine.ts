import { ConflictError } from '../../utils/errors.js';
import type {
  CustomerOrderStatus,
  InternalOrderStatus,
  OrderPaymentStatus,
} from './types.js';

const ALLOWED_ORDER_TRANSITIONS: Readonly<
  Record<InternalOrderStatus, ReadonlyArray<InternalOrderStatus>>
> = {
  payment_pending: ['confirmed', 'cancelled', 'failed'],
  confirmed: ['processing', 'cancelled', 'refunded'],
  processing: ['packed', 'shipped', 'delivered', 'cancelled', 'refunded'],
  packed: ['shipped', 'cancelled', 'refunded'],
  shipped: ['out_for_delivery', 'delivered', 'returned', 'refunded'],
  out_for_delivery: ['delivered', 'returned', 'refunded'],
  delivered: ['returned', 'refunded'],
  cancelled: ['refunded'],
  failed: ['payment_pending'],
  returned: ['refunded'],
  refunded: [],
};

export function isValidOrderTransition(
  fromStatus: InternalOrderStatus,
  toStatus: InternalOrderStatus
): boolean {
  return ALLOWED_ORDER_TRANSITIONS[fromStatus].includes(toStatus);
}

/**
 * Guards order lifecycle transitions against arbitrary, invalid, or forged status updates.
 */
export function assertValidOrderTransition(
  fromStatus: InternalOrderStatus,
  toStatus: InternalOrderStatus
): void {
  if (!isValidOrderTransition(fromStatus, toStatus)) {
    throw new ConflictError(
      `Invalid order state transition from "${fromStatus}" to "${toStatus}".`,
      'INVALID_ORDER_TRANSITION',
      { fromStatus, toStatus }
    );
  }
}

export function mapInternalToCustomerOrderStatus(
  status: InternalOrderStatus
): CustomerOrderStatus {
  switch (status) {
    case 'payment_pending':
      return 'placed';
    case 'confirmed':
      return 'payment_confirmed';
    case 'processing':
      return 'processing';
    case 'packed':
      return 'packed';
    case 'shipped':
      return 'shipped';
    case 'out_for_delivery':
      return 'out_for_delivery';
    case 'delivered':
      return 'delivered';
    case 'cancelled':
    case 'failed':
      return 'cancelled';
    case 'returned':
    case 'refunded':
      return 'returned';
  }
}

export function mapOrderPaymentStatusForCustomer(
  status: OrderPaymentStatus
): 'paid' | 'pending' | 'failed' | 'refunded' {
  switch (status) {
    case 'paid':
    case 'refund_required':
      return 'paid';
    case 'pending':
      return 'pending';
    case 'failed':
      return 'failed';
    case 'refunded':
      return 'refunded';
  }
}
