import {
  DEALS_PEDESTAL_FIXTURES,
  FLIP_WINDOW_FIXTURES,
  PRODUCT_FIXTURES,
} from '@/data/catalogFixtures';
import { apiClient } from '@/lib/apiClient';
import type {
  CatalogFacets,
  CatalogFilterState,
  CatalogListResult,
  DealOffer,
  DropWindowItem,
  GarmentCategory,
  GarmentSize,
  Product,
  ServiceResult,
} from '@/types/catalog';

const CATEGORY_LABELS: Record<GarmentCategory, string> = {
  tailoring: 'Tailoring',
  streetwear: 'Streetwear',
  outerwear: 'Outerwear',
  trousers: 'Trousers',
  knitwear: 'Knitwear',
  dresses: 'Dresses',
  accessories: 'Accessories & Footwear',
};

export const PRICE_RANGE_OPTIONS: CatalogFacets['price_ranges'] = [
  { id: 'under-10000', label: 'Under ₹10,000', min: 0, max: 9999 },
  { id: '10000-20000', label: '₹10,000 – ₹20,000', min: 10000, max: 20000 },
  { id: 'above-20000', label: 'Above ₹20,000', min: 20001 },
];

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(amount);
}

function buildFacetsFromCatalog(products: Product[]): CatalogFacets {
  const catCounts = new Map<GarmentCategory, number>();
  const sizeCounts = new Map<GarmentSize, number>();
  const colorMap = new Map<string, { name: string; hex: string; count: number }>();

  products.forEach((product) => {
    catCounts.set(product.category, (catCounts.get(product.category) ?? 0) + 1);
    product.available_sizes.forEach((size) => {
      sizeCounts.set(size, (sizeCounts.get(size) ?? 0) + 1);
    });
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
  const orderedSizes: GarmentSize[] = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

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
      })),
    colors: Array.from(colorMap.values()),
    price_ranges: PRICE_RANGE_OPTIONS,
  };
}

function applyLocalFiltersAndSort(
  source: Product[],
  filters: CatalogFilterState
): { items: Product[]; total: number; facets: CatalogFacets } {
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

  const facets = buildFacetsFromCatalog(collectionScoped);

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
    if (minPrice !== undefined && product.price_inr < minPrice) {
      return false;
    }
    if (maxPrice !== undefined && product.price_inr > maxPrice) {
      return false;
    }
    if (query) {
      const haystack = `${product.title} ${product.subtitle} ${product.fabric_spec} ${product.category}`.toLowerCase();
      if (!haystack.includes(query)) {
        return false;
      }
    }
    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    switch (filters.sort) {
      case 'price_asc':
        return a.price_inr - b.price_inr;
      case 'price_desc':
        return b.price_inr - a.price_inr;
      case 'newest':
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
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
  };
}

export async function fetchCatalogProducts(
  filters: CatalogFilterState
): Promise<CatalogListResult> {
  try {
    const response = await apiClient.get<{
      items: Product[];
      facets?: CatalogFacets;
    }>('/products', {
      params: {
        collection: filters.collection,
        category: filters.categories.join(',') || undefined,
        size: filters.sizes.join(',') || undefined,
        color: filters.colors.join(',') || undefined,
        min_price: filters.minPrice,
        max_price: filters.maxPrice,
        price_range: filters.priceRange,
        q: filters.search,
        sort: filters.sort,
        page: filters.page,
        limit: filters.limit,
      },
    });

    const items = response.data.items ?? [];
    return {
      products: items,
      total: response.meta?.total ?? items.length,
      facets: response.data.facets ?? buildFacetsFromCatalog(items),
      usingFallback: false,
    };
  } catch {
    // Graceful contract-fixture fallback when offline or backend route is pending
    const local = applyLocalFiltersAndSort(PRODUCT_FIXTURES, filters);
    return {
      products: local.items,
      total: local.total,
      facets: local.facets,
      usingFallback: true,
    };
  }
}

export async function fetchDealsPedestal(): Promise<ServiceResult<DealOffer[]>> {
  try {
    const response = await apiClient.get<DealOffer[]>('/deals');
    return {
      data: response.data,
      usingFallback: false,
    };
  } catch {
    return {
      data: DEALS_PEDESTAL_FIXTURES,
      usingFallback: true,
    };
  }
}

export async function fetchUpcomingDropWindows(): Promise<ServiceResult<DropWindowItem[]>> {
  try {
    const response = await apiClient.get<DropWindowItem[]>('/drops/upcoming');
    return {
      data: response.data,
      usingFallback: false,
    };
  } catch {
    return {
      data: FLIP_WINDOW_FIXTURES,
      usingFallback: true,
    };
  }
}

export async function fetchProductBySlug(slug: string): Promise<ServiceResult<Product | null>> {
  try {
    const response = await apiClient.get<Product>(`/products/${encodeURIComponent(slug)}`);
    return {
      data: response.data,
      usingFallback: false,
    };
  } catch {
    const match = PRODUCT_FIXTURES.find((item) => item.slug === slug) ?? null;
    return {
      data: match,
      usingFallback: true,
    };
  }
}
