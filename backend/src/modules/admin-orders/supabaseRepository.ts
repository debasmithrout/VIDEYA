import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type { OrderRecord } from '../orders/types.js';
import type { AdminOrdersRepositoryPort } from './ports.js';
import type {
  AdminOrderFilter,
  AdminOrderRefundRecord,
  AdminShipmentDeliveryStatus,
  AdminShipmentDispatchStatus,
  AdminShipmentRecord,
} from './types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin orders & fulfilment integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export class SupabaseAdminOrdersRepository implements AdminOrdersRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private ensureClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listOrders(_filter: AdminOrderFilter): Promise<{ items: OrderRecord[]; total: number }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findOrderById(_idOrNumber: string): Promise<OrderRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateOrderTrackingAndDelivery(_params: {
    orderId: string;
    trackingNumber: string | null;
    courierName: string | null;
    deliveryOtpVerifiedAt?: string | null;
    deliveryCompleted?: boolean;
  }): Promise<OrderRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async listShipments(_filter: {
    orderId?: string;
    deliveryStatus?: AdminShipmentDeliveryStatus;
    page: number;
    limit: number;
  }): Promise<{ items: AdminShipmentRecord[]; total: number }> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findShipmentByOrderId(_orderId: string): Promise<AdminShipmentRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findShipmentByAwb(_awbCode: string): Promise<AdminShipmentRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createShipmentRecord(_input: {
    orderId: string;
    orderNumber: string;
    provider: 'shiprocket';
    providerShipmentId: string;
    courierName: string;
    awbCode: string;
    trackingNumber: string;
    trackingUrl: string;
    dispatchStatus: AdminShipmentDispatchStatus;
    deliveryStatus: AdminShipmentDeliveryStatus;
  }): Promise<AdminShipmentRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async updateShipmentStatus(_params: {
    shipmentId: string;
    dispatchStatus?: AdminShipmentDispatchStatus;
    deliveryStatus: AdminShipmentDeliveryStatus;
    verifiedDeliveryAt?: string | null;
  }): Promise<AdminShipmentRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async findRefundByOrderId(_orderId: string): Promise<AdminOrderRefundRecord | null> {
    this.ensureClient();
    throw dbUnavailable();
  }

  async createRefundRecord(_input: {
    orderId: string;
    orderNumber: string;
    gatewayOrderRef: string;
    refundId: string;
    cfRefundId: string | null;
    amountPaise: number;
    status: 'pending' | 'completed' | 'failed';
    reason: string;
    initiatedByAdminId: string;
  }): Promise<AdminOrderRefundRecord> {
    this.ensureClient();
    throw dbUnavailable();
  }
}
