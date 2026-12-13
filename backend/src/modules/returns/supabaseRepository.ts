import crypto from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { parseIstDateStartUtcMs } from '../../utils/ist.js';
import type { GarmentCategory, GarmentSize } from '../catalog/types.js';
import type {
  CreateReturnAtomicInput,
  ReturnListFilter,
  ReturnPolicyPort,
  ReturnRepositoryPort,
} from './ports.js';
import type {
  ReturnItemRecord,
  ReturnPickupRecord,
  ReturnPolicyConfig,
  ReturnReason,
  ReturnRefundRecord,
  ReturnRequestRecord,
  ReturnRequestType,
  ReturnStatus,
  ReturnTimelineEvent,
  ReturnedConditionGrade,
} from './types.js';

const RETURN_REQUEST_COLUMNS =
  'id, return_number, order_id, order_number, customer_id, customer_name, request_type, reason, customer_note, evidence_urls, status, rejection_reason, inspection_note, inspected_by_admin_id, restocked_at_ist, idempotency_key, created_at, updated_at';

const RETURN_ITEM_COLUMNS =
  'id, return_id, order_item_id, product_id, variant_id, sku, title, size, color_name, category, purchased_qty, requested_qty, approved_qty, received_qty, restockable_passed_qty, defect_claim_passed_qty, rejected_damaged_qty, condition_grade, line_total_with_tax_paise, taxable_amount_paise, cgst_paise, sgst_paise, igst_paise, total_tax_paise, requested_exchange_size';

const RETURN_TIMELINE_COLUMNS =
  'id, return_id, timestamp_ist, status, actor_type, actor_id, actor_name, note';

const RETURN_PICKUP_COLUMNS =
  'id, return_id, provider, provider_pickup_id, awb_code, tracking_url, courier_name, status, scheduled_at_ist, updated_at_ist';

const RETURN_REFUND_COLUMNS =
  'id, return_id, order_id, refund_id, cf_refund_id, product_refund_paise, gst_reversal_paise, shipping_refund_paise, total_refund_paise, status, initiated_by_admin_id, created_at_ist, confirmed_at_ist';

const RETURN_POLICY_COLUMNS =
  'return_window_days, non_returnable_categories, allow_exchange, require_evidence_for_reasons, refund_shipping_fee_on_defect_only, restock_eligible_grades, refund_timeline_text';

const DEV_TEST_FALLBACK_POLICY: ReturnPolicyConfig = {
  returnWindowDays: 30,
  nonReturnableCategories: ['accessories'],
  allowExchange: true,
  requireEvidenceForReasons: ['defective_damaged', 'wrong_item_delivered'],
  refundShippingFeeOnDefectOnly: true,
  restockEligibleGrades: ['seal_intact', 'like_new'],
  refundTimelineText: '5-7 business days after QC approval',
};

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase returns & post-order integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function policyUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Store return & refund policy configuration is not configured yet.',
    'RETURN_POLICY_NOT_CONFIGURED'
  );
}

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(
    error && (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message ?? ''))
  );
}

function mapReturnItemRow(row: Record<string, unknown>): ReturnItemRecord {
  return {
    id: String(row.id),
    returnId: String(row.return_id ?? row.returnId),
    orderItemId: String(row.order_item_id ?? row.orderItemId),
    productId: String(row.product_id ?? row.productId),
    variantId: String(row.variant_id ?? row.variantId),
    sku: String(row.sku),
    title: String(row.title),
    size: row.size as GarmentSize,
    colorName: String(row.color_name ?? row.colorName ?? ''),
    category: row.category as GarmentCategory,
    purchasedQty: Number(row.purchased_qty ?? row.purchasedQty ?? 0),
    requestedQty: Number(row.requested_qty ?? row.requestedQty ?? 0),
    approvedQty: Number(row.approved_qty ?? row.approvedQty ?? 0),
    receivedQty: Number(row.received_qty ?? row.receivedQty ?? 0),
    restockablePassedQty: Number(row.restockable_passed_qty ?? row.restockablePassedQty ?? 0),
    defectClaimPassedQty: Number(row.defect_claim_passed_qty ?? row.defectClaimPassedQty ?? 0),
    rejectedDamagedQty: Number(row.rejected_damaged_qty ?? row.rejectedDamagedQty ?? 0),
    conditionGrade: (row.condition_grade ?? row.conditionGrade ?? null) as
      | ReturnedConditionGrade
      | null,
    lineTotalWithTaxPaise: Number(
      row.line_total_with_tax_paise ?? row.lineTotalWithTaxPaise ?? 0
    ),
    taxableAmountPaise: Number(row.taxable_amount_paise ?? row.taxableAmountPaise ?? 0),
    cgstPaise: Number(row.cgst_paise ?? row.cgstPaise ?? 0),
    sgstPaise: Number(row.sgst_paise ?? row.sgstPaise ?? 0),
    igstPaise: Number(row.igst_paise ?? row.igstPaise ?? 0),
    totalTaxPaise: Number(row.total_tax_paise ?? row.totalTaxPaise ?? 0),
    requestedExchangeSize: (row.requested_exchange_size ?? row.requestedExchangeSize ?? null) as
      | GarmentSize
      | null,
  };
}

