import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import type {
  AdminProduct,
  AdminProductSizeChart,
  AdminSizingCategory,
  GarmentCategory,
  GarmentSize,
  ProductStatus,
} from '@/types/admin';

export const PRODUCT_CATEGORIES: GarmentCategory[] = [
  'tailoring',
  'outerwear',
  'trousers',
  'knitwear',
  'streetwear',
  'accessories',
];

export const V1_BACKEND_SIZES: GarmentSize[] = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
export const V1_1_NUMERIC_SIZES: GarmentSize[] = ['28', '30', '32', '34', '36'];
export const ACTIVE_SIZES: GarmentSize[] = V1_ADMIN_SCOPE.enableNumericSizes
  ? [...V1_BACKEND_SIZES, ...V1_1_NUMERIC_SIZES]
  : V1_BACKEND_SIZES;

export function inferSizingCategory(cat: GarmentCategory): AdminSizingCategory {
  if (cat === 'trousers') return 'trousers';
  if (cat === 'accessories') return 'non_sized';
  return 'tops_outerwear';
}

export function ensureFitProfile(prod: AdminProduct): AdminProductSizeChart {
  if (prod.fitProfile) return prod.fitProfile;
  return {
    sizingCategory: inferSizingCategory(prod.category),
    defaultUnit: 'cm',
    fitType: 'regular',
    fitLabel: '',
    fitGuidance: '',
    sizeChart: [],
  };
}

export function createEmptyProduct(): AdminProduct {
  const uid = Date.now().toString().slice(-4);
  const skuPrefix = `VDY-NW-${uid}`;
  return {
    id: `prod-${Date.now()}`,
    slug: `new-garment-${uid}`,
    skuPrefix,
    name: '',
    brand: 'VIDEYA',
    category: 'outerwear',
    collection: 'AW26 Collection',
    description: '',
    regularPriceInr: 12990,
    salePriceInr: null,
    costPriceInr: null,
    discountPercent: 0,
    status: 'draft',
    preOrderEnabled: false,
    media: {
      frontImage: '',
      backImage: '',
      gallery: [],
    },
    specs: {
      fabric: '',
      gsm: '',
      fit: 'Tailored',
      material: '',
      careInstructions: 'Dry clean only',
      color: 'Midnight Navy',
    },
    fitProfile: {
      sizingCategory: 'tops_outerwear',
      defaultUnit: 'cm',
      fitType: 'tailored',
      fitLabel: '',
      fitGuidance: '',
      sizeChart: [],
    },
    variants: [
      {
        id: `var-${uid}-m`,
        sku: `${skuPrefix}-M`,
        size: 'M',
        colorName: 'Midnight Navy',
        colorHex: '#101820',
        stockQty: 0,
        lowStockThreshold: 5,
        priceOverrideInr: null,
      },
    ],
    updatedAt: new Date().toISOString(),
  };
}

export type ProductAvailabilityFilter = 'all' | 'in_stock' | 'low_stock' | 'out_of_stock';
export type ProductSortOption = 'updated_desc' | 'price_desc' | 'price_asc' | 'stock_asc' | 'name_asc';

export interface ProductFilterCriteria {
  query: string;
  category: 'all' | GarmentCategory;
  collection: 'all' | string;
  status: 'all' | ProductStatus | 'pre_order';
  availability: ProductAvailabilityFilter;
  minPriceInr?: number | null;
  maxPriceInr?: number | null;
  sort: ProductSortOption;
}

export function getProductEffectivePrice(product: AdminProduct): number {
  return product.salePriceInr ?? product.regularPriceInr;
}

export function getProductStockSummary(product: AdminProduct): {
  totalUnits: number;
  variantCount: number;
  lowCount: number;
  oosCount: number;
  availability: 'in_stock' | 'low_stock' | 'out_of_stock';
} {
  let totalUnits = 0;
  let lowCount = 0;
  let oosCount = 0;
  for (const v of product.variants) {
    totalUnits += v.stockQty;
    if (v.stockQty === 0) oosCount += 1;
    else if (v.stockQty <= v.lowStockThreshold) lowCount += 1;
  }

  let availability: 'in_stock' | 'low_stock' | 'out_of_stock' = 'in_stock';
  if (product.variants.length > 0 && totalUnits === 0) {
    availability = 'out_of_stock';
  } else if (oosCount > 0 || lowCount > 0) {
    availability = 'low_stock';
  }

  return {
    totalUnits,
    variantCount: product.variants.length,
    lowCount,
    oosCount,
    availability,
  };
}

