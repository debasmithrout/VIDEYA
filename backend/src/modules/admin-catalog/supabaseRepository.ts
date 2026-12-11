import crypto from 'node:crypto';
import type { AppEnv } from '../../config/env.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import type {
  AdminCatalogRepositoryPort,
  AdminProductListFilter,
  MediaStorageProviderPort,
} from './ports.js';
import type {
  AdminCategoryRecord,
  AdminProductImageRecord,
  AdminProductRecord,
  AdminProductVariantRecord,
  CreateAdminProductInput,
  MediaUploadSignatureInput,
  MediaUploadSignatureResult,
  UpdateAdminProductInput,
} from './types.js';
import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin catalog integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

/**
 * Signed upload parameter provider backed by `CLOUDINARY_*` server credentials.
 */
export function createEnvCloudinarySignatureProvider(env: AppEnv): MediaStorageProviderPort {
  return {
    isConfigured: () => env.cloudinary.configured,
    createUploadSignature: async (
      input: MediaUploadSignatureInput
    ): Promise<MediaUploadSignatureResult> => {
      if (
        !env.cloudinary.cloudName ||
        !env.cloudinary.apiKey ||
        !env.cloudinary.apiSecret
      ) {
        throw new ServiceUnavailableError(
          'Media storage provider (integrations/cloudinary) is not configured yet.',
          'MEDIA_STORAGE_UNCONFIGURED'
        );
      }

      const timestamp = Math.floor(Date.now() / 1000);
      const folder = `videya/${input.folder}`;
      const suffix = crypto.randomBytes(6).toString('hex');
      const publicId = input.publicIdPrefix
        ? `${input.publicIdPrefix.replace(/[^a-zA-Z0-9_-]/g, '-')}-${suffix}`
        : `${input.folder}-${suffix}`;

      const paramsToSign = `folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${env.cloudinary.apiSecret}`;
      const signature = crypto.createHash('sha1').update(paramsToSign).digest('hex');

      return {
        provider: 'cloudinary',
        cloudName: env.cloudinary.cloudName,
        apiKey: env.cloudinary.apiKey,
        timestamp,
        folder,
        publicId,
        resourceType: input.resourceType,
        signature,
        uploadUrl: `https://api.cloudinary.com/v1_1/${env.cloudinary.cloudName}/${input.resourceType}/upload`,
      };
    },
  };
}

/**
 * Production Supabase Admin catalog repository adapter.
 * Fails cleanly when schema/RPC tables are absent so test helpers never leak into runtime.
 */
export class SupabaseAdminCatalogRepository implements AdminCatalogRepositoryPort {
  constructor(private readonly client: SupabaseClient | null) {}

  isConfigured(): boolean {
    return this.client !== null;
  }

  private getClient(): SupabaseClient {
    if (!this.client) throw dbUnavailable();
    return this.client;
  }

  async listCategories(): Promise<AdminCategoryRecord[]> {
    const db = this.getClient();
    const { data, error } = await db
      .from('categories')
      .select('id, slug, name, description, image_url, sort_order, active, created_at, updated_at')
      .order('sort_order', { ascending: true });
    if (error) throw dbUnavailable();
    return (data ?? []).map((row) => ({
      id: String(row.id),
      slug: row.slug as GarmentCategory,
      name: String(row.name),
      description: String(row.description ?? ''),
      imageUrl: row.image_url ? String(row.image_url) : null,
      sortOrder: Number(row.sort_order ?? 0),
      active: Boolean(row.active ?? true),
      createdAt: String(row.created_at),
      updatedAt: String(row.updated_at),
    }));
  }

  async findCategoryBySlug(slug: GarmentCategory): Promise<AdminCategoryRecord | null> {
    const list = await this.listCategories();
    return list.find((item) => item.slug === slug) ?? null;
  }

  async findCategoryById(id: string): Promise<AdminCategoryRecord | null> {
    const list = await this.listCategories();
    return list.find((item) => item.id === id) ?? null;
  }

  async createCategory(input: {
    slug: GarmentCategory;
    name: string;
    description: string;
    imageUrl?: string | null;
    sortOrder?: number;
    active?: boolean;
  }): Promise<AdminCategoryRecord> {
    const db = this.getClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('categories')
      .insert({
        slug: input.slug,
        name: input.name,
        description: input.description,
        image_url: input.imageUrl ?? null,
        sort_order: input.sortOrder ?? 0,
        active: input.active ?? true,
        created_at: now,
        updated_at: now,
      })
      .select()
      .single();
    if (error || !data) throw dbUnavailable();
    return {
      id: String(data.id),
      slug: data.slug as GarmentCategory,
      name: String(data.name),
      description: String(data.description ?? ''),
      imageUrl: data.image_url ? String(data.image_url) : null,
      sortOrder: Number(data.sort_order ?? 0),
      active: Boolean(data.active ?? true),
      createdAt: String(data.created_at),
      updatedAt: String(data.updated_at),
    };
  }

