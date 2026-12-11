import { ServiceUnavailableError } from '../../utils/errors.js';
import type { CouponRecord } from './types.js';

export interface CouponRepositoryPort {
  isConfigured(): boolean;
  findByCode(code: string): Promise<CouponRecord | null>;
  countCustomerRedemptions(couponId: string, customerId: string): Promise<number>;
}

function unconfiguredCouponError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase discount / coupon configuration is not available yet.',
    'COUPON_CONFIGURATION_UNAVAILABLE'
  );
}

export function createUnconfiguredCouponRepository(): CouponRepositoryPort {
  return {
    isConfigured: () => false,
    findByCode: async () => {
      throw unconfiguredCouponError();
    },
    countCustomerRedemptions: async () => {
      throw unconfiguredCouponError();
    },
  };
}
