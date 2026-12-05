import { useEffect, useState } from 'react';
import { ArrowUpDown, SlidersHorizontal, X } from 'lucide-react';
import { FilterControls } from '@/components/catalog/FilterSidebar';
import type {
  CatalogFacets,
  CatalogFilterState,
  CatalogSortOption,
  GarmentCategory,
  GarmentSize,
} from '@/types/catalog';

interface MobileFilterDrawerProps {
  facets: CatalogFacets;
  filters: CatalogFilterState;
  sortOptions: Array<{ value: CatalogSortOption; label: string }>;
  onChangeSort: (sort: CatalogSortOption) => void;
  onToggleCategory: (category: GarmentCategory) => void;
  onToggleSize: (size: GarmentSize) => void;
  onToggleColor: (colorName: string) => void;
  onSelectPriceRange: (rangeId: string | undefined) => void;
  onClearAll: () => void;
}

export function MobileFilterDrawer({
  facets,
  filters,
  sortOptions,
  onChangeSort,
  onToggleCategory,
  onToggleSize,
  onToggleColor,
  onSelectPriceRange,
  onClearAll,
}: MobileFilterDrawerProps) {
  const [sheet, setSheet] = useState<'filter' | 'sort' | null>(null);

  useEffect(() => {
    if (!sheet) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSheet(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [sheet]);

  const activeFilterCount =
    filters.categories.length +
    filters.sizes.length +
    filters.colors.length +
    (filters.priceRange ? 1 : 0);

  return (
    <>
      {/* Sticky Mobile Bottom SORT | FILTER Bar */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--color-deep-blue)] text-white border-t border-white/20 grid grid-cols-2 divide-x divide-white/15">
        <button
          type="button"
          onClick={() => setSheet('sort')}
          className="py-3.5 px-4 flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-[0.16em] active:bg-[var(--color-fuchsia)]"
        >
          <ArrowUpDown className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
          SORT
        </button>

        <button
          type="button"
          onClick={() => setSheet('filter')}
          className="py-3.5 px-4 flex items-center justify-center gap-2 font-mono text-xs uppercase tracking-[0.16em] active:bg-[var(--color-fuchsia)]"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
          FILTER {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
        </button>
      </div>

      {/* Modal Sheet */}
      {sheet && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={sheet === 'sort' ? 'Sort collection' : 'Filter garments'}
        >
          <div
            className="fixed inset-0 bg-[var(--color-deep-blue)]/60 backdrop-blur-xs"
            onClick={() => setSheet(null)}
          />

          <div className="relative z-10 bg-[var(--color-ice-blue)] max-h-[82vh] flex flex-col border-t border-[var(--border-strong)] rounded-t-arch">
            <div className="px-5 py-4 bg-[var(--color-deep-blue)] text-white flex items-center justify-between">
              <span className="font-mono text-xs font-semibold uppercase tracking-[0.16em]">
                {sheet === 'sort' ? 'SORT COLLECTION' : 'FILTER GARMENTS'}
              </span>
              <button
                type="button"
                onClick={() => setSheet(null)}
                aria-label="Close drawer"
                className="p-1 text-white hover:text-[var(--color-ice-blue)]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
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
                        className={`w-full text-left px-4 py-3 border font-mono text-xs uppercase tracking-[0.14em] rounded-arch ${active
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
                <div className="bg-white p-4 rounded-arch border border-[var(--border-subtle)]">
                  <FilterControls
                    facets={facets}
                    filters={filters}
                    onToggleCategory={onToggleCategory}
                    onToggleSize={onToggleSize}
                    onToggleColor={onToggleColor}
                    onSelectPriceRange={onSelectPriceRange}
                    onClearAll={onClearAll}
                  />
                </div>
              )}
            </div>

            {sheet === 'filter' && (
              <div className="p-4 bg-white border-t border-[var(--border-subtle)] flex gap-3">
                <button
                  type="button"
                  onClick={onClearAll}
                  className="px-4 py-3 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-arch"
                >
                  Clear All
                </button>
                <button
                  type="button"
                  onClick={() => setSheet(null)}
                  className="flex-1 py-3 bg-[var(--color-fuchsia)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] rounded-arch"
                >
                  Apply Filters
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
