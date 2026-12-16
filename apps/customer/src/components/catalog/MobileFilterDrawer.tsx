import { useDialogFocus } from '@/lib/useDialogFocus';
import { useEffect, useState } from 'react';
import { ArrowUpDown, SlidersHorizontal, X } from 'lucide-react';
import { FilterControls, type FilterControlsProps } from '@/components/catalog/FilterSidebar';
import type { CatalogSortOption } from '@/types/catalog';

interface MobileFilterDrawerProps extends FilterControlsProps {
  sortOptions: Array<{ value: CatalogSortOption; label: string }>;
  onChangeSort: (sort: CatalogSortOption) => void;
  totalResults: number;
}

export function MobileFilterDrawer({
  facets,
  filters,
  sortOptions,
  totalResults,
  onChangeSort,
  onToggleCategory,
  onToggleSize,
  onToggleColor,
  onToggleFit,
  onToggleStyle,
  onToggleInStockOnly,
  onSelectPriceRange,
  onApplyCustomPrice,
  onClearAll,
}: MobileFilterDrawerProps) {
  const [sheet, setSheet] = useState<'filter' | 'sort' | null>(null);
  const dialog = useDialogFocus(Boolean(sheet));

  useEffect(() => {
    if (!sheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    const desktop = window.matchMedia('(min-width: 64rem)');
    const closeWide = () => {
      if (desktop.matches) setSheet(null);
    };
    desktop.addEventListener('change', closeWide);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      desktop.removeEventListener('change', closeWide);
    };
  }, [sheet]);

  const activeFilterCount =
    filters.categories.length +
    filters.sizes.length +
    filters.colors.length +
    (filters.fits?.length ?? 0) +
    (filters.styles?.length ?? 0) +
    (filters.inStockOnly ? 1 : 0) +
    (filters.priceRange ? 1 : 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0);

  return (
    <>
      {/* Keep the controls in the layout above the results. */}
      <div className="lg:hidden sticky top-14 sm:top-16 mb-4 z-30 bg-[var(--color-deep-blue)] text-white border-t border-white/20 grid grid-cols-2 divide-x divide-white/15">
        <button
          type="button"
          onClick={() => setSheet('sort')}
          className="min-h-[46px] py-3 px-4 flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-[0.16em] active:bg-[var(--color-fuchsia)] cursor-pointer"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
          SORT
        </button>

        <button
          type="button"
          onClick={() => setSheet('filter')}
          className="min-h-[46px] py-3 px-4 flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-[0.16em] active:bg-[var(--color-fuchsia)] cursor-pointer"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
          FILTER {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
        </button>
      </div>

      {/* Modal Bottom Sheet */}
      {sheet && (
        <div
          ref={dialog}
          className="lg:hidden fixed inset-0 z-[85] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={sheet === 'sort' ? 'Sort collection' : 'Filter garments'}
        >
          <div
            className="fixed inset-0 bg-[var(--color-deep-blue)]/60 backdrop-blur-xs"
            onClick={() => setSheet(null)}
          />

          <div className="relative z-10 bg-[var(--color-ice-blue)] max-h-[85dvh] flex flex-col border-t border-[var(--border-strong)] rounded-t-2xl animate-sheet-up">
            <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between rounded-t-2xl">
              <div className="flex items-center gap-2">
                <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em]">
                  {sheet === 'sort' ? 'SORT COLLECTION' : 'FILTER GARMENTS'}
                </span>
                {sheet === 'filter' && (
                  <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-bold rounded-full">
                    {totalResults} {totalResults === 1 ? 'ITEM' : 'ITEMS'}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSheet(null)}
                aria-label="Close drawer"
                className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-full text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 sm:p-5">
              {sheet === 'sort' ? (
                <div className="space-y-2">
                  {sortOptions.map((opt) => {
                    const active = filters.sort === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => {
                          onChangeSort(opt.value);
                          setSheet(null);
                        }}
                        className={`w-full min-h-[48px] text-left px-4 py-3 border font-mono text-xs uppercase tracking-[0.14em] rounded-xl cursor-pointer ${
                          active
                            ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-semibold'
                            : 'bg-white border-[var(--border-subtle)] text-[var(--color-deep-blue)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="bg-white p-4 rounded-2xl border border-[var(--border-subtle)]">
                  <FilterControls
                    facets={facets}
                    filters={filters}
                    onToggleCategory={onToggleCategory}
                    onToggleSize={onToggleSize}
                    onToggleColor={onToggleColor}
                    onToggleFit={onToggleFit}
                    onToggleStyle={onToggleStyle}
                    onToggleInStockOnly={onToggleInStockOnly}
                    onSelectPriceRange={onSelectPriceRange}
                    onApplyCustomPrice={onApplyCustomPrice}
                    onClearAll={onClearAll}
                  />
                </div>
              )}
            </div>

            {sheet === 'filter' && (
              <div className="p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] bg-white border-t border-[var(--border-subtle)] flex gap-3">
                <button
                  type="button"
                  onClick={onClearAll}
                  className="min-h-[48px] px-4 py-3 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-full cursor-pointer"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  className="flex-1 min-h-[48px] py-3 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-full cursor-pointer"
                >
                  Apply Filters ({totalResults})
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
