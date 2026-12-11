import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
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
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin inventory integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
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

  async listVariantsSummary(_filter: InventoryListFilter): Promise<{
    items: InventoryVariantSummaryDto[];
    total: number;
  }> {
    this.getClient();
    throw dbUnavailable();
  }

  async adjustVariantStockAtomic(_input: AdjustInventoryInput): Promise<AdjustInventoryResult> {
    this.getClient();
    throw dbUnavailable();
  }

  async listStockMovements(_filter: StockMovementListFilter): Promise<{
    items: StockMovementRecord[];
    total: number;
  }> {
    this.getClient();
    throw dbUnavailable();
  }
}
