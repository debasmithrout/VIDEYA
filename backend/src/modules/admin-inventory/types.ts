import type { AdminRole } from '../auth/types.js';
import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';

export type StockMovementType =
  | 'ADMIN_ADJUSTMENT'
  | 'ORDER_RESERVATION'
  | 'ORDER_RELEASE'
  | 'ORDER_CANCELLED'
  | 'RESTOCK'
  | 'DAMAGE_WRITEOFF';

export interface InventoryVariantSummaryDto {
  /** Backward-compatible alias for `variantId`. Canonical key is `variantId`. */
  id?: string;
  variantId: string;
  productId: string;
  productName: string;
  skuPrefix: string;
  category: GarmentCategory;
  productStatus: ProductStatus;
  sku: string;
  size: GarmentSize;
  colorName: string;
  stockQty: number;
  reservedQty: number;
  availableQty: number;
  lowStockThreshold: number;
  lowStock: boolean;
  outOfStock: boolean;
  active: boolean;
  updatedAt: string;
}

export interface StockMovementRecord {
  id: string;
  productId: string;
  productName: string;
  variantId: string;
  variantSku: string;
  size: GarmentSize;
  movementType: StockMovementType;
  deltaQty: number;
  beforeQty: number;
  afterQty: number;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  adminId: string | null;
  adminName: string;
  adminRole: AdminRole | 'SYSTEM';
  idempotencyKey: string | null;
  timestamp: string;
}

export interface AdjustInventoryInput {
  variantId: string;
  newQty?: number;
  deltaQty?: number;
  lowStockThreshold?: number;
  reason: string;
  movementType?: StockMovementType;
  idempotencyKey?: string;
  adminId: string | null;
  adminName: string;
  adminRole: AdminRole | 'SYSTEM';
}

export interface AdjustInventoryResult {
  variant: InventoryVariantSummaryDto;
  movement: StockMovementRecord;
  replayed: boolean;
}
