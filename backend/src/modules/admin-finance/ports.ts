import { ServiceUnavailableError } from '../../utils/errors.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';
import type { ExpenseCategory, FinanceDatasetSnapshot, FinancialExpenseRecord } from './types.js';

export interface CreateFinancialExpenseInput {
  expenseDateIst: string;
  category: ExpenseCategory;
  amountPaise: number;
  source: string;
  recordingStatus: 'Recorded' | 'Partial' | 'Pending Reconciliation';
  referenceId?: string | null;
  explanation: string;
  createdByAdminId: string;
}

export interface AdminFinanceRepositoryPort {
  isConfigured(): boolean;
  loadDatasetForRange(range: ResolvedIstDateRange): Promise<FinanceDatasetSnapshot>;
  listExpenses(range: ResolvedIstDateRange): Promise<FinancialExpenseRecord[]>;
  createExpense(input: CreateFinancialExpenseInput): Promise<FinancialExpenseRecord>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin Selling & GST finance integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminFinanceRepository(): AdminFinanceRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    loadDatasetForRange: fail,
    listExpenses: fail,
    createExpense: fail,
  };
}
