import { MouseEvent, useEffect, useRef, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, Heart, ShoppingBag, ArrowRight, ArrowUpRight, Check, Rotate3d } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';
import { useStorefront } from '@/context/StorefrontContext';
import { ProductQuickViewModal } from '@/components/catalog/ProductQuickViewModal';
import { fetchProductBySlug, formatInr } from '@/services/catalogService';
import type { DealOffer, Product } from '@/types/catalog';

interface DealsPedestalStripProps {
  deals: DealOffer[];
  loading?: boolean;
  editorial?: boolean;
}

function WinterActions({ product, onInspect }: { product: Product; onInspect: () => void }) {
  const { isWishlisted, toggleWishlist } = useStorefront();
  const saved = isWishlisted(product.id);
  return (
    <div className="winter-tools">
      <button type="button" onClick={() => toggleWishlist(product.id, product)}
        aria-label={`Wishlist ${product.title}`} aria-pressed={saved}>
        <Heart size={17} fill={saved ? 'currentColor' : 'none'} />
      </button>
      <button type="button" onClick={onInspect} aria-label={`Quick view ${product.title}`}>
        <Eye size={17} />
      </button>
      <button type="button" onClick={onInspect} aria-label={`Choose options and add ${product.title} to bag`}>
        <ShoppingBag size={16} /> Choose options
      </button>
    </div>
  );
}

interface WinterCardProps {
  deal: DealOffer;
  index: number;
  editorial: boolean;
  visible: boolean;
  onInspect: (product: Product) => void;
}

