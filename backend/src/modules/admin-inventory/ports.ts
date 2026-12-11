import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  AdjustInventoryInput,
  AdjustInventoryResult,
  InventoryVariantSummaryDto,
  StockMovementRecord,
} from './types.js';

export interface InventoryListFilter {
  search?: string;
  productId?: string;
  lowStockOnly?: boolean;
  outOfStockOnly?: boolean;
  page: number;
  limit: number;
}

export interface StockMovementListFilter {
  productId?: string;
  variantId?: string;
  sku?: string;
  page: number;
  limit: number;
}

export interface AdminInventoryRepositoryPort {
  isConfigured(): boolean;
  listVariantsSummary(filter: InventoryListFilter): Promise<{
    items: InventoryVariantSummaryDto[];
    total: number;
  }>;
  adjustVariantStockAtomic(input: AdjustInventoryInput): Promise<AdjustInventoryResult>;
  listStockMovements(filter: StockMovementListFilter): Promise<{
    items: StockMovementRecord[];
    total: number;
  }>;
}

function unconfiguredInventoryError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin inventory integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminInventoryRepository(): AdminInventoryRepositoryPort {
  const fail = async () => {
    throw unconfiguredInventoryError();
  };
  return {
    isConfigured: () => false,
    listVariantsSummary: fail,
    adjustVariantStockAtomic: fail,
    listStockMovements: fail,
  };
}
