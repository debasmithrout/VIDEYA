import type { CartItem } from '@/context/StorefrontContext';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import {
  buildDevPreviewQuote,
  DEV_PAYMENT_METHODS_FIXTURE,
  type DevQuoteScenario,
  validateDevPreviewCoupon,
} from '@/data/checkoutDevFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type {
  CheckoutBillingQuote,
  CheckoutOrderSubmissionPayload,
  CheckoutOrderSubmissionResponse,
  CouponValidationResult,
  PaymentMethodConfig,
  ValidatedCartLine,
} from '@/types/checkout';

/**
 * Validates cart lines against backend inventory when deployed.
 * In local dev preview (or fallback catalog view), compares against canonical catalog fixture stock without fabricating availability.
 */
export async function validateCheckoutCart(
  cart: CartItem[],
  options: { isDevPreview: boolean; isAuthenticated?: boolean }
): Promise<{ lines: ValidatedCartLine[]; source: 'api' | 'dev_fixture' | 'unverified' }> {
  if (cart.length === 0) {
    return { lines: [], source: 'api' };
  }

  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    const lines: ValidatedCartLine[] = cart.map((item) => {
      const product = PRODUCT_FIXTURES.find((p) => p.id === item.productId);
      const targetColor = item.colorName.trim().toLowerCase();
      const variant =
        product?.variants.find(
          (v) => v.size === item.size && v.color_name.trim().toLowerCase() === targetColor
        ) ??
        (targetColor === 'default'
          ? product?.variants.find((v) => v.size === item.size)
          : undefined);

      const mrpUnitInr = Math.max(
        item.priceInr,
        product?.compare_at_price_inr ?? item.priceInr
      );
      const sellingUnitInr = variant?.price_override_inr ?? product?.price_inr ?? item.priceInr;
      const stockQty = variant?.stock_qty ?? null;

      let availabilityStatus: ValidatedCartLine['availabilityStatus'] = 'unverified';
      if (stockQty !== null) {
        if (stockQty <= 0) availabilityStatus = 'out_of_stock';
        else if (item.quantity > stockQty) availabilityStatus = 'insufficient_stock';
        else if (stockQty <= 3) availabilityStatus = 'low_stock';
        else availabilityStatus = 'in_stock';
      }

      return {
        item,
        mrpUnitInr,
        sellingUnitInr,
        unitDiscountInr: Math.max(0, mrpUnitInr - sellingUnitInr),
        lineTotalInr: sellingUnitInr * item.quantity,
        availableQty: stockQty,
        availabilityStatus,
        hsnCode: null,
      };
    });
    return { lines, source: 'dev_fixture' };
  }

  if (options.isAuthenticated === false) {
    const guestLines: ValidatedCartLine[] = cart.map((item) => ({
      item,
      mrpUnitInr: item.priceInr,
      sellingUnitInr: item.priceInr,
      unitDiscountInr: 0,
      lineTotalInr: item.priceInr * item.quantity,
      availableQty: null,
      availabilityStatus: 'unverified',
      hsnCode: null,
    }));
    return { lines: guestLines, source: 'unverified' };
  }

  try {
    const res = await apiClient.post<{ lines: ValidatedCartLine[] }>(
      '/checkout/cart/validate',
      {
        items: cart.map((c) => ({
          productId: c.productId,
          size: c.size,
          colorName: c.colorName,
          quantity: c.quantity,
        })),
      },
      { credentials: 'include', timeoutMs: 2500 }
    );
    return { lines: res.data.lines, source: 'api' };
  } catch (err) {
    if (
      err instanceof ApiClientError &&
      err.status !== 0 &&
      err.code !== 'NETWORK_UNREACHABLE' &&
      err.code !== 'REQUEST_TIMEOUT'
    ) {
      throw err;
    }

    const unverifiedLines: ValidatedCartLine[] = cart.map((item) => ({
      item,
      mrpUnitInr: item.priceInr,
      sellingUnitInr: item.priceInr,
      unitDiscountInr: 0,
      lineTotalInr: item.priceInr * item.quantity,
      availableQty: null,
      availabilityStatus: 'unverified',
      hsnCode: null,
    }));
    return { lines: unverifiedLines, source: 'unverified' };
  }
}

