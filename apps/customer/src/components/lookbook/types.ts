import type { Product } from '@/types/catalog';

export type LookbookLoadPhase =
  | 'INITIALIZING'
  | 'LOADING'
  | 'BUILDING SCENE'
  | 'READY'
  | 'ERROR';

export interface LookbookFailedAsset {
  lookId: string;
  url: string;
  reason: string;
}

export interface LookbookLoadStatus {
  phase: LookbookLoadPhase;
  progress: number;
  loadedCount: number;
  totalCount: number;
  failedAssets: LookbookFailedAsset[];
  errorMessage: string | null;
}

export type LookbookViewMode = 'lineup' | 'detail';

export interface LookbookHotspotSpec {
  pinNumber: number;
  productId: string;
  label: string;
  /**
   * Local 3D coordinates relative to the model plane group center.
   * Plane height is ~3.4 world units; feet sit on floor y = -1.7, head top ~ +1.7.
   */
  localPosition: [number, number, number];
}

export interface ProjectedHotspot {
  pinNumber: number;
  productId: string;
  label: string;
  xPercent: number;
  yPercent: number;
  visible: boolean;
}

export interface LookbookOutfit {
  id: string;
  lookNumber: string; // '01' .. '06'
  lookCode: string;   // 'LOOK 01' .. 'LOOK 06'
  title: string;
  subtitle: string;
  editorialDescription: string;
  /** Transparent-background full-body cutout PNG used inside Three.js plane */
  modelCutoutImage: string;
  /** Original seamless studio JPEG fallback */
  modelImage: string;
  altModelImage?: string;
  /** Optional future rigged human 3D GLB asset URL */
  model3dUrl?: string | null;
  hotspots: LookbookHotspotSpec[];
  products: Product[];
  badge?: string;
  seasonTag?: string;
  campaignLabel?: string;
  displayOrder?: number;
  published?: boolean;
}

export interface SelectedLookItemState {
  productId: string;
  selectedSize: string;
  selectedColor?: string;
}
