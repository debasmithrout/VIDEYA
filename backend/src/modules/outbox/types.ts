export type OutboxEventStatus = 'pending' | 'processing' | 'processed' | 'dead_letter';

export type OutboxEventType =
  | 'order_confirmed'
  | 'order_refund_required'
  | 'duplicate_payment_refund_required';

export interface OutboxEventRecord {
  id: string;
  aggregateType: 'order' | 'payment';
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
