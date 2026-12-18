/**
 * LookbookScene.ts — Three.js Interactive Fashion Runway Scene Manager
 *
 * Renders the VIDEYA "TRY THE LOOK." experience inside a real WebGL Three.js scene:
 *  - Pure white editorial studio environment (#FFFFFF) with soft floor contact shadows & depth fog
 *  - 5 visible full-body male model cutout planes arranged horizontally in lineup mode
 *    (center model crisp & prominent; side models softer and set further back in Z-depth)
 *  - Smooth animated transitions across 6 complete looks (01–06)
 *  - Smooth transition into Selected-Model Detail Mode (selected model framed cleanly,
 *    other models smoothly recede/fade)
 *  - Real-time 3D-to-screen projection (`Vector3.project(camera)`) for interactive numbered
 *    garment pins (PIN 1, PIN 2, PIN 3...)
 *  - Deterministic loading lifecycle: INITIALIZING -> LOADING -> BUILDING SCENE -> READY | ERROR
 *    with timeout safety and React StrictMode unmount cancellation (never locks at 90%)
 *
 * Asset Honesty:
 *  Uses high-resolution full-body transparent PNG cutouts mapped onto THREE.PlaneGeometry
 *  within a spatial 3D Three.js scene (no rigged GLB human geometry claimed).
 */

import * as THREE from 'three';
import type {
  LookbookFailedAsset,
  LookbookLoadPhase,
  LookbookLoadStatus,
  LookbookOutfit,
  LookbookViewMode,
  ProjectedHotspot,
} from './types';

export interface LookbookSceneOptions {
  canvas: HTMLCanvasElement;
  outfits: LookbookOutfit[];
  initialIndex?: number;
  initialViewMode?: LookbookViewMode;
  reducedMotion?: boolean;
  requestTimeoutMs?: number;
  onLookChange?: (index: number) => void;
  onModelSelect?: (index: number) => void;
  onLoadStatusChange?: (status: LookbookLoadStatus) => void;
  onHotspotsProjected?: (hotspots: ProjectedHotspot[]) => void;
}

interface RunwayModelNode {
  index: number;
  outfit: LookbookOutfit;
  group: THREE.Group;
  planeMesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  shadowMesh: THREE.Mesh;
  shadowMaterial: THREE.MeshBasicMaterial;
  targetX: number;
  targetZ: number;
  targetScale: number;
  targetOpacity: number;
  currentX: number;
  currentZ: number;
  currentScale: number;
  currentOpacity: number;
}

const PLANE_HEIGHT = 3.55;
const PLANE_WIDTH = PLANE_HEIGHT * (2 / 3); // Matches 2:3 full-body studio cutouts
const FLOOR_Y = -1.68;
const CAMERA_FOV = 42;
const DEFAULT_TIMEOUT_MS = 30000;

function shortestCircularOffset(index: number, activeIndex: number, total: number): number {
  let diff = (index - activeIndex) % total;
  if (diff < 0) diff += total;
  // Map [0, 1, 2, 3, 4, 5] -> [0, 1, 2, 3, -2, -1]
  if (diff > total / 2) diff -= total;
  return diff;
}

export class LookbookSceneManager {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;

  private outfits: LookbookOutfit[];
  private nodes: RunwayModelNode[] = [];
  private activeIndex: number;
  private viewMode: LookbookViewMode;
  private reducedMotion: boolean;
  private requestTimeoutMs: number;

  private textureLoader = new THREE.TextureLoader();
  private sharedShadowTexture: THREE.CanvasTexture;
  private clock = new THREE.Clock();

  private targetCameraPos = new THREE.Vector3(0, 0.04, 6.2);
  private currentCameraPos = new THREE.Vector3(0, 0.04, 6.2);
  private pointerParallax = { x: 0, y: 0 };

  private animationFrameId: number | null = null;
  private isDisposed = false;
  private loadRunId = 0;
  private lastProjectedSignature = '';

  private onLookChange?: (index: number) => void;
  private onModelSelect?: (index: number) => void;
  private onLoadStatusChange?: (status: LookbookLoadStatus) => void;
  private onHotspotsProjected?: (hotspots: ProjectedHotspot[]) => void;