function mapTimelineRow(row: Record<string, unknown>): ReturnTimelineEvent {
  return {
    id: String(row.id),
    timestampIst: String(row.timestamp_ist ?? row.timestampIst),
    status: row.status as ReturnStatus,
    actorType: (row.actor_type ?? row.actorType) as ReturnTimelineEvent['actorType'],
    actorId: String(row.actor_id ?? row.actorId),
    actorName: String(row.actor_name ?? row.actorName),
    note: String(row.note ?? ''),
  };
}

function mapPickupRow(row: Record<string, unknown>): ReturnPickupRecord {
  return {
    id: String(row.id),
    returnId: String(row.return_id ?? row.returnId),
    provider: 'shiprocket',
    providerPickupId: String(row.provider_pickup_id ?? row.providerPickupId),
    awbCode: String(row.awb_code ?? row.awbCode),
    trackingUrl: String(row.tracking_url ?? row.trackingUrl),
    courierName: String(row.courier_name ?? row.courierName),
    status: row.status as ReturnPickupRecord['status'],
    scheduledAtIst: String(row.scheduled_at_ist ?? row.scheduledAtIst),
    updatedAtIst: String(row.updated_at_ist ?? row.updatedAtIst),
  };
}

function mapRefundRow(row: Record<string, unknown>): ReturnRefundRecord {
  return {
    id: String(row.id),
    returnId: String(row.return_id ?? row.returnId),
    orderId: String(row.order_id ?? row.orderId),
    refundId: String(row.refund_id ?? row.refundId),
    cfRefundId:
      row.cf_refund_id !== undefined
        ? row.cf_refund_id
          ? String(row.cf_refund_id)
          : null
        : row.cfRefundId
          ? String(row.cfRefundId)
          : null,
    productRefundPaise: Number(row.product_refund_paise ?? row.productRefundPaise ?? 0),
    gstReversalPaise: Number(row.gst_reversal_paise ?? row.gstReversalPaise ?? 0),
    shippingRefundPaise: Number(row.shipping_refund_paise ?? row.shippingRefundPaise ?? 0),
    totalRefundPaise: Number(row.total_refund_paise ?? row.totalRefundPaise ?? 0),
    status: row.status as 'pending' | 'completed' | 'failed',
    initiatedByAdminId: String(row.initiated_by_admin_id ?? row.initiatedByAdminId),
    createdAtIst: String(row.created_at_ist ?? row.createdAtIst),
    confirmedAtIst:
      row.confirmed_at_ist !== undefined
        ? row.confirmed_at_ist
          ? String(row.confirmed_at_ist)
          : null
        : row.confirmedAtIst
          ? String(row.confirmedAtIst)
          : null,
  };
}

