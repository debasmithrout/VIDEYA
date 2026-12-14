import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import type { AdminRole } from '../auth/types.js';
import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';
import type {
  AdminInventoryRepositoryPort,
  InventoryListFilter,
  StockMovementListFilter,
} from './ports.js';
import type {
  AdjustInventoryInput,
  AdjustInventoryResult,
  InventoryVariantSummaryDto,
  StockMovementRecord,
  StockMovementType,
} from './types.js';

interface DbStockMovementRow {
  id: string;
  product_id: string;
  product_name: string;
  variant_id: string;
  variant_sku: string;
  size: GarmentSize;
  movement_type: StockMovementType;
  delta_qty: number;
  before_qty: number;
  after_qty: number;
  reason: string;
  reference_type: string | null;
  reference_id: string | null;
  admin_id: string | null;
  admin_name: string;
  admin_role: AdminRole | 'SYSTEM';
  idempotency_key: string | null;
  timestamp: string;
}

interface DbInventoryVariantSummaryRow {
  variant_id?: string;
  variantId?: string;
  product_id?: string;
  productId?: string;
  product_name?: string;
  productName?: string;
  sku_prefix?: string;
  skuPrefix?: string;
  category: GarmentCategory;
  product_status?: ProductStatus;
  productStatus?: ProductStatus;
  sku: string;
  size: GarmentSize;
  color_name?: string;
  colorName?: string;
  stock_qty?: number;
  stockQty?: number;
  reserved_qty?: number;
  reservedQty?: number;
  available_qty?: number;
  availableQty?: number;
  low_stock_threshold?: number;
  lowStockThreshold?: number;
  low_stock?: boolean;
  lowStock?: boolean;
  out_of_stock?: boolean;
  outOfStock?: boolean;
  active: boolean;
  updated_at?: string;
  updatedAt?: string;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin inventory integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

function mapStockMovementRow(row: DbStockMovementRow): StockMovementRecord {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    productName: String(row.product_name),
    variantId: String(row.variant_id),
    variantSku: String(row.variant_sku),
    size: row.size,
    movementType: row.movement_type,
    deltaQty: Number(row.delta_qty),
    beforeQty: Number(row.before_qty),
    afterQty: Number(row.after_qty),
    reason: String(row.reason),
    referenceType: row.reference_type ?? null,
    referenceId: row.reference_id ?? null,
    adminId: row.admin_id ?? null,
    adminName: String(row.admin_name),
    adminRole: row.admin_role,
    idempotencyKey: row.idempotency_key ?? null,
    timestamp: String(row.timestamp),
  };
}

function mapInventoryVariantSummaryRow(row: DbInventoryVariantSummaryRow): InventoryVariantSummaryDto {
  const stockQty = Number(row.stockQty ?? row.stock_qty ?? 0);
  const reservedQty = Number(row.reservedQty ?? row.reserved_qty ?? 0);
  const availableQty = Number(row.availableQty ?? row.available_qty ?? stockQty);
  const lowStockThreshold = Number(row.lowStockThreshold ?? row.low_stock_threshold ?? 0);
  return {
    variantId: String(row.variantId ?? row.variant_id),
    productId: String(row.productId ?? row.product_id),
    productName: String(row.productName ?? row.product_name),
    skuPrefix: String(row.skuPrefix ?? row.sku_prefix),
    category: row.category,
    productStatus: (row.productStatus ?? row.product_status ?? 'draft') as ProductStatus,
    sku: String(row.sku),
    size: row.size,
    colorName: String(row.colorName ?? row.color_name ?? ''),
    stockQty,
    reservedQty,
    availableQty,
    lowStockThreshold,
    lowStock: Boolean(row.lowStock ?? row.low_stock ?? (stockQty > 0 && stockQty <= lowStockThreshold)),
    outOfStock: Boolean(row.outOfStock ?? row.out_of_stock ?? stockQty === 0),
    active: Boolean(row.active),
    updatedAt: String(row.updatedAt ?? row.updated_at ?? ''),
  };
}

