import { productImageSource } from '@/types/catalog';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Plus, ShoppingBag, Sparkles } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { LOOKBOOK_OUTFITS } from '@/components/lookbook/lookbookFixtures';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr, getVariantStock, isProductInStock } from '@/services/catalogService';
import type { GarmentCategory, GarmentSize, Product } from '@/types/catalog';

const CATEGORY_PAIRING_PRIORITY: Record<GarmentCategory, GarmentCategory[]> = {
  tailoring: ['trousers', 'accessories', 'knitwear', 'outerwear'],
  outerwear: ['trousers', 'knitwear', 'streetwear', 'accessories'],
  streetwear: ['trousers', 'accessories', 'outerwear'],
  knitwear: ['trousers', 'outerwear', 'tailoring', 'accessories'],
  trousers: ['tailoring', 'knitwear', 'streetwear', 'outerwear', 'accessories'],
  dresses: ['outerwear', 'accessories'],
  accessories: ['tailoring', 'outerwear', 'trousers', 'streetwear'],
};

export interface CuratedOutfitResult {
  lookCode: string | null;
  lookTitle: string | null;
  items: Product[];
}

/**
 * Resolves curated outfit pairings strictly from real provided catalogPool products.
 * Matches authored LOOKBOOK_OUTFITS only when complementary piece IDs exist in catalogPool
 * so production never injects stale fixture products, prices, or stock.
 */
export function resolveCompleteTheFitPieces(
  currentProduct: Product,
  catalogPool: Product[] = []
): CuratedOutfitResult {
  const poolById = new Map<string, Product>();
  for (const item of catalogPool) {
    if (item.id !== currentProduct.id && !poolById.has(item.id) && isProductInStock(item)) {
      poolById.set(item.id, item);
    }
  }

  const matchedOutfit = LOOKBOOK_OUTFITS.find((outfit) =>
    outfit.products.some((p) => p.id === currentProduct.id)
  );

  if (matchedOutfit) {
    const pieces = matchedOutfit.products
      .map((p) => poolById.get(p.id))
      .filter((p): p is Product => Boolean(p));
    if (pieces.length > 0) {
      return {
        lookCode: matchedOutfit.lookCode,
        lookTitle: matchedOutfit.title,
        items: pieces.slice(0, 3),
      };
    }
  }

  const desiredCategories = CATEGORY_PAIRING_PRIORITY[currentProduct.category] ?? [
    'trousers',
    'outerwear',
    'accessories',
  ];

  const availablePool = Array.from(poolById.values());
  const selected: Product[] = [];
  const usedIds = new Set<string>();

  for (const targetCat of desiredCategories) {
    if (selected.length >= 3) break;
    const match = availablePool.find(
      (candidate) => candidate.category === targetCat && !usedIds.has(candidate.id)
    );
    if (match) {
      selected.push(match);
      usedIds.add(match.id);
    }
  }

  return {
    lookCode: null,
    lookTitle: null,
    items: selected,
  };
}

interface CompleteTheFitSectionProps {
  product: Product;
  catalogPool?: Product[];
}