  async updateCategory(
    id: string,
    patch: Partial<{
      name: string;
      description: string;
      imageUrl: string | null;
      sortOrder: number;
      active: boolean;
    }>
  ): Promise<AdminCategoryRecord | null> {
    const db = this.getClient();
    const updateBody: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (patch.name !== undefined) updateBody.name = patch.name;
    if (patch.description !== undefined) updateBody.description = patch.description;
    if (patch.imageUrl !== undefined) updateBody.image_url = patch.imageUrl;
    if (patch.sortOrder !== undefined) updateBody.sort_order = patch.sortOrder;
    if (patch.active !== undefined) updateBody.active = patch.active;

    const { data, error } = await db
      .from('categories')
      .update(updateBody)
      .eq('id', id)
      .select()
      .maybeSingle();
    if (error) throw dbUnavailable();
    if (!data) return null;
    return {
      id: String(data.id),
      slug: data.slug as GarmentCategory,
      name: String(data.name),
      description: String(data.description ?? ''),
      imageUrl: data.image_url ? String(data.image_url) : null,
      sortOrder: Number(data.sort_order ?? 0),
      active: Boolean(data.active ?? true),
      createdAt: String(data.created_at),
      updatedAt: String(data.updated_at),
    };
  }

  async countProductsByCategory(slug: GarmentCategory): Promise<number> {
    const db = this.getClient();
    const { count, error } = await db
      .from('products')
      .select('id', { count: 'exact', head: true })
      .eq('category', slug);
    if (error) throw dbUnavailable();
    return count ?? 0;
  }

  async deleteCategory(id: string): Promise<boolean> {
    const db = this.getClient();
    const { error } = await db.from('categories').delete().eq('id', id);
    if (error) throw dbUnavailable();
    return true;
  }

  async listProducts(_filter: AdminProductListFilter): Promise<{
    items: AdminProductRecord[];
    total: number;
  }> {
    throw dbUnavailable();
  }

  async findProductById(_id: string): Promise<AdminProductRecord | null> {
    throw dbUnavailable();
  }

  async findProductBySlug(_slug: string): Promise<AdminProductRecord | null> {
    throw dbUnavailable();
  }

  async findProductBySkuPrefix(_skuPrefix: string): Promise<AdminProductRecord | null> {
    throw dbUnavailable();
  }

  async createProduct(_input: CreateAdminProductInput): Promise<AdminProductRecord> {
    throw dbUnavailable();
  }

  async updateProduct(
    _id: string,
    _patch: UpdateAdminProductInput & { status?: ProductStatus }
  ): Promise<AdminProductRecord | null> {
    throw dbUnavailable();
  }

  async listVariantsByProductId(_productId: string): Promise<AdminProductVariantRecord[]> {
    throw dbUnavailable();
  }

  async findVariantById(_variantId: string): Promise<AdminProductVariantRecord | null> {
    throw dbUnavailable();
  }

  async findVariantBySku(_sku: string): Promise<AdminProductVariantRecord | null> {
    throw dbUnavailable();
  }

  async createVariant(_input: {
    productId: string;
    sku: string;
    size: GarmentSize;
    colorName: string;
    colorHex: string;
    stockQty: number;
    lowStockThreshold: number;
    priceOverrideInr: number | null;
    active: boolean;
  }): Promise<AdminProductVariantRecord> {
    throw dbUnavailable();
  }

  async updateVariant(
    _variantId: string,
    _patch: Partial<{
      sku: string;
      size: GarmentSize;
      colorName: string;
      colorHex: string;
      lowStockThreshold: number;
      priceOverrideInr: number | null;
      active: boolean;
    }>
  ): Promise<AdminProductVariantRecord | null> {
    throw dbUnavailable();
  }

  async listImagesByProductId(_productId: string): Promise<AdminProductImageRecord[]> {
    throw dbUnavailable();
  }

  async addImage(_input: {
    productId: string;
    publicId: string;
    url: string;
    alt: string;
    isPrimary: boolean;
    sortOrder: number;
    variantType: 'front' | 'back' | 'detail' | 'gallery';
  }): Promise<AdminProductImageRecord> {
    throw dbUnavailable();
  }

  async reorderImages(
    _productId: string,
    _orderedImageIds: string[]
  ): Promise<AdminProductImageRecord[]> {
    throw dbUnavailable();
  }

  async setPrimaryImage(
    _productId: string,
    _imageId: string
  ): Promise<AdminProductImageRecord[]> {
    throw dbUnavailable();
  }

  async removeImage(_productId: string, _imageId: string): Promise<boolean> {
    throw dbUnavailable();
  }
}
