import { KeyboardEvent, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Layers, Sparkles } from 'lucide-react';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { formatInr } from '@/services/catalogService';
import type { DropWindowItem } from '@/types/catalog';

interface FlipWindowDeckProps {
  windows: DropWindowItem[];
  loading?: boolean;
}

export function FlipWindowDeck({ windows, loading = false }: FlipWindowDeckProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [flipDirection, setFlipDirection] = useState<'next' | 'prev'>('next');

  const total = windows.length;

  const goNext = useCallback(() => {
    if (total === 0) return;
    setFlipDirection('next');
    setActiveIndex((prev) => (prev + 1) % total);
  }, [total]);

  const goPrev = useCallback(() => {
    if (total === 0) return;
    setFlipDirection('prev');
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  const jumpTo = useCallback(
    (targetIdx: number) => {
      if (targetIdx === activeIndex || total === 0) return;
      setFlipDirection(targetIdx > activeIndex ? 'next' : 'prev');
      setActiveIndex(targetIdx);
    },
    [activeIndex, total]
  );

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      goNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      goPrev();
    }
  };

  if (loading) {
    return (
      <section className="py-20 bg-[var(--bg-navy)] text-[var(--ink-ivory)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="h-[520px] bg-[var(--surface-navy)] border border-[var(--border-navy)] animate-pulse rounded-arch" />
        </div>
      </section>
    );
  }

  if (total === 0) {
    return null;
  }

  const activeItem = windows[activeIndex];
  const savingsInr = Math.max(0, activeItem.mrp_inr - activeItem.offer_price_inr);
  const formattedStep = String(activeIndex + 1).padStart(2, '0');
  const formattedTotal = String(total).padStart(2, '0');

  return (
    <section
      aria-labelledby="flip-window-heading"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className="py-16 sm:py-24 bg-[var(--bg-navy)] text-[var(--ink-ivory)] bg-architectural-grid border-b border-[var(--border-navy)] focus:outline-none focus-visible:ring-1 focus-visible:ring-[var(--accent-blue)]"
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Top Header + Step Counter */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-14">
          <div>
            <div className="flex items-center gap-2 mb-2">
              <Layers className="w-3.5 h-3.5 text-[var(--accent-blue)]" />
              <span className="eyebrow-label text-[var(--accent-blue)]">
                INTERACTIVE FLIP DECK // NEW DEALS &amp; UPCOMING DRESSES
              </span>
            </div>
            <h2
              id="flip-window-heading"
              className="editorial-heading text-3xl sm:text-4xl lg:text-5xl font-bold text-white uppercase"
            >
              Sequential Release Windows
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <span className="hidden sm:inline font-mono text-[11px] tracking-[0.16em] text-[var(--ink-on-navy-muted)] uppercase">
              USE ← / → KEYS OR CLICK CARD
            </span>
            <div className="px-3.5 py-2 bg-[var(--surface-navy)] border border-[var(--border-navy-strong)] rounded-arch font-mono text-xs tracking-[0.18em]">
              <span className="text-[var(--accent-blue)] font-bold">{formattedStep}</span>
              <span className="text-[var(--ink-on-navy-muted)]"> / {formattedTotal}</span>
            </div>
          </div>
        </div>

        {/* Main Split Stage: Left 3D Layered Deck | Right Detail Inspector */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Layered Stacked 3D Perspective Cards */}
          <div className="lg:col-span-6">
            <div className="relative h-[430px] sm:h-[500px] w-full max-w-[440px] mx-auto perspective-stage select-none">
              {windows.map((item, idx) => {
                // Compute cyclic offset relative to activeIndex (0 = front, 1..n-1 = stacked behind)
                const offset = (idx - activeIndex + total) % total;
                const isActive = offset === 0;
                const isLastPassed = offset === total - 1;

                let transformStyle = '';
                let zIndex = total - offset;
                let opacity = 1;

                if (isActive) {
                  transformStyle = 'translate3d(0px, 0px, 0px) rotateY(0deg) scale(1)';
                  zIndex = 30;
                  opacity = 1;
                } else if (offset <= 3) {
                  const tx = offset * 18;
                  const ty = offset * 10;
                  const tz = -offset * 65;
                  const ry = flipDirection === 'next' ? -offset * 4.5 : offset * 4.5;
                  const scale = 1 - offset * 0.045;
                  transformStyle = `translate3d(${tx}px, ${ty}px, ${tz}px) rotateY(${ry}deg) scale(${scale})`;
                  zIndex = 20 - offset;
                  opacity = 1 - offset * 0.18;
                } else if (isLastPassed && total > 4) {
                  transformStyle = 'translate3d(-36px, 12px, -160px) rotateY(14deg) scale(0.86)';
                  zIndex = 5;
                  opacity = 0;
                } else {
                  transformStyle = 'translate3d(44px, 24px, -220px) rotateY(-10deg) scale(0.82)';
                  zIndex = 1;
                  opacity = 0;
                }

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => (isActive ? goNext() : jumpTo(idx))}
                    aria-label={
                      isActive
                        ? `${item.title} — Click to flip to next window`
                        : `Bring ${item.window_code}: ${item.title} to front`
                    }
                    style={{
                      transform: transformStyle,
                      zIndex,
                      opacity,
                    }}
                    className={`absolute inset-0 w-full h-full text-left preserve-3d backface-hidden transition-all duration-700 transition-architectural rounded-arch overflow-hidden border ${
                      isActive
                        ? 'border-[var(--accent-blue)] deck-elevation cursor-pointer'
                        : 'border-[var(--border-navy-strong)] cursor-pointer hover:border-white/50'
                    }`}
                  >
                    <div className="relative w-full h-full bg-[var(--surface-navy)] flex flex-col">
                      {/* Card Top Window Strip */}
                      <div className="px-4 py-2.5 bg-[var(--bg-black)]/90 border-b border-[var(--border-navy)] flex items-center justify-between">
                        <span className="font-mono text-[11px] tracking-[0.18em] text-[var(--accent-blue)] uppercase font-medium">
                          {item.window_code}
                        </span>
                        <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--ink-ivory)] uppercase">
                          {item.deal_badge}
                        </span>
                      </div>

                      {/* Garment Visual */}
                      <div className="relative flex-1 overflow-hidden">
                        <CloudinaryImage
                          publicId={item.public_id}
                          alt={item.title}
                          transforms={{ width: 720, crop: 'fill', aspectRatio: '4:5' }}
                          className="w-full h-full object-cover"
                          fallbackSpec={{
                            title: item.title,
                            code: item.window_code,
                            tone: item.tone,
                            silhouette: item.silhouette,
                          }}
                        />

                        {/* Bottom Card Overlay */}
                        <div className="absolute inset-x-0 bottom-0 p-5 bg-gradient-to-t from-[var(--bg-black)] via-[var(--bg-black)]/85 to-transparent">
                          <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink-on-navy-muted)] uppercase">
                            {item.edition_label}
                          </p>
                          <h3 className="font-editorial text-xl sm:text-2xl font-bold text-white mt-1">
                            {item.title}
                          </h3>
                          <div className="flex items-center justify-between mt-2">
                            <span className="font-mono text-sm font-semibold text-white">
                              {formatInr(item.offer_price_inr)}
                            </span>
                            <span className="font-mono text-[10px] tracking-[0.16em] text-[var(--accent-blue)] uppercase">
                              {isActive ? 'CLICK CARD TO ADVANCE →' : 'SELECT WINDOW'}
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Deck Controls: PREV / Step Bars / NEXT WINDOW */}
            <div className="max-w-[440px] mx-auto mt-7 flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex items-center gap-2 px-4 py-2.5 border border-[var(--border-navy-strong)] bg-[var(--surface-navy)] hover:border-white text-xs font-mono uppercase tracking-[0.16em] text-white transition-colors rounded-arch"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> PREV
              </button>

              <div className="flex items-center gap-1.5" role="tablist" aria-label="Window steps">
                {windows.map((win, idx) => (
                  <button
                    key={win.id}
                    type="button"
                    role="tab"
                    aria-selected={idx === activeIndex}
                    aria-label={`Select ${win.window_code}`}
                    onClick={() => jumpTo(idx)}
                    className={`h-1.5 transition-all duration-300 rounded-none ${
                      idx === activeIndex
                        ? 'w-7 bg-[var(--accent-blue)]'
                        : 'w-2.5 bg-white/25 hover:bg-white/55'
                    }`}
                  />
                ))}
              </div>

              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-xs font-mono uppercase tracking-[0.16em] text-white transition-colors rounded-arch"
              >
                NEXT WINDOW <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: Garment / Deal Detail Inspector */}
          <div className="lg:col-span-6">
            <div className="p-6 sm:p-8 lg:p-10 bg-[var(--surface-navy)] border border-[var(--border-navy)] rounded-arch deck-elevation space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[var(--border-navy)]">
                <div>
                  <span className="eyebrow-label text-[var(--accent-blue)]">
                    {activeItem.window_code} · {activeItem.category_label}
                  </span>
                  <h3 className="editorial-heading text-2xl sm:text-3xl font-bold text-white mt-1.5">
                    {activeItem.title}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[var(--accent-blue)]/20 border border-[var(--accent-blue)] text-[var(--ink-ivory)] font-mono text-[11px] uppercase tracking-[0.14em] rounded-arch">
                  <Sparkles className="w-3 h-3 text-[var(--accent-blue)]" />
                  {activeItem.deal_badge}
                </span>
              </div>

              {/* Pricing Block */}
              <div className="flex flex-wrap items-baseline gap-4">
                <span className="font-editorial text-3xl sm:text-4xl font-bold text-white">
                  {formatInr(activeItem.offer_price_inr)}
                </span>
                <span className="font-mono text-sm text-[var(--ink-on-navy-muted)] line-through">
                  {formatInr(activeItem.mrp_inr)}
                </span>
                {savingsInr > 0 && (
                  <span className="font-mono text-xs text-[var(--accent-blue)] uppercase tracking-[0.12em]">
                    SAVE {formatInr(savingsInr)}
                  </span>
                )}
              </div>

              {/* Technical Fabric & Fit Specifications */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-[var(--bg-navy)] border border-[var(--border-navy)] rounded-arch">
                  <p className="eyebrow-label text-[var(--ink-on-navy-muted)]">FABRIC SPEC</p>
                  <p className="text-xs sm:text-sm text-[var(--ink-ivory)] mt-1.5 leading-relaxed">
                    {activeItem.fabric_spec}
                  </p>
                </div>

                <div className="p-4 bg-[var(--bg-navy)] border border-[var(--border-navy)] rounded-arch">
                  <p className="eyebrow-label text-[var(--ink-on-navy-muted)]">ARCHITECTURAL FIT</p>
                  <p className="text-xs sm:text-sm text-[var(--ink-ivory)] mt-1.5 leading-relaxed">
                    {activeItem.fit_notes}
                  </p>
                </div>
              </div>

              {/* Sizes + Release Timing */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                <div>
                  <p className="eyebrow-label text-[var(--ink-on-navy-muted)] mb-2">
                    ALLOCATED SIZES
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeItem.available_sizes.map((size) => (
                      <span
                        key={size}
                        className="px-2.5 py-1 border border-[var(--border-navy-strong)] font-mono text-[11px] text-white rounded-sharp"
                      >
                        {size}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="sm:text-right">
                  <p className="eyebrow-label text-[var(--ink-on-navy-muted)]">RELEASE WINDOW</p>
                  <p className="font-mono text-xs text-white mt-1.5">
                    {activeItem.release_date_label}
                  </p>
                </div>
              </div>

              {/* Action CTA */}
              <div className="pt-4 border-t border-[var(--border-navy)] flex flex-col sm:flex-row gap-3">
                <Link
                  to={activeItem.target_route}
                  className="flex-1 py-3.5 px-6 bg-[var(--accent-blue)] hover:bg-[var(--accent-blue-hover)] text-white font-mono text-xs uppercase tracking-[0.16em] flex items-center justify-center gap-2 transition-colors rounded-arch"
                >
                  {activeItem.cta_label} <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/collections/all"
                  className="py-3.5 px-5 border border-[var(--border-navy-strong)] hover:border-white text-[var(--ink-ivory)] font-mono text-xs uppercase tracking-[0.16em] flex items-center justify-center transition-colors rounded-arch"
                >
                  ALL PRODUCTS
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