  constructor(options: LookbookSceneOptions) {
    this.canvas = options.canvas;
    this.outfits = options.outfits;
    this.activeIndex = options.initialIndex ?? 0;
    this.viewMode = options.initialViewMode ?? 'lineup';
    this.reducedMotion = options.reducedMotion ?? false;
    this.requestTimeoutMs = options.requestTimeoutMs ?? DEFAULT_TIMEOUT_MS;

    this.onLookChange = options.onLookChange;
    this.onModelSelect = options.onModelSelect;
    this.onLoadStatusChange = options.onLoadStatusChange;
    this.onHotspotsProjected = options.onHotspotsProjected;

    // 1. White Studio Scene + Gentle Optical Depth Fog
    this.scene = new THREE.Scene();
    // Leave the studio backdrop visible through the runway canvas.
    this.scene.fog = new THREE.Fog(0xFFFFFF, 7.8, 12.2);

    // 2. Perspective Camera
    const w = this.canvas.clientWidth || 1200;
    const h = this.canvas.clientHeight || 560;
    this.camera = new THREE.PerspectiveCamera(CAMERA_FOV, w / h, 0.1, 30);
    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(0, 0, 0);

    // 3. Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'default',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio ?? 1, navigator.hardwareConcurrency < 4 ? 1 : 1.75));
    this.renderer.setSize(w, h, false);

    // 4. Shared soft studio contact-shadow texture
    this.sharedShadowTexture = this.createContactShadowTexture();

    // 5. Build studio floor + empty node slots
    this.buildWhiteStudioFloor();
    this.buildModelNodes();
    this.recomputeLayoutTargets(true);

    // 6. Start deterministic asset loading
    void this.loadAllLookTextures();

    // 7. Start 60fps animation & 3D projection loop
    this.renderLoop();
  }

