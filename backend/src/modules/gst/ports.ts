import { ServiceUnavailableError } from '../../utils/errors.js';
import type { ProductTaxRule, SellerTaxConfig } from './types.js';

export interface ProductTaxRepositoryPort {
  isConfigured(): boolean;
  getSellerTaxConfig(): Promise<SellerTaxConfig | null>;
  getTaxRulesForProducts(productIds: string[]): Promise<Map<string, ProductTaxRule>>;
}

function unconfiguredTaxError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Authoritative GST / HSN tax configuration is not configured yet.',
    'TAX_CONFIGURATION_UNAVAILABLE'
  );
}

export function createUnconfiguredProductTaxRepository(): ProductTaxRepositoryPort {
  return {
    isConfigured: () => false,
    getSellerTaxConfig: async () => {
      throw unconfiguredTaxError();
    },
    getTaxRulesForProducts: async () => {
      throw unconfiguredTaxError();
    },
  };
}
