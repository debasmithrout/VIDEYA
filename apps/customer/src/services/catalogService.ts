import { productImageSource } from '@/types/catalog';
import {
  DEALS_PEDESTAL_FIXTURES,
  FLIP_WINDOW_FIXTURES,
  PRODUCT_FIXTURES,
} from '@/data/catalogFixtures';
import { ApiClientError, apiClient } from '@/lib/apiClient';
import { resolveProductFitProfile } from '@/lib/fitRecommendation';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type {
  CatalogFacets,
  CatalogFilterState,
  CatalogListResult,
  CatalogSortOption,
  DealOffer,
  DropWindowItem,
  GarmentCategory,
  GarmentSize,
  PredictiveSearchResult,
  Product,
  ServiceResult,
} from '@/types/catalog';

export const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  tailoring: 'Tailoring',
  streetwear: 'Streetwear',
  outerwear: 'Outerwear',
  trousers: 'Trousers',
  knitwear: 'Knitwear',
  dresses: 'Dresses',
  accessories: 'Accessories & Footwear',
};

export const FIT_LABELS: Record<string, string> = {
  slim: 'Slim Fit',
  regular: 'Regular Fit',
  relaxed: 'Relaxed Fit',
  oversized: 'Oversized / Box Cut',
  tailored: 'Architectural Tailored',
  true_to_size: 'True to Size',
};

export const STYLE_LABELS: Record<string, string> = {
  'contemporary-tailoring': 'Contemporary Tailoring',
  'minimalist-streetwear': 'Minimalist Streetwear',
  'technical-outerwear': 'Technical Outerwear',
  'heavyweight-knitwear': 'Heavyweight Knitwear',
  'modular-cargo-trousers': 'Modular Trousers & Cargo',
  'artisan-footwear': 'Footwear & Hardware',
};

export const POPULAR_SEARCH_TERMS: Array<{ label: string; query: string }> = [
  { label: 'Blazers', query: 'blazer' },
  { label: 'Storm Trench', query: 'trench' },
  { label: 'Double-Pleat Trousers', query: 'trouser' },
  { label: '520GSM Hoodies', query: 'hoodie' },
  { label: 'Merino Knitwear', query: 'merino' },
  { label: 'Derby Footwear', query: 'derby' },
];

const RECENT_SEARCHES_KEY = 'videya_recent_searches_v1';

export const PRICE_RANGE_OPTIONS: CatalogFacets['price_ranges'] = [
  { id: 'under-10000', label: 'Under ₹10,000', min: 0, max: 9999 },
  { id: '10000-20000', label: '₹10,000 – ₹20,000', min: 10000, max: 20000 },
  { id: 'above-20000', label: 'Above ₹20,000', min: 20001 },
];

export const EMPTY_CATALOG_FACETS: CatalogFacets = {
  categories: [],
  sizes: [],
  colors: [],
  fits: [],
  styles: [],
  price_ranges: PRICE_RANGE_OPTIONS,
  in_stock_count: 0,
};

export const CATALOG_SORT_OPTIONS: Array<{ value: CatalogSortOption; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest Drops' },
  { value: 'best_selling', label: 'Best Selling' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'availability', label: 'Availability (In Stock)' },
];

const APPAREL_SIZES = new Set<GarmentSize>(['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']);
const TROUSER_SIZES = new Set<GarmentSize>(['28', '30', '32', '34', '36', '38', '40', '42']);
const FOOTWEAR_SIZES = new Set<GarmentSize>(['6', '7', '8', '9', '10', '11', '12']);

export function getSizeGroup(size: GarmentSize): 'apparel' | 'trousers' | 'footwear' {
  if (TROUSER_SIZES.has(size)) return 'trousers';
  if (FOOTWEAR_SIZES.has(size)) return 'footwear';
  return 'apparel';
}

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function deriveProductFit(product: Product): string {
  if (product.fit_type) return product.fit_type;
  const resolved = product.fit_profile ?? resolveProductFitProfile(product);
  return resolved?.fitType ?? (product.category === 'tailoring' ? 'tailored' : 'regular');
}