export class SupabaseAdminInventoryRepository implements AdminInventoryRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private getClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listVariantsSummary(filter: InventoryListFilter): Promise<{
    items: InventoryVariantSummaryDto[];
    total: number;
  }> {
    const db = this.getClient();
    const { data, error } = await db.rpc('admin_list_inventory_variants_summary', {
      p_search: filter.search ?? null,
      p_product_id: filter.productId ?? null,
      p_low_stock_only: Boolean(filter.lowStockOnly),
      p_out_of_stock_only: Boolean(filter.outOfStockOnly),
      p_page: filter.page,
      p_limit: filter.limit,
    });

    if (error || !data) {
      throw new InternalServerError('Failed to list inventory variants summary.');
    }

    const raw = data as { items?: DbInventoryVariantSummaryRow[]; total?: number };
    return {
      items: (raw.items ?? []).map(mapInventoryVariantSummaryRow),
      total: Number(raw.total ?? 0),
    };
  }

  async adjustVariantStockAtomic(input: AdjustInventoryInput): Promise<AdjustInventoryResult> {
    const db = this.getClient();
    const { data, error } = await db.rpc('adjust_variant_stock_atomic', {
      p_variant_id: input.variantId,
      p_new_qty: input.newQty ?? null,
      p_delta_qty: input.deltaQty ?? null,
      p_low_stock_threshold: input.lowStockThreshold ?? null,
      p_reason: input.reason,
      p_movement_type: input.movementType ?? 'ADMIN_ADJUSTMENT',
      p_idempotency_key: input.idempotencyKey ?? null,
      p_admin_id: input.adminId,
      p_admin_name: input.adminName,
      p_admin_role: input.adminRole,
    });

    if (error) {
      const msg = error.message ?? '';
      if (/negative_stock/i.test(msg)) {
        throw new ValidationError('Stock adjustment would result in negative inventory.');
      }
      if (/idempotency_conflict/i.test(msg) || error.code === '23505') {
        throw new ConflictError('Idempotency key conflicts with another variant adjustment.', 'IDEMPOTENCY_CONFLICT');
      }
      if (/variant_not_found/i.test(msg)) {
        throw new NotFoundError(`Variant "${input.variantId}" was not found.`);
      }
      throw new InternalServerError('Failed to adjust variant inventory atomically.');
    }

    if (!data) {
      throw new InternalServerError('Inventory adjustment RPC returned an empty payload.');
    }

    const raw = data as {
      variant: DbInventoryVariantSummaryRow;
      movement: DbStockMovementRow | StockMovementRecord;
      replayed?: boolean;
    };

    const movement =
      'variant_id' in raw.movement
        ? mapStockMovementRow(raw.movement as DbStockMovementRow)
        : (raw.movement as StockMovementRecord);

    return {
      variant: mapInventoryVariantSummaryRow(raw.variant),
      movement,
      replayed: Boolean(raw.replayed),
    };
  }

  async listStockMovements(filter: StockMovementListFilter): Promise<{
    items: StockMovementRecord[];
    total: number;
  }> {
    const db = this.getClient();
    let query = db
      .from('stock_movements')
      .select(
        'id, product_id, product_name, variant_id, variant_sku, size, movement_type, delta_qty, before_qty, after_qty, reason, reference_type, reference_id, admin_id, admin_name, admin_role, idempotency_key, timestamp',
        { count: 'exact' }
      )
      .order('timestamp', { ascending: false });

    if (filter.productId) {
      query = query.eq('product_id', filter.productId);
    }
    if (filter.variantId) {
      query = query.eq('variant_id', filter.variantId);
    }
    if (filter.sku) {
      query = query.ilike('variant_sku', `%${filter.sku.trim()}%`);
    }

    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;
    const { data, count, error } = await query.range(from, to).returns<DbStockMovementRow[]>();

    if (error) {
      throw new InternalServerError('Failed to list inventory stock movements.');
    }

    return {
      items: (data ?? []).map(mapStockMovementRow),
      total: count ?? 0,
    };
  }
}
