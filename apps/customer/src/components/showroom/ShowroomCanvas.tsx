import React, { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { ShowroomSceneManager } from './ShowroomScene';
import { ShowroomNavigation } from './ShowroomNavigation';
import { ProductFocusPanel } from './ProductFocusPanel';
import { ShowroomLoadingScreen } from './ShowroomLoadingScreen';
import { ShowroomFallback } from './ShowroomFallback';
import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import { isCustomerQaFixtureModeEnabled } from '@/lib/qaFixtureMode';
import type { ShowroomDisplayItem } from './types';

function isWebGLSupported(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const canvas = document.createElement('canvas');
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext('webgl2') ||
        canvas.getContext('webgl') ||
        canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface ShowroomCanvasProps {
  customItems?: ShowroomDisplayItem[];
  className?: string;
}

export const ShowroomCanvas: React.FC<ShowroomCanvasProps> = ({
  customItems,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneManagerRef = useRef<ShowroomSceneManager | null>(null);

  const [hasWebGL, setHasWebGL] = useState<boolean>(true);
  const [is3DMode, setIs3DMode] = useState<boolean>(true);
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedItem, setSelectedItem] = useState<ShowroomDisplayItem | null>(null);
  const [hoveredItem, setHoveredItem] = useState<ShowroomDisplayItem | null>(null);

  // Construct representative items strictly when customItems are supplied or local QA fixtures are enabled
  const displayItems = useMemo<ShowroomDisplayItem[]>(() => {
    if (customItems && customItems.length > 0) return customItems;
    if (!isCustomerQaFixtureModeEnabled()) return [];

    const p1 = PRODUCT_FIXTURES.find((p) => p.id === 'prod-vdy-01') || PRODUCT_FIXTURES[0];
    const p2 = PRODUCT_FIXTURES.find((p) => p.id === 'prod-vdy-15') || PRODUCT_FIXTURES[1];
    const p3 = PRODUCT_FIXTURES.find((p) => p.id === 'prod-vdy-16') || PRODUCT_FIXTURES[2];

    return [
      {
        id: 'station-01',
        product: p1,
        position: [0, 1.45, -0.6],
        rotationY: 0,
        label: p1.title,
        zone: 'Zone 01',
        isSelectable: true,
      },
      {
        id: 'station-02',
        product: p2,
        position: [-2.6, 1.45, 0.4],
        rotationY: 0.35,
        label: p2.title,
        zone: 'Zone 01',
        isSelectable: true,
      },
      {
        id: 'station-03',
        product: p3,
        position: [2.6, 1.45, 0.4],
        rotationY: -0.35,
        label: p3.title,
        zone: 'Zone 01',
        isSelectable: true,
      },
    ];
  }, [customItems]);

  // Initial WebGL capability check
  useEffect(() => {
    const supported = isWebGLSupported();
    setHasWebGL(supported);
    if (!supported) {
      setIs3DMode(false);
      setIsLoading(false);
    }
  }, []);

  // Initialize Three.js scene
  useEffect(() => {
    if (!is3DMode || !hasWebGL) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    setIsLoading(true);
    setLoadProgress(15);

    const reducedMotion = prefersReducedMotion();

    const sceneManager = new ShowroomSceneManager({
      canvas,
      items: displayItems,
      onSelectProduct: (item) => {
        setSelectedItem(item);
      },
      onHoverProduct: (item) => {
        setHoveredItem(item);
      },
      onLoadProgress: (progress) => {
        setLoadProgress(progress);
        if (progress >= 100) {
          // Smooth fadeout of loading overlay
          const timer = setTimeout(() => {
            setIsLoading(false);
          }, 350);
          return () => clearTimeout(timer);
        }
      },
      reducedMotion,
    });

    sceneManagerRef.current = sceneManager;

    const handleResize = () => {
      sceneManager.handleResize();
    };

    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      sceneManager.dispose();
      sceneManagerRef.current = null;
    };
  }, [is3DMode, hasWebGL, displayItems]);

  const handleSelectStation = useCallback((item: ShowroomDisplayItem) => {
    setSelectedItem(item);
    if (sceneManagerRef.current) {
      sceneManagerRef.current.focusProduct(item);
    }
  }, []);

  const handleResetCamera = useCallback(() => {
    setSelectedItem(null);
    if (sceneManagerRef.current) {
      sceneManagerRef.current.resetCamera();
    }
  }, []);

  const handleClosePanel = useCallback(() => {
    setSelectedItem(null);
    if (sceneManagerRef.current) {
      sceneManagerRef.current.restoreCamera();
    }
  }, []);

  const handleToggleMode = useCallback(() => {
    setIs3DMode((prev) => !prev);
    setSelectedItem(null);
  }, []);

  // If WebGL is not supported or user switched to 2D view
  if (!hasWebGL || !is3DMode) {
    const reason = !hasWebGL
      ? 'unsupported'
      : prefersReducedMotion()
        ? 'reduced-motion'
        : 'user-choice';

    return (
      <div className={`relative w-full ${className}`}>
        <ShowroomFallback
          items={displayItems}
          reason={reason}
          onRetry3D={() => {
            if (hasWebGL) {
              setIs3DMode(true);
            }
          }}
        />
        {selectedItem && (
          <ProductFocusPanel
            key={selectedItem.id}
            item={selectedItem}
            onClose={() => setSelectedItem(null)}
          />
        )}
      </div>
    );
  }

  return (
    <section
      className={`relative w-full overflow-hidden bg-[#050B1A] border-y border-white/10 select-none ${className}`}
      aria-label="VIDEYA 3D Interactive Showroom"
    >
      {/* 3D Canvas element */}
      <canvas
        ref={canvasRef}
        className="block h-[580px] w-full cursor-grab active:cursor-grabbing sm:h-[650px] md:h-[720px] lg:h-[780px]"
      />

      {/* Loading Overlay */}
      {isLoading && <ShowroomLoadingScreen progress={loadProgress} />}

      {/* Floating HUD Navigation */}
      <ShowroomNavigation
        items={displayItems}
        selectedItem={selectedItem}
        onSelectStation={handleSelectStation}
        onResetCamera={handleResetCamera}
        is3DMode={is3DMode}
        onToggleMode={handleToggleMode}
      />

      {/* Hover Tooltip / Status hint */}
      {hoveredItem && !selectedItem && (
        <div className="pointer-events-none absolute bottom-16 left-1/2 -translate-x-1/2 z-20 rounded-full border border-[#0047FF]/40 bg-[#050B1A]/90 px-4 py-1.5 backdrop-blur-md shadow-lg shadow-[#0047FF]/20 text-center animate-fade-in">
          <p className="text-[11px] font-mono tracking-wider text-white">
            <span className="text-[#0047FF] font-bold">CLICK TO INSPECT:</span>{' '}
            <span className="text-[#F8F7F4]">{hoveredItem.label}</span>
          </p>
        </div>
      )}

      {/* Sliding Product Focus Panel */}
      {selectedItem && (
        <ProductFocusPanel
          key={selectedItem.id}
          item={selectedItem}
          onClose={handleClosePanel}
        />
      )}
    </section>
  );
};
