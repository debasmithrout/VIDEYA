import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError } from '../../utils/errors.js';
import type { CouponRepositoryPort } from './ports.js';
import type { CouponRecord } from './types.js';

interface DbCouponRow {
  id: string;
  code: string;
  discount_type: 'percent' | 'fixed_inr';
  discount_value: number;
  max_discount_inr: number | null;
  min_order_subtotal_inr: number;
  active: boolean;
  starts_at: string | null;
  expires_at: string | null;
  max_global_uses: number | null;
  current_global_uses: number;
  max_uses_per_customer: number;
}

function mapCouponRow(row: DbCouponRow): CouponRecord {
  return {
    id: row.id,
    code: row.code,
    discountType: row.discount_type,
    discountValue: Number(row.discount_value),
    maxDiscountInr: row.max_discount_inr !== null ? Number(row.max_discount_inr) : null,
    minOrderSubtotalInr: Number(row.min_order_subtotal_inr),
    active: Boolean(row.active),
    startsAt: row.starts_at,
    expiresAt: row.expires_at,
    maxGlobalUses: row.max_global_uses !== null ? Number(row.max_global_uses) : null,
    currentGlobalUses: Number(row.current_global_uses),
    maxUsesPerCustomer: Number(row.max_uses_per_customer),
  };
}

/**
 * Canonical Supabase repository querying `coupons` and `coupon_redemptions`
 * (counting only active `reserved` and `committed` redemptions).
 */
export class SupabaseCouponRepository implements CouponRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async findByCode(code: string): Promise<CouponRecord | null> {
    const normalized = code.trim().toUpperCase();
    const { data, error } = await this.client
      .from('coupons')
      .select(
        'id, code, discount_type, discount_value, max_discount_inr, min_order_subtotal_inr, active, starts_at, expires_at, max_global_uses, current_global_uses, max_uses_per_customer'
      )
      .eq('code', normalized)
      .maybeSingle<DbCouponRow>();

    if (error) {
      throw new InternalServerError('Failed to look up coupon configuration.');
    }

    return data ? mapCouponRow(data) : null;
  }

  public async countCustomerRedemptions(couponId: string, customerId: string): Promise<number> {
    const { count, error } = await this.client
      .from('coupon_redemptions')
      .select('id', { count: 'exact', head: true })
      .eq('coupon_id', couponId)
      .eq('customer_id', customerId)
      .in('status', ['reserved', 'committed']);

    if (error) {
      throw new InternalServerError('Failed to count customer coupon redemptions.');
    }

    return count ?? 0;
  }
}