function Winterwear3DCard({ deal, index, editorial, visible, onInspect }: WinterCardProps) {
  // Collection offers have no SKU. Only a matching live product can open the variant picker.
  const slug = editorial ? undefined : /^\/products\/([\w-]+)$/.exec(deal.target_route)?.[1];
  const [detail, setDetail] = useState<Product | null>(null);
  useEffect(() => {
    if (!visible || !slug) return;
    let current = true;
    void fetchProductBySlug(slug).then(result => {
      if (current && !result.usingFallback) setDetail(result.data);
    });
    return () => { current = false; };
  }, [visible, slug]);
  const product = detail && detail.slug === slug && detail.id === deal.id ? detail : null;
  const alternate = product?.images.find(image => image.public_id && image.public_id !== deal.public_id);
  const [flipped, setFlipped] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  const handleMouseMove = (e: MouseEvent<HTMLDivElement>) => {
    if (flipped || !window.matchMedia('(hover: hover) and (prefers-reduced-motion: no-preference)').matches) return;
    const { clientX, clientY, currentTarget } = e;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const rect = currentTarget.getBoundingClientRect();
      const x = (clientX - rect.left) / rect.width - .5;
      const y = (clientY - rect.top) / rect.height - .5;
      if (stage.current) stage.current.style.transform =
        `translateY(-4px) rotateX(${-y * 6}deg) rotateY(${x * 6}deg)`;
    });
  };
  const handleMouseLeave = useCallback(() => {
    cancelAnimationFrame(frame.current);
    stage.current?.style.removeProperty('transform');
  }, []);
  const handleFlipToggle = useCallback((e: MouseEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    handleMouseLeave();
    const card = e.currentTarget.closest('.winter-card');
    requestAnimationFrame(() => card?.querySelector<HTMLButtonElement>('article[aria-hidden="false"] button')?.focus({preventScroll:true}));
    setFlipped((prev) => !prev);
  }, [handleMouseLeave]);

  return (
    <div
      className="winter-card group relative flex flex-col perspective-stage"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* 3D Tilt Wrapper */}
      <div
        ref={stage}
        className="relative w-full h-[510px] sm:h-[540px] preserve-3d transition-transform duration-300 ease-out"
      >
        {/* 180-Degree Flip Stage */}
        <div
          style={{
            transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
          className="relative w-full h-full preserve-3d transition-transform duration-500 transition-architectural"
        >
          {/* FRONT FACE */}
          <article
            aria-hidden={flipped}
            style={{ transform: 'rotateY(0deg)' }}
            className={`absolute inset-0 backface-hidden flex flex-col bg-white text-[var(--color-deep-blue)] border border-[var(--border-subtle)] group-hover:border-[var(--color-fuchsia)] rounded-2xl overflow-hidden pedestal-elevation ${
              flipped ? 'pointer-events-none z-0' : 'pointer-events-auto z-20'
            }`}
          >

            {/* Top Deep Blue Callout Strip */}
            <div className="relative z-10 px-3.5 py-2.5 bg-[var(--color-deep-blue)] border-b border-white/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-block w-1.5 h-1.5 bg-[var(--color-fuchsia)] shrink-0" />
                <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-white truncate">
                  {editorial ? 'N° ' + String(index + 1).padStart(2,'0') : deal.badge}
                </span>
              </div>

              <button
                type="button"
                onClick={handleFlipToggle}
                tabIndex={flipped ? -1 : 0}
                aria-label={`Flip ${deal.title} to inspect fabric GSM and pricing`}
                className="relative z-20 inline-flex items-center gap-1 min-h-[34px] px-3 py-1 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] text-[10px] font-mono font-semibold uppercase tracking-[0.12em] text-white active:scale-95 transition-all rounded-full shrink-0 cursor-pointer touch-manipulation"
              >
                <Rotate3d className="w-3 h-3" /> SPEC
              </button>
            </div>

            {/* Natural Editorial Visual (Zero color tint overlay) */}
            <Link
                tabIndex={flipped ? -1 : 0}
              to={deal.target_route}
              className="relative flex-1 flex flex-col overflow-hidden"
            >
              <div className="winter-print relative flex-1 bg-[var(--color-ice-blue)]/40 overflow-hidden">
                {editorial ? (
                  <picture>
                    <source type="image/webp" srcSet={`/images/runway/look-0${[5,6,3,1][index]}-cutout-512.webp`} />
                    <img loading="lazy" decoding="async" alt={deal.title} className="winter-model"
                      src={`/images/runway/look-0${[5,6,3,1][index]}-cutout.png`} />
                  </picture>
                ) : <CloudinaryImage
                  publicId={deal.public_id}
                  alt={deal.title}
                  transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                  className="w-full h-full object-cover transition-transform duration-700 transition-architectural "
                  fallbackSpec={{
                    title: deal.title,
                    code: `0${index + 1} // ${deal.code}`,
                    tone: deal.tone,
                    silhouette: deal.silhouette,
                  }}
                />}
                {alternate && (
                  <CloudinaryImage publicId={alternate.public_id} alt={alternate.alt}
                    className="winter-alternate absolute inset-0 w-full h-full object-cover"
                    transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                    fallbackSpec={{ title: deal.title, code: deal.code, tone: deal.tone, silhouette: deal.silhouette }}
                  />
                )}
              </div>

              {/* Clean Deep Blue Card Footer Block */}
              <div className="p-4 bg-[var(--color-deep-blue)] text-white border-t border-white/15">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold tracking-[0.14em] uppercase rounded-sharp">
                    {deal.discount_label}
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--color-ice-blue)] uppercase">
                    {editorial ? deal.code.split(' //')[0] : deal.release_window}
                  </span>
                </div>

                <h3 className="editorial-heading text-xl font-bold text-white uppercase tracking-tight">
                  {deal.title}
                </h3>

                <p className="text-xs text-[var(--color-ice-blue)] mt-1 line-clamp-1">
                  {deal.subtitle}
                </p>

                <div className="pt-2.5 mt-2.5 border-t border-white/15 flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-white">
                    FROM {formatInr(deal.starting_price_inr)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-ice-blue)] group-hover:text-white transition-colors">
                    SHOP <ArrowUpRight className="w-3.5 h-3.5 text-[var(--color-fuchsia)]" />
                  </span>
                </div>
              </div>
            </Link>
            {product && !flipped && <WinterActions product={product} onInspect={() => onInspect(product)} />}
          </article>

          {/* BACK FACE (3D Flipped GSM & Spec Inspector) */}
          <article
            aria-hidden={!flipped}
            style={{ transform: 'rotateY(180deg)' }}
            className={`absolute inset-0 backface-hidden flex flex-col justify-between bg-[var(--color-deep-blue)] text-white border border-[var(--color-fuchsia)] rounded-2xl overflow-hidden deck-elevation p-5 ${
              flipped ? 'pointer-events-auto z-20' : 'pointer-events-none z-0'
            }`}
          >
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/15">
                <span className="eyebrow-label text-[var(--color-ice-blue)] font-semibold">
                  {deal.code}
                </span>
                <button
                  type="button"
                  onClick={handleFlipToggle}
                  tabIndex={flipped ? 0 : -1}
                  aria-label={`Flip ${deal.title} back to product front view`}
                  className="relative z-20 inline-flex items-center gap-1 min-h-[34px] px-3 py-1 bg-white/10 border border-white/30 hover:bg-white hover:text-[var(--color-deep-blue)] text-[10px] font-mono uppercase tracking-[0.14em] text-white rounded-full active:scale-95 transition-all cursor-pointer touch-manipulation"
                >
                  <Rotate3d className="w-3 h-3" /> FRONT
                </button>
              </div>

              <h3 className="editorial-heading text-2xl font-bold text-white uppercase mt-4">
                {deal.title}
              </h3>

              <div className="mt-4 p-3 bg-[var(--color-ice-blue)] text-[var(--color-deep-blue)] rounded-arch space-y-2">
                <div>
                  <span className="eyebrow-label text-[var(--ink-muted)]">
                    FABRIC &amp; GSM
                  </span>
                  <p className="text-xs font-semibold text-[var(--color-deep-blue)] mt-0.5">
                    {deal.fabric_gsm}
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-subtle)]">
                  <span className="eyebrow-label text-[var(--ink-muted)]">
                    SILHOUETTE CUT
                  </span>
                  <p className="text-xs text-[var(--color-deep-blue)] mt-0.5">
                    {deal.fit_summary}
                  </p>
                </div>
              </div>

              <ul className="mt-4 space-y-2">
                {deal.highlights.filter(item => !editorial || !/dispatch|exchange/i.test(item)).map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs text-[var(--color-ice-blue)]">
                    <Check className="w-3.5 h-3.5 text-[var(--color-fuchsia)] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-white/15 space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="eyebrow-label text-[var(--color-ice-blue)] block">
                    DROP PRICING
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-editorial text-xl font-bold text-white">
                      {formatInr(deal.starting_price_inr)}
                    </span>
                    {deal.mrp_inr && (
                      <span className="font-mono text-xs text-[var(--color-ice-blue)]/75 line-through">
                        {formatInr(deal.mrp_inr)}
                      </span>
                    )}
                  </div>
                </div>
                <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase rounded-sharp">
                  {editorial ? 'N° ' + String(index + 1).padStart(2,'0') : deal.badge}
                </span>
              </div>

              <Link
                tabIndex={flipped ? 0 : -1}
                to={deal.target_route}
                className="w-full min-h-[44px] py-3 px-4 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 active:scale-95 transition-all rounded-full"
              >
                VIEW {deal.title} <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </article>
        </div>
      </div>

      {/* Elevated 3D Architectural Pedestal Plinth */}
      <div
        aria-hidden="true"
        className={`mx-3 h-2.5 border-x border-b transition-all duration-300 ${
          flipped
            ? 'mx-1.5 bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)]'
            : 'bg-[var(--color-deep-blue)] border-[var(--color-deep-blue)]'
        }`}
      />
    </div>
  );
}

