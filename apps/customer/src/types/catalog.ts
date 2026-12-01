import type { GarmentPlaceholderSpec } from '@/lib/cloudinary';

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  total_pages: number;
}

/**
 * Standardized API response envelope per /docs/API_CONTRACTS.md
 */
export interface ApiEnvelope<T> {
  success: boolean;
  data: T;
  error: ApiErrorPayload | null;
  meta?: PaginationMeta;
}

export type GarmentCategory =
  | 'tailoring'
  | 'streetwear'
  | 'outerwear'
  | 'trousers'
  | 'knitwear'
  | 'dresses'
  | 'accessories';

export type GarmentSize = 'XXS' | 'XS' | 'S' | 'M' | 'L' | 'XL' | 'XXL' | 'XXXL';

export interface ProductColorOption {
  name: string;
  hex: string;
}

export interface ProductImage {
  id: string;
  public_id: string;
  alt: string;
  is_primary: boolean;
  tone?: GarmentPlaceholderSpec['tone'];
  silhouette?: GarmentPlaceholderSpec['silhouette'];
  variant?: 'front' | 'detail';
}

export interface ProductVariant {
  id: string;
  sku: string;
  size: GarmentSize;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  price_override_inr: number | null;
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

export interface Product {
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
  images: ProductImage[];
  variants: ProductVariant[];
  available_sizes: GarmentSize[];
  available_colors: ProductColorOption[];
  assets3d?: Product3DAssetSpec;
}

/**
 * Adapter converting a standard catalog product into 3D asset metadata
 */
export function adaptProductTo3DAssets(product: Product): Product3DAssetSpec {
  if (product.assets3d) {
    return product.assets3d;
  }

  const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
  const secondaryImg = product.images.find((img) => !img.is_primary);

  return {
    model3DUrl: null,
    modelFormat: 'procedural-prototype',
    productFrontImage: primaryImg?.public_id,
    productBackImage: secondaryImg?.public_id,
    productGallery: product.images.map((img) => img.public_id),
    fabricType: product.fabric_spec,
    materialPreset:
      product.category === 'outerwear'
        ? 'nylon'
        : product.category === 'knitwear' || product.category === 'tailoring'
          ? 'wool'
          : 'cotton',
  };
}

export interface DealOffer {
  id: string;
  code: string;
  title: string;
  subtitle: string;
  badge: string;
  discount_label: string;
  release_window: string;
  target_route: string;
  public_id: string;
  tone: GarmentPlaceholderSpec['tone'];
  silhouette: GarmentPlaceholderSpec['silhouette'];
  starting_price_inr: number;
  mrp_inr?: number;
  fabric_gsm: string;
  fit_summary: string;
  highlights: string[];
}

export interface DropWindowItem {
  id: string;
  window_code: string;
  edition_label: string;
  title: string;
  category_label: string;
  deal_badge: string;
  fabric_spec: string;
  fit_notes: string;
  offer_price_inr: number;
  mrp_inr: number;
  release_date_label: string;
  cta_label: string;
  target_route: string;
  public_id: string;
  tone: GarmentPlaceholderSpec['tone'];
  silhouette: GarmentPlaceholderSpec['silhouette'];
  available_sizes: GarmentSize[];
}

export type CatalogSortOption =
  | 'featured'
  | 'newest'
  | 'price_asc'
  | 'price_desc';

export interface CatalogFilterState {
  collection?: string;
  categories: GarmentCategory[];
  sizes: GarmentSize[];
  colors: string[];
  priceRange?: string;
  minPrice?: number;
  maxPrice?: number;
  search?: string;
  sort: CatalogSortOption;
  page: number;
  limit: number;
}

export interface CatalogFacets {
  categories: Array<{ value: GarmentCategory; label: string; count: number }>;
  sizes: Array<{ value: GarmentSize; count: number }>;
  colors: Array<{ name: string; hex: string; count: number }>;
  price_ranges: Array<{ id: string; label: string; min?: number; max?: number }>;
}

export interface CatalogListResult {
  products: Product[];
  total: number;
  facets: CatalogFacets;
  usingFallback: boolean;
}

export interface ServiceResult<T> {
  data: T;
  usingFallback: boolean;
}
