import * as THREE from 'three';

export interface CameraControllerOptions {
  camera: THREE.PerspectiveCamera;
  domElement: HTMLElement;
  reducedMotion?: boolean;
}

export class ShowroomCameraController {
  private camera: THREE.PerspectiveCamera;
  private domElement: HTMLElement;
  private reducedMotion: boolean;

  // Default Overview Vantage Point
  public readonly defaultPosition = new THREE.Vector3(0, 1.95, 6.6);
  public readonly defaultTarget = new THREE.Vector3(0, 1.35, -0.2);

  private currentTarget = new THREE.Vector3(0, 1.35, -0.2);
  private desiredTarget = new THREE.Vector3(0, 1.35, -0.2);
  private desiredPosition = new THREE.Vector3(0, 1.95, 6.6);

  private preFocusPosition = new THREE.Vector3();
  private preFocusTarget = new THREE.Vector3();

  // Spherical Coordinates for Orbit
  private spherical = new THREE.Spherical(6.6, Math.PI / 2 - 0.08, 0);
  private desiredSpherical = new THREE.Spherical(6.6, Math.PI / 2 - 0.08, 0);

  private isDragging = false;
  private isFocusMode = false;
  private previousPointerX = 0;
  private previousPointerY = 0;

  // Touch Pinch Zoom Tracking
  private touchStartDistance = 0;

  constructor(options: CameraControllerOptions) {
    this.camera = options.camera;
    this.domElement = options.domElement;
    this.reducedMotion = !!options.reducedMotion;

    this.resetCamera(true);
    this.bindEvents();
  }

  private bindEvents() {
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onWheel = this.onWheel.bind(this);
    this.onTouchStart = this.onTouchStart.bind(this);
    this.onTouchMove = this.onTouchMove.bind(this);
    this.onTouchEnd = this.onTouchEnd.bind(this);

    this.domElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    this.domElement.addEventListener('wheel', this.onWheel, { passive: false });
    this.domElement.addEventListener('touchstart', this.onTouchStart, { passive: false });
    window.addEventListener('touchmove', this.onTouchMove, { passive: false });
    window.addEventListener('touchend', this.onTouchEnd);
  }

  public dispose() {
    this.domElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    this.domElement.removeEventListener('wheel', this.onWheel);
    this.domElement.removeEventListener('touchstart', this.onTouchStart);
    window.removeEventListener('touchmove', this.onTouchMove);
    window.removeEventListener('touchend', this.onTouchEnd);
  }

