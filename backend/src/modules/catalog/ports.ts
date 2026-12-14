import { ServiceUnavailableError } from '../../utils/errors.js';
import type { CatalogProductRecord, CatalogVariantRecord } from './types.js';

export interface CatalogRepositoryPort {
  isConfigured(): boolean;
  listPublishedProducts(): Promise<CatalogProductRecord[]>;
  findPublishedByIdOrSlug(idOrSlug: string): Promise<CatalogProductRecord | null>;
  findProductByIdRaw(id: string): Promise<CatalogProductRecord | null>;
  findVariantById(variantId: string): Promise<CatalogVariantRecord | null>;
}

function unconfiguredCatalogError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase database catalog integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredCatalogRepository(): CatalogRepositoryPort {
  return {
    isConfigured: () => false,
    listPublishedProducts: async () => {
      throw unconfiguredCatalogError();
    },
    findPublishedByIdOrSlug: async () => {
      throw unconfiguredCatalogError();
    },
    findProductByIdRaw: async () => {
      throw unconfiguredCatalogError();
    },
    findVariantById: async () => {
      throw unconfiguredCatalogError();
    },
  };
}
