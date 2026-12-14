/**
 * Type contracts matching `backend/src/modules/shipping/ports.ts` and `types.ts`.
 */

export interface ShippingQuoteInput {
  destinationPinCode: string;
  destinationState: string;
  subtotalPaise: number;
  totalWeightGrams: number;
  itemCount: number;
}

export interface ShippingQuoteResult {
  serviceable: boolean;
  deliveryFeePaise: number;
  packagingFeePaise: number;
  otherChargesPaise: number;
  deliveryMethodLabel: string;
  estimatedDispatchText: string;
  courierName?: string;
  unavailableReason?: string;
}

export interface CodServiceabilityResult {
  eligible: boolean;
  maxCodPayablePaise?: number;
  reason?: string;
}

export interface CreateShipmentInput {
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  shippingAddressLine: string;
  destinationCity: string;
  destinationState: string;
  destinationPinCode: string;
  paymentMethod: 'cashfree_online' | 'cod';
  collectibleAmountPaise: number;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
    unitSellingPaise: number;
  }>;
  preferredCourier?: string;
  idempotencyKey?: string;
}

export interface CreateShipmentResult {
  provider: 'shiprocket';
  providerShipmentId: string;
  awbCode: string;
  trackingNumber: string;
  trackingUrl: string;
  courierName: string;
  manifestGeneratedAt: string;
}

export interface CreateReversePickupInput {
  returnId: string;
  orderId: string;
  orderNumber: string;
  customerName: string;
  customerPhone: string;
  pickupAddressLine: string;
  pickupCity: string;
  pickupState: string;
  pickupPinCode: string;
  items: Array<{
    sku: string;
    name: string;
    quantity: number;
  }>;
  preferredCourier?: string;
  idempotencyKey: string;
}

export interface CreateReversePickupResult {
  provider: 'shiprocket';
  providerPickupId: string;
  awbCode: string;
  trackingUrl: string;
  courierName: string;
  scheduledAt: string;
}

export interface ShippingProviderPort {
  isConfigured(): boolean;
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

export interface ShiprocketLogger {
  info?(meta: Record<string, unknown>, message: string): void;
  warn?(meta: Record<string, unknown>, message: string): void;
  error?(meta: Record<string, unknown>, message: string): void;
}

export interface ShiprocketConfig {
  email?: string;
  password?: string;
  webhookToken?: string;
  webhookSecret?: string;
  baseUrl?: string;
  pickupPostcode?: string;
  pickupLocation?: string;
  channelId?: string | number;
  timeoutMs?: number;
  tokenTtlMs?: number;
  refreshMarginMs?: number;
  maxTransientRetries?: number;
  maxCodPayablePaise?: number;
  returnWarehouseAddress?: {
    name?: string;
    address?: string;
    city?: string;
    state?: string;
    pinCode?: string;
    phone?: string;
    email?: string;
  };
}

export interface ShiprocketAdapterOptions {
  fetchImpl?: typeof fetch;
  logger?: ShiprocketLogger;
  now?: () => number;
}