export interface ProductCatalogMetrics {
  totalProducts: number;
  publishedCount: number;
  draftCount: number;
  archivedCount: number;
  preOrderCount: number;
  totalVariants: number;
  attentionProductsCount: number;
}

export function computeProductMetrics(products: AdminProduct[]): ProductCatalogMetrics {
  let publishedCount = 0;
  let draftCount = 0;
  let archivedCount = 0;
  let preOrderCount = 0;
  let totalVariants = 0;
  let attentionProductsCount = 0;

  for (const p of products) {
    if (p.status === 'published') publishedCount += 1;
    else if (p.status === 'draft') draftCount += 1;
    else if (p.status === 'archived') archivedCount += 1;
    if (p.preOrderEnabled) preOrderCount += 1;
    totalVariants += p.variants.length;
    const summary = getProductStockSummary(p);
    if (summary.lowCount > 0 || summary.oosCount > 0) {
      attentionProductsCount += 1;
    }
  }

  return {
    totalProducts: products.length,
    publishedCount,
    draftCount,
    archivedCount,
    preOrderCount,
    totalVariants,
    attentionProductsCount,
  };
}

export function filterAndSortProducts(
  products: AdminProduct[],
  criteria: ProductFilterCriteria
): AdminProduct[] {
  const q = criteria.query.trim().toLowerCase();

  const filtered = products.filter((product) => {
    if (criteria.category !== 'all' && product.category !== criteria.category) return false;
    if (criteria.collection !== 'all' && product.collection !== criteria.collection) return false;
    if (criteria.status === 'pre_order') {
      if (!product.preOrderEnabled) return false;
    } else if (criteria.status !== 'all' && product.status !== criteria.status) {
      return false;
    }

    const stockSummary = getProductStockSummary(product);
    if (criteria.availability !== 'all' && stockSummary.availability !== criteria.availability) {
      return false;
    }

    const effectivePrice = getProductEffectivePrice(product);
    if (
      typeof criteria.minPriceInr === 'number' &&
      !Number.isNaN(criteria.minPriceInr) &&
      effectivePrice < criteria.minPriceInr
    ) {
      return false;
    }
    if (
      typeof criteria.maxPriceInr === 'number' &&
      !Number.isNaN(criteria.maxPriceInr) &&
      effectivePrice > criteria.maxPriceInr
    ) {
      return false;
    }

    if (q) {
      const hay = `${product.name} ${product.skuPrefix} ${product.collection} ${product.styleTag ?? ''} ${product.variants
        .map((v) => v.sku)
        .join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (criteria.sort === 'price_desc') {
      return getProductEffectivePrice(b) - getProductEffectivePrice(a);
    }
    if (criteria.sort === 'price_asc') {
      return getProductEffectivePrice(a) - getProductEffectivePrice(b);
    }
    if (criteria.sort === 'stock_asc') {
      return getProductStockSummary(a).totalUnits - getProductStockSummary(b).totalUnits;
    }
    if (criteria.sort === 'name_asc') {
      return a.name.localeCompare(b.name);
    }
    const aMs = new Date(a.updatedAt).getTime() || 0;
    const bMs = new Date(b.updatedAt).getTime() || 0;
    return bMs - aMs;
  });

  return sorted;
}

export function validateProductForm(product: AdminProduct): string | null {
  if (!product.name.trim()) return 'Product name is required.';
  if (!product.skuPrefix.trim()) return 'SKU prefix is required.';
  if (!Number.isFinite(product.regularPriceInr) || product.regularPriceInr <= 0) {
    return 'Regular price must be greater than ₹0.';
  }
  if (
    product.salePriceInr !== null &&
    (!Number.isFinite(product.salePriceInr) ||
      product.salePriceInr < 0 ||
      product.salePriceInr > product.regularPriceInr)
  ) {
    return 'Sale price must be between ₹0 and Regular price.';
  }
  if (product.variants.length === 0) {
    return 'At least one size/color variant row is required.';
  }
  const seenSkus = new Set<string>();
  for (const variant of product.variants) {
    const cleanSku = variant.sku.trim().toUpperCase();
    if (!cleanSku) return 'Every variant row must define a non-empty SKU.';
    if (seenSkus.has(cleanSku)) {
      return `Duplicate variant SKU detected: ${variant.sku}`;
    }
    seenSkus.add(cleanSku);
    if (!Number.isFinite(variant.stockQty) || variant.stockQty < 0) {
      return `Variant ${variant.sku} cannot have negative stock.`;
    }
  }
  return null;
}
