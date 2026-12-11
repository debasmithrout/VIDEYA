import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../../utils/errors.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import { assertSafeMediaUrl } from '../../utils/url.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';
import type { AdminPermission, AdminStaffRecord } from '../auth/types.js';
import type { GarmentCategory, GarmentSize } from '../catalog/types.js';
import type {
  AdminCatalogRepositoryPort,
  AdminProductListFilter,
  MediaStorageProviderPort,
} from './ports.js';
import type {
  AdminCategoryRecord,
  AdminProductDto,
  AdminProductImageRecord,
  AdminProductRecord,
  AdminProductVariantRecord,
  CreateAdminProductInput,
  MediaUploadSignatureInput,
  MediaUploadSignatureResult,
  UpdateAdminProductInput,
} from './types.js';

export interface AdminCatalogActor {
  staff: AdminStaffRecord;
  permissions: AdminPermission[];
  requestId?: string;
}

function slugify(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function computeDiscountPercent(regularPriceInr: number, salePriceInr: number | null): number {
  if (!salePriceInr || salePriceInr >= regularPriceInr || regularPriceInr <= 0) {
    return 0;
  }
  return Math.round(((regularPriceInr - salePriceInr) / regularPriceInr) * 100);
}

/**
 * Projects AdminProductRecord to AdminProductDto.
 * Strictly strips `costPriceInr` unless caller possesses `products:cost_read` (OWNER only).
 */
export function toAdminProductDto(
  record: AdminProductRecord,
  canReadCost: boolean
): AdminProductDto {
  const base: AdminProductDto = {
    id: record.id,
    slug: record.slug,
    skuPrefix: record.skuPrefix,
    name: record.name,
    description: record.description,
    brand: record.brand,
    category: record.category,
    collection: record.collection,
    regularPriceInr: record.regularPriceInr,
    salePriceInr: record.salePriceInr,
    discountPercent: computeDiscountPercent(record.regularPriceInr, record.salePriceInr),
    status: record.status,
    preOrderEnabled: record.preOrderEnabled,
    media: { ...record.media, gallery: [...record.media.gallery] },
    specs: { ...record.specs },
    variants: record.variants.map((v) => ({
      id: v.id,
      sku: v.sku,
      size: v.size,
      colorName: v.colorName,
      colorHex: v.colorHex,
      stockQty: v.stockQty,
      lowStockThreshold: v.lowStockThreshold,
      priceOverrideInr: v.priceOverrideInr,
      active: v.active,
    })),
    updatedAt: record.updatedAt,
  };

  if (canReadCost) {
    base.costPriceInr = record.costPriceInr;
  }

  return base;
}

export class AdminCatalogService {
  constructor(
    private readonly repo: AdminCatalogRepositoryPort,
    private readonly mediaProvider: MediaStorageProviderPort,
    private readonly auditRepo: AdminAuditLogRepositoryPort
  ) {}

  private canReadCost(permissions: AdminPermission[]): boolean {
    return permissions.includes('products:cost_read');
  }

  private validatePricing(regularPriceInr: number, salePriceInr?: number | null): void {
    if (!Number.isInteger(regularPriceInr) || regularPriceInr <= 0) {
      throw new ValidationError('regularPriceInr must be a positive integer in INR.');
    }
    if (salePriceInr !== undefined && salePriceInr !== null) {
      if (!Number.isInteger(salePriceInr) || salePriceInr <= 0) {
        throw new ValidationError('salePriceInr must be a positive integer in INR.');
      }
      if (salePriceInr >= regularPriceInr) {
        throw new ValidationError('salePriceInr must be strictly less than regularPriceInr.');
      }
    }
  }

  private async validatePublishPrerequisites(product: AdminProductRecord): Promise<void> {
    const category = await this.repo.findCategoryBySlug(product.category);
    if (!category || !category.active) {
      throw new ValidationError(
        `Cannot publish product "${product.name}": category "${product.category}" does not exist or is inactive.`,
        { category: product.category }
      );
    }

    const activeVariants = product.variants.filter((v) => v.active);
    if (activeVariants.length === 0) {
      throw new ValidationError(
        `Cannot publish product "${product.name}": at least one active variant is required.`
      );
    }

    this.validatePricing(product.regularPriceInr, product.salePriceInr);

    const hasPrimaryImage =
      Boolean(product.media.frontImage?.trim()) ||
      product.images.some((img) => img.isPrimary || Boolean(img.url?.trim()));
    if (!hasPrimaryImage) {
      throw new ValidationError(
        `Cannot publish product "${product.name}": primary product media is required.`
      );
    }
  }

  // ---- Categories (Module C) ----

  async listCategories(): Promise<AdminCategoryRecord[]> {
    return this.repo.listCategories();
  }

  async createCategory(
    actor: AdminCatalogActor,
    input: {
      slug: GarmentCategory;
      name: string;
      description?: string;
      imageUrl?: string | null;
      sortOrder?: number;
      active?: boolean;
    }
  ): Promise<AdminCategoryRecord> {
    const existing = await this.repo.findCategoryBySlug(input.slug);
    if (existing) {
      throw new ConflictError(`Category slug "${input.slug}" already exists.`, 'CATEGORY_EXISTS');
    }

    assertSafeMediaUrl(input.imageUrl, 'imageUrl');
    const created = await this.repo.createCategory({
      slug: input.slug,
      name: input.name.trim(),
      description: input.description?.trim() ?? '',
      imageUrl: input.imageUrl ?? null,
      sortOrder: input.sortOrder ?? 0,
      active: input.active ?? true,
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'category.created',
      resourceType: 'category',
      resourceLabel: created.name,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async updateCategory(
    actor: AdminCatalogActor,
    categoryId: string,
    patch: Partial<{
      name: string;
      description: string;
      imageUrl: string | null;
      sortOrder: number;
    }>
  ): Promise<AdminCategoryRecord> {
    const before = await this.repo.findCategoryById(categoryId);
    if (!before) {
      throw new NotFoundError(`Category "${categoryId}" was not found.`);
    }

    if (patch.imageUrl !== undefined) {
      assertSafeMediaUrl(patch.imageUrl, 'imageUrl');
    }
    const updated = await this.repo.updateCategory(categoryId, {
      ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
      ...(patch.description !== undefined ? { description: patch.description.trim() } : {}),
      ...(patch.imageUrl !== undefined ? { imageUrl: patch.imageUrl } : {}),
      ...(patch.sortOrder !== undefined ? { sortOrder: patch.sortOrder } : {}),
    });
    if (!updated) throw new NotFoundError(`Category "${categoryId}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'category.updated',
      resourceType: 'category',
      resourceLabel: updated.name,
      requestId: actor.requestId,
      beforeValue: before,
      afterValue: updated,
    });

    return updated;
  }

  async setCategoryActive(
    actor: AdminCatalogActor,
    categoryId: string,
    active: boolean
  ): Promise<AdminCategoryRecord> {
    const before = await this.repo.findCategoryById(categoryId);
    if (!before) {
      throw new NotFoundError(`Category "${categoryId}" was not found.`);
    }

    const updated = await this.repo.updateCategory(categoryId, { active });
    if (!updated) throw new NotFoundError(`Category "${categoryId}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: active ? 'category.activated' : 'category.deactivated',
      resourceType: 'category',
      resourceLabel: updated.name,
      requestId: actor.requestId,
      beforeValue: { active: before.active },
      afterValue: { active: updated.active },
    });

    return updated;
  }

  async deleteCategory(actor: AdminCatalogActor, categoryId: string): Promise<void> {
    const before = await this.repo.findCategoryById(categoryId);
    if (!before) {
      throw new NotFoundError(`Category "${categoryId}" was not found.`);
    }
    const productCount = await this.repo.countProductsByCategory(before.slug);
    if (productCount > 0) {
      throw new ConflictError(
        `Cannot delete category "${before.name}" because ${productCount} product(s) still reference it. Archive products or deactivate the category instead.`,
        'CATEGORY_HAS_PRODUCTS',
        { productCount, slug: before.slug }
      );
    }

    await this.repo.deleteCategory(categoryId);
    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'category.deleted',
      resourceType: 'category',
      resourceLabel: before.name,
      requestId: actor.requestId,
      beforeValue: before,
    });
  }

  // ---- Products (Module B) ----

  async listProducts(
    actor: AdminCatalogActor,
    filter: AdminProductListFilter
  ): Promise<{ items: AdminProductDto[]; total: number }> {
    const result = await this.repo.listProducts(filter);
    const canReadCost = this.canReadCost(actor.permissions);
    return {
      items: result.items.map((p) => toAdminProductDto(p, canReadCost)),
      total: result.total,
    };
  }

  async getProductById(actor: AdminCatalogActor, productId: string): Promise<AdminProductDto> {
    const product = await this.repo.findProductById(productId);
    if (!product) {
      throw new NotFoundError(`Product "${productId}" was not found.`);
    }
    return toAdminProductDto(product, this.canReadCost(actor.permissions));
  }

  async createProduct(
    actor: AdminCatalogActor,
    input: CreateAdminProductInput
  ): Promise<AdminProductDto> {
    if (input.costPriceInr !== undefined && !this.canReadCost(actor.permissions)) {
      throw new ForbiddenError(
        'Only OWNER with products:cost_read permission can set costPriceInr.',
        'FORBIDDEN_COST_FIELD'
      );
    }

    this.validatePricing(input.regularPriceInr, input.salePriceInr);
    assertSafeMediaUrl(input.media?.frontImage, 'media.frontImage');
    assertSafeMediaUrl(input.media?.backImage, 'media.backImage');
    assertSafeMediaUrl(input.media?.videoUrl, 'media.videoUrl');
    assertSafeMediaUrl(input.media?.model3DUrl, 'media.model3DUrl');
    for (const g of input.media?.gallery ?? []) {
      assertSafeMediaUrl(g, 'media.gallery');
    }

    const category = await this.repo.findCategoryBySlug(input.category);
    if (!category || !category.active) {
      throw new ValidationError(
        `Category "${input.category}" must exist and be active before creating a product.`
      );
    }

    if (!input.variants || input.variants.length === 0) {
      throw new ValidationError('At least one product variant is required.');
    }

    const normalizedSkuPrefix = input.skuPrefix.trim().toUpperCase();
    const existingPrefix = await this.repo.findProductBySkuPrefix(normalizedSkuPrefix);
    if (existingPrefix) {
      throw new ConflictError(`SKU prefix "${normalizedSkuPrefix}" already exists.`, 'DUPLICATE_SKU_PREFIX');
    }

    const slug = slugify(input.slug ?? input.name);
    if (!slug) {
      throw new ValidationError('Product slug cannot be empty.');
    }
    const existingSlug = await this.repo.findProductBySlug(slug);
    if (existingSlug) {
      throw new ConflictError(`Product slug "${slug}" already exists.`, 'DUPLICATE_SLUG');
    }

    const seenSkus = new Set<string>();
    for (const v of input.variants) {
      const normalizedSku = v.sku.trim().toUpperCase();
      if (seenSkus.has(normalizedSku)) {
        throw new ValidationError(`Duplicate SKU "${normalizedSku}" inside variants payload.`);
      }
      seenSkus.add(normalizedSku);
      const dupVariant = await this.repo.findVariantBySku(normalizedSku);
      if (dupVariant) {
        throw new ConflictError(`Variant SKU "${normalizedSku}" already exists.`, 'DUPLICATE_SKU');
      }
      if (v.initialStockQty !== undefined && (!Number.isInteger(v.initialStockQty) || v.initialStockQty < 0)) {
        throw new ValidationError(`initialStockQty for ${normalizedSku} must be an integer >= 0.`);
      }
    }

    if (input.status === 'published') {
      const hasActive = input.variants.some((v) => v.active ?? true);
      if (!hasActive || !input.media?.frontImage?.trim()) {
        throw new ValidationError(
          'Publishing on creation requires at least one active variant and a frontImage URL.'
        );
      }
    }

    const created = await this.repo.createProduct({
      ...input,
      slug,
      skuPrefix: normalizedSkuPrefix,
      costPriceInr: this.canReadCost(actor.permissions) ? (input.costPriceInr ?? null) : null,
      status: input.status ?? 'draft',
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product.created',
      resourceType: 'product',
      resourceLabel: created.name,
      requestId: actor.requestId,
      afterValue: { id: created.id, slug: created.slug, skuPrefix: created.skuPrefix, status: created.status },
    });

    return toAdminProductDto(created, this.canReadCost(actor.permissions));
  }

  async updateProduct(
    actor: AdminCatalogActor,
    productId: string,
    patch: UpdateAdminProductInput
  ): Promise<AdminProductDto> {
    if (patch.costPriceInr !== undefined && !this.canReadCost(actor.permissions)) {
      throw new ForbiddenError(
        'Only OWNER with products:cost_read permission can modify costPriceInr.',
        'FORBIDDEN_COST_FIELD'
      );
    }

    const before = await this.repo.findProductById(productId);
    if (!before) {
      throw new NotFoundError(`Product "${productId}" was not found.`);
    }

    if (patch.media) {
      assertSafeMediaUrl(patch.media.frontImage, 'media.frontImage');
      assertSafeMediaUrl(patch.media.backImage, 'media.backImage');
      assertSafeMediaUrl(patch.media.videoUrl, 'media.videoUrl');
      assertSafeMediaUrl(patch.media.model3DUrl, 'media.model3DUrl');
      for (const g of patch.media.gallery ?? []) {
        assertSafeMediaUrl(g, 'media.gallery');
      }
    }
    const nextRegular = patch.regularPriceInr ?? before.regularPriceInr;
    const nextSale = patch.salePriceInr !== undefined ? patch.salePriceInr : before.salePriceInr;
    this.validatePricing(nextRegular, nextSale);

    if (patch.category && patch.category !== before.category) {
      const category = await this.repo.findCategoryBySlug(patch.category);
      if (!category || !category.active) {
        throw new ValidationError(`Target category "${patch.category}" is invalid or inactive.`);
      }
    }

    if (patch.slug) {
      const nextSlug = slugify(patch.slug);
      if (nextSlug !== before.slug) {
        const dupSlug = await this.repo.findProductBySlug(nextSlug);
        if (dupSlug) {
          throw new ConflictError(`Product slug "${nextSlug}" already exists.`, 'DUPLICATE_SLUG');
        }
        patch = { ...patch, slug: nextSlug };
      }
    }

    const updated = await this.repo.updateProduct(productId, patch);
    if (!updated) throw new NotFoundError(`Product "${productId}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product.updated',
      resourceType: 'product',
      resourceLabel: updated.name,
      requestId: actor.requestId,
      beforeValue: {
        name: before.name,
        regularPriceInr: before.regularPriceInr,
        salePriceInr: before.salePriceInr,
        status: before.status,
      },
      afterValue: {
        name: updated.name,
        regularPriceInr: updated.regularPriceInr,
        salePriceInr: updated.salePriceInr,
        status: updated.status,
      },
    });

    return toAdminProductDto(updated, this.canReadCost(actor.permissions));
  }

  async changeProductStatus(
    actor: AdminCatalogActor,
    productId: string,
    targetStatus: 'published' | 'draft' | 'archived'
  ): Promise<AdminProductDto> {
    const before = await this.repo.findProductById(productId);
    if (!before) {
      throw new NotFoundError(`Product "${productId}" was not found.`);
    }

    if (targetStatus === 'published') {
      await this.validatePublishPrerequisites(before);
    }

    const updated = await this.repo.updateProduct(productId, { status: targetStatus });
    if (!updated) throw new NotFoundError(`Product "${productId}" was not found.`);

    const actionMap = {
      published: 'product.published',
      draft: 'product.unpublished',
      archived: 'product.archived',
    } as const;

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: actionMap[targetStatus],
      resourceType: 'product',
      resourceLabel: updated.name,
      requestId: actor.requestId,
      beforeValue: { status: before.status },
      afterValue: { status: updated.status },
    });

    return toAdminProductDto(updated, this.canReadCost(actor.permissions));
  }

  async duplicateProduct(actor: AdminCatalogActor, productId: string): Promise<AdminProductDto> {
    const source = await this.repo.findProductById(productId);
    if (!source) {
      throw new NotFoundError(`Product "${productId}" was not found.`);
    }

    const suffix = Date.now().toString(36).slice(-4).toUpperCase();
    const copySlug = `${source.slug}-copy-${suffix.toLowerCase()}`;
    const copyPrefix = `${source.skuPrefix}-CPY-${suffix}`;

    const duplicated = await this.repo.createProduct({
      slug: copySlug,
      skuPrefix: copyPrefix,
      name: `${source.name} (Copy)`,
      description: source.description,
      brand: source.brand,
      category: source.category,
      collection: source.collection,
      regularPriceInr: source.regularPriceInr,
      salePriceInr: source.salePriceInr,
      costPriceInr: source.costPriceInr,
      status: 'draft',
      preOrderEnabled: false,
      media: source.media,
      specs: source.specs,
      variants: source.variants.map((v) => ({
        sku: `${v.sku}-CPY-${suffix}`,
        size: v.size,
        colorName: v.colorName,
        colorHex: v.colorHex,
        initialStockQty: 0, // Duplication resets variant stock strictly to zero
        lowStockThreshold: v.lowStockThreshold,
        priceOverrideInr: v.priceOverrideInr,
        active: false,
      })),
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product.duplicated',
      resourceType: 'product',
      resourceLabel: duplicated.name,
      requestId: actor.requestId,
      metadataJson: { sourceProductId: source.id, duplicatedProductId: duplicated.id },
    });

    return toAdminProductDto(duplicated, this.canReadCost(actor.permissions));
  }

  // ---- Variants (Module D) ----

  async listVariants(productId: string): Promise<AdminProductVariantRecord[]> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    return this.repo.listVariantsByProductId(productId);
  }

  async createVariant(
    actor: AdminCatalogActor,
    productId: string,
    input: {
      sku: string;
      size: GarmentSize;
      colorName: string;
      colorHex: string;
      lowStockThreshold?: number;
      priceOverrideInr?: number | null;
      active?: boolean;
    }
  ): Promise<AdminProductVariantRecord> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);

    const sku = input.sku.trim().toUpperCase();
    const existingSku = await this.repo.findVariantBySku(sku);
    if (existingSku) {
      throw new ConflictError(`Variant SKU "${sku}" already exists.`, 'DUPLICATE_SKU');
    }

    if (input.priceOverrideInr !== undefined && input.priceOverrideInr !== null && input.priceOverrideInr <= 0) {
      throw new ValidationError('priceOverrideInr must be a positive integer.');
    }

    const created = await this.repo.createVariant({
      productId,
      sku,
      size: input.size,
      colorName: input.colorName.trim(),
      colorHex: input.colorHex.trim(),
      stockQty: 0, // Variants created with 0 stock; stock updated strictly through Inventory API
      lowStockThreshold: input.lowStockThreshold ?? 5,
      priceOverrideInr: input.priceOverrideInr ?? null,
      active: input.active ?? true,
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'variant.created',
      resourceType: 'variant',
      resourceLabel: created.sku,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async updateVariant(
    actor: AdminCatalogActor,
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
  ): Promise<AdminProductVariantRecord> {
    const before = await this.repo.findVariantById(variantId);
    if (!before) throw new NotFoundError(`Variant "${variantId}" was not found.`);

    let normalizedSku = patch.sku;
    if (patch.sku) {
      normalizedSku = patch.sku.trim().toUpperCase();
      if (normalizedSku !== before.sku) {
        const dup = await this.repo.findVariantBySku(normalizedSku);
        if (dup) {
          throw new ConflictError(`Variant SKU "${normalizedSku}" already exists.`, 'DUPLICATE_SKU');
        }
      }
    }

    const updated = await this.repo.updateVariant(variantId, {
      ...patch,
      ...(normalizedSku ? { sku: normalizedSku } : {}),
    });
    if (!updated) throw new NotFoundError(`Variant "${variantId}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'variant.updated',
      resourceType: 'variant',
      resourceLabel: updated.sku,
      requestId: actor.requestId,
      beforeValue: before,
      afterValue: updated,
    });

    return updated;
  }

  async setVariantActive(
    actor: AdminCatalogActor,
    variantId: string,
    active: boolean
  ): Promise<AdminProductVariantRecord> {
    const before = await this.repo.findVariantById(variantId);
    if (!before) throw new NotFoundError(`Variant "${variantId}" was not found.`);

    const updated = await this.repo.updateVariant(variantId, { active });
    if (!updated) throw new NotFoundError(`Variant "${variantId}" was not found.`);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: active ? 'variant.activated' : 'variant.deactivated',
      resourceType: 'variant',
      resourceLabel: updated.sku,
      requestId: actor.requestId,
      beforeValue: { active: before.active },
      afterValue: { active: updated.active },
    });

    return updated;
  }

  // ---- Images & Media Boundary (Module D) ----

  async listImages(productId: string): Promise<AdminProductImageRecord[]> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    return this.repo.listImagesByProductId(productId);
  }

  async addImage(
    actor: AdminCatalogActor,
    productId: string,
    input: {
      publicId: string;
      url: string;
      alt?: string;
      isPrimary?: boolean;
      sortOrder?: number;
      variantType?: 'front' | 'back' | 'detail' | 'gallery';
    }
  ): Promise<AdminProductImageRecord> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    assertSafeMediaUrl(input.url, 'url');

    const created = await this.repo.addImage({
      productId,
      publicId: input.publicId.trim(),
      url: input.url.trim(),
      alt: input.alt?.trim() ?? product.name,
      isPrimary: input.isPrimary ?? false,
      sortOrder: input.sortOrder ?? product.images.length,
      variantType: input.variantType ?? 'gallery',
    });

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product_image.added',
      resourceType: 'product_image',
      resourceLabel: `${product.skuPrefix}:${created.publicId}`,
      requestId: actor.requestId,
      afterValue: created,
    });

    return created;
  }

  async reorderImages(
    actor: AdminCatalogActor,
    productId: string,
    orderedImageIds: string[]
  ): Promise<AdminProductImageRecord[]> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    const reordered = await this.repo.reorderImages(productId, orderedImageIds);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product_image.reordered',
      resourceType: 'product_image',
      resourceLabel: product.skuPrefix,
      requestId: actor.requestId,
      afterValue: { orderedImageIds },
    });

    return reordered;
  }

  async setPrimaryImage(
    actor: AdminCatalogActor,
    productId: string,
    imageId: string
  ): Promise<AdminProductImageRecord[]> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    const updated = await this.repo.setPrimaryImage(productId, imageId);

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product_image.primary_set',
      resourceType: 'product_image',
      resourceLabel: `${product.skuPrefix}:${imageId}`,
      requestId: actor.requestId,
    });

    return updated;
  }

  async removeImage(
    actor: AdminCatalogActor,
    productId: string,
    imageId: string
  ): Promise<void> {
    const product = await this.repo.findProductById(productId);
    if (!product) throw new NotFoundError(`Product "${productId}" was not found.`);
    const removed = await this.repo.removeImage(productId, imageId);
    if (!removed) {
      throw new NotFoundError(`Image "${imageId}" was not found for product "${productId}".`);
    }

    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'product_image.removed',
      resourceType: 'product_image',
      resourceLabel: `${product.skuPrefix}:${imageId}`,
      requestId: actor.requestId,
    });
  }

  async createMediaUploadSignature(
    actor: AdminCatalogActor,
    input: MediaUploadSignatureInput
  ): Promise<MediaUploadSignatureResult> {
    const signed = await this.mediaProvider.createUploadSignature(input);
    await recordAdminMutationLog({
      auditRepo: this.auditRepo,
      staff: actor.staff,
      action: 'media.upload_signature_issued',
      resourceType: 'media',
      resourceLabel: `${signed.folder}/${signed.publicId}`,
      requestId: actor.requestId,
      metadataJson: { resourceType: input.resourceType, folder: input.folder },
    });
    return signed;
  }
}
