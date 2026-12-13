import { ServiceUnavailableError } from '../../utils/errors.js';
import type { GarmentSize } from '../catalog/types.js';
import type {
  PreOrderCampaignRecord,
  PreOrderCustomerRecord,
  PreOrderStatus,
} from './types.js';

export interface ReservePreOrderInput {
  preOrderId: string;
  orderNumber: string;
  customerName: string;
  customerEmail: string;
  size: GarmentSize;
  quantity: number;
  reservedAtIst: string;
  idempotencyKey?: string;
}

export interface AdminPreOrdersRepositoryPort {
  isConfigured(): boolean;
  listCampaigns(): Promise<PreOrderCampaignRecord[]>;
  findCampaignById(id: string): Promise<PreOrderCampaignRecord | null>;
  createCampaign(
    input: Omit<
      PreOrderCampaignRecord,
      'id' | 'reservedQty' | 'fulfilledQty' | 'pendingQty' | 'createdAt' | 'updatedAt'
    >
  ): Promise<PreOrderCampaignRecord>;
  updateCampaign(
    id: string,
    patch: Partial<
      Omit<PreOrderCampaignRecord, 'id' | 'reservedQty' | 'createdAt' | 'updatedAt'> & {
        status: PreOrderStatus;
      }
    >
  ): Promise<PreOrderCampaignRecord | null>;
  listCustomersByCampaignId(preOrderId: string): Promise<PreOrderCustomerRecord[]>;
  /**
   * Executes atomically inside PostgreSQL (row lock on pre_order_campaigns).
   * Strictly isolated from regular `product_variants.stock_qty`.
   */
  reservePreOrderAtomic(input: ReservePreOrderInput): Promise<{
    campaign: PreOrderCampaignRecord;
    reservation: PreOrderCustomerRecord;
  }>;
}

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin pre-orders integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminPreOrdersRepository(): AdminPreOrdersRepositoryPort {
  const fail = async () => {
    throw dbUnavailable();
  };
  return {
    isConfigured: () => false,
    listCampaigns: fail,
    findCampaignById: fail,
    createCampaign: fail,
    updateCampaign: fail,
    listCustomersByCampaignId: fail,
    reservePreOrderAtomic: fail,
  };
}
