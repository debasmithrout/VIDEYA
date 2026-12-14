import type { GarmentSilhouette, GarmentSize, GarmentTone } from '../catalog/types.js';
import type { CustomerAddressDto } from '../customer-addresses/types.js';
import type { GstTaxMode } from '../gst/types.js';

export type InternalOrderStatus =
  | 'payment_pending'
  | 'confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'failed'
  | 'returned'
  | 'refunded';

export type CustomerOrderStatus =
  | 'placed'
  | 'payment_confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export type OrderPaymentStatus =
  | 'pending'
  | 'paid'
  | 'failed'
  | 'refunded'
  | 'refund_required';

export type PaymentMethodId = 'cashfree_online' | 'cod';

export type InventoryReservationStatus = 'reserved' | 'committed' | 'released';

export type DeliveryOtpStatus =
  | 'verification_pending'
  | 'otp_verified'
  | 'delivery_completed'
  | 'unavailable';

export type OrderTrackingStageKey =
  | 'order_placed'
  | 'payment_confirmed'
  | 'processing'
  | 'packed'
  | 'shipped'
  | 'out_for_delivery'
  | 'delivered';

export interface OrderTrackingStageDto {
  key: OrderTrackingStageKey;
  label: string;
  status: 'completed' | 'current' | 'upcoming';
  timestamp: string | null;
  description: string;
  locationOrHub?: string | null;
}

export interface OrderItemSnapshotRecord {
  id: string;
  orderId: string;
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  subtitle: string;
  sku: string;
  hsnCode: string;
  size: GarmentSize;
  colorName: string;
  quantity: number;
  unitMrpPaise: number;
  unitSellingPaise: number;
  unitDiscountPaise: number;
  couponDiscountAllocatedPaise: number;
  netLineAmountPaise: number;
  gstRatePercent: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalTaxPaise: number;
  lineTotalWithTaxPaise: number;
  publicId: string;
  tone?: GarmentTone;
  silhouette?: GarmentSilhouette;
}

export interface OrderBillingSnapshot {
  currency: 'INR';
  productSubtotalPaise: number;
  productDiscountPaise: number;
  couponCode: string | null;
  couponDiscountPaise: number;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  otherFeePaise: number;
  taxableAmountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  roundingAdjustmentInr: number;
  taxInclusive: boolean;
  taxMode: GstTaxMode;
  sellerState: string;
  sellerGstin: string;
  supplyState: string;
  finalPayablePaise: number;
  finalPayableInr: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  gatewayOrderRef: string;
  customerId: string;
  orderStatus: InternalOrderStatus;
  paymentStatus: OrderPaymentStatus;
  paymentMethod: PaymentMethodId;
  estimatedDeliveryText: string;
  trackingNumber: string | null;
  courierName: string | null;
  deliveryOtpStatus: DeliveryOtpStatus;
  deliveryOtpVerifiedAt: string | null;
  invoiceNumber: string | null;
  invoiceIssuedAt: string | null;
  invoiceAvailable: boolean;
  expiresAt: string;
  shippingAddress: CustomerAddressDto;
  billing: OrderBillingSnapshot;
  items: OrderItemSnapshotRecord[];
  timeline: OrderTrackingStageDto[];
  reservationStatus: InventoryReservationStatus;
  createdAt: string;
  updatedAt: string;
}

export interface OrderLineItemDto {
  id: string;
  productId: string;
  slug: string;
  title: string;
  subtitle: string;
  sku: string;
  hsnCode?: string;
  size: GarmentSize;
  colorName: string;
  quantity: number;
  unitPriceInr: number;
  discountInr: number;
  lineTotalInr: number;
  publicId: string;
  tone?: GarmentTone;
  silhouette?: GarmentSilhouette;
  eligibleForReview: boolean;
  existingReviewId?: string | null;
}

export interface OrderBillingBreakdownDto {
  productSubtotalInr: number;
  productDiscountInr: number;
  couponCode?: string | null;
  couponDiscountInr: number;
  deliveryFeeInr: number;
  packagingFeeInr: number;
  otherFeeInr: number;
  taxableAmountInr: number;
  cgstInr: number;
  sgstInr: number;
  igstInr: number;
  taxInclusive: boolean;
  finalPayableInr: number;
  invoiceNumber?: string | null;
  invoiceAvailable: boolean;
}

export interface CustomerOrderDto {
  id: string;
  orderNumber: string;
  orderDate: string;
  orderStatus: CustomerOrderStatus;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded';
  paymentMethod: string;
  estimatedDeliveryText: string;
  trackingNumber?: string | null;
  courierName?: string | null;
  deliveryOtpStatus: DeliveryOtpStatus;
  deliveryOtpVerifiedAt?: string | null;
  shippingAddress: CustomerAddressDto;
  billing: OrderBillingBreakdownDto;
  items: OrderLineItemDto[];
  timeline: OrderTrackingStageDto[];
}

export interface OrderInvoiceSummaryDto {
  invoiceNumber: string;
  orderId: string;
  orderNumber: string;
  issuedAt: string;
  sellerState: string;
  sellerGstin: string;
  supplyState: string;
  taxMode: GstTaxMode;
  customerId: string;
  shippingAddress: CustomerAddressDto;
  billing: OrderBillingBreakdownDto;
  lines: Array<{
    title: string;
    sku: string;
    hsnCode: string;
    size: GarmentSize;
    quantity: number;
    unitSellingInr: number;
    gstRatePercent: number;
    taxableAmountInr: number;
    cgstInr: number;
    sgstInr: number;
    igstInr: number;
    lineTotalInr: number;
  }>;
}

export interface IdempotencyRecord {
  id: string;
  customerId: string;
  idempotencyKey: string;
  requestHash: string;
  status: 'in_progress' | 'completed' | 'failed';
  orderId: string | null;
  responsePayload: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}
