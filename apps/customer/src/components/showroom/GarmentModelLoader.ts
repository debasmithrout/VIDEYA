import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { GarmentGeometryFactory } from './GarmentGeometryFactory';
import { getGarmentAssetMeta, type Garment3DAssetMeta } from './GarmentAssetRegistry';

export interface GarmentLoadResult {
  group: THREE.Group;
  isProcedural: boolean;
  sourceUrl: string | null;
  meta: Garment3DAssetMeta;
  error?: string;
}

export interface GarmentLoadCallbacks {
  onProgress?: (percent: number) => void;
  onError?: (error: Error) => void;
}

const DEFAULT_GLTF_TIMEOUT_MS = 15000;

export class GarmentModelLoader {
  private static gltfLoader: GLTFLoader = new GLTFLoader();
  private static modelCache = new Map<string, THREE.Group>();

  /**
   * Loads a garment 3D model (GLB, GLTF, or procedural fallback) with timeout safety
   */
  public static async loadGarmentModel(
    productId: string,
    options: {
      colorHex?: string;
      category?: string;
      title?: string;
      timeoutMs?: number;
      callbacks?: GarmentLoadCallbacks;
    } = {}
  ): Promise<GarmentLoadResult> {
    const meta = getGarmentAssetMeta(productId, options.category, options.title);
    const timeoutMs = options.timeoutMs ?? DEFAULT_GLTF_TIMEOUT_MS;

    // If an authentic GLB/GLTF URL is available, attempt to load it
    if (meta.modelUrl && meta.status === 'available') {
      try {
        if (this.modelCache.has(meta.modelUrl)) {
          const cached = this.modelCache.get(meta.modelUrl)!.clone(true);
          options.callbacks?.onProgress?.(100);
          return {
            group: cached,
            isProcedural: false,
            sourceUrl: meta.modelUrl,
            meta,
          };
        }

        const gltf = await new Promise<any>((resolve, reject) => {
          const timer = window.setTimeout(() => {
            reject(new Error(`GLTF load timed out after ${timeoutMs}ms: ${meta.modelUrl}`));
          }, timeoutMs);

          this.gltfLoader.load(
            meta.modelUrl!,
            (loadedGltf) => {
              window.clearTimeout(timer);
              resolve(loadedGltf);
            },
            (xhr) => {
              if (xhr.total > 0) {
                const percent = Math.min(99, Math.round((xhr.loaded / xhr.total) * 100));
                options.callbacks?.onProgress?.(percent);
              }
            },
            (err) => {
              window.clearTimeout(timer);
              reject(err);
            }
          );
        });

        const rootGroup = gltf.scene as THREE.Group;
        this.normalizeModel(rootGroup, meta.scaleFactor);

        // Cache for subsequent visits
        this.modelCache.set(meta.modelUrl, rootGroup.clone(true));

        options.callbacks?.onProgress?.(100);
        return {
          group: rootGroup,
          isProcedural: false,
          sourceUrl: meta.modelUrl,
          meta,
        };
      } catch (err: any) {
        const errorObj = err instanceof Error ? err : new Error(String(err));
        console.warn(
          `[GarmentModelLoader] Failed to load GLTF from ${meta.modelUrl}. Engaging procedural fallback.`,
          errorObj
        );
        options.callbacks?.onError?.(errorObj);
      }
    }

    // Realistic procedural fashion fallback
    options.callbacks?.onProgress?.(50);
    const proceduralGroup = GarmentGeometryFactory.createGarment(meta.garmentType, {
      color: options.colorHex ? new THREE.Color(options.colorHex) : undefined,
      presetOverride: meta.fabricPreset,
    });

    options.callbacks?.onProgress?.(100);
    return {
      group: proceduralGroup,
      isProcedural: true,
      sourceUrl: null,
      meta,
    };
  }

  /**
   * Normalizes model scale and centers geometry at origin
   */
  private static normalizeModel(group: THREE.Group, userScale = 1.0): void {
    const box = new THREE.Box3().setFromObject(group);
    const size = new THREE.Vector3();
    box.getSize(size);
    const center = new THREE.Vector3();
    box.getCenter(center);

    // Center geometry
    group.position.sub(center);

    // Normalize so height is approximately 1.1m (standard human torso on hanger)
    const maxDim = Math.max(size.x, size.y, size.z);
    if (maxDim > 0) {
      const scale = (1.1 / maxDim) * userScale;
      group.scale.set(scale, scale, scale);
    }

    // Configure shadows
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
      }
    });
  }

  /**
   * Deep disposal of 3D groups, geometries, and textures
   */
  public static disposeGroup(group: THREE.Group): void {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        if (obj.geometry) {
          obj.geometry.dispose();
        }
        if (Array.isArray(obj.material)) {
          obj.material.forEach((m) => {
            if ('map' in m && m.map) m.map.dispose();
            // Do not dispose shared cached bumpMap textures owned by GarmentMaterialManager.textureCache
            m.dispose();
          });
        } else if (obj.material) {
          if ('map' in obj.material && obj.material.map) obj.material.map.dispose();
          // Do not dispose shared cached bumpMap textures owned by GarmentMaterialManager.textureCache
          obj.material.dispose();
        }
      }
    });
  }
}
