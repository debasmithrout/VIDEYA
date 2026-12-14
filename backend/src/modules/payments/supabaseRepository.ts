import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type { OrderRecord } from '../orders/types.js';
import type {
  CreatePaymentTransactionInput,
  PaymentRepositoryPort,
  UpdatePaymentTransactionPatch,
} from './ports.js';
import type {
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  ReconcileCashfreePaymentInput,
  ReconcileCashfreePaymentResult,
  ReconcileOrderRefundSettlementInput,
  ReconcileOrderRefundSettlementResult,
  WebhookEventDedupeInput,
} from './types.js';

interface DbPaymentTransactionRow {
  id: string;
  order_id: string;
  customer_id: string;
  gateway_order_ref: string;
  provider: 'cashfree' | 'cod';
  cf_order_id: string | null;
  cf_payment_id: string | null;
  payment_session_id: string | null;
  payment_gateway_url: string | null;
  amount_paise: number;
  currency: 'INR';
  status: PaymentTransactionStatus;
  failure_reason: string | null;
  signature_verified: boolean;
  created_at: string;
  updated_at: string;
}

function mapTransactionRow(row: DbPaymentTransactionRow): PaymentTransactionRecord {
  return {
    id: row.id,
    orderId: row.order_id,
    customerId: row.customer_id,
    gatewayOrderRef: row.gateway_order_ref,
    provider: row.provider,
    cfOrderId: row.cf_order_id,
    cfPaymentId: row.cf_payment_id,
    paymentSessionId: row.payment_session_id,
    paymentGatewayUrl: row.payment_gateway_url,
    amountPaise: Number(row.amount_paise),
    currency: row.currency,
    status: row.status,
    failureReason: row.failure_reason,
    signatureVerified: Boolean(row.signature_verified),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SupabasePaymentRepository implements PaymentRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async createTransaction(
    input: CreatePaymentTransactionInput
  ): Promise<PaymentTransactionRecord> {
    const { data, error } = await this.client
      .from('payment_transactions')
      .insert({
        order_id: input.orderId,
        customer_id: input.customerId,
        gateway_order_ref: input.gatewayOrderRef,
        provider: input.provider,
        cf_order_id: input.cfOrderId ?? null,
        payment_session_id: input.paymentSessionId ?? null,
        payment_gateway_url: input.paymentGatewayUrl ?? null,
        amount_paise: input.amountPaise,
        currency: input.currency,
        status: input.status,
        signature_verified: false,
      })
      .select('*')
      .single<DbPaymentTransactionRow>();

    if (error) {
      throw new InternalServerError('Failed to record payment transaction.');
    }

    return mapTransactionRow(data);
  }

  public async findLatestByOrderId(orderId: string): Promise<PaymentTransactionRecord | null> {
    const { data, error } = await this.client
      .from('payment_transactions')
      .select('*')
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<DbPaymentTransactionRow>();

    if (error) {
      throw new InternalServerError('Failed to fetch payment transaction.');
    }

    return data ? mapTransactionRow(data) : null;
  }

  public async findByGatewayOrderRef(
    gatewayOrderRef: string
  ): Promise<PaymentTransactionRecord | null> {
    const { data, error } = await this.client
      .from('payment_transactions')
      .select('*')
      .eq('gateway_order_ref', gatewayOrderRef)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle<DbPaymentTransactionRow>();

    if (error) {
      throw new InternalServerError('Failed to look up payment transaction by gateway reference.');
    }

    return data ? mapTransactionRow(data) : null;
  }

  public async updateTransaction(
    id: string,
    patch: UpdatePaymentTransactionPatch
  ): Promise<PaymentTransactionRecord | null> {
    const dbPatch: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.cfOrderId !== undefined) dbPatch.cf_order_id = patch.cfOrderId;
    if (patch.cfPaymentId !== undefined) dbPatch.cf_payment_id = patch.cfPaymentId;
    if (patch.paymentSessionId !== undefined) dbPatch.payment_session_id = patch.paymentSessionId;
    if (patch.paymentGatewayUrl !== undefined) dbPatch.payment_gateway_url = patch.paymentGatewayUrl;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.failureReason !== undefined) dbPatch.failure_reason = patch.failureReason;
    if (patch.signatureVerified !== undefined) dbPatch.signature_verified = patch.signatureVerified;

    const { data, error } = await this.client
      .from('payment_transactions')
      .update(dbPatch)
      .eq('id', id)
      .select('*')
      .maybeSingle<DbPaymentTransactionRow>();

    if (error) {
      throw new InternalServerError('Failed to update payment transaction.');
    }

    return data ? mapTransactionRow(data) : null;
  }

  public async recordWebhookEventIfNew(
    input: WebhookEventDedupeInput
  ): Promise<{ inserted: boolean }> {
    const { error } = await this.client.from('webhook_events').insert({
      provider: input.provider,
      event_key: input.eventKey,
      event_type: input.eventType,
      gateway_order_ref: input.gatewayOrderRef,
      payload_hash: input.payloadHash,
    });

    if (error) {
      if (error.code === '23505') {
        return { inserted: false };
      }
      throw new InternalServerError('Failed to persist webhook event deduplication record.');
    }

    return { inserted: true };
  }

  public async reconcileCashfreePaymentAtomic(
    input: ReconcileCashfreePaymentInput
  ): Promise<ReconcileCashfreePaymentResult<OrderRecord>> {
    const { data, error } = await this.client.rpc('reconcile_cashfree_payment_atomic', {
      p_order_id: input.orderId,
      p_gateway_order_ref: input.gatewayOrderRef,
      p_verified_state: input.verifiedState,
      p_cf_order_id: input.cfOrderId,
      p_cf_payment_id: input.cfPaymentId,
      p_amount_paise: input.amountPaise,
      p_currency: input.currency,
      p_invoice_number: input.invoiceNumber,
      p_reconciled_at: input.reconciledAtIso,
      p_failure_reason: input.failureReason ?? null,
      p_from_webhook: input.fromWebhook,
      p_tracking_event: input.trackingEvent,
    });

    if (error) {
      if (/invalid_reconciliation_state/i.test(error.message ?? '')) {
        throw new ConflictError(
          'Cashfree payment reconciliation is invalid for this order payment method or state.',
          'INVALID_RECONCILIATION_STATE'
        );
      }
      throw new InternalServerError('Failed to reconcile Cashfree payment atomically.');
    }

    if (!data || typeof data !== 'object') {
      throw new InternalServerError('Reconciliation RPC returned an empty payload.');
    }

    const raw = data as {
      outcome: ReconcileCashfreePaymentResult<OrderRecord>['outcome'];
      order: OrderRecord;
      paymentTransaction?: DbPaymentTransactionRow | PaymentTransactionRecord | null;
      outboxEventQueued?: boolean;
    };

    const rawTx = raw.paymentTransaction;
    let mappedTx: PaymentTransactionRecord | null = null;
    if (rawTx) {
      mappedTx =
        'gateway_order_ref' in rawTx ? mapTransactionRow(rawTx as DbPaymentTransactionRow) : rawTx;
    }

    return {
      outcome: raw.outcome,
      order: raw.order,
      paymentTransaction: mappedTx,
      outboxEventQueued: Boolean(raw.outboxEventQueued),
    };
  }

  public async reconcileOrderRefundSettlementAtomic(
    input: ReconcileOrderRefundSettlementInput
  ): Promise<ReconcileOrderRefundSettlementResult<OrderRecord>> {
    const { data, error } = await this.client.rpc('reconcile_order_refund_settlement_atomic', {
      p_refund_id: input.refundId,
      p_gateway_order_ref: input.gatewayOrderRef,
      p_cf_refund_id: input.cfRefundId,
      p_cf_payment_id: input.cfPaymentId,
      p_refund_status: input.refundStatus,
      p_amount_paise: input.amountPaise,
      p_settled_at: input.settledAtIst,
      p_tracking_event: input.trackingEvent,
    });

    if (error) {
      const msg = error.message ?? '';
      if (/refund_not_found|order_not_found/i.test(msg)) {
        throw new NotFoundError('Referenced order refund or parent order was not found.');
      }
      if (/refund_amount_mismatch/i.test(msg)) {
        throw new UnprocessableEntityError(
          'Cashfree refund settlement amount mismatches recorded refund.',
          'PAYMENT_AMOUNT_MISMATCH'
        );
      }
      if (/invalid_refund_settlement_state/i.test(msg)) {
        throw new ConflictError(
          'Refund settlement state transition is invalid for this order.',
          'INVALID_RECONCILIATION_STATE'
        );
      }
      if (/database_service_unconfigured/i.test(msg)) {
        throw new ServiceUnavailableError(
          'Supabase payment integration is not configured yet.',
          'DATABASE_SERVICE_UNCONFIGURED'
        );
      }
      throw new InternalServerError('Failed to reconcile Cashfree order refund atomically.');
    }

    if (!data || typeof data !== 'object') {
      throw new InternalServerError('Order refund settlement RPC returned an empty payload.');
    }

    const raw = data as {
      settled?: boolean;
      replayed?: boolean;
      refundStatus?: 'pending' | 'completed' | 'failed';
      refund_status?: 'pending' | 'completed' | 'failed';
      order: OrderRecord;
    };

    return {
      settled: Boolean(raw.settled),
      replayed: Boolean(raw.replayed),
      refundStatus: (raw.refundStatus ?? raw.refund_status ?? 'completed') as
        | 'pending'
        | 'completed'
        | 'failed',
      order: raw.order,
    };
  }
}
