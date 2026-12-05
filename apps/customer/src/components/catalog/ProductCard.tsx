import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, Plus } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { addToCart, toggleWishlist, isWishlisted } = useStorefront();
  const [isHovered, setIsHovered] = useState(false);

  const wishlisted = isWishlisted(product.id);
  const primaryImage = product.images.find((img) => img.is_primary) ?? product.images[0];
  const secondaryImage = product.images.find((img) => !img.is_primary) ?? primaryImage;
  const hasSecondarySwap = Boolean(
    primaryImage && secondaryImage && secondaryImage.id !== primaryImage.id
  );

  const hasDiscount =
    product.compare_at_price_inr !== null && product.compare_at_price_inr > product.price_inr;

  const handleQuickAdd = (size: GarmentSize) => {
    addToCart(product, size, product.available_colors[0]?.name);
  };

  return (
    <article
      className="group flex flex-col bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] transition-all duration-300 rounded-arch overflow-hidden hover:shadow-[var(--shadow-card-hover)]"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      {/* 4:5 Portrait Image Container with Hover Swap (Natural untouched photos) */}
      <div className="relative aspect-[4/5] bg-[var(--color-ice-blue)]/40 overflow-hidden">
        <Link to={`/products/${product.slug}`} className="block w-full h-full">
          <CloudinaryImage
            publicId={primaryImage?.public_id ?? ''}
            alt={primaryImage?.alt ?? product.title}
            transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
            className={`absolute inset-0 w-full h-full object-cover transition-all duration-500 transition-architectural ${
              isHovered && hasSecondarySwap
                ? 'opacity-0 scale-105'
                : 'opacity-100 group-hover:scale-105'
            }`}
            fallbackSpec={{
              title: product.title,
              code: product.sku_prefix,
              tone: primaryImage?.tone ?? 'navy',
              silhouette: primaryImage?.silhouette ?? 'blazer',
              variant: 'front',
            }}
          />

          {hasSecondarySwap && secondaryImage && (
            <CloudinaryImage
              publicId={secondaryImage.public_id}
              alt={secondaryImage.alt}
              transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
              className={`absolute inset-0 w-full h-full object-cover transition-all duration-500 transition-architectural ${isHovered ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
                }`}
              fallbackSpec={{
                title: product.title,
                code: `${product.sku_prefix} // DETAIL`,
                tone: secondaryImage.tone ?? 'obsidian',
                silhouette: secondaryImage.silhouette ?? 'blazer',
                variant: 'detail',
              }}
            />
          )}
        </Link>

        {/* Top Row: Drop / Deal Badge + Fuchsia Wishlist Toggle */}
        <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2 z-10 pointer-events-none">
          {product.badge ? (
            <span
              className={`px-2 py-1 font-mono text-[9px] sm:text-[10px] font-semibold tracking-[0.14em] uppercase rounded-sharp ${hasDiscount
                ? 'bg-[var(--color-fuchsia)] text-white'
                : 'bg-[var(--color-deep-blue)] text-white'
                }`}
            >
              {product.badge}
            </span>
          ) : (
            <span />
          )}

          <button
            type="button"
              onClick={(e) => {
              e.preventDefault();
              toggleWishlist(product.id, product);
            }}
            aria-label={
              wishlisted
                ? `Remove ${product.title} from wishlist`
                : `Add ${product.title} to wishlist`
            }
            aria-pressed={wishlisted}
            className={`pointer-events-auto p-2 border transition-colors rounded-sharp shadow-2xs ${wishlisted
              ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
              : 'bg-white/95 border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)]'
              }`}
          >
            <Heart className={`w-3.5 h-3.5 ${wishlisted ? 'fill-current' : ''}`} />
          </button>
        </div>

        {/* Desktop Quick-Size Bar on Hover */}
        <div className="hidden sm:flex absolute inset-x-0 bottom-0 p-2.5 bg-[var(--color-deep-blue)]/95 backdrop-blur-xs border-t border-white/15 translate-y-full group-hover:translate-y-0 transition-transform duration-300 transition-architectural items-center justify-between gap-1.5 z-10">
          <span className="font-mono text-[9px] tracking-[0.14em] text-[var(--color-ice-blue)] uppercase shrink-0">
            QUICK SIZE
          </span>
          <div className="flex items-center gap-1 flex-wrap justify-end">
            {product.available_sizes.map((size) => (
              <button
                key={size}
                type="button"
                onClick={() => handleQuickAdd(size)}
                className="px-2 py-1 text-[10px] font-mono text-white border border-white/30 hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] transition-colors rounded-sharp"
                title={`Add size ${size} to bag`}
              >
                {size}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Product Copy, Pricing & Fuchsia Add to Bag CTA */}
      <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              {product.category}
            </span>
            <div className="flex items-center gap-1" aria-label="Available colorways">
              {product.available_colors.map((color) => (
                <span
                  key={color.name}
                  title={color.name}
                  style={{ backgroundColor: color.hex }}
                  className="w-2.5 h-2.5 border border-[var(--border-strong)] rounded-sharp"
                />
              ))}
            </div>
          </div>

          <Link to={`/products/${product.slug}`} className="block">
            <h3 className="font-editorial text-sm sm:text-base font-bold text-[var(--color-deep-blue)] leading-snug line-clamp-1 group-hover:text-[var(--color-fuchsia)] transition-colors">
              {product.title}
            </h3>
          </Link>

          <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-0.5 line-clamp-1">
            {product.subtitle}
          </p>
        </div>

        <div className="pt-2.5 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
          <div className="flex items-baseline gap-2 min-w-0">
            <span className="font-mono text-xs sm:text-sm font-bold text-[var(--color-deep-blue)]">
              {formatInr(product.price_inr)}
            </span>
            {hasDiscount && product.compare_at_price_inr && (
              <span className="font-mono text-[10px] sm:text-[11px] text-[var(--ink-muted)] line-through">
                {formatInr(product.compare_at_price_inr)}
              </span>
            )}
          </div>

          {/* Fuchsia Add to Bag Trigger */}
          <button
            type="button"
            onClick={() => handleQuickAdd(product.available_sizes[0] ?? 'M')}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-sharp transition-colors shrink-0 cursor-pointer"
            aria-label={`Add ${product.title} to bag`}
          >
            <Plus className="w-3 h-3" /> ADD TO BAG
          </button>
        </div>
      </div>
    </article>
  );
}