function mapHydratedReturnRecord(
  row: Record<string, unknown>,
  items: ReturnItemRecord[],
  timeline: ReturnTimelineEvent[],
  pickup: ReturnPickupRecord | null,
  refund: ReturnRefundRecord | null
): ReturnRequestRecord {
  const rawEvidence = row.evidence_urls ?? row.evidenceUrls;
  return {
    id: String(row.id),
    returnNumber: String(row.return_number ?? row.returnNumber),
    orderId: String(row.order_id ?? row.orderId),
    orderNumber: String(row.order_number ?? row.orderNumber),
    customerId: String(row.customer_id ?? row.customerId),
    customerName: String(row.customer_name ?? row.customerName),
    requestType: (row.request_type ?? row.requestType) as ReturnRequestType,
    reason: row.reason as ReturnReason,
    customerNote: String(row.customer_note ?? row.customerNote ?? ''),
    evidenceUrls: Array.isArray(rawEvidence) ? rawEvidence.map(String) : [],
    status: row.status as ReturnStatus,
    rejectionReason:
      row.rejection_reason !== undefined
        ? row.rejection_reason
          ? String(row.rejection_reason)
          : null
        : row.rejectionReason
          ? String(row.rejectionReason)
          : null,
    inspectionNote:
      row.inspection_note !== undefined
        ? row.inspection_note
          ? String(row.inspection_note)
          : null
        : row.inspectionNote
          ? String(row.inspectionNote)
          : null,
    inspectedByAdminId:
      row.inspected_by_admin_id !== undefined
        ? row.inspected_by_admin_id
          ? String(row.inspected_by_admin_id)
          : null
        : row.inspectedByAdminId
          ? String(row.inspectedByAdminId)
          : null,
    restockedAtIst:
      row.restocked_at_ist !== undefined
        ? row.restocked_at_ist
          ? String(row.restocked_at_ist)
          : null
        : row.restockedAtIst
          ? String(row.restockedAtIst)
          : null,
    idempotencyKey:
      row.idempotency_key !== undefined
        ? row.idempotency_key
          ? String(row.idempotency_key)
          : null
        : row.idempotencyKey
          ? String(row.idempotencyKey)
          : null,
    items,
    timeline,
    pickup,
    refund,
    createdAt: String(row.created_at ?? row.createdAt),
    updatedAt: String(row.updated_at ?? row.updatedAt),
  };
}

function mapRpcReturnRecord(payload: Record<string, unknown>): ReturnRequestRecord {
  const rawItems = Array.isArray(payload.items)
    ? (payload.items as Array<Record<string, unknown>>).map(mapReturnItemRow)
    : [];
  const rawTimeline = Array.isArray(payload.timeline)
    ? (payload.timeline as Array<Record<string, unknown>>).map(mapTimelineRow)
    : [];
  const pickup =
    payload.pickup && typeof payload.pickup === 'object'
      ? mapPickupRow(payload.pickup as Record<string, unknown>)
      : null;
  const refund =
    payload.refund && typeof payload.refund === 'object'
      ? mapRefundRow(payload.refund as Record<string, unknown>)
      : null;
  return mapHydratedReturnRecord(payload, rawItems, rawTimeline, pickup, refund);
}

function mapReturnRpcError(
  error: { code?: string; message?: string },
  fallbackMessage: string
): never {
  const msg = error.message ?? '';
  if (/return_quantity_exceeded/i.test(msg)) {
    throw new ConflictError(
      'Requested return quantity exceeds remaining eligible quantity.',
      'RETURN_QUANTITY_EXCEEDED'
    );
  }
  if (/order_not_delivered/i.test(msg)) {
    throw new ConflictError('Returns require delivered orders.', 'RETURN_ORDER_NOT_DELIVERED');
  }
  if (/return_window_expired/i.test(msg)) {
    throw new ConflictError('Return eligibility window has expired.', 'RETURN_WINDOW_EXPIRED');
  }
  if (/order_already_refunded/i.test(msg)) {
    throw new ConflictError('Order has already been refunded.', 'ORDER_ALREADY_REFUNDED');
  }
  if (/inspection_qty_exceeded/i.test(msg)) {
    throw new ConflictError(
      'Inspected quantity exceeds received quantity.',
      'INSPECTION_QTY_EXCEEDED'
    );
  }
  if (/stale_pickup_webhook/i.test(msg)) {
    throw new ConflictError(
      'Return has already progressed past reverse-pickup transit states.',
      'STALE_PICKUP_WEBHOOK'
    );
  }
  if (/return_status_conflict|invalid_return_transition/i.test(msg)) {
    throw new ConflictError(
      'Return status transition is invalid or changed concurrently.',
      'INVALID_RETURN_TRANSITION'
    );
  }
  if (/idempotency_conflict/i.test(msg) || isUniqueViolation(error)) {
    throw new ConflictError('Duplicate or conflicting return mutation detected.', 'CONFLICT');
  }
  if (/return_not_found|order_not_found|return_pickup_not_found/i.test(msg)) {
    throw new NotFoundError('Return request or referenced order record was not found.');
  }
  throw new InternalServerError(fallbackMessage);
}

/**
 * Database-backed ReturnPolicyPort reading active policy from `return_policy_configs`.
 * Fails closed with 503 when unconfigured, or in production when no active policy exists.
 */
