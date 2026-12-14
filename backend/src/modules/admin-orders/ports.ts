import { ServiceUnavailableError } from '../../utils/errors.js';
import type { OrderRecord, OrderTrackingStageDto } from '../orders/types.js';
import type {
  AdminOrderFilter,
  AdminOrderRefundRecord,
  AdminShipmentDeliveryStatus,
  AdminShipmentDispatchStatus,
  AdminShipmentRecord,
  CourierWebhookEventDedupeInput,
} from './types.js';

export interface ProcessShiprocketForwardWebhookAtomicInput {
  awbCode: string;
  event: 'in_transit' | 'out_for_delivery' | 'delivered' | 'rto';
  location?: string;
  eventTimestamp: string;
  eventKey: string;
  payloadHash: string;
  trackingEvent: OrderTrackingStageDto;
}

export interface ProcessShiprocketForwardWebhookAtomicResult {
  processed: boolean;
  reason?: 'stale_or_duplicate' | 'delivery_otp_pending';
  shipment: AdminShipmentRecord;
  order: OrderRecord;
}

export interface AdminOrdersRepositoryPort {
  isConfigured(): boolean;
  listOrders(filter: AdminOrderFilter): Promise<{
    items: OrderRecord[];
    total: number;
  }>;
  findOrderById(idOrNumber: string): Promise<OrderRecord | null>;
  updateOrderTrackingAndDelivery(params: {
    orderId: string;
    trackingNumber: string | null;
    courierName: string | null;
    deliveryOtpVerifiedAt?: string | null;
    deliveryCompleted?: boolean;
  }): Promise<OrderRecord>;

  listShipments(filter: {
    orderId?: string;
    deliveryStatus?: AdminShipmentDeliveryStatus;
    page: number;
    limit: number;
  }): Promise<{ items: AdminShipmentRecord[]; total: number }>;
  findShipmentByOrderId(orderId: string): Promise<AdminShipmentRecord | null>;
  findShipmentByAwb(awbCode: string): Promise<AdminShipmentRecord | null>;
  createShipmentRecord(input: {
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
  }): Promise<AdminShipmentRecord>;
  updateShipmentStatus(params: {
    shipmentId: string;
    dispatchStatus?: AdminShipmentDispatchStatus;
    deliveryStatus: AdminShipmentDeliveryStatus;
    verifiedDeliveryAt?: string | null;
  }): Promise<AdminShipmentRecord>;

  findRefundByOrderId(orderId: string): Promise<AdminOrderRefundRecord | null>;
  findRefundByCfPaymentId?(cfPaymentId: string): Promise<AdminOrderRefundRecord | null>;
  listRefundsByOrderId?(orderId: string): Promise<AdminOrderRefundRecord[]>;
  createRefundRecord(input: {
    orderId: string;
    orderNumber: string;
    gatewayOrderRef: string;
    refundId: string;
    cfRefundId: string | null;
    cfPaymentId?: string | null;
    outboxDedupKey?: string | null;
    amountPaise: number;
    status: 'pending' | 'completed' | 'failed';
    reason: string;
    initiatedByAdminId: string;
  }): Promise<AdminOrderRefundRecord>;
  recordCourierWebhookEventIfNew?(
    input: CourierWebhookEventDedupeInput
  ): Promise<{ inserted: boolean }>;
  processShiprocketForwardWebhookAtomic?(
    input: ProcessShiprocketForwardWebhookAtomicInput
  ): Promise<ProcessShiprocketForwardWebhookAtomicResult>;
}

function unconfiguredAdminOrdersError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin orders & fulfilment integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminOrdersRepository(): AdminOrdersRepositoryPort {
  const fail = async () => {
    throw unconfiguredAdminOrdersError();
  };
  return {
    isConfigured: () => false,
    listOrders: fail,
    findOrderById: fail,
    updateOrderTrackingAndDelivery: fail,
    listShipments: fail,
    findShipmentByOrderId: fail,
    findShipmentByAwb: fail,
    createShipmentRecord: fail,
    updateShipmentStatus: fail,
    findRefundByOrderId: fail,
    findRefundByCfPaymentId: fail,
    listRefundsByOrderId: fail,
    createRefundRecord: fail,
    recordCourierWebhookEventIfNew: fail,
    processShiprocketForwardWebhookAtomic: fail,
  };
}