export function deriveProductStyle(product: Product): string {
  if (product.style_tag) return product.style_tag;
  switch (product.category) {
    case 'tailoring':
      return 'contemporary-tailoring';
    case 'streetwear':
      return 'minimalist-streetwear';
    case 'outerwear':
      return 'technical-outerwear';
    case 'knitwear':
      return 'heavyweight-knitwear';
    case 'trousers':
      return 'modular-cargo-trousers';
    case 'accessories':
      return 'artisan-footwear';
    default:
      return 'contemporary-tailoring';
  }
}

export function getSelectedVariant(
  product: Product,
  size?: GarmentSize,
  colorName?: string
) {
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0 || !size) {
    return null;
  }
  const normalizedColor = (colorName ?? '').trim().toLowerCase();
  if (normalizedColor) {
    const exactMatch = product.variants.find(
      (v) => v.size === size && v.color_name.trim().toLowerCase() === normalizedColor
    );
    if (exactMatch) return exactMatch;
  }
  return product.variants.find((v) => v.size === size) ?? null;
}

export function getVariantStock(
  product: Product,
  size?: GarmentSize,
  colorName?: string
): number | null {
  if (!product || !Array.isArray(product.variants) || product.variants.length === 0) {
    return null;
  }
  if (!size) {
    return product.variants.some((v) => v.stock_qty > 0) ? 1 : 0;
  }
  const match = getSelectedVariant(product, size, colorName);
  return match ? match.stock_qty : 0;
}

export function getProductTotalStock(product: Product): number | null {
  if (!Array.isArray(product.variants) || product.variants.length === 0) {
    return null;
  }
  return product.variants.reduce((sum, v) => sum + Math.max(0, v.stock_qty), 0);
}

export function isProductInStock(product: Product): boolean {
  const total = getProductTotalStock(product);
  return total === null || total > 0;
}

export function getAllowedSizeGroupsForCategories(
  categories: GarmentCategory[]
): Set<'apparel' | 'trousers' | 'footwear'> {
  if (categories.length === 0) {
    return new Set(['apparel', 'trousers', 'footwear']);
  }
  const allowed = new Set<'apparel' | 'trousers' | 'footwear'>();
  for (const cat of categories) {
    if (cat === 'trousers') {
      allowed.add('trousers');
      allowed.add('apparel');
    } else if (cat === 'accessories') {
      allowed.add('footwear');
      allowed.add('apparel');
    } else {
      allowed.add('apparel');
    }
  }
  return allowed;
}

function buildFacetsFromCatalog(
  products: Product[],
  activeCategories: GarmentCategory[] = []
): CatalogFacets {
  const catCounts = new Map<GarmentCategory, number>();
  const sizeCounts = new Map<GarmentSize, number>();
  const colorMap = new Map<string, { name: string; hex: string; count: number }>();
  const fitCounts = new Map<string, number>();
  const styleCounts = new Map<string, number>();
  let inStockCount = 0;

  const allowedGroups = getAllowedSizeGroupsForCategories(activeCategories);

  products.forEach((product) => {
    catCounts.set(product.category, (catCounts.get(product.category) ?? 0) + 1);
    if (isProductInStock(product)) inStockCount += 1;

    const fit = deriveProductFit(product);
    fitCounts.set(fit, (fitCounts.get(fit) ?? 0) + 1);

    const style = deriveProductStyle(product);
    styleCounts.set(style, (styleCounts.get(style) ?? 0) + 1);

    const isCategoryCompatible =
      activeCategories.length === 0 || activeCategories.includes(product.category);

    if (isCategoryCompatible) {
      product.available_sizes.forEach((size) => {
        if (allowedGroups.has(getSizeGroup(size))) {
          sizeCounts.set(size, (sizeCounts.get(size) ?? 0) + 1);
        }
      });
    }

    product.available_colors.forEach((color) => {
      const existing = colorMap.get(color.name);
      if (existing) {
        existing.count += 1;
      } else {
        colorMap.set(color.name, { name: color.name, hex: color.hex, count: 1 });
      }
    });
  });

  const orderedCategories: GarmentCategory[] = [
    'tailoring',
    'streetwear',
    'outerwear',
    'trousers',
    'knitwear',
    'dresses',
    'accessories',
  ];
  const orderedSizes: GarmentSize[] = [
    'XXS',
    'XS',
    'S',
    'M',
    'L',
    'XL',
    'XXL',
    'XXXL',
    '28',
    '30',
    '32',
    '34',
    '36',
    '38',
    '40',
    '42',
    '6',
    '7',
    '8',
    '9',
    '10',
    '11',
    '12',
  ];

  return {
    categories: orderedCategories
      .filter((c) => (catCounts.get(c) ?? 0) > 0)
      .map((c) => ({
        value: c,
        label: CATEGORY_LABELS[c],
        count: catCounts.get(c) ?? 0,
      })),
    sizes: orderedSizes
      .filter((s) => (sizeCounts.get(s) ?? 0) > 0)
      .map((s) => ({
        value: s,
        count: sizeCounts.get(s) ?? 0,
        group: getSizeGroup(s),
      })),
    colors: Array.from(colorMap.values()),
    fits: Array.from(fitCounts.entries()).map(([value, count]) => ({
      value,
      label: FIT_LABELS[value] ?? value,
      count,
    })),
    styles: Array.from(styleCounts.entries()).map(([value, count]) => ({
      value,
      label: STYLE_LABELS[value] ?? value,
      count,
    })),
    price_ranges: PRICE_RANGE_OPTIONS,
    in_stock_count: inStockCount,
  };
}

