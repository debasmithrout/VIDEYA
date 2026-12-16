import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError } from '../../utils/errors.js';
import type { OutboxRepositoryPort } from './ports.js';
import type {
  EnqueueOutboxEventInput,
  EnqueueOutboxEventResult,
  OutboxAggregateType,
  OutboxEventRecord,
  OutboxEventStatus,
  OutboxEventType,
} from './types.js';

interface DbOutboxEventRow {
  id: string;
  aggregate_type: OutboxAggregateType;
  aggregate_id: string;
  event_type: OutboxEventType;
  dedup_key: string;
  payload: Record<string, unknown>;
  status: OutboxEventStatus;
  attempts: number;
  max_attempts: number;
  available_at: string;
  lease_token: string | null;
  locked_until: string | null;
  last_error: string | null;
  processed_at: string | null;
  created_at: string;
  updated_at: string;
}

function mapOutboxRow(row: DbOutboxEventRow): OutboxEventRecord {
  return {
    id: row.id,
    aggregateType: row.aggregate_type,
    aggregateId: row.aggregate_id,
    eventType: row.event_type,
    dedupKey: row.dedup_key,
    payload: row.payload ?? {},
    status: row.status,
    attempts: Number(row.attempts),
    maxAttempts: Number(row.max_attempts),
    availableAt: row.available_at,
    leaseToken: row.lease_token,
    lockedUntil: row.locked_until,
    lastError: row.last_error,
    processedAt: row.processed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

/**
 * Supabase adapter for durable transactional outbox enqueueing, claiming, lease completion/retry,
 * and post-acceptance consumer idempotency receipts.
 */
export class SupabaseOutboxRepository implements OutboxRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  /**
   * Enqueues an idempotent outbox event via Sadar's `enqueue_outbox_event_atomic` RPC (migration 0011).
   * If migration 0011 has not yet been deployed (missing RPC or pre-0011 CHECK constraint), returns
   * `{ enqueued: false, unsupportedBySchema: true }` cleanly so callers can fall back to non-blocking
   * direct dispatch without failing business mutations.
   */
  public async enqueueEvent(input: EnqueueOutboxEventInput): Promise<EnqueueOutboxEventResult> {
    const { data, error } = await this.client.rpc('enqueue_outbox_event_atomic', {
      p_aggregate_type: input.aggregateType,
      p_aggregate_id: input.aggregateId,
      p_event_type: input.eventType,
      p_dedup_key: input.dedupKey,
      p_payload: input.payload,
      p_max_attempts: input.maxAttempts ?? 5,
    });

    if (error) {
      const code = (error as { code?: string }).code ?? '';
      const msg = error.message ?? '';
      if (
        code === '42883' ||
        code === 'PGRST202' ||
        code === '23514' ||
        /enqueue_outbox_event_atomic|schema cache|check constraint/i.test(msg)
      ) {
        return {
          enqueued: false,
          deduplicated: false,
          unsupportedBySchema: true,
        };
      }
      throw new InternalServerError('Failed to enqueue transactional outbox event.');
    }

    const row = Array.isArray(data) ? data[0] : data;
    const rec = (row && typeof row === 'object' ? row : {}) as {
      enqueued?: boolean;
      deduplicated?: boolean;
      event_id?: string;
      eventId?: string;
    };

    return {
      enqueued: rec.enqueued ?? true,
      deduplicated: Boolean(rec.deduplicated),
      ...(rec.event_id || rec.eventId ? { eventId: rec.event_id ?? rec.eventId } : {}),
    };
  }

  public async claimEvents(params: {
    limit: number;
    leaseSeconds: number;
    nowIso?: string;
  }): Promise<OutboxEventRecord[]> {
    const { data, error } = await this.client.rpc('claim_outbox_events_atomic', {
      p_limit: params.limit,
      p_lease_seconds: params.leaseSeconds,
      p_now: params.nowIso ?? new Date().toISOString(),
    });

    if (error) {
      throw new InternalServerError('Failed to claim transactional outbox events.');
    }

    const rows = Array.isArray(data) ? (data as DbOutboxEventRow[]) : [];
    return rows.map(mapOutboxRow);
  }

  public async completeEvent(params: {
    eventId: string;
    leaseToken: string;
    nowIso?: string;
  }): Promise<boolean> {
    const { data, error } = await this.client.rpc('complete_outbox_event', {
      p_event_id: params.eventId,
      p_lease_token: params.leaseToken,
      p_now: params.nowIso ?? new Date().toISOString(),
    });

    if (error) {
      throw new InternalServerError('Failed to mark transactional outbox event as processed.');
    }

    return Boolean(data);
  }

  public async failEvent(params: {
    eventId: string;
    leaseToken: string;
    errorMessage: string;
    nextAvailableAtIso: string;
    nowIso?: string;
  }): Promise<{ status: OutboxEventStatus; attempts: number }> {
    const { data, error } = await this.client.rpc('fail_outbox_event', {
      p_event_id: params.eventId,
      p_lease_token: params.leaseToken,
      p_error: params.errorMessage.slice(0, 1000),
      p_next_available_at: params.nextAvailableAtIso,
      p_now: params.nowIso ?? new Date().toISOString(),
    });

    if (error || !data) {
      throw new InternalServerError('Failed to record outbox delivery failure.');
    }

    const row = Array.isArray(data) ? data[0] : data;
    return row as { status: OutboxEventStatus; attempts: number };
  }

  public async deferEvent(params: {
    eventId: string;
    leaseToken: string;
    nextAvailableAtIso: string;
  }): Promise<boolean> {
    const { data, error } = await this.client.rpc('defer_outbox_event', {
      p_event_id: params.eventId,
      p_lease_token: params.leaseToken,
      p_next_available_at: params.nextAvailableAtIso,
    });

    if (error) {
      throw new InternalServerError('Failed to defer transactional outbox event.');
    }

    return Boolean(data);
  }

  public async hasConsumerReceipt(consumerName: string, dedupKey: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('outbox_consumer_receipts')
      .select('id')
      .eq('consumer_name', consumerName)
      .eq('dedup_key', dedupKey)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to check outbox consumer receipt.');
    }

    return Boolean(data);
  }

  public async recordConsumerReceipt(params: {
    consumerName: string;
    dedupKey: string;
    eventId?: string | null;
    providerRef?: string | null;
    processedAtIso?: string;
  }): Promise<{ inserted: boolean }> {
    const { error } = await this.client.from('outbox_consumer_receipts').insert({
      consumer_name: params.consumerName,
      dedup_key: params.dedupKey,
      event_id: params.eventId ?? null,
      provider_ref: params.providerRef ?? null,
      processed_at: params.processedAtIso ?? new Date().toISOString(),
    });

    if (error) {
      if (error.code === '23505') {
        return { inserted: false };
      }
      throw new InternalServerError('Failed to record outbox consumer receipt.');
    }

    return { inserted: true };
  }
}
