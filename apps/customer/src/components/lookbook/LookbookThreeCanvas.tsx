/**
 * LookbookThreeCanvas.tsx
 *
 * Interactive WebGL Three.js Fashion Runway stage for "TRY THE LOOK."
 * Renders:
 *  - Pure white Three.js studio scene with 5 horizontal models (lineup) or focused model (detail)
 *  - Real-time 3D-to-screen projected numbered product pins (1, 2, 3...)
 *  - Back to Lineup control in detail mode
 *  - Deterministic loading states (INITIALIZING -> LOADING -> BUILDING SCENE -> READY | ERROR)
 *  - Touch swipe, click raycasting, pointer parallax, and WebGL fallback
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowLeft, ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import type { LookbookSceneManager } from './LookbookScene';
import { VideyaLogo } from '@/components/common/VideyaLogo';
import type {
  LookbookLoadStatus,
  LookbookOutfit,
  LookbookViewMode,
  ProjectedHotspot,
} from './types';

function isWebGLSupported(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const ctx =
      canvas.getContext('webgl2') ??
      canvas.getContext('webgl') ??
      canvas.getContext('experimental-webgl');
    return !!ctx;
  } catch {
    return false;
  }
}

export interface LookbookThreeCanvasProps {
  outfits: LookbookOutfit[];
  activeIndex: number;
  viewMode: LookbookViewMode;
  selectedProductId: string | null;
  onSelectIndex: (index: number) => void;
  onEnterDetail: (index: number) => void;
  onBackToLineup: () => void;
  onSelectPin: (productId: string) => void;
  className?: string;
}

const INITIAL_LOAD_STATUS: LookbookLoadStatus = {
  phase: 'INITIALIZING',
  progress: 0,
  loadedCount: 0,
  totalCount: 6,
  failedAssets: [],
  errorMessage: null,
};

export const LookbookThreeCanvas: React.FC<LookbookThreeCanvasProps> = ({
  outfits,
  activeIndex,
  viewMode,
  selectedProductId,
  onSelectIndex,
  onEnterDetail,
  onBackToLineup,
  onSelectPin,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sceneRef = useRef<LookbookSceneManager | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [webglSupported, setWebglSupported] = useState<boolean | null>(null);
  const [loadStatus, setLoadStatus] = useState<LookbookLoadStatus>(INITIAL_LOAD_STATUS);
  const [projectedPins, setProjectedPins] = useState<ProjectedHotspot[]>([]);

  const prefersReducedMotion =
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;

  const total = outfits.length;

  const latest = useRef({activeIndex, viewMode});
  latest.current = {activeIndex, viewMode};
  useEffect(() => {
    if (!containerRef.current || typeof IntersectionObserver === 'undefined') {
      setWebglSupported(isWebGLSupported());
      return;
    }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        observer.disconnect();
        setWebglSupported(isWebGLSupported());
      }
    }, {rootMargin:'160px'});
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (webglSupported === false || webglSupported === null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let observer: IntersectionObserver | undefined;
    void import('./LookbookScene').then(({ LookbookSceneManager }) => {
      if (cancelled) return;
      const mgr = new LookbookSceneManager({
        canvas, outfits,
        initialIndex: latest.current.activeIndex,
        initialViewMode: latest.current.viewMode,
        reducedMotion: prefersReducedMotion,
        onLookChange: onSelectIndex,
        onModelSelect: onEnterDetail,
        onLoadStatusChange: setLoadStatus,
        onHotspotsProjected: setProjectedPins,
      });
      sceneRef.current = mgr;
      if (typeof IntersectionObserver !== 'undefined') {
        observer = new IntersectionObserver(([entry]) => mgr.setVisible(entry.isIntersecting));
        observer.observe(canvas);
      }
    }).catch(() => { if (!cancelled) setWebglSupported(false); });
    return () => {
      cancelled = true;
      observer?.disconnect();
      sceneRef.current?.dispose();
      sceneRef.current = null;
    };
  }, [webglSupported, outfits, prefersReducedMotion, onSelectIndex, onEnterDetail]);

  useEffect(() => {
    sceneRef.current?.setState(activeIndex, viewMode);
  }, [activeIndex, viewMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const ro = new ResizeObserver(() => {
      sceneRef.current?.handleResize();
    });
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  // Keyboard ArrowLeft / ArrowRight + Escape to close detail
  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (document.querySelector('[data-drawer="storefront"]')) return;
      if (!containerRef.current?.contains(e.target as Node) && e.key !== 'Escape') return;
      const tag = (e.target as HTMLElement)?.tagName ?? '';
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(tag)) return;
      if (e.key === 'ArrowRight') {
        onSelectIndex((activeIndex + 1) % total);
      } else if (e.key === 'ArrowLeft') {
        onSelectIndex((activeIndex - 1 + total) % total);
      } else if (e.key === 'Escape' && viewMode === 'detail') {
        onBackToLineup();
      }
    },
    [activeIndex, total, viewMode, onSelectIndex, onBackToLineup]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Touch swipe navigation
  const touchStartX = useRef<number | null>(null);
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStartX.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: React.TouchEvent) => {
    if (touchStartX.current === null) return;
    const delta = (e.changedTouches[0]?.clientX ?? 0) - touchStartX.current;
    touchStartX.current = null;
    if (Math.abs(delta) < 50) return;
    if (delta < 0) {
      onSelectIndex((activeIndex + 1) % total);
    } else {
      onSelectIndex((activeIndex - 1 + total) % total);
    }
  };

  // Pointer move parallax
  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch') return;
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    sceneRef.current?.setPointer(nx, ny);
  };

  const handlePointerLeave = () => {
    sceneRef.current?.setPointer(0, 0);
  };

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    sceneRef.current?.handleCanvasClick(e.clientX, e.clientY);
  };

  const handleRetry = () => {
    void sceneRef.current?.reload();
  };

  const activeOutfit = outfits[activeIndex] ?? outfits[0];
  const isLoading = loadStatus.phase !== 'READY' && loadStatus.phase !== 'ERROR';

  // WebGL unsupported graceful fallback
  if (webglSupported === false) {
    return (
      <div
        className={`relative w-full h-[500px] sm:h-[580px] lg:h-[620px] bg-white border border-[var(--color-ice-blue)] rounded-arch overflow-hidden flex items-center justify-center ${className}`}
        aria-label="Runway Lookbook Stage Fallback"
      >
        <img
          src={activeOutfit.modelCutoutImage || activeOutfit.modelImage}
          alt={`${activeOutfit.lookCode} — ${activeOutfit.title}`}
          onClick={() => onEnterDetail(activeIndex)}
          className="max-h-[92%] w-auto object-contain cursor-pointer"
        />

        {viewMode === 'detail' && (
          <button
            type="button"
            onClick={onBackToLineup}
            className="absolute top-4 left-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-[var(--color-deep-blue)]/25 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp shadow-xs cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Lineup
          </button>
        )}

        <button
          type="button"
          onClick={() => onSelectIndex((activeIndex - 1 + total) % total)}
          aria-label="Previous look"
          className="absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-white border border-[var(--color-ice-blue)] rounded-full flex items-center justify-center text-[var(--color-deep-blue)] shadow-sm cursor-pointer"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectIndex((activeIndex + 1) % total)}
          aria-label="Next look"
          className="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 bg-white border border-[var(--color-ice-blue)] rounded-full flex items-center justify-center text-[var(--color-deep-blue)] shadow-sm cursor-pointer"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={`relative w-full select-none ${className}`}
      aria-label="Three.js Interactive Runway Stage"
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Pure White Runway Stage */}
      <div className="runway-light relative w-full h-[460px] sm:h-[520px] lg:h-[550px] bg-white overflow-hidden">
        <div aria-hidden="true" className="runway-index" key={activeOutfit.id}>
          <span>{String(activeIndex + 1).padStart(2, '0')}</span>
          <i />
        </div>
        {/* Deterministic Loading Screen */}
        {isLoading && (
          <div role="status" className="absolute inset-0 z-30 bg-white flex flex-col items-center justify-center gap-3 p-6">
            <VideyaLogo variant="mark" className="w-12 h-12" />
            <span className="font-mono text-[10px] uppercase tracking-[0.22em] text-[var(--color-deep-blue)] font-semibold">
              {loadStatus.phase}
            </span>
            <div className="w-48 h-1 bg-[var(--color-ice-blue)] rounded-full overflow-hidden">
              <div
                className="h-full bg-[var(--color-fuchsia)] transition-all duration-200"
                style={{ width: `${loadStatus.progress}%` }}
              />
            </div>
            <span className="font-mono text-[10px] text-[var(--ink-muted)]">
              {loadStatus.progress}%
            </span>
          </div>
        )}

        {/* Error Overlay with Retry */}
        {loadStatus.phase === 'ERROR' && (
          <div className="absolute inset-0 z-30 bg-white/95 flex flex-col items-center justify-center gap-3 p-6 text-center">
            <AlertTriangle className="w-6 h-6 text-[var(--color-fuchsia)]" />
            <p className="font-mono text-xs font-bold uppercase tracking-[0.16em] text-[var(--color-deep-blue)]">
              RUNWAY LOAD ERROR
            </p>
            <p className="text-xs text-[var(--ink-secondary)] max-w-md">
              {loadStatus.errorMessage}
            </p>
            <button
              type="button"
              onClick={handleRetry}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--color-fuchsia)] hover:bg-[var(--color-deep-blue)] text-white font-mono text-xs font-semibold uppercase tracking-[0.14em] rounded-sharp transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Retry Load
            </button>
          </div>
        )}

        {/* Three.js WebGL Canvas */}
        <canvas
          ref={canvasRef}
          onClick={handleCanvasClick}
          className="relative w-full h-full block cursor-pointer"
          aria-label="Interactive 3D Runway — Click a model or numbered pin to inspect"
        />

        {/* Back to 5-Model Lineup Control (Detail Mode) */}
        {viewMode === 'detail' && (
          <button
            type="button"
            onClick={onBackToLineup}
            aria-label="Back to five-model lineup"
            className="absolute top-3 left-3 sm:top-4 sm:left-4 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 bg-white/95 hover:bg-[var(--color-deep-blue)] hover:text-white border border-[var(--color-deep-blue)]/25 text-[var(--color-deep-blue)] font-mono text-[10px] font-semibold uppercase tracking-[0.14em] rounded-sharp shadow-xs transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Back to Lineup
          </button>
        )}

        {/* Top-Right Active Look Tag */}
        <div className="look-ticket absolute top-3 right-3 sm:top-4 sm:right-4 z-20 px-2.5 py-1 bg-white/90 border border-[var(--color-ice-blue)] rounded-sharp pointer-events-none flex items-center gap-1.5">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
          <span className="font-mono text-[9px] uppercase tracking-[0.16em] text-[var(--color-deep-blue)] font-semibold">
            {activeOutfit.lookCode}<span className="hidden sm:inline"> · {activeOutfit.title}</span>
          </span>
        </div>

        {/* Interactive Numbered Garment Pins (3D-to-Screen Projected) */}
        {loadStatus.phase === 'READY' &&
          projectedPins.map((pin) => {
            if (!pin.visible) return null;
            const isSelected = selectedProductId === pin.productId;
            return (
              <button
                key={`${activeOutfit.id}-pin-${pin.pinNumber}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectPin(pin.productId);
                }}
                style={{
                  left: `${pin.xPercent}%`,
                  top: `${pin.yPercent}%`,
                }}
                aria-label={`Pin ${pin.pinNumber}: ${pin.label}`}
                aria-pressed={isSelected}
                className={`group absolute z-20 -translate-x-1/2 -translate-y-1/2 flex items-center justify-center rounded-full font-mono text-[11px] font-bold transition-all duration-200 cursor-pointer shadow-md ${
                  isSelected
                    ? 'w-8 h-8 bg-[var(--color-fuchsia)] border-2 border-white text-white scale-110 ring-4 ring-[var(--color-fuchsia)]/25'
                    : 'w-7 h-7 bg-white border border-[var(--color-deep-blue)]/80 text-[var(--color-deep-blue)] hover:bg-[var(--color-fuchsia)] hover:border-[var(--color-fuchsia)] hover:text-white hover:scale-110'
                }`}
              >
                <span>{pin.pinNumber}</span>

                {/* Subtle Hover / Active Label Pill */}
                <span
                  className={`pointer-events-none hidden sm:block absolute left-full ml-2 px-2 py-0.5 w-max max-w-[11rem] whitespace-normal text-left rounded-sharp font-mono text-[9px] uppercase tracking-[0.12em] shadow-sm transition-opacity ${
                    isSelected
                      ? 'opacity-100 bg-[var(--color-deep-blue)] text-white'
                      : 'opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 bg-white border border-[var(--color-ice-blue)] text-[var(--color-deep-blue)]'
                  }`}
                >
                  {pin.label}
                </span>
              </button>
            );
          })}

        {/* Mobile / Subtle Stage Prev & Next Chevrons */}
        <button
          type="button"
          onClick={() => onSelectIndex((activeIndex - 1 + total) % total)}
          aria-label="Previous look"
          className="sm:hidden absolute left-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 bg-white/90 border border-[var(--color-ice-blue)] rounded-full flex items-center justify-center text-[var(--color-deep-blue)] shadow-xs"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={() => onSelectIndex((activeIndex + 1) % total)}
          aria-label="Next look"
          className="sm:hidden absolute right-2 top-1/2 -translate-y-1/2 z-20 w-8 h-8 bg-white/90 border border-[var(--color-ice-blue)] rounded-full flex items-center justify-center text-[var(--color-deep-blue)] shadow-xs"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
