import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  UnprocessableEntityError,
} from '../../utils/errors.js';
import type {
  AcquireIdempotencyResult,
  CreateOrderAtomicInput,
  IdempotencyRepositoryPort,
  OrderRepositoryPort,
} from './ports.js';
import type {
  IdempotencyRecord,
  InternalOrderStatus,
  InventoryReservationStatus,
  OrderPaymentStatus,
  OrderRecord,
  OrderTrackingStageDto,
} from './types.js';

interface DbIdempotencyRow {
  id: string;
  customer_id: string;
  idempotency_key: string;
  request_hash: string;
  status: 'in_progress' | 'completed' | 'failed';
  order_id: string | null;
  response_payload: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

function mapIdempotencyRow(row: DbIdempotencyRow): IdempotencyRecord {
  return {
    id: row.id,
    customerId: row.customer_id,
    idempotencyKey: row.idempotency_key,
    requestHash: row.request_hash,
    status: row.status,
    orderId: row.order_id,
    responsePayload: row.response_payload,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function mapOrderRpcError(message: string | undefined, fallbackMessage: string): never {
  const msg = message ?? '';
  if (/insufficient_stock/i.test(msg)) {
    throw new ConflictError(
      'Insufficient stock available for one or more selected variants.',
      'INSUFFICIENT_STOCK'
    );
  }
  if (/coupon_limit_exceeded/i.test(msg)) {
    throw new ConflictError(
      'Coupon usage limit has been exceeded.',
      'COUPON_LIMIT_EXCEEDED'
    );
  }
  if (/invalid_variant/i.test(msg)) {
    throw new UnprocessableEntityError(
      'One or more selected product variants are unavailable or invalid.',
      'INVALID_VARIANT'
    );
  }
  throw new InternalServerError(fallbackMessage);
}

/**
 * Supabase adapter delegating atomic multi-table order, inventory reservation, coupon redemption,
 * and COGS snapshot mutations to Sadar's PostgreSQL RPC functions (`create_order_with_reservations`,
 * `update_order_state_and_reservation`, `re_reserve_order_for_retry`,
 * `expire_online_pending_order_atomic`, `release_cod_order_reservations_atomic`).
 */
export class SupabaseOrderRepository implements OrderRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async createOrderWithAtomicReservation(input: CreateOrderAtomicInput): Promise<OrderRecord> {
    const { data, error } = await this.client.rpc('create_order_with_reservations', {
      p_payload: input,
    });

    if (error) {
      mapOrderRpcError(error.message, 'Failed to create order with atomic inventory reservation.');
    }

    return data as OrderRecord;
  }

  public async findByIdForCustomer(
    orderIdOrNumber: string,
    customerId: string
  ): Promise<OrderRecord | null> {
    const cleaned = orderIdOrNumber.trim();
    const { data, error } = await this.client.rpc('get_customer_order_detail', {
      p_order_ref: cleaned,
      p_customer_id: customerId,
    });

    if (error) {
      throw new InternalServerError('Failed to load customer order.');
    }

    return (data as OrderRecord | null) ?? null;
  }

  public async findByIdInternal(orderId: string): Promise<OrderRecord | null> {
    const { data, error } = await this.client.rpc('get_order_detail_internal', {
      p_order_id: orderId,
    });

    if (error) {
      throw new InternalServerError('Failed to load internal order record.');
    }

    return (data as OrderRecord | null) ?? null;
  }

  public async findByGatewayOrderRef(gatewayOrderRef: string): Promise<OrderRecord | null> {
    const { data, error } = await this.client.rpc('get_order_by_gateway_ref', {
      p_gateway_order_ref: gatewayOrderRef,
    });

    if (error) {
      throw new InternalServerError('Failed to look up order by gateway reference.');
    }

    return (data as OrderRecord | null) ?? null;
  }

  public async listByCustomerId(customerId: string): Promise<OrderRecord[]> {
    const { data, error } = await this.client.rpc('list_customer_orders', {
      p_customer_id: customerId,
    });

    if (error) {
      throw new InternalServerError('Failed to list customer orders.');
    }

    return Array.isArray(data) ? (data as OrderRecord[]) : [];
  }

  public async updateOrderStateAndReservation(params: {
    orderId: string;
    nextOrderStatus: InternalOrderStatus;
    nextPaymentStatus: OrderPaymentStatus;
    nextReservationStatus?: InventoryReservationStatus;
    releaseReservedStock?: boolean;
    invoiceNumber?: string | null;
    invoiceIssuedAt?: string | null;
    trackingEvent?: OrderTrackingStageDto;
  }): Promise<OrderRecord> {
    const { data, error } = await this.client.rpc('update_order_state_and_reservation', {
      p_order_id: params.orderId,
      p_next_order_status: params.nextOrderStatus,
      p_next_payment_status: params.nextPaymentStatus,
      p_next_reservation_status: params.nextReservationStatus ?? null,
      p_release_reserved_stock: Boolean(params.releaseReservedStock),
      p_invoice_number: params.invoiceNumber ?? null,
      p_invoice_issued_at: params.invoiceIssuedAt ?? null,
      p_tracking_event: params.trackingEvent ?? null,
    });

    if (error || !data) {
      throw new InternalServerError('Failed to update order and inventory reservation state.');
    }

    return data as OrderRecord;
  }

  public async reReserveOrderForRetry(
    orderId: string
  ): Promise<{ reserved: boolean; order: OrderRecord }> {
    const { data, error } = await this.client.rpc('re_reserve_order_for_retry', {
      p_order_id: orderId,
    });

    if (error) {
      mapOrderRpcError(error.message, 'Failed to re-reserve inventory for payment retry.');
    }
    if (!data) {
      throw new InternalServerError('Failed to re-reserve inventory for payment retry.');
    }

    return data as { reserved: boolean; order: OrderRecord };
  }

  public async listExpiredPendingPaymentOrders(nowIso: string): Promise<OrderRecord[]> {
    const { data, error } = await this.client.rpc('list_expired_pending_orders', {
      p_now: nowIso,
    });

    if (error) {
      throw new InternalServerError('Failed to query expired pending orders.');
    }

    return Array.isArray(data) ? (data as OrderRecord[]) : [];
  }

  public async expireOnlinePendingOrderAtomic(params: {
    orderId: string;
    nowIso: string;
    trackingEvent: OrderTrackingStageDto;
  }): Promise<{ expired: boolean; order: OrderRecord | null }> {
    const { data, error } = await this.client.rpc('expire_online_pending_order_atomic', {
      p_order_id: params.orderId,
      p_now: params.nowIso,
      p_tracking_event: params.trackingEvent,
    });

    if (error || !data) {
      throw new InternalServerError('Failed to atomically expire pending online order.');
    }

    return data as { expired: boolean; order: OrderRecord | null };
  }

  public async releaseCodOrderReservationsAtomic(params: {
    orderId: string;
    releaseReason: 'cancelled' | 'rto';
    nextOrderStatus: 'cancelled' | 'returned';
    trackingEvent: OrderTrackingStageDto;
  }): Promise<{ released: boolean; order: OrderRecord }> {
    const { data, error } = await this.client.rpc('release_cod_order_reservations_atomic', {
      p_order_id: params.orderId,
      p_release_reason: params.releaseReason,
      p_next_order_status: params.nextOrderStatus,
      p_tracking_event: params.trackingEvent,
    });

    if (error || !data) {
      throw new InternalServerError('Failed to release COD order inventory and coupon reservations.');
    }

    return data as { released: boolean; order: OrderRecord };
  }
}

export class SupabaseIdempotencyRepository implements IdempotencyRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async acquireOrReuseKey(
    customerId: string,
    idempotencyKey: string,
    requestHash: string
  ): Promise<AcquireIdempotencyResult> {
    const { error: insertError } = await this.client.from('idempotency_keys').insert({
      customer_id: customerId,
      idempotency_key: idempotencyKey,
      request_hash: requestHash,
      status: 'in_progress',
    });

    if (!insertError) {
      return { state: 'acquired' };
    }

    if (insertError.code !== '23505') {
      throw new InternalServerError('Failed to acquire checkout idempotency lock.');
    }

    const { data: existing, error: fetchError } = await this.client
      .from('idempotency_keys')
      .select('*')
      .eq('customer_id', customerId)
      .eq('idempotency_key', idempotencyKey)
      .single<DbIdempotencyRow>();

    if (fetchError) {
      throw new InternalServerError('Failed to inspect existing idempotency record.');
    }

    if (existing.request_hash !== requestHash) {
      return { state: 'conflict' };
    }

    if (existing.status === 'completed') {
      return { state: 'replay', record: mapIdempotencyRow(existing) };
    }

    if (existing.status === 'failed') {
      const { data: reacquired } = await this.client
        .from('idempotency_keys')
        .update({ status: 'in_progress', updated_at: new Date().toISOString() })
        .eq('id', existing.id)
        .eq('status', 'failed')
        .select('id')
        .maybeSingle();

      return reacquired ? { state: 'acquired' } : { state: 'in_progress' };
    }

    return { state: 'in_progress' };
  }

  public async markCompleted(
    customerId: string,
    idempotencyKey: string,
    orderId: string,
    responsePayload: Record<string, unknown>
  ): Promise<void> {
    const { error } = await this.client
      .from('idempotency_keys')
      .update({
        status: 'completed',
        order_id: orderId,
        response_payload: responsePayload,
        updated_at: new Date().toISOString(),
      })
      .eq('customer_id', customerId)
      .eq('idempotency_key', idempotencyKey);

    if (error) {
      throw new InternalServerError('Failed to finalize idempotency record.');
    }
  }

  public async markFailed(customerId: string, idempotencyKey: string): Promise<void> {
    const { error } = await this.client
      .from('idempotency_keys')
      .update({
        status: 'failed',
        updated_at: new Date().toISOString(),
      })
      .eq('customer_id', customerId)
      .eq('idempotency_key', idempotencyKey);

    if (error) {
      throw new InternalServerError('Failed to release failed idempotency key.');
    }
  }
}
