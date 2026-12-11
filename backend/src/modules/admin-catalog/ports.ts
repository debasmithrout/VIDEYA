import { ServiceUnavailableError } from '../../utils/errors.js';
import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';
import type {
  AdminCategoryRecord,
  AdminProductImageRecord,
  AdminProductRecord,
  AdminProductVariantRecord,
  CreateAdminProductInput,
  MediaUploadSignatureInput,
  MediaUploadSignatureResult,
  UpdateAdminProductInput,
} from './types.js';

export interface AdminProductListFilter {
  search?: string;
  category?: GarmentCategory;
  status?: ProductStatus;
  lowStockOnly?: boolean;
  sort?: 'updated_desc' | 'name_asc' | 'price_asc' | 'price_desc';
  page: number;
  limit: number;
}

export interface AdminCatalogRepositoryPort {
  isConfigured(): boolean;
  listCategories(): Promise<AdminCategoryRecord[]>;
  findCategoryBySlug(slug: GarmentCategory): Promise<AdminCategoryRecord | null>;
  findCategoryById(id: string): Promise<AdminCategoryRecord | null>;
  createCategory(input: {
    slug: GarmentCategory;
    name: string;
    description: string;
    imageUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }): Promise<AdminCategoryRecord>;
  updateCategory(
    id: string,
    patch: Partial<{
      name: string;
      description: string;
      imageUrl: string | null;
      sortOrder: number;
      active: boolean;
    }>
  ): Promise<AdminCategoryRecord | null>;
  countProductsByCategory(slug: GarmentCategory): Promise<number>;
  deleteCategory(id: string): Promise<boolean>;

  listProducts(filter: AdminProductListFilter): Promise<{
    items: AdminProductRecord[];
    total: number;
  }>;
  findProductById(id: string): Promise<AdminProductRecord | null>;
  findProductBySlug(slug: string): Promise<AdminProductRecord | null>;
  findProductBySkuPrefix(skuPrefix: string): Promise<AdminProductRecord | null>;
  createProduct(input: CreateAdminProductInput): Promise<AdminProductRecord>;
  updateProduct(
    id: string,
    patch: UpdateAdminProductInput & { status?: ProductStatus }
  ): Promise<AdminProductRecord | null>;

  listVariantsByProductId(productId: string): Promise<AdminProductVariantRecord[]>;
  findVariantById(variantId: string): Promise<AdminProductVariantRecord | null>;
  findVariantBySku(sku: string): Promise<AdminProductVariantRecord | null>;
  createVariant(input: {
    productId: string;
    sku: string;
    size: GarmentSize;
    colorName: string;
    colorHex: string;
    stockQty: number;
    lowStockThreshold: number;
    priceOverrideInr: number | null;
    active: boolean;
  }): Promise<AdminProductVariantRecord>;
  updateVariant(
    variantId: string,
    patch: Partial<{
      sku: string;
      size: GarmentSize;
      colorName: string;
      colorHex: string;
      lowStockThreshold: number;
      priceOverrideInr: number | null;
      active: boolean;
    }>
  ): Promise<AdminProductVariantRecord | null>;

  listImagesByProductId(productId: string): Promise<AdminProductImageRecord[]>;
  addImage(input: {
    productId: string;
    publicId: string;
    url: string;
    alt: string;
    isPrimary: boolean;
    sortOrder: number;
    variantType: 'front' | 'back' | 'detail' | 'gallery';
  }): Promise<AdminProductImageRecord>;
  reorderImages(productId: string, orderedImageIds: string[]): Promise<AdminProductImageRecord[]>;
  setPrimaryImage(productId: string, imageId: string): Promise<AdminProductImageRecord[]>;
  removeImage(productId: string, imageId: string): Promise<boolean>;
}

/**
 * Integration boundary for Cloudinary (`integrations/cloudinary`).
 * Secrets remain server-side; frontend only receives short-lived signed upload params.
 */
export interface MediaStorageProviderPort {
  isConfigured(): boolean;
  createUploadSignature(input: MediaUploadSignatureInput): Promise<MediaUploadSignatureResult>;
}

function unconfiguredAdminCatalogError(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin catalog integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

export function createUnconfiguredAdminCatalogRepository(): AdminCatalogRepositoryPort {
  const fail = async () => {
    throw unconfiguredAdminCatalogError();
  };
  return {
    isConfigured: () => false,
    listCategories: fail,
    findCategoryBySlug: fail,
    findCategoryById: fail,
    createCategory: fail,
    updateCategory: fail,
    countProductsByCategory: fail,
    deleteCategory: fail,
    listProducts: fail,
    findProductById: fail,
    findProductBySlug: fail,
    findProductBySkuPrefix: fail,
    createProduct: fail,
    updateProduct: fail,
    listVariantsByProductId: fail,
    findVariantById: fail,
    findVariantBySku: fail,
    createVariant: fail,
    updateVariant: fail,
    listImagesByProductId: fail,
    addImage: fail,
    reorderImages: fail,
    setPrimaryImage: fail,
    removeImage: fail,
  };
}

export function createUnconfiguredMediaStorageProvider(): MediaStorageProviderPort {
  return {
    isConfigured: () => false,
    createUploadSignature: async () => {
      throw new ServiceUnavailableError(
        'Media storage provider (integrations/cloudinary) is not configured yet.',
        'MEDIA_STORAGE_UNCONFIGURED'
      );
    },
  };
}
