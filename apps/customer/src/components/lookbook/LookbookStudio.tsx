/**
 * LookbookStudio.tsx
 *
 * Restored original "TRY THE LOOK." pure white studio runway section with upgraded
 * pointer + touch-long-press drag-and-drop into the VIDEYA Shopping Bag:
 *  - Pure white editorial studio layout
 *  - Opening 5-model horizontal lineup in Three.js with center focus & softer side models
 *  - Smooth transition to Selected-Model Detail State + right-side "IN THIS LOOK" panel
 *  - Numbered interactive garment pins (3D-to-screen projected)
 *  - Minimal bottom look navigation: < | 01 02 03 04 05 06 | Pause/Play | >
 *  - Responsive mobile bottom drawer for "IN THIS LOOK" with docked Bag drop target
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Pause, Play, ShoppingBag } from 'lucide-react';
import { startBagGesture } from './bagGesture';
import { useDialogFocus } from '@/lib/useDialogFocus';
import { useStorefront } from '@/context/StorefrontContext';
import { FloatingShoppingBag } from './FloatingShoppingBag';
import { InThisLookPanel, type StartProductDragPayload } from './InThisLookPanel';
import {
  persistLookbookDragHintDismissed,
  readLookbookDragHintDismissed,
} from './lookbookBagUtils';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import { fetchLookbookOutfits } from '@/services/lookbookService';
import { LOOKBOOK_OUTFITS } from './lookbookFixtures';
import { LookbookThreeCanvas } from './LookbookThreeCanvas';
import type { LookbookOutfit, LookbookViewMode } from './types';

const EDITORIAL_RUNWAY_SHELLS: LookbookOutfit[] = LOOKBOOK_OUTFITS.map((outfit) => ({
  ...outfit,
  products: [],
  hotspots: [],
}));

interface LookbookStudioProps {
  className?: string;
}

export const LookbookStudio: React.FC<LookbookStudioProps> = ({ className = '' }) => {
  const { cartCount, openDrawer, activeDrawer } = useStorefront();

  const prefersReducedMotion =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  const [activeIndex, setActiveIndex] = useState(0);
  const [viewMode, setViewMode] = useState<LookbookViewMode>('lineup');
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(!prefersReducedMotion);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [dragHintDismissed, setDragHintDismissed] = useState<boolean>(() =>
    readLookbookDragHintDismissed()
  );

  const dismissDragHint = useCallback(() => {
    persistLookbookDragHintDismissed();
    setDragHintDismissed(true);
  }, []);

  // Drag & Drop Shopping Bag state
  const [activeDrag, setActiveDrag] = useState<StartProductDragPayload | null>(null);
  const [desktop, setDesktop] = useState(() =>
    typeof window === 'undefined' || window.matchMedia('(min-width: 1024px)').matches);
  const studio = useRef<HTMLElement>(null);
  const [visible, setVisible] = useState(true);
  const sheet = useDialogFocus(mobileDrawerOpen && !desktop && !activeDrawer);
  useEffect(() => {
    const media = window.matchMedia('(min-width: 1024px)');
    const update = () => {
      setDesktop(media.matches);
      setDroppedProductTrigger(null);
      setInvalidDropTrigger(null);
      setMobileDrawerOpen(false);
    };
    media.addEventListener('change', update);
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting));
    if (studio.current) observer.observe(studio.current);
    return () => {
      media.removeEventListener('change', update);
      observer.disconnect();
    };
  }, []);
  const [isOverBag, setIsOverBag] = useState(false);
  const [isApproachingBag, setIsApproachingBag] = useState(false);
  const [lastAddedNotice, setLastAddedNotice] = useState<string | null>(null);
  const [justDroppedPulse, setJustDroppedPulse] = useState(false);
  const [droppedProductTrigger, setDroppedProductTrigger] = useState<{
    productId: string;
    nonce: number;
  } | null>(null);
  const [invalidDropTrigger, setInvalidDropTrigger] = useState<{
    productId: string;
    nonce: number;
  } | null>(null);

  const desktopBagRef = useRef<HTMLDivElement | null>(null);
  const mobileBagRef = useRef<HTMLDivElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const pulseTimerRef = useRef<number | null>(null);
  const activeGestureCleanupRef = useRef<(() => void) | null>(null);
  const dropNonce = useRef(0);
  const nativeDropTime = useRef(-Infinity);

  const qaMode = isCustomerQaFixtureModeEnabled();
  const [outfits, setOutfits] = useState<LookbookOutfit[]>(() =>
    qaMode ? LOOKBOOK_OUTFITS : EDITORIAL_RUNWAY_SHELLS
  );
  const [lookbookError, setLookbookError] = useState<string | null>(null);
  const [lookbookRetry, setLookbookRetry] = useState(0);

  useEffect(() => {
    if (qaMode) {
      setOutfits(LOOKBOOK_OUTFITS);
      setLookbookError(null);
      return;
    }
    let active = true;
    setLookbookError(null);
    fetchLookbookOutfits().then((res) => {
      if (!active) return;
      if (res.data.length > 0) {
        setOutfits(res.data);
        setLookbookError(null);
      } else {
        setOutfits(EDITORIAL_RUNWAY_SHELLS);
        setLookbookError(res.errorMessage ?? null);
      }
    });
    return () => {
      active = false;
    };
  }, [qaMode, lookbookRetry]);

  const total = outfits.length;
  const activeOutfit = outfits[activeIndex] ?? outfits[0];

  useEffect(() => {
    return () => {
      activeGestureCleanupRef.current?.();
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Auto-presentation timer (cycles looks 01..06 smoothly while playing in lineup mode)
  useEffect(() => {
    if (!visible || !isPlaying || viewMode === 'detail' || prefersReducedMotion || activeDrag) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
      setSelectedProductId(null);
    }, 5200);
    return () => window.clearInterval(id);
  }, [isPlaying, viewMode, total, prefersReducedMotion, activeDrag, visible]);

  const handleSelectIndex = useCallback((idx: number) => {
    setActiveIndex(idx);
    const nextOutfit = outfits[idx];
    setSelectedProductId(nextOutfit?.products[0]?.id ?? null);
  }, [outfits]);

  const handleEnterDetail = useCallback((idx: number) => {
    setIsPlaying(false);
    setActiveIndex(idx);
    setViewMode('detail');
    setMobileDrawerOpen(true);
    const nextOutfit = outfits[idx];
    setSelectedProductId((prev) => {
      const stillInLook = nextOutfit?.products.some((p) => p.id === prev);
      return stillInLook ? prev : nextOutfit?.products[0]?.id ?? null;
    });
  }, [outfits]);

  const handleBackToLineup = useCallback(() => {
    setViewMode('lineup');
    setMobileDrawerOpen(false);
    setSelectedProductId(null);
  }, []);

  const handleSelectPin = useCallback((productId: string) => {
    setIsPlaying(false);
    setViewMode('detail');
    setSelectedProductId(productId);
    setMobileDrawerOpen(true);
  }, []);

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

  const handleItemAddedNotice = useCallback((summary: string) => {
    setLastAddedNotice(summary);
    setJustDroppedPulse(true);
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    pulseTimerRef.current = window.setTimeout(() => {
      setJustDroppedPulse(false);
    }, 900);

    if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => {
      setLastAddedNotice(null);
    }, 3000);
  }, []);

  useEffect(() => {
    activeGestureCleanupRef.current?.();
    setDroppedProductTrigger(null);
    setInvalidDropTrigger(null);
  }, [activeIndex, viewMode, mobileDrawerOpen]);

  const handleStartProductDrag = useCallback((start: StartProductDragPayload) => {
    const target = desktop ? desktopBagRef.current : mobileBagRef.current;
    if (!target || activeGestureCleanupRef.current) return;
    activeGestureCleanupRef.current = startBagGesture({
      start, target,
      onLift() {
        setIsPlaying(false);
        setActiveDrag(start);
      },
      onZone(over, near) {
        setIsOverBag(over);
        setIsApproachingBag(near);
      },
      onEnd(valid) {
        activeGestureCleanupRef.current = null;
        setActiveDrag(null);
        setIsOverBag(false);
        setIsApproachingBag(false);
        if (valid === null) return;
        dismissDragHint();
        const notify = valid ? setDroppedProductTrigger : setInvalidDropTrigger;
        notify({ productId: start.product.id, nonce: ++dropNonce.current });
      },
    });
  }, [desktop, dismissDragHint]);

  const handleBagNativeDrop = useCallback((productId: string) => {
    const now = performance.now();
    if (activeGestureCleanupRef.current || now - nativeDropTime.current < 150) return;
    nativeDropTime.current = now;
    dismissDragHint();
    setDroppedProductTrigger({ productId, nonce: ++dropNonce.current });
  }, [dismissDragHint]);

  const progressPct = ((activeIndex + 1) / total) * 100;

  return (
    <section
      ref={studio}
      id="lookbook-studio"
      aria-label="VIDEYA Interactive Lookbook — Try The Look"
      className={`scroll-mt-24 py-8 sm:py-10 lg:py-10 bg-white text-[var(--color-deep-blue)] border-b border-[var(--border-subtle)] ${className}`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-10">
        {/* Clean Editorial Header */}
        <div className="runway-heading flex flex-col md:flex-row md:items-end justify-between gap-3 mb-4 sm:mb-5">
          <div>
            <div className="inline-flex items-center gap-2 mb-2">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
              <span className="font-mono text-[10px] tracking-[0.2em] text-[var(--color-deep-blue)] uppercase font-semibold">
                VIDEYA RUNWAY / 02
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
            className={`relative ${
              viewMode === 'detail'
                  ? 'lg:col-span-7 xl:col-span-8 lg:sticky lg:top-20 transition-all duration-500'
                : 'lg:col-span-12 transition-all duration-500'
            }`}
          >
            <LookbookThreeCanvas
              outfits={outfits}
              activeIndex={activeIndex}
              viewMode={viewMode}
              selectedProductId={selectedProductId}
              onSelectIndex={handleSelectIndex}
              onEnterDetail={handleEnterDetail}
              onBackToLineup={handleBackToLineup}
              onSelectPin={handleSelectPin}
            />

            {/* Upgraded VIDEYA Bag Drop Target Dock (Desktop Stage) */}
            {(viewMode === 'detail' || cartCount > 0 || activeDrag !== null) && (
              <div className="hidden lg:flex justify-end absolute bottom-3 right-3 z-[25]">
                <FloatingShoppingBag
                  containerRef={desktopBagRef}
                  cartCount={cartCount}
                  isDraggingProduct={activeDrag !== null}
                  isPointerOverTarget={isOverBag}
                  isPointerApproachingTarget={isApproachingBag}
                  lastAddedNotice={lastAddedNotice}
                  justDroppedPulse={justDroppedPulse}
                  onDropProductId={handleBagNativeDrop}
                  onOpenBag={() => openDrawer('cart')}
                />
              </div>
            )}
          </div>

          {/* Desktop Right-Side "IN THIS LOOK" Panel (Shown when a model/pin is selected) */}
          {desktop && viewMode === 'detail' && (
            <div className="hidden lg:block lg:col-span-5 xl:col-span-4">
              <InThisLookPanel
                outfit={activeOutfit}
                selectedProductId={selectedProductId}
                onSelectProduct={setSelectedProductId}
                onStartProductDrag={handleStartProductDrag}
                draggingProductId={activeDrag?.product.id ?? null}
                droppedProductTrigger={droppedProductTrigger}
                invalidDropTrigger={invalidDropTrigger}
                onItemAddedToBag={handleItemAddedNotice}
                dragHintDismissed={dragHintDismissed}
                onDismissDragHint={dismissDragHint}
                unavailableMessage={lookbookError}
                onRetry={() => setLookbookRetry((n) => n + 1)}
              />
            </div>
          )}
        </div>

        {/* Mobile Trigger Bar when Drawer is Collapsed */}
        <div className="lg:hidden mt-4 flex items-center justify-between gap-3 p-3.5 bg-[var(--color-ice-blue)]/45 border border-[var(--color-ice-blue)] rounded-arch">
          <div className="min-w-0">
            <span className="font-mono text-[9px] font-bold uppercase tracking-[0.16em] text-[var(--color-fuchsia)] block">
              {activeOutfit.products.length > 0
                ? `${activeOutfit.lookCode} · ${activeOutfit.products.length} PIECES`
                : `${activeOutfit.lookCode} · EDITORIAL LOOK`}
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
            className="inline-flex items-center gap-1.5 min-h-[44px] px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-full active:scale-95 transition-all shrink-0 cursor-pointer"
          >
            <ShoppingBag className="w-3.5 h-3.5" /> IN THIS LOOK
          </button>
        </div>

        {/* Bottom Minimal Look Navigation Bar (< | 01 02 03 04 05 06 | Pause/Play | >) */}
        <div className="mt-4 pt-4 border-t border-[var(--color-ice-blue)] flex flex-col gap-3">
          <div className="w-full h-[2px] bg-[var(--color-ice-blue)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-fuchsia)] transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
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
                {outfits.map((outfit, idx) => {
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

      {/* Mobile Bottom Sheet Drawer for "IN THIS LOOK" + Docked Mobile Drop Zone */}
      {!desktop && mobileDrawerOpen && (
        <div
          ref={sheet}
          aria-hidden={!!activeDrawer}
          className="lg:hidden fixed inset-0 z-[80] flex flex-col justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="In This Look Mobile Drawer"
        >
          <div
            className="fixed inset-0 bg-[var(--color-deep-blue)]/55 backdrop-blur-xs"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="look-sheet ice-pane relative z-10 w-full overflow-y-auto shadow-2xl bg-white pb-[env(safe-area-inset-bottom)]">
            <div className="sticky top-0 z-20 p-3 bg-white/95 backdrop-blur-xs border-b border-[var(--color-ice-blue)]">
              <FloatingShoppingBag
                containerRef={mobileBagRef}
                compact
                cartCount={cartCount}
                isDraggingProduct={activeDrag !== null}
                isPointerOverTarget={isOverBag}
                isPointerApproachingTarget={isApproachingBag}
                lastAddedNotice={lastAddedNotice}
                justDroppedPulse={justDroppedPulse}
                onDropProductId={handleBagNativeDrop}
                onOpenBag={() => { setMobileDrawerOpen(false); openDrawer('cart'); }}
              />
            </div>

            <InThisLookPanel
              outfit={activeOutfit}
              selectedProductId={selectedProductId}
              onSelectProduct={setSelectedProductId}
              onCloseMobile={() => setMobileDrawerOpen(false)}
              onStartProductDrag={handleStartProductDrag}
              draggingProductId={activeDrag?.product.id ?? null}
              droppedProductTrigger={droppedProductTrigger}
              invalidDropTrigger={invalidDropTrigger}
              onItemAddedToBag={handleItemAddedNotice}
              dragHintDismissed={dragHintDismissed}
              onDismissDragHint={dismissDragHint}
              unavailableMessage={lookbookError}
              onRetry={() => setLookbookRetry((n) => n + 1)}
            />
          </div>
        </div>
      )}

    </section>
  );
};
