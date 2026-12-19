import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  CodServiceabilityResult,
  CreateReversePickupInput,
  CreateReversePickupResult,
  CreateShipmentInput,
  CreateShipmentResult,
  ShippingQuoteInput,
  ShippingQuoteResult,
} from './types.js';

/**
 * Integration boundary for Sadar's `integrations/shiprocket` shipping & serviceability adapter.
 */
export interface ShippingProviderPort {
  isConfigured(): boolean;
  isQuotesEnabled?(): boolean;
  isShipmentsEnabled?(): boolean;
  isCodEnabled?(): boolean;
  calculateShippingQuote(input: ShippingQuoteInput): Promise<ShippingQuoteResult>;
  checkCodServiceability(
    destinationPinCode: string,
    payablePaise: number
  ): Promise<CodServiceabilityResult>;
  createShipment?(input: CreateShipmentInput): Promise<CreateShipmentResult>;
  createReversePickup?(input: CreateReversePickupInput): Promise<CreateReversePickupResult>;
  verifyWebhookSignature?(params: {
    tokenHeader?: string;
    signatureHeader?: string;
    rawBody: string;
  }): boolean;
}

export function createUnconfiguredShippingProvider(): ShippingProviderPort {
  return {
    isConfigured: () => false,
    calculateShippingQuote: async () => {
      throw new ServiceUnavailableError(
        'Shipping & Shiprocket integration (integrations/shiprocket) is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    },
    checkCodServiceability: async () => {
      return {
        eligible: false,
        reason: 'Shipping & COD serviceability provider (integrations/shiprocket) is not configured.',
      };
    },
    createShipment: async () => {
      throw new ServiceUnavailableError(
        'Shipping & Shiprocket integration (integrations/shiprocket) is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    },
    createReversePickup: async () => {
      throw new ServiceUnavailableError(
        'Shipping & Shiprocket reverse-pickup integration (integrations/shiprocket) is not configured yet.',
        'SHIPPING_CONFIGURATION_UNAVAILABLE'
      );
    },
    verifyWebhookSignature: () => false,
  };
}
