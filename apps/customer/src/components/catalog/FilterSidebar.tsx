import { Check, RotateCcw } from 'lucide-react';
import type {
  CatalogFacets,
  CatalogFilterState,
  GarmentCategory,
  GarmentSize,
} from '@/types/catalog';

interface FilterControlsProps {
  facets: CatalogFacets;
  filters: CatalogFilterState;
  onToggleCategory: (category: GarmentCategory) => void;
  onToggleSize: (size: GarmentSize) => void;
  onToggleColor: (colorName: string) => void;
  onSelectPriceRange: (rangeId: string | undefined) => void;
  onClearAll: () => void;
}

export function FilterControls({
  facets,
  filters,
  onToggleCategory,
  onToggleSize,
  onToggleColor,
  onSelectPriceRange,
  onClearAll,
}: FilterControlsProps) {
  const activeCount =
    filters.categories.length +
    filters.sizes.length +
    filters.colors.length +
    (filters.priceRange ? 1 : 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <span className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
          FILTERS {activeCount > 0 ? `(${activeCount})` : ''}
        </span>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-fuchsia)] hover:underline"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
      </div>

      {/* Category Filter */}
      <div className="space-y-2.5 pb-5 border-b border-[var(--border-subtle)]">
        <h3 className="eyebrow-label text-[var(--ink-muted)]">CATEGORY</h3>
        <div className="space-y-1.5">
          {facets.categories.map((cat) => {
            const checked = filters.categories.includes(cat.value);
            return (
              <button
                key={cat.value}
                type="button"
                onClick={() => onToggleCategory(cat.value)}
                aria-pressed={checked}
                className="w-full flex items-center justify-between py-1 text-left group"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    className={`w-4 h-4 flex items-center justify-center border rounded-sharp transition-colors ${
                      checked
                        ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                        : 'border-[var(--border-strong)] bg-white group-hover:border-[var(--color-fuchsia)]'
                    }`}
                  >
                    {checked && <Check className="w-3 h-3" />}
                  </span>
                  <span
                    className={`text-xs ${
                      checked
                        ? 'font-semibold text-[var(--color-deep-blue)]'
                        : 'text-[var(--ink-secondary)] group-hover:text-[var(--color-deep-blue)]'
                    }`}
                  >
                    {cat.label}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {cat.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Size Filter */}
      <div className="space-y-3 pb-5 border-b border-[var(--border-subtle)]">
        <h3 className="eyebrow-label text-[var(--ink-muted)]">SIZE</h3>
        <div className="grid grid-cols-3 gap-1.5">
          {facets.sizes.map((sizeOpt) => {
            const active = filters.sizes.includes(sizeOpt.value);
            return (
              <button
                key={sizeOpt.value}
                type="button"
                onClick={() => onToggleSize(sizeOpt.value)}
                aria-pressed={active}
                className={`py-2 px-2 border font-mono text-xs uppercase transition-colors rounded-arch ${
                  active
                    ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white font-semibold'
                    : 'bg-white border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                }`}
              >
                {sizeOpt.value}
              </button>
            );
          })}
        </div>
      </div>

      {/* Color Filter */}
      <div className="space-y-2.5 pb-5 border-b border-[var(--border-subtle)]">
        <h3 className="eyebrow-label text-[var(--ink-muted)]">COLOR</h3>
        <div className="space-y-1.5">
          {facets.colors.map((color) => {
            const active = filters.colors.includes(color.name);
            return (
              <button
                key={color.name}
                type="button"
                onClick={() => onToggleColor(color.name)}
                aria-pressed={active}
                className="w-full flex items-center justify-between py-1 text-left group"
              >
                <span className="flex items-center gap-2.5">
                  <span
                    style={{ backgroundColor: color.hex }}
                    className={`w-4 h-4 border rounded-sharp transition-transform ${
                      active
                        ? 'ring-2 ring-[var(--color-fuchsia)] ring-offset-1 border-[var(--color-deep-blue)]'
                        : 'border-[var(--border-strong)]'
                    }`}
                  />
                  <span
                    className={`text-xs ${
                      active
                        ? 'font-semibold text-[var(--color-deep-blue)]'
                        : 'text-[var(--ink-secondary)] group-hover:text-[var(--color-deep-blue)]'
                    }`}
                  >
                    {color.name}
                  </span>
                </span>
                <span className="font-mono text-[11px] text-[var(--ink-muted)]">
                  {color.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Price Filter */}
      <div className="space-y-2.5">
        <h3 className="eyebrow-label text-[var(--ink-muted)]">PRICE (INR)</h3>
        <div className="space-y-1.5">
          {facets.price_ranges.map((range) => {
            const active = filters.priceRange === range.id;
            return (
              <button
                key={range.id}
                type="button"
                onClick={() => onSelectPriceRange(active ? undefined : range.id)}
                aria-pressed={active}
                className={`w-full flex items-center justify-between px-3 py-2 border text-xs transition-colors rounded-arch ${
                  active
                    ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-medium'
                    : 'bg-white border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                }`}
              >
                <span>{range.label}</span>
                {active && <Check className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export function FilterSidebar(props: FilterControlsProps) {
  return (
    <aside
      aria-label="Product filters"
      className="hidden lg:block w-64 shrink-0 self-start sticky top-28 bg-white border border-[var(--border-subtle)] p-5 rounded-arch"
    >
      <FilterControls {...props} />
    </aside>
  );
}
