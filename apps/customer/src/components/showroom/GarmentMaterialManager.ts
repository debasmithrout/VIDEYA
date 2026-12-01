import * as THREE from 'three';

export type FabricPresetType =
  | 'cotton'
  | 'denim'
  | 'fleece'
  | 'wool'
  | 'leather-like'
  | 'nylon';

export interface FabricMaterialConfig {
  preset: FabricPresetType;
  roughness: number;
  metalness: number;
  bumpScale: number;
  textureRepeat: [number, number];
  sheen?: number;
  sheenRoughness?: number;
}

const FABRIC_CONFIGS: Record<FabricPresetType, FabricMaterialConfig> = {
  cotton: {
    preset: 'cotton',
    roughness: 0.88,
    metalness: 0.02,
    bumpScale: 0.015,
    textureRepeat: [12, 12],
  },
  denim: {
    preset: 'denim',
    roughness: 0.78,
    metalness: 0.04,
    bumpScale: 0.028,
    textureRepeat: [16, 16],
  },
  fleece: {
    preset: 'fleece',
    roughness: 0.94,
    metalness: 0.01,
    bumpScale: 0.035,
    textureRepeat: [10, 10],
  },
  wool: {
    preset: 'wool',
    roughness: 0.85,
    metalness: 0.02,
    bumpScale: 0.04,
    textureRepeat: [14, 14],
  },
  'leather-like': {
    preset: 'leather-like',
    roughness: 0.38,
    metalness: 0.12,
    bumpScale: 0.02,
    textureRepeat: [8, 8],
  },
  nylon: {
    preset: 'nylon',
    roughness: 0.45,
    metalness: 0.18,
    bumpScale: 0.012,
    textureRepeat: [18, 18],
  },
};

// Texture cache to prevent redundant procedural generation
const textureCache = new Map<FabricPresetType, THREE.CanvasTexture>();

/**
 * Procedurally generates micro-weave bump and roughness maps
 * on HTML5 Canvas without external network dependencies.
 */
function generateFabricBumpTexture(preset: FabricPresetType): THREE.CanvasTexture {
  if (textureCache.has(preset)) {
    return textureCache.get(preset)!;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  if (!ctx) {
    const fallback = new THREE.CanvasTexture(canvas);
    textureCache.set(preset, fallback);
    return fallback;
  }

  // Base neutral height
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 256);

  switch (preset) {
    case 'cotton': {
      // Fine perpendicular plain weave
      ctx.strokeStyle = '#999999';
      ctx.lineWidth = 1.5;
      for (let x = 0; x < 256; x += 4) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }
      ctx.strokeStyle = '#666666';
      for (let y = 0; y < 256; y += 4) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
      break;
    }

    case 'denim': {
      // 45-degree diagonal twill weave with visible warp yarns
      ctx.strokeStyle = '#A5A5A5';
      ctx.lineWidth = 2;
      for (let i = -256; i < 512; i += 6) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i + 256, 256);
        ctx.stroke();
      }
      // Horizontal weft cross-hatch
      ctx.strokeStyle = '#555555';
      ctx.lineWidth = 1;
      for (let y = 0; y < 256; y += 6) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
      break;
    }

    case 'wool': {
      // Heavy herringbone / ribbed knitting pattern
      ctx.strokeStyle = '#B0B0B0';
      ctx.lineWidth = 2.5;
      for (let x = 0; x < 256; x += 8) {
        ctx.beginPath();
        for (let y = 0; y < 256; y += 8) {
          const offset = (Math.floor(y / 8) % 2 === 0) ? 3 : -3;
          ctx.lineTo(x + offset, y);
        }
        ctx.stroke();
      }
      // Organic fiber stipple
      for (let i = 0; i < 600; i++) {
        const rx = Math.random() * 256;
        const ry = Math.random() * 256;
        const shade = Math.floor(100 + Math.random() * 80);
        ctx.fillStyle = `rgb(${shade},${shade},${shade})`;
        ctx.fillRect(rx, ry, 1.5, 1.5);
      }
      break;
    }

    case 'fleece': {
      // Organic cloud noise / dense fibrous loft
      for (let i = 0; i < 1600; i++) {
        const rx = Math.random() * 256;
        const ry = Math.random() * 256;
        const rad = 1 + Math.random() * 3;
        const shade = Math.floor(110 + Math.random() * 60);
        ctx.fillStyle = `rgba(${shade},${shade},${shade}, 0.6)`;
        ctx.beginPath();
        ctx.arc(rx, ry, rad, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'leather-like': {
      // Natural cellular pebble grain
      for (let i = 0; i < 450; i++) {
        const rx = Math.random() * 256;
        const ry = Math.random() * 256;
        const size = 3 + Math.random() * 5;
        ctx.strokeStyle = '#5A5A5A';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx, ry, size, size);
        ctx.fillStyle = '#909090';
        ctx.fillRect(rx + 1, ry + 1, size - 2, size - 2);
      }
      break;
    }

    case 'nylon': {
      // Technical ripstop grid
      ctx.strokeStyle = '#B8B8B8';
      ctx.lineWidth = 2;
      for (let x = 0; x < 256; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, 256);
        ctx.stroke();
      }
      for (let y = 0; y < 256; y += 16) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(256, y);
        ctx.stroke();
      }
      break;
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  const repeat = FABRIC_CONFIGS[preset].textureRepeat;
  texture.repeat.set(repeat[0], repeat[1]);
  texture.colorSpace = THREE.NoColorSpace; // Bump map uses linear values

  textureCache.set(preset, texture);
  return texture;
}

export class GarmentMaterialManager {
  /**
   * Creates a realistic PBR fabric material based on preset and brand color
   */
  public static createFabricMaterial(
    preset: FabricPresetType,
    color: THREE.ColorRepresentation,
    options: {
      isDoubleSided?: boolean;
      wireframe?: boolean;
      opacity?: number;
    } = {}
  ): THREE.MeshStandardMaterial {
    const config = FABRIC_CONFIGS[preset];
    const bumpMap = generateFabricBumpTexture(preset);

    const material = new THREE.MeshStandardMaterial({
      color: new THREE.Color(color),
      roughness: config.roughness,
      metalness: config.metalness,
      bumpMap: bumpMap,
      bumpScale: config.bumpScale,
      side: options.isDoubleSided ? THREE.DoubleSide : THREE.FrontSide,
      wireframe: options.wireframe ?? false,
      transparent: options.opacity !== undefined && options.opacity < 1.0,
      opacity: options.opacity ?? 1.0,
    });

    material.userData = {
      fabricPreset: preset,
      baseColorHex: new THREE.Color(color).getHexString(),
    };

    return material;
  }

  /**
   * Updates an existing garment material's color smoothly in real-time
   */
  public static updateMaterialColor(material: THREE.Material, colorHex: string): void {
    if (material instanceof THREE.MeshStandardMaterial) {
      material.color.set(colorHex);
      material.userData.baseColorHex = colorHex;
      material.needsUpdate = true;
    } else if (Array.isArray(material)) {
      material.forEach((m) => {
        if (m instanceof THREE.MeshStandardMaterial) {
          m.color.set(colorHex);
          m.userData.baseColorHex = colorHex;
          m.needsUpdate = true;
        }
      });
    }
  }

  /**
   * Returns preset specification data
   */
  public static getConfig(preset: FabricPresetType): FabricMaterialConfig {
    return FABRIC_CONFIGS[preset];
  }

  /**
   * Cleanly disposes cached textures
   */
  public static disposeCache(): void {
    textureCache.forEach((tex) => tex.dispose());
    textureCache.clear();
  }
}
