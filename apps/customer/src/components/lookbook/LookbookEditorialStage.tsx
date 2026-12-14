import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import type { LookbookOutfit } from './types';

interface LookbookEditorialStageProps {
  outfits: LookbookOutfit[];
  activeIndex: number;
  selectedProductId: string | null;
  onSelectIndex: (nextIndex: number) => void;
  onSelectPin: (productId: string) => void;
  onInteract?: () => void;
  className?: string;
}

function resolveModelSrc(outfit: LookbookOutfit, failedMap: Record<string, boolean>): string {
  if (!failedMap[outfit.id] && outfit.modelCutoutImage) {
    return outfit.modelCutoutImage;
  }
  return outfit.modelImage || outfit.modelCutoutImage;
}

export const LookbookEditorialStage: React.FC<LookbookEditorialStageProps> = ({
  outfits,
  activeIndex,
  selectedProductId,
  onSelectIndex,
  onSelectPin,
  onInteract,
  className = '',
}) => {
  const total = outfits.length;
  const activeOutfit = outfits[activeIndex] ?? outfits[0];

  const prevIdxRef = useRef<number>(activeIndex);
  const [transitionInfo, setTransitionInfo] = useState<{
    exitingOutfit: LookbookOutfit | null;
    direction: 'next' | 'prev';
    cycle: number;
  }>({
    exitingOutfit: null,
    direction: 'next',
    cycle: 0,
  });

  const [failedCutouts, setFailedCutouts] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  useEffect(() => {
    const prevIdx = prevIdxRef.current;
    if (prevIdx === activeIndex || total <= 1) return;

    const forwardSteps = (activeIndex - prevIdx + total) % total;
    const backwardSteps = (prevIdx - activeIndex + total) % total;
    const direction: 'next' | 'prev' = forwardSteps <= backwardSteps ? 'next' : 'prev';

    setTransitionInfo((prev) => ({
      exitingOutfit: outfits[prevIdx] ?? null,
      direction,
      cycle: prev.cycle + 1,
    }));
    prevIdxRef.current = activeIndex;

    const clearTimer = window.setTimeout(() => {
      setTransitionInfo((prev) => ({ ...prev, exitingOutfit: null }));
    }, 760);

    return () => window.clearTimeout(clearTimer);
  }, [activeIndex, outfits, total]);

  // Preload immediate adjacent look cutout images smoothly
  useEffect(() => {
    if (total <= 1 || typeof window === 'undefined') return;
    const nextOutfit = outfits[(activeIndex + 1) % total];
    const prevOutfit = outfits[(activeIndex - 1 + total) % total];
    [nextOutfit, prevOutfit].forEach((candidate) => {
      if (!candidate) return;
      const src = candidate.modelCutoutImage || candidate.modelImage;
      if (src) {
        const img = new window.Image();
        img.src = src;
      }
    });
  }, [activeIndex, outfits, total]);

  const prevIndex = (activeIndex - 1 + total) % total;
  const nextIndex = (activeIndex + 1) % total;

  const showLeftAlternate = total >= 2 && prevIndex !== activeIndex;
  const showRightAlternate = total >= 3 && nextIndex !== activeIndex && nextIndex !== prevIndex;

  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null || total <= 1) return;
    const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 48) return;
    onInteract?.();
    if (delta < 0) {
      onSelectIndex(nextIndex);
    } else {
      onSelectIndex(prevIndex);
    }
  };

  if (!activeOutfit) return null;

  return (
    <div
      data-testid="lookbook-editorial-stage"
      aria-label={`Editorial Fashion Stage — ${activeOutfit.lookCode}: ${activeOutfit.title}`}
      onMouseEnter={() => onInteract?.()}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      className={`relative w-full h-[470px] sm:h-[560px] lg:h-[640px] bg-gradient-to-b from-[#FFFFFF] via-[#F7F9FB] to-[#EBF0F5] border border-[var(--border-subtle)] rounded-arch overflow-hidden select-none ${className}`}
    >
      {/* Subtle Studio Horizon & Floor Shadow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#DDE5EE]/70 to-transparent"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-7 w-52 sm:w-64 h-6 rounded-full bg-[radial-gradient(ellipse_at_center,rgba(19,67,113,0.22)_0%,rgba(19,67,113,0)_72%)]"
      />

      {/* Top Studio Identity & Look Indicator Strip */}
      <div className="absolute top-3.5 inset-x-3.5 sm:top-5 sm:inset-x-5 z-30 flex items-center justify-between gap-2 pointer-events-none">
        <div className="inline-flex items-center gap-2 px-2.5 py-1 bg-white/90 backdrop-blur-xs border border-[var(--border-subtle)] rounded-sharp pointer-events-auto">
          <VideyaLogo variant="mark" surface="light" className="w-4 h-4 shrink-0" />
          <span className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-[var(--color-deep-blue)]">
            {activeOutfit.lookCode}
          </span>
          <span className="font-mono text-[10px] text-[var(--ink-muted)]">
            / {String(total).padStart(2, '0')}
          </span>
        </div>

        <span className="px-2.5 py-1 bg-[var(--color-deep-blue)] text-white font-mono text-[9px] sm:text-[10px] font-semibold uppercase tracking-[0.16em] rounded-sharp">
          {activeOutfit.campaignLabel || activeOutfit.seasonTag || 'VIDEYA STUDIO'}
        </span>
      </div>

      {/* Left Alternate Model (Smaller Scale — Click to Glide into Hero Center) */}
      {showLeftAlternate && (
        <button
          type="button"
          onClick={() => {
            onInteract?.();
            onSelectIndex(prevIndex);
          }}
          aria-label={`Select previous ${outfits[prevIndex].lookCode}: ${outfits[prevIndex].title}`}
          className="hidden md:flex absolute left-2 xl:left-5 bottom-8 top-14 w-[24%] xl:w-[25%] z-10 items-end justify-center opacity-45 hover:opacity-85 transition-all duration-500 ease-out cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-fuchsia)] rounded-arch"
        >
          <img
            src={resolveModelSrc(outfits[prevIndex], failedCutouts)}
            alt={`${outfits[prevIndex].lookCode} — ${outfits[prevIndex].title}`}
            onError={() =>
              setFailedCutouts((prev) => ({ ...prev, [outfits[prevIndex].id]: true }))
            }
            className="max-h-[82%] w-auto object-contain scale-90 group-hover:scale-95 transition-transform duration-500 filter blur-[0.4px] group-hover:blur-0 drop-shadow-[0_14px_20px_rgba(19,67,113,0.16)]"
            loading="lazy"
          />
          <span className="sr-only sm:not-sr-only absolute bottom-2 px-2 py-0.5 bg-white/90 border border-[var(--border-subtle)] font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--color-deep-blue)] opacity-0 group-hover:opacity-100 transition-opacity rounded-sharp">
            {outfits[prevIndex].lookCode}
          </span>
        </button>
      )}

      {/* Right Alternate Model (Smaller Scale — Click to Glide into Hero Center) */}
      {showRightAlternate && (
        <button
          type="button"
          onClick={() => {
            onInteract?.();
            onSelectIndex(nextIndex);
          }}
          aria-label={`Select next ${outfits[nextIndex].lookCode}: ${outfits[nextIndex].title}`}
          className="hidden md:flex absolute right-2 xl:right-5 bottom-8 top-14 w-[24%] xl:w-[25%] z-10 items-end justify-center opacity-45 hover:opacity-85 transition-all duration-500 ease-out cursor-pointer group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-fuchsia)] rounded-arch"
        >
          <img
            src={resolveModelSrc(outfits[nextIndex], failedCutouts)}
            alt={`${outfits[nextIndex].lookCode} — ${outfits[nextIndex].title}`}
            onError={() =>
              setFailedCutouts((prev) => ({ ...prev, [outfits[nextIndex].id]: true }))
            }
            className="max-h-[82%] w-auto object-contain scale-90 group-hover:scale-95 transition-transform duration-500 filter blur-[0.4px] group-hover:blur-0 drop-shadow-[0_14px_20px_rgba(19,67,113,0.16)]"
            loading="lazy"
          />
          <span className="sr-only sm:not-sr-only absolute bottom-2 px-2 py-0.5 bg-white/90 border border-[var(--border-subtle)] font-mono text-[9px] uppercase tracking-[0.14em] text-[var(--color-deep-blue)] opacity-0 group-hover:opacity-100 transition-opacity rounded-sharp">
            {outfits[nextIndex].lookCode}
          </span>
        </button>
      )}

      {/* Hero Stage Area (Exiting Ghost + Entering Featured Model + Synchronized Garment Pins) */}
      <div className="relative z-20 w-full h-full flex items-end justify-center pt-12 pb-6 sm:pb-8 pointer-events-none">
        {/* Exiting Hero Model Snapshot */}
        {transitionInfo.exitingOutfit && (
          <div
            key={`exit-${transitionInfo.cycle}-${transitionInfo.exitingOutfit.id}`}
            aria-hidden="true"
            className={`absolute inset-x-0 top-12 bottom-6 sm:bottom-8 flex items-end justify-center pointer-events-none ${
              transitionInfo.direction === 'next'
                ? 'animate-lookbook-exit-next'
                : 'animate-lookbook-exit-prev'
            }`}
          >
            <img
              src={resolveModelSrc(transitionInfo.exitingOutfit, failedCutouts)}
              alt=""
              className="max-h-[96%] max-w-[78%] sm:max-w-[54%] object-contain drop-shadow-[0_24px_34px_rgba(19,67,113,0.20)]"
            />
          </div>
        )}

        {/* Active Hero Model + Interactive Hotspots */}
        <div
          key={`enter-${transitionInfo.cycle}-${activeOutfit.id}`}
          className={`relative h-full flex items-end justify-center pointer-events-auto ${
            transitionInfo.cycle > 0
              ? transitionInfo.direction === 'next'
                ? 'animate-lookbook-enter-next'
                : 'animate-lookbook-enter-prev'
              : ''
          }`}
        >
          <div className="relative h-full flex items-end justify-center">
            <img
              src={resolveModelSrc(activeOutfit, failedCutouts)}
              alt={`${activeOutfit.lookCode} — ${activeOutfit.title}: ${activeOutfit.subtitle}`}
              onError={() =>
                setFailedCutouts((prev) => ({ ...prev, [activeOutfit.id]: true }))
              }
              loading="eager"
              decoding="async"
              className="max-h-[96%] w-auto max-w-[82vw] sm:max-w-[400px] lg:max-w-[440px] object-contain drop-shadow-[0_26px_38px_rgba(19,67,113,0.22)]"
            />

            {/* Synchronized Interactive Garment Pins */}
            {activeOutfit.hotspots.map((pin) => {
              const [lx, ly] = pin.localPosition;
              const leftPct = Math.min(82, Math.max(18, 50 + lx * 48));
              const topPct = Math.min(88, Math.max(14, 50 - (ly / 1.75) * 44));
              const isSelected = selectedProductId === pin.productId;

              return (
                <button
                  key={`${activeOutfit.id}-${pin.productId}`}
                  type="button"
                  onClick={() => {
                    onInteract?.();
                    onSelectPin(pin.productId);
                  }}
                  style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                  aria-label={`Inspect piece ${pin.pinNumber}: ${pin.label}`}
                  aria-pressed={isSelected}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 sm:w-7 sm:h-7 rounded-full font-mono text-[10px] font-bold flex items-center justify-center transition-all cursor-pointer shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-fuchsia)] ${
                    isSelected
                      ? 'bg-[var(--color-fuchsia)] text-white scale-115 ring-4 ring-[var(--color-fuchsia)]/25'
                      : 'bg-white/95 text-[var(--color-deep-blue)] border border-[var(--color-deep-blue)]/40 hover:bg-[var(--color-fuchsia)] hover:text-white hover:border-[var(--color-fuchsia)]'
                  }`}
                >
                  {pin.pinNumber}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Studio Arrow Controls */}
      {total > 1 && (
        <>
          <button
            type="button"
            onClick={() => {
              onInteract?.();
              onSelectIndex(prevIndex);
            }}
            aria-label="Previous look"
            className="absolute left-2.5 sm:left-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 bg-white/92 hover:bg-[var(--color-fuchsia)] text-[var(--color-deep-blue)] hover:text-white border border-[var(--border-strong)] rounded-full flex items-center justify-center shadow-sm transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              onInteract?.();
              onSelectIndex(nextIndex);
            }}
            aria-label="Next look"
            className="absolute right-2.5 sm:right-4 top-1/2 -translate-y-1/2 z-30 w-9 h-9 sm:w-10 sm:h-10 bg-white/92 hover:bg-[var(--color-fuchsia)] text-[var(--color-deep-blue)] hover:text-white border border-[var(--border-strong)] rounded-full flex items-center justify-center shadow-sm transition-colors cursor-pointer"
          >
            <ChevronRight className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>
        </>
      )}

      {/* Bottom Floating Look Label Pill */}
      <div className="absolute bottom-3 left-3 sm:bottom-4 sm:left-5 z-30 bg-white/95 backdrop-blur-xs border border-[var(--border-subtle)] px-3 py-2 rounded-arch shadow-xs max-w-[72%] pointer-events-none">
        <p className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--color-fuchsia)] font-semibold">
          {activeOutfit.badge || activeOutfit.lookCode}
        </p>
        <p className="font-editorial text-xs sm:text-sm font-bold text-[var(--color-deep-blue)] uppercase truncate">
          {activeOutfit.title}
        </p>
      </div>
    </div>
  );
};
