import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';

export interface AdminCategoryRecord {
  id: string;
  slug: GarmentCategory;
  name: string;
  description: string;
  imageUrl: string | null;
  sortOrder: number;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductVariantRecord {
  id: string;
  productId: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  colorHex: string;
  stockQty: number;
  lowStockThreshold: number;
  priceOverrideInr: number | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductImageRecord {
  id: string;
  productId: string;
  publicId: string;
  url: string;
  alt: string;
  isPrimary: boolean;
  sortOrder: number;
  variantType: 'front' | 'back' | 'detail' | 'gallery';
  createdAt: string;
}

export interface AdminProductMediaDto {
  frontImage: string;
  backImage: string;
  gallery: string[];
  videoUrl?: string;
  model3DUrl?: string;
}

export interface AdminProductSpecsDto {
  fabric: string;
  gsm: string;
  fit: string;
  color: string;
  material: string;
  careInstructions: string;
}

export interface AdminProductRecord {
  id: string;
  slug: string;
  skuPrefix: string;
  name: string;
  description: string;
  brand: string;
  category: GarmentCategory;
  collection: string;
  regularPriceInr: number;
  salePriceInr: number | null;
  costPriceInr: number | null;
  status: ProductStatus;
  preOrderEnabled: boolean;
  media: AdminProductMediaDto;
  specs: AdminProductSpecsDto;
  variants: AdminProductVariantRecord[];
  images: AdminProductImageRecord[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminProductVariantDto {
  id: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  colorHex: string;
  stockQty: number;
  lowStockThreshold: number;
  priceOverrideInr: number | null;
  active: boolean;
}

export interface AdminProductDto {
  id: string;
  slug: string;
  skuPrefix: string;
  name: string;
  description: string;
  brand: string;
  category: GarmentCategory;
  collection: string;
  regularPriceInr: number;
  salePriceInr: number | null;
  costPriceInr?: number | null;
  discountPercent: number;
  status: ProductStatus;
  preOrderEnabled: boolean;
  media: AdminProductMediaDto;
  specs: AdminProductSpecsDto;
  variants: AdminProductVariantDto[];
  updatedAt: string;
}

export interface CreateAdminProductInput {
  slug?: string;
  skuPrefix: string;
  name: string;
  description: string;
  brand?: string;
  category: GarmentCategory;
  collection?: string;
  regularPriceInr: number;
  salePriceInr?: number | null;
  costPriceInr?: number | null;
  status?: ProductStatus;
  preOrderEnabled?: boolean;
  media?: Partial<AdminProductMediaDto>;
  specs?: Partial<AdminProductSpecsDto>;
  variants: Array<{
    sku: string;
    size: GarmentSize;
    colorName: string;
    colorHex: string;
    initialStockQty?: number;
    lowStockThreshold?: number;
    priceOverrideInr?: number | null;
    active?: boolean;
  }>;
}

export interface UpdateAdminProductInput {
  slug?: string;
  skuPrefix?: string;
  name?: string;
  description?: string;
  brand?: string;
  category?: GarmentCategory;
  collection?: string;
  regularPriceInr?: number;
  salePriceInr?: number | null;
  costPriceInr?: number | null;
  preOrderEnabled?: boolean;
  media?: Partial<AdminProductMediaDto>;
  specs?: Partial<AdminProductSpecsDto>;
}

export interface MediaUploadSignatureInput {
  folder: 'products' | 'collections' | 'drops' | 'homepage' | 'reviews';
  publicIdPrefix?: string;
  resourceType: 'image' | 'video' | 'raw';
}

export interface MediaUploadSignatureResult {
  provider: 'cloudinary';
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  resourceType: 'image' | 'video' | 'raw';
  signature: string;
  uploadUrl: string;
}
