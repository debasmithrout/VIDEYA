import type { Product } from '@/types/catalog';
import type * as THREE from 'three';

export interface ShowroomDisplayItem {
  id: string;
  product: Product;
  position: [number, number, number];
  rotationY: number;
  label: string;
  zone: string;
  isSelectable: boolean;
  meshGroup?: THREE.Group;
}

export interface CameraWaypoint {
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov?: number;
}

export interface ShowroomInteractionState {
  selectedItemId: string | null;
  hoveredItemId: string | null;
  isTransitioning: boolean;
}

export interface ShowroomConfig {
  antialias: boolean;
  shadows: boolean;
  dprMax: number;
  dampFactor: number;
  reducedMotion: boolean;
}
