import * as THREE from 'three';
import { createShowroomEnvironment } from './ShowroomEnvironment';
import { createShowroomFloor } from './ShowroomFloor';
import { createGarmentDisplayMesh } from './ShowroomGarmentDisplay';
import { createShowroomLighting, type ShowroomLights } from './ShowroomLighting';
import { ShowroomCameraController } from './ShowroomCamera';
import { createShowroomWalls } from './ShowroomWalls';
import type { ShowroomDisplayItem } from './types';

export interface ShowroomSceneOptions {
  canvas: HTMLCanvasElement;
  items: ShowroomDisplayItem[];
  onSelectProduct: (item: ShowroomDisplayItem) => void;
  onHoverProduct: (item: ShowroomDisplayItem | null) => void;
  onLoadProgress: (progress: number) => void;
  reducedMotion?: boolean;
}

export class ShowroomSceneManager {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private cameraController: ShowroomCameraController;
  private lights: ShowroomLights;

  private items: ShowroomDisplayItem[];
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2(-1000, -1000);
  private hoveredHitbox: THREE.Object3D | null = null;

  private onSelectProduct: (item: ShowroomDisplayItem) => void;
  private onHoverProduct: (item: ShowroomDisplayItem | null) => void;

  private animationFrameId: number | null = null;
  private isDisposed = false;

  constructor(options: ShowroomSceneOptions) {
    this.canvas = options.canvas;
    this.items = options.items;
    this.onSelectProduct = options.onSelectProduct;
    this.onHoverProduct = options.onHoverProduct;

    // 1. Scene & Atmosphere
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x050B1A); // Midnight Navy background
    this.scene.fog = new THREE.FogExp2(0x050B1A, 0.02);

    // 2. Camera
    const aspect = this.canvas.clientWidth / this.canvas.clientHeight || 1;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 45);

    // 3. Renderer with ACES Filmic tone mapping & PCF soft shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(this.canvas.clientWidth, this.canvas.clientHeight, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    // 4. Camera Controller
    this.cameraController = new ShowroomCameraController({
      camera: this.camera,
      domElement: this.canvas,
      reducedMotion: options.reducedMotion,
    });

    // 5. Construct Showroom Environment
    options.onLoadProgress(20);
    this.scene.add(createShowroomFloor());

    options.onLoadProgress(45);
    this.scene.add(createShowroomWalls());

    options.onLoadProgress(65);
    this.lights = createShowroomLighting();
    this.scene.add(this.lights.group);

    options.onLoadProgress(80);
    this.scene.add(createShowroomEnvironment());

    // 6. Add 3 Representative Garment Displays
    this.items.forEach((item) => {
      const displayMesh = createGarmentDisplayMesh(item);
      this.scene.add(displayMesh);
    });

    options.onLoadProgress(100);

    // 7. Bind Pointer Events
    this.bindPointerEvents();

    // 8. Start Animation Loop
    this.renderLoop();
  }

  private bindPointerEvents() {
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerClick = this.onPointerClick.bind(this);

    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('click', this.onPointerClick);
  }

  private onPointerMove(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.checkHover();
  }

  private checkHover() {
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersects = this.raycaster.intersectObjects(this.scene.children, true);

    const hit = intersects.find((i) => i.object.userData?.isGarmentSelectable);

    if (hit) {
      if (this.hoveredHitbox !== hit.object) {
        this.resetHoverState();
        this.hoveredHitbox = hit.object;
        this.canvas.style.cursor = 'pointer';

        const parentGroup = hit.object.userData.parentGroup as THREE.Group | undefined;
        if (parentGroup) {
          // Subtle hover lift
          parentGroup.position.y += 0.04;
          const halo = parentGroup.getObjectByName('GarmentHalo') as THREE.Mesh | undefined;
          if (halo && halo.material instanceof THREE.MeshBasicMaterial) {
            halo.material.opacity = 0.85;
          }
        }

        const item = hit.object.userData.displayItem as ShowroomDisplayItem;
        this.onHoverProduct(item);
      }
    } else {
      if (this.hoveredHitbox) {
        this.resetHoverState();
        this.onHoverProduct(null);
      }
    }
  }

  private resetHoverState() {
    if (this.hoveredHitbox) {
      const parentGroup = this.hoveredHitbox.userData.parentGroup as THREE.Group | undefined;
      if (parentGroup) {
        parentGroup.position.y = (this.hoveredHitbox.userData.displayItem as ShowroomDisplayItem).position[1];
        const halo = parentGroup.getObjectByName('GarmentHalo') as THREE.Mesh | undefined;
        if (halo && halo.material instanceof THREE.MeshBasicMaterial) {
          halo.material.opacity = 0.28;
        }
      }
      this.hoveredHitbox = null;
      this.canvas.style.cursor = 'default';
    }
  }

  private onPointerClick(e: MouseEvent) {
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointer, this.camera);
    const intersects = this.raycaster.intersectObjects(this.scene.children, true);
    const hit = intersects.find((i) => i.object.userData?.isGarmentSelectable);

    if (hit) {
      const item = hit.object.userData.displayItem as ShowroomDisplayItem;
      this.focusProduct(item);
    }
  }

  public focusProduct(item: ShowroomDisplayItem) {
    this.cameraController.focusOnProduct(item.position);
    this.onSelectProduct(item);
  }

  public restoreCamera() {
    this.cameraController.restorePreviousPosition();
  }

  public resetCamera() {
    this.cameraController.resetCamera(false);
  }

  public handleResize() {
    if (this.isDisposed) return;
    const width = this.canvas.clientWidth;
    const height = this.canvas.clientHeight;
    if (width === 0 || height === 0) return;

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height, false);
  }

  private renderLoop = () => {
    if (this.isDisposed) return;

    // Update camera interpolation
    this.cameraController.update();

    // Render current frame
    this.renderer.render(this.scene, this.camera);

    this.animationFrameId = requestAnimationFrame(this.renderLoop);
  };

  public dispose() {
    this.isDisposed = true;
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
    }

    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('click', this.onPointerClick);
    this.cameraController.dispose();

    // Deep disposal of scene geometries, materials, and textures
    this.scene.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) obj.geometry.dispose();
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => {
            if ('map' in m && m.map) m.map.dispose();
            m.dispose();
          });
        } else if (obj.material) {
          if ('map' in obj.material && obj.material.map) obj.material.map.dispose();
          obj.material.dispose();
        }
      }
    });

    this.renderer.dispose();
  }
}
