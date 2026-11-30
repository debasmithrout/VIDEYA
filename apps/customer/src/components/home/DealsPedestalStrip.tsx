import { MouseEvent, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight, Check, Rotate3d } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { formatInr } from '@/services/catalogService';
import type { DealOffer } from '@/types/catalog';

interface DealsPedestalStripProps {
  deals: DealOffer[];
  loading?: boolean;
}

interface TiltState {
  rotateX: number;
  rotateY: number;
  glareX: number;
  glareY: number;
  hovering: boolean;
}

const INITIAL_TILT: TiltState = {
  rotateX: 0,
  rotateY: 0,
  glareX: 50,
  glareY: 50,
  hovering: false,
};

function Winterwear3DCard({ deal, index }: { deal: DealOffer; index: number }) {
  const [flipped, setFlipped] = useState(false);
  const [tilt, setTilt] = useState<TiltState>(INITIAL_TILT);

  const handleMouseMove = useCallback(
    (e: MouseEvent<HTMLDivElement>) => {
      if (flipped) return;
      if (
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        return;
      }

      const rect = e.currentTarget.getBoundingClientRect();
      const relX = (e.clientX - rect.left) / rect.width;
      const relY = (e.clientY - rect.top) / rect.height;

      const rotateY = (relX - 0.5) * 14;
      const rotateX = (0.5 - relY) * 14;

      setTilt({
        rotateX,
        rotateY,
        glareX: relX * 100,
        glareY: relY * 100,
        hovering: true,
      });
    },
    [flipped]
  );

  const handleMouseLeave = useCallback(() => {
    setTilt(INITIAL_TILT);
  }, []);

  const toggleFlip = useCallback(() => {
    setTilt(INITIAL_TILT);
    setFlipped((prev) => !prev);
  }, []);

  return (
    <div
      className="group relative flex flex-col perspective-stage"
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
    >
      {/* 3D Tilt Wrapper */}
      <div
        style={{
          transform: flipped
            ? 'translateY(-6px) rotateX(0deg) rotateY(0deg)'
            : tilt.hovering
              ? `translateY(-10px) rotateX(${tilt.rotateX.toFixed(2)}deg) rotateY(${tilt.rotateY.toFixed(2)}deg)`
              : 'translateY(0px) rotateX(0deg) rotateY(0deg)',
        }}
        className="relative w-full h-[480px] sm:h-[500px] preserve-3d transition-transform duration-300 ease-out"
      >
        {/* 180-Degree Flip Stage */}
        <div
          style={{
            transform: flipped ? 'rotateY(180deg)' : 'rotateY(0deg)',
          }}
          className="relative w-full h-full preserve-3d transition-transform duration-700 transition-architectural"
        >
          {/* FRONT FACE */}
          <article className="absolute inset-0 backface-hidden flex flex-col bg-[var(--bg-navy)] text-[var(--ink-ivory)] border border-[var(--border-navy-strong)] group-hover:border-[var(--accent-blue)] rounded-arch overflow-hidden pedestal-elevation">
            {/* Specular 3D Glare Sheen */}
            <div
              aria-hidden="true"
              style={{
                background: `radial-gradient(circle at ${tilt.glareX}% ${tilt.glareY}%, rgba(255,255,255,0.18) 0%, rgba(0,71,255,0.08) 32%, transparent 68%)`,
                opacity: tilt.hovering && !flipped ? 1 : 0,
              }}
              className="pointer-events-none absolute inset-0 z-20 transition-opacity duration-300"
            />

            {/* Top Glass / Navy Callout Strip */}
            <div className="relative z-10 px-3.5 py-2.5 bg-[var(--bg-black)]/90 backdrop-blur-xs border-b border-[var(--border-navy)] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <span className="inline-block w-1.5 h-1.5 bg-[var(--accent-blue)] shrink-0" />
                <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-white truncate">
                  {deal.badge}
                </span>
              </div>

              <button
                type="button"
                onClick={toggleFlip}
                aria-label={`Flip ${deal.title} to inspect fabric GSM and pricing`}
                className="inline-flex items-center gap-1 px-2 py-1 bg-[var(--surface-navy)] hover:bg-[var(--accent-blue)] border border-[var(--border-navy-strong)] text-[10px] font-mono uppercase tracking-[0.12em] text-white transition-colors rounded-sharp shrink-0"
              >
                <Rotate3d className="w-3 h-3" /> SPEC
              </button>
            </div>

            {/* Editorial Visual */}
            <Link
              to={deal.target_route}
              className="relative flex-1 overflow-hidden block"
            >
              <CloudinaryImage
                publicId={deal.public_id}
                alt={deal.title}
                transforms={{ width: 640, crop: 'fill', aspectRatio: '4:5' }}
                className="w-full h-full object-cover transition-transform duration-700 transition-architectural group-hover:scale-105"
                fallbackSpec={{
                  title: deal.title,
                  code: `0${index + 1} // ${deal.code}`,
                  tone: deal.tone,
                  silhouette: deal.silhouette,
                }}
              />

              {/* Bold Winterwear Overlay Typography */}
              <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-[var(--bg-black)] via-[var(--bg-black)]/85 to-transparent">
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="px-2 py-0.5 bg-[var(--accent-blue)] text-white font-mono text-[10px] font-semibold tracking-[0.14em] uppercase rounded-sharp">
                    {deal.discount_label}
                  </span>
                  <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--ink-on-navy-muted)] uppercase">
                    {deal.release_window}
                  </span>
                </div>

                <h3 className="editorial-heading text-2xl font-bold text-white uppercase tracking-tight">
                  {deal.title}
                </h3>

                <p className="text-xs text-[var(--ink-on-navy-muted)] mt-1 line-clamp-2">
                  {deal.subtitle}
                </p>

                <div className="pt-3 mt-3 border-t border-[var(--border-navy)] flex items-center justify-between">
                  <span className="font-mono text-xs font-semibold text-white">
                    FROM {formatInr(deal.starting_price_inr)}
                  </span>
                  <span className="inline-flex items-center gap-1 font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--accent-blue)] group-hover:text-white transition-colors">
                    SHOP <ArrowUpRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </Link>
          </article>

          {/* BACK FACE (3D Flipped GSM & Spec Inspector) */}
          <article
            style={{ transform: 'rotateY(180deg)' }}
            className="absolute inset-0 backface-hidden flex flex-col justify-between bg-[var(--surface-navy)] text-[var(--ink-ivory)] border border-[var(--accent-blue)] rounded-arch overflow-hidden deck-elevation p-5"
          >
            <div>
              <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--border-navy)]">
                <span className="eyebrow-label text-[var(--accent-blue)]">
                  {deal.code}
                </span>
                <button
                  type="button"
                  onClick={toggleFlip}
                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-[var(--bg-black)] border border-[var(--border-navy-strong)] hover:border-white text-[10px] font-mono uppercase tracking-[0.14em] text-white rounded-sharp"
                >
                  <Rotate3d className="w-3 h-3" /> FRONT
                </button>
              </div>

              <h3 className="editorial-heading text-2xl font-bold text-white uppercase mt-4">
                {deal.title}
              </h3>

              <div className="mt-4 p-3 bg-[var(--bg-navy)] border border-[var(--border-navy)] rounded-arch space-y-2">
                <div>
                  <span className="eyebrow-label text-[var(--ink-on-navy-muted)]">
                    FABRIC &amp; GSM
                  </span>
                  <p className="text-xs font-medium text-white mt-0.5">
                    {deal.fabric_gsm}
                  </p>
                </div>
                <div className="pt-2 border-t border-[var(--border-navy)]">
                  <span className="eyebrow-label text-[var(--ink-on-navy-muted)]">
                    SILHOUETTE CUT
                  </span>
                  <p className="text-xs text-[var(--ink-ivory)] mt-0.5">
                    {deal.fit_summary}
                  </p>
                </div>
              </div>

              <ul className="mt-4 space-y-2">
                {deal.highlights.map((item) => (
                  <li key={item} className="flex items-start gap-2 text-xs text-[var(--ink-ivory)]">
                    <Check className="w-3.5 h-3.5 text-[var(--accent-blue)] shrink-0 mt-0.5" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-4 border-t border-[var(--border-navy)] space-y-3">
              <div className="flex items-baseline justify-between">
                <div>
                  <span className="eyebrow-label text-[var(--ink-on-navy-muted)] block">
                    DROP PRICING
                  </span>
                  <div className="flex items-baseline gap-2 mt-0.5">
                    <span className="font-editorial text-xl font-bold text-white">
                      {formatInr(deal.starting_price_inr)}
                    </span>
                    {deal.mrp_inr && (
                      <span className="font-mono text-xs text-[var(--ink-on-navy-muted)] line-through">
                        {formatInr(deal.mrp_inr)}
                      </span>
                    )}
                  </div>
                </div>
                <span className="px-2 py-0.5 bg-[var(--accent-blue)] text-white font-mono text-[10px] uppercase rounded-sharp">
                  {deal.badge}
                </span>
              </div>

              <Link
                to={deal.target_route}
                className="w-full py-3 px-4 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-white font-mono text-xs uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch"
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
          flipped || tilt.hovering
            ? 'mx-1.5 bg-[var(--accent-blue)] border-[var(--accent-blue)]'
            : 'bg-[var(--bg-black)] border-[var(--border-navy-strong)]'
        }`}
      />
    </div>
  );
}

export function DealsPedestalStrip({ deals, loading = false }: DealsPedestalStripProps) {
  return (
    <section
      aria-labelledby="deals-pedestal-heading"
      className="py-16 sm:py-20 bg-ivory bg-ivory-grid border-b border-[var(--border-subtle)]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Section Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-10 sm:mb-12">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--bg-navy)] text-white rounded-sharp mb-3">
              <span className="w-1.5 h-1.5 bg-[var(--accent-blue)]" />
              <span className="eyebrow-label text-white">
                WINTERWEAR &amp; DEALS // SALE NOW LIVE
              </span>
            </div>
            <h2
              id="deals-pedestal-heading"
              className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-[var(--ink-primary)] uppercase"
            >
              3D Winterwear &amp; Live Drops
            </h2>
            <p className="text-xs sm:text-sm text-[var(--ink-muted)] mt-2 max-w-2xl">
              Hover to tilt in 3D space or click <span className="font-mono text-[var(--ink-primary)] font-semibold">SPEC</span> on any card to flip and inspect fabric GSM and drop pricing.
            </p>
          </div>

          <Link
            to="/collections/winterwear"
            className="inline-flex items-center gap-2 self-start md:self-auto px-5 py-3 bg-[var(--bg-navy)] hover:bg-[var(--accent-blue)] text-xs font-mono uppercase tracking-[0.16em] text-white transition-colors rounded-arch"
          >
            Shop All Winterwear <ArrowUpRight className="w-4 h-4" />
          </Link>
        </div>

        {/* 4-Card 3D Tilt & Flip Showcase Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-7">
          {loading
            ? Array.from({ length: 4 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[480px] bg-white/70 border border-[var(--border-subtle)] animate-pulse rounded-arch"
                />
              ))
            : deals.slice(0, 4).map((deal, idx) => (
                <Winterwear3DCard key={deal.id} deal={deal} index={idx} />
              ))}
        </div>
      </div>
    </section>
  );
}
