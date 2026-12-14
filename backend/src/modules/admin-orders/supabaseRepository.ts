import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { parseIstDateStartUtcMs } from '../../utils/ist.js';
import type { OrderRecord } from '../orders/types.js';
import type {
  AdminOrdersRepositoryPort,
  ProcessShiprocketForwardWebhookAtomicInput,
  ProcessShiprocketForwardWebhookAtomicResult,
} from './ports.js';
import type {
  AdminOrderFilter,
  AdminOrderRefundRecord,
  AdminShipmentDeliveryStatus,
  AdminShipmentDispatchStatus,
  AdminShipmentRecord,
  CourierWebhookEventDedupeInput,
} from './types.js';

const SHIPMENT_SELECT_COLUMNS =
  'id, order_id, order_number, provider, provider_shipment_id, courier_name, awb_code, tracking_number, tracking_url, dispatch_status, delivery_status, verified_delivery_at, created_at, updated_at';

const REFUND_SELECT_COLUMNS =
  'id, order_id, order_number, gateway_order_ref, refund_id, cf_refund_id, cf_payment_id, outbox_dedup_key, amount_paise, status, reason, initiated_by_admin_id, created_at';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(
    error && (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message ?? ''))
  );
}

function mapShipmentRow(row: Record<string, unknown>): AdminShipmentRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    orderNumber: String(row.order_number),
    provider: 'shiprocket',
    providerShipmentId: String(row.provider_shipment_id),
    courierName: String(row.courier_name),
    awbCode: String(row.awb_code),
    trackingNumber: String(row.tracking_number),
    trackingUrl: String(row.tracking_url),
    dispatchStatus: row.dispatch_status as AdminShipmentDispatchStatus,
    deliveryStatus: row.delivery_status as AdminShipmentDeliveryStatus,
    verifiedDeliveryAt: row.verified_delivery_at ? String(row.verified_delivery_at) : null,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapRefundRow(row: Record<string, unknown>): AdminOrderRefundRecord {
  return {
    id: String(row.id),
    orderId: String(row.order_id),
    orderNumber: String(row.order_number),
    gatewayOrderRef: String(row.gateway_order_ref),
    refundId: String(row.refund_id),
    cfRefundId: row.cf_refund_id ? String(row.cf_refund_id) : null,
    cfPaymentId: row.cf_payment_id ? String(row.cf_payment_id) : null,
    outboxDedupKey: row.outbox_dedup_key ? String(row.outbox_dedup_key) : null,
    amountPaise: Number(row.amount_paise),
    status: row.status as 'pending' | 'completed' | 'failed',
    reason: String(row.reason),
    initiatedByAdminId: String(row.initiated_by_admin_id),
    createdAt: String(row.created_at),
  };
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin orders & fulfilment integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminOrdersRepository implements AdminOrdersRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listOrders(filter: AdminOrderFilter): Promise<{ items: OrderRecord[]; total: number }> {
    const db = this.ensureClient();
    const startUtc = filter.dateRange
      ? new Date(parseIstDateStartUtcMs(filter.dateRange.startDateIst)).toISOString()
      : null;
    const endUtc = filter.dateRange
      ? new Date(parseIstDateStartUtcMs(filter.dateRange.endDateIst) + 86_400_000).toISOString()
      : null;

    const { data, error } = await db.rpc('admin_list_orders', {
      p_status: filter.status ?? null,
      p_payment_status: filter.paymentStatus ?? null,
      p_search: filter.search?.trim() || null,
      p_start_utc: startUtc,
      p_end_utc: endUtc,
      p_page: filter.page,
      p_limit: filter.limit,
    });

    if (error) {
      throw new InternalServerError('Failed to query admin orders.');
    }

    const payload = (data ?? { items: [], total: 0 }) as {
      items?: OrderRecord[];
      total?: number;
    };
    const items = Array.isArray(payload.items) ? payload.items : [];
    const total = Number(payload.total ?? items.length);
    return { items, total };
  }

  async findOrderById(idOrNumber: string): Promise<OrderRecord | null> {
    const db = this.ensureClient();
    const cleaned = idOrNumber.trim();
    if (!cleaned) return null;

    let orderId = cleaned;
    if (!UUID_REGEX.test(cleaned)) {
      const { data: lookupRow, error: lookupError } = await db
        .from('orders')
        .select('id')
        .eq('order_number', cleaned)
        .maybeSingle();
      if (lookupError) {
        throw new InternalServerError('Failed to resolve order number.');
      }
      if (!lookupRow) return null;
      orderId = String((lookupRow as { id: string }).id);
    }

    const { data, error } = await db.rpc('get_order_detail_internal', {
      p_order_id: orderId,
    });
    if (error) {
      throw new InternalServerError('Failed to load admin order detail.');
    }
    return (data as OrderRecord | null) ?? null;
  }

  async updateOrderTrackingAndDelivery(params: {
    orderId: string;
    trackingNumber: string | null;
    courierName: string | null;
    deliveryOtpVerifiedAt?: string | null;
    deliveryCompleted?: boolean;
  }): Promise<OrderRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('admin_update_order_tracking_delivery', {
      p_order_id: params.orderId,
      p_tracking_number: params.trackingNumber,
      p_courier_name: params.courierName,
      p_delivery_otp_verified_at: params.deliveryOtpVerifiedAt ?? null,
      p_delivery_completed: Boolean(params.deliveryCompleted),
    });

    if (error) {
      if (/order_not_found/i.test(error.message ?? '')) {
        throw new NotFoundError(`Order "${params.orderId}" was not found.`);
      }
      throw new InternalServerError('Failed to update order tracking and delivery state.');
    }
    if (!data) {
      throw new NotFoundError(`Order "${params.orderId}" was not found.`);
    }
    return data as OrderRecord;
  }

  async listShipments(filter: {
    orderId?: string;
    deliveryStatus?: AdminShipmentDeliveryStatus;
    page: number;
    limit: number;
  }): Promise<{ items: AdminShipmentRecord[]; total: number }> {
    const db = this.ensureClient();
    let query = db
      .from('shipments')
      .select(SHIPMENT_SELECT_COLUMNS, { count: 'exact' })
      .order('created_at', { ascending: false });

    if (filter.orderId) {
      query = query.eq('order_id', filter.orderId);
    }
    if (filter.deliveryStatus) {
      query = query.eq('delivery_status', filter.deliveryStatus);
    }

    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) {
      throw new InternalServerError('Failed to list shipments.');
    }
    const items = ((data ?? []) as Array<Record<string, unknown>>).map(mapShipmentRow);
    return { items, total: count ?? items.length };
  }

  async findShipmentByOrderId(orderId: string): Promise<AdminShipmentRecord | null> {
    const db = this.ensureClient();
    // Matches partial unique index uq_shipments_one_active_per_order (dispatch_status <> 'cancelled').
    const { data, error } = await db
      .from('shipments')
      .select(SHIPMENT_SELECT_COLUMNS)
      .eq('order_id', orderId)
      .neq('dispatch_status', 'cancelled')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to find active shipment for order.');
    }
    return data ? mapShipmentRow(data as Record<string, unknown>) : null;
  }

  async findShipmentByAwb(awbCode: string): Promise<AdminShipmentRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('shipments')
      .select(SHIPMENT_SELECT_COLUMNS)
      .eq('awb_code', awbCode.trim())
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to look up shipment by AWB code.');
    }
    return data ? mapShipmentRow(data as Record<string, unknown>) : null;
  }

  async createShipmentRecord(input: {
    orderId: string;
    orderNumber: string;
    provider: 'shiprocket';
    providerShipmentId: string;
    courierName: string;
    awbCode: string;
    trackingNumber: string;
    trackingUrl: string;
    dispatchStatus: AdminShipmentDispatchStatus;
    deliveryStatus: AdminShipmentDeliveryStatus;
  }): Promise<AdminShipmentRecord> {
    const db = this.ensureClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('shipments')
      .insert({
        id: crypto.randomUUID(),
        order_id: input.orderId,
        order_number: input.orderNumber,
        provider: input.provider,
        provider_shipment_id: input.providerShipmentId,
        courier_name: input.courierName,
        awb_code: input.awbCode,
        tracking_number: input.trackingNumber,
        tracking_url: input.trackingUrl,
        dispatch_status: input.dispatchStatus,
        delivery_status: input.deliveryStatus,
        verified_delivery_at: null,
        created_at: now,
        updated_at: now,
      })
      .select(SHIPMENT_SELECT_COLUMNS)
      .single();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          `An active shipment or duplicate AWB already exists for order ${input.orderNumber}.`,
          'DUPLICATE_ACTIVE_SHIPMENT'
        );
      }
      throw new InternalServerError('Failed to persist shipment record.');
    }
    if (!data) {
      throw new InternalServerError('Failed to persist shipment record.');
    }
    return mapShipmentRow(data as Record<string, unknown>);
  }

  async updateShipmentStatus(params: {
    shipmentId: string;
    dispatchStatus?: AdminShipmentDispatchStatus;
    deliveryStatus: AdminShipmentDeliveryStatus;
    verifiedDeliveryAt?: string | null;
  }): Promise<AdminShipmentRecord> {
    const db = this.ensureClient();
    const updateBody: Record<string, unknown> = {
      delivery_status: params.deliveryStatus,
      updated_at: new Date().toISOString(),
    };
    if (params.dispatchStatus !== undefined) {
      updateBody.dispatch_status = params.dispatchStatus;
    }
    if (params.verifiedDeliveryAt !== undefined) {
      updateBody.verified_delivery_at = params.verifiedDeliveryAt;
    }

    const { data, error } = await db
      .from('shipments')
      .update(updateBody)
      .eq('id', params.shipmentId)
      .select(SHIPMENT_SELECT_COLUMNS)
      .maybeSingle();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          'An active shipment already exists for this order.',
          'DUPLICATE_ACTIVE_SHIPMENT'
        );
      }
      throw new InternalServerError('Failed to update shipment status.');
    }
    if (!data) {
      throw new NotFoundError(`Shipment "${params.shipmentId}" was not found.`);
    }
    return mapShipmentRow(data as Record<string, unknown>);
  }

  async findRefundByOrderId(orderId: string): Promise<AdminOrderRefundRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('order_refunds')
      .select(REFUND_SELECT_COLUMNS)
      .eq('order_id', orderId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to query order refund record.');
    }
    return data ? mapRefundRow(data as Record<string, unknown>) : null;
  }

  async findRefundByCfPaymentId(cfPaymentId: string): Promise<AdminOrderRefundRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('order_refunds')
      .select(REFUND_SELECT_COLUMNS)
      .eq('cf_payment_id', cfPaymentId)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      throw new InternalServerError('Failed to query refund by Cashfree payment ID.');
    }
    return data ? mapRefundRow(data as Record<string, unknown>) : null;
  }

  async listRefundsByOrderId(orderId: string): Promise<AdminOrderRefundRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('order_refunds')
      .select(REFUND_SELECT_COLUMNS)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    if (error) {
      throw new InternalServerError('Failed to list refunds for order.');
    }
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapRefundRow);
  }

  async createRefundRecord(input: {
    orderId: string;
    orderNumber: string;
    gatewayOrderRef: string;
    refundId: string;
    cfRefundId: string | null;
    cfPaymentId?: string | null;
    outboxDedupKey?: string | null;
    amountPaise: number;
    status: 'pending' | 'completed' | 'failed';
    reason: string;
    initiatedByAdminId: string;
  }): Promise<AdminOrderRefundRecord> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('order_refunds')
      .insert({
        id: crypto.randomUUID(),
        order_id: input.orderId,
        order_number: input.orderNumber,
        gateway_order_ref: input.gatewayOrderRef,
        refund_id: input.refundId,
        cf_refund_id: input.cfRefundId,
        cf_payment_id: input.cfPaymentId ?? null,
        outbox_dedup_key: input.outboxDedupKey ?? null,
        amount_paise: input.amountPaise,
        status: input.status,
        reason: input.reason,
        initiated_by_admin_id: input.initiatedByAdminId,
        created_at: new Date().toISOString(),
      })
      .select(REFUND_SELECT_COLUMNS)
      .single();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          `An active or duplicate refund already exists for order ${input.orderNumber}.`,
          'DUPLICATE_ACTIVE_REFUND'
        );
      }
      throw new InternalServerError('Failed to persist order refund record.');
    }
    if (!data) {
      throw new InternalServerError('Failed to persist order refund record.');
    }
    return mapRefundRow(data as Record<string, unknown>);
  }

  async recordCourierWebhookEventIfNew(
    input: CourierWebhookEventDedupeInput
  ): Promise<{ inserted: boolean }> {
    const db = this.ensureClient();
    const { error } = await db.from('courier_webhook_events').insert({
      id: crypto.randomUUID(),
      provider: input.provider,
      event_key: input.eventKey,
      awb_code: input.awbCode,
      event_type: input.eventType,
      payload_hash: input.payloadHash,
      received_at: new Date().toISOString(),
    });

    if (error) {
      if (isUniqueViolation(error)) {
        return { inserted: false };
      }
      throw new InternalServerError('Failed to record courier webhook deduplication event.');
    }

    return { inserted: true };
  }

  async processShiprocketForwardWebhookAtomic(
    input: ProcessShiprocketForwardWebhookAtomicInput
  ): Promise<ProcessShiprocketForwardWebhookAtomicResult> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('process_shiprocket_forward_webhook_atomic', {
      p_awb_code: input.awbCode,
      p_event: input.event,
      p_location: input.location ?? null,
      p_event_timestamp: input.eventTimestamp,
      p_event_key: input.eventKey,
      p_payload_hash: input.payloadHash,
      p_tracking_event: input.trackingEvent,
    });

    if (error) {
      const msg = error.message ?? '';
      if (/shipment_not_found|order_not_found/i.test(msg)) {
        throw new NotFoundError(`Shipment or order for AWB "${input.awbCode}" was not found.`);
      }
      if (/invalid_order_transition/i.test(msg)) {
        throw new ConflictError(
          `Order state transition is invalid for Shiprocket event "${input.event}".`,
          'INVALID_ORDER_TRANSITION'
        );
      }
      throw new InternalServerError('Failed to process Shiprocket forward webhook atomically.');
    }

    if (!data || typeof data !== 'object') {
      throw new InternalServerError('process_shiprocket_forward_webhook_atomic returned an empty payload.');
    }

    const raw = data as {
      processed?: boolean;
      reason?: 'stale_or_duplicate' | 'delivery_otp_pending';
      shipment: Record<string, unknown>;
      order: OrderRecord;
    };

    const rawShipment = raw.shipment;
    const shipment: AdminShipmentRecord =
      'awb_code' in rawShipment ? mapShipmentRow(rawShipment) : (rawShipment as unknown as AdminShipmentRecord);

    return {
      processed: Boolean(raw.processed),
      ...(raw.reason ? { reason: raw.reason } : {}),
      shipment,
      order: raw.order,
    };
  }
}
