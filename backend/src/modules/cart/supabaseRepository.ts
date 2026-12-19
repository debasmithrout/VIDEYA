import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError, ServiceUnavailableError } from '../../utils/errors.js';
import type {
  AddCartItemIdempotentParams,
  AddCartItemIdempotentResult,
  CartRepositoryPort,
} from './ports.js';
import type { CartItemRecord } from './types.js';

const CART_ITEM_COLUMNS =
  'id, customer_id, product_id, variant_id, quantity, created_at, updated_at';

interface DbCartItemRow {
  id: string;
  customer_id: string;
  product_id: string;
  variant_id: string;
  quantity: number;
  created_at: string;
  updated_at: string;
}

function mapCartItemRow(row: DbCartItemRow): CartItemRecord {
  return {
    id: row.id,
    customerId: row.customer_id,
    productId: row.product_id,
    variantId: row.variant_id,
    quantity: Number(row.quantity),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class SupabaseCartRepository implements CartRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async listItemsByCustomerId(customerId: string): Promise<CartItemRecord[]> {
    const { data, error } = await this.client
      .from('cart_items')
      .select(CART_ITEM_COLUMNS)
      .eq('customer_id', customerId)
      .order('created_at', { ascending: true })
      .returns<DbCartItemRow[]>();

    if (error) {
      throw new InternalServerError('Failed to list shopping cart items.');
    }

    return (data ?? []).map(mapCartItemRow);
  }

  public async findItemByIdForCustomer(
    itemId: string,
    customerId: string
  ): Promise<CartItemRecord | null> {
    const { data, error } = await this.client
      .from('cart_items')
      .select(CART_ITEM_COLUMNS)
      .eq('id', itemId.trim())
      .eq('customer_id', customerId)
      .maybeSingle<DbCartItemRow>();

    if (error) {
      throw new InternalServerError('Failed to retrieve cart line item.');
    }

    return data ? mapCartItemRow(data) : null;
  }

  public async findItemByCustomerProductVariant(
    customerId: string,
    productId: string,
    variantId: string
  ): Promise<CartItemRecord | null> {
    const { data, error } = await this.client
      .from('cart_items')
      .select(CART_ITEM_COLUMNS)
      .eq('customer_id', customerId)
      .eq('product_id', productId)
      .eq('variant_id', variantId)
      .maybeSingle<DbCartItemRow>();

    if (error) {
      throw new InternalServerError('Failed to check existing cart line item.');
    }

    return data ? mapCartItemRow(data) : null;
  }

  public async insertItem(
    customerId: string,
    productId: string,
    variantId: string,
    quantity: number
  ): Promise<CartItemRecord> {
    const { data, error } = await this.client
      .from('cart_items')
      .insert({
        customer_id: customerId,
        product_id: productId,
        variant_id: variantId,
        quantity,
      })
      .select(CART_ITEM_COLUMNS)
      .single<DbCartItemRow>();

    if (error) {
      throw new InternalServerError('Failed to add item to shopping cart.');
    }

    return mapCartItemRow(data);
  }

  public async addItemIdempotent(
    params: AddCartItemIdempotentParams
  ): Promise<AddCartItemIdempotentResult> {
    const { data, error } = await this.client.rpc('add_cart_item_idempotent', {
      p_customer_id: params.customerId,
      p_product_id: params.productId,
      p_variant_id: params.variantId,
      p_quantity: params.quantity,
      p_max_quantity: params.maxQuantity,
      p_idempotency_key: params.idempotencyKey,
      p_request_hash: params.requestHash,
      p_ttl_seconds: params.ttlSeconds,
    });

    if (error) {
      if (error.code === 'PGRST202' || error.code === '42883') {
        throw new ServiceUnavailableError(
          'Durable cart mutation idempotency RPC (add_cart_item_idempotent) is not yet deployed.',
          'CART_IDEMPOTENCY_UNAVAILABLE'
        );
      }
      throw new InternalServerError('Failed to execute idempotent cart mutation.');
    }

    const row = Array.isArray(data) ? data[0] : data;
    if (!row || typeof row !== 'object') {
      throw new InternalServerError('Invalid response from add_cart_item_idempotent RPC.');
    }

    const rec = row as { status?: string; replayed?: boolean; item?: DbCartItemRow };
    if (rec.status === 'conflict') return { status: 'conflict' };
    if (rec.status === 'in_progress') return { status: 'in_progress' };
    if (!rec.item) {
      throw new InternalServerError('Missing cart item from add_cart_item_idempotent RPC.');
    }
    if (rec.replayed) {
      return { status: 'replayed', item: mapCartItemRow(rec.item), replayed: true };
    }
    return { status: 'applied', item: mapCartItemRow(rec.item), replayed: false };
  }

  public async updateItemQuantity(
    itemId: string,
    customerId: string,
    quantity: number
  ): Promise<CartItemRecord | null> {
    const { data, error } = await this.client
      .from('cart_items')
      .update({
        quantity,
        updated_at: new Date().toISOString(),
      })
      .eq('id', itemId.trim())
      .eq('customer_id', customerId)
      .select(CART_ITEM_COLUMNS)
      .maybeSingle<DbCartItemRow>();

    if (error) {
      throw new InternalServerError('Failed to update cart item quantity.');
    }

    return data ? mapCartItemRow(data) : null;
  }

  public async deleteItemForCustomer(itemId: string, customerId: string): Promise<boolean> {
    const { data, error } = await this.client
      .from('cart_items')
      .delete()
      .eq('id', itemId.trim())
      .eq('customer_id', customerId)
      .select('id');

    if (error) {
      throw new InternalServerError('Failed to remove cart line item.');
    }

    return Array.isArray(data) && data.length > 0;
  }

  public async clearCartForCustomer(customerId: string): Promise<void> {
    const { error } = await this.client
      .from('cart_items')
      .delete()
      .eq('customer_id', customerId);

    if (error) {
      throw new InternalServerError('Failed to clear shopping cart.');
    }
  }
}
