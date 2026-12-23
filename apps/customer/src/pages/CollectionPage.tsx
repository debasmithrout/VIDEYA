import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AlertCircle, ChevronLeft, ChevronRight, X } from 'lucide-react';
import { FilterSidebar } from '@/components/catalog/FilterSidebar';
import { MobileFilterDrawer } from '@/components/catalog/MobileFilterDrawer';
import { ProductCard } from '@/components/catalog/ProductCard';
import {
  CATALOG_SORT_OPTIONS,
  FIT_LABELS,
  PRICE_RANGE_OPTIONS,
  STYLE_LABELS,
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

const VALID_SIZES: GarmentSize[] = [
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

const COLLECTION_TITLES: Record<string, { title: string; subtitle: string }> = {
  all: {
    title: 'All Garments',
    subtitle: 'Full seasonal archive — contemporary tailoring, outerwear, dresses & minimalist streetwear.',
  },
  men: {
    title: 'Men — All Products',
    subtitle: 'Engineered suiting, heavyweight interlock streetwear, and technical transit outerwear.',
  },
  'new-drops': {
    title: 'New Drops',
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
    title: 'Winterwear Archive',
    subtitle: '420–560 GSM insulated jackets, 520GSM heavy interlock hoodies & 5–12 gauge merino sweaters.',
  },
};

const EMPTY_FACETS: CatalogFacets = {
  categories: [],
  sizes: [],
  colors: [],
  fits: [],
  styles: [],
  price_ranges: PRICE_RANGE_OPTIONS,
  in_stock_count: 0,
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
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [bestSellingDataAvailable, setBestSellingDataAvailable] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const filters = useMemo<CatalogFilterState>(() => {
    const sortParam = searchParams.get('sort') as CatalogSortOption | null;
    const validSort = CATALOG_SORT_OPTIONS.some((o) => o.value === sortParam)
      ? (sortParam as CatalogSortOption)
      : 'featured';

    const minRaw = searchParams.get('min_price');
    const maxRaw = searchParams.get('max_price');
    const minPrice = minRaw && Number.isFinite(Number(minRaw)) ? Number(minRaw) : undefined;
    const maxPrice = maxRaw && Number.isFinite(Number(maxRaw)) ? Number(maxRaw) : undefined;

    return {
      collection: collectionKey,
      categories: parseCsvParam<GarmentCategory>(searchParams.get('category'), VALID_CATEGORIES),
      sizes: parseCsvParam<GarmentSize>(searchParams.get('size'), VALID_SIZES),
      colors: parseCsvParam<string>(searchParams.get('color')),
      fits: parseCsvParam<string>(searchParams.get('fit')),
      styles: parseCsvParam<string>(searchParams.get('style')),
      inStockOnly: searchParams.get('in_stock') === 'true',
      priceRange: searchParams.get('price') ?? undefined,
      minPrice,
      maxPrice,
      search: searchParams.get('q') ?? undefined,
      sort: validSort,
      page: Math.max(1, Number(searchParams.get('page') ?? 1) || 1),
      limit: 12,
    };
  }, [collectionKey, searchParams]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setErrorMessage(null);

    fetchCatalogProducts(filters)
      .then((res) => {
        if (!active) return;
        setProducts(res.products);
        setTotal(res.total);
        setFacets(res.facets);
        setUsingFallback(res.usingFallback);
        setErrorMessage(res.errorMessage ?? null);
        setBestSellingDataAvailable(Boolean(res.bestSellingDataAvailable));
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setErrorMessage('Unable to load products right now. Please retry.');
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [filters, retryNonce]);

  const updateParams = useCallback(
    (mutator: (next: URLSearchParams) => void, resetPage = true) => {
      const next = new URLSearchParams(searchParams);
      mutator(next);
      if (resetPage) {
        next.delete('page');
      }
      // Push URL history entry so browser back/forward preserves filter state cleanly
      setSearchParams(next);
    },
    [searchParams, setSearchParams]
  );

  const toggleCsvParam = useCallback(
    (key: string, value: string) => {
      updateParams((next) => {
        const current = parseCsvParam<string>(next.get(key));
        const exists = current.includes(value);
        const updated = exists ? current.filter((v) => v !== value) : [...current, value];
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

  const handleToggleFit = useCallback(
    (fit: string) => toggleCsvParam('fit', fit),
    [toggleCsvParam]
  );

  const handleToggleStyle = useCallback(
    (style: string) => toggleCsvParam('style', style),
    [toggleCsvParam]
  );

  const handleToggleInStockOnly = useCallback(() => {
    updateParams((next) => {
      if (next.get('in_stock') === 'true') {
        next.delete('in_stock');
      } else {
        next.set('in_stock', 'true');
      }
    });
  }, [updateParams]);

  const handleSelectPriceRange = useCallback(
    (rangeId: string | undefined) => {
      updateParams((next) => {
        next.delete('min_price');
        next.delete('max_price');
        if (rangeId) {
          next.set('price', rangeId);
        } else {
          next.delete('price');
        }
      });
    },
    [updateParams]
  );

  const handleApplyCustomPrice = useCallback(
    (min?: number, max?: number) => {
      updateParams((next) => {
        next.delete('price');
        if (min !== undefined) {
          next.set('min_price', String(min));
        } else {
          next.delete('min_price');
        }
        if (max !== undefined) {
          next.set('max_price', String(max));
        } else {
          next.delete('max_price');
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

  const handlePageChange = useCallback(
    (nextPage: number) => {
      updateParams((next) => {
        if (nextPage <= 1) {
          next.delete('page');
        } else {
          next.set('page', String(nextPage));
        }
      }, false);
    },
    [updateParams]
  );

  const handleClearSearch = useCallback(() => {
    updateParams((next) => {
      next.delete('q');
    });
  }, [updateParams]);

  const handleClearAll = useCallback(() => {
    setSearchParams(new URLSearchParams());
  }, [setSearchParams]);

  const collectionMeta = COLLECTION_TITLES[collectionKey] ?? COLLECTION_TITLES.all;
  const resolvedTitle = pageTitle ?? collectionMeta.title;
  const resolvedSubtitle = pageSubtitle ?? collectionMeta.subtitle;
  const totalPages = Math.max(1, Math.ceil(total / filters.limit));

  const activeChips: Array<{ key: string; label: string; onRemove: () => void }> = [
    ...(filters.inStockOnly
      ? [{ key: 'in-stock', label: 'In Stock Only', onRemove: handleToggleInStockOnly }]
      : []),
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
    ...(filters.fits ?? []).map((fit) => ({
      key: `fit-${fit}`,
      label: `Fit: ${FIT_LABELS[fit] ?? fit}`,
      onRemove: () => handleToggleFit(fit),
    })),
    ...(filters.styles ?? []).map((st) => ({
      key: `style-${st}`,
      label: `Style: ${STYLE_LABELS[st] ?? st}`,
      onRemove: () => handleToggleStyle(st),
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
    ...(filters.minPrice !== undefined || filters.maxPrice !== undefined
      ? [
          {
            key: 'custom-price',
            label: `Price: ${filters.minPrice !== undefined ? `₹${filters.minPrice}` : '₹0'} – ${
              filters.maxPrice !== undefined ? `₹${filters.maxPrice}` : 'Any'
            }`,
            onRemove: () => handleApplyCustomPrice(undefined, undefined),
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
    <main className="vd-collection min-h-screen bg-[var(--color-ice-blue)] pb-24 lg:pb-16">
      {/* Collection Header Banner */}
      <div className="bg-[var(--color-deep-blue)] text-white border-b border-white/15">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8 sm:py-10">
          <nav
            aria-label="Breadcrumb"
            className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-ice-blue)] mb-3"
          >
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
                <span className="px-2.5 py-1 bg-white/10 border border-white/25 font-mono text-[10px] tracking-[0.14em] uppercase text-[var(--color-ice-blue)] rounded-full">
                  CONTRACT FIXTURE CATALOG
                </span>
              )}
              <span className="px-3.5 py-1.5 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold tracking-[0.14em] uppercase rounded-full">
                {total} {total === 1 ? 'ITEM' : 'ITEMS'}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Main Collection Layout */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-8">
        {/* Top Toolbar: Active Filter Chips + Desktop Sort Selector */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 mb-6 border-b border-[var(--border-subtle)]">
          <div className="flex flex-wrap items-center gap-2">
            {activeChips.length === 0 ? (
              <span className="font-mono text-xs text-[var(--color-deep-blue)] uppercase tracking-[0.12em]">
                Showing {products.length} of {total} architectural silhouettes
              </span>
            ) : (
              <>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    onClick={chip.onRemove}
                    className="inline-flex items-center gap-1.5 min-h-[34px] px-3 py-1 bg-white border border-[var(--color-deep-blue)]/30 hover:border-[var(--color-fuchsia)] text-xs font-mono uppercase tracking-[0.08em] text-[var(--color-deep-blue)] transition-colors rounded-full cursor-pointer"
                  >
                    <span>{chip.label}</span>
                    <X className="w-3 h-3 text-[var(--color-fuchsia)]" />
                  </button>
                ))}
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="min-h-[34px] px-3 py-1 font-mono text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-fuchsia)] hover:underline cursor-pointer"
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
            <select data-glass-sort=""
              id="catalog-sort-select"
              value={filters.sort}
              onChange={(e) => handleChangeSort(e.target.value as CatalogSortOption)}
              className="min-h-[40px] px-3.5 py-2 bg-white border border-[var(--border-strong)] text-xs font-mono uppercase tracking-[0.1em] text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)] rounded-full cursor-pointer"
            >
              {CATALOG_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {filters.sort === 'best_selling' && !bestSellingDataAvailable && (
          <div className="mb-5 px-4 py-2.5 bg-white border border-[var(--border-subtle)] rounded-xl text-xs text-[var(--ink-secondary)]">
            Live order sales metrics are not yet connected in this environment; items follow catalog highlight order rather than fabricated popularity scores.
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="mb-6 p-4 bg-white border border-[var(--color-fuchsia)] rounded-2xl flex flex-wrap items-center justify-between gap-3 text-xs text-[var(--color-deep-blue)]"
          >
            <div className="flex items-center gap-3">
              <AlertCircle className="w-4 h-4 text-[var(--color-fuchsia)] shrink-0" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setRetryNonce((n) => n + 1)}
              className="min-h-[36px] px-4 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer"
            >
              Retry
            </button>
          </div>
        )}

        {/* Content Split: Sticky Sidebar + Responsive Product Grid */}
        <div className="flex gap-8 items-start">
          <FilterSidebar
            facets={facets}
            filters={filters}
            onToggleCategory={handleToggleCategory}
            onToggleSize={handleToggleSize}
            onToggleColor={handleToggleColor}
            onToggleFit={handleToggleFit}
            onToggleStyle={handleToggleStyle}
            onToggleInStockOnly={handleToggleInStockOnly}
            onSelectPriceRange={handleSelectPriceRange}
            onApplyCustomPrice={handleApplyCustomPrice}
            onClearAll={handleClearAll}
          />

          <div className="flex-1 min-w-0 space-y-8">
            {loading ? (
                <div role="status" aria-label="Loading collection" className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-5">
                {Array.from({ length: 8 }).map((_, idx) => (
                  <div
                    key={idx}
                    className="aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-2xl"
                  />
                ))}
              </div>
            ) : errorMessage && products.length === 0 ? (
              <div className="py-16 px-6 text-center bg-white border border-[var(--border-strong)] rounded-2xl">
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">CATALOG UNAVAILABLE</p>
                <h2 className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-2">
                  Unable to load live garments
                </h2>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-2 max-w-md mx-auto">
                  {errorMessage}
                </p>
                <button
                  type="button"
                  onClick={() => setRetryNonce((n) => n + 1)}
                  className="mt-6 min-h-[44px] px-6 py-3 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] transition-colors rounded-full cursor-pointer"
                >
                  Retry Loading Catalog
                </button>
              </div>
            ) : products.length === 0 ? (
              <div className="py-16 px-6 text-center bg-white border border-[var(--border-subtle)] rounded-2xl">
                <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">ZERO MATCHES</p>
                <h2 className="font-editorial text-2xl font-bold text-[var(--color-deep-blue)] mt-2">
                  No garments match these parameters
                </h2>
                <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-2 max-w-md mx-auto">
                  Adjust or clear your active category, size, fit, style, color, or INR price filters to inspect the full VIDEYA collection.
                </p>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="mt-6 min-h-[44px] px-6 py-3 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] transition-colors rounded-full cursor-pointer"
                >
                  Reset All Filters
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-3 sm:gap-5">
                  {products.map((product) => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>

                {totalPages > 1 && (
                  <nav
                    aria-label="Collection pagination"
                    className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-center gap-3"
                  >
                    <button
                      type="button"
                      disabled={filters.page <= 1}
                      onClick={() => handlePageChange(filters.page - 1)}
                      className="min-h-[44px] px-4 py-2 bg-white border border-[var(--border-strong)] rounded-full font-mono text-xs uppercase text-[var(--color-deep-blue)] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <ChevronLeft className="w-4 h-4" /> Prev
                    </button>
                    <span className="font-mono text-xs text-[var(--color-deep-blue)]">
                      Page {filters.page} of {totalPages}
                    </span>
                    <button
                      type="button"
                      disabled={filters.page >= totalPages}
                      onClick={() => handlePageChange(filters.page + 1)}
                      className="min-h-[44px] px-4 py-2 bg-white border border-[var(--border-strong)] rounded-full font-mono text-xs uppercase text-[var(--color-deep-blue)] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                    >
                      Next <ChevronRight className="w-4 h-4" />
                    </button>
                  </nav>
                )}
              </>
            )}
          </div>
        </div>
      </div>

      {/* Mobile Sticky Bottom SORT | FILTER Bar & Drawer */}
      <MobileFilterDrawer
        facets={facets}
        filters={filters}
        totalResults={total}
        sortOptions={CATALOG_SORT_OPTIONS}
        onChangeSort={handleChangeSort}
        onToggleCategory={handleToggleCategory}
        onToggleSize={handleToggleSize}
        onToggleColor={handleToggleColor}
        onToggleFit={handleToggleFit}
        onToggleStyle={handleToggleStyle}
        onToggleInStockOnly={handleToggleInStockOnly}
        onSelectPriceRange={handleSelectPriceRange}
        onApplyCustomPrice={handleApplyCustomPrice}
        onClearAll={handleClearAll}
      />
    </main>
  );
}
