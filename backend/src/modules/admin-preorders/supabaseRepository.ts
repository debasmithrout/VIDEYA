import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import type { GarmentSize } from '../catalog/types.js';
import type { AdminPreOrdersRepositoryPort, ReservePreOrderInput } from './ports.js';
import type {
  PreOrderCampaignRecord,
  PreOrderCustomerRecord,
  PreOrderStatus,
} from './types.js';

interface DbPreOrderCampaignRow {
  id: string;
  product_id: string | null;
  product_name: string;
  sku_prefix: string;
  is_new_draft: boolean;
  image_url: string;
  pre_order_price_inr: number;
  open_date_ist: string;
  close_date_ist: string;
  estimated_dispatch_date_ist: string;
  max_quantity_limit: number;
  reserved_qty: number;
  fulfilled_qty: number;
  pending_qty: number;
  enabled: boolean;
  status: PreOrderStatus;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

interface DbPreOrderReservationRow {
  id: string;
  pre_order_id: string;
  order_number: string;
  customer_name: string;
  customer_email: string;
  size: GarmentSize;
  quantity: number;
  reserved_at_ist: string;
  fulfillment_status: PreOrderCustomerRecord['fulfillmentStatus'];
}

const CAMPAIGN_COLUMNS =
  'id, product_id, product_name, sku_prefix, is_new_draft, image_url, pre_order_price_inr, open_date_ist, close_date_ist, estimated_dispatch_date_ist, max_quantity_limit, reserved_qty, fulfilled_qty, pending_qty, enabled, status, notes, created_at, updated_at';

const RESERVATION_COLUMNS =
  'id, pre_order_id, order_number, customer_name, customer_email, size, quantity, reserved_at_ist, fulfillment_status';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin pre-orders integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function mapCampaignRow(row: DbPreOrderCampaignRow): PreOrderCampaignRecord {
  return {
    id: String(row.id),
    productId: row.product_id ?? null,
    productName: String(row.product_name),
    skuPrefix: String(row.sku_prefix),
    isNewDraft: Boolean(row.is_new_draft),
    imageUrl: String(row.image_url ?? ''),
    preOrderPriceInr: Number(row.pre_order_price_inr),
    openDateIst: String(row.open_date_ist),
    closeDateIst: String(row.close_date_ist),
    estimatedDispatchDateIst: String(row.estimated_dispatch_date_ist),
    maxQuantityLimit: Number(row.max_quantity_limit),
    reservedQty: Number(row.reserved_qty),
    fulfilledQty: Number(row.fulfilled_qty),
    pendingQty: Number(row.pending_qty),
    enabled: Boolean(row.enabled),
    status: row.status,
    ...(row.notes ? { notes: row.notes } : {}),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapReservationRow(row: DbPreOrderReservationRow): PreOrderCustomerRecord {
  return {
    id: String(row.id),
    preOrderId: String(row.pre_order_id),
    orderNumber: String(row.order_number),
    customerName: String(row.customer_name),
    customerEmail: String(row.customer_email),
    size: row.size,
    quantity: Number(row.quantity),
    reservedAtIst: String(row.reserved_at_ist),
    fulfillmentStatus: row.fulfillment_status,
  };
}

/**
 * Supabase repository backed strictly by `pre_order_campaigns`, `pre_order_reservations`,
 * and `reserve_preorder_allocation_atomic` RPC.
 */
export class SupabaseAdminPreOrdersRepository implements AdminPreOrdersRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listCampaigns(): Promise<PreOrderCampaignRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('pre_order_campaigns')
      .select(CAMPAIGN_COLUMNS)
      .order('created_at', { ascending: false })
      .returns<DbPreOrderCampaignRow[]>();

    if (error) throw new InternalServerError('Failed to list pre-order campaigns.');
    return (data ?? []).map(mapCampaignRow);
  }

  async findCampaignById(id: string): Promise<PreOrderCampaignRecord | null> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('pre_order_campaigns')
      .select(CAMPAIGN_COLUMNS)
      .eq('id', id)
      .maybeSingle<DbPreOrderCampaignRow>();

    if (error) throw new InternalServerError('Failed to retrieve pre-order campaign.');
    return data ? mapCampaignRow(data) : null;
  }

  async createCampaign(
    input: Omit<
      PreOrderCampaignRecord,
      'id' | 'reservedQty' | 'fulfilledQty' | 'pendingQty' | 'createdAt' | 'updatedAt'
    >
  ): Promise<PreOrderCampaignRecord> {
    const db = this.ensureClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('pre_order_campaigns')
      .insert({
        product_id: input.productId,
        product_name: input.productName,
        sku_prefix: input.skuPrefix,
        is_new_draft: input.isNewDraft,
        image_url: input.imageUrl,
        pre_order_price_inr: input.preOrderPriceInr,
        open_date_ist: input.openDateIst,
        close_date_ist: input.closeDateIst,
        estimated_dispatch_date_ist: input.estimatedDispatchDateIst,
        max_quantity_limit: input.maxQuantityLimit,
        reserved_qty: 0,
        fulfilled_qty: 0,
        pending_qty: 0,
        enabled: input.enabled,
        status: input.status,
        notes: input.notes ?? null,
        created_at: now,
        updated_at: now,
      })
      .select(CAMPAIGN_COLUMNS)
      .single<DbPreOrderCampaignRow>();

    if (error || !data) {
      throw new InternalServerError('Failed to create pre-order campaign.');
    }
    return mapCampaignRow(data);
  }

