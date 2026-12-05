import React, { useEffect, useRef, useState, useCallback } from 'react';
import * as THREE from 'three';
import { RotateCw, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';
import { GarmentModelLoader, type GarmentLoadResult } from './GarmentModelLoader';
import { GarmentMaterialManager } from './GarmentMaterialManager';
import type { Product } from '@/types/catalog';

interface Garment360ViewerProps {
  product: Product;
  selectedColorHex?: string;
  className?: string;
}

export const Garment360Viewer: React.FC<Garment360ViewerProps> = ({
  product,
  selectedColorHex,
  className = '',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Scene references
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const currentGarmentGroupRef = useRef<THREE.Group | null>(null);
  const turntableGroupRef = useRef<THREE.Group | null>(null);
  const animFrameRef = useRef<number | null>(null);

  // Camera Orbit State
  const sphericalRef = useRef<{
    radius: number;
    theta: number; // Azimuthal angle (horizontal rotation)
    phi: number;   // Polar angle (vertical tilt)
    targetTheta: number;
    targetPhi: number;
    targetRadius: number;
  }>({
    radius: 2.1,
    theta: 0.15,
    phi: Math.PI / 2 - 0.05,
    targetTheta: 0.15,
    targetPhi: Math.PI / 2 - 0.05,
    targetRadius: 2.1,
  });

  const isDraggingRef = useRef(false);
  const prevPointerRef = useRef({ x: 0, y: 0 });
  const touchStartDistRef = useRef(0);

  // Component UI State
  const [loading, setLoading] = useState<boolean>(true);
  const [loadProgress, setLoadProgress] = useState<number>(0);
  const [loadResult, setLoadResult] = useState<GarmentLoadResult | null>(null);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const autoRotateRef = useRef<boolean>(false);

  useEffect(() => {
    autoRotateRef.current = autoRotate;
  }, [autoRotate]);

  // 1. Initialize Scene & Three.js Canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const width = canvas.clientWidth || 360;
    const height = canvas.clientHeight || 450;

    // Scene
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xD8E2EB); // Ice Blue Studio
    sceneRef.current = scene;

    // Camera
    const camera = new THREE.PerspectiveCamera(38, width / height, 0.1, 20);
    cameraRef.current = camera;

    // Turntable Group (holds the garment and pedestal)
    const turntable = new THREE.Group();
    turntable.name = 'TurntableGroup';
    scene.add(turntable);
    turntableGroupRef.current = turntable;

    // Circular Stone Inspection Pedestal
    const pedestalGeo = new THREE.CylinderGeometry(0.55, 0.58, 0.04, 32);
    const pedestalMat = new THREE.MeshStandardMaterial({
      color: 0x134371,
      roughness: 0.45,
      metalness: 0.1,
    });
    const pedestal = new THREE.Mesh(pedestalGeo, pedestalMat);
    pedestal.position.y = -0.72;
    pedestal.receiveShadow = true;
    turntable.add(pedestal);

    // Fuchsia Pedestal Accent Ring
    const ringGeo = new THREE.RingGeometry(0.52, 0.55, 32);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xDB0D75,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.55,
    });
    const ringMesh = new THREE.Mesh(ringGeo, ringMat);
    ringMesh.rotation.x = -Math.PI / 2;
    ringMesh.position.y = -0.698;
    turntable.add(ringMesh);

    // Neutral Studio Lighting setup
    const ambientLight = new THREE.AmbientLight(0xFFFFFF, 1.15);
    scene.add(ambientLight);

    const keySpot = new THREE.DirectionalLight(0xFFFFFF, 1.9);
    keySpot.position.set(1.5, 3.0, 2.5);
    keySpot.castShadow = true;
    keySpot.shadow.mapSize.width = 1024;
    keySpot.shadow.mapSize.height = 1024;
    scene.add(keySpot);

    const fillSpot = new THREE.DirectionalLight(0xF5F8FB, 0.9);
    fillSpot.position.set(-2.0, 1.5, 1.5);
    scene.add(fillSpot);

    const rimSpot = new THREE.DirectionalLight(0xFFFFFF, 0.5);
    rimSpot.position.set(0, 2.0, -2.5);
    scene.add(rimSpot);

    // Renderer
    const renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    rendererRef.current = renderer;

    // Render / Animation Loop
    let disposed = false;
    const renderLoop = () => {
      if (disposed) return;

      const s = sphericalRef.current;

      if (autoRotateRef.current && !isDraggingRef.current) {
        s.targetTheta += 0.008;
      }

      // Smooth spring interpolation
      s.theta += (s.targetTheta - s.theta) * 0.12;
      s.phi += (s.targetPhi - s.phi) * 0.12;
      s.radius += (s.targetRadius - s.radius) * 0.12;

      // Position camera using spherical coordinates centered at y = -0.15
      const targetLookAt = new THREE.Vector3(0, -0.15, 0);
      camera.position.x = targetLookAt.x + s.radius * Math.sin(s.phi) * Math.sin(s.theta);
      camera.position.y = targetLookAt.y + s.radius * Math.cos(s.phi);
      camera.position.z = targetLookAt.z + s.radius * Math.sin(s.phi) * Math.cos(s.theta);
      camera.lookAt(targetLookAt);

      renderer.render(scene, camera);
      animFrameRef.current = requestAnimationFrame(renderLoop);
    };

    animFrameRef.current = requestAnimationFrame(renderLoop);

    const handleResize = () => {
      if (!canvas || disposed) return;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (w === 0 || h === 0) return;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
    };

    window.addEventListener('resize', handleResize);
    const handleNativeWheel = (e: WheelEvent) => {
      e.preventDefault();
      const s = sphericalRef.current;
      s.targetRadius = Math.max(1.3, Math.min(3.4, s.targetRadius + e.deltaY * 0.002));
    };
    canvas.addEventListener('wheel', handleNativeWheel, { passive: false });

    return () => {
      disposed = true;
      window.removeEventListener('resize', handleResize);
      canvas.removeEventListener('wheel', handleNativeWheel);
      if (animFrameRef.current) {
        cancelAnimationFrame(animFrameRef.current);
      }
      if (currentGarmentGroupRef.current) {
        GarmentModelLoader.disposeGroup(currentGarmentGroupRef.current);
      }
      pedestalGeo.dispose();
      pedestalMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      renderer.dispose();
    };
  }, []);

  // 2. Load Product 3D Model when product or turntable changes
  useEffect(() => {
    let active = true;
    setLoading(true);
    setLoadProgress(15);

    GarmentModelLoader.loadGarmentModel(product.id, {
      colorHex: selectedColorHex,
      category: product.category,
      title: product.title,
      callbacks: {
        onProgress: (p) => {
          if (active) setLoadProgress(p);
        },
      },
    }).then((result) => {
      if (!active) return;

      const turntable = turntableGroupRef.current;
      if (turntable) {
        // Remove previous model if exists
        if (currentGarmentGroupRef.current) {
          turntable.remove(currentGarmentGroupRef.current);
          GarmentModelLoader.disposeGroup(currentGarmentGroupRef.current);
        }

        // Add new garment model
        turntable.add(result.group);
        currentGarmentGroupRef.current = result.group;

        // Apply metadata center offset and camera distance
        sphericalRef.current.radius = result.meta.cameraDistance;
        sphericalRef.current.targetRadius = result.meta.cameraDistance;
      }

      setLoadResult(result);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [product.id]);

  // 3. Update Material Color in real-time when selectedColorHex changes
  useEffect(() => {
    if (!selectedColorHex || !currentGarmentGroupRef.current) return;

    currentGarmentGroupRef.current.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        GarmentMaterialManager.updateMaterialColor(child.material, selectedColorHex);
      }
    });
  }, [selectedColorHex]);

  // 4. Pointer Interaction Handlers (Mouse / Touch Orbit)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = true;
    prevPointerRef.current = { x: e.clientX, y: e.clientY };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDraggingRef.current) return;

    const dx = e.clientX - prevPointerRef.current.x;
    const dy = e.clientY - prevPointerRef.current.y;
    prevPointerRef.current = { x: e.clientX, y: e.clientY };

    const s = sphericalRef.current;
    // Rotate horizontally
    s.targetTheta -= dx * 0.009;
    // Tilt vertically (clamped)
    s.targetPhi = Math.max(0.65, Math.min(Math.PI - 0.75, s.targetPhi + dy * 0.007));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    isDraggingRef.current = false;
    try {
      (e.target as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignored if pointer was released already
    }
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLCanvasElement>) => {
    if (e.touches.length === 2) {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);

      if (touchStartDistRef.current > 0) {
        const delta = dist - touchStartDistRef.current;
        const s = sphericalRef.current;
        s.targetRadius = Math.max(1.3, Math.min(3.4, s.targetRadius - delta * 0.006));
      }
      touchStartDistRef.current = dist;
    }
  };

  const handleTouchEnd = () => {
    touchStartDistRef.current = 0;
  };

  // Preset Angle Selectors
  const setViewAngle = useCallback((theta: number, phi = Math.PI / 2 - 0.05) => {
    sphericalRef.current.targetTheta = theta;
    sphericalRef.current.targetPhi = phi;
  }, []);

  const handleZoom = (inward: boolean) => {
    const s = sphericalRef.current;
    const step = inward ? -0.3 : 0.3;
    s.targetRadius = Math.max(1.3, Math.min(3.4, s.targetRadius + step));
  };

  return (
    <div className={`relative w-full overflow-hidden bg-[var(--color-ice-blue)] select-none rounded-arch border border-[var(--border-subtle)] ${className}`}>
      {/* 3D WebGL Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        className="block w-full h-[360px] sm:h-[400px] cursor-grab active:cursor-grabbing touch-none"
        aria-label="360 degree interactive 3D product model"
      />

      {/* Loading Overlay */}
      {loading && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center bg-[var(--color-ice-blue)]/95 backdrop-blur-sm p-4">
          <div className="relative flex h-3 w-3 mb-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-[var(--color-fuchsia)] opacity-75"></span>
            <span className="relative inline-flex h-3 w-3 rounded-full bg-[var(--color-fuchsia)]"></span>
          </div>
          <p className="font-mono text-xs uppercase tracking-widest text-[var(--color-deep-blue)] font-semibold">
            Rendering 3D Geometry
          </p>
          <div className="w-36 h-1 bg-white rounded-full mt-2 overflow-hidden">
            <div
              className="h-full bg-[var(--color-fuchsia)] transition-all duration-300"
              style={{ width: `${loadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Top Status Header */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between pointer-events-none">
        <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-deep-blue)]/90 border border-white/15 backdrop-blur-md text-[9px] font-mono tracking-wider text-white">
          <span className="w-1.5 h-1.5 rounded-full bg-[var(--color-fuchsia)]" />
          <span>360° INTERACTIVE 3D</span>
          {loadResult?.isProcedural && (
            <span className="text-[var(--color-ice-blue)] hidden sm:inline">• VOLUMETRIC PROTOTYPE</span>
          )}
        </div>

        {/* Auto-rotate button */}
        <button
          type="button"
          onClick={() => setAutoRotate((prev) => !prev)}
          className={`pointer-events-auto px-2.5 py-1 rounded-full border text-[9px] font-mono tracking-wider backdrop-blur-md transition-colors ${
            autoRotate
              ? 'bg-[var(--color-fuchsia)] border-[var(--color-fuchsia)] text-white'
              : 'bg-[var(--color-deep-blue)]/90 border-white/15 text-white hover:bg-[var(--color-fuchsia)]'
          }`}
          title="Toggle Turntable Rotation"
          aria-label="Toggle Turntable Rotation"
        >
          <RotateCw className="w-2.5 h-2.5 inline mr-1" />
          {autoRotate ? 'ROTATING' : 'TURNTABLE'}
        </button>
      </div>

      {/* Bottom Floating Control HUD */}
      <div className="absolute bottom-2.5 left-2.5 right-2.5 z-10 flex items-center justify-between gap-2 pointer-events-none">
        {/* Preset Angle Buttons */}
        <div className="pointer-events-auto flex items-center gap-1 bg-[var(--color-deep-blue)]/90 border border-white/15 rounded-full p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => setViewAngle(0)}
            className="px-2 py-0.5 text-[9px] font-mono text-white hover:bg-[var(--color-fuchsia)] rounded-full transition-colors"
          >
            FRONT
          </button>
          <button
            type="button"
            onClick={() => setViewAngle(Math.PI / 2)}
            className="px-2 py-0.5 text-[9px] font-mono text-white hover:bg-[var(--color-fuchsia)] rounded-full transition-colors"
          >
            SIDE
          </button>
          <button
            type="button"
            onClick={() => setViewAngle(Math.PI)}
            className="px-2 py-0.5 text-[9px] font-mono text-white hover:bg-[var(--color-fuchsia)] rounded-full transition-colors"
          >
            BACK
          </button>
          <button
            type="button"
            onClick={() => setViewAngle(0.15)}
            className="px-1.5 py-0.5 text-[9px] font-mono text-[var(--color-ice-blue)] hover:bg-[var(--color-fuchsia)] hover:text-white rounded-full transition-colors"
            title="Reset to default front-three-quarters view"
          >
            <RotateCcw className="w-2.5 h-2.5" />
          </button>
        </div>

        {/* Zoom Controls */}
        <div className="pointer-events-auto flex items-center gap-1 bg-[var(--color-deep-blue)]/90 border border-white/15 rounded-full p-1 backdrop-blur-md">
          <button
            type="button"
            onClick={() => handleZoom(true)}
            className="p-1 text-white hover:bg-[var(--color-fuchsia)] rounded-full transition-colors"
            title="Zoom In"
            aria-label="Zoom In"
          >
            <ZoomIn className="w-3 h-3" />
          </button>
          <button
            type="button"
            onClick={() => handleZoom(false)}
            className="p-1 text-white hover:bg-[var(--color-fuchsia)] rounded-full transition-colors"
            title="Zoom Out"
            aria-label="Zoom Out"
          >
            <ZoomOut className="w-3 h-3" />
          </button>
        </div>
      </div>

      {/* Drag instruction tooltip */}
      <div className="absolute bottom-11 left-1/2 -translate-x-1/2 pointer-events-none opacity-80">
        <p className="font-mono text-[8px] uppercase tracking-wider text-white whitespace-nowrap bg-[var(--color-deep-blue)]/85 px-2.5 py-0.5 rounded-full">
          Drag to rotate • Pinch / Scroll to zoom
        </p>
      </div>
    </div>
  );
};
