import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import { ApiClientError, apiClient } from '@/lib/apiClient';

export interface PincodeServiceabilityResult {
  pincode: string;
  available: boolean;
  serviceable: boolean;
  codEligible: boolean;
  maxCodPayableInr: number | null;
  estimatedDeliveryDaysMin: number | null;
  estimatedDeliveryDaysMax: number | null;
  estimatedDispatchText: string;
  deliveryFeeInr: number | null;
  courierName: string | null;
  reasonCode:
    | 'INVALID_PINCODE'
    | 'OK'
    | 'NOT_SERVICEABLE'
    | 'SHIPPING_CONFIGURATION_UNAVAILABLE'
    | 'NETWORK_UNREACHABLE';
  message: string;
}

const INDIA_PINCODE_RE = /^[1-9][0-9]{5}$/;

export function isValidIndianPincode(pincode: string): boolean {
  return INDIA_PINCODE_RE.test(pincode.trim());
}

export interface QuoteDeliveryContext {
  isAuthenticated?: boolean;
  addressId?: string | null;
  item?: {
    productId: string;
    size: string;
    colorName: string;
    quantity: number;
  };
}

/**
 * Queries v1.0 delivery, shipping charge & COD verification via POST /api/v1/checkout/quote
 * when an authenticated address + item context is supplied.
 * Without a dedicated /shipping/serviceability endpoint in v1.0, validates Indian PIN format
 * and directs customers to Checkout quote calculation without fabricating serviceability.
 */
export async function checkPincodeServiceability(
  pincode: string,
  orderAmountInr?: number,
  quoteContext?: QuoteDeliveryContext
): Promise<PincodeServiceabilityResult> {
  const cleanPin = pincode.trim();
  if (!isValidIndianPincode(cleanPin)) {
    return {
      pincode: cleanPin,
      available: false,
      serviceable: false,
      codEligible: false,
      maxCodPayableInr: null,
      estimatedDeliveryDaysMin: null,
      estimatedDeliveryDaysMax: null,
      estimatedDispatchText: '',
      deliveryFeeInr: null,
      courierName: null,
      reasonCode: 'INVALID_PINCODE',
      message: 'Enter a valid 6-digit Indian pincode (e.g. 400001).',
    };
  }

  if (!V1_CUSTOMER_SCOPE.enableStandalonePincodeServiceability) {
    if (quoteContext?.isAuthenticated && quoteContext.addressId && quoteContext.item) {
      try {
        const quoteRes = await apiClient.post<{
          shippingConfigurationAvailable: boolean;
          statusMessage?: string | null;
          deliveryFeeInr: number | null;
          deliveryMethodLabel: string;
          estimatedDispatchText: string;
        }>(
          '/checkout/quote',
          {
            addressId: quoteContext.addressId,
            couponCode: null,
            items: [quoteContext.item],
          },
          { credentials: 'include', timeoutMs: 3500 }
        );
        const q = quoteRes.data;
        return {
          pincode: cleanPin,
          available: Boolean(q.shippingConfigurationAvailable),
          serviceable: Boolean(q.shippingConfigurationAvailable),
          codEligible: false,
          maxCodPayableInr: null,
          estimatedDeliveryDaysMin: null,
          estimatedDeliveryDaysMax: null,
          estimatedDispatchText: q.estimatedDispatchText || q.deliveryMethodLabel,
          deliveryFeeInr: q.deliveryFeeInr,
          courierName: q.deliveryMethodLabel || null,
          reasonCode: q.shippingConfigurationAvailable
            ? 'OK'
            : 'SHIPPING_CONFIGURATION_UNAVAILABLE',
          message: q.shippingConfigurationAvailable
            ? `${q.deliveryMethodLabel} · ${q.estimatedDispatchText}`
            : q.statusMessage ||
              'Authoritative shipping & COD availability could not be verified at Checkout quote.',
        };
      } catch (err) {
        return {
          pincode: cleanPin,
          available: false,
          serviceable: false,
          codEligible: false,
          maxCodPayableInr: null,
          estimatedDeliveryDaysMin: null,
          estimatedDeliveryDaysMax: null,
          estimatedDispatchText: '',
          deliveryFeeInr: null,
          courierName: null,
          reasonCode: 'NETWORK_UNREACHABLE',
          message:
            err instanceof ApiClientError && err.message
              ? err.message
              : 'Checkout quote service unreachable. Select your saved address at Checkout to verify delivery.',
        };
      }
    }

    return {
      pincode: cleanPin,
      available: false,
      serviceable: false,
      codEligible: false,
      maxCodPayableInr: null,
      estimatedDeliveryDaysMin: null,
      estimatedDeliveryDaysMax: null,
      estimatedDispatchText: '',
      deliveryFeeInr: null,
      courierName: null,
      reasonCode: 'SHIPPING_CONFIGURATION_UNAVAILABLE',
      message: `Valid Indian PIN ${cleanPin}. Live shipping rate, courier dispatch, and COD eligibility are verified at Checkout (/api/v1/checkout/quote) with your delivery address.`,
    };
  }

  try {
    const response = await apiClient.get<{
      pincode?: string;
      serviceable: boolean;
      codEligible: boolean;
      maxCodPayableInr?: number | null;
      estimatedDeliveryDaysMin?: number | null;
      estimatedDeliveryDaysMax?: number | null;
      estimatedDispatchText?: string;
      deliveryFeeInr?: number | null;
      courierName?: string | null;
      unavailableReason?: string | null;
    }>('/shipping/serviceability', {
      params: {
        pincode: cleanPin,
        orderAmountInr,
      },
      timeoutMs: 3500,
    });

    const d = response.data;
    return {
      pincode: d.pincode ?? cleanPin,
      available: true,
      serviceable: Boolean(d.serviceable),
      codEligible: Boolean(d.codEligible),
      maxCodPayableInr: d.maxCodPayableInr ?? null,
      estimatedDeliveryDaysMin: d.estimatedDeliveryDaysMin ?? null,
      estimatedDeliveryDaysMax: d.estimatedDeliveryDaysMax ?? null,
      estimatedDispatchText: d.estimatedDispatchText ?? 'Standard courier schedule',
      deliveryFeeInr: d.deliveryFeeInr ?? null,
      courierName: d.courierName ?? null,
      reasonCode: d.serviceable ? 'OK' : 'NOT_SERVICEABLE',
      message: d.serviceable
        ? d.estimatedDispatchText ?? 'Delivery available to this pincode.'
        : d.unavailableReason ?? 'Delivery unavailable for this pincode.',
    };
  } catch (err) {
    const isOfflineOrMissing =
      err instanceof ApiClientError &&
      (err.status === 0 || err.status === 404 || err.status === 501 || err.status === 503);

    return {
      pincode: cleanPin,
      available: false,
      serviceable: false,
      codEligible: false,
      maxCodPayableInr: null,
      estimatedDeliveryDaysMin: null,
      estimatedDeliveryDaysMax: null,
      estimatedDispatchText: '',
      deliveryFeeInr: null,
      courierName: null,
      reasonCode: isOfflineOrMissing ? 'SHIPPING_CONFIGURATION_UNAVAILABLE' : 'NETWORK_UNREACHABLE',
      message:
        err instanceof ApiClientError && err.message && !isOfflineOrMissing
          ? err.message
          : 'Live pincode serviceability & COD eligibility check is awaiting backend Shiprocket integration.',
    };
  }
}
