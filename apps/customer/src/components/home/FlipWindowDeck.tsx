import { ReleaseClock } from './ReleaseClock';
import { KeyboardEvent, useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Layers, Sparkles } from 'lucide-react';
import { GarmentStudy } from '@/components/common/GarmentStudy';
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useRevealOnScroll } from '@/lib/useRevealOnScroll';
import { formatInr } from '@/services/catalogService';
import type { DropWindowItem } from '@/types/catalog';

interface FlipWindowDeckProps {
  windows: DropWindowItem[];
  loading?: boolean;
  editorial?: boolean;
}

export function FlipWindowDeck({ windows, loading = false, editorial = false }: FlipWindowDeckProps) {
  const { ref, isVisible } = useRevealOnScroll<HTMLElement>();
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
      <section className="py-20 bg-[var(--color-deep-blue)] text-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
          <div className="h-[520px] bg-white/10 border border-white/15 animate-pulse rounded-arch" />
        </div>
      </section>
    );
  }

  if (total === 0) {
    return null;
  }

  const activeItem = windows[activeIndex] ?? windows[0];
  const savingsInr = Math.max(0, activeItem.mrp_inr - activeItem.offer_price_inr);
  const formattedStep = String(activeIndex + 1).padStart(2, '0');
  const formattedTotal = String(total).padStart(2, '0');

  return (
    <section
      ref={ref}
      aria-labelledby="flip-window-heading"
      tabIndex={0}
      onKeyDown={handleKeyDown}
      className={`py-14 sm:py-24 bg-[var(--color-deep-blue)] text-white bg-architectural-grid border-b border-white/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-fuchsia)] reveal-band ${
        isVisible ? 'reveal-band-visible' : 'reveal-band-hidden'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Top Header + Step Counter */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-10 sm:mb-14">
          <div>
            <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--color-fuchsia)] text-white rounded-sharp mb-3">
              <Layers className="w-3.5 h-3.5" />
              <span className="eyebrow-label text-white font-semibold">
                04 / {editorial ? 'DESIGN ARCHIVE' : 'RELEASE CALENDAR'}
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
            <span className="hidden sm:inline font-mono text-[11px] tracking-[0.16em] text-[var(--color-ice-blue)] uppercase">
              SELECT A WINDOW · ← / →
            </span>
            <div className="px-3.5 py-2 bg-white/10 border border-white/25 rounded-arch font-mono text-xs tracking-[0.18em]">
              <span className="text-white font-bold px-1.5 py-0.5 bg-[var(--color-fuchsia)] rounded-sharp mr-1">
                {formattedStep}
              </span>
              <span className="text-[var(--color-ice-blue)]">/ {formattedTotal}</span>
            </div>
          </div>
        </div>

        <div className="release-track" aria-hidden="true">
          <span style={{ transform: `scaleX(${(activeIndex + 1) / total})` }} />
        </div>
        {/* Main Split Stage: Left 3D Layered Deck | Right Detail Inspector */}
        <div className="release-stage grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left: Layered Stacked 3D Perspective Cards */}
          <div className="lg:col-span-6">
            <div className="relative h-[400px] sm:h-[510px] w-full max-w-[440px] mx-auto perspective-stage select-none">
              {windows.map((item, idx) => {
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
                    tabIndex={isActive ? 0 : -1}
                    aria-hidden={!isActive}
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
                    className={`absolute inset-0 w-full h-full text-left preserve-3d backface-hidden transition-all duration-700 transition-architectural rounded-2xl overflow-hidden border ${
                      isActive
                        ? 'border-[var(--color-fuchsia)] deck-elevation cursor-pointer'
                        : 'border-white/25 cursor-pointer hover:border-[var(--color-ice-blue)]'
                    }`}
                  >
                    <div className="relative w-full h-full bg-white flex flex-col">
                      {/* Card Top Window Strip */}
                      <div className="px-4 py-2.5 bg-[var(--color-deep-blue)] border-b border-white/15 flex items-center justify-between">
                        <span className="px-2 py-0.5 bg-[var(--color-fuchsia)] font-mono text-[10px] tracking-[0.18em] text-white uppercase font-semibold rounded-sharp">
                          {item.window_code}
                        </span>
                        <span className="font-mono text-[10px] tracking-[0.14em] text-[var(--color-ice-blue)] uppercase">
                          {editorial ? 'DESIGN PREVIEW' : item.deal_badge}
                        </span>
                      </div>

                      {/* Garment Visual (Clean natural photography) */}
                      <div className="relative flex-1 bg-[var(--color-ice-blue)]/40 overflow-hidden">
                        {editorial ? <GarmentStudy title={item.title} /> : <CloudinaryImage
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
                        />}
                      </div>

                      {/* Clean White Card Caption Footer */}
                      <div className="p-4 bg-white border-t border-[var(--border-subtle)]">
                        <p className="font-mono text-[10px] tracking-[0.16em] text-[var(--ink-muted)] uppercase">
                          {editorial ? item.category_label : item.edition_label}
                        </p>
                        <h3 className="font-editorial text-lg sm:text-xl font-bold text-[var(--color-deep-blue)] mt-0.5">
                          {item.title}
                        </h3>
                        <div className="flex items-center justify-between mt-1.5">
                          <span className="font-mono text-sm font-bold text-[var(--color-deep-blue)]">
                        {editorial ? item.window_code : item.offer_price_inr > 0 ? formatInr(item.offer_price_inr) : item.release_date_label}
                          </span>
                          <span className="font-mono text-[10px] font-semibold tracking-[0.16em] text-[var(--color-fuchsia)] uppercase">
                            {isActive ? 'CLICK CARD TO ADVANCE →' : 'SELECT WINDOW'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Deck Controls: PREV / Step Bars / NEXT WINDOW */}
              <div className="max-w-[440px] mx-auto mt-6 flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={goPrev}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 border border-white/35 bg-transparent hover:bg-white hover:text-[var(--color-deep-blue)] text-xs font-mono uppercase tracking-[0.16em] text-white active:scale-95 transition-all rounded-full cursor-pointer"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> PREV
              </button>

                <div className="flex flex-wrap items-center gap-1" role="group" aria-label="Window steps">
                {windows.map((win, idx) => (
                  <button
                    key={win.id}
                    type="button"

                    aria-pressed={idx === activeIndex}
                    aria-label={`Select ${win.window_code}`}
                    onClick={() => jumpTo(idx)}
                    className="window-tab"
                    >{String(idx + 1).padStart(2, '0')}</button>
                ))}
              </div>

              <button
                type="button"
                onClick={goNext}
                className="inline-flex items-center gap-2 min-h-[44px] px-4 py-2.5 bg-[var(--color-fuchsia)] hover:bg-white hover:text-[var(--color-deep-blue)] text-xs font-mono font-semibold uppercase tracking-[0.16em] text-white active:scale-95 transition-all rounded-full cursor-pointer"
              >
                NEXT <span className="hidden sm:inline">WINDOW</span> <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Right: Garment / Deal Detail Inspector */}
          <div className="lg:col-span-6">
            <div key={activeItem.id} data-phase={editorial ? "archive" : activeItem.schedule?.phase} className="release-inspector ice-pane p-5 sm:p-8 lg:p-10 bg-white text-[var(--color-deep-blue)] border border-white/20 rounded-2xl deck-elevation space-y-5 sm:space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-[var(--border-subtle)]">
                <div>
                  <span className="eyebrow-label text-[var(--color-fuchsia)] font-semibold">
                    {activeItem.window_code} · {activeItem.category_label}
                  </span>
                  <h3 className="editorial-heading text-2xl sm:text-3xl font-bold text-[var(--color-deep-blue)] mt-1.5">
                    {activeItem.title}
                  </h3>
                </div>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[var(--color-fuchsia)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-arch">
                  <Sparkles className="w-3 h-3" />
                  {editorial ? 'DESIGN PREVIEW' : activeItem.deal_badge}
                </span>
              </div>

              {/* Pricing Block */}
              {!editorial && activeItem.offer_price_inr > 0 && (
              <div className="flex flex-wrap items-baseline gap-4">
                <span className="font-editorial text-3xl sm:text-4xl font-bold text-[var(--color-deep-blue)]">
                  {formatInr(activeItem.offer_price_inr)}
                </span>
                <span className="font-mono text-sm text-[var(--ink-muted)] line-through">
                  {formatInr(activeItem.mrp_inr)}
                </span>
                {savingsInr > 0 && (
                  <span className="px-2 py-0.5 bg-[var(--color-ice-blue)] font-mono text-xs font-bold text-[var(--color-fuchsia)] uppercase tracking-[0.12em] rounded-sharp">
                    SAVE {formatInr(savingsInr)}
                  </span>
                )}
              </div>)}

              {/* Technical Fabric & Fit Specifications */}
              {!activeItem.schedule && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 bg-[var(--color-ice-blue)]/65 border border-[var(--border-subtle)] rounded-arch">
                  <p className="eyebrow-label text-[var(--ink-muted)]">FABRIC SPEC</p>
                  <p className="text-xs sm:text-sm text-[var(--color-deep-blue)] font-medium mt-1.5 leading-relaxed">
                    {activeItem.fabric_spec}
                  </p>
                </div>

                <div className="p-4 bg-[var(--color-ice-blue)]/65 border border-[var(--border-subtle)] rounded-arch">
                  <p className="eyebrow-label text-[var(--ink-muted)]">ARCHITECTURAL FIT</p>
                  <p className="text-xs sm:text-sm text-[var(--color-deep-blue)] font-medium mt-1.5 leading-relaxed">
                    {activeItem.fit_notes}
                  </p>
                </div>
              </div>)}

              {/* The local design archive only describes the garments. */}
              {editorial ? <p className="edition-availability">Release schedule unavailable. Check the collection for current prices and sizes.</p> : (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-2">
                {!activeItem.schedule && (
                <div>
                  <p className="eyebrow-label text-[var(--ink-muted)] mb-2">
                    ALLOCATED SIZES
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {activeItem.available_sizes.map((size) => (
                      <span
                        key={size}
                        className="px-2.5 py-1 bg-[var(--color-ice-blue)]/50 border border-[var(--border-subtle)] font-mono text-[11px] font-semibold text-[var(--color-deep-blue)] rounded-sharp"
                      >
                        {size}
                      </span>
                    ))}
                  </div>
                </div>)}

                <div className="sm:text-right">
                  <p className="eyebrow-label text-[var(--ink-muted)]">RELEASE WINDOW</p>
                  <p className="font-mono text-xs font-semibold text-[var(--color-deep-blue)] mt-1.5">
                    {activeItem.release_date_label}
                  </p>
                  <ReleaseClock key={activeItem.id} item={activeItem} />
                </div>
              </div>)}

              {/* Action CTA */}
              <div className="pt-4 border-t border-[var(--border-subtle)] flex flex-col sm:flex-row gap-3">
                <Link
                  to={activeItem.target_route}
                  className="flex-1 min-h-[46px] py-3.5 px-6 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center gap-2 active:scale-[0.98] transition-all rounded-full"
                >
                  {editorial ? 'Explore the design' : activeItem.cta_label} <ArrowRight className="w-4 h-4" />
                </Link>
                <Link
                  to="/collections/all"
                  className="min-h-[46px] py-3.5 px-5 border border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] hover:bg-[var(--color-deep-blue)] hover:text-white font-mono text-xs font-semibold uppercase tracking-[0.16em] flex items-center justify-center active:scale-[0.98] transition-all rounded-full"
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
