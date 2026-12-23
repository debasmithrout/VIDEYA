import type { SupabaseClient } from '@supabase/supabase-js';

export interface LoyaltyLifecyclePort {
  recordDeliveredOrder(orderId: string): Promise<{
    qualified: boolean;
    newlyRecorded?: boolean;
    qualifyingOrderCount?: number;
    tier?: string;
  }>;
  excludeRefundedOrder(orderId: string, reason?: string): Promise<{
    excluded: boolean;
    qualifyingOrderCount?: number;
    tier?: string;
  }>;
}

export class SupabaseLoyaltyLifecycleService implements LoyaltyLifecyclePort {
  constructor(private readonly client: SupabaseClient | null) {}

  public async recordDeliveredOrder(orderId: string) {
    if (!this.client) return { qualified: false };
    const { data, error } = await this.client.rpc('record_loyalty_order_delivered_atomic', {
      p_order_id: orderId,
    });
    if (error || !data || typeof data !== 'object') {
      return { qualified: false };
    }
    const rec = data as Record<string, unknown>;
    return {
      qualified: Boolean(rec.qualified),
      ...(typeof rec.newlyRecorded === 'boolean' ? { newlyRecorded: rec.newlyRecorded } : {}),
      ...(typeof rec.qualifyingOrderCount === 'number'
        ? { qualifyingOrderCount: rec.qualifyingOrderCount }
        : {}),
      ...(typeof rec.tier === 'string' ? { tier: rec.tier } : {}),
    };
  }

  public async excludeRefundedOrder(orderId: string, reason = 'full_refund') {
    if (!this.client) return { excluded: false };
    const { data, error } = await this.client.rpc('exclude_loyalty_order_refund_atomic', {
      p_order_id: orderId,
      p_reason: reason,
    });
    if (error || !data || typeof data !== 'object') {
      return { excluded: false };
    }
    const rec = data as Record<string, unknown>;
    return {
      excluded: Boolean(rec.excluded),
      ...(typeof rec.qualifyingOrderCount === 'number'
        ? { qualifyingOrderCount: rec.qualifyingOrderCount }
        : {}),
      ...(typeof rec.tier === 'string' ? { tier: rec.tier } : {}),
    };
  }
}
