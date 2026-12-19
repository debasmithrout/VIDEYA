import { NotFoundError, ServiceUnavailableError } from '../../utils/errors.js';
import type { PaginationMeta } from '../../utils/response.js';
import type { CatalogRepositoryPort } from './ports.js';
import type {
  CatalogFacetsDto,
  CatalogProductRecord,
  CatalogSortOption,
  CatalogVariantRecord,
  CategorySummaryDto,
  GarmentCategory,
  GarmentSize,
  ProductColorOption,
  ProductDto,
  ProductVariantDto,
} from './types.js';
import { ALLOWED_CATEGORIES, ALLOWED_SIZES, type CatalogListQuery } from './validators.js';

export const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  tailoring: 'Tailoring',
  streetwear: 'Streetwear',
  outerwear: 'Outerwear',
  trousers: 'Trousers',
  knitwear: 'Knitwear',
  dresses: 'Dresses',
  accessories: 'Accessories & Footwear',
};

export const PRICE_RANGE_BANDS: ReadonlyArray<{
  id: 'under-10000' | '10000-20000' | 'above-20000';
  label: string;
  min?: number;
  max?: number;
}> = [
  { id: 'under-10000', label: 'Under ₹10,000', min: 0, max: 9999 },
  { id: '10000-20000', label: '₹10,000 – ₹20,000', min: 10000, max: 20000 },
  { id: 'above-20000', label: 'Above ₹20,000', min: 20001 },
];

export function resolveVariantEffectivePriceInr(
  product: Pick<CatalogProductRecord, 'priceInr'>,
  variant: Pick<CatalogVariantRecord, 'priceOverrideInr'>
): number {
  return variant.priceOverrideInr ?? product.priceInr;
}

/**
 * Validates and normalizes a persisted public product image URL.
 * Returns `undefined` for missing, legacy-empty, non-HTTPS, credential-bearing,
 * private/loopback, or private/authenticated delivery URLs so unsafe values
 * are never leaked in public catalog responses.
 */
export function sanitizePublicMediaUrl(rawUrl: string | null | undefined): string | undefined {
  if (typeof rawUrl !== 'string') return undefined;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return undefined;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return undefined;
  }

  if (parsed.protocol !== 'https:') return undefined;
  if (parsed.username || parsed.password) return undefined;

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(host)
  ) {
    return undefined;
  }

  const lowerPath = parsed.pathname.toLowerCase();
  if (lowerPath.includes('/private/') || lowerPath.includes('/authenticated/')) {
    return undefined;
  }

  return parsed.toString();
}

export function toProductVariantDto(
  variant: CatalogVariantRecord,
  basePriceInr: number
): ProductVariantDto {
  const stockQty = Math.max(0, Math.floor(variant.stockQty));
  return {
    id: variant.id,
    sku: variant.sku,
    size: variant.size,
    color_name: variant.colorName,
    color_hex: variant.colorHex,
    stock_qty: stockQty,
    price_override_inr: variant.priceOverrideInr,
    active: variant.active,
    purchasable: variant.active && stockQty > 0,
    effective_price_inr: variant.priceOverrideInr ?? basePriceInr,
  };
}

/**
 * Projects a catalog record into a strict customer-safe Product DTO.
 * Explicitly picks allowlisted public fields so confidential fields (`cost_price_inr`,
 * internal supplier notes) can never leak into API responses.
 */
