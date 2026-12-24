import crypto from 'node:crypto';
import type { AppEnv } from '../../config/env.js';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ConflictError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import type {
  AdminCatalogRepositoryPort,
  AdminProductListFilter,
  MediaStorageProviderPort,
} from './ports.js';
import type {
  AdminCategoryRecord,
  AdminProductImageRecord,
  AdminProductMediaDto,
  AdminProductRecord,
  AdminProductSpecsDto,
  AdminProductVariantRecord,
  CreateAdminProductInput,
  MediaUploadSignatureInput,
  MediaUploadSignatureResult,
  UpdateAdminProductInput,
} from './types.js';
import type { GarmentCategory, GarmentSize, ProductStatus } from '../catalog/types.js';

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function isUniqueViolation(error: { code?: string; message?: string } | null | undefined): boolean {
  return Boolean(error && (error.code === '23505' || /duplicate key|unique constraint/i.test(error.message ?? '')));
}

function defaultMedia(media?: Partial<AdminProductMediaDto>): AdminProductMediaDto {
  return {
    frontImage: media?.frontImage ?? '',
    backImage: media?.backImage ?? '',
    gallery: Array.isArray(media?.gallery) ? [...media.gallery] : [],
    ...(media?.videoUrl ? { videoUrl: media.videoUrl } : {}),
    ...(media?.model3DUrl ? { model3DUrl: media.model3DUrl } : {}),
  };
}

function defaultSpecs(specs?: Partial<AdminProductSpecsDto>): AdminProductSpecsDto {
  return {
    fabric: specs?.fabric ?? '',
    gsm: specs?.gsm ?? '',
    fit: specs?.fit ?? '',
    color: specs?.color ?? '',
    material: specs?.material ?? '',
    careInstructions: specs?.careInstructions ?? '',
  };
}