/**
 * Ensures CGST+SGST and IGST are never both active for the same quote.
 */
export function hasValidMutuallyExclusiveTaxSplit(quote: CheckoutBillingQuote): boolean {
  const hasIntra = (quote.cgstInr ?? 0) > 0 || (quote.sgstInr ?? 0) > 0;
  const hasInter = (quote.igstInr ?? 0) > 0;
  return !(hasIntra && hasInter);
}

/**
 * Requests authoritative billing, GST, and shipping quote from backend.
 * Never guesses tax percentages client-side. When backend is unavailable outside explicit DEV scenario preview,
 * returns an unavailable-tax state blocking misleading final totals.
 */
export async function fetchCheckoutBillingQuote(params: {
  lines: ValidatedCartLine[];
  addressId: string | null;
  couponCode: string | null;
  couponDiscountInr: number;
  isDevPreview: boolean;
  isAuthenticated?: boolean;
  devScenario: DevQuoteScenario;
}): Promise<{ quote: CheckoutBillingQuote; source: 'api' | 'dev_fixture' | 'unavailable' }> {
  const mrpTotal = params.lines.reduce((s, l) => s + l.mrpUnitInr * l.item.quantity, 0);
  const sellingTotal = params.lines.reduce((s, l) => s + l.lineTotalInr, 0);
  const productDiscountInr = Math.max(0, mrpTotal - sellingTotal);

  if (params.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    const devQuote = buildDevPreviewQuote(
      params.devScenario,
      sellingTotal,
      mrpTotal,
      params.couponCode,
      params.couponDiscountInr
    );
    return { quote: devQuote, source: 'dev_fixture' };
  }

  if (params.isAuthenticated === false) {
    return {
      source: 'unavailable',
      quote: {
        quoteId: '',
        currency: 'INR',
        taxMode: 'unavailable',
        shippingConfigurationAvailable: false,
        taxConfigurationAvailable: false,
        statusMessage:
          'Sign in to fetch authoritative VIDEYA GST & shipping calculation (/api/v1/checkout/quote). Frontend never guesses GST rates.',
        productMrpTotalInr: mrpTotal,
        productDiscountInr,
        couponCode: params.couponCode,
        couponDiscountInr: 0,
        subtotalAfterDiscountsInr: sellingTotal,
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
        deliveryMethodLabel: 'Sign In Required for Shipping Quote',
        estimatedDispatchText: 'Awaiting authentication & address selection',
      },
    };
  }

  try {
    const res = await apiClient.post<CheckoutBillingQuote>(
      '/checkout/quote',
      {
        addressId: params.addressId,
        couponCode: params.couponCode,
        items: params.lines.map((l) => ({
          productId: l.item.productId,
          size: l.item.size,
          colorName: l.item.colorName,
          quantity: l.item.quantity,
        })),
      },
      { credentials: 'include', timeoutMs: 3000 }
    );
    return { quote: res.data, source: 'api' };
  } catch {
    return {
      source: 'unavailable',
      quote: {
        quoteId: '',
        currency: 'INR',
        taxMode: 'unavailable',
        shippingConfigurationAvailable: false,
        taxConfigurationAvailable: false,
        statusMessage:
          'Authoritative shipping & GST calculation API (/api/v1/checkout/quote) is unavailable. Frontend never guesses GST rates or final payable totals.',
        productMrpTotalInr: mrpTotal,
        productDiscountInr,
        couponCode: params.couponCode,
        couponDiscountInr: 0,
        subtotalAfterDiscountsInr: sellingTotal,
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
        deliveryMethodLabel: 'Pending Backend Shipping Quote',
        estimatedDispatchText: 'Awaiting backend confirmation',
      },
    };
  }
}

