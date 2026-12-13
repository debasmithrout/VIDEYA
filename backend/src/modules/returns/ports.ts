import { ServiceUnavailableError } from '../../utils/errors.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';
import type { GarmentSize } from '../catalog/types.js';
import type {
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

/**
 * Policy configuration port. Unconfigured runtime fails closed rather than assuming arbitrary windows.
 */
export interface ReturnPolicyPort {
  isConfigured(): boolean;
  getPolicy(): Promise<ReturnPolicyConfig>;
}

export function createUnconfiguredReturnPolicyPort(): ReturnPolicyPort {
  return {
    isConfigured: () => false,
    getPolicy: async () => {
      throw new ServiceUnavailableError(
        'Store return & refund policy configuration is not configured yet.',
        'RETURN_POLICY_NOT_CONFIGURED'
      );
    },
  };
}

export interface CreateReturnAtomicInput {
  returnNumber: string;
  orderId: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  requestType: ReturnRequestType;
  reason: ReturnReason;
  customerNote: string;
  evidenceUrls: string[];
  idempotencyKey?: string;
  items: Array<{
    orderItemId: string;
    productId: string;
    variantId: string;
    sku: string;
    title: string;
    size: GarmentSize;
    colorName: string;
    category: ReturnRequestRecord['items'][number]['category'];
    purchasedQty: number;
    requestedQty: number;
    lineTotalWithTaxPaise: number;
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    totalTaxPaise: number;
    requestedExchangeSize: GarmentSize | null;
  }>;
  initialEvent: ReturnTimelineEvent;
}

export interface ReturnListFilter {
  status?: ReturnStatus;
  search?: string;
  dateRange?: ResolvedIstDateRange;
  page: number;
  limit: number;
}

export interface ReturnRepositoryPort {
  isConfigured(): boolean;
  /**
   * Executes inside a single transaction with row locking on the parent order/order_items:
   * checks active + refunded return quantities so concurrent/overlapping partial returns
   * cannot exceed `purchasedQty`, and enforces unique `(customerId, idempotencyKey)`.
   */
  createReturnWithQuantityLockAtomic(input: CreateReturnAtomicInput): Promise<{
    record: ReturnRequestRecord;
    replayed: boolean;
  }>;
  findById(returnId: string): Promise<ReturnRequestRecord | null>;
  findByIdForCustomer(returnId: string, customerId: string): Promise<ReturnRequestRecord | null>;
  listByCustomerId(customerId: string): Promise<ReturnRequestRecord[]>;
  listByOrderId(orderId: string): Promise<ReturnRequestRecord[]>;
  findByPickupAwb(awbCode: string): Promise<ReturnRequestRecord | null>;
  findByRefundId(refundId: string): Promise<ReturnRequestRecord | null>;
  listAdminReturns(filter: ReturnListFilter): Promise<{
    items: ReturnRequestRecord[];
    total: number;
  }>;
  updateStatusAndAppendEvent(params: {
    returnId: string;
    expectedFromStatus: ReturnStatus;
    nextStatus: ReturnStatus;
    rejectionReason?: string | null;
    approvedQuantitiesByItemId?: Record<string, number>;
    receivedQuantitiesByItemId?: Record<string, number>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord>;
  recordPickupScheduled(params: {
    returnId: string;
    pickup: Omit<ReturnPickupRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord>;
  updatePickupStatus(params: {
    returnId: string;
    pickupStatus: ReturnPickupRecord['status'];
    nextReturnStatus?: ReturnStatus;
    event?: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord>;
  recordInspectionAtomic(params: {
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
  }): Promise<ReturnRequestRecord>;
  markRestockedOnceAtomic(params: {
    returnId: string;
    restockedAtIst: string;
    event: ReturnTimelineEvent;
  }): Promise<{ alreadyRestocked: boolean; record: ReturnRequestRecord }>;
  recordRefundAtomic(params: {
    returnId: string;
    nextReturnStatus: 'Refund Pending' | 'Refunded' | 'Inspection Passed';
    refund: Omit<ReturnRefundRecord, 'id' | 'returnId'>;
    event: ReturnTimelineEvent;
  }): Promise<ReturnRequestRecord>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase returns & post-order integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredReturnRepository(): ReturnRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    createReturnWithQuantityLockAtomic: fail,
    findById: fail,
    findByIdForCustomer: fail,
    listByCustomerId: fail,
    listByOrderId: fail,
    findByPickupAwb: fail,
    findByRefundId: fail,
    listAdminReturns: fail,
    updateStatusAndAppendEvent: fail,
    recordPickupScheduled: fail,
    updatePickupStatus: fail,
    recordInspectionAtomic: fail,
    markRestockedOnceAtomic: fail,
    recordRefundAtomic: fail,
  };
}
