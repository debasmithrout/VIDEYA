export type GarmentCategory =
  | 'tailoring'
  | 'streetwear'
  | 'outerwear'
  | 'trousers'
  | 'knitwear'
  | 'dresses'
  | 'accessories';

export type GarmentSize = 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

export type ProductStatus = 'published' | 'draft' | 'archived';

export type CatalogSortOption = 'featured' | 'newest' | 'price_asc' | 'price_desc';

export type GarmentTone = 'navy' | 'obsidian' | 'ivory' | 'slate';
export type GarmentSilhouette = 'coat' | 'hoodie' | 'jacket' | 'trousers' | 'knit' | 'bag';

export interface ProductColorOption {
  name: string;
  hex: string;
}

export interface ProductImageDto {
  id: string;
  public_id: string;
  url?: string;
  alt: string;
  is_primary: boolean;
  tone?: GarmentTone;
  silhouette?: GarmentSilhouette;
  variant?: 'front' | 'detail';
}

export interface CatalogVariantRecord {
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
}

export interface ProductVariantDto {
  id: string;
  sku: string;
  size: GarmentSize;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  price_override_inr: number | null;
  active: boolean;
  purchasable: boolean;
  effective_price_inr: number;
}

export interface Product3DAssetSpec {
  model3DUrl?: string | null;
  modelFormat?: 'glb' | 'gltf' | 'procedural-prototype';
  productFrontImage?: string;
  productBackImage?: string;
  productGallery?: string[];
  productVideo?: string;
  fabricType?: string;
  materialPreset?: 'cotton' | 'denim' | 'fleece' | 'wool' | 'leather-like' | 'nylon';
}

/**
 * Internal server catalog projection. Never includes confidential admin-only fields
 * such as `cost_price_inr`, internal notes, or supplier costs.
 */
export interface CatalogProductRecord {
  id: string;
  slug: string;
  skuPrefix: string;
  title: string;
  subtitle: string;
  fabricSpec: string;
  category: GarmentCategory;
  collectionTags: string[];
  priceInr: number;
  compareAtPriceInr: number | null;
  badge?: string;
  isNewDrop: boolean;
  isFeaturedDeal: boolean;
  status: ProductStatus;
  createdAt: string;
  images: ProductImageDto[];
  variants: CatalogVariantRecord[];
  assets3d?: Product3DAssetSpec;
}

export interface ProductDto {
  id: string;
  slug: string;
  sku_prefix: string;
  title: string;
  subtitle: string;
  fabric_spec: string;
  category: GarmentCategory;
  collection_tags: string[];
  price_inr: number;
  compare_at_price_inr: number | null;
  badge?: string;
  is_new_drop: boolean;
  is_featured_deal: boolean;
  created_at: string;
  images: ProductImageDto[];
  variants: ProductVariantDto[];
  available_sizes: GarmentSize[];
  available_colors: ProductColorOption[];
  assets3d?: Product3DAssetSpec;
}

export interface CategorySummaryDto {
  value: GarmentCategory;
  label: string;
  count: number;
}

export interface CatalogFacetsDto {
  categories: CategorySummaryDto[];
  sizes: Array<{ value: GarmentSize; count: number }>;
  colors: Array<{ name: string; hex: string; count: number }>;
  price_ranges: Array<{ id: string; label: string; min?: number; max?: number }>;
}
