import type { GarmentSilhouette, GarmentSize, GarmentTone } from '../catalog/types.js';

export const MAX_CART_LINE_QUANTITY = 10;

export type CartItemAvailability =
  | 'in_stock'
  | 'low_stock'
  | 'out_of_stock'
  | 'insufficient_stock';

export interface CartItemRecord {
  id: string;
  customerId: string;
  productId: string;
  variantId: string;
  quantity: number;
  createdAt: string;
  updatedAt: string;
}

export interface CartLineItemDto {
  id: string;
  productId: string;
  variantId: string;
  slug: string;
  title: string;
  subtitle: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  colorHex: string;
  publicId: string;
  tone?: GarmentTone;
  silhouette?: GarmentSilhouette;
  quantity: number;
  availableQty: number;
  purchasable: boolean;
  availabilityStatus: CartItemAvailability;
  unavailableReason: string | null;
  mrpUnitInr: number;
  sellingUnitInr: number;
  unitDiscountInr: number;
  lineTotalInr: number;
  mrpUnitPaise: number;
  sellingUnitPaise: number;
  lineTotalPaise: number;
}

export interface CartSummaryDto {
  currency: 'INR';
  items: CartLineItemDto[];
  itemCount: number;
  lineCount: number;
  purchasableItemCount: number;
  unavailableLineCount: number;
  hasAvailabilityIssues: boolean;
  mrpTotalInr: number;
  discountTotalInr: number;
  subtotalInr: number;
  mrpTotalPaise: number;
  discountTotalPaise: number;
  subtotalPaise: number;
}
