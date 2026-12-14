import type { CartItem } from '@/context/StorefrontContext';
import type { CustomerAddress } from '@/types/account';

export type CheckoutStepNumber = 1 | 2 | 3 | 4 | 5 | 6;

export type CartItemAvailability =
  | 'in_stock'
  | 'low_stock'
  | 'out_of_stock'
  | 'insufficient_stock'
  | 'unverified';

export interface ValidatedCartLine {
  item: CartItem;
  mrpUnitInr: number;
  sellingUnitInr: number;
  unitDiscountInr: number;
  lineTotalInr: number;
  availableQty: number | null;
  availabilityStatus: CartItemAvailability;
  hsnCode?: string | null;
}

export type GstTaxMode = 'intra_state_cgst_sgst' | 'inter_state_igst' | 'unavailable';

export interface CheckoutBillingQuote {
  quoteId: string;
  currency: 'INR';
  taxMode: GstTaxMode;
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

export interface CouponValidationResult {
  code: string;
  valid: boolean;
  discountInr: number;
  message: string;
}

export type PaymentMethodId = 'cashfree_online' | 'cod';

export interface PaymentMethodConfig {
  id: PaymentMethodId;
  label: string;
  description: string;
  enabled: boolean;
  unavailableReason?: string;
}

export type CheckoutSubmissionState =
  | 'idle'
  | 'submitting'
  | 'order_created_pending_confirm'
  | 'payment_pending'
  | 'payment_successful'
  | 'payment_failed'
  | 'order_creation_failed';

export interface InvoiceLinePreview {
  title: string;
  skuHint: string;
  hsnCode: string | null;
  size: string;
  quantity: number;
  unitPriceInr: number;
  discountInr: number;
  lineTotalInr: number;
}

export interface InvoicePreviewData {
  invoiceMode: 'PRE_ISSUANCE_PREVIEW' | 'BACKEND_ISSUED';
  invoiceNumber: string | null;
  orderId: string | null;
  orderNumber: string | null;
  issuedAt: string | null;
  legalNote: string;
  customerName: string;
  customerEmail: string;
  customerMobile: string;
  billingAddress: CustomerAddress | null;
  shippingAddress: CustomerAddress | null;
  lines: InvoiceLinePreview[];
  quote: CheckoutBillingQuote;
  paymentMethodLabel: string;
  paymentStatusLabel: string;
}

export interface CheckoutOrderSubmissionPayload {
  idempotencyKey: string;
  quoteId: string;
  addressId: string;
  couponCode: string | null;
  paymentMethod: PaymentMethodId;
  acceptedTerms: boolean;
  items: Array<{
    productId: string;
    size: string;
    colorName: string;
    quantity: number;
  }>;
}

export interface CheckoutOrderSubmissionResponse {
  orderId: string;
  orderNumber: string;
  submissionState: Exclude<CheckoutSubmissionState, 'idle' | 'submitting'>;
  paymentSessionId?: string | null;
  paymentGatewayUrl?: string | null;
  message: string;
  invoiceNumber?: string | null;
}
