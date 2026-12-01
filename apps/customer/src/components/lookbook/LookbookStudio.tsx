/**
 * LookbookStudio.tsx
 *
 * Interactive "TRY THE LOOK." fashion runway section matching the reference video:
 *  - Pure white editorial studio layout
 *  - Opening 5-model horizontal lineup in Three.js with center focus & softer side models
 *  - Smooth transition to Selected-Model Detail State + right-side "IN THIS LOOK" panel
 *  - Numbered interactive garment pins (3D-to-screen projected)
 *  - Minimal bottom look navigation: < | 01 02 03 04 05 06 | Pause/Play | >
 *  - Responsive mobile bottom drawer for "IN THIS LOOK"
 */

import React, { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, ShoppingBag } from 'lucide-react';
import { LOOKBOOK_OUTFITS } from './lookbookFixtures';
import { LookbookThreeCanvas } from './LookbookThreeCanvas';
import { InThisLookPanel } from './InThisLookPanel';
import type { LookbookViewMode } from './types';

interface LookbookStudioProps {
  className?: string;
}

export const LookbookStudio: React.FC<LookbookStudioProps> = ({ className = '' }) => {
  const prefersReducedMotion =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<LookbookViewMode>('lineup');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(!prefersReducedMotion);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const total = LOOKBOOK_OUTFITS.length;
  const activeOutfit = LOOKBOOK_OUTFITS[activeIndex] ?? LOOKBOOK_OUTFITS[0];

  // Auto-presentation timer (cycles looks 01..06 smoothly while playing in lineup mode)
  useEffect(() => {
    if (!isPlaying || viewMode === 'detail' || prefersReducedMotion) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
      setSelectedProductId(null);
    }, 5200);
    return () => window.clearInterval(id);
  }, [isPlaying, viewMode, total, prefersReducedMotion]);

  const handleSelectIndex = useCallback((idx: number) => {
    setActiveIndex(idx);
    const nextOutfit = LOOKBOOK_OUTFITS[idx];
    setSelectedProductId(nextOutfit?.products[0]?.id ?? null);
  }, []);

  const handleEnterDetail = useCallback((idx: number) => {
    setIsPlaying(false);
    setActiveIndex(idx);
    setViewMode('detail');
    setMobileDrawerOpen(true);
    const nextOutfit = LOOKBOOK_OUTFITS[idx];
    setSelectedProductId((prev) => {
      const stillInLook = nextOutfit?.products.some((p) => p.id === prev);
      return stillInLook ? prev : nextOutfit?.products[0]?.id ?? null;
    });
  }, []);

  const handleBackToLineup = useCallback(() => {
    setViewMode('lineup');
    setMobileDrawerOpen(false);
    setSelectedProductId(null);
  }, []);

  const handleSelectPin = useCallback(
    (productId: string) => {
      setIsPlaying(false);
      setViewMode('detail');
      setSelectedProductId(productId);
      setMobileDrawerOpen(true);
    },
    []
  );

  const handlePrev = useCallback(() => {
    setIsPlaying(false);
    handleSelectIndex((activeIndex - 1 + total) % total);
  }, [activeIndex, total, handleSelectIndex]);

  const handleNext = useCallback(() => {
    setIsPlaying(false);
    handleSelectIndex((activeIndex + 1) % total);
  }, [activeIndex, total, handleSelectIndex]);

  const togglePlay = useCallback(() => {
    setIsPlaying((prev) => {
      const next = !prev;
      if (next && viewMode === 'detail') {
        setViewMode('lineup');
      }
      return next;
    });
  }, [viewMode]);

  const progressPct = ((activeIndex + 1) / total) * 100;

  return (
    <section
      id="lookbook-studio"
      aria-label="VIDEYA Interactive Lookbook — Try The Look"
      className={`scroll-mt-24 py-8 sm:py-10 lg:py-10 bg-white text-[var(--color-deep-blue)] border-b border-[var(--border-subtle)] ${className}`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Clean Editorial Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-3 mb-4 sm:mb-5">
          <div>
            <div className="inline-flex items-center gap-2 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
              <span className="font-mono text-[10px] tracking-[0.2em] text-[var(--color-deep-blue)] uppercase font-semibold">
                VIDEYA RUNWAY // DROP 04
              </span>
            </div>

            <h2 className="font-editorial text-3xl sm:text-5xl font-bold text-[var(--color-deep-blue)] uppercase tracking-tight">
              TRY THE LOOK.
            </h2>

            <p className="text-sm sm:text-base text-[var(--ink-secondary)] mt-1.5">
              Six looks, styled head to toe. Tap a pin to discover each piece.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {viewMode === 'lineup' ? (
              <button
                type="button"
                onClick={() => handleEnterDetail(activeIndex)}
                className="px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[11px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
              >
                Inspect {activeOutfit.lookCode} →
              </button>
            ) : (
              <span className="hidden lg:inline-block font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--ink-muted)]">
                DETAIL VIEW · {activeOutfit.lookCode}
              </span>
            )}
          </div>
        </div>

        {/* Main Runway Stage + Responsive Product Panel */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left / Full-Width Three.js Runway Canvas */}
          <div
            className={
              viewMode === 'detail'
                ? 'lg:col-span-7 xl:col-span-8 transition-all duration-500'
                : 'lg:col-span-12 transition-all duration-500'
            }
          >
            <LookbookThreeCanvas
              outfits={LOOKBOOK_OUTFITS}
              activeIndex={activeIndex}
              viewMode={viewMode}
              selectedProductId={selectedProductId}
              onSelectIndex={handleSelectIndex}
              onEnterDetail={handleEnterDetail}
              onBackToLineup={handleBackToLineup}
              onSelectPin={handleSelectPin}
            />
          </div>

          {/* Desktop Right-Side "IN THIS LOOK" Panel (Shown when a model/pin is selected) */}
          {viewMode === 'detail' && (
            <div className="hidden lg:block lg:col-span-5 xl:col-span-4">
              <InThisLookPanel
                outfit={activeOutfit}
                selectedProductId={selectedProductId}
                onSelectProduct={setSelectedProductId}
              />
            </div>
          )}
        </div>

        {/* Mobile Trigger Bar when Drawer is Collapsed */}
        <div className="lg:hidden mt-4 flex items-center justify-between gap-3 p-3.5 bg-[var(--color-ice-blue)]/45 border border-[var(--color-ice-blue)] rounded-arch">
          <div className="min-w-0">
            <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)] block">
              {activeOutfit.lookCode} · {activeOutfit.products.length} PIECES
            </span>
            <p className="font-editorial text-sm font-bold text-[var(--color-deep-blue)] truncate">
              {activeOutfit.title}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setViewMode('detail');
              setMobileDrawerOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[var(--color-fuchsia)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp shrink-0"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> IN THIS LOOK
          </button>
        </div>

        {/* Bottom Minimal Look Navigation Bar (< | 01 02 03 04 05 06 | Pause/Play | >) */}
        <div className="mt-4 pt-4 border-t border-[var(--color-ice-blue)] flex flex-col gap-3">
          {/* Thin Active Progress Track */}
          <div className="w-full h-[2px] bg-[var(--color-ice-blue)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-fuchsia)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Prev + 01..06 Numbers + Next */}
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto">
              <button
                type="button"
                onClick={handlePrev}
                aria-label="Previous look"
                className="w-8 h-8 flex items-center justify-center border border-[var(--color-ice-blue)] hover:border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] rounded-sharp transition-colors cursor-pointer shrink-0"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="flex items-center gap-1" role="tablist" aria-label="Select Look 01 to 06">
                {LOOKBOOK_OUTFITS.map((outfit, idx) => {
                  const isActive = idx === activeIndex;
                  return (
                    <button
                      key={outfit.id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      aria-label={`${outfit.lookCode}: ${outfit.title}`}
                      onClick={() => {
                        setIsPlaying(false);
                        handleSelectIndex(idx);
                      }}
                      className={`px-2.5 sm:px-3 py-1.5 font-mono text-xs tracking-[0.14em] rounded-sharp cursor-pointer ${
                        isActive
                          ? 'bg-[var(--color-fuchsia)] text-white font-bold shadow-2xs'
                          : 'bg-white text-[var(--color-deep-blue)] hover:bg-[var(--color-ice-blue)]/50 border border-transparent hover:border-[var(--color-ice-blue)]'
                      }`}
                    >
                      {outfit.lookNumber}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={handleNext}
                aria-label="Next look"
                className="w-8 h-8 flex items-center justify-center border border-[var(--color-ice-blue)] hover:border-[var(--color-deep-blue)] text-[var(--color-deep-blue)] rounded-sharp transition-colors cursor-pointer shrink-0"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Pause / Play Auto-Presentation Control + Active Title */}
            <div className="flex items-center gap-3 ml-auto">
              <span className="hidden sm:inline font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                {activeOutfit.lookCode} / 0{total} — {activeOutfit.title}
              </span>

              <button
                type="button"
                onClick={togglePlay}
                aria-label={isPlaying ? 'Pause auto presentation' : 'Play auto presentation'}
                aria-pressed={isPlaying}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-[var(--color-deep-blue)]/30 hover:border-[var(--color-fuchsia)] text-[var(--color-deep-blue)] hover:text-[var(--color-fuchsia)] font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
              >
                {isPlaying ? (
                  <>
                    <Pause className="w-3 h-3" /> Pause
                  </>
                ) : (
                  <>
                    <Play className="w-3 h-3" /> Play
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Mobile Bottom Sheet Drawer for "IN THIS LOOK" */}
      {mobileDrawerOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="In This Look Mobile Drawer"
        >
          <div
            className="fixed inset-0 bg-[var(--color-deep-blue)]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-full max-h-[85vh] overflow-y-auto rounded-t-arch shadow-2xl bg-white">
            <InThisLookPanel
              outfit={activeOutfit}
              selectedProductId={selectedProductId}
              onSelectProduct={setSelectedProductId}
              onCloseMobile={() => setMobileDrawerOpen(false)}
            />
          </div>
        </div>
      )}
    </section>
  );
};