export function toProductDto(record: CatalogProductRecord): ProductDto {
  const activeVariants = record.variants.filter((v) => v.active);
  const variantDtos = activeVariants.map((v) => toProductVariantDto(v, record.priceInr));

  const sizeSet = new Set(activeVariants.map((v) => v.size));
  const availableSizes = ALLOWED_SIZES.filter((size) => sizeSet.has(size));

  const colorMap = new Map<string, ProductColorOption>();
  for (const variant of activeVariants) {
    const key = variant.colorName.trim().toLowerCase();
    if (!colorMap.has(key)) {
      colorMap.set(key, {
        name: variant.colorName,
        hex: variant.colorHex,
      });
    }
  }

  return {
    id: record.id,
    slug: record.slug,
    sku_prefix: record.skuPrefix,
    title: record.title,
    subtitle: record.subtitle,
    fabric_spec: record.fabricSpec,
    category: record.category,
    collection_tags: [...record.collectionTags],
    price_inr: record.priceInr,
    compare_at_price_inr: record.compareAtPriceInr,
    ...(record.badge ? { badge: record.badge } : {}),
    is_new_drop: record.isNewDrop,
    is_featured_deal: record.isFeaturedDeal,
    created_at: record.createdAt,
    images: record.images.map((img) => {
      const safeUrl = sanitizePublicMediaUrl(img.url);
      return {
        id: img.id,
        public_id: img.public_id,
        ...(safeUrl ? { url: safeUrl } : {}),
        alt: img.alt,
        is_primary: img.is_primary,
        ...(img.tone ? { tone: img.tone } : {}),
        ...(img.silhouette ? { silhouette: img.silhouette } : {}),
        ...(img.variant ? { variant: img.variant } : {}),
      };
    }),
    variants: variantDtos,
    available_sizes: availableSizes,
    available_colors: Array.from(colorMap.values()),
    ...(record.assets3d ? { assets3d: record.assets3d } : {}),
  };
}

function matchesCollectionScope(product: CatalogProductRecord, collection?: string): boolean {
  if (!collection || collection === 'all') return true;
  if (collection === 'deals') return product.isFeaturedDeal;
  if (collection === 'new-drops') return product.isNewDrop;
  if (collection === 'winterwear') {
    return (
      product.collectionTags.includes('winterwear') ||
      product.category === 'outerwear' ||
      product.category === 'knitwear'
    );
  }
  return (
    product.collectionTags.includes(collection) || product.category === collection
  );
}

function buildFacets(products: ProductDto[]): CatalogFacetsDto {
  const catCounts = new Map<GarmentCategory, number>();
  const sizeCounts = new Map<GarmentSize, number>();
  const colorMap = new Map<string, { name: string; hex: string; count: number }>();

  for (const product of products) {
    catCounts.set(product.category, (catCounts.get(product.category) ?? 0) + 1);

    for (const size of product.available_sizes) {
      sizeCounts.set(size, (sizeCounts.get(size) ?? 0) + 1);
    }

    for (const color of product.available_colors) {
      const existing = colorMap.get(color.name);
      if (existing) {
        existing.count += 1;
      } else {
        colorMap.set(color.name, {
          name: color.name,
          hex: color.hex,
          count: 1,
        });
      }
    }
  }

  return {
    categories: ALLOWED_CATEGORIES.filter((cat) => (catCounts.get(cat) ?? 0) > 0).map((cat) => ({
      value: cat,
      label: CATEGORY_LABELS[cat],
      count: catCounts.get(cat) ?? 0,
    })),
    sizes: ALLOWED_SIZES.filter((size) => (sizeCounts.get(size) ?? 0) > 0).map((size) => ({
      value: size,
      count: sizeCounts.get(size) ?? 0,
    })),
    colors: Array.from(colorMap.values()),
    price_ranges: PRICE_RANGE_BANDS.map((band) => ({ ...band })),
  };
}

