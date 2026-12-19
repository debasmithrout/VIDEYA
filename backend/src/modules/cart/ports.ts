import { ServiceUnavailableError } from '../../utils/errors.js';
import type { CartItemRecord } from './types.js';

export interface AddCartItemIdempotentParams {
  customerId: string;
  productId: string;
  variantId: string;
  quantity: number;
  maxQuantity: number;
  idempotencyKey: string;
  requestHash: string;
  ttlSeconds: number;
}

export type AddCartItemIdempotentResult =
  | { status: 'applied'; item: CartItemRecord; replayed: false }
  | { status: 'replayed'; item: CartItemRecord; replayed: true }
  | { status: 'conflict' }
  | { status: 'in_progress' };

export interface CartRepositoryPort {
  isConfigured(): boolean;
  listItemsByCustomerId(customerId: string): Promise<CartItemRecord[]>;
  findItemByIdForCustomer(itemId: string, customerId: string): Promise<CartItemRecord | null>;
  findItemByCustomerProductVariant(
    customerId: string,
    productId: string,
    variantId: string
  ): Promise<CartItemRecord | null>;
  insertItem(
    customerId: string,
    productId: string,
    variantId: string,
    quantity: number
  ): Promise<CartItemRecord>;
  addItemIdempotent?(params: AddCartItemIdempotentParams): Promise<AddCartItemIdempotentResult>;
  updateItemQuantity(
    itemId: string,
    customerId: string,
    quantity: number
  ): Promise<CartItemRecord | null>;
  deleteItemForCustomer(itemId: string, customerId: string): Promise<boolean>;
  clearCartForCustomer(customerId: string): Promise<void>;
}

function unconfiguredCartError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase shopping cart integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredCartRepository(): CartRepositoryPort {
  return {
    isConfigured: () => false,
    listItemsByCustomerId: async () => {
      throw unconfiguredCartError();
    },
    findItemByIdForCustomer: async () => {
      throw unconfiguredCartError();
    },
    findItemByCustomerProductVariant: async () => {
      throw unconfiguredCartError();
    },
    insertItem: async () => {
      throw unconfiguredCartError();
    },
    updateItemQuantity: async () => {
      throw unconfiguredCartError();
    },
    deleteItemForCustomer: async () => {
      throw unconfiguredCartError();
    },
    clearCartForCustomer: async () => {
      throw unconfiguredCartError();
    },
  };
}
