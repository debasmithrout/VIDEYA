import { ServiceUnavailableError } from '../../utils/errors.js';
import type { CustomerAddressDto } from '../customer-addresses/types.js';
import type {
  IdempotencyRecord,
  InternalOrderStatus,
  InventoryReservationStatus,
  OrderBillingSnapshot,
  OrderItemSnapshotRecord,
  OrderPaymentStatus,
  OrderRecord,
  OrderTrackingStageDto,
  PaymentMethodId,
} from './types.js';

export interface ReserveOrderItemInput {
  productId: string;
  variantId: string;
  quantity: number;
  snapshot: Omit<OrderItemSnapshotRecord, 'id' | 'orderId'>;
}

export interface CreateOrderAtomicInput {
  orderNumber: string;
  gatewayOrderRef: string;
  customerId: string;
  orderStatus: InternalOrderStatus;
  paymentStatus: OrderPaymentStatus;
  paymentMethod: PaymentMethodId;
  estimatedDeliveryText: string;
  expiresAt: string;
  shippingAddress: CustomerAddressDto;
  billing: OrderBillingSnapshot;
  items: ReserveOrderItemInput[];
  initialTimeline: OrderTrackingStageDto[];
  couponId?: string | null;
}

export type AcquireIdempotencyResult =
  | { state: 'acquired' }
  | { state: 'replay'; record: IdempotencyRecord }
  | { state: 'conflict' }
  | { state: 'in_progress' };

export interface OrderRepositoryPort {
  isConfigured(): boolean;
  /**
   * Executes inside a single DB transaction (Supabase RPC in production):
   * locks inventory rows, verifies stock >= requested quantity, decrements stock atomically,
   * inserts `inventory_reservations`, `orders`, `order_items`, `order_address_snapshots`,
   * `gst_tax_breakdowns`, `order_tracking_events`, and commits BEFORE external Cashfree calls.
   */
  createOrderWithAtomicReservation(input: CreateOrderAtomicInput): Promise<OrderRecord>;
  findByIdForCustomer(orderIdOrNumber: string, customerId: string): Promise<OrderRecord | null>;
  findByIdInternal(orderId: string): Promise<OrderRecord | null>;
  findByGatewayOrderRef(gatewayOrderRef: string): Promise<OrderRecord | null>;
  listByCustomerId(customerId: string): Promise<OrderRecord[]>;
  updateOrderStateAndReservation(params: {
    orderId: string;
    nextOrderStatus: InternalOrderStatus;
    nextPaymentStatus: OrderPaymentStatus;
    nextReservationStatus?: InventoryReservationStatus;
    releaseReservedStock?: boolean;
    invoiceNumber?: string | null;
    invoiceIssuedAt?: string | null;
    trackingEvent?: OrderTrackingStageDto;
  }): Promise<OrderRecord>;
  reReserveOrderForRetry(orderId: string): Promise<{ reserved: boolean; order: OrderRecord }>;
  listExpiredPendingPaymentOrders(nowIso: string): Promise<OrderRecord[]>;
  expireOnlinePendingOrderAtomic(params: {
    orderId: string;
    nowIso: string;
    trackingEvent: OrderTrackingStageDto;
  }): Promise<{ expired: boolean; order: OrderRecord | null }>;
  releaseCodOrderReservationsAtomic(params: {
    orderId: string;
    releaseReason: 'cancelled' | 'rto';
    nextOrderStatus: 'cancelled' | 'returned';
    trackingEvent: OrderTrackingStageDto;
  }): Promise<{ released: boolean; order: OrderRecord }>;
}

export interface IdempotencyRepositoryPort {
  isConfigured(): boolean;
  acquireOrReuseKey(
    customerId: string,
    idempotencyKey: string,
    requestHash: string
  ): Promise<AcquireIdempotencyResult>;
  markCompleted(
    customerId: string,
    idempotencyKey: string,
    orderId: string,
    responsePayload: Record<string, unknown>
  ): Promise<void>;
  markFailed(customerId: string, idempotencyKey: string): Promise<void>;
}

function unconfiguredOrdersError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase orders, inventory reservation, and idempotency integration are not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredOrderRepository(): OrderRepositoryPort {
  return {
    isConfigured: () => false,
    createOrderWithAtomicReservation: async () => {
      throw unconfiguredOrdersError();
    },
    findByIdForCustomer: async () => {
      throw unconfiguredOrdersError();
    },
    findByIdInternal: async () => {
      throw unconfiguredOrdersError();
    },
    findByGatewayOrderRef: async () => {
      throw unconfiguredOrdersError();
    },
    listByCustomerId: async () => {
      throw unconfiguredOrdersError();
    },
    updateOrderStateAndReservation: async () => {
      throw unconfiguredOrdersError();
    },
    reReserveOrderForRetry: async () => {
      throw unconfiguredOrdersError();
    },
    listExpiredPendingPaymentOrders: async () => {
      throw unconfiguredOrdersError();
    },
    expireOnlinePendingOrderAtomic: async () => {
      throw unconfiguredOrdersError();
    },
    releaseCodOrderReservationsAtomic: async () => {
      throw unconfiguredOrdersError();
    },
  };
}

export function createUnconfiguredIdempotencyRepository(): IdempotencyRepositoryPort {
  return {
    isConfigured: () => false,
    acquireOrReuseKey: async () => {
      throw unconfiguredOrdersError();
    },
    markCompleted: async () => {
      throw unconfiguredOrdersError();
    },
    markFailed: async () => {
      throw unconfiguredOrdersError();
    },
  };
}
