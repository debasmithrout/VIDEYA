import type { GarmentSilhouette, GarmentSize, GarmentTone } from '../catalog/types.js';
import type { GstTaxMode } from '../gst/types.js';
import type { PaymentMethodId } from '../orders/types.js';

export type CheckoutCartAvailability =
  | 'in_stock'
  | 'low_stock'
  | 'out_of_stock'
  | 'insufficient_stock'
  | 'unverified';

export interface ValidatedCartItemPayload {
  productId: string;
  slug: string;
  title: string;
  subtitle: string;
  size: GarmentSize;
  colorName: string;
  priceInr: number;
  quantity: number;
  publicId: string;
  tone?: GarmentTone;
  silhouette?: GarmentSilhouette;
}

export interface ValidatedCartLineDto {
  item: ValidatedCartItemPayload;
  mrpUnitInr: number;
  sellingUnitInr: number;
  unitDiscountInr: number;
  lineTotalInr: number;
  availableQty: number | null;
  availabilityStatus: CheckoutCartAvailability;
  hsnCode?: string | null;
}

export interface CouponRecord {
  id: string;
  code: string;
  discountType: 'percent' | 'fixed_inr';
  discountValue: number;
  maxDiscountInr: number | null;
  minOrderSubtotalInr: number;
  active: boolean;
  startsAt: string | null;
  expiresAt: string | null;
  maxGlobalUses: number | null;
  currentGlobalUses: number;
  maxUsesPerCustomer: number;
}

export interface CouponValidationResultDto {
  code: string;
  valid: boolean;
  discountInr: number;
  message: string;
}

export interface CheckoutBillingQuoteDto {
  quoteId: string;
  currency: 'INR';
  taxMode: GstTaxMode | 'unavailable';
  shippingConfigurationAvailable: boolean;
  taxConfigurationAvailable: boolean;
  statusMessage?: string | null;
  productMrpTotalInr: number;
  productDiscountInr: number;
  couponCode: string | null;
  couponDiscountInr: number;
  subtotalAfterDiscountsInr: number;
  deliveryFeeInr: number | null;
  packagingFeeInr: number | null;
  otherChargesInr: number | null;
  taxableAmountInr: number | null;
  cgstInr: number | null;
  sgstInr: number | null;
  igstInr: number | null;
  roundingAdjustmentInr: number;
  finalPayableInr: number | null;
  taxInclusive: boolean;
  deliveryMethodLabel: string;
  estimatedDispatchText: string;
}

export interface PaymentMethodConfigDto {
  id: PaymentMethodId;
  label: string;
  description: string;
  enabled: boolean;
  unavailableReason?: string;
}

export type CheckoutSubmissionState =
  | 'order_created_pending_confirm'
  | 'payment_pending'
  | 'payment_successful'
  | 'payment_failed'
  | 'order_creation_failed';

export interface CheckoutOrderSubmissionResponseDto {
  orderId: string;
  orderNumber: string;
  submissionState: CheckoutSubmissionState;
  paymentSessionId?: string | null;
  paymentGatewayUrl?: string | null;
  message: string;
  invoiceNumber?: string | null;
}