  private emitStatus(
    phase: LookbookLoadPhase,
    progress: number,
    loadedCount: number,
    totalCount: number,
    failedAssets: LookbookFailedAsset[],
    errorMessage: string | null = null
  ) {
    if (this.isDisposed) return;
    this.onLoadStatusChange?.({
      phase,
      progress: Math.max(0, Math.min(100, Math.round(progress))),
      loadedCount,
      totalCount,
      failedAssets,
      errorMessage,
    });
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d');
    if (ctx) {
      const grad = ctx.createRadialGradient(128, 64, 10, 128, 64, 118);
      grad.addColorStop(0, 'rgba(19, 67, 113, 0.28)');
      grad.addColorStop(0.55, 'rgba(19, 67, 113, 0.11)');
      grad.addColorStop(1, 'rgba(19, 67, 113, 0.0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private buildWhiteStudioFloor() {
    // Subtle studio floor horizon line / reflection band
    const floorGeo = new THREE.PlaneGeometry(32, 16);
    const floorMat = new THREE.MeshBasicMaterial({
      color: 0xD8E2EB,
      transparent: true,
      opacity: 0.3,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = FLOOR_Y - 0.04;
    this.scene.add(floor);

    // A thin inlaid ellipse stays in perspective as the camera changes.
    for (const radius of [1.12, 1.19]) {
      const rim = new THREE.Mesh(
        new THREE.RingGeometry(radius, radius + .009, 80),
        new THREE.MeshBasicMaterial({
          color: radius < 1.15 ? 0xDB0D75 : 0x134371,
          transparent: true, opacity: .52, depthWrite: false, side: THREE.DoubleSide,
        })
      );
      rim.rotation.x = -Math.PI / 2;
      rim.position.set(0, FLOOR_Y + .06, .33);
      this.scene.add(rim);
    }
  }

  private buildModelNodes() {
    const planeGeo = new THREE.PlaneGeometry(PLANE_WIDTH, PLANE_HEIGHT);
    const shadowGeo = new THREE.PlaneGeometry(1.45, 0.42);

    this.outfits.forEach((outfit, idx) => {
      const group = new THREE.Group();

      const material = new THREE.MeshBasicMaterial({
        color: 0xFFFFFF,
        transparent: true,
        opacity: 0,
        alphaTest: 0.06,
        depthWrite: true,
        toneMapped: false,
        side: THREE.FrontSide,
      });

      const planeMesh = new THREE.Mesh(planeGeo.clone(), material);
      planeMesh.position.set(0, 0, 0);
      planeMesh.userData = { isRunwayModel: true, lookIndex: idx };
      group.add(planeMesh);

      const shadowMaterial = new THREE.MeshBasicMaterial({
        map: this.sharedShadowTexture,
        transparent: true,
        opacity: 0,
        depthWrite: false,
      });
      const shadowMesh = new THREE.Mesh(shadowGeo.clone(), shadowMaterial);
      shadowMesh.rotation.x = -Math.PI / 2;
      shadowMesh.position.set(0, -PLANE_HEIGHT / 2 + 0.2, 0.02);
      group.add(shadowMesh);

      this.scene.add(group);

      this.nodes.push({
        index: idx,
        outfit,
        group,
        planeMesh,
        material,
        shadowMesh,
        shadowMaterial,
        targetX: 0,
        targetZ: 0,
        targetScale: 1,
        targetOpacity: 0,
        currentX: 0,
        currentZ: 0,
        currentScale: 1,
        currentOpacity: 0,
      });
    });
  }

  private loadTextureWithTimeout(url: string): Promise<THREE.Texture> {
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error(`Timeout after ${this.requestTimeoutMs}ms loading ${url}`));
      }, this.requestTimeoutMs);

      this.textureLoader.load(
        url,
        (texture) => {
          window.clearTimeout(timer);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.minFilter = THREE.LinearMipmapLinearFilter;
          texture.magFilter = THREE.LinearFilter;
          texture.anisotropy = Math.min(this.renderer.capabilities.getMaxAnisotropy(), 8);
          resolve(texture);
        },
        undefined,
        () => {
          window.clearTimeout(timer);
          reject(new Error(`Network error loading ${url}`));
        }
      );
    });
  }

  public async reload() {
    await this.loadAllLookTextures();
  }

  private async loadAllLookTextures() {
    const runId = ++this.loadRunId;
    const total = this.nodes.length;
    const failedAssets: LookbookFailedAsset[] = [];

    this.emitStatus('INITIALIZING', 8, 0, total, []);
    this.emitStatus('LOADING', 14, 0, total, []);

    let completed = 0;
    let loadedCount = 0;

    await Promise.allSettled(
      this.nodes.map(async (node) => {
        try {
          let texture: THREE.Texture;
          try {
            texture = await this.loadTextureWithTimeout(node.outfit.modelCutoutImage);
          } catch {
            // Optional fallback to JPEG if transparent cutout fails
            texture = await this.loadTextureWithTimeout(node.outfit.modelImage);
          }

          if (this.isDisposed || runId !== this.loadRunId) {
            texture.dispose();
            return;
          }

          if (node.material.map) {
            node.material.map.dispose();
          }
          node.material.map = texture;
          node.material.needsUpdate = true;
          loadedCount += 1;
        } catch (err) {
          const reason = err instanceof Error ? err.message : String(err);
          failedAssets.push({
            lookId: node.outfit.id,
            url: node.outfit.modelCutoutImage,
            reason,
          });
        } finally {
          completed += 1;
          if (!this.isDisposed && runId === this.loadRunId) {
            // Progress climbs strictly up to 88% during LOADING, then 94% BUILDING SCENE, then 100% READY
            const progress = 14 + (74 * completed) / total;
            this.emitStatus('LOADING', progress, loadedCount, total, [...failedAssets]);
          }
        }
      })
    );

    if (this.isDisposed || runId !== this.loadRunId) return;

    this.emitStatus('BUILDING SCENE', 95, loadedCount, total, failedAssets);
    this.recomputeLayoutTargets(true);

    if (loadedCount === 0 && failedAssets.length > 0) {
      this.emitStatus(
        'ERROR',
        100,
        0,
        total,
        failedAssets,
        'Unable to load runway model imagery. Please check your connection and retry.'
      );
      return;
    }

    this.emitStatus('READY', 100, loadedCount, total, failedAssets);
  }

  private getViewportTier(): 'mobile' | 'tablet' | 'desktop' {
    const w = this.canvas.clientWidth || 1200;
    if (w < 640) return 'mobile';
    if (w < 1024) return 'tablet';
    return 'desktop';
  }

  private recomputeLayoutTargets(immediate = false) {
    const total = this.nodes.length;
    const tier = this.getViewportTier();

    if (this.viewMode === 'detail') {
      // Selected-Model Detail State: selected model centered cleanly, side models fade away
      this.targetCameraPos.set(0, 0.04, tier === 'mobile' ? 5.65 : 4.95);

      this.nodes.forEach((node) => {
        const offset = shortestCircularOffset(node.index, this.activeIndex, total);
        if (offset === 0) {
          node.targetX = 0;
          node.targetZ = 0.5;
          node.targetScale = 1.06;
          node.targetOpacity = 1.0;
          node.material.depthWrite = true;
          node.planeMesh.renderOrder = 10;
        } else {
          node.targetX = offset * 2.8;
          node.targetZ = -2.4;
          node.targetScale = 0.72;
          node.targetOpacity = 0.0;
          node.material.depthWrite = false;
          node.planeMesh.renderOrder = 1;
        }
      });
    } else {
      // Lineup Mode: Five full-body male models visible horizontally
      // Center (offset 0) sharp & prominent; ±1 softer; ±2 further back & softer; 3 hidden wrap
      const innerSpacing = tier === 'mobile' ? 2.8 : tier === 'tablet' ? 1.52 : 1.98;
      const outerSpacing = tier === 'mobile' ? 5.2 : tier === 'tablet' ? 2.95 : 3.88;
      this.targetCameraPos.set(0, 0.04, tier === 'mobile' ? 5.7 : 6.15);

      this.nodes.forEach((node) => {
        const offset = shortestCircularOffset(node.index, this.activeIndex, total);

        if (offset === 0) {
          node.targetX = 0;
          node.targetZ = 0.35;
          node.targetScale = 1.04;
          node.targetOpacity = 1.0;
          node.material.depthWrite = true;
          node.planeMesh.renderOrder = 10;
        } else if (Math.abs(offset) === 1) {
          node.targetX = offset * innerSpacing;
          node.targetZ = -0.75;
          node.targetScale = 0.89;
          node.targetOpacity = tier === 'mobile' ? 0.0 : 0.82;
          node.material.depthWrite = false;
          node.planeMesh.renderOrder = 6;
        } else if (Math.abs(offset) === 2) {
          node.targetX = Math.sign(offset) * outerSpacing;
          node.targetZ = -1.85;
          node.targetScale = 0.76;
          node.targetOpacity = tier === 'mobile' ? 0.0 : 0.56;
          node.material.depthWrite = false;
          node.planeMesh.renderOrder = 3;
        } else {
          // 6th model wraps smoothly off-stage behind
          node.targetX = 0;
          node.targetZ = -3.2;
          node.targetScale = 0.65;
          node.targetOpacity = 0.0;
          node.material.depthWrite = false;
          node.planeMesh.renderOrder = 0;
        }
      });
    }

    if (immediate || this.reducedMotion) {
      this.currentCameraPos.copy(this.targetCameraPos);
      this.camera.position.copy(this.currentCameraPos);
      this.nodes.forEach((node) => {
        node.currentX = node.targetX;
        node.currentZ = node.targetZ;
        node.currentScale = node.targetScale;
        node.currentOpacity = node.targetOpacity;
        this.applyNodeTransforms(node);
      });
    }
  }

  private applyNodeTransforms(node: RunwayModelNode) {
    node.group.position.set(node.currentX, 0, node.currentZ);
    node.group.scale.setScalar(node.currentScale);
    node.material.opacity = node.currentOpacity;
    node.shadowMaterial.opacity = node.currentOpacity * 0.9;
    node.group.visible = node.currentOpacity > 0.01;
  }

  public setState(index: number, viewMode: LookbookViewMode) {
    const safeIdx = ((index % this.nodes.length) + this.nodes.length) % this.nodes.length;
    const changedLook = safeIdx !== this.activeIndex;
    this.activeIndex = safeIdx;
    this.viewMode = viewMode;
    this.recomputeLayoutTargets(false);
    if (changedLook) {
      this.onLookChange?.(safeIdx);
    }
  }

  public selectLook(index: number) {
    this.setState(index, this.viewMode);
  }

  public setViewMode(viewMode: LookbookViewMode) {
    this.setState(this.activeIndex, viewMode);
  }

  public setPointer(nx: number, ny: number) {
    this.pointerParallax.x = nx;
    this.pointerParallax.y = ny;
  }

  public handleCanvasClick(clientX: number, clientY: number) {
    const rect = this.canvas.getBoundingClientRect();
    const nx = ((clientX - rect.left) / rect.width) * 2 - 1;
    const ny = -((clientY - rect.top) / rect.height) * 2 + 1;

    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(nx, ny), this.camera);

    const visibleMeshes = this.nodes
      .filter((n) => n.group.visible && n.currentOpacity > 0.25)
      .sort((a, b) => b.currentZ - a.currentZ)
      .map((n) => n.planeMesh);

    const hits = raycaster.intersectObjects(visibleMeshes, false);
    if (hits.length > 0) {
      const lookIndex = hits[0].object.userData.lookIndex as number;
      if (typeof lookIndex === 'number') {
        this.onModelSelect?.(lookIndex);
      }
    }
  }

  public handleResize() {
    if (this.isDisposed) return;
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.recomputeLayoutTargets(false);
  }

  private projectActiveHotspots() {
    if (!this.onHotspotsProjected) return;
    const activeNode = this.nodes[this.activeIndex];
    if (!activeNode) return;

    activeNode.group.updateMatrixWorld(true);
    this.camera.updateMatrixWorld(true);

    const projected: ProjectedHotspot[] = activeNode.outfit.hotspots.map((spot) => {
      const worldVec = new THREE.Vector3(...spot.localPosition).applyMatrix4(
        activeNode.group.matrixWorld
      );
      worldVec.project(this.camera);

      const xPercent = (worldVec.x + 1) * 50;
      const yPercent = (1 - worldVec.y) * 50;
      const visible =
        activeNode.currentOpacity > 0.6 &&
        xPercent >= 4 &&
        xPercent <= 96 &&
        yPercent >= 4 &&
        yPercent <= 96;

      return {
        pinNumber: spot.pinNumber,
        productId: spot.productId,
        label: spot.label,
        xPercent: Number(xPercent.toFixed(2)),
        yPercent: Number(yPercent.toFixed(2)),
        visible,
      };
    });

    const sig = projected
      .map((p) => `${p.pinNumber}:${p.xPercent.toFixed(1)},${p.yPercent.toFixed(1)},${p.visible ? 1 : 0}`)
      .join('|');

    if (sig !== this.lastProjectedSignature) {
      this.lastProjectedSignature = sig;
      this.onHotspotsProjected(projected);
    }
  }

  public setVisible(visible: boolean) {
    if (this.isDisposed) return;
    if (visible && this.animationFrameId === null) this.renderLoop();
    if (!visible && this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  private renderLoop = () => {
    if (this.isDisposed) return;
    this.animationFrameId = requestAnimationFrame(this.renderLoop);

    const delta = Math.min(this.clock.getDelta(), 0.25);
    const moveFactor = this.reducedMotion ? 1.0 : 1 - Math.exp(-8.4 * delta);
    const fadeFactor = this.reducedMotion ? 1.0 : 1 - Math.exp(-14.0 * delta);

    this.nodes.forEach((node) => {
      node.currentX += (node.targetX - node.currentX) * moveFactor;
      node.currentZ += (node.targetZ - node.currentZ) * moveFactor;
      node.currentScale += (node.targetScale - node.currentScale) * moveFactor;
      node.currentOpacity += (node.targetOpacity - node.currentOpacity) * fadeFactor;
      this.applyNodeTransforms(node);
    });

    const px = this.reducedMotion ? 0 : this.pointerParallax.x * 0.14;
    const py = this.reducedMotion ? 0 : this.pointerParallax.y * 0.08;
    this.currentCameraPos.x += (this.targetCameraPos.x + px - this.currentCameraPos.x) * moveFactor;
    this.currentCameraPos.y += (this.targetCameraPos.y + py - this.currentCameraPos.y) * moveFactor;
    this.currentCameraPos.z += (this.targetCameraPos.z - this.currentCameraPos.z) * moveFactor;

    this.camera.position.copy(this.currentCameraPos);
    this.camera.lookAt(0, 0, 0);

    this.renderer.render(this.scene, this.camera);
    this.projectActiveHotspots();
  };

  public dispose() {
    this.isDisposed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    this.sharedShadowTexture.dispose();

    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose();
        const mat = obj.material;
        if (Array.isArray(mat)) {
          mat.forEach((m) => {
            if ('map' in m && m.map) (m.map as THREE.Texture).dispose();
            m.dispose();
          });
        } else if (mat) {
          if ('map' in mat && mat.map) (mat.map as THREE.Texture).dispose();
          mat.dispose();
        }
      }
    });

    this.renderer.dispose();
  }
}
