import { createHmac, timingSafeEqual } from 'node:crypto';
import type { ShippingProviderPort } from './ports.js';
import type {
  CodServiceabilityResult,
  CreateReversePickupInput,
  CreateReversePickupResult,
  CreateShipmentInput,
  CreateShipmentResult,
  ShippingQuoteInput,
  ShippingQuoteResult,
} from './types.js';

const INDIAN_PIN_RE = /^[1-9][0-9]{5}$/;
const FREE_SHIPPING_THRESHOLD_PAISE = 499_900; // ₹4,999
const FLAT_DELIVERY_FEE_PAISE = 9_900; // ₹99
const MAX_COD_PAYABLE_PAISE = 2_500_000; // ₹25,000
const LOCAL_SIM_SHIPPING_WEBHOOK_SECRET = 'local-sim-shipping-webhook-secret';

function compactToken(value: string, maxLen = 10): string {
  return value.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, maxLen) || 'SIM';
}

/**
 * Deterministic in-process ShippingProviderPort simulator for LOCAL manual QA only.
 * Never makes any network calls to Shiprocket or any external logistics provider.
 * Must only be wired when `isLocalCommerceSimulationActive(env)` returns true.
 */
export class LocalShippingSimulatorAdapter implements ShippingProviderPort {
  public readonly isLocalSimulator = true;

  public isConfigured(): boolean {
    return true;
  }

  public async calculateShippingQuote(input: ShippingQuoteInput): Promise<ShippingQuoteResult> {
    const pin = input.destinationPinCode.trim();
    if (!INDIAN_PIN_RE.test(pin)) {
      return {
        serviceable: false,
        deliveryFeePaise: 0,
        packagingFeePaise: 0,
        otherChargesPaise: 0,
        deliveryMethodLabel: 'Unserviceable PIN Code (Local Sim)',
        estimatedDispatchText: 'Invalid PIN code',
        unavailableReason: `PIN code "${pin}" is not a valid 6-digit Indian PIN code.`,
      };
    }

    const freeShipping = input.subtotalPaise >= FREE_SHIPPING_THRESHOLD_PAISE;
    return {
      serviceable: true,
      deliveryFeePaise: freeShipping ? 0 : FLAT_DELIVERY_FEE_PAISE,
      packagingFeePaise: 0,
      otherChargesPaise: 0,
      deliveryMethodLabel: freeShipping
        ? 'Complimentary Standard Delivery (Local Sim)'
        : 'Standard Delivery (Local Sim)',
      estimatedDispatchText: 'Dispatches within 24h (Est. 3–5 business days · LOCAL SIM)',
      courierName: 'VIDEYA-LOCAL-SIM',
    };
  }

  public async checkCodServiceability(
    destinationPinCode: string,
    payablePaise: number
  ): Promise<CodServiceabilityResult> {
    const pin = destinationPinCode.trim();
    if (!INDIAN_PIN_RE.test(pin)) {
      return {
        eligible: false,
        reason: `PIN code "${pin}" is not eligible for Cash on Delivery.`,
      };
    }

    if (payablePaise > MAX_COD_PAYABLE_PAISE) {
      return {
        eligible: false,
        maxCodPayablePaise: MAX_COD_PAYABLE_PAISE,
        reason: 'Cash on Delivery is capped at ₹25,000 in local simulation mode.',
      };
    }

    return {
      eligible: true,
      maxCodPayablePaise: MAX_COD_PAYABLE_PAISE,
    };
  }

  public async createShipment(input: CreateShipmentInput): Promise<CreateShipmentResult> {
    const ref = compactToken(input.orderNumber || input.orderId, 12);
    const awbCode = `SIM-AWB-${ref}`;
    return {
      provider: 'shiprocket',
      providerShipmentId: `SIM-SHP-${ref}`,
      awbCode,
      trackingNumber: awbCode,
      trackingUrl: `http://localhost:5173/account/orders/${encodeURIComponent(input.orderId)}?sim_awb=${encodeURIComponent(awbCode)}`,
      courierName: input.preferredCourier?.trim() || 'VIDEYA-LOCAL-SIM',
      manifestGeneratedAt: new Date().toISOString(),
    };
  }

  public async createReversePickup(
    input: CreateReversePickupInput
  ): Promise<CreateReversePickupResult> {
    const ref = compactToken(input.returnId || input.orderNumber, 12);
    const awbCode = `SIM-RAVB-${ref}`;
    return {
      provider: 'shiprocket',
      providerPickupId: `SIM-RET-${ref}`,
      awbCode,
      trackingUrl: `http://localhost:5173/account/orders/${encodeURIComponent(input.orderId)}?sim_return_awb=${encodeURIComponent(awbCode)}`,
      courierName: input.preferredCourier?.trim() || 'VIDEYA-LOCAL-SIM',
      scheduledAt: new Date().toISOString(),
    };
  }

  public verifyWebhookSignature(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
  }): boolean {
    if (params.tokenHeader) {
      const expected = Buffer.from(LOCAL_SIM_SHIPPING_WEBHOOK_SECRET, 'utf8');
      const actual = Buffer.from(params.tokenHeader, 'utf8');
      if (expected.length === actual.length && timingSafeEqual(expected, actual)) {
        return true;
      }
    }
    if (!params.signatureHeader) return false;
    const expectedHmac = createHmac('sha256', LOCAL_SIM_SHIPPING_WEBHOOK_SECRET)
      .update(params.rawBody, 'utf8')
      .digest('hex');
    const a = Buffer.from(expectedHmac, 'utf8');
    const b = Buffer.from(params.signatureHeader, 'utf8');
    return a.length === b.length && timingSafeEqual(a, b);
  }
}
