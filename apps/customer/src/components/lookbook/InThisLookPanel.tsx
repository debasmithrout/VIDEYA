import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Check, Plus, ShoppingBag, X } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';
import type { LookbookOutfit } from './types';

interface InThisLookPanelProps {
  outfit: LookbookOutfit;
  selectedProductId?: string | null;
  onSelectProduct?: (productId: string) => void;
  onCloseMobile?: () => void;
  className?: string;
}

export const InThisLookPanel: React.FC<InThisLookPanelProps> = ({
  outfit,
  selectedProductId = null,
  onSelectProduct,
  onCloseMobile,
  className = '',
}) => {
  const { addToCart, openDrawer } = useStorefront();

  const [selectedSizes, setSelectedSizes] = useState<Record<string, GarmentSize>>({});
  const [selectedColors, setSelectedColors] = useState<Record<string, string>>({});
  const [addedItemMap, setAddedItemMap] = useState<Record<string, boolean>>({});
  const [addedFullLook, setAddedFullLook] = useState(false);

  const itemRefs = useRef<Record<string, HTMLElement | null>>({});

  useEffect(() => {
    if (!selectedProductId) return;
    const el = itemRefs.current[selectedProductId];
    el?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [selectedProductId]);

  const totalLookPriceInr = useMemo(() => {
    return outfit.products.reduce((acc, p) => acc + p.price_inr, 0);
  }, [outfit.products]);

  const handleSelectSize = (productId: string, size: GarmentSize) => {
    setSelectedSizes((prev) => ({ ...prev, [productId]: size }));
  };

  const handleSelectColor = (productId: string, color: string) => {
    setSelectedColors((prev) => ({ ...prev, [productId]: color }));
  };

  const handleAddSingleProduct = (product: Product) => {
    const size = selectedSizes[product.id] || product.available_sizes[0] || 'M';
    const color = selectedColors[product.id] || product.available_colors[0]?.name || 'Default';

    addToCart(product, size, color);

    setAddedItemMap((prev) => ({ ...prev, [product.id]: true }));
    window.setTimeout(() => {
      setAddedItemMap((prev) => ({ ...prev, [product.id]: false }));
    }, 1800);
  };

  const handleAddFullLook = () => {
    outfit.products.forEach((product) => {
      const size = selectedSizes[product.id] || product.available_sizes[0] || 'M';
      const color = selectedColors[product.id] || product.available_colors[0]?.name || 'Default';
      addToCart(product, size, color);
    });

    setAddedFullLook(true);
    window.setTimeout(() => {
      setAddedFullLook(false);
      openDrawer('cart');
    }, 500);
  };

  return (
    <aside
      aria-label="In This Look Product Specifications and Cart"
      className={`bg-white border border-[var(--color-ice-blue)] rounded-arch flex flex-col justify-between shadow-sm ${className}`}
    >
      {/* Top Clean Editorial Header */}
      <div className="p-5 sm:p-6 border-b border-[var(--color-ice-blue)] flex items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
            <span className="font-mono text-[10px] tracking-[0.18em] text-[var(--color-deep-blue)] uppercase font-semibold">
              {outfit.lookCode} — {outfit.title}
            </span>
          </div>
          <h3 className="font-editorial text-xl sm:text-2xl font-bold text-[var(--color-deep-blue)] tracking-tight uppercase">
            IN THIS LOOK
          </h3>
          <p className="text-xs text-[var(--ink-muted)] mt-1 leading-relaxed">
            {outfit.editorialDescription}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2 py-0.5 bg-[var(--color-ice-blue)]/65 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold tracking-[0.14em] uppercase rounded-sharp">
            {outfit.products.length} PIECES
          </span>
          {onCloseMobile && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close In This Look drawer"
              className="lg:hidden p-1.5 text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] border border-[var(--color-ice-blue)] rounded-sharp"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Vertical Product List */}
      <div className="p-4 sm:p-5 space-y-3.5 overflow-y-auto max-h-[420px] lg:max-h-[450px]">
        {outfit.products.map((product, index) => {
          const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
          const chosenSize = selectedSizes[product.id] || product.available_sizes[0] || 'M';
          const isAdded = !!addedItemMap[product.id];
          const isHighlighted = selectedProductId === product.id;
          const pinMatch = outfit.hotspots.find((h) => h.productId === product.id);
          const pinNumber = pinMatch?.pinNumber ?? index + 1;

          return (
            <article
              key={product.id}
              ref={(el) => {
                itemRefs.current[product.id] = el;
              }}
              onClick={() => onSelectProduct?.(product.id)}
              className={`group p-3.5 border transition-all duration-200 rounded-sharp flex items-start gap-3.5 cursor-pointer ${
                isHighlighted
                  ? 'border-[var(--color-fuchsia)] bg-[var(--color-ice-blue)]/25 ring-1 ring-[var(--color-fuchsia)]'
                  : 'border-[var(--color-ice-blue)] bg-white hover:border-[var(--color-deep-blue)]/40'
              }`}
            >
              {/* Product Thumbnail + Pin Number */}
              <div className="relative w-16 h-20 bg-[var(--color-ice-blue)]/30 border border-[var(--color-ice-blue)] overflow-hidden rounded-sharp shrink-0">
                <Link
                  to={`/products/${product.slug}`}
                  onClick={(e) => e.stopPropagation()}
                  className="block w-full h-full"
                >
                  <CloudinaryImage
                    publicId={primaryImg?.public_id ?? ''}
                    alt={product.title}
                    loading="eager"
                    transforms={{ width: 160, crop: 'fill', aspectRatio: '4:5' }}
                    className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                    fallbackSpec={{
                      title: product.title,
                      code: product.sku_prefix,
                      tone: primaryImg?.tone ?? 'ivory',
                      silhouette: primaryImg?.silhouette ?? 'blazer',
                    }}
                  />
                </Link>
                <span
                  className={`absolute top-1 left-1 w-5 h-5 rounded-full font-mono text-[10px] font-bold flex items-center justify-center shadow-xs ${
                    isHighlighted
                      ? 'bg-[var(--color-fuchsia)] text-white'
                      : 'bg-white text-[var(--color-deep-blue)] border border-[var(--color-deep-blue)]/30'
                  }`}
                >
                  {pinNumber}
                </span>
              </div>

              {/* Product Copy, Variants, View Product */}
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                        VIDEYA · {product.category}
                      </span>
                      {isHighlighted && (
                        <span className="px-1.5 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[8px] font-bold uppercase tracking-[0.12em] rounded-sharp">
                          PIN {pinNumber}
                        </span>
                      )}
                    </div>

                    <Link
                      to={`/products/${product.slug}`}
                      onClick={(e) => e.stopPropagation()}
                      className="block font-editorial text-sm font-bold text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] truncate leading-snug mt-0.5"
                    >
                      {product.title}
                    </Link>

                    <p className="font-mono text-xs font-bold text-[var(--color-deep-blue)] mt-0.5">
                      {formatInr(product.price_inr)}
                    </p>
                  </div>

                  {/* Individual Plus / Add Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleAddSingleProduct(product);
                    }}
                    aria-label={`Add ${product.title} size ${chosenSize} to bag`}
                    title={`Add ${product.title} to bag`}
                    className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer border ${
                      isAdded
                        ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white'
                        : 'bg-white border-[var(--color-deep-blue)]/35 text-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] hover:text-white'
                    }`}
                  >
                    {isAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  </button>
                </div>

                {/* Size Selector */}
                <div
                  className="flex items-center gap-1 flex-wrap"
                  onClick={(e) => e.stopPropagation()}
                >
                  <span className="font-mono text-[9px] text-[var(--ink-muted)] uppercase mr-0.5">
                    SIZE:
                  </span>
                  {product.available_sizes.map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => handleSelectSize(product.id, sz)}
                      className={`px-1.5 py-0.5 font-mono text-[9px] rounded-sharp transition-colors cursor-pointer ${
                        chosenSize === sz
                          ? 'bg-[var(--color-fuchsia)] text-white font-semibold'
                          : 'bg-[var(--color-ice-blue)]/40 border border-[var(--color-ice-blue)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)]'
                      }`}
                    >
                      {sz}
                    </button>
                  ))}
                </div>

                {/* Colorway + View Product Row */}
                <div
                  className="flex items-center justify-between gap-2 pt-0.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  {product.available_colors && product.available_colors.length > 0 ? (
                    <div className="flex items-center gap-1">
                      {product.available_colors.map((c) => {
                        const isColorActive =
                          (selectedColors[product.id] || product.available_colors[0].name) ===
                          c.name;
                        return (
                          <button
                            key={c.name}
                            type="button"
                            onClick={() => handleSelectColor(product.id, c.name)}
                            title={c.name}
                            style={{ backgroundColor: c.hex }}
                            className={`w-2.5 h-2.5 rounded-full border cursor-pointer ${
                              isColorActive
                                ? 'border-[var(--color-deep-blue)] ring-1 ring-[var(--color-fuchsia)]'
                                : 'border-[var(--border-strong)]'
                            }`}
                          />
                        );
                      })}
                    </div>
                  ) : (
                    <span />
                  )}

                  <Link
                    to={`/products/${product.slug}`}
                    className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] transition-colors"
                  >
                    View Product <ArrowUpRight className="w-3 h-3" />
                  </Link>
                </div>
              </div>
            </article>
          );
        })}
      </div>

      {/* Complete The Look Footer */}
      <div className="p-5 sm:p-6 bg-white border-t border-[var(--color-ice-blue)] rounded-b-arch space-y-3.5">
        <div className="flex items-center justify-between">
          <div>
            <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.18em] text-[var(--color-fuchsia)] block">
              COMPLETE THE LOOK
            </span>
            <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] mt-0.5">
              {outfit.products.length} Coordinated Catalog Items
            </p>
          </div>

          <div className="text-right">
            <span className="font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--ink-muted)] block">
              TOTAL
            </span>
            <span className="font-mono text-base sm:text-lg font-bold text-[var(--color-deep-blue)]">
              {formatInr(totalLookPriceInr)}
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleAddFullLook}
          disabled={addedFullLook}
          className={`w-full py-3.5 px-4 font-mono text-xs font-semibold uppercase tracking-[0.16em] transition-colors rounded-sharp flex items-center justify-center gap-2 shadow-sm ${
            addedFullLook
              ? 'bg-[var(--color-deep-blue)] text-white'
              : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white cursor-pointer'
          }`}
        >
          {addedFullLook ? (
            <>
              <Check className="w-4 h-4" /> ADDED FULL LOOK TO BAG
            </>
          ) : (
            <>
              <ShoppingBag className="w-4 h-4" /> ADD FULL LOOK TO BAG
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </button>
      </div>
    </aside>
  );
};
