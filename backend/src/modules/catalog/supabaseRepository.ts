import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError } from '../../utils/errors.js';
import type { CatalogRepositoryPort } from './ports.js';
import { sanitizePublicMediaUrl } from './service.js';
import type {
  CatalogProductRecord,
  CatalogVariantRecord,
  GarmentCategory,
  GarmentSilhouette,
  GarmentSize,
  GarmentTone,
  Product3DAssetSpec,
  ProductImageDto,
  ProductStatus,
} from './types.js';

/**
 * Explicit allowlist of customer-safe product columns.
 * Confidential admin/supplier columns (such as `cost_price_inr`) are NEVER selected.
 */
const SAFE_PRODUCT_COLUMNS =
  'id, slug, sku_prefix, title, subtitle, fabric_spec, category, collection_tags, price_inr, compare_at_price_inr, badge, is_new_drop, is_featured_deal, status, assets3d, created_at';

const SAFE_VARIANT_COLUMNS =
  'id, product_id, sku, size, color_name, color_hex, stock_qty, low_stock_threshold, price_override_inr, active';

const SAFE_IMAGE_COLUMNS =
  'id, product_id, public_id, url, alt, is_primary, sort_order, tone, silhouette, variant';

interface DbProductRow {
  id: string;
  slug: string;
  sku_prefix: string;
  title: string;
  subtitle: string;
  fabric_spec: string;
  category: GarmentCategory;
  collection_tags: string[] | null;
  price_inr: number;
  compare_at_price_inr: number | null;
  badge: string | null;
  is_new_drop: boolean;
  is_featured_deal: boolean;
  status: ProductStatus;
  assets3d: Product3DAssetSpec | null;
  created_at: string;
}

interface DbVariantRow {
  id: string;
  product_id: string;
  sku: string;
  size: GarmentSize;
  color_name: string;
  color_hex: string;
  stock_qty: number;
  low_stock_threshold: number | null;
  price_override_inr: number | null;
  active: boolean;
}

interface DbImageRow {
  id: string;
  product_id: string;
  public_id: string;
  url: string | null;
  alt: string;
  is_primary: boolean;
  sort_order: number | null;
  tone: GarmentTone | null;
  silhouette: GarmentSilhouette | null;
  variant: 'front' | 'detail' | null;
}

function mapVariantRow(row: DbVariantRow): CatalogVariantRecord {
  return {
    id: row.id,
    productId: row.product_id,
    sku: row.sku,
    size: row.size,
    colorName: row.color_name,
    colorHex: row.color_hex,
    stockQty: Number(row.stock_qty ?? 0),
    lowStockThreshold: Number(row.low_stock_threshold ?? 3),
    priceOverrideInr:
      row.price_override_inr !== null && row.price_override_inr !== undefined
        ? Number(row.price_override_inr)
        : null,
    active: Boolean(row.active),
  };
}

function mapImageRow(row: DbImageRow): ProductImageDto {
  const safeUrl = sanitizePublicMediaUrl(row.url);
  return {
    id: row.id,
    public_id: row.public_id,
    ...(safeUrl ? { url: safeUrl } : {}),
    alt: row.alt,
    is_primary: Boolean(row.is_primary),
    ...(row.tone ? { tone: row.tone } : {}),
    ...(row.silhouette ? { silhouette: row.silhouette } : {}),
    ...(row.variant ? { variant: row.variant } : {}),
  };
}

function assembleProduct(
  row: DbProductRow,
  imagesByProduct: Map<string, ProductImageDto[]>,
  variantsByProduct: Map<string, CatalogVariantRecord[]>
): CatalogProductRecord {
  return {
    id: row.id,
    slug: row.slug,
    skuPrefix: row.sku_prefix,
    title: row.title,
    subtitle: row.subtitle,
    fabricSpec: row.fabric_spec,
    category: row.category,
    collectionTags: Array.isArray(row.collection_tags) ? row.collection_tags : [],
    priceInr: Number(row.price_inr),
    compareAtPriceInr:
      row.compare_at_price_inr !== null && row.compare_at_price_inr !== undefined
        ? Number(row.compare_at_price_inr)
        : null,
    ...(row.badge ? { badge: row.badge } : {}),
    isNewDrop: Boolean(row.is_new_drop),
    isFeaturedDeal: Boolean(row.is_featured_deal),
    status: row.status,
    createdAt: row.created_at,
    images: imagesByProduct.get(row.id) ?? [],
    variants: variantsByProduct.get(row.id) ?? [],
    ...(row.assets3d ? { assets3d: row.assets3d } : {}),
  };
}

