import { productImageSource } from '@/types/catalog';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Clock, Search, Trash2 } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import {
  POPULAR_SEARCH_TERMS,
  clearRecentSearches,
  formatInr,
  getRecentSearches,
  searchCatalogSuggestions,
} from '@/services/catalogService';
import type { PredictiveSearchResult } from '@/types/catalog';

interface PredictiveSearchDropdownProps {
  query: string;
  open: boolean;
  onSelectDestination: (executedQuery?: string) => void;
  onPickQueryText: (q: string) => void;
  activeIndex: number;
  className?: string;
}

export function PredictiveSearchDropdown({
  query,
  open,
  onSelectDestination,
  onPickQueryText,
  activeIndex,
  className = '',
}: PredictiveSearchDropdownProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PredictiveSearchResult | null>(null);
  const [recent, setRecent] = useState<string[]>(() => getRecentSearches());

  const trimmed = query.trim();

  useEffect(() => {
    if (!open) return;
    setRecent(getRecentSearches());
  }, [open]);

  useEffect(() => {
    if (!open || !trimmed) {
      setResult(null);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);
    const timer = window.setTimeout(() => {
      searchCatalogSuggestions(trimmed, 5).then((res) => {
        if (!active) return;
        setResult(res);
        setLoading(false);
      });
    }, 200);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, trimmed]);

  if (!open) return null;

  return (
    <div
      role="region"
      aria-label="Predictive search suggestions"
      className={`bg-white border border-[var(--border-strong)] rounded-2xl deck-elevation overflow-hidden text-[var(--color-deep-blue)] ${className}`}
    >
      {!trimmed ? (
        <div className="p-4 space-y-4">
          {recent.length > 0 && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)] inline-flex items-center gap-1.5">
                  <Clock className="w-3 h-3" /> Recent Searches
                </p>
                <button
                  type="button"
                  onClick={() => {
                    clearRecentSearches();
                    setRecent([]);
                  }}
                  className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--color-fuchsia)] hover:underline cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Clear
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {recent.map((item) => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => onPickQueryText(item)}
                    className="min-h-[34px] px-3 py-1 bg-[var(--color-ice-blue)]/45 hover:bg-[var(--color-deep-blue)] hover:text-white rounded-full font-mono text-[11px] transition-colors cursor-pointer"
                  >
                    {item}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-fuchsia)]">
              Popular Silhouettes
            </p>
            <div className="flex flex-wrap gap-1.5">
              {POPULAR_SEARCH_TERMS.map((term) => (
                <button
                  key={term.query}
                  type="button"
                  onClick={() => onPickQueryText(term.query)}
                  className="min-h-[34px] px-3 py-1 bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-full font-mono text-[11px] text-[var(--color-deep-blue)] transition-colors cursor-pointer"
                >
                  {term.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      ) : loading ? (
        <div className="p-5 font-mono text-xs text-[var(--ink-muted)] uppercase tracking-[0.12em]">
          Searching archive for &ldquo;{trimmed}&rdquo;...
        </div>
      ) : result?.errorMessage ? (
        <div role="alert" className="p-5 text-center space-y-2">
          <p className="font-mono text-xs font-semibold uppercase text-[var(--color-fuchsia)]">
            Search unavailable
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            {result.errorMessage}
          </p>
        </div>
      ) : result && result.products.length === 0 ? (
        <div className="p-5 text-center space-y-2">
          <p className="font-mono text-xs font-semibold uppercase text-[var(--color-fuchsia)]">
            No matching pieces
          </p>
          <p className="text-xs text-[var(--ink-muted)]">
            Try searching &ldquo;blazer&rdquo;, &ldquo;merino&rdquo;, &ldquo;trouser&rdquo;, or &ldquo;hoodie&rdquo;.
          </p>
        </div>
      ) : (
        result && (
          <div>
            {/* Matching Category Quick Pills */}
            {result.categories.length > 0 && (
              <div className="px-4 py-2.5 bg-[var(--color-ice-blue)]/35 border-b border-[var(--border-subtle)] flex items-center gap-2 overflow-x-auto no-scrollbar">
                <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)] shrink-0">
                  CATEGORIES:
                </span>
                {result.categories.map((cat) => (
                  <Link
                    key={cat.value}
                    to={`/collections/all?category=${cat.value}`}
                    onClick={() => onSelectDestination(trimmed)}
                    className="px-2.5 py-1 bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] rounded-full font-mono text-[10px] uppercase shrink-0"
                  >
                    {cat.label} ({cat.count})
                  </Link>
                ))}
              </div>
            )}

            {/* Instant Product Results */}
            <div className="divide-y divide-[var(--border-subtle)] max-h-[320px] overflow-y-auto">
              {result.products.map((product, idx) => {
                const img = product.images.find((i) => i.is_primary) ?? product.images[0];
                const isKeyboardActive = idx === activeIndex;
                return (
                  <Link
                    key={product.id}
                    to={`/products/${product.slug}`}
                    onClick={() => onSelectDestination(trimmed)}
                    className={`flex items-center gap-3 p-3 transition-colors ${
                      isKeyboardActive
                        ? 'bg-[var(--color-ice-blue)]/55'
                        : 'hover:bg-[var(--color-ice-blue)]/30'
                    }`}
                  >
                    <div className="w-11 h-14 bg-[var(--color-ice-blue)]/35 rounded-lg overflow-hidden shrink-0">
                      <CloudinaryImage
                        publicId={productImageSource(img)}
                        alt={product.title}
                        className="w-full h-full object-cover"
                        fallbackSpec={{
                          title: product.title,
                          code: product.sku_prefix,
                          tone: img?.tone ?? 'navy',
                          silhouette: img?.silhouette ?? 'blazer',
                        }}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-editorial text-xs sm:text-sm font-bold text-[var(--color-deep-blue)] truncate">
                        {product.title}
                      </p>
                      <p className="font-mono text-[10px] uppercase text-[var(--ink-muted)] truncate">
                        {product.category} · {product.subtitle}
                      </p>
                    </div>
                    <span className="font-mono text-xs font-bold text-[var(--color-deep-blue)] shrink-0">
                      {formatInr(product.price_inr)}
                    </span>
                  </Link>
                );
              })}
            </div>

            <Link
              to={`/collections/all?q=${encodeURIComponent(trimmed)}`}
              onClick={() => onSelectDestination(trimmed)}
              className="flex items-center justify-between px-4 py-3 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Search className="w-3.5 h-3.5" />
                View all {result.totalMatches} {result.totalMatches === 1 ? 'result' : 'results'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )
      )}
    </div>
  );
}
