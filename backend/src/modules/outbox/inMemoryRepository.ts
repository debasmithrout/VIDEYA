import { randomUUID } from 'node:crypto';
import type { OutboxRepositoryPort } from './ports.js';
import type {
  EnqueueOutboxEventInput,
  EnqueueOutboxEventResult,
  OutboxConsumerReceiptRecord,
  OutboxEventRecord,
  OutboxEventStatus,
} from './types.js';

/**
 * Deterministic in-memory OutboxRepositoryPort implementation mirroring Sadar's PostgreSQL
 * claim/lease/backoff/dead-letter and consumer-receipt semantics for automated Vitest suites.
 */
export class InMemoryOutboxRepository implements OutboxRepositoryPort {
  public readonly eventsById = new Map<string, OutboxEventRecord>();
  public readonly receiptsByKey = new Map<string, OutboxConsumerReceiptRecord>();

  public isConfigured(): boolean {
    return true;
  }

  public async enqueueEvent(input: EnqueueOutboxEventInput): Promise<EnqueueOutboxEventResult> {
    for (const existing of this.eventsById.values()) {
      if (existing.dedupKey === input.dedupKey) {
        return { enqueued: false, deduplicated: true, eventId: existing.id };
      }
    }

    const nowIso = new Date().toISOString();
    const id = `evt-${randomUUID().slice(0, 8)}`;
    this.eventsById.set(id, {
      id,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      eventType: input.eventType,
      dedupKey: input.dedupKey,
      payload: input.payload,
      status: 'pending',
      attempts: 0,
      maxAttempts: input.maxAttempts ?? 5,
      availableAt: nowIso,
      leaseToken: null,
      lockedUntil: null,
      lastError: null,
      processedAt: null,
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    return { enqueued: true, deduplicated: false, eventId: id };
  }

  public async claimEvents(params: {
    limit: number;
    leaseSeconds: number;
    nowIso?: string;
  }): Promise<OutboxEventRecord[]> {
    const nowIso = params.nowIso ?? new Date().toISOString();
    const nowMs = Date.parse(nowIso);
    const lockUntilIso = new Date(nowMs + params.leaseSeconds * 1000).toISOString();

    const candidates = Array.from(this.eventsById.values())
      .filter((ev) => {
        if (ev.status === 'pending') return Date.parse(ev.availableAt) <= nowMs;
        if (ev.status === 'processing') {
          return ev.lockedUntil !== null && Date.parse(ev.lockedUntil) <= nowMs;
        }
        return false;
      })
      .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
      .slice(0, params.limit);

    const claimed: OutboxEventRecord[] = [];
    for (const ev of candidates) {
      ev.status = 'processing';
      ev.attempts += 1;
      ev.leaseToken = randomUUID();
      ev.lockedUntil = lockUntilIso;
      ev.updatedAt = nowIso;
      claimed.push({ ...ev, payload: { ...ev.payload } });
    }
    return claimed;
  }

  public async completeEvent(params: {
    eventId: string;
    leaseToken: string;
    nowIso?: string;
  }): Promise<boolean> {
    const ev = this.eventsById.get(params.eventId);
    if (!ev || ev.leaseToken !== params.leaseToken || ev.status !== 'processing') {
      return false;
    }
    const nowIso = params.nowIso ?? new Date().toISOString();
    ev.status = 'processed';
    ev.leaseToken = null;
    ev.lockedUntil = null;
    ev.processedAt = nowIso;
    ev.updatedAt = nowIso;
    return true;
  }

  public async failEvent(params: {
    eventId: string;
    leaseToken: string;
    errorMessage: string;
    nextAvailableAtIso: string;
    nowIso?: string;
  }): Promise<{ status: OutboxEventStatus; attempts: number }> {
    const ev = this.eventsById.get(params.eventId);
    if (!ev || ev.leaseToken !== params.leaseToken) {
      return { status: (ev?.status ?? 'pending') as OutboxEventStatus, attempts: ev?.attempts ?? 0 };
    }
    ev.lastError = params.errorMessage;
    ev.leaseToken = null;
    ev.lockedUntil = null;
    ev.status = ev.attempts >= ev.maxAttempts ? 'dead_letter' : 'pending';
    ev.availableAt = params.nextAvailableAtIso;
    ev.updatedAt = params.nowIso ?? new Date().toISOString();
    return { status: ev.status, attempts: ev.attempts };
  }

  public async deferEvent(params: {
    eventId: string;
    leaseToken: string;
    nextAvailableAtIso: string;
    nowIso?: string;
  }): Promise<boolean> {
    const ev = this.eventsById.get(params.eventId);
    if (!ev || ev.leaseToken !== params.leaseToken || ev.status !== 'processing') {
      return false;
    }
    ev.status = 'pending';
    ev.attempts = Math.max(0, ev.attempts - 1);
    ev.leaseToken = null;
    ev.lockedUntil = null;
    ev.availableAt = params.nextAvailableAtIso;
    ev.updatedAt = params.nowIso ?? new Date().toISOString();
    return true;
  }

  public async hasConsumerReceipt(consumerName: string, dedupKey: string): Promise<boolean> {
    return this.receiptsByKey.has(`${consumerName}::${dedupKey}`);
  }

  public async recordConsumerReceipt(params: {
    consumerName: string;
    dedupKey: string;
    eventId?: string | null;
    providerRef?: string | null;
    processedAtIso?: string;
  }): Promise<{ inserted: boolean }> {
    const key = `${params.consumerName}::${params.dedupKey}`;
    if (this.receiptsByKey.has(key)) {
      return { inserted: false };
    }
    this.receiptsByKey.set(key, {
      id: `rcpt-${randomUUID().slice(0, 8)}`,
      consumerName: params.consumerName,
      dedupKey: params.dedupKey,
      eventId: params.eventId ?? null,
      providerRef: params.providerRef ?? null,
      processedAt: params.processedAtIso ?? new Date().toISOString(),
    });
    return { inserted: true };
  }
}
