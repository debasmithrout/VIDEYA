import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { AdminPreOrdersRepositoryPort, ReservePreOrderInput } from './ports.js';
import type {
  PreOrderCampaignRecord,
  PreOrderCustomerRecord,
  PreOrderStatus,
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin pre-orders integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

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
    this.ensureClient();
    throw dbUnavailable();
  }

  async findCampaignById(_id: string): Promise<PreOrderCampaignRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createCampaign(
    _input: Omit<
      PreOrderCampaignRecord,
      'id' | 'reservedQty' | 'fulfilledQty' | 'pendingQty' | 'createdAt' | 'updatedAt'
    >
  ): Promise<PreOrderCampaignRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateCampaign(
    _id: string,
    _patch: Partial<
      Omit<PreOrderCampaignRecord, 'id' | 'reservedQty' | 'createdAt' | 'updatedAt'> & {
        status: PreOrderStatus;
      }
    >
  ): Promise<PreOrderCampaignRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listCustomersByCampaignId(_preOrderId: string): Promise<PreOrderCustomerRecord[]> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async reservePreOrderAtomic(_input: ReservePreOrderInput): Promise<{
    campaign: PreOrderCampaignRecord;
    reservation: PreOrderCustomerRecord;
  }> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
