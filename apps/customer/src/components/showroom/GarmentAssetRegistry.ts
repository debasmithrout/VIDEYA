import type { FabricPresetType } from './GarmentMaterialManager';
import type { GarmentSystemType } from './GarmentGeometryFactory';

export type ModelAssetFormat = 'glb' | 'gltf' | 'procedural-prototype';
export type ModelAssetStatus = 'available' | 'registered' | 'procedural-fallback' | 'unavailable';

export interface Garment3DAssetMeta {
  productId: string;
  skuPrefix: string;
  garmentType: GarmentSystemType;
  fabricPreset: FabricPresetType;
  modelUrl: string | null;
  format: ModelAssetFormat;
  status: ModelAssetStatus;
  scaleFactor: number;
  centerOffset: [number, number, number];
  cameraDistance: number;
  description: string;
}

// Registry defining genuine assets and procedural fallbacks for catalog items
const ASSET_REGISTRY: Record<string, Garment3DAssetMeta> = {
  // Station 1: Kuro Architectural Blazer
  'prod-vdy-01': {
    productId: 'prod-vdy-01',
    skuPrefix: 'VDY-TL-01',
    garmentType: 'jacket',
    fabricPreset: 'wool',
    modelUrl: null, // Strictly no fake URLs
    format: 'procedural-prototype',
    status: 'procedural-fallback',
    scaleFactor: 1.0,
    centerOffset: [0, -0.1, 0],
    cameraDistance: 2.2,
    description: 'Structured tailoring blazer with architectural lapels and welt pockets.',
  },

  // Station 2: Vortex Insulated Puffer Jacket
  'prod-vdy-15': {
    productId: 'prod-vdy-15',
    skuPrefix: 'VDY-OW-15',
    garmentType: 'puffer-jacket',
    fabricPreset: 'nylon',
    modelUrl: null,
    format: 'procedural-prototype',
    status: 'procedural-fallback',
    scaleFactor: 1.0,
    centerOffset: [0, -0.05, 0],
    cameraDistance: 2.3,
    description: 'Segmented horizontal down baffles with stand-up storm collar and storm flap.',
  },

  // Station 3: Kuro Fisherman Ribbed Sweater
  'prod-vdy-16': {
    productId: 'prod-vdy-16',
    skuPrefix: 'VDY-KN-16',
    garmentType: 'sweatshirt',
    fabricPreset: 'wool',
    modelUrl: null,
    format: 'procedural-prototype',
    status: 'procedural-fallback',
    scaleFactor: 1.0,
    centerOffset: [0, -0.08, 0],
    cameraDistance: 2.1,
    description: 'Chunky fisherman ribbed sweater with ribbed collar and throat insert.',
  },
};

/**
 * Returns the asset metadata for a given product or determines the best default
 * based on product category, title, or silhouette.
 */
export function getGarmentAssetMeta(productId: string, category?: string, title?: string): Garment3DAssetMeta {
  if (ASSET_REGISTRY[productId]) {
    return ASSET_REGISTRY[productId];
  }

  // Derive realistic garment system from category / title
  let garmentType: GarmentSystemType = 'regular-tshirt';
  let fabricPreset: FabricPresetType = 'cotton';

  const catLower = (category ?? '').toLowerCase();
  const titleLower = (title ?? '').toLowerCase();

  if (titleLower.includes('puffer') || titleLower.includes('down')) {
    garmentType = 'puffer-jacket';
    fabricPreset = 'nylon';
  } else if (titleLower.includes('hoodie')) {
    garmentType = 'hoodie';
    fabricPreset = 'fleece';
  } else if (titleLower.includes('blazer') || titleLower.includes('suit') || catLower === 'tailoring') {
    garmentType = 'jacket';
    fabricPreset = 'wool';
  } else if (titleLower.includes('cargo')) {
    garmentType = 'cargo-pants';
    fabricPreset = 'cotton';
  } else if (titleLower.includes('trouser') || catLower === 'trousers') {
    garmentType = 'trousers';
    fabricPreset = 'wool';
  } else if (titleLower.includes('sweater') || titleLower.includes('knit') || catLower === 'knitwear') {
    garmentType = 'sweatshirt';
    fabricPreset = 'wool';
  } else if (titleLower.includes('polo')) {
    garmentType = 'polo-shirt';
    fabricPreset = 'cotton';
  } else if (titleLower.includes('overshirt') || titleLower.includes('shacket')) {
    garmentType = 'overshirt';
    fabricPreset = 'wool';
  } else if (titleLower.includes('oversized') || titleLower.includes('box')) {
    garmentType = 'oversized-tshirt';
    fabricPreset = 'cotton';
  } else if (catLower === 'outerwear') {
    garmentType = 'jacket';
    fabricPreset = 'wool';
  }

  return {
    productId,
    skuPrefix: 'VDY-GEN',
    garmentType,
    fabricPreset,
    modelUrl: null,
    format: 'procedural-prototype',
    status: 'procedural-fallback',
    scaleFactor: 1.0,
    centerOffset: [0, 0, 0],
    cameraDistance: 2.2,
    description: `High-definition ${garmentType.replace('-', ' ')} with ${fabricPreset} finish.`,
  };
}

/**
 * Register a genuine GLB/GLTF 3D model asset URL for a product
 */
export function registerGenuineModelAsset(
  productId: string,
  modelUrl: string,
  options: Partial<Omit<Garment3DAssetMeta, 'productId' | 'modelUrl'>> = {}
): Garment3DAssetMeta {
  const current = getGarmentAssetMeta(productId);
  const updated: Garment3DAssetMeta = {
    ...current,
    ...options,
    productId,
    modelUrl,
    format: modelUrl.endsWith('.gltf') ? 'gltf' : 'glb',
    status: 'available',
  };

  ASSET_REGISTRY[productId] = updated;
  return updated;
}
