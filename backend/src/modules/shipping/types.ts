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