export class SupabaseCatalogRepository implements CatalogRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  private async hydrateProducts(rows: DbProductRow[]): Promise<CatalogProductRecord[]> {
    if (rows.length === 0) return [];
    const productIds = rows.map((r) => r.id);

    const [imagesRes, variantsRes] = await Promise.all([
      this.client
        .from('product_images')
        .select(SAFE_IMAGE_COLUMNS)
        .in('product_id', productIds)
        .order('is_primary', { ascending: false })
        .order('sort_order', { ascending: true })
        .order('id', { ascending: true })
        .returns<DbImageRow[]>(),
      this.client
        .from('product_variants')
        .select(SAFE_VARIANT_COLUMNS)
        .in('product_id', productIds)
        .returns<DbVariantRow[]>(),
    ]);

    if (imagesRes.error) {
      throw new InternalServerError('Failed to load product images.');
    }
    if (variantsRes.error) {
      throw new InternalServerError('Failed to load product variants.');
    }

    const imagesByProduct = new Map<string, ProductImageDto[]>();
    for (const img of imagesRes.data ?? []) {
      const list = imagesByProduct.get(img.product_id) ?? [];
      list.push(mapImageRow(img));
      imagesByProduct.set(img.product_id, list);
    }

    const variantsByProduct = new Map<string, CatalogVariantRecord[]>();
    for (const variant of variantsRes.data ?? []) {
      const list = variantsByProduct.get(variant.product_id) ?? [];
      list.push(mapVariantRow(variant));
      variantsByProduct.set(variant.product_id, list);
    }

    return rows.map((row) => assembleProduct(row, imagesByProduct, variantsByProduct));
  }

  public async listPublishedProducts(): Promise<CatalogProductRecord[]> {
    const { data, error } = await this.client
      .from('products')
      .select(SAFE_PRODUCT_COLUMNS)
      .eq('status', 'published')
      .order('created_at', { ascending: false })
      .returns<DbProductRow[]>();

    if (error) {
      throw new InternalServerError('Failed to query published catalog products.');
    }

    return this.hydrateProducts(data ?? []);
  }

  public async findPublishedByIdOrSlug(idOrSlug: string): Promise<CatalogProductRecord | null> {
    const cleaned = idOrSlug.trim();
    const { data: bySlug, error: slugErr } = await this.client
      .from('products')
      .select(SAFE_PRODUCT_COLUMNS)
      .eq('status', 'published')
      .eq('slug', cleaned)
      .maybeSingle<DbProductRow>();

    if (slugErr) {
      throw new InternalServerError('Failed to query product by slug.');
    }

    if (bySlug) {
      const hydrated = await this.hydrateProducts([bySlug]);
      return hydrated[0] ?? null;
    }

    const { data: byId, error: idErr } = await this.client
      .from('products')
      .select(SAFE_PRODUCT_COLUMNS)
      .eq('status', 'published')
      .eq('id', cleaned)
      .maybeSingle<DbProductRow>();

    if (idErr) {
      throw new InternalServerError('Failed to query product by id.');
    }

    if (!byId) return null;
    const hydrated = await this.hydrateProducts([byId]);
    return hydrated[0] ?? null;
  }

  public async findProductByIdRaw(id: string): Promise<CatalogProductRecord | null> {
    const { data, error } = await this.client
      .from('products')
      .select(SAFE_PRODUCT_COLUMNS)
      .eq('id', id.trim())
      .maybeSingle<DbProductRow>();

    if (error) {
      throw new InternalServerError('Failed to look up product record.');
    }

    if (!data) return null;
    const hydrated = await this.hydrateProducts([data]);
    return hydrated[0] ?? null;
  }

  public async findVariantById(variantId: string): Promise<CatalogVariantRecord | null> {
    const { data, error } = await this.client
      .from('product_variants')
      .select(SAFE_VARIANT_COLUMNS)
      .eq('id', variantId.trim())
      .maybeSingle<DbVariantRow>();

    if (error) {
      throw new InternalServerError('Failed to load product variant.');
    }

    return data ? mapVariantRow(data) : null;
  }
}
