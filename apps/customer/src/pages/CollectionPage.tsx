import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronRight, X } from 'lucide-react';
import { FilterSidebar } from '@/components/catalog/FilterSidebar';
import { MobileFilterDrawer } from '@/components/catalog/MobileFilterDrawer';
import { ProductCard } from '@/components/catalog/ProductCard';
import {
  PRICE_RANGE_OPTIONS,
  fetchCatalogProducts,
} from '@/services/catalogService';
import type {
  CatalogFacets,
  CatalogFilterState,
  CatalogSortOption,
  GarmentCategory,
  GarmentSize,
  Product,
} from '@/types/catalog';

interface CollectionPageProps {
  collectionKey?: string;
  pageTitle?: string;
  pageSubtitle?: string;
}

const VALID_CATEGORIES: GarmentCategory[] = [
  'tailoring',
  'streetwear',
  'outerwear',
  'trousers',
  'knitwear',
  'dresses',
  'accessories',
];

const VALID_SIZES: GarmentSize[] = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];

const SORT_OPTIONS: Array<{ value: CatalogSortOption; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest Drops' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

const COLLECTION_TITLES: Record<string, { title: string; subtitle: string }> = {
  all: {
    title: 'All Garments',
    subtitle: 'Full Drop 04 archive — contemporary tailoring, outerwear, dresses & minimalist streetwear.',
  },
  men: {
    title: 'Men — All Products',
    subtitle: 'Engineered suiting, heavyweight interlock streetwear, and technical transit outerwear.',
  },
  'new-drops': {
    title: 'New Drops // 04',
    subtitle: 'Latest seasonal releases engineered in Japanese wool, sealed gabardine, and Supima cotton.',
  },
  tailoring: {
    title: 'Contemporary Tailoring',
    subtitle: 'Architectural blazers, pleated cavalry twill trousers, and crisp concealed-placket shirting.',
  },
  streetwear: {
    title: 'Minimalist Streetwear',
    subtitle: 'Box-cut 410GSM overshirts, 520GSM organic interlock hoodies, and Cordura cargos.',
  },
  deals: {
    title: 'Deals & Archive Offers',
    subtitle: 'Member privileges and limited release pricing across active VIDEYA capsules.',
  },
  winterwear: {
    title: 'Winterwear Archive // Drop 04',
    subtitle: '420–560 GSM insulated jackets, 520GSM heavy interlock hoodies & 5–12 gauge merino sweaters.',
  },
};

const EMPTY_FACETS: CatalogFacets = {
  categories: [],
  sizes: [],
  colors: [],
  price_ranges: PRICE_RANGE_OPTIONS,
};

function parseCsvParam<T extends string>(raw: string | null, allowed?: readonly T[]): T[] {
  if (!raw) return [];
  const items = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  if (!allowed) return items as T[];
  return items.filter((item): item is T => allowed.includes(item as T));
}

export function CollectionPage({
  collectionKey = 'all',
  pageTitle,
  pageSubtitle,
}: CollectionPageProps) {
  const [searchParams, setSearchParams] = useSearchParams();
  const [products, setProducts] = useState<Product[]>([]);
  const [total, setTotal] = useState(0);
  const [facets, setFacets] = useState<CatalogFacets>(EMPTY_FACETS);
  const [loading, setLoading] = useState(true);
  const [usingFallback, setUsingFallback] = useState(false);

  const filters = useMemo<CatalogFilterState>(() => {
    const sortParam = searchParams.get('sort') as CatalogSortOption | null;
    const validSort = SORT_OPTIONS.some((o) => o.value === sortParam)
      ? (sortParam as CatalogSortOption)
      : 'featured';

    return {
      collection: collectionKey,
      categories: parseCsvParam<GarmentCategory>(
        searchParams.get('category'),
        VALID_CATEGORIES
      ),
      sizes: parseCsvParam<GarmentSize>(searchParams.get('size'), VALID_SIZES),
      colors: parseCsvParam<string>(searchParams.get('color')),
      priceRange: searchParams.get('price') ?? undefined,
      search: searchParams.get('q') ?? undefined,
      sort: validSort,
      page: Number(searchParams.get('page') ?? 1) || 1,
      limit: 24,
    };
  }, [collectionKey, searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);

    fetchCatalogProducts(filters).then((res) => {
      if (!active) return;
      setProducts(res.products);
      setTotal(res.total);
      setFacets(res.facets);
      setUsingFallback(res.usingFallback);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [filters]);

  const updateParams = useCallback(
    (mutator: (next: URLSearchParams) => void) => {
      const next = new URLSearchParams(searchParams);
      mutator(next);
      next.delete('page');
      setSearchParams(next, { replace: true });
    },
    [searchParams, setSearchParams]
  );

  const toggleCsvParam = useCallback(
    (key: string, value: string) => {
      updateParams((next) => {
        const current = parseCsvParam<string>(next.get(key));
        const exists = current.includes(value);
        const updated = exists
          ? current.filter((v) => v !== value)
          : [...current, value];
        if (updated.length > 0) {
          next.set(key, updated.join(','));
        } else {
          next.delete(key);
        }
      });
    },
    [updateParams]
  );

  const handleToggleCategory = useCallback(
    (cat: GarmentCategory) => toggleCsvParam('category', cat),
    [toggleCsvParam]
  );

  const handleToggleSize = useCallback(
    (size: GarmentSize) => toggleCsvParam('size', size),
    [toggleCsvParam]
  );

  const handleToggleColor = useCallback(
    (color: string) => toggleCsvParam('color', color),
    [toggleCsvParam]
  );

  const handleSelectPriceRange = useCallback(
    (rangeId: string | undefined) => {
      updateParams((next) => {
        if (rangeId) {
          next.set('price', rangeId);
        } else {
          next.delete('price');
        }
      });
    },
    [updateParams]
  );

  const handleChangeSort = useCallback(
    (sort: CatalogSortOption) => {
      updateParams((next) => {
        if (sort === 'featured') {
          next.delete('sort');
        } else {
          next.set('sort', sort);
        }
      });
    },
    [updateParams]
  );

  const handleClearSearch = useCallback(() => {
    updateParams((next) => {
      next.delete('q');
    });
  }, [updateParams]);

  const handleClearAll = useCallback(() => {
    setSearchParams(new URLSearchParams(), { replace: true });
  }, [setSearchParams]);

  const collectionMeta = COLLECTION_TITLES[collectionKey] ?? COLLECTION_TITLES.all;
  const resolvedTitle = pageTitle ?? collectionMeta.title;
  const resolvedSubtitle = pageSubtitle ?? collectionMeta.subtitle;

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [
    ...filters.categories.map((cat) => ({
      key: `cat-${cat}`,
      label: `Category: ${cat}`,
      onRemove: () => handleToggleCategory(cat),
    })),
    ...filters.sizes.map((size) => ({
      key: `size-${size}`,
      label: `Size: ${size}`,
      onRemove: () => handleToggleSize(size),
    })),
    ...filters.colors.map((color) => ({
      key: `color-${color}`,
      label: `Color: ${color}`,
      onRemove: () => handleToggleColor(color),
    })),
    ...(filters.priceRange
      ? [
          {
            key: `price-${filters.priceRange}`,
            label:
              PRICE_RANGE_OPTIONS.find((r) => r.id === filters.priceRange)?.label ??
              filters.priceRange,
            onRemove: () => handleSelectPriceRange(undefined),
          },
        ]
      : []),
    ...(filters.search
      ? [
          {
            key: 'search-q',
            label: `Search: "${filters.search}"`,
            onRemove: handleClearSearch,
          },
        ]
      : []),
  ];

  return (
    <main className="min-h-screen bg-[var(--color-ice-blue)] pb-20 lg:pb-16">
      {/* Collection Header Banner */}
      <div className="bg-[var(--color-deep-blue)] text-white border-b border-white/15">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
          {/* Breadcrumb */}
          <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)] mb-3">
            <Link to="/" className="hover:text-white transition-colors">
              Home
            </Link>
            <ChevronRight className="w-3 h-3" />
            <Link to="/collections/all" className="hover:text-white transition-colors">
              Collections
            </Link>
            <ChevronRight className="w-3 h-3" />
            <span className="text-white">{resolvedTitle}</span>
          </nav>

          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h1 className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-white uppercase">
                {resolvedTitle}
              </h1>
              <p className="text-xs sm:text-sm text-[var(--color-ice-blue)] mt-2 max-w-2xl">
                {resolvedSubtitle}
              </p>
            </div>

            <div className="flex items-center gap-3">
              {usingFallback && (
                <span className="px-2.5 py-1 bg-white/10 border border-white/25 font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--color-ice-blue)] rounded-arch">
                  CONTRACT FIXTURE CATALOG
                </span>
              )}
              <span className="px-3 py-1.5 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold tracking-[0.14em] uppercase rounded-arch">
                {total} {total === 1 ? 'ITEM' : 'ITEMS'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Collection Layout */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8">
        {/* Top Toolbar: Active Filter Chips + Desktop Sort Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 mb-6 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            {activeChips.length === 0 ? (
              <span className="font-mono text-xs text-[var(--color-deep-blue)] uppercase tracking-[0.12em]">
                Showing all {total} architectural silhouettes
              </span>
            ) : (
              <>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 bg-white border border-[var(--color-deep-blue)]/30 hover:border-[var(--color-fuchsia)] text-xs font-mono uppercase tracking-[0.08em] text-[var(--color-deep-blue)] transition-colors rounded-arch"
                  >
                    <span>{chip.label}</span>
                    <X className="w-3 h-3 text-[var(--color-fuchsia)]" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="px-2 py-1 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-fuchsia)] hover:underline"
                >
                  Clear All
                </button>
              </>
            )}
          </div>

          {/* Desktop SORT BY Selector */}
          <div className="hidden lg:flex items-center gap-2.5 shrink-0">
            <label
              htmlFor="catalog-sort-select"
              className="eyebrow-label text-[var(--color-deep-blue)]"
            >
              SORT BY
            </label>
            <select
              id="catalog-sort-select"
              value={filters.sort}
              onChange={(e) => handleChangeSort(e.target.value as CatalogSortOption)}
              className="px-3 py-2 bg-white border border-[var(--border-strong)] text-xs font-mono uppercase tracking-[0.1em] text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)] rounded-arch cursor-pointer"
            >
              {SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Content Split: Sticky Sidebar + Responsive 2-col / 4-col Product Grid */}
        <div className="flex gap-8 items-start">
          <FilterSidebar
            facets={facets}
            filters={filters}
            onToggleCategory={handleToggleCategory}
            onToggleSize={handleToggleSize}
            onToggleColor={handleToggleColor}
            onSelectPriceRange={handleSelectPriceRange}
            onClearAll={handleClearAll}
          />

          <div className="flex-1 min-w-0">
            {loading ? (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-4 sm:gap-5">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-arch"
                  />
                ))}
              </div>
            ) : products.length === 0 ? (
              <div className="py-20 px-6 text-center bg-white border border-[var(--border-subtle)] rounded-arch">
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">ZERO MATCHES</p>
                <h2 className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-2">
                  No garments match these parameters
                </h2>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-2 max-w-md mx-auto">
                  Adjust or clear your active category, size, color, or INR price filters to inspect the full VIDEYA collection.
                </p>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="mt-6 px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] transition-colors rounded-arch"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
                {products.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom SORT | FILTER Bar & Drawer */}
      <MobileFilterDrawer
        facets={facets}
        filters={filters}
        sortOptions={SORT_OPTIONS}
        onChangeSort={handleChangeSort}
        onToggleCategory={handleToggleCategory}
        onToggleSize={handleToggleSize}
        onToggleColor={handleToggleColor}
        onSelectPriceRange={handleSelectPriceRange}
        onClearAll={handleClearAll}
      />
    </main>
  );
}
