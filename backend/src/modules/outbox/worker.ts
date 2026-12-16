import type { FastifyBaseLogger } from 'fastify';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { NotificationDispatcherPort } from '../auth/ports.js';
import type { OutboxRepositoryPort } from './ports.js';
import type { OutboxEventRecord, OutboxEventType } from './types.js';

export type OutboxEventHandler = (
  event: OutboxEventRecord
) => Promise<{ providerRef?: string | null } | void>;

export interface OutboxTransactionalDispatcher {
  isDeliveryConfigured(): boolean;
  handleOutboxEvent(event: OutboxEventRecord): Promise<{ providerRef?: string | null }>;
  notifyFailedEmailDeadLetter?(params: {
    eventId?: string;
    eventType: string;
    aggregateId: string;
    dedupKey: string;
    attempts: number;
    errorMessage: string;
  }): Promise<void>;
}

export interface OutboxRelayWorkerOptions {
  outboxRepo: OutboxRepositoryPort;
  notifications?: NotificationDispatcherPort;
  transactionalEmail?: OutboxTransactionalDispatcher;
  onDeadLetter?: (event: OutboxEventRecord, errorMessage: string) => Promise<void> | void;
  handlers?: Partial<Record<OutboxEventType, OutboxEventHandler>>;
  consumerName?: string;
  batchSize?: number;
  leaseSeconds?: number;
  pollIntervalMs?: number;
  baseBackoffMs?: number;
  maxBackoffMs?: number;
  logger?: FastifyBaseLogger;
}

export interface OutboxRelayRunStats {
  claimed: number;
  processed: number;
  deduped: number;
  retried: number;
  deadLettered: number;
  deferred?: number;
}

/**
 * Durable at-least-once Outbox Relay Worker.
 *
 * Consumer Execution Invariant:
 * 1. Check `outbox_consumer_receipts` first; if already recorded, skip provider call & complete.
 * 2. Invoke external provider with `dedupKey` as idempotency key (`Idempotency-Key` / provider ref).
 * 3. Persist `outbox_consumer_receipts` ONLY AFTER the provider accepts the request.
 * 4. Mark outbox row `processed`; on provider error before acceptance, NEVER write receipt —
 *    transition via `failEvent` with exponential backoff until `maxAttempts` -> `dead_letter`.
 *
 * At-Least-Once Limitation:
 * Outbox relay does not use distributed 2PC across HTTP providers and PostgreSQL. If the worker
 * crashes after the external provider accepts the call and before `outbox_consumer_receipts` /
 * `completeEvent` commits, lease expiry reclaims the event. Providers honoring `dedupKey`
 * suppress duplicates end-to-end; providers lacking native idempotency keys carry a narrow
 * duplicate window across that crash boundary.
 */
export class OutboxRelayWorker {
  private readonly consumerName: string;
  private readonly batchSize: number;
  private readonly leaseSeconds: number;
  private readonly pollIntervalMs: number;
  private readonly baseBackoffMs: number;
  private readonly maxBackoffMs: number;
  private timer: NodeJS.Timeout | null = null;
  private tickInFlight = false;

  constructor(private readonly options: OutboxRelayWorkerOptions) {
    this.consumerName = options.consumerName ?? 'videya_notifications_relay';
    this.batchSize = options.batchSize ?? 20;
    this.leaseSeconds = options.leaseSeconds ?? 60;
    this.pollIntervalMs = options.pollIntervalMs ?? 15_000;
    this.baseBackoffMs = options.baseBackoffMs ?? 5_000;
    this.maxBackoffMs = options.maxBackoffMs ?? 300_000;
  }

  private computeNextRetryIso(attempts: number, nowMs: number): string {
    const exponent = Math.max(0, attempts - 1);
    const delayMs = Math.min(this.maxBackoffMs, this.baseBackoffMs * Math.pow(2, exponent));
    return new Date(nowMs + delayMs).toISOString();
  }

