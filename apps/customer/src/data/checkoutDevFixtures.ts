import type {
  CheckoutBillingQuote,
  CheckoutOrderSubmissionResponse,
  CouponValidationResult,
  PaymentMethodConfig,
} from '@/types/checkout';

export type DevQuoteScenario =
  | 'intra_state_cgst_sgst'
  | 'inter_state_igst'
  | 'unavailable';

/**
 * Isolated development-only sample quote builder for testing UI states.
 * Never used in production or mistaken for server-validated GST calculation.
 */
export function buildDevPreviewQuote(
  scenario: DevQuoteScenario,
  cartSellingSubtotalInr: number,
  cartMrpTotalInr: number,
  couponCode: string | null,
  couponDiscountInr: number
): CheckoutBillingQuote {
  const productDiscountInr = Math.max(0, cartMrpTotalInr - cartSellingSubtotalInr);
  const subtotalAfterDiscountsInr = Math.max(0, cartSellingSubtotalInr - couponDiscountInr);

  if (scenario === 'unavailable') {
    return {
      quoteId: 'dev-quote-unavailable',
      currency: 'INR',
      taxMode: 'unavailable',
      shippingConfigurationAvailable: false,
      taxConfigurationAvailable: false,
      statusMessage:
        'DEV SIMULATION: Tax & shipping configuration endpoint returned unavailable — UI blocks misleading payable totals.',
      productMrpTotalInr: cartMrpTotalInr,
      productDiscountInr,
      couponCode,
      couponDiscountInr,
      subtotalAfterDiscountsInr,
      deliveryFeeInr: null,
      packagingFeeInr: null,
      otherChargesInr: null,
      taxableAmountInr: null,
      cgstInr: null,
      sgstInr: null,
      igstInr: null,
      roundingAdjustmentInr: 0,
      finalPayableInr: null,
      taxInclusive: true,
      deliveryMethodLabel: 'Pending Backend Shipping Rule',
      estimatedDispatchText: 'Awaiting backend SLA calculation',
    };
  }

  // Sample fixture values demonstrating backend response shape only
  const deliveryFeeInr = subtotalAfterDiscountsInr >= 9999 ? 0 : 149;
  const packagingFeeInr = 49;
  const otherChargesInr = 0;
  const grossPayable = subtotalAfterDiscountsInr + deliveryFeeInr + packagingFeeInr + otherChargesInr;

  // Back-calculated illustrative sample split (NOT a hardcoded universal tax rule)
  const sampleTaxable = Math.round(grossPayable / 1.12);
  const sampleTotalGst = Math.max(0, grossPayable - sampleTaxable);
  const halfGst = Math.floor(sampleTotalGst / 2);

  return {
    quoteId: `dev-quote-${scenario}`,
    currency: 'INR',
    taxMode: scenario === 'inter_state_igst' ? 'inter_state_igst' : 'intra_state_cgst_sgst',
    shippingConfigurationAvailable: true,
    taxConfigurationAvailable: true,
    statusMessage:
      scenario === 'inter_state_igst'
        ? 'DEV PREVIEW QUOTE (Inter-State Supply Shape: IGST applied, CGST/SGST zero).'
        : 'DEV PREVIEW QUOTE (Intra-State Supply Shape: CGST + SGST split, IGST zero).',
    productMrpTotalInr: cartMrpTotalInr,
    productDiscountInr,
    couponCode,
    couponDiscountInr,
    subtotalAfterDiscountsInr,
    deliveryFeeInr,
    packagingFeeInr,
    otherChargesInr,
    taxableAmountInr: sampleTaxable,
    cgstInr: scenario === 'inter_state_igst' ? null : halfGst,
    sgstInr: scenario === 'inter_state_igst' ? null : sampleTotalGst - halfGst,
    igstInr: scenario === 'inter_state_igst' ? sampleTotalGst : null,
    roundingAdjustmentInr: 0,
    finalPayableInr: grossPayable,
    taxInclusive: true,
    deliveryMethodLabel: 'Shiprocket Express Courier (24H Dispatch)',
    estimatedDispatchText: 'Scheduled dispatch within 24 hours (IST)',
  };
}

export function validateDevPreviewCoupon(
  rawCode: string,
  subtotalInr: number
): CouponValidationResult {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    return { code: '', valid: false, discountInr: 0, message: 'Enter a promo or coupon code.' };
  }
  if (code === 'ATELIER10') {
    const discountInr = Math.min(2000, Math.round(subtotalInr * 0.1));
    return {
      code,
      valid: true,
      discountInr,
      message: 'DEV PREVIEW COUPON: Applied 10% sample discount (up to ₹2,000).',
    };
  }
  return {
    code,
    valid: false,
    discountInr: 0,
    message: `Promo code "${code}" is invalid or ineligible in dev preview.`,
  };
}

export const DEV_PAYMENT_METHODS_FIXTURE: PaymentMethodConfig[] = [
  {
    id: 'cashfree_online',
    label: 'Online Payment (UPI / Cards / NetBanking via Cashfree)',
    description:
      'Redirects securely via Cashfree server session. Card numbers and UPI PINs never touch VIDEYA frontend storage.',
    enabled: true,
  },
  {
    id: 'cod',
    label: 'Cash on Delivery (COD)',
    description:
      'Collectible at doorstep upon Delivery PIN/OTP verification where serviceable.',
    enabled: true,
  },
];

export const DEV_SUBMISSION_RESULT_PRESETS: Record<
  'order_created_pending_confirm' | 'payment_pending' | 'payment_successful' | 'payment_failed' | 'order_creation_failed',
  CheckoutOrderSubmissionResponse
> = {
  order_created_pending_confirm: {
    orderId: 'ord-vdy-2604',
    orderNumber: 'VDY-2026-2604',
    submissionState: 'order_created_pending_confirm',
    message:
      'DEV RESULT SIMULATION: Order record queued on backend; awaiting payment/inventory confirmation webhook.',
    invoiceNumber: null,
  },
  payment_pending: {
    orderId: 'ord-vdy-2604',
    orderNumber: 'VDY-2026-2604',
    submissionState: 'payment_pending',
    message:
      'DEV RESULT SIMULATION: Cashfree payment intent opened and awaiting asynchronous bank/UPI confirmation.',
    invoiceNumber: null,
  },
  payment_successful: {
    orderId: 'ord-vdy-2601',
    orderNumber: 'VDY-2026-2601',
    submissionState: 'payment_successful',
    message:
      'DEV RESULT SIMULATION: Backend verified Cashfree webhook signature and confirmed order placement.',
    invoiceNumber: 'INV-VDY-2601',
  },
  payment_failed: {
    orderId: 'ord-vdy-2604',
    orderNumber: 'VDY-2026-2604',
    submissionState: 'payment_failed',
    message:
      'DEV RESULT SIMULATION: Cashfree reported payment authorization declined or expired. No order paid.',
    invoiceNumber: null,
  },
  order_creation_failed: {
    orderId: '',
    orderNumber: '',
    submissionState: 'order_creation_failed',
    message:
      'DEV RESULT SIMULATION: Backend rejected order creation due to variant stock change or validation mismatch.',
    invoiceNumber: null,
  },
};