function mapVariantRow(row: Record<string, unknown>): AdminProductVariantRecord {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    sku: String(row.sku),
    size: row.size as GarmentSize,
    colorName: String(row.color_name),
    colorHex: String(row.color_hex),
    stockQty: Number(row.stock_qty ?? 0),
    lowStockThreshold: Number(row.low_stock_threshold ?? 5),
    priceOverrideInr:
      row.price_override_inr === null || row.price_override_inr === undefined
        ? null
        : Number(row.price_override_inr),
    active: Boolean(row.active ?? true),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapImageRow(row: Record<string, unknown>): AdminProductImageRecord {
  return {
    id: String(row.id),
    productId: String(row.product_id),
    publicId: String(row.public_id),
    url: String(row.url ?? ''),
    alt: String(row.alt ?? ''),
    isPrimary: Boolean(row.is_primary ?? false),
    sortOrder: Number(row.sort_order ?? 0),
    variantType: (row.variant_type ?? row.variant ?? 'gallery') as
      | 'front'
      | 'back'
      | 'detail'
      | 'gallery',
    createdAt: String(row.created_at),
  };
}

function mapProductRow(
  row: Record<string, unknown>,
  variants: AdminProductVariantRecord[],
  images: AdminProductImageRecord[]
): AdminProductRecord {
  const rawMedia = (row.media ?? undefined) as Partial<AdminProductMediaDto> | undefined;
  const rawSpecs = (row.specs ?? undefined) as Partial<AdminProductSpecsDto> | undefined;
  const collectionTags = Array.isArray(row.collection_tags) ? (row.collection_tags as string[]) : [];
  const specs = defaultSpecs({
    ...rawSpecs,
    fabric: rawSpecs?.fabric ?? (typeof row.fabric_spec === 'string' ? row.fabric_spec : ''),
  });

  return {
    id: String(row.id),
    slug: String(row.slug),
    skuPrefix: String(row.sku_prefix),
    name: String(row.title ?? ''),
    description: String(row.subtitle ?? ''),
    brand: String(row.brand ?? 'VIDEYA'),
    category: row.category as GarmentCategory,
    collection: String(row.collection ?? collectionTags[0] ?? ''),
    regularPriceInr: Number(row.price_inr ?? 0),
    salePriceInr:
      row.compare_at_price_inr === null || row.compare_at_price_inr === undefined
        ? null
        : Number(row.compare_at_price_inr),
    costPriceInr:
      row.cost_price_inr === null || row.cost_price_inr === undefined
        ? null
        : Number(row.cost_price_inr),
    status: row.status as ProductStatus,
    preOrderEnabled: Boolean(row.pre_order_enabled ?? false),
    media: defaultMedia(rawMedia),
    specs,
    variants,
    images,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

const ADMIN_PRODUCT_SELECT_COLUMNS =
  'id, slug, sku_prefix, title, subtitle, fabric_spec, brand, category, collection, collection_tags, price_inr, compare_at_price_inr, cost_price_inr, status, pre_order_enabled, media, specs, created_at, updated_at';

const ADMIN_VARIANT_SELECT_COLUMNS =
  'id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, price_override_inr, active, created_at, updated_at';

const ADMIN_IMAGE_SELECT_COLUMNS =
  'id, product_id, public_id, url, alt, is_primary, sort_order, variant_type, created_at';

function dbUnavailable(): ServiceUnavailableError {
  return new ServiceUnavailableError(
    'Supabase Admin catalog integration is not configured yet.',
    'DATABASE_SERVICE_UNCONFIGURED'
  );
}

/**
 * Signed upload parameter provider backed by `CLOUDINARY_*` server credentials.
 */
export function createEnvCloudinarySignatureProvider(
  env: AppEnv
): MediaStorageProviderPort & { getCloudName?: () => string | undefined } {
  return {
    isConfigured: () => env.cloudinary.configured,
    getCloudName: () => env.cloudinary.cloudName,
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
  constructor(private readonly client: SupabaseClient | null) { }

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

  private async hydrateProducts(
    db: SupabaseClient,
    productRows: Array<Record<string, unknown>>
  ): Promise<AdminProductRecord[]> {
    if (productRows.length === 0) return [];
    const productIds = productRows.map((row) => String(row.id));

    const [{ data: variantRows, error: variantError }, { data: imageRows, error: imageError }] =
      await Promise.all([
        db
          .from('product_variants')
          .select(ADMIN_VARIANT_SELECT_COLUMNS)
          .in('product_id', productIds)
          .order('created_at', { ascending: true }),
        db
          .from('product_images')
          .select(ADMIN_IMAGE_SELECT_COLUMNS)
          .in('product_id', productIds)
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      ]);

    if (variantError) throw new InternalServerError('Failed to load product variants.');
    if (imageError) throw new InternalServerError('Failed to load product images.');

    const variantsByProduct = new Map<string, AdminProductVariantRecord[]>();
    for (const row of (variantRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapVariantRow(row);
      const list = variantsByProduct.get(mapped.productId) ?? [];
      list.push(mapped);
      variantsByProduct.set(mapped.productId, list);
    }

    const imagesByProduct = new Map<string, AdminProductImageRecord[]>();
    for (const row of (imageRows ?? []) as Array<Record<string, unknown>>) {
      const mapped = mapImageRow(row);
      const list = imagesByProduct.get(mapped.productId) ?? [];
      list.push(mapped);
      imagesByProduct.set(mapped.productId, list);
    }

    return productRows.map((row) => {
      const id = String(row.id);
      return mapProductRow(
        row,
        variantsByProduct.get(id) ?? [],
        imagesByProduct.get(id) ?? []
      );
    });
  }

  async listProducts(filter: AdminProductListFilter): Promise<{
    items: AdminProductRecord[];
    total: number;
  }> {
    const db = this.getClient();
    let lowStockProductIds: string[] | null = null;

    if (filter.lowStockOnly) {
      const { data: variantRows, error: variantErr } = await db
        .from('product_variants')
        .select('product_id, stock_qty, low_stock_threshold');
      if (variantErr) throw new InternalServerError('Failed to query low-stock variants.');
      const matched = new Set<string>();
      for (const row of (variantRows ?? []) as Array<Record<string, unknown>>) {
        if (Number(row.stock_qty ?? 0) <= Number(row.low_stock_threshold ?? 5)) {
          matched.add(String(row.product_id));
        }
      }
      lowStockProductIds = Array.from(matched);
      if (lowStockProductIds.length === 0) {
        return { items: [], total: 0 };
      }
    }

    let query = db
      .from('products')
      .select(ADMIN_PRODUCT_SELECT_COLUMNS, { count: 'exact' });

    if (filter.category) {
      query = query.eq('category', filter.category);
    }
    if (filter.status) {
      query = query.eq('status', filter.status);
    }
    if (lowStockProductIds !== null) {
      query = query.in('id', lowStockProductIds);
    }
    if (filter.search?.trim()) {
      const safe = filter.search.trim().replace(/[(),%]/g, ' ').trim();
      if (safe.length > 0) {
        query = query.or(`title.ilike.%${safe}%,slug.ilike.%${safe}%,sku_prefix.ilike.%${safe}%`);
      }
    }

    switch (filter.sort) {
      case 'name_asc':
        query = query.order('title', { ascending: true });
        break;
      case 'price_asc':
        query = query.order('price_inr', { ascending: true });
        break;
      case 'price_desc':
        query = query.order('price_inr', { ascending: false });
        break;
      default:
        query = query.order('updated_at', { ascending: false });
        break;
    }

    const from = (filter.page - 1) * filter.limit;
    const to = from + filter.limit - 1;
    const { data, count, error } = await query.range(from, to);

    if (error) {
      throw new InternalServerError('Failed to query admin products.');
    }

    const items = await this.hydrateProducts(
      db,
      (data ?? []) as Array<Record<string, unknown>>
    );
    return { items, total: count ?? items.length };
  }

  async findProductById(id: string): Promise<AdminProductRecord | null> {
    const db = this.getClient();
    const { data, error } = await db
      .from('products')
      .select(ADMIN_PRODUCT_SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to look up product by ID.');
    if (!data) return null;
    const [hydrated] = await this.hydrateProducts(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async findProductBySlug(slug: string): Promise<AdminProductRecord | null> {
    const db = this.getClient();
    const { data, error } = await db
      .from('products')
      .select(ADMIN_PRODUCT_SELECT_COLUMNS)
      .eq('slug', slug)
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to look up product by slug.');
    if (!data) return null;
    const [hydrated] = await this.hydrateProducts(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async findProductBySkuPrefix(skuPrefix: string): Promise<AdminProductRecord | null> {
    const db = this.getClient();
    const { data, error } = await db
      .from('products')
      .select(ADMIN_PRODUCT_SELECT_COLUMNS)
      .eq('sku_prefix', skuPrefix)
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to look up product by SKU prefix.');
    if (!data) return null;
    const [hydrated] = await this.hydrateProducts(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async createProduct(input: CreateAdminProductInput): Promise<AdminProductRecord> {
    const db = this.getClient();
    const now = new Date().toISOString();
    const productId = crypto.randomUUID();
    const slug = slugify(input.slug ?? `${input.name}-${input.skuPrefix}`);
    const collection = input.collection?.trim() ?? '';
    const media = defaultMedia(input.media);
    const specs = defaultSpecs(input.specs);

    const productPayload = {
      id: productId,
      slug,
      sku_prefix: input.skuPrefix.trim().toUpperCase(),
      title: input.name.trim(),
      subtitle: input.description.trim(),
      fabric_spec: specs.fabric,
      brand: input.brand?.trim() || 'VIDEYA',
      category: input.category,
      collection,
      collection_tags: collection ? [collection] : [],
      price_inr: input.regularPriceInr,
      compare_at_price_inr: input.salePriceInr ?? null,
      cost_price_inr: input.costPriceInr ?? null,
      status: input.status ?? 'draft',
      pre_order_enabled: input.preOrderEnabled ?? false,
      media,
      specs,
      created_at: now,
      updated_at: now,
    };

    const variantPayloads = input.variants.map((variant) => ({
      id: crypto.randomUUID(),
      product_id: productId,
      sku: variant.sku.trim().toUpperCase(),
      size: variant.size,
      color_name: variant.colorName.trim(),
      color_hex: variant.colorHex.trim(),
      stock_qty: variant.initialStockQty ?? 0,
      low_stock_threshold: variant.lowStockThreshold ?? 5,
      price_override_inr: variant.priceOverrideInr ?? null,
      active: variant.active ?? true,
      created_at: now,
      updated_at: now,
    }));

    if (typeof (db as { rpc?: unknown }).rpc === 'function') {
      const { data: rpcProduct, error: rpcError } = await db.rpc(
        'admin_create_product_with_media_atomic',
        {
          p_product: productPayload,
          p_variants: variantPayloads,
        }
      );
      if (rpcError || !rpcProduct) {
        if (isUniqueViolation(rpcError)) {
          throw new ConflictError(
            'A product with the same slug, SKU prefix, or variant SKU already exists.',
            'DUPLICATE_PRODUCT'
          );
        }
        throw new InternalServerError('Failed to create product atomically.');
      }
      const [hydratedRpc] = await this.hydrateProducts(db, [
        rpcProduct as Record<string, unknown>,
      ]);
      if (!hydratedRpc) {
        throw new InternalServerError('Failed to hydrate newly created product.');
      }
      return hydratedRpc;
    }

    const { data: createdProduct, error: productError } = await db
      .from('products')
      .insert(productPayload)
      .select(ADMIN_PRODUCT_SELECT_COLUMNS)
      .single();

    if (productError) {
      if (isUniqueViolation(productError)) {
        throw new ConflictError(
          'A product with the same slug or SKU prefix already exists.',
          'DUPLICATE_PRODUCT'
        );
      }
      throw new InternalServerError('Failed to create product.');
    }

    if (variantPayloads.length > 0) {
      const { error: variantError } = await db.from('product_variants').insert(variantPayloads);
      if (variantError) {
        await db
          .from('products')
          .delete()
          .eq('id', String((createdProduct as Record<string, unknown>).id));
        if (isUniqueViolation(variantError)) {
          throw new ConflictError('A variant with the same SKU already exists.', 'DUPLICATE_SKU');
        }
        throw new InternalServerError('Failed to create product variants.');
      }
    }

    await this.syncImagesFromProductMedia(
      db,
      String((createdProduct as Record<string, unknown>).id),
      input.name.trim(),
      media
    );

    const [hydrated] = await this.hydrateProducts(db, [
      createdProduct as Record<string, unknown>,
    ]);
    if (!hydrated) {
      throw new InternalServerError('Failed to hydrate newly created product.');
    }
    return hydrated;
  }

  async updateProduct(
    id: string,
    patch: UpdateAdminProductInput & { status?: ProductStatus }
  ): Promise<AdminProductRecord | null> {
    const db = this.getClient();
    const existing = await this.findProductById(id);
    if (!existing) return null;

    const mergedMedia = patch.media ? defaultMedia({ ...existing.media, ...patch.media }) : undefined;
    const mergedSpecs = patch.specs ? defaultSpecs({ ...existing.specs, ...patch.specs }) : undefined;

    const updateBody: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.slug !== undefined) updateBody.slug = slugify(patch.slug);
    if (patch.skuPrefix !== undefined) updateBody.sku_prefix = patch.skuPrefix.trim().toUpperCase();
    if (patch.name !== undefined) updateBody.title = patch.name.trim();
    if (patch.description !== undefined) updateBody.subtitle = patch.description.trim();
    if (patch.brand !== undefined) updateBody.brand = patch.brand.trim();
    if (patch.category !== undefined) updateBody.category = patch.category;
    if (patch.collection !== undefined) {
      const collection = patch.collection.trim();
      updateBody.collection = collection;
      updateBody.collection_tags = collection ? [collection] : [];
    }
    if (patch.regularPriceInr !== undefined) updateBody.price_inr = patch.regularPriceInr;
    if (patch.salePriceInr !== undefined) updateBody.compare_at_price_inr = patch.salePriceInr;
    if (patch.costPriceInr !== undefined) updateBody.cost_price_inr = patch.costPriceInr;
    if (patch.status !== undefined) updateBody.status = patch.status;
    if (patch.preOrderEnabled !== undefined) updateBody.pre_order_enabled = patch.preOrderEnabled;
    if (mergedMedia !== undefined) updateBody.media = mergedMedia;
    if (mergedSpecs !== undefined) {
      updateBody.specs = mergedSpecs;
      updateBody.fabric_spec = mergedSpecs.fabric;
    }

    if (typeof (db as { rpc?: unknown }).rpc === 'function') {
      const effectiveTitle = patch.name !== undefined ? patch.name.trim() : existing.name;
      const { data: rpcUpdated, error: rpcErr } = await db.rpc(
        'admin_update_product_with_media_atomic',
        {
          p_product_id: id,
          p_updates: updateBody,
          p_sync_media: mergedMedia !== undefined,
          p_title: effectiveTitle,
          p_media: mergedMedia ?? null,
        }
      );
      if (rpcErr) {
        if (isUniqueViolation(rpcErr)) {
          throw new ConflictError(
            'A product with the same slug or SKU prefix already exists.',
            'DUPLICATE_PRODUCT'
          );
        }
        throw new InternalServerError('Failed to update product atomically.');
      }
      if (!rpcUpdated) return null;
      const [hydratedRpc] = await this.hydrateProducts(db, [
        rpcUpdated as Record<string, unknown>,
      ]);
      return hydratedRpc ?? null;
    }

    const { data, error } = await db
      .from('products')
      .update(updateBody)
      .eq('id', id)
      .select(ADMIN_PRODUCT_SELECT_COLUMNS)
      .maybeSingle();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(
          'A product with the same slug or SKU prefix already exists.',
          'DUPLICATE_PRODUCT'
        );
      }
      throw new InternalServerError('Failed to update product.');
    }
    if (!data) return null;
    if (mergedMedia !== undefined) {
      const effectiveTitle =
        patch.name !== undefined ? patch.name.trim() : existing.name;
      await this.syncImagesFromProductMedia(db, id, effectiveTitle, mergedMedia);
    }
    const [hydrated] = await this.hydrateProducts(db, [data as Record<string, unknown>]);
    return hydrated ?? null;
  }

  async listVariantsByProductId(productId: string): Promise<AdminProductVariantRecord[]> {
    const db = this.getClient();
    const { data, error } = await db
      .from('product_variants')
      .select(ADMIN_VARIANT_SELECT_COLUMNS)
      .eq('product_id', productId)
      .order('created_at', { ascending: true });
    if (error) throw new InternalServerError('Failed to list product variants.');
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapVariantRow);
  }

  async findVariantById(variantId: string): Promise<AdminProductVariantRecord | null> {
    const db = this.getClient();
    const { data, error } = await db
      .from('product_variants')
      .select(ADMIN_VARIANT_SELECT_COLUMNS)
      .eq('id', variantId)
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to look up product variant.');
    return data ? mapVariantRow(data as Record<string, unknown>) : null;
  }

  async findVariantBySku(sku: string): Promise<AdminProductVariantRecord | null> {
    const db = this.getClient();
    const { data, error } = await db
      .from('product_variants')
      .select(ADMIN_VARIANT_SELECT_COLUMNS)
      .eq('sku', sku.trim().toUpperCase())
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to look up product variant by SKU.');
    return data ? mapVariantRow(data as Record<string, unknown>) : null;
  }

  async createVariant(input: {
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
    const db = this.getClient();
    const now = new Date().toISOString();
    const { data, error } = await db
      .from('product_variants')
      .insert({
        id: crypto.randomUUID(),
        product_id: input.productId,
        sku: input.sku.trim().toUpperCase(),
        size: input.size,
        color_name: input.colorName.trim(),
        color_hex: input.colorHex.trim(),
        stock_qty: input.stockQty,
        low_stock_threshold: input.lowStockThreshold,
        price_override_inr: input.priceOverrideInr,
        active: input.active,
        created_at: now,
        updated_at: now,
      })
      .select(ADMIN_VARIANT_SELECT_COLUMNS)
      .single();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError(`Variant SKU "${input.sku}" already exists.`, 'DUPLICATE_SKU');
      }
      throw new InternalServerError('Failed to create product variant.');
    }
    if (!data) throw new InternalServerError('Failed to create product variant.');
    return mapVariantRow(data as Record<string, unknown>);
  }

  async updateVariant(
    variantId: string,
    patch: Partial<{
      sku: string;
      size: GarmentSize;
      colorName: string;
      colorHex: string;
      lowStockThreshold: number;
      priceOverrideInr: number | null;
      active: boolean;
    }>
  ): Promise<AdminProductVariantRecord | null> {
    const db = this.getClient();
    const updateBody: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (patch.sku !== undefined) updateBody.sku = patch.sku.trim().toUpperCase();
    if (patch.size !== undefined) updateBody.size = patch.size;
    if (patch.colorName !== undefined) updateBody.color_name = patch.colorName.trim();
    if (patch.colorHex !== undefined) updateBody.color_hex = patch.colorHex.trim();
    if (patch.lowStockThreshold !== undefined) {
      updateBody.low_stock_threshold = patch.lowStockThreshold;
    }
    if (patch.priceOverrideInr !== undefined) {
      updateBody.price_override_inr = patch.priceOverrideInr;
    }
    if (patch.active !== undefined) updateBody.active = patch.active;

    const { data, error } = await db
      .from('product_variants')
      .update(updateBody)
      .eq('id', variantId)
      .select(ADMIN_VARIANT_SELECT_COLUMNS)
      .maybeSingle();

    if (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictError('A variant with that SKU already exists.', 'DUPLICATE_SKU');
      }
      throw new InternalServerError('Failed to update product variant.');
    }
    return data ? mapVariantRow(data as Record<string, unknown>) : null;
  }

  async listImagesByProductId(productId: string): Promise<AdminProductImageRecord[]> {
    const db = this.getClient();
    const { data, error } = await db
      .from('product_images')
      .select(ADMIN_IMAGE_SELECT_COLUMNS)
      .eq('product_id', productId)
      .order('sort_order', { ascending: true })
      .order('created_at', { ascending: true });
    if (error) throw new InternalServerError('Failed to list product images.');
    return ((data ?? []) as Array<Record<string, unknown>>).map(mapImageRow);
  }

  async addImage(input: {
    productId: string;
    publicId: string;
    url: string;
    alt: string;
    isPrimary: boolean;
    sortOrder: number;
    variantType: 'front' | 'back' | 'detail' | 'gallery';
  }): Promise<AdminProductImageRecord> {
    const db = this.getClient();
    const imageId = crypto.randomUUID();
    if (typeof (db as { rpc?: unknown }).rpc === 'function') {
      const { data, error } = await db.rpc('admin_add_product_image_atomic', {
        p_product_id: input.productId,
        p_image_id: imageId,
        p_public_id: input.publicId,
        p_url: input.url,
        p_alt: input.alt,
        p_is_primary: input.isPrimary,
        p_sort_order: input.sortOrder,
        p_variant_type: input.variantType,
      });
      if (error || !data) {
        if (error?.code === '22023') {
          throw new ValidationError('Invalid sortOrder value for product image.');
        }
        if (error?.code === 'P0002') {
          throw new NotFoundError(`Product "${input.productId}" was not found.`);
        }
        throw new InternalServerError('Failed to add product image atomically.');
      }
      return mapImageRow(data as Record<string, unknown>);
    }

    if (input.isPrimary) {
      const { error: unsetErr } = await db
        .from('product_images')
        .update({ is_primary: false })
        .eq('product_id', input.productId)
        .eq('is_primary', true);
      if (unsetErr) {
        throw new InternalServerError('Failed to clear previous primary product image.');
      }
    }

    const { data, error } = await db
      .from('product_images')
      .insert({
        id: imageId,
        product_id: input.productId,
        public_id: input.publicId,
        url: input.url,
        alt: input.alt,
        is_primary: input.isPrimary,
        sort_order: input.sortOrder,
        variant_type: input.variantType,
        created_at: new Date().toISOString(),
      })
      .select(ADMIN_IMAGE_SELECT_COLUMNS)
      .single();

    if (error || !data) throw new InternalServerError('Failed to add product image.');
    await this.syncProductMediaFromImages(db, input.productId);
    return mapImageRow(data as Record<string, unknown>);
  }

  async reorderImages(
    productId: string,
    orderedImageIds: string[]
  ): Promise<AdminProductImageRecord[]> {
    const db = this.getClient();
    const existing = await this.listImagesByProductId(productId);
    const existingMap = new Map(existing.map((img) => [img.id, img]));
    for (const id of orderedImageIds) {
      if (!existingMap.has(id)) {
        throw new NotFoundError(`Product image "${id}" was not found for product "${productId}".`);
      }
    }

    for (let index = 0; index < orderedImageIds.length; index += 1) {
      const imageId = orderedImageIds[index];
      const { error } = await db
        .from('product_images')
        .update({ sort_order: index })
        .eq('id', imageId)
        .eq('product_id', productId);
      if (error) throw new InternalServerError('Failed to reorder product images.');
    }

    await this.syncProductMediaFromImages(db, productId);
    return this.listImagesByProductId(productId);
  }

  async setPrimaryImage(
    productId: string,
    imageId: string
  ): Promise<AdminProductImageRecord[]> {
    const db = this.getClient();
    if (typeof (db as { rpc?: unknown }).rpc === 'function') {
      const { data, error } = await db.rpc('admin_set_primary_product_image_atomic', {
        p_product_id: productId,
        p_image_id: imageId,
      });
      if (error) {
        if (error.code === 'P0002') {
          throw new NotFoundError(
            `Product image "${imageId}" was not found for product "${productId}".`
          );
        }
        throw new InternalServerError('Failed to set primary product image atomically.');
      }
      return ((Array.isArray(data) ? data : []) as Array<Record<string, unknown>>).map(mapImageRow);
    }

    const existing = await this.listImagesByProductId(productId);
    if (!existing.some((img) => img.id === imageId)) {
      throw new NotFoundError(
        `Product image "${imageId}" was not found for product "${productId}".`
      );
    }

    const { error: clearErr } = await db
      .from('product_images')
      .update({ is_primary: false })
      .eq('product_id', productId)
      .eq('is_primary', true);
    if (clearErr) throw new InternalServerError('Failed to clear existing primary image.');

    const { error: setErr } = await db
      .from('product_images')
      .update({ is_primary: true })
      .eq('id', imageId)
      .eq('product_id', productId);
    if (setErr) throw new InternalServerError('Failed to set primary product image.');

    await this.syncProductMediaFromImages(db, productId);
    return this.listImagesByProductId(productId);
  }

  async removeImage(productId: string, imageId: string): Promise<boolean> {
    const db = this.getClient();
    const { data, error } = await db
      .from('product_images')
      .delete()
      .eq('id', imageId)
      .eq('product_id', productId)
      .select('id')
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to remove product image.');
    if (data) {
      await this.syncProductMediaFromImages(db, productId);
    }
    return Boolean(data);
  }

  /**
   * Synchronizes the legacy `products.media` compatibility mirror from the canonical
   * `product_images` rows so Admin lists, editors, and Customer catalog never drift.
   */
  private async syncProductMediaFromImages(
    db: SupabaseClient,
    productId: string
  ): Promise<void> {
    const images = await this.listImagesByProductId(productId);
    const { data: prodRow } = await db
      .from('products')
      .select('media')
      .eq('id', productId)
      .maybeSingle<{ media?: Record<string, unknown> | null }>();
    const existingMedia = (prodRow?.media ?? {}) as Record<string, unknown>;

    const primary = images.find((img) => img.isPrimary) ?? images[0];
    const back =
      images.find((img) => img.id !== primary?.id && img.variantType === 'back') ??
      images.find((img) => img.id !== primary?.id);
    const gallery = images
      .filter((img) => img.id !== primary?.id && img.id !== back?.id)
      .map((img) => img.url);

    const syncedMedia = {
      ...existingMedia,
      frontImage: primary?.url ?? '',
      backImage: back?.url ?? '',
      gallery,
    };

    const { error } = await db
      .from('products')
      .update({ media: syncedMedia, updated_at: new Date().toISOString() })
      .eq('id', productId);
    if (error) {
      throw new InternalServerError('Failed to synchronize product media summary.');
    }
  }

  /**
   * Synchronizes canonical `product_images` rows from `products.media` whenever Admin
   * creates a product with images or updates/swaps frontImage, backImage, or gallery URLs.
   * Preserves deterministic ordering (front=0/primary, back=1, gallery=2+) with no duplicates.
   */
  private async syncImagesFromProductMedia(
    db: SupabaseClient,
    productId: string,
    title: string,
    media: AdminProductMediaDto
  ): Promise<void> {
    if (typeof (db as { rpc?: unknown }).rpc === 'function') {
      const { error } = await db.rpc('admin_sync_product_images_from_media_atomic', {
        p_product_id: productId,
        p_title: title,
        p_media: media,
      });
      if (error) {
        throw new InternalServerError('Failed to synchronize product images atomically.');
      }
      return;
    }

    const desired: Array<{
      url: string;
      variantType: 'front' | 'back' | 'gallery';
      isPrimary: boolean;
      sortOrder: number;
      alt: string;
    }> = [];

    const frontUrl = media.frontImage?.trim();
    const backUrl = media.backImage?.trim();
    const seenUrls = new Set<string>();

    if (frontUrl) {
      desired.push({
        url: frontUrl,
        variantType: 'front',
        isPrimary: true,
        sortOrder: 0,
        alt: `${title} front`,
      });
      seenUrls.add(frontUrl);
    }
    if (backUrl && !seenUrls.has(backUrl)) {
      desired.push({
        url: backUrl,
        variantType: 'back',
        isPrimary: desired.length === 0,
        sortOrder: desired.length,
        alt: `${title} back`,
      });
      seenUrls.add(backUrl);
    }
    for (const rawGalleryUrl of media.gallery ?? []) {
      const gUrl = rawGalleryUrl?.trim();
      if (!gUrl || seenUrls.has(gUrl)) continue;
      desired.push({
        url: gUrl,
        variantType: 'gallery',
        isPrimary: desired.length === 0,
        sortOrder: desired.length,
        alt: `${title} gallery ${desired.length + 1}`,
      });
      seenUrls.add(gUrl);
    }

    const existing = await this.listImagesByProductId(productId);
    const existingSig = existing
      .map((e) => `${e.url}|${e.variantType}|${e.isPrimary}|${e.sortOrder}`)
      .join('||');
    const desiredSig = desired
      .map((d) => `${d.url}|${d.variantType}|${d.isPrimary}|${d.sortOrder}`)
      .join('||');
    if (existingSig === desiredSig) {
      return;
    }

    const { error: delErr } = await db
      .from('product_images')
      .delete()
      .eq('product_id', productId);
    if (delErr) {
      throw new InternalServerError('Failed to clear stale product images during sync.');
    }

    if (desired.length === 0) return;

    const existingByUrl = new Map(existing.map((e) => [e.url, e]));
    const now = new Date().toISOString();
    const rows = desired.map((d) => {
      const reused = existingByUrl.get(d.url);
      return {
        id: crypto.randomUUID(),
        product_id: productId,
        public_id:
          reused?.publicId ??
          `media-${productId.slice(0, 8)}-${d.variantType}-${d.sortOrder}`,
        url: d.url,
        alt: reused?.alt || d.alt,
        is_primary: d.isPrimary,
        sort_order: d.sortOrder,
        variant_type: d.variantType,
        created_at: now,
      };
    });

    const { error: insErr } = await db.from('product_images').insert(rows);
    if (insErr) {
      throw new InternalServerError('Failed to persist synchronized product images.');
    }
  }
}