  private async dispatchToHandler(
    event: OutboxEventRecord
  ): Promise<{ providerRef?: string | null }> {
    const customHandler = this.options.handlers?.[event.eventType];
    if (customHandler) {
      const res = await customHandler(event);
      return { providerRef: res?.providerRef ?? null };
    }

    if (this.options.transactionalEmail?.isDeliveryConfigured()) {
      return this.options.transactionalEmail.handleOutboxEvent(event);
    }

    const notifications = this.options.notifications;
    if (!notifications || !notifications.isConfigured()) {
      throw new ServiceUnavailableError(
        'Notification dispatcher provider is not configured for outbox delivery.',
        'NOTIFICATION_SERVICE_UNCONFIGURED'
      );
    }

    const payload = event.payload;
    const orderId = String(payload.orderId ?? event.aggregateId);
    const orderNumber = String(payload.orderNumber ?? '');
    const customerId = String(payload.customerId ?? '');

    if (event.eventType === 'order_confirmed') {
      if (!notifications.sendOrderConfirmedNotice) {
        return { providerRef: null };
      }
      const res = await notifications.sendOrderConfirmedNotice({
        orderId,
        orderNumber,
        customerId,
        invoiceNumber: payload.invoiceNumber ? String(payload.invoiceNumber) : null,
        amountPaise: Number(payload.amountPaise ?? 0),
        idempotencyKey: event.dedupKey,
      });
      return { providerRef: res && 'providerRef' in res ? (res.providerRef ?? null) : null };
    }

    if (
      event.eventType === 'order_refund_required' ||
      event.eventType === 'duplicate_payment_refund_required'
    ) {
      if (!notifications.sendOrderRefundRequiredNotice) {
        return { providerRef: null };
      }
      const res = await notifications.sendOrderRefundRequiredNotice({
        orderId,
        orderNumber,
        customerId,
        gatewayOrderRef: String(payload.gatewayOrderRef ?? ''),
        cfPaymentId: payload.cfPaymentId ? String(payload.cfPaymentId) : null,
        reason: String(payload.reason ?? event.eventType),
        duplicatePayment: event.eventType === 'duplicate_payment_refund_required',
        idempotencyKey: event.dedupKey,
      });
      return { providerRef: res && 'providerRef' in res ? (res.providerRef ?? null) : null };
    }

    return { providerRef: null };
  }