export function applyLocalFiltersAndSort(
  source: Product[],
  filters: CatalogFilterState
): { items: Product[]; total: number; facets: CatalogFacets; bestSellingDataAvailable: boolean } {
  const collectionScoped =
    filters.collection && filters.collection !== 'all'
      ? source.filter((p) => {
          if (filters.collection === 'deals') return p.is_featured_deal;
          if (filters.collection === 'new-drops') return p.is_new_drop;
          if (filters.collection === 'winterwear') {
            return (
              p.collection_tags.includes('winterwear') ||
              p.category === 'outerwear' ||
              p.category === 'knitwear'
            );
          }
          return (
            p.collection_tags.includes(filters.collection ?? '') ||
            p.category === filters.collection
          );
        })
      : source;

  const facets = buildFacetsFromCatalog(collectionScoped, filters.categories);

  const query = filters.search?.trim().toLowerCase() ?? '';
  const priceBand = PRICE_RANGE_OPTIONS.find((r) => r.id === filters.priceRange);
  const minPrice = filters.minPrice ?? priceBand?.min;
  const maxPrice = filters.maxPrice ?? priceBand?.max;

  const filtered = collectionScoped.filter((product) => {
    if (filters.categories.length > 0 && !filters.categories.includes(product.category)) {
      return false;
    }
    if (
      filters.sizes.length > 0 &&
      !filters.sizes.some((size) => product.available_sizes.includes(size))
    ) {
      return false;
    }
    if (
      filters.colors.length > 0 &&
      !filters.colors.some((color) =>
        product.available_colors.some((c) => c.name.toLowerCase() === color.toLowerCase())
      )
    ) {
      return false;
    }
    if (filters.fits && filters.fits.length > 0) {
      const fit = deriveProductFit(product);
      if (!filters.fits.includes(fit)) return false;
    }
    if (filters.styles && filters.styles.length > 0) {
      const style = deriveProductStyle(product);
      if (!filters.styles.includes(style)) return false;
    }
    if (filters.inStockOnly && !isProductInStock(product)) {
      return false;
    }
    if (minPrice !== undefined && product.price_inr < minPrice) {
      return false;
    }
    if (maxPrice !== undefined && product.price_inr > maxPrice) {
      return false;
    }
    if (query) {
      const haystack = [
        product.title,
        product.subtitle,
        product.fabric_spec,
        product.category,
        deriveProductFit(product),
        deriveProductStyle(product),
        ...product.collection_tags,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  const bestSellingDataAvailable = filtered.some(
    (p) => typeof p.total_sold_count === 'number' && p.total_sold_count > 0
  );

  const sorted = [...filtered].sort((a, b) => {
    switch (filters.sort) {
      case 'price_asc':
        return a.price_inr - b.price_inr;
      case 'price_desc':
        return b.price_inr - a.price_inr;
      case 'newest':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      case 'best_selling': {
        if (bestSellingDataAvailable) {
          return (b.total_sold_count ?? 0) - (a.total_sold_count ?? 0);
        }
        return Number(b.is_new_drop) - Number(a.is_new_drop);
      }
      case 'availability': {
        const aIn = Number(isProductInStock(a));
        const bIn = Number(isProductInStock(b));
        if (bIn !== aIn) return bIn - aIn;
        return (getProductTotalStock(b) ?? 0) - (getProductTotalStock(a) ?? 0);
      }
      case 'featured':
      default:
        return Number(b.is_new_drop) - Number(a.is_new_drop);
    }
  });

  const start = Math.max(0, (filters.page - 1) * filters.limit);
  const paged = sorted.slice(start, start + filters.limit);

  return {
    items: paged,
    total: sorted.length,
    facets,
    bestSellingDataAvailable,
  };
}

export async function fetchCatalogProducts(
  filters: CatalogFilterState
): Promise<CatalogListResult> {
  // origin/backend /products currently supports apparel sizes (XXS-XXXL) & featured/newest/price sorts;
  // map unsupported query fields safely while still filtering deterministically on the returned items.
  const backendSizes = filters.sizes.filter((s) => APPAREL_SIZES.has(s));
  const backendSort =
    filters.sort === 'best_selling' || filters.sort === 'availability'
      ? 'featured'
      : filters.sort;

  try {
    const response = await apiClient.get<{
      items: Product[];
      facets?: Partial<CatalogFacets>;
    }>('/products', {
      params: {
        collection: filters.collection,
        category: filters.categories.join(',') || undefined,
        size: backendSizes.join(',') || undefined,
        color: filters.colors.join(',') || undefined,
        min_price: filters.minPrice,
        max_price: filters.maxPrice,
        price_range: filters.priceRange,
        q: filters.search,
        sort: backendSort,
        page: filters.page,
        limit: filters.limit,
      },
    });

    const rawItems = response.data.items ?? [];
    const totalFromServer = response.meta?.total ?? rawItems.length;
    const isPartialServerWindow = totalFromServer > rawItems.length;

    const refined = applyLocalFiltersAndSort(rawItems, {
      ...filters,
      page: 1,
      limit: Math.max(rawItems.length, filters.limit),
    });

    const builtFacets = buildFacetsFromCatalog(rawItems, filters.categories);
    return {
      products: refined.items,
      total: isPartialServerWindow && refined.items.length === rawItems.length ? totalFromServer : refined.total,
      facets: {
        ...builtFacets,
        ...(response.data.facets ?? {}),
        fits: builtFacets.fits,
        styles: builtFacets.styles,
        in_stock_count: builtFacets.in_stock_count,
        price_ranges: PRICE_RANGE_OPTIONS,
      },
      usingFallback: false,
      errorMessage: null,
      bestSellingDataAvailable: refined.bestSellingDataAvailable,
    };
  } catch (err) {
    if (isCustomerQaFixtureModeEnabled()) {
      const local = applyLocalFiltersAndSort(PRODUCT_FIXTURES, filters);
      return {
        products: local.items,
        total: local.total,
        facets: local.facets,
        usingFallback: true,
        errorMessage: null,
        bestSellingDataAvailable: local.bestSellingDataAvailable,
      };
    }
    return {
      products: [],
      total: 0,
      facets: EMPTY_CATALOG_FACETS,
      usingFallback: false,
      errorMessage:
        err instanceof ApiClientError && err.status !== 0
          ? err.message
          : 'Live catalog is currently unavailable. Please retry once the server is reachable.',
      bestSellingDataAvailable: false,
    };
  }
}

export async function searchCatalogSuggestions(
  query: string,
  limit = 6
): Promise<PredictiveSearchResult> {
  const trimmed = query.trim();
  if (!trimmed) {
    return {
      query: '',
      products: [],
      categories: [],
      totalMatches: 0,
      usingFallback: false,
    };
  }

  try {
    const response = await apiClient.get<{
      items?: Product[];
      products?: Product[];
      facets?: { categories?: Array<{ value: GarmentCategory; label: string; count: number }> };
      categories?: Array<{ value: GarmentCategory; label: string; count: number }>;
      totalMatches?: number;
    }>('/products', {
      params: { q: trimmed, limit },
      timeoutMs: 2500,
    });

    const products = response.data.items ?? response.data.products ?? [];
    const totalFromServer = response.meta?.total ?? response.data.totalMatches ?? products.length;
    const derivedCategories =
      response.data.facets?.categories ??
      response.data.categories ??
      buildFacetsFromCatalog(products).categories;

    return {
      query: trimmed,
      products: products.slice(0, limit),
      categories: derivedCategories,
      totalMatches: totalFromServer,
      usingFallback: false,
    };
  } catch (err) {
    if (isCustomerQaFixtureModeEnabled()) {
      const local = applyLocalFiltersAndSort(PRODUCT_FIXTURES, {
        categories: [],
        sizes: [],
        colors: [],
        search: trimmed,
        sort: 'featured',
        page: 1,
        limit,
      });
      const matchedCats = buildFacetsFromCatalog(local.items).categories;
      return {
        query: trimmed,
        products: local.items.slice(0, limit),
        categories: matchedCats,
        totalMatches: local.total,
        usingFallback: true,
        errorMessage: null,
      };
    }
    return {
      query: trimmed,
      products: [],
      categories: [],
      totalMatches: 0,
      usingFallback: false,
      errorMessage:
        err instanceof ApiClientError && err.status !== 0
          ? err.message
          : 'Live search is currently unavailable. Please try again.',
    };
  }
}

export function getRecentSearches(): string[] {
  try {
    const raw = window.localStorage.getItem(RECENT_SEARCHES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((s): s is string => typeof s === 'string' && s.trim().length > 0).slice(0, 6);
  } catch {
    return [];
  }
}

export function saveRecentSearch(query: string): string[] {
  const clean = query.trim();
  if (!clean) return getRecentSearches();
  const next = [clean, ...getRecentSearches().filter((q) => q.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
  try {
    window.localStorage.setItem(RECENT_SEARCHES_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota errors
  }
  return next;
}

export function clearRecentSearches(): void {
  try {
    window.localStorage.removeItem(RECENT_SEARCHES_KEY);
  } catch {
    // Ignore
  }
}

interface BackendDealsResponse {
  items?: Product[];
}

interface BackendDropRecord {
  id: string;
  code: string;
  title: string;
  phase: 'upcoming' | 'live' | 'past';
  launchDateIst: string;
  endDateIst?: string | null;
  campaignBannerUrl?: string | null;
  productIds?: string[];
  preOrderEnabled?: boolean;
  published?: boolean;
}

interface BackendDropsResponse {
  items?: BackendDropRecord[];
}

function adaptProductToDealOffer(product: Product): DealOffer {
  const primaryImg = product.images?.find((img) => img.is_primary) ?? product.images?.[0];
  const compareAt = product.compare_at_price_inr ?? product.price_inr;
  const pctOff =
    compareAt > product.price_inr
      ? Math.round(((compareAt - product.price_inr) / compareAt) * 100)
      : 0;

  return {
    id: product.id,
    code: product.sku_prefix || product.slug.toUpperCase(),
    title: product.title,
    subtitle: product.subtitle || product.fabric_spec,
    badge: product.badge || (product.is_new_drop ? 'NEW DROP' : 'WINTER EDIT'),
    discount_label: pctOff > 0 ? `SAVE ${pctOff}%` : 'CURATED DEAL',
    release_window: product.is_new_drop ? 'LIVE DROP' : 'LIMITED SEASONAL',
    target_route: `/products/${product.slug}`,
    public_id: productImageSource(primaryImg),
    tone: primaryImg?.tone ?? 'navy',
    silhouette: primaryImg?.silhouette ?? 'coat',
    starting_price_inr: product.price_inr,
    mrp_inr: product.compare_at_price_inr ?? undefined,
    fabric_gsm: product.fabric_spec,
    fit_summary: product.fit_type || 'Structured Tailored Silhouette',
    highlights: product.collection_tags?.slice(0, 3) ?? [],
  };
}

function adaptDropRecordToWindow(drop: BackendDropRecord, idx: number): DropWindowItem {
  const formattedLaunch = drop.launchDateIst
    ? new Date(drop.launchDateIst).toLocaleDateString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
    : 'Scheduled Release';

  return {
    id: drop.id,
    schedule: { phase: drop.phase, launch: drop.launchDateIst, end: drop.endDateIst },
    window_code: drop.code || `DROP-${String(idx + 1).padStart(2, '0')}`,
    edition_label:
      drop.phase === 'live'
        ? 'LIVE NOW'
        : drop.phase === 'past'
          ? 'ARCHIVE RELEASE'
          : 'UPCOMING WINDOW',
    title: drop.title,
    category_label: 'CURATED DROP',
    deal_badge: drop.phase === 'past' ? 'COMPLETED' :
      drop.preOrderEnabled ? 'PRE-ORDER OPEN' : drop.phase.toUpperCase(),
    fabric_spec: 'Archive Winterwear Edition',
    fit_notes: 'Tailored VIDEYA Block',
    offer_price_inr: 0,
    mrp_inr: 0,
    release_date_label: formattedLaunch,
    cta_label: drop.phase === 'live' ? 'Shop Live Drop' : 'Explore Collection',
    target_route: '/collections/new-drops',
    public_id: drop.campaignBannerUrl ?? '',
    tone: idx % 2 === 0 ? 'navy' : 'obsidian',
    silhouette: idx % 2 === 0 ? 'coat' : 'jacket',
    available_sizes: ['S', 'M', 'L', 'XL'],
  };
}

export async function fetchDealsPedestal(): Promise<ServiceResult<DealOffer[]>> {
  try {
    const response = await apiClient.get<DealOffer[] | BackendDealsResponse>('/deals');
    const raw = response.data;
    if (Array.isArray(raw)) {
      return {
        data: raw,
        usingFallback: false,
        errorMessage: null,
      };
    }
    if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) {
      return {
        data: raw.items.map(adaptProductToDealOffer),
        usingFallback: false,
        errorMessage: null,
      };
    }
    return {
      data: [],
      usingFallback: false,
      errorMessage: null,
    };
  } catch (err) {
    if (isCustomerQaFixtureModeEnabled()) {
      return {
        data: DEALS_PEDESTAL_FIXTURES,
        usingFallback: true,
        errorMessage: null,
      };
    }
    return {
      data: [],
      usingFallback: false,
      errorMessage:
        err instanceof ApiClientError && err.status !== 0
          ? err.message
          : 'Live winterwear & drop deals are currently unavailable.',
    };
  }
}

export async function fetchUpcomingDropWindows(): Promise<ServiceResult<DropWindowItem[]>> {
  const endpoints = ['/drops/upcoming', '/catalog/drops'];
  let lastError: unknown = null;
  for (const endpoint of endpoints) {
    try {
      const response = await apiClient.get<DropWindowItem[] | BackendDropsResponse>(endpoint);
      const raw = response.data;
      if (Array.isArray(raw)) {
        return {
          data: raw,
          usingFallback: false,
          errorMessage: null,
        };
      }
      if (raw && !Array.isArray(raw) && Array.isArray(raw.items)) {
        return {
          data: raw.items.map(adaptDropRecordToWindow),
          usingFallback: false,
          errorMessage: null,
        };
      }
      return {
        data: [],
        usingFallback: false,
        errorMessage: null,
      };
    } catch (err) {
      lastError = err;
    }
  }
  if (isCustomerQaFixtureModeEnabled()) {
    return {
      data: FLIP_WINDOW_FIXTURES,
      usingFallback: true,
      errorMessage: null,
    };
  }
  return {
    data: [],
    usingFallback: false,
    errorMessage:
      lastError instanceof ApiClientError && lastError.status !== 0
        ? lastError.message
        : 'Release window schedule is currently unavailable.',
  };
}

export async function fetchProductBySlug(slug: string): Promise<ServiceResult<Product | null>> {
  try {
    const response = await apiClient.get<Product>(`/products/${encodeURIComponent(slug)}`);
    return {
      data: response.data ?? null,
      usingFallback: false,
      notFound: !response.data,
      errorMessage: null,
    };
  } catch (err) {
    if (isCustomerQaFixtureModeEnabled()) {
      const match = PRODUCT_FIXTURES.find((item) => item.slug === slug) ?? null;
      return {
        data: match,
        usingFallback: true,
        notFound: !match,
        errorMessage: null,
      };
    }
    if (err instanceof ApiClientError && err.status === 404) {
      return {
        data: null,
        usingFallback: false,
        notFound: true,
        errorMessage: null,
      };
    }
    return {
      data: null,
      usingFallback: false,
      notFound: false,
      errorMessage:
        err instanceof ApiClientError && err.status !== 0
          ? err.message
          : 'Unable to load garment details right now. Please retry.',
    };
  }
}