  async updateCampaign(
    id: string,
    patch: Partial<
      Omit<PreOrderCampaignRecord, 'id' | 'reservedQty' | 'createdAt' | 'updatedAt'> & {
        status: PreOrderStatus;
      }
    >
  ): Promise<PreOrderCampaignRecord | null> {
    const db = this.ensureClient();
    const dbPatch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.productId !== undefined) dbPatch.product_id = patch.productId;
    if (patch.productName !== undefined) dbPatch.product_name = patch.productName;
    if (patch.skuPrefix !== undefined) dbPatch.sku_prefix = patch.skuPrefix;
    if (patch.isNewDraft !== undefined) dbPatch.is_new_draft = patch.isNewDraft;
    if (patch.imageUrl !== undefined) dbPatch.image_url = patch.imageUrl;
    if (patch.preOrderPriceInr !== undefined) dbPatch.pre_order_price_inr = patch.preOrderPriceInr;
    if (patch.openDateIst !== undefined) dbPatch.open_date_ist = patch.openDateIst;
    if (patch.closeDateIst !== undefined) dbPatch.close_date_ist = patch.closeDateIst;
    if (patch.estimatedDispatchDateIst !== undefined) {
      dbPatch.estimated_dispatch_date_ist = patch.estimatedDispatchDateIst;
    }
    if (patch.maxQuantityLimit !== undefined) dbPatch.max_quantity_limit = patch.maxQuantityLimit;
    if (patch.fulfilledQty !== undefined) dbPatch.fulfilled_qty = patch.fulfilledQty;
    if (patch.pendingQty !== undefined) dbPatch.pending_qty = patch.pendingQty;
    if (patch.enabled !== undefined) dbPatch.enabled = patch.enabled;
    if (patch.status !== undefined) dbPatch.status = patch.status;
    if (patch.notes !== undefined) dbPatch.notes = patch.notes ?? null;

    const { data, error } = await db
      .from('pre_order_campaigns')
      .update(dbPatch)
      .eq('id', id)
      .select(CAMPAIGN_COLUMNS)
      .maybeSingle<DbPreOrderCampaignRow>();

    if (error) throw new InternalServerError('Failed to update pre-order campaign.');
    return data ? mapCampaignRow(data) : null;
  }

  async listCustomersByCampaignId(preOrderId: string): Promise<PreOrderCustomerRecord[]> {
    const db = this.ensureClient();
    const { data, error } = await db
      .from('pre_order_reservations')
      .select(RESERVATION_COLUMNS)
      .eq('pre_order_id', preOrderId)
      .order('reserved_at_ist', { ascending: false })
      .returns<DbPreOrderReservationRow[]>();

    if (error) throw new InternalServerError('Failed to list pre-order customer reservations.');
    return (data ?? []).map(mapReservationRow);
  }

  async reservePreOrderAtomic(input: ReservePreOrderInput): Promise<{
    campaign: PreOrderCampaignRecord;
    reservation: PreOrderCustomerRecord;
  }> {
    const db = this.ensureClient();
    const { data, error } = await db.rpc('reserve_preorder_allocation_atomic', {
      p_preorder_id: input.preOrderId,
      p_order_number: input.orderNumber,
      p_customer_name: input.customerName,
      p_customer_email: input.customerEmail,
      p_size: input.size,
      p_quantity: input.quantity,
      p_reserved_at_ist: input.reservedAtIst,
      p_idempotency_key: input.idempotencyKey ?? null,
    });

    if (error) {
      const msg = error.message ?? '';
      if (/preorder_capacity_exceeded/i.test(msg)) {
        throw new ConflictError(
          'Requested pre-order quantity exceeds remaining campaign allocation.',
          'PREORDER_ALLOCATION_EXCEEDED'
        );
      }
      if (/duplicate_preorder_reservation/i.test(msg) || error.code === '23505') {
        throw new ConflictError(
          `Order number "${input.orderNumber}" already has a reservation for this pre-order campaign.`,
          'DUPLICATE_PREORDER_RESERVATION'
        );
      }
      if (/preorder_not_open/i.test(msg)) {
        throw new ConflictError('Pre-order campaign is not open for allocation.', 'PREORDER_NOT_OPEN');
      }
      if (/preorder_not_found/i.test(msg)) {
        throw new NotFoundError(`Pre-order campaign "${input.preOrderId}" was not found.`);
      }
      throw new InternalServerError('Failed to reserve pre-order allocation atomically.');
    }

    if (!data) {
      throw new InternalServerError('Pre-order reservation RPC returned an empty payload.');
    }

    const raw = data as {
      campaign: DbPreOrderCampaignRow | PreOrderCampaignRecord;
      reservation: DbPreOrderReservationRow | PreOrderCustomerRecord;
    };

    const campaign =
      'max_quantity_limit' in raw.campaign
        ? mapCampaignRow(raw.campaign as DbPreOrderCampaignRow)
        : (raw.campaign as PreOrderCampaignRecord);

    const reservation =
      'pre_order_id' in raw.reservation
        ? mapReservationRow(raw.reservation as DbPreOrderReservationRow)
        : (raw.reservation as PreOrderCustomerRecord);

    return { campaign, reservation };
  }
}