  public async processEvent(
    event: OutboxEventRecord,
    nowIso = new Date().toISOString()
  ): Promise<'processed' | 'deduped' | 'retried' | 'dead_lettered' | 'deferred'> {
    if (!event.leaseToken) {
      throw new Error(`Outbox event ${event.id} claimed without leaseToken.`);
    }

    // Step 1: Check consumer receipt BEFORE calling external provider
    const alreadyAccepted = await this.options.outboxRepo.hasConsumerReceipt(
      this.consumerName,
      event.dedupKey
    );

    if (alreadyAccepted) {
      await this.options.outboxRepo.completeEvent({
        eventId: event.id,
        leaseToken: event.leaseToken,
        nowIso,
      });
      return 'deduped';
    }

    // Step 2: Dispatch to external provider passing dedupKey as idempotencyKey
    let dispatchResult: { providerRef?: string | null };
    try {
      dispatchResult = await this.dispatchToHandler(event);
    } catch (err) {
      const errorCode =
        err instanceof ServiceUnavailableError
          ? err.code
          : typeof err === 'object' && err !== null && 'code' in err && typeof err.code === 'string'
            ? err.code
            : undefined;
      // Non-configured notifications provider: NEVER consume retry budget or dead-letter.
      if (errorCode === 'NOTIFICATION_SERVICE_UNCONFIGURED' && this.options.outboxRepo.deferEvent) {
        const nextDeferIso = new Date(Date.parse(nowIso) + this.pollIntervalMs).toISOString();
        await this.options.outboxRepo.deferEvent({
          eventId: event.id,
          leaseToken: event.leaseToken,
          nextAvailableAtIso: nextDeferIso,
          nowIso,
        });
        this.options.logger?.warn(
          { eventId: event.id, eventType: event.eventType },
          'Deferred outbox event because notification dispatcher is unconfigured'
        );
        return 'deferred';
      }

      // Provider failed before acceptance: DO NOT record outbox_consumer_receipts!
      const safeError = err instanceof Error ? err.message : 'Outbox delivery failed.';
      const nextRetryIso = this.computeNextRetryIso(event.attempts, Date.parse(nowIso));
      const failResult = await this.options.outboxRepo.failEvent({
        eventId: event.id,
        leaseToken: event.leaseToken,
        errorMessage: safeError,
        nextAvailableAtIso: nextRetryIso,
        nowIso,
      });
      if (failResult.status === 'dead_letter') {
        if (this.options.onDeadLetter) {
          await Promise.resolve(this.options.onDeadLetter(event, safeError)).catch(() => undefined);
        }
        if (this.options.transactionalEmail?.notifyFailedEmailDeadLetter) {
          await this.options.transactionalEmail
            .notifyFailedEmailDeadLetter({
              eventId: event.id,
              eventType: event.eventType,
              aggregateId: event.aggregateId,
              dedupKey: event.dedupKey,
              attempts: failResult.attempts,
              errorMessage: safeError,
            })
            .catch(() => undefined);
        }
        return 'dead_lettered';
      }
      return 'retried';
    }

    // Step 3: Record consumer receipt ONLY AFTER external provider acceptance
    await this.options.outboxRepo.recordConsumerReceipt({
      consumerName: this.consumerName,
      dedupKey: event.dedupKey,
      eventId: event.id,
      providerRef: dispatchResult.providerRef ?? null,
      processedAtIso: nowIso,
    });

    // Step 4: Mark outbox event completed under matching leaseToken
    await this.options.outboxRepo.completeEvent({
      eventId: event.id,
      leaseToken: event.leaseToken,
      nowIso,
    });

    return 'processed';
  }

  public async runOnce(nowIso = new Date().toISOString()): Promise<OutboxRelayRunStats> {
    if (!this.options.outboxRepo.isConfigured()) {
      return { claimed: 0, processed: 0, deduped: 0, retried: 0, deadLettered: 0 };
    }

    const hasCustomHandlers = Boolean(
      this.options.handlers && Object.keys(this.options.handlers).length > 0
    );
    const hasConfiguredNotificationDispatch =
      Boolean(this.options.notifications?.isConfigured()) ||
      Boolean(this.options.transactionalEmail?.isDeliveryConfigured());

    if (!hasCustomHandlers && !hasConfiguredNotificationDispatch) {
      this.options.logger?.warn(
        'OutboxRelayWorker skipped polling because notification dispatcher is unconfigured'
      );
      return { claimed: 0, processed: 0, deduped: 0, retried: 0, deadLettered: 0 };
    }

    const claimed = await this.options.outboxRepo.claimEvents({
      limit: this.batchSize,
      leaseSeconds: this.leaseSeconds,
      nowIso,
    });

    const stats: OutboxRelayRunStats = {
      claimed: claimed.length,
      processed: 0,
      deduped: 0,
      retried: 0,
      deadLettered: 0,
    };
    let deferredCount = 0;

    for (const event of claimed) {
      const outcome = await this.processEvent(event, nowIso);
      if (outcome === 'processed') stats.processed += 1;
      else if (outcome === 'deduped') stats.deduped += 1;
      else if (outcome === 'retried') stats.retried += 1;
      else if (outcome === 'deferred') deferredCount += 1;
      else stats.deadLettered += 1;
    }

    return deferredCount > 0 ? { ...stats, deferred: deferredCount } : stats;
  }

  public start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => {
      if (this.tickInFlight) return;
      this.tickInFlight = true;
      void this.runOnce()
        .catch((err: unknown) => {
          this.options.logger?.error({ err }, 'OutboxRelayWorker tick failed');
        })
        .finally(() => {
          this.tickInFlight = false;
        });
    }, this.pollIntervalMs);
    this.timer.unref();
  }

  public stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}