export async function validateCheckoutCoupon(params: {
  code: string;
  subtotalInr: number;
  isDevPreview: boolean;
}): Promise<CouponValidationResult> {
  if (params.isDevPreview && (import.meta.env.DEV || __VIDEYA_PREVIEW_DEMO__)) {
    return validateDevPreviewCoupon(params.code, params.subtotalInr);
  }

  const res = await apiClient.post<CouponValidationResult>(
    '/checkout/coupons/validate',
    { code: params.code.trim().toUpperCase(), subtotalInr: params.subtotalInr },
    { credentials: 'include' }
  );
  return res.data;
}

export async function fetchAvailablePaymentMethods(options: {
  isDevPreview: boolean;
  isAuthenticated?: boolean;
}): Promise<{ methods: PaymentMethodConfig[]; available: boolean }> {
  if (options.isDevPreview && isCustomerQaFixtureModeEnabled()) {
    return { methods: DEV_PAYMENT_METHODS_FIXTURE, available: true };
  }

  if (options.isAuthenticated === false) {
    return {
      available: false,
      methods: [
        {
          id: 'cashfree_online',
          label: 'Online Payment (Cashfree)',
          description: 'Sign in at Step 2 to initialize server-verified Cashfree checkout.',
          enabled: false,
          unavailableReason: 'Sign in required before loading payment configuration.',
        },
        {
          id: 'cod',
          label: 'Cash on Delivery (COD)',
          description: 'Subject to courier PIN code serviceability & backend risk checks.',
          enabled: false,
          unavailableReason: 'Sign in required to check PIN serviceability.',
        },
      ],
    };
  }

  try {
    const res = await apiClient.get<PaymentMethodConfig[]>('/checkout/payment-methods', {
      credentials: 'include',
      timeoutMs: 2500,
    });
    return { methods: res.data, available: true };
  } catch {
    return {
      available: false,
      methods: [
        {
          id: 'cashfree_online',
          label: 'Online Payment (Cashfree)',
          description: 'UPI, Cards, NetBanking processed on server-verified Cashfree session.',
          enabled: false,
          unavailableReason: 'Backend payment configuration API offline.',
        },
        {
          id: 'cod',
          label: 'Cash on Delivery (COD)',
          description: 'Subject to courier PIN code serviceability & backend risk checks.',
          enabled: false,
          unavailableReason: 'Backend COD serviceability check unavailable.',
        },
      ],
    };
  }
}

export async function submitCheckoutOrder(
  payload: CheckoutOrderSubmissionPayload
): Promise<CheckoutOrderSubmissionResponse> {
  const res = await apiClient.post<CheckoutOrderSubmissionResponse>(
    '/checkout/orders',
    payload,
    {
      credentials: 'include',
      headers: {
        'Idempotency-Key': payload.idempotencyKey,
      },
      timeoutMs: 5000,
    }
  );
  return res.data;
}

export interface VerifyPaymentResponse {
  orderId: string;
  orderNumber: string;
  orderStatus: string;
  paymentStatus: 'paid' | 'pending' | 'failed' | 'refunded' | 'refund_required' | string;
  invoiceNumber: string | null;
  verified: boolean;
}

export async function verifyCheckoutPayment(orderId: string): Promise<VerifyPaymentResponse> {
  const res = await apiClient.post<VerifyPaymentResponse>(
    '/checkout/payments/verify',
    { orderId },
    { credentials: 'include', timeoutMs: 8000 }
  );
  return res.data;
}

export interface RetryOrderPaymentResponse {
  orderId: string;
  orderNumber: string;
  paymentSessionId: string;
  orderStatus: string;
}

export async function retryCustomerOrderPayment(
  orderId: string
): Promise<RetryOrderPaymentResponse> {
  const res = await apiClient.post<RetryOrderPaymentResponse>(
    `/customer/orders/${encodeURIComponent(orderId)}/retry-payment`,
    {},
    { credentials: 'include', timeoutMs: 8000 }
  );
  return res.data;
}

export function formatCheckoutApiError(error: unknown, endpoint: string): string {
  if (error instanceof ApiClientError) {
    if (error.status === 0 || error.code === 'NETWORK_UNREACHABLE' || error.code === 'REQUEST_TIMEOUT') {
      return `Checkout API unreachable (${endpoint}). Real orders and Cashfree payments require backend confirmation.`;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Checkout request failed.';
}
