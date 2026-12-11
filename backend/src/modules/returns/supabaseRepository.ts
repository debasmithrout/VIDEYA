import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  CreateReturnAtomicInput,
  ReturnListFilter,
  ReturnRepositoryPort,
} from './ports.js';
import type {
  ReturnPickupRecord,
  ReturnRefundRecord,
  ReturnRequestRecord,
  ReturnStatus,
  ReturnTimelineEvent,
  ReturnedConditionGrade,
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase returns & post-order integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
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

  async createReturnWithQuantityLockAtomic(
    _input: CreateReturnAtomicInput
  ): Promise<{ record: ReturnRequestRecord; replayed: boolean }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findById(_returnId: string): Promise<ReturnRequestRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findByIdForCustomer(
    _returnId: string,
    _customerId: string
  ): Promise<ReturnRequestRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listByCustomerId(_customerId: string): Promise<ReturnRequestRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listByOrderId(_orderId: string): Promise<ReturnRequestRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findByPickupAwb(_awbCode: string): Promise<ReturnRequestRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listAdminReturns(_filter: ReturnListFilter): Promise<{
    items: ReturnRequestRecord[];
    total: number;
  }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateStatusAndAppendEvent(_params: {
    returnId: string;
    expectedFromStatus: ReturnStatus;
    nextStatus: ReturnStatus;
    rejectionReason?: string | null;
    approvedQuantitiesByItemId?: Record<string, number>;
    receivedQuantitiesByItemId?: Record<string, number>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async recordPickupScheduled(_params: {
    returnId: string;
    pickup: Omit<ReturnPickupRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updatePickupStatus(_params: {
    returnId: string;
    pickupStatus: ReturnPickupRecord['status'];
    nextReturnStatus?: ReturnStatus;
    event?: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async recordInspectionAtomic(_params: {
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
    this.ensureClient();
    throw dbUnavailable();
  }

  async markRestockedOnceAtomic(_params: {
    returnId: string;
    restockedAtIst: string;
    event: ReturnTimelineEvent;
  }): Promise<{ alreadyRestocked: boolean; record: ReturnRequestRecord }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async recordRefundAtomic(_params: {
    returnId: string;
    nextReturnStatus: 'Refund Pending' | 'Refunded' | 'Inspection Passed';
    refund: Omit<ReturnRefundRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
