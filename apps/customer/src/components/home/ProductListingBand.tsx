import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import { ProductCard } from '@/components/catalog/ProductCard';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';
import type {
  CatalogSortOption,
  GarmentCategory,
  GarmentSize,
  Product,
} from '@/types/catalog';

const CATEGORY_FILTER_TABS: Array<{ value: 'all' | GarmentCategory; label: string }> = [
  { value: 'all', label: 'All Silhouettes' },
  { value: 'tailoring', label: 'Tailoring' },
  { value: 'streetwear', label: 'Streetwear' },
  { value: 'outerwear', label: 'Outerwear' },
  { value: 'trousers', label: 'Trousers' },
  { value: 'knitwear', label: 'Knitwear' },
  { value: 'accessories', label: 'Accessories' },
];

const SORT_OPTIONS: Array<{ value: CatalogSortOption; label: string }> = [
  { value: 'featured', label: 'Featured' },
  { value: 'newest', label: 'Newest Drops' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
];

interface ProductListingBandProps {
  products: Product[];
  loading: boolean;
  selectedCategory: 'all' | GarmentCategory;
  onSelectCategory: (cat: 'all' | GarmentCategory) => void;
  selectedSize?: GarmentSize;
  onClearSize: () => void;
  sort: CatalogSortOption;
  onChangeSort: (sort: CatalogSortOption) => void;
}

export function ProductListingBand({
  products,
  loading,
  selectedCategory,
  onSelectCategory,
  selectedSize,
  onClearSize,
  sort,
  onChangeSort,
}: ProductListingBandProps) {
  const { ref, isVisible } = useRevealOnScroll<HTMLElement>();

  const viewAllParams = new URLSearchParams();
  if (selectedCategory !== 'all') viewAllParams.set('category', selectedCategory);
  if (selectedSize) viewAllParams.set('size', selectedSize);
  const viewAllQuery = viewAllParams.toString();
  const viewAllUrl = viewAllQuery ? `/collections/all?${viewAllQuery}` : '/collections/all';

  const newDropHighlights = products.filter((p) => p.is_new_drop).slice(0, 6);

  return (
    <section
      ref={ref}
      id="ready-catalog"
      aria-labelledby="product-listing-heading"
      className={`bg-[var(--color-ice-blue)] reveal-band ${
        isVisible ? 'reveal-band-visible' : 'reveal-band-hidden'
      }`}
    >
      {/* Editorial Winter Sale Feature Banner */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 pt-10 sm:pt-14">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-[#134371] via-[#134371] to-[#DB0D75] text-white p-5 sm:p-7 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 shadow-md border border-white/15">
          <div className="space-y-1.5 min-w-0">
            <div className="inline-flex items-center gap-2 px-2.5 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold uppercase tracking-[0.16em] rounded-full">
              <Sparkles className="w-3 h-3 shrink-0" />
              WINTER SALE PRIVILEGE
            </div>
            <p className="font-editorial text-lg sm:text-2xl font-bold uppercase tracking-tight text-white">
              Up to 20% Off Outerwear &amp; Architectural Tailoring
            </p>
            <p className="text-xs text-[var(--color-ice-blue)]">
              Seasonal wool coats, sealed trenches &amp; numbered winter drops ready for 24H dispatch.
            </p>
          </div>
          <Link
            to="/collections/deals"
            className="inline-flex items-center gap-2 min-h-[44px] px-5 py-2.5 bg-white hover:bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] font-mono text-xs font-bold uppercase tracking-[0.14em] rounded-full active:scale-95 transition-all shrink-0 shadow-sm"
          >
            Explore Deals <ArrowRight className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
          </Link>
        </div>
      </div>

      {/* Product Listing Container */}
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10 py-10 sm:py-16">
        {/* Heading + Sort Control */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
          <div>
            <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
              NEW DROP // ENGINEERED GARMENTS
            </p>
            <h2
              id="product-listing-heading"
              className="editorial-heading text-3xl sm:text-4xl font-bold text-[var(--color-deep-blue)] uppercase mt-1"
            >
              New Drop &amp; Ready Catalog
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {selectedSize && (
              <button
                type="button"
                onClick={onClearSize}
                className="min-h-[40px] px-4 py-2 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.12em] rounded-full hover:bg-[var(--color-deep-blue)] active:scale-95 transition-all cursor-pointer"
              >
                Size: {selectedSize} ×
              </button>
            )}

            <div className="flex items-center gap-2">
              <label
                htmlFor="home-grid-sort"
                className="eyebrow-label text-[var(--color-deep-blue)]"
              >
                SORT BY
              </label>
              <select
                id="home-grid-sort"
                value={sort}
                onChange={(e) => onChangeSort(e.target.value as CatalogSortOption)}
                className="min-h-[40px] px-3.5 py-2 bg-white border border-[var(--border-strong)] text-xs font-mono uppercase tracking-[0.1em] text-[var(--color-deep-blue)] focus:outline-none focus:border-[var(--color-fuchsia)] rounded-full cursor-pointer"
              >
                {SORT_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Category Filter Tabs (Touch-First Pill Tabs) */}
        <div
          className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-4 mb-6 sm:mb-8 border-b border-[var(--border-subtle)] -mx-4 px-4 sm:mx-0 sm:px-0"
          role="tablist"
          aria-label="Filter collection grid by category"
        >
          {CATEGORY_FILTER_TABS.map((tab) => {
            const active = selectedCategory === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onSelectCategory(tab.value)}
                className={`min-h-[40px] px-4 py-2 font-mono text-xs uppercase tracking-[0.14em] whitespace-nowrap border active:scale-95 transition-all rounded-full cursor-pointer ${
                  active
                    ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-semibold shadow-xs'
                    : 'bg-white border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Mobile Horizontal Snap Carousel for Highlighted New Drops */}
        {!loading &&
          selectedCategory === 'all' &&
          !selectedSize &&
          newDropHighlights.length > 0 && (
            <div className="sm:hidden mb-8">
              <div className="flex items-center justify-between mb-3">
                <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)]">
                  SWIPE NEW DROPS ({newDropHighlights.length})
                </span>
                <Link
                  to="/collections/new-drops"
                  className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] underline underline-offset-4"
                >
                  All New Drops →
                </Link>
              </div>
              <div className="flex gap-3.5 overflow-x-auto no-scrollbar snap-x snap-mandatory -mx-4 px-4 pb-2">
                {newDropHighlights.map((product) => (
                  <div key={`drop-${product.id}`} className="w-[74vw] max-w-[275px] shrink-0 snap-center">
                    <ProductCard product={product} />
                  </div>
                ))}
              </div>
            </div>
          )}

        {/* 2-Column Mobile / 4-Column Desktop Product Grid */}
        {loading ? (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div
                key={idx}
                className="aspect-[4/5] bg-white border border-[var(--border-subtle)] animate-pulse rounded-2xl"
              />
            ))}
          </div>
        ) : products.length === 0 ? (
          <div className="py-16 px-6 text-center bg-white border border-[var(--border-subtle)] rounded-2xl">
            <p className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
              NO SILHOUETTES MATCH
            </p>
            <p className="text-sm text-[var(--ink-secondary)] mt-2">
              No items matched the selected category and size combination.
            </p>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                onClearSize();
              }}
              className="mt-5 min-h-[44px] px-6 py-2.5 bg-[var(--color-deep-blue)] text-white font-mono text-xs uppercase tracking-[0.14em] hover:bg-[var(--color-fuchsia)] active:scale-95 transition-all rounded-full cursor-pointer"
            >
              Reset Grid Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
            {products.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}

        {/* View All CTA */}
        <div className="mt-8 sm:mt-10 flex justify-center">
          <Link
            to={viewAllUrl}
            className="inline-flex items-center gap-2.5 min-h-[48px] px-8 py-3.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.18em] active:scale-95 transition-all rounded-full shadow-sm"
          >
            View All Products ({products.length}) <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      </div>
    </section>
  );
}
