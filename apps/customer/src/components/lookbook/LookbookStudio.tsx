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
import { CloudinaryImage } from '@/components/common/CloudinaryImage';
import { useStorefront } from '@/context/StorefrontContext';
import { formatInr } from '@/services/catalogService';
import type { GarmentSize, Product } from '@/types/catalog';
import { FloatingShoppingBag } from './FloatingShoppingBag';
import { InThisLookPanel, type StartProductDragPayload } from './InThisLookPanel';
import {
  isPointInDropZone,
  persistLookbookDragHintDismissed,
  readLookbookDragHintDismissed,
} from './lookbookBagUtils';
import { LOOKBOOK_OUTFITS } from './lookbookFixtures';
import { LookbookThreeCanvas } from './LookbookThreeCanvas';
import type { LookbookViewMode } from './types';

interface LookbookStudioProps {
  className?: string;
}

interface ActiveDragSession {
  product: Product;
  selectedSize?: GarmentSize;
  selectedColor: string;
  x: number;
  y: number;
  pointerType: string;
}

const MOUSE_DRAG_THRESHOLD_PX = 6;
const TOUCH_LONG_PRESS_MS = 220;
const TOUCH_SCROLL_CANCEL_PX = 10;

export const LookbookStudio: React.FC<LookbookStudioProps> = ({ className = '' }) => {
  const { cartCount, openDrawer } = useStorefront();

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
  const [activeDrag, setActiveDrag] = useState<ActiveDragSession | null>(null);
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
  const dropHandledRef = useRef<boolean>(false);

  const total = LOOKBOOK_OUTFITS.length;
  const activeOutfit = LOOKBOOK_OUTFITS[activeIndex] ?? LOOKBOOK_OUTFITS[0];

  useEffect(() => {
    return () => {
      activeGestureCleanupRef.current?.();
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current);
      if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current);
    };
  }, []);

  // Auto-presentation timer (cycles looks 01..06 smoothly while playing in lineup mode)
  useEffect(() => {
    if (!isPlaying || viewMode === 'detail' || prefersReducedMotion || activeDrag) return;
    const id = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
      setSelectedProductId(null);
    }, 5200);
    return () => window.clearInterval(id);
  }, [isPlaying, viewMode, total, prefersReducedMotion, activeDrag]);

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

  const hitTestDropZones = useCallback((clientX: number, clientY: number) => {
    const rects = [
      desktopBagRef.current?.getBoundingClientRect(),
      mobileBagRef.current?.getBoundingClientRect(),
    ];
    const over = rects.some((rect) => isPointInDropZone(clientX, clientY, rect, 14));
    const approaching =
      over || rects.some((rect) => isPointInDropZone(clientX, clientY, rect, 44));
    return { over, approaching };
  }, []);

  const handleStartProductDrag = useCallback(
    (payload: StartProductDragPayload) => {
      activeGestureCleanupRef.current?.();
      dropHandledRef.current = false;

      const {
        product,
        selectedSize,
        selectedColor,
        clientX: startX,
        clientY: startY,
        pointerId,
        pointerType,
      } = payload;

      const isTouch = pointerType === 'touch';
      let isDraggingNow = false;
      let latestX = startX;
      let latestY = startY;
      let longPressTimer: number | null = null;

      const activateDrag = (x: number, y: number) => {
        if (isDraggingNow) return;
        isDraggingNow = true;
        setIsPlaying(false);
        dismissDragHint();
        if (isTouch && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
          try {
            navigator.vibrate(12);
          } catch {
            // Ignore restricted vibration API
          }
        }
        const hit = hitTestDropZones(x, y);
        setIsOverBag(hit.over);
        setIsApproachingBag(hit.approaching);
        setActiveDrag({
          product,
          selectedSize,
          selectedColor,
          x,
          y,
          pointerType,
        });
      };

      if (isTouch) {
        longPressTimer = window.setTimeout(() => {
          activateDrag(latestX, latestY);
        }, TOUCH_LONG_PRESS_MS);
      }

      const cleanup = () => {
        if (longPressTimer !== null) {
          window.clearTimeout(longPressTimer);
          longPressTimer = null;
        }
        window.removeEventListener('pointermove', onPointerMove);
        window.removeEventListener('pointerup', onPointerUp);
        window.removeEventListener('pointercancel', onPointerCancel);
        window.removeEventListener('touchmove', onTouchMovePreventScroll);
        window.removeEventListener('keydown', onKeyDownEscape);
        setActiveDrag(null);
        setIsOverBag(false);
        setIsApproachingBag(false);
        activeGestureCleanupRef.current = null;
      };

      const onTouchMovePreventScroll = (te: TouchEvent) => {
        if (isDraggingNow && te.cancelable) {
          te.preventDefault();
        }
      };

      const onPointerMove = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        latestX = ev.clientX;
        latestY = ev.clientY;
        const dist = Math.hypot(latestX - startX, latestY - startY);

        if (!isDraggingNow) {
          if (isTouch) {
            if (dist > TOUCH_SCROLL_CANCEL_PX) {
              // User is scrolling normally; cancel long-press cleanly without interrupting scroll
              cleanup();
            }
            return;
          }
          if (dist >= MOUSE_DRAG_THRESHOLD_PX) {
            activateDrag(latestX, latestY);
          }
          return;
        }

        const hit = hitTestDropZones(latestX, latestY);
        setIsOverBag(hit.over);
        setIsApproachingBag(hit.approaching);
        setActiveDrag((prev) => (prev ? { ...prev, x: latestX, y: latestY } : null));
      };

      const onPointerUp = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        const wasDragging = isDraggingNow;
        const finalX = ev.clientX;
        const finalY = ev.clientY;
        const hit = wasDragging ? hitTestDropZones(finalX, finalY) : { over: false, approaching: false };
        cleanup();

        if (!wasDragging || dropHandledRef.current) return;
        dropHandledRef.current = true;

        if (hit.over) {
          setDroppedProductTrigger((prev) => ({
            productId: product.id,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        } else {
          setInvalidDropTrigger((prev) => ({
            productId: product.id,
            nonce: (prev?.nonce ?? 0) + 1,
          }));
        }
      };

      const onPointerCancel = (ev: PointerEvent) => {
        if (ev.pointerId !== pointerId) return;
        cleanup();
      };

      const onKeyDownEscape = (kev: KeyboardEvent) => {
        if (kev.key === 'Escape') {
          cleanup();
        }
      };

      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerCancel);
      window.addEventListener('touchmove', onTouchMovePreventScroll, { passive: false });
      window.addEventListener('keydown', onKeyDownEscape);
      activeGestureCleanupRef.current = cleanup;
    },
    [hitTestDropZones]
  );

  const handleBagNativeDrop = useCallback((productId: string) => {
    if (dropHandledRef.current) return;
    dropHandledRef.current = true;
    dismissDragHint();
    setDroppedProductTrigger((prev) => ({
      productId,
      nonce: (prev?.nonce ?? 0) + 1,
    }));
    window.setTimeout(() => {
      dropHandledRef.current = false;
    }, 100);
  }, []);

  const progressPct = ((activeIndex + 1) / total) * 100;
  const dragPrimaryImg = activeDrag
    ? activeDrag.product.images.find((img) => img.is_primary) ?? activeDrag.product.images[0]
    : null;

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
                VIDEYA RUNWAY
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
                ? 'lg:col-span-7 xl:col-span-8 transition-all duration-500'
                : 'lg:col-span-12 transition-all duration-500'
            }`}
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
          {viewMode === 'detail' && (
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
          <div className="relative z-10 w-full max-h-[88vh] overflow-y-auto rounded-t-2xl shadow-2xl bg-white pb-[env(safe-area-inset-bottom)]">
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
                onOpenBag={() => openDrawer('cart')}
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
            />
          </div>
        </div>
      )}

      {/* Floating Cursor / Finger Drag Preview Following Real Pointer Coordinates */}
      {activeDrag && (
        <div
          role="presentation"
          data-testid="lookbook-drag-ghost"
          style={{
            left: `${activeDrag.x}px`,
            top: `${activeDrag.y}px`,
          }}
          className="fixed z-[90] -translate-x-1/2 -translate-y-1/2 pointer-events-none w-56 p-2.5 bg-white border-2 border-[var(--color-fuchsia)] rounded-arch shadow-2xl flex items-center gap-2.5"
        >
          <div className="w-11 h-14 bg-[var(--color-ice-blue)]/35 border border-[var(--color-ice-blue)] rounded-sharp overflow-hidden shrink-0">
            <CloudinaryImage
              publicId={dragPrimaryImg?.public_id ?? ''}
              alt={activeDrag.product.title}
              loading="eager"
              transforms={{ width: 120, crop: 'fill', aspectRatio: '4:5' }}
              className="w-full h-full object-cover"
              fallbackSpec={{
                title: activeDrag.product.title,
                code: activeDrag.product.sku_prefix,
                tone: dragPrimaryImg?.tone ?? 'ivory',
                silhouette: dragPrimaryImg?.silhouette ?? 'blazer',
              }}
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="font-editorial text-xs font-bold text-[var(--color-deep-blue)] truncate">
              {activeDrag.product.title}
            </p>
            <p className="font-mono text-[10px] font-bold text-[var(--color-deep-blue)] mt-0.5">
              {formatInr(activeDrag.product.price_inr)}
            </p>
            <span className="inline-block mt-1 px-1.5 py-0.5 bg-[var(--color-ice-blue)]/75 text-[var(--color-deep-blue)] font-mono text-[9px] font-semibold uppercase tracking-[0.08em] rounded-sharp">
              {activeDrag.selectedSize
                ? `SIZE ${activeDrag.selectedSize}`
                : isOverBag
                  ? 'PICK SIZE ON DROP'
                  : 'DRAG TO BAG'}
            </span>
          </div>
        </div>
      )}
    </section>
  );
};
