export type OutboxEventStatus = 'pending' | 'processing' | 'processed' | 'dead_letter';

export type OutboxAggregateType =
  | 'order'
  | 'payment'
  | 'customer'
  | 'return'
  | 'shipment'
  | 'admin_alert';

export type OutboxEventType =
  | 'order_confirmed'
  | 'order_refund_required'
  | 'duplicate_payment_refund_required'
  | 'customer_welcome'
  | 'customer_password_changed'
  | 'admin_password_changed'
  | 'account_security_alert'
  | 'payment_confirmed'
  | 'order_cancelled'
  | 'order_packed_shipped'
  | 'order_out_for_delivery'
  | 'order_delivered'
  | 'return_requested'
  | 'return_decision'
  | 'return_pickup_update'
  | 'refund_initiated'
  | 'refund_completed'
  | 'admin_new_order_alert'
  | 'admin_operational_security_alert';

export interface OutboxEventRecord {
  id: string;
  aggregateType: OutboxAggregateType;
  aggregateId: string;
  eventType: OutboxEventType;
  dedupKey: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  attempts: number;
  maxAttempts: number;
  availableAt: string;
  leaseToken: string | null;
  lockedUntil: string | null;
  lastError: string | null;
  processedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface OutboxConsumerReceiptRecord {
  id: string;
  consumerName: string;
  dedupKey: string;
  eventId: string | null;
  providerRef: string | null;
  processedAt: string;
}

export interface EnqueueOutboxEventInput {
  aggregateType: OutboxAggregateType;
  aggregateId: string;
  eventType: OutboxEventType;
  dedupKey: string;
  payload: Record<string, unknown>;
  maxAttempts?: number;
}

export interface EnqueueOutboxEventResult {
  enqueued: boolean;
  deduplicated: boolean;
  eventId?: string;
  unsupportedBySchema?: boolean;
}