export function CompleteTheFitSection({
  product,
  catalogPool = [],
}: CompleteTheFitSectionProps) {
  const { addToCart } = useStorefront();

  const curated = useMemo(
    () => resolveCompleteTheFitPieces(product, catalogPool),
    [product, catalogPool]
  );

  const [selectedSizes, setSelectedSizes] = useState<Record<string, GarmentSize>>({});
  const [addedIds, setAddedIds] = useState<Record<string, boolean>>({});
  const [addedOutfitFeedback, setAddedOutfitFeedback] = useState<string | null>(null);
  const [selectionWarning, setSelectionWarning] = useState<string | null>(null);

  if (curated.items.length === 0) {
    return null;
  }

  const resolveSizeForItem = (item: Product): GarmentSize | undefined => {
    const picked = selectedSizes[item.id];
    if (picked) return picked;
    const color = item.available_colors[0]?.name;
    return item.available_sizes.find((sz) => {
      const stock = getVariantStock(item, sz, color);
      return stock === null || stock > 0;
    });
  };

  const outfitTotalInr = curated.items.reduce((sum, item) => sum + item.price_inr, 0);

  const handleAddSinglePiece = (item: Product) => {
    setSelectionWarning(null);
    const chosenSize = resolveSizeForItem(item);
    if (!chosenSize) {
      setSelectionWarning(`Select an available size for ${item.title} first.`);
      return;
    }
    const chosenColor = item.available_colors[0]?.name;
    addToCart(item, chosenSize, chosenColor);
    setAddedIds((prev) => ({ ...prev, [item.id]: true }));
    window.setTimeout(() => {
      setAddedIds((prev) => ({ ...prev, [item.id]: false }));
    }, 1500);
  };

  const handleAddCompleteOutfit = () => {
    setSelectionWarning(null);
    const readyItems: Array<{ item: Product; size: GarmentSize; color?: string }> = [];

    for (const item of curated.items) {
      const sz = resolveSizeForItem(item);
      if (!sz) {
        setSelectionWarning(`"${item.title}" has no available sizes right now.`);
        return;
      }
      readyItems.push({
        item,
        size: sz,
        color: item.available_colors[0]?.name,
      });
    }

    readyItems.forEach(({ item, size, color }) => {
      addToCart(item, size, color);
    });
    setAddedOutfitFeedback(`Added ${readyItems.length} complementary pieces to your bag.`);
    window.setTimeout(() => setAddedOutfitFeedback(null), 2200);
  };

  return (
    <section
      aria-label="Complete the Fit Outfit Pairings"
      data-testid="complete-the-fit-section"
      className="mt-14 pt-10 border-t border-[var(--border-subtle)] space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold inline-flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            {curated.lookCode ? `${curated.lookCode} // ${curated.lookTitle}` : 'STYLED PAIRING'}
          </span>
          <h2 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] uppercase mt-1">
            Complete the Fit
          </h2>
          <p className="text-xs sm:text-sm text-[var(--ink-secondary)] mt-1">
            Curated in-stock garments tailored to complement {product.title}. Standard individual pricing applies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {curated.lookCode && (
            <Link
              to="/lookbook"
              className="px-4 py-2.5 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-[11px] font-semibold uppercase tracking-[0.12em] rounded-full transition-colors"
            >
              View in Runway Lookbook
            </Link>
          )}
          <button
            type="button"
            onClick={handleAddCompleteOutfit}
            className="px-5 py-2.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-full inline-flex items-center gap-2 cursor-pointer transition-colors"
          >
            <ShoppingBag className="w-3.5 h-3.5" />
            Add Complete Outfit ({formatInr(outfitTotalInr)})
          </button>
        </div>
      </div>

      {selectionWarning && (
        <div
          role="alert"
          className="p-3 bg-[var(--color-fuchsia)]/10 border-l-4 border-[var(--color-fuchsia)] text-xs text-[var(--color-deep-blue)]"
        >
          {selectionWarning}
        </div>
      )}

      {addedOutfitFeedback && (
        <div
          role="status"
          className="p-3 bg-[var(--color-deep-blue)] text-white font-mono text-xs rounded-arch"
        >
          {addedOutfitFeedback}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
        {curated.items.map((item) => {
          const primaryImg = item.images.find((img) => img.is_primary) ?? item.images[0];
          const chosenColor = item.available_colors[0]?.name;
          const currentSize = resolveSizeForItem(item);
          const isAdded = Boolean(addedIds[item.id]);

          return (
            <article
              key={item.id}
              data-fit-piece-id={item.id}
              className="bg-white border border-[var(--border-subtle)] rounded-arch p-3.5 flex gap-3.5 items-start"
            >
              <Link
                to={`/products/${item.slug}`}
                className="w-20 aspect-[4/5] bg-[var(--color-ice-blue)] overflow-hidden shrink-0 block rounded-sharp"
              >
                <CloudinaryImage
                  publicId={productImageSource(primaryImg)}
                  alt={item.title}
                  className="w-full h-full object-cover"
                  fallbackSpec={{
                    title: item.title,
                    code: item.sku_prefix,
                    tone: primaryImg?.tone ?? 'navy',
                    silhouette: primaryImg?.silhouette ?? 'blazer',
                    variant: primaryImg?.variant ?? 'front',
                  }}
                />
              </Link>

              <div className="flex-1 min-w-0 space-y-2">
                <div>
                  <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)] block">
                    {item.category}
                  </span>
                  <Link
                    to={`/products/${item.slug}`}
                    className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] line-clamp-1 block"
                  >
                    {item.title}
                  </Link>
                  <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] mt-0.5">
                    {formatInr(item.price_inr)}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1 font-mono text-[10px] uppercase text-[var(--ink-muted)]">
                    <span>Size</span>
                    <select
                      aria-label={`Select size for ${item.title}`}
                      value={currentSize ?? ''}
                      onChange={(e) =>
                        setSelectedSizes((prev) => ({
                          ...prev,
                          [item.id]: e.target.value as GarmentSize,
                        }))
                      }
                      className="px-2 py-1 border border-[var(--border-strong)] rounded-sharp bg-white text-[var(--color-deep-blue)] font-semibold cursor-pointer"
                    >
                      {item.available_sizes.map((sz) => {
                        const qty = getVariantStock(item, sz, chosenColor);
                        const disabled = qty !== null && qty <= 0;
                        return (
                          <option key={sz} value={sz} disabled={disabled}>
                            {sz}
                            {disabled ? ' (Out of stock)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </label>

                  <button
                    type="button"
                    onClick={() => handleAddSinglePiece(item)}
                    className="ml-auto px-3 py-1.5 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full inline-flex items-center gap-1 cursor-pointer transition-colors"
                  >
                    {isAdded ? (
                      <>
                        <Check className="w-3 h-3" /> Added
                      </>
                    ) : (
                      <>
                        <Plus className="w-3 h-3" /> Add Piece
                      </>
                    )}
                  </button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
