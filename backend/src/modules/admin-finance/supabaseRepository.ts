import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';
import type { AdminFinanceRepositoryPort, CreateFinancialExpenseInput } from './ports.js';
import type { FinanceDatasetSnapshot, FinancialExpenseRecord } from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin Selling & GST finance integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminFinanceRepository implements AdminFinanceRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async loadDatasetForRange(_range: ResolvedIstDateRange): Promise<FinanceDatasetSnapshot> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listExpenses(_range: ResolvedIstDateRange): Promise<FinancialExpenseRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createExpense(_input: CreateFinancialExpenseInput): Promise<FinancialExpenseRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
