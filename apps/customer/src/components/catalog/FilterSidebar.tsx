import { useState } from 'react';
import { Check, ChevronDown, RotateCcw } from 'lucide-react';
import { V1_CUSTOMER_SCOPE } from '@/config/v1Scope';
import type {
  CatalogFacets,
  CatalogFilterState,
  GarmentCategory,
  GarmentSize,
} from '@/types/catalog';

export interface FilterControlsProps {
  facets: CatalogFacets;
  filters: CatalogFilterState;
  onToggleCategory: (category: GarmentCategory) => void;
  onToggleSize: (size: GarmentSize) => void;
  onToggleColor: (colorName: string) => void;
  onToggleFit: (fit: string) => void;
  onToggleStyle: (style: string) => void;
  onToggleInStockOnly: () => void;
  onSelectPriceRange: (rangeId: string | undefined) => void;
  onApplyCustomPrice: (min?: number, max?: number) => void;
  onClearAll: () => void;
}

const SIZE_GROUP_LABELS: Record<'apparel' | 'trousers' | 'footwear', string> = {
  apparel: 'Apparel (XXS – 3XL)',
  trousers: 'Trousers (28 – 42)',
  footwear: 'Footwear (6 – 12)',
};

export function FilterControls({
  facets,
  filters,
  onToggleCategory,
  onToggleSize,
  onToggleColor,
  onToggleFit,
  onToggleStyle,
  onToggleInStockOnly,
  onSelectPriceRange,
  onApplyCustomPrice,
  onClearAll,
}: FilterControlsProps) {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    availability: true,
    category: true,
    size: true,
    fit: true,
    style: false,
    color: true,
    price: true,
  });

  const [minDraft, setMinDraft] = useState<string>(
    filters.minPrice !== undefined ? String(filters.minPrice) : ''
  );
  const [maxDraft, setMaxDraft] = useState<string>(
    filters.maxPrice !== undefined ? String(filters.maxPrice) : ''
  );

  const toggleSection = (key: string) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeCount =
    filters.categories.length +
    filters.sizes.length +
    filters.colors.length +
    (filters.fits?.length ?? 0) +
    (filters.styles?.length ?? 0) +
    (filters.inStockOnly ? 1 : 0) +
    (filters.priceRange ? 1 : 0) +
    (filters.minPrice !== undefined || filters.maxPrice !== undefined ? 1 : 0);

  const allowedSizeGroups = V1_CUSTOMER_SCOPE.enableNumericSizes
    ? (['apparel', 'trousers', 'footwear'] as const)
    : (['apparel'] as const);

  const groupedSizes: Array<{
    group: 'apparel' | 'trousers' | 'footwear';
    items: CatalogFacets['sizes'];
  }> = allowedSizeGroups
    .map((group) => ({
      group,
      items: facets.sizes.filter((s) => (s.group ?? 'apparel') === group),
    }))
    .filter((g) => g.items.length > 0);

  const handleCustomPriceSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const minNum = minDraft.trim() ? Math.max(0, Number(minDraft)) : undefined;
    const maxNum = maxDraft.trim() ? Math.max(0, Number(maxDraft)) : undefined;
    onApplyCustomPrice(
      minNum !== undefined && Number.isFinite(minNum) ? minNum : undefined,
      maxNum !== undefined && Number.isFinite(maxNum) ? maxNum : undefined
    );
  };

  return (
    <div data-glass-filter="" className="space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-[var(--border-subtle)]">
        <span className="eyebrow-label text-[var(--color-deep-blue)] font-semibold">
          FILTERS {activeCount > 0 ? `(${activeCount})` : ''}
        </span>
        {activeCount > 0 && (
          <button
            type="button"
            onClick={() => {
              setMinDraft('');
              setMaxDraft('');
              onClearAll();
            }}
            className="inline-flex items-center gap-1 min-h-[34px] px-2 font-mono text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-fuchsia)] hover:underline cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" /> Reset
          </button>
        )}
      </div>

      {/* Availability Toggle */}
      <div className="pb-4 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={onToggleInStockOnly}
          aria-pressed={Boolean(filters.inStockOnly)}
          className={`w-full min-h-[44px] flex items-center justify-between px-3 py-2 border rounded-xl text-xs transition-colors cursor-pointer ${
            filters.inStockOnly
              ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
              : 'bg-white border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
          }`}
        >
          <span>In Stock Only ({facets.in_stock_count})</span>
          <span
            className={`w-4 h-4 rounded-sm flex items-center justify-center border ${
              filters.inStockOnly
                ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                : 'border-[var(--border-strong)] bg-white'
            }`}
          >
            {filters.inStockOnly && <Check className="w-3 h-3" />}
          </span>
        </button>
      </div>

      {/* Category Filter */}
      <div className="pb-4 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => toggleSection('category')}
          aria-expanded={openSections.category}
          className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
        >
          <span className="eyebrow-label text-[var(--ink-muted)]">CATEGORY</span>
          <ChevronDown
            className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
              openSections.category ? 'rotate-180' : ''
            }`}
          />
        </button>
        {openSections.category && (
          <div className="space-y-1.5 mt-2.5">
            {facets.categories.map((cat) => {
              const checked = filters.categories.includes(cat.value);
              return (
                <button
                  key={cat.value}
                  type="button"
                  onClick={() => onToggleCategory(cat.value)}
                  aria-pressed={checked}
                  className="w-full min-h-[38px] flex items-center justify-between py-1 text-left group cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      className={`w-4 h-4 flex items-center justify-center border rounded-sm transition-colors ${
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
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">{cat.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Grouped Category-Aware Sizes */}
      {groupedSizes.length > 0 && (
        <div className="pb-4 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => toggleSection('size')}
            aria-expanded={openSections.size}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="eyebrow-label text-[var(--ink-muted)]">SIZE</span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
                openSections.size ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.size && (
            <div className="space-y-3 mt-2.5">
              {groupedSizes.map(({ group, items }) => (
                <div key={group} className="space-y-1.5">
                  <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    {SIZE_GROUP_LABELS[group]}
                  </p>
                  <div className="grid grid-cols-3 gap-1.5">
                    {items.map((sizeOpt) => {
                      const active = filters.sizes.includes(sizeOpt.value);
                      return (
                        <button
                          key={sizeOpt.value}
                          type="button"
                          onClick={() => onToggleSize(sizeOpt.value)}
                          aria-pressed={active}
                          className={`min-h-[38px] py-1.5 px-2 border font-mono text-xs uppercase transition-colors rounded-lg cursor-pointer ${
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
              ))}
            </div>
          )}
        </div>
      )}

      {/* Fit Filter */}
      {facets.fits.length > 0 && (
        <div className="pb-4 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => toggleSection('fit')}
            aria-expanded={openSections.fit}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="eyebrow-label text-[var(--ink-muted)]">FIT</span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
                openSections.fit ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.fit && (
            <div className="space-y-1.5 mt-2.5">
              {facets.fits.map((fit) => {
                const active = Boolean(filters.fits?.includes(fit.value));
                return (
                  <button
                    key={fit.value}
                    type="button"
                    onClick={() => onToggleFit(fit.value)}
                    aria-pressed={active}
                    className="w-full min-h-[36px] flex items-center justify-between py-1 text-left group cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`w-4 h-4 flex items-center justify-center border rounded-sm ${
                          active
                            ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                            : 'border-[var(--border-strong)] bg-white group-hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                      </span>
                      <span className="text-xs text-[var(--color-deep-blue)]">{fit.label}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">{fit.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Style Filter */}
      {facets.styles.length > 0 && (
        <div className="pb-4 border-b border-[var(--border-subtle)]">
          <button
            type="button"
            onClick={() => toggleSection('style')}
            aria-expanded={openSections.style}
            className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
          >
            <span className="eyebrow-label text-[var(--ink-muted)]">STYLE</span>
            <ChevronDown
              className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
                openSections.style ? 'rotate-180' : ''
              }`}
            />
          </button>
          {openSections.style && (
            <div className="space-y-1.5 mt-2.5">
              {facets.styles.map((st) => {
                const active = Boolean(filters.styles?.includes(st.value));
                return (
                  <button
                    key={st.value}
                    type="button"
                    onClick={() => onToggleStyle(st.value)}
                    aria-pressed={active}
                    className="w-full min-h-[36px] flex items-center justify-between py-1 text-left group cursor-pointer"
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        className={`w-4 h-4 flex items-center justify-center border rounded-sm ${
                          active
                            ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                            : 'border-[var(--border-strong)] bg-white group-hover:border-[var(--color-fuchsia)]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3" />}
                      </span>
                      <span className="text-xs text-[var(--color-deep-blue)]">{st.label}</span>
                    </span>
                    <span className="font-mono text-[11px] text-[var(--ink-muted)]">{st.count}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Color Filter */}
      <div className="pb-4 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => toggleSection('color')}
          aria-expanded={openSections.color}
          className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
        >
          <span className="eyebrow-label text-[var(--ink-muted)]">COLOR</span>
          <ChevronDown
            className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
              openSections.color ? 'rotate-180' : ''
            }`}
          />
        </button>
        {openSections.color && (
          <div className="space-y-1.5 mt-2.5">
            {facets.colors.map((color) => {
              const active = filters.colors.includes(color.name);
              return (
                <button
                  key={color.name}
                  type="button"
                  onClick={() => onToggleColor(color.name)}
                  aria-pressed={active}
                  className="w-full min-h-[36px] flex items-center justify-between py-1 text-left group cursor-pointer"
                >
                  <span className="flex items-center gap-2.5">
                    <span
                      style={{ backgroundColor: color.hex }}
                      className={`w-4 h-4 border rounded-full transition-transform ${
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
                  <span className="font-mono text-[11px] text-[var(--ink-muted)]">{color.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Price Filter: Presets + Min/Max Custom INR Inputs */}
      <div>
        <button
          type="button"
          onClick={() => toggleSection('price')}
          aria-expanded={openSections.price}
          className="w-full flex items-center justify-between py-1 text-left cursor-pointer"
        >
          <span className="eyebrow-label text-[var(--ink-muted)]">PRICE (INR)</span>
          <ChevronDown
            className={`w-4 h-4 text-[var(--color-deep-blue)] transition-transform ${
              openSections.price ? 'rotate-180' : ''
            }`}
          />
        </button>
        {openSections.price && (
          <div className="space-y-2.5 mt-2.5">
            <div className="space-y-1.5">
              {facets.price_ranges.map((range) => {
                const active = filters.priceRange === range.id;
                return (
                  <button
                    key={range.id}
                    type="button"
                    onClick={() => onSelectPriceRange(active ? undefined : range.id)}
                    aria-pressed={active}
                    className={`w-full min-h-[38px] flex items-center justify-between px-3 py-2 border text-xs transition-colors rounded-xl cursor-pointer ${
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

            <form onSubmit={handleCustomPriceSubmit} className="pt-2 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="Min ₹"
                  aria-label="Minimum price INR"
                  value={minDraft}
                  onChange={(e) => setMinDraft(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-[var(--border-strong)] rounded-lg bg-white text-[var(--color-deep-blue)]"
                />
                <input
                  type="number"
                  min={0}
                  inputMode="numeric"
                  placeholder="Max ₹"
                  aria-label="Maximum price INR"
                  value={maxDraft}
                  onChange={(e) => setMaxDraft(e.target.value)}
                  className="w-full px-2.5 py-2 text-xs font-mono border border-[var(--border-strong)] rounded-lg bg-white text-[var(--color-deep-blue)]"
                />
              </div>
              <button
                type="submit"
                className="w-full min-h-[38px] py-2 bg-[var(--color-ice-blue)] hover:bg-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full transition-colors cursor-pointer"
              >
                Apply Price Range
              </button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export function FilterSidebar(props: FilterControlsProps) {
  return (
    <aside
      aria-label="Product filters"
      className="hidden lg:block w-68 shrink-0 self-start sticky top-24 bg-white border border-[var(--border-subtle)] p-5 rounded-2xl shadow-xs"
    >
      <FilterControls {...props} />
    </aside>
  );
}