export class SupabaseReturnPolicyRepository implements ReturnPolicyPort {
  constructor(
    private readonly client: SupabaseClient | null,
    private readonly isProduction = false
  ) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  async getPolicy(): Promise<ReturnPolicyConfig> {
    if (!this.client) {
      throw policyUnavailable();
    }

    const { data, error } = await this.client
      .from('return_policy_configs')
      .select(RETURN_POLICY_COLUMNS)
      .eq('is_active', true)
      .maybeSingle();

    if (error || !data) {
      if (this.isProduction) {
        throw policyUnavailable();
      }
      return {
        ...DEV_TEST_FALLBACK_POLICY,
        nonReturnableCategories: [...DEV_TEST_FALLBACK_POLICY.nonReturnableCategories],
        requireEvidenceForReasons: [...DEV_TEST_FALLBACK_POLICY.requireEvidenceForReasons],
        restockEligibleGrades: [...DEV_TEST_FALLBACK_POLICY.restockEligibleGrades],
      };
    }

    const row = data as Record<string, unknown>;
    return {
      returnWindowDays: Number(row.return_window_days ?? row.returnWindowDays ?? 30),
      nonReturnableCategories: Array.isArray(
        row.non_returnable_categories ?? row.nonReturnableCategories
      )
        ? ((row.non_returnable_categories ?? row.nonReturnableCategories) as GarmentCategory[])
        : ['accessories'],
      allowExchange: Boolean(row.allow_exchange ?? row.allowExchange ?? true),
      requireEvidenceForReasons: Array.isArray(
        row.require_evidence_for_reasons ?? row.requireEvidenceForReasons
      )
        ? ((row.require_evidence_for_reasons ??
            row.requireEvidenceForReasons) as ReturnReason[])
        : ['defective_damaged', 'wrong_item_delivered'],
      refundShippingFeeOnDefectOnly: Boolean(
        row.refund_shipping_fee_on_defect_only ?? row.refundShippingFeeOnDefectOnly ?? true
      ),
      restockEligibleGrades: Array.isArray(
        row.restock_eligible_grades ?? row.restockEligibleGrades
      )
        ? ((row.restock_eligible_grades ?? row.restockEligibleGrades) as Array<
            'seal_intact' | 'like_new'
          >)
        : ['seal_intact', 'like_new'],
      refundTimelineText: String(
        row.refund_timeline_text ??
          row.refundTimelineText ??
          '5-7 business days after QC approval'
      ),
    };
  }
}

