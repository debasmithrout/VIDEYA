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

/**
 * Queries verified/handoff Shiprocket serviceability & COD eligibility endpoint.
 * Never fabricates delivery estimates or COD eligibility when backend configuration is absent.
 */
export async function checkPincodeServiceability(
  pincode: string,
  orderAmountInr?: number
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
