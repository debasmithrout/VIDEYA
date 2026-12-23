import type { InternalOrderStatus, OrderPaymentStatus, OrderRecord } from '../orders/types.js';
import type { ResolvedIstDateRange } from '../../utils/ist.js';

export type AdminShipmentDispatchStatus =
  | 'pending_pickup'
  | 'manifested'
  | 'dispatched'
  | 'cancelled';

export type AdminShipmentDeliveryStatus =
  | 'not_shipped'
  | 'in_transit'
  | 'out_for_delivery'
  | 'delivered'
  | 'rto';

export interface AdminShipmentRecord {
  id: string;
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
  verifiedDeliveryAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderRefundRecord {
  id: string;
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
  createdAt: string;
}

export interface CourierWebhookEventDedupeInput {
  provider: 'shiprocket';
  eventKey: string;
  awbCode: string;
  eventType: string;
  payloadHash: string;
}

export interface AdminOrderFilter {
  status?: InternalOrderStatus;
  paymentStatus?: OrderPaymentStatus;
  search?: string;
  dateRange?: ResolvedIstDateRange;
  page: number;
  limit: number;
}

export interface AdminOrderSummaryDto {
  id: string;
  orderNumber: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  destinationCity: string;
  destinationState: string;
  orderStatus: InternalOrderStatus;
  paymentStatus: OrderPaymentStatus;
  paymentMethod: string;
  paymentProvider: 'Cashfree' | 'COD';
  refundEligible: boolean;
  totalAmountInr: number;
  discountAppliedInr: number;
  itemCount: number;
  trackingNumber: string | null;
  courierName: string | null;
  deliveryOtpStatus: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminOrderDetailDto extends AdminOrderSummaryDto {
  shippingAddress: OrderRecord['shippingAddress'];
  billing: OrderRecord['billing'];
  items: OrderRecord['items'];
  timeline: OrderRecord['timeline'];
  reservationStatus: OrderRecord['reservationStatus'];
  shipment: AdminShipmentRecord | null;
  refund: AdminOrderRefundRecord | null;
}