export class SupabaseReturnRepository implements ReturnRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  private async hydrateReturns(
    db: SupabaseClient,
    returnRows: Array<Record<string, unknown>>
  ): Promise<ReturnRequestRecord[]> {
    if (returnRows.length === 0) return [];
    const returnIds = returnRows.map((r) => String(r.id));

    const [
      { data: itemRows, error: itemErr },
      { data: eventRows, error: eventErr },
      { data: pickupRows, error: pickupErr },
      { data: refundRows, error: refundErr },
    ] = await Promise.all([
      db.from('return_items').select(RETURN_ITEM_COLUMNS).in('return_id', returnIds),
      db
        .from('return_timeline_events')
        .select(RETURN_TIMELINE_COLUMNS)
        .in('return_id', returnIds)
        .order('timestamp_ist', { ascending: true }),
      db.from('return_pickups').select(RETURN_PICKUP_COLUMNS).in('return_id', returnIds),
      db.from('return_refunds').select(RETURN_REFUND_COLUMNS).in('return_id', returnIds),
    ]);

    if (itemErr || eventErr || pickupErr || refundErr) {
      throw new InternalServerError('Failed to hydrate return request details.');
    }

    const itemsByReturn = new Map<string, ReturnItemRecord[]>();
    for (const row of (itemRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapReturnItemRow(row);
      const list = itemsByReturn.get(mapped.returnId) ?? [];
      list.push(mapped);
      itemsByReturn.set(mapped.returnId, list);
    }

    const eventsByReturn = new Map<string, ReturnTimelineEvent[]>();
    for (const row of (eventRows ?? []) as Array<Record<string, unknown>>) {
      const returnId = String(row.return_id);
      const list = eventsByReturn.get(returnId) ?? [];
      list.push(mapTimelineRow(row));
      eventsByReturn.set(returnId, list);
    }

    const pickupByReturn = new Map<string, ReturnPickupRecord>();
    for (const row of (pickupRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapPickupRow(row);
      pickupByReturn.set(mapped.returnId, mapped);
    }

    const refundByReturn = new Map<string, ReturnRefundRecord>();
    for (const row of (refundRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapRefundRow(row);
      refundByReturn.set(mapped.returnId, mapped);
    }

    return returnRows.map((row) => {
      const id = String(row.id);
      return mapHydratedReturnRecord(
        row,
        itemsByReturn.get(id) ?? [],
        eventsByReturn.get(id) ?? [],
        pickupByReturn.get(id) ?? null,
        refundByReturn.get(id) ?? null
      );
    });
  }

  async createReturnWithQuantityLockAtomic(
    input: CreateReturnAtomicInput
  ): Promise<{ record: ReturnRequestRecord; replayed: boolean }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('create_return_request_atomic', {
      p_payload: input,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to create return request atomically.');
    }
    if (!data || typeof data !== 'object') {
      throw new InternalServerError('create_return_request_atomic returned an empty payload.');
    }

    const raw = data as { record: Record<string, unknown>; replayed?: boolean };
    return {
      record: mapRpcReturnRecord(raw.record),
      replayed: Boolean(raw.replayed),
    };
  }

  async findById(returnId: string): Promise<ReturnRequestRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_requests')
      .select(RETURN_REQUEST_COLUMNS)
      .eq('id', returnId)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to fetch return request by ID.');
    if (!data) return null;
    const [hydrated] = await this.hydrateReturns(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async findByIdForCustomer(
    returnId: string,
    customerId: string
  ): Promise<ReturnRequestRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_requests')
      .select(RETURN_REQUEST_COLUMNS)
      .eq('id', returnId)
      .eq('customer_id', customerId)
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to fetch customer return request.');
    if (!data) return null;
    const [hydrated] = await this.hydrateReturns(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async listByCustomerId(customerId: string): Promise<ReturnRequestRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_requests')
      .select(RETURN_REQUEST_COLUMNS)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: false });

    if (error) throw new InternalServerError('Failed to list customer return requests.');
    return this.hydrateReturns(db, (data ?? []) as Array<Record<string, unknown>>);
  }

  async listByOrderId(orderId: string): Promise<ReturnRequestRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_requests')
      .select(RETURN_REQUEST_COLUMNS)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true });

    if (error) throw new InternalServerError('Failed to list return requests by order ID.');
    return this.hydrateReturns(db, (data ?? []) as Array<Record<string, unknown>>);
  }

  async findByPickupAwb(awbCode: string): Promise<ReturnRequestRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_pickups')
      .select('return_id')
      .eq('awb_code', awbCode.trim())
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to look up return pickup by AWB code.');
    if (!data) return null;
    return this.findById(String((data as { return_id: string }).return_id));
  }

  async findByRefundId(refundId: string): Promise<ReturnRequestRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('return_refunds')
      .select('return_id')
      .eq('refund_id', refundId.trim())
      .maybeSingle();

    if (error) throw new InternalServerError('Failed to look up return request by refund ID.');
    if (!data) return null;
    return this.findById(String((data as { return_id: string }).return_id));
  }

  async listAdminReturns(filter: ReturnListFilter): Promise<{
    items: ReturnRequestRecord[];
    total: number;
  }> {
    const db = this.ensureClient();
    let query = db
      .from('return_requests')
      .select(RETURN_REQUEST_COLUMNS, { count: 'exact' })
      .order('created_at', { ascending: false });

    if (filter.status) {
      query = query.eq('status', filter.status);
    }
    if (filter.dateRange) {
      const startUtc = new Date(parseIstDateStartUtcMs(filter.dateRange.startDateIst)).toISOString();
      const endUtc = new Date(
        parseIstDateStartUtcMs(filter.dateRange.endDateIst) + 86_400_000
      ).toISOString();
      query = query.gte('created_at', startUtc).lt('created_at', endUtc);
    }
    if (filter.search?.trim()) {
      const safe = filter.search.trim().replace(/[(),%]/g, ' ').trim();
      if (safe.length > 0) {
        query = query.or(
          `return_number.ilike.%${safe}%,order_number.ilike.%${safe}%,customer_name.ilike.%${safe}%`
        );
      }
    }

    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) throw new InternalServerError('Failed to list admin return requests.');
    const items = await this.hydrateReturns(db, (data ?? []) as Array<Record<string, unknown>>);
    return { items, total: count ?? items.length };
  }

  async updateStatusAndAppendEvent(params: {
    returnId: string;
    expectedFromStatus: ReturnStatus;
    nextStatus: ReturnStatus;
    rejectionReason?: string | null;
    approvedQuantitiesByItemId?: Record<string, number>;
    receivedQuantitiesByItemId?: Record<string, number>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('transition_return_request_atomic', {
      p_return_id: params.returnId,
      p_expected_from_status: params.expectedFromStatus,
      p_next_status: params.nextStatus,
      p_rejection_reason: params.rejectionReason ?? null,
      p_approved_quantities_by_item_id: params.approvedQuantitiesByItemId ?? null,
      p_received_quantities_by_item_id: params.receivedQuantitiesByItemId ?? null,
      p_event: params.event,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to transition return request state atomically.');
    }
    if (!data) {
      throw new InternalServerError('transition_return_request_atomic returned an empty payload.');
    }
    return mapRpcReturnRecord(data as Record<string, unknown>);
  }

  async recordPickupScheduled(params: {
    returnId: string;
    pickup: Omit<ReturnPickupRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('schedule_return_pickup_atomic', {
      p_return_id: params.returnId,
      p_pickup: {
        id: crypto.randomUUID(),
        ...params.pickup,
      },
      p_event: params.event,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to schedule return pickup atomically.');
    }
    if (!data) {
      throw new InternalServerError('schedule_return_pickup_atomic returned an empty payload.');
    }
    return mapRpcReturnRecord(data as Record<string, unknown>);
  }

  async updatePickupStatus(params: {
    returnId: string;
    pickupStatus: ReturnPickupRecord['status'];
    nextReturnStatus?: ReturnStatus;
    event?: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('update_return_pickup_status_atomic', {
      p_return_id: params.returnId,
      p_pickup_status: params.pickupStatus,
      p_next_return_status: params.nextReturnStatus ?? null,
      p_event: params.event ?? null,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to update return pickup status atomically.');
    }
    if (!data) {
      throw new InternalServerError('update_return_pickup_status_atomic returned an empty payload.');
    }
    return mapRpcReturnRecord(data as Record<string, unknown>);
  }

  async recordInspectionAtomic(params: {
    returnId: string;
    nextStatus: 'Inspection Passed' | 'Inspection Failed';
    inspectedByAdminId: string;
    inspectionNote: string;
    itemOutcomes: Array<{
      returnItemId: string;
      restockablePassedQty: number;
      defectClaimPassedQty: number;
      rejectedDamagedQty: number;
      conditionGrade: ReturnedConditionGrade;
    }>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('record_return_qc_atomic', {
      p_return_id: params.returnId,
      p_next_status: params.nextStatus,
      p_inspected_by_admin_id: params.inspectedByAdminId,
      p_inspection_note: params.inspectionNote,
      p_item_outcomes: params.itemOutcomes,
      p_event: params.event,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to record return inspection QC outcomes atomically.');
    }
    if (!data) {
      throw new InternalServerError('record_return_qc_atomic returned an empty payload.');
    }
    return mapRpcReturnRecord(data as Record<string, unknown>);
  }

  async markRestockedOnceAtomic(params: {
    returnId: string;
    restockedAtIst: string;
    event: ReturnTimelineEvent;
  }): Promise<{ alreadyRestocked: boolean; record: ReturnRequestRecord }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('restock_return_items_atomic', {
      p_return_id: params.returnId,
      p_restocked_at_ist: params.restockedAtIst,
      p_event: params.event,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to mark return restocked atomically.');
    }
    if (!data || typeof data !== 'object') {
      throw new InternalServerError('restock_return_items_atomic returned an empty payload.');
    }

    const raw = data as { alreadyRestocked?: boolean; already_restocked?: boolean; record: Record<string, unknown> };
    return {
      alreadyRestocked: Boolean(raw.alreadyRestocked ?? raw.already_restocked),
      record: mapRpcReturnRecord(raw.record),
    };
  }

  async recordRefundAtomic(params: {
    returnId: string;
    nextReturnStatus: 'Refund Pending' | 'Refunded' | 'Inspection Passed';
    refund: Omit<ReturnRefundRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    const db = this.ensureClient();
    const rpcName =
      params.refund.status === 'failed' || Boolean(params.refund.confirmedAtIst)
        ? 'reconcile_return_refund_atomic'
        : 'initiate_return_refund_atomic';
    const { data, error } = await db.rpc(rpcName, {
      p_return_id: params.returnId,
      p_next_return_status: params.nextReturnStatus,
      p_refund: {
        id: crypto.randomUUID(),
        ...params.refund,
      },
      p_event: params.event,
    });

    if (error) {
      mapReturnRpcError(error, 'Failed to record return refund transaction atomically.');
    }
    if (!data) {
      throw new InternalServerError(`${rpcName} returned an empty payload.`);
    }
    return mapRpcReturnRecord(data as Record<string, unknown>);
  }
}