  private onPointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    this.isDragging = true;
    this.previousPointerX = e.clientX;
    this.previousPointerY = e.clientY;
  }

  private onPointerMove(e: PointerEvent) {
    if (!this.isDragging) {
      // Subtle parallax response when moving mouse over showroom
      if (!this.isFocusMode && !this.reducedMotion) {
        const normX = (e.clientX / window.innerWidth - 0.5) * 2;
        const normY = (e.clientY / window.innerHeight - 0.5) * 2;
        this.desiredSpherical.theta = normX * 0.18;
        this.desiredSpherical.phi = Math.PI / 2 - 0.08 - normY * 0.06;
      }
      return;
    }

    const deltaX = e.clientX - this.previousPointerX;
    const deltaY = e.clientY - this.previousPointerY;
    this.previousPointerX = e.clientX;
    this.previousPointerY = e.clientY;

    if (this.isFocusMode) {
      // Allow slight orbital rotation around the focused product
      this.desiredPosition.x -= deltaX * 0.005;
      this.desiredPosition.y = THREE.MathUtils.clamp(
        this.desiredPosition.y + deltaY * 0.005,
        0.8,
        2.4
      );
    } else {
      // Architectural showroom orbital bounds (protects walls from clipping)
      this.desiredSpherical.theta -= deltaX * 0.004;
      this.desiredSpherical.phi -= deltaY * 0.003;

      // Clamp horizontal angle: +/- 32 degrees
      this.desiredSpherical.theta = THREE.MathUtils.clamp(
        this.desiredSpherical.theta,
        -0.56,
        0.56
      );
      // Clamp vertical angle: eye-level to floor level
      this.desiredSpherical.phi = THREE.MathUtils.clamp(
        this.desiredSpherical.phi,
        1.15,
        1.55
      );
    }
  }

  private onPointerUp() {
    this.isDragging = false;
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    if (this.isFocusMode) return;

    this.desiredSpherical.radius += e.deltaY * 0.0035;
    this.desiredSpherical.radius = THREE.MathUtils.clamp(
      this.desiredSpherical.radius,
      4.2,
      8.6
    );
  }

  private onTouchStart(e: TouchEvent) {
    if (e.touches.length === 1) {
      this.isDragging = true;
      this.previousPointerX = e.touches[0].clientX;
      this.previousPointerY = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      this.isDragging = false;
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      this.touchStartDistance = Math.hypot(dx, dy);
    }
  }

  private onTouchMove(e: TouchEvent) {
    if (e.touches.length === 1 && this.isDragging) {
      const deltaX = e.touches[0].clientX - this.previousPointerX;
      const deltaY = e.touches[0].clientY - this.previousPointerY;
      this.previousPointerX = e.touches[0].clientX;
      this.previousPointerY = e.touches[0].clientY;

      this.desiredSpherical.theta -= deltaX * 0.005;
      this.desiredSpherical.phi -= deltaY * 0.004;

      this.desiredSpherical.theta = THREE.MathUtils.clamp(this.desiredSpherical.theta, -0.56, 0.56);
      this.desiredSpherical.phi = THREE.MathUtils.clamp(this.desiredSpherical.phi, 1.15, 1.55);
    } else if (e.touches.length === 2 && !this.isFocusMode) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.hypot(dx, dy);
      const delta = (this.touchStartDistance - dist) * 0.01;
      this.touchStartDistance = dist;

      this.desiredSpherical.radius += delta;
      this.desiredSpherical.radius = THREE.MathUtils.clamp(this.desiredSpherical.radius, 4.2, 8.6);
    }
  }

  private onTouchEnd() {
    this.isDragging = false;
  }

  // Smoothly focuses the camera onto a specific garment position
  public focusOnProduct(garmentPosition: [number, number, number]) {
    if (!this.isFocusMode) {
      this.preFocusPosition.copy(this.camera.position);
      this.preFocusTarget.copy(this.currentTarget);
    }

    this.isFocusMode = true;
    const [gx, gy, gz] = garmentPosition;

    // Position camera ~2.2m in front of garment, at chest height (gy + 1.35)
    this.desiredPosition.set(gx, gy + 1.38, gz + 2.35);
    this.desiredTarget.set(gx, gy + 1.32, gz);
  }

  // Restores the previous camera position after closing product details
  public restorePreviousPosition() {
    if (!this.isFocusMode) return;
    this.isFocusMode = false;

    if (this.preFocusPosition.lengthSq() > 0) {
      this.desiredPosition.copy(this.preFocusPosition);
      this.desiredTarget.copy(this.preFocusTarget);
    } else {
      this.resetCamera(false);
    }
  }

  // Full reset back to standard overview
  public resetCamera(immediate = false) {
    this.isFocusMode = false;
    this.desiredSpherical.set(6.6, Math.PI / 2 - 0.08, 0);
    this.desiredTarget.copy(this.defaultTarget);

    if (immediate || this.reducedMotion) {
      this.spherical.copy(this.desiredSpherical);
      this.currentTarget.copy(this.desiredTarget);
      this.camera.position.setFromSpherical(this.spherical).add(this.currentTarget);
      this.camera.lookAt(this.currentTarget);
    }
  }

  public update(): boolean {
    const lerpFactor = this.reducedMotion ? 1.0 : 0.075;

    if (!this.isFocusMode) {
      // Interpolate spherical orbit coordinates
      this.spherical.radius = THREE.MathUtils.lerp(
        this.spherical.radius,
        this.desiredSpherical.radius,
        lerpFactor
      );
      this.spherical.phi = THREE.MathUtils.lerp(
        this.spherical.phi,
        this.desiredSpherical.phi,
        lerpFactor
      );
      this.spherical.theta = THREE.MathUtils.lerp(
        this.spherical.theta,
        this.desiredSpherical.theta,
        lerpFactor
      );

      this.desiredPosition.setFromSpherical(this.spherical).add(this.desiredTarget);
    }

    // Interpolate camera position and target
    const prevPos = this.camera.position.clone();
    this.camera.position.lerp(this.desiredPosition, lerpFactor);
    this.currentTarget.lerp(this.desiredTarget, lerpFactor);
    this.camera.lookAt(this.currentTarget);

    // Return true if camera is still actively moving
    return prevPos.distanceToSquared(this.camera.position) > 0.00001;
  }
}
