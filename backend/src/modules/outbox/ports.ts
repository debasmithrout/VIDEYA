import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  EnqueueOutboxEventInput,
  EnqueueOutboxEventResult,
  OutboxEventRecord,
  OutboxEventStatus,
} from './types.js';

export interface OutboxRepositoryPort {
  isConfigured(): boolean;
  enqueueEvent?(input: EnqueueOutboxEventInput): Promise<EnqueueOutboxEventResult>;
  claimEvents(params: {
    limit: number;
    leaseSeconds: number;
    nowIso?: string;
  }): Promise<OutboxEventRecord[]>;
  completeEvent(params: {
    eventId: string;
    leaseToken: string;
    nowIso?: string;
  }): Promise<boolean>;
  failEvent(params: {
    eventId: string;
    leaseToken: string;
    errorMessage: string;
    nextAvailableAtIso: string;
    nowIso?: string;
  }): Promise<{ status: OutboxEventStatus; attempts: number }>;
  deferEvent?(params: {
    eventId: string;
    leaseToken: string;
    nextAvailableAtIso: string;
    nowIso?: string;
  }): Promise<boolean>;
  hasConsumerReceipt(consumerName: string, dedupKey: string): Promise<boolean>;
  recordConsumerReceipt(params: {
    consumerName: string;
    dedupKey: string;
    eventId?: string | null;
    providerRef?: string | null;
    processedAtIso?: string;
  }): Promise<{ inserted: boolean }>;
}

function unconfiguredOutboxError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase transactional outbox integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredOutboxRepository(): OutboxRepositoryPort {
  const fail = async () => {
    throw unconfiguredOutboxError();
  };
  return {
    isConfigured: () => false,
    enqueueEvent: fail,
    claimEvents: fail,
    completeEvent: fail,
    failEvent: fail,
    deferEvent: fail,
    hasConsumerReceipt: fail,
    recordConsumerReceipt: fail,
  };
}