const SORT_COMPARATORS: Record<CatalogSortOption, (a: ProductDto, b: ProductDto) => number> = {
  featured: (a, b) => Number(b.is_new_drop) - Number(a.is_new_drop),
  newest: (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  price_asc: (a, b) => a.price_inr - b.price_inr,
  price_desc: (a, b) => b.price_inr - a.price_inr,
};

export class CatalogService {
  constructor(private readonly catalogRepo: CatalogRepositoryPort) {}

  private assertConfigured(): void {
    if (!this.catalogRepo.isConfigured()) {
      throw new ServiceUnavailableError(
        'Supabase product catalog integration is not configured yet.',
        'DATABASE_SERVICE_UNCONFIGURED'
      );
    }
  }

  public async listProducts(query: CatalogListQuery): Promise<{
    items: ProductDto[];
    facets: CatalogFacetsDto;
    meta: PaginationMeta;
  }> {
    this.assertConfigured();

    const publishedOnly = (await this.catalogRepo.listPublishedProducts()).filter(
      (p) => p.status === 'published'
    );

    const collectionScopedDtos = publishedOnly
      .filter((p) => matchesCollectionScope(p, query.collection))
      .map(toProductDto);

    const facets = buildFacets(collectionScopedDtos);

    const searchLower = query.search?.toLowerCase();
    const band = PRICE_RANGE_BANDS.find((r) => r.id === query.priceRange);
    const minPrice = query.minPrice ?? band?.min;
    const maxPrice = query.maxPrice ?? band?.max;

    const filtered = collectionScopedDtos.filter((product) => {
      if (query.categories.length > 0 && !query.categories.includes(product.category)) {
        return false;
      }
      if (
        query.sizes.length > 0 &&
        !query.sizes.some((size) => product.available_sizes.includes(size))
      ) {
        return false;
      }
      if (
        query.colors.length > 0 &&
        !query.colors.some((color) =>
          product.available_colors.some((c) => c.name.toLowerCase() === color.toLowerCase())
        )
      ) {
        return false;
      }
      if (minPrice !== undefined && product.price_inr < minPrice) {
        return false;
      }
      if (maxPrice !== undefined && product.price_inr > maxPrice) {
        return false;
      }
      if (searchLower) {
        const haystack =
          `${product.title} ${product.subtitle} ${product.fabric_spec} ${product.category} ${product.sku_prefix} ${product.collection_tags.join(' ')}`.toLowerCase();
        if (!haystack.includes(searchLower)) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...filtered].sort(SORT_COMPARATORS[query.sort]);
    const total = sorted.length;
    const totalPages = total === 0 ? 0 : Math.ceil(total / query.limit);
    const start = (query.page - 1) * query.limit;
    const paged = sorted.slice(start, start + query.limit);

    return {
      items: paged,
      facets,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        total_pages: totalPages,
      },
    };
  }

  public async listCategories(): Promise<CategorySummaryDto[]> {
    this.assertConfigured();

    const publishedOnly = (await this.catalogRepo.listPublishedProducts()).filter(
      (p) => p.status === 'published'
    );

    const counts = new Map<GarmentCategory, number>();
    for (const product of publishedOnly) {
      counts.set(product.category, (counts.get(product.category) ?? 0) + 1);
    }

    return ALLOWED_CATEGORIES.map((category) => ({
      value: category,
      label: CATEGORY_LABELS[category],
      count: counts.get(category) ?? 0,
    }));
  }

  public async getProductDetail(idOrSlug: string): Promise<ProductDto> {
    this.assertConfigured();

    const record = await this.catalogRepo.findPublishedByIdOrSlug(idOrSlug);
    if (!record || record.status !== 'published') {
      throw new NotFoundError('Requested product was not found.');
    }

    return toProductDto(record);
  }

  public async listProductVariants(idOrSlug: string): Promise<ProductVariantDto[]> {
    this.assertConfigured();

    const record = await this.catalogRepo.findPublishedByIdOrSlug(idOrSlug);
    if (!record || record.status !== 'published') {
      throw new NotFoundError('Requested product was not found.');
    }

    return record.variants
      .filter((v) => v.active)
      .map((v) => toProductVariantDto(v, record.priceInr));
  }

  public async getProductVariant(idOrSlug: string, variantId: string): Promise<ProductVariantDto> {
    this.assertConfigured();

    const record = await this.catalogRepo.findPublishedByIdOrSlug(idOrSlug);
    if (!record || record.status !== 'published') {
      throw new NotFoundError('Requested product was not found.');
    }

    const variant = record.variants.find((v) => v.id === variantId.trim() && v.active);
    if (!variant) {
      throw new NotFoundError('Requested product variant was not found or is inactive.');
    }

    return toProductVariantDto(variant, record.priceInr);
  }
}
