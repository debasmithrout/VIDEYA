import { productImageSource } from '@/types/catalog';
import { galleryMedia } from '@/lib/galleryMedia';
import { cardMedia, confirmedAdd, needsSelection } from './shopping';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Eye, Heart, Plus } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { ProductQuickViewModal } from '@/components/catalog/ProductQuickViewModal';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const { addToCart, toggleWishlist, isWishlisted } = useStorefront();
  const [hover, setHover] = useState(false);
  const [alternate, setAlternate] = useState(false);
  const [loadDetail, setLoadDetail] = useState(false);
  const [selectedSize, setSelectedSize] = useState<GarmentSize>();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<number>();
  const heart = useRef<number>();
  useEffect(() => () => {
    window.clearTimeout(timer.current);
    window.clearTimeout(heart.current);
  }, []);
  const [justAdded, setJustAdded] = useState(false);
  const [heartAnimated, setHeartAnimated] = useState(false);
  const [quickViewOpen, setQuickViewOpen] = useState(false);

  const wishlisted = isWishlisted(product.id);
  const {primaryImage, secondaryImage} = cardMedia(galleryMedia(product));
  const hasSecondarySwap = Boolean(secondaryImage);
  const soldOut = Boolean(product.variants?.length) && product.variants.every(variant => variant.stock_qty <= 0);
  const hasDiscount = product.compare_at_price_inr !== null && product.compare_at_price_inr > product.price_inr;

  const handleQuickAdd = async (size?: GarmentSize) => {
    if (pending || justAdded) return;
    setSelectedSize(size);
    setFailed(false);
    if (needsSelection(product, size)) {
      setQuickViewOpen(true);
      return;
    }
    setPending(true);
    try {
      const ok = await confirmedAdd(() => addToCart(product, size, product.available_colors[0]?.name));
      setFailed(!ok);
      setJustAdded(ok);
      if (ok) timer.current = window.setTimeout(() => setJustAdded(false), 1200);
    } finally { setPending(false); }
  };

  const handleWishlistClick = (e: React.MouseEvent) => {
    e.preventDefault();
    toggleWishlist(product.id, product);
    setHeartAnimated(true);
    window.clearTimeout(heart.current);
    heart.current = window.setTimeout(() => setHeartAnimated(false), 380);
  };

  return (
    <>
      <article
        className="vd-card group flex flex-col bg-white border border-[var(--border-subtle)] hover:border-[var(--color-fuchsia)] transition-all duration-300 rounded-2xl overflow-hidden hover:shadow-[var(--shadow-card-hover)]"
        onMouseEnter={() => {
          if (matchMedia('(hover:hover) and (pointer:fine)').matches) {
            setLoadDetail(true);
            setHover(true);
          }
        }}
        onMouseLeave={() => { setHover(false); setAlternate(false); }}
      >
        {/* 3:4 Portrait Image Container with Smooth Hover Swap */}
        <div className="vd-media relative aspect-[3/4] bg-[var(--color-ice-blue)]/35 overflow-hidden">
          <Link to={`/products/${product.slug}`} className="block w-full h-full">
            <CloudinaryImage
              publicId={productImageSource(primaryImage)}
              alt={primaryImage?.alt ?? product.title}
              sizes="(max-width: 359px) 100vw, (max-width: 1023px) 50vw, 25vw"
              transforms={{ width: 640, crop: 'fill', aspectRatio: '3:4' }}
              className="absolute inset-0 w-full h-full object-cover"
              fallbackSpec={{
                title: product.title,
                code: product.sku_prefix,
                tone: primaryImage?.tone ?? 'navy',
                silhouette: primaryImage?.silhouette ?? 'blazer',
                variant: 'front',
              }}
            />

            {loadDetail && hasSecondarySwap && secondaryImage && (
              <CloudinaryImage
                publicId={productImageSource(secondaryImage)}
                alt={secondaryImage.alt}
                sizes="(max-width: 359px) 100vw, (max-width: 1023px) 50vw, 25vw"
                transforms={{ width: 640, crop: 'fill', aspectRatio: '3:4' }}
                className={`absolute inset-0 w-full h-full object-cover transition-all duration-300 transition-architectural ${
                  alternate || hover ? 'opacity-100 scale-105' : 'opacity-0 scale-100'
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
          {secondaryImage && (
            <button type="button" className="vd-media-switch" aria-pressed={alternate || hover}
              aria-label={`Alternate image of ${product.title}`}
              onClick={() => { setLoadDetail(true); setAlternate(!(alternate || hover)); setHover(false); }}>
              {alternate || hover ? 'Front' : 'Detail'}
            </button>
          )}
          {/* Top Row: Drop / Deal Badge + Touch-Friendly Wishlist & Quick View */}
          <div className="absolute top-2.5 left-2.5 right-2.5 flex items-start justify-between gap-2 z-10 pointer-events-none">
            {soldOut || product.badge ? (
              <span
                className={`px-2.5 py-1 font-mono text-[9px] sm:text-[10px] font-semibold tracking-[0.12em] uppercase rounded-full shadow-xs ${
                  hasDiscount
                    ? 'bg-[var(--color-fuchsia)] text-white'
                    : 'bg-[var(--color-deep-blue)] text-white'
                }`}
              >
                {soldOut ? 'Sold out' : product.badge}
              </span>
            ) : (
              <span />
            )}

            <div className="flex flex-col gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={handleWishlistClick}
                aria-label={
                  wishlisted
                    ? `Remove ${product.title} from wishlist`
                    : `Add ${product.title} to wishlist`
                }
                aria-pressed={wishlisted}
                className={`w-10 h-10 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border shadow-xs active:scale-90 transition-all cursor-pointer ${
                  wishlisted
                    ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
                    : 'bg-white/95 border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)]'
                } ${heartAnimated ? 'animate-heart-pop' : ''}`}
              >
                <Heart className={`w-4 h-4 ${wishlisted ? 'fill-current' : ''}`} />
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setQuickViewOpen(true);
                }}
                aria-label={`Quick view ${product.title}`}
                title="Quick view"
                className="w-10 h-10 sm:w-9 sm:h-9 rounded-full flex items-center justify-center bg-white/95 border border-[var(--border-subtle)] text-[var(--color-deep-blue)] hover:border-[var(--color-fuchsia)] hover:text-[var(--color-fuchsia)] shadow-xs active:scale-90 transition-all cursor-pointer"
              >
                <Eye className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Desktop Quick-Size Bar on Hover */}
          <div className="vd-quick-sizes hidden sm:flex absolute inset-x-0 bottom-0 p-2.5 bg-[var(--color-deep-blue)]/95 backdrop-blur-xs border-t border-white/15 translate-y-full group-hover:translate-y-0 group-focus-within:translate-y-0 transition-transform duration-300 transition-architectural items-center justify-between gap-1.5 z-10">
            <span className="font-mono text-[9px] tracking-[0.14em] text-[var(--color-ice-blue)] uppercase shrink-0">
              Size
            </span>
            <div className="flex items-center gap-1 flex-wrap justify-end">
              {product.available_sizes.map((size) => (
                <button
                  key={size}
                  type="button"
                  disabled={pending || justAdded} onClick={() => handleQuickAdd(size)}
                  className="px-2 py-1 text-[10px] font-mono text-white border border-white/30 hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] transition-colors rounded-full cursor-pointer"
                  title={`Add size ${size} to bag`}
                >
                  {size}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Product Copy, Mobile Inline Touch Sizes & Bag CTA */}
        <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-2.5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)] truncate">
                {product.category}
              </span>
              <div className="flex items-center gap-1 shrink-0" aria-label="Available colorways">
                {product.available_colors.map((color) => (
                  <span
                    key={color.name}
                    title={color.name}
                    style={{ backgroundColor: color.hex }}
                    className="w-2.5 h-2.5 border border-[var(--border-strong)] rounded-full"
                  />
                ))}
              </div>
            </div>

            <Link to={`/products/${product.slug}`} className="block">
              <h3 className="font-editorial text-sm sm:text-base font-bold text-[var(--color-deep-blue)] leading-snug line-clamp-2 group-hover:text-[var(--color-fuchsia)] transition-colors">
                {product.title}
              </h3>
            </Link>

            <p className="text-[11px] sm:text-xs text-[var(--ink-muted)] mt-0.5 line-clamp-1">
              {product.subtitle}
            </p>
          </div>

          {/* Mobile Touch Size Selector Strip */}
          {product.available_sizes.length > 0 && (
            <div className="sm:hidden flex items-center gap-1 overflow-x-auto no-scrollbar pt-0.5">
              {product.available_sizes.map((sz) => {
                const active = selectedSize === sz;
                return (
                  <button
                    key={sz}
                    type="button"
                    onClick={() => setSelectedSize(sz)}
                    aria-label={`Select size ${sz} for ${product.title}`}
                    aria-pressed={active}
                    className={`min-w-[40px] h-10 px-2 font-mono text-[10px] rounded-full border shrink-0 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)] text-white font-semibold'
                        : 'bg-[var(--color-ice-blue)]/35 border-[var(--border-subtle)] text-[var(--color-deep-blue)]'
                    }`}
                  >
                    {sz}
                  </button>
                );
              })}
            </div>
          )}

          <div className="pt-2.5 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-col sm:flex-row sm:items-baseline sm:gap-2 min-w-0">
              <span className="font-mono text-sm font-bold text-[var(--color-deep-blue)]">
                {formatInr(product.price_inr)}
              </span>
              {hasDiscount && product.compare_at_price_inr && (
                <span className="font-mono text-[10px] text-[var(--ink-muted)] line-through">
                  {formatInr(product.compare_at_price_inr)}
                </span>
              )}
            </div>

            {/* Rounded Pill Add to Bag Trigger */}
            <button
              type="button" disabled={pending || justAdded} aria-busy={pending}
              onClick={() => handleQuickAdd(selectedSize)}
              className={`inline-flex items-center justify-center gap-1 min-h-[44px] px-3 sm:px-3.5 py-2 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] rounded-full active:scale-95 transition-all shrink-0 cursor-pointer ${
                justAdded
                  ? 'bg-[var(--color-deep-blue)] text-white'
                  : 'bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white'
              }`}
              aria-label={`Add ${product.title} to bag`}
            >
              {pending ? "ADDING…" : justAdded ? (
                <>
                  <Check className="w-3.5 h-3.5" /> ADDED
                </>
              ) : (
                <>
                  <Plus className="w-3.5 h-3.5" /> ADD
                  <span className="hidden sm:inline"> TO BAG</span>
                </>
              )}
            </button>
          </div>
        </div>
        {failed && <p role="alert" className="px-3 pb-3">Bag update failed. Check your bag before retrying.</p>}
      </article>

      <ProductQuickViewModal
        initialSize={selectedSize}
        product={quickViewOpen ? product : null}
        onClose={() => setQuickViewOpen(false)}
      />
    </>
  );
}