export function DealsPedestalStrip({ deals, loading = false, editorial = false }: DealsPedestalStripProps) {
  const [inspected, setInspected] = useState<Product | null>(null);
  const closeInspector = useCallback(() => setInspected(null), []);
  const { ref, isVisible } = useRevealOnScroll<HTMLElement>();

  return (
    <>
    <section
      ref={ref}
      aria-labelledby="deals-pedestal-heading"
      className={`py-12 sm:py-20 bg-white border-b border-[var(--border-subtle)] reveal-band ${
        isVisible ? 'reveal-band-visible' : 'reveal-band-hidden'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-7 sm:mb-12">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-[var(--color-deep-blue)] text-white rounded-full mb-3">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
              <span className="eyebrow-label text-white">
                03 / THE WINTER EDIT
              </span>
            </div>
            <h2
              id="deals-pedestal-heading"
              className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-[var(--color-deep-blue)] uppercase"
            >
              Winterwear &amp; Live Drops
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-2 max-w-2xl">
              Swipe through the edit. Tap <span className="font-mono text-[var(--color-fuchsia)] font-semibold">SPEC</span> for fabric, fit and pricing.
            </p>
          </div>

          <Link
            to="/collections/winterwear"
            className="inline-flex items-center gap-2 self-start md:self-auto min-h-[44px] px-5 py-3 bg-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] text-xs font-mono font-semibold uppercase tracking-[0.16em] text-white active:scale-95 transition-all rounded-full"
          >
            Shop All Winterwear <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Horizontal Touch-Snap Carousel on Mobile / 2-4 Column Grid on Tablet & Desktop */}
        <div className="winter-layout grid grid-flow-col auto-cols-[80%] sm:grid-flow-row sm:auto-cols-auto sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-6 lg:gap-7 overflow-x-auto sm:overflow-visible no-scrollbar snap-x snap-mandatory -mx-4 px-4 sm:mx-0 sm:px-0 pb-3 sm:pb-0">
          {loading
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[460px] sm:h-[510px] snap-center bg-[var(--color-ice-blue)]/45 border border-[var(--border-subtle)] animate-pulse rounded-2xl"
                />
              ))
            : deals.slice(0, 4).map((deal, idx) => (
                <div key={deal.id} className="snap-center">
                  <Winterwear3DCard deal={deal} index={idx} editorial={editorial} visible={isVisible} onInspect={setInspected} />
                </div>
              ))}
        </div>
      </div>
    </section>
    {inspected && <ProductQuickViewModal product={inspected} onClose={closeInspector} />}
    </>
  );
}
