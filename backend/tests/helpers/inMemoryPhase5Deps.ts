import { randomUUID } from 'node:crypto';
import type {
  AdminCatalogRepositoryPort,
  AdminProductListFilter,
  MediaStorageProviderPort,
} from '../../src/modules/admin-catalog/ports.js';
import type {
  AdminCategoryRecord,
  AdminProductImageRecord,
  AdminProductRecord,
  AdminProductVariantRecord,
} from '../../src/modules/admin-catalog/types.js';
import type {
  AdminCollectionRecord,
  DropPhase,
  DropScheduleRecord,
} from '../../src/modules/admin-collections/types.js';
import type { AdminCollectionsRepositoryPort } from '../../src/modules/admin-collections/ports.js';
import type { DashboardDataSourcePort } from '../../src/modules/admin-dashboard/types.js';
import type { AdminFinanceRepositoryPort } from '../../src/modules/admin-finance/ports.js';
import type {
  CreditNoteRecord,
  FinancialExpenseRecord,
  OrderFinanceSourceRow,
} from '../../src/modules/admin-finance/types.js';
import type { AdminInventoryRepositoryPort } from '../../src/modules/admin-inventory/ports.js';
import type {
  AdjustInventoryInput,
  InventoryVariantSummaryDto,
  StockMovementRecord,
} from '../../src/modules/admin-inventory/types.js';
import type { AdminOrdersRepositoryPort } from '../../src/modules/admin-orders/ports.js';
import type {
  AdminShipmentDeliveryStatus,
  AdminOrderRefundRecord,
  AdminShipmentRecord,
} from '../../src/modules/admin-orders/types.js';
import type { AdminPreOrdersRepositoryPort } from '../../src/modules/admin-preorders/ports.js';
import type {
  PreOrderCampaignRecord,
  PreOrderCustomerRecord,
} from '../../src/modules/admin-preorders/types.js';
import { assertValidOrderTransition } from '../../src/modules/orders/stateMachine.js';
import type { InternalOrderStatus, OrderRecord } from '../../src/modules/orders/types.js';
import type { Phase5Dependencies } from '../../src/routes/index.js';
import { ConflictError, NotFoundError, ValidationError } from '../../src/utils/errors.js';
import { isTimestampInIstRange, toIstIsoTimestamp } from '../../src/utils/ist.js';
import type { InMemoryPhase3Harness } from './inMemoryPhase3Deps.js';
import type { InMemoryPhase4Harness } from './inMemoryPhase4Deps.js';

export interface InMemoryPhase5Harness {
  deps: Phase5Dependencies;
  categoriesById: Map<string, AdminCategoryRecord>;
  productsById: Map<string, AdminProductRecord>;
  stockMovements: StockMovementRecord[];
  shipmentsByOrderId: Map<string, AdminShipmentRecord>;
  allShipments: AdminShipmentRecord[];
  refundsByOrderId: Map<string, AdminOrderRefundRecord>;
  allRefunds: AdminOrderRefundRecord[];
  courierWebhookEvents: Set<string>;
  collectionsById: Map<string, AdminCollectionRecord>;
  dropsById: Map<string, DropScheduleRecord>;
  preOrdersById: Map<string, PreOrderCampaignRecord>;
  preOrderCustomers: PreOrderCustomerRecord[];
  expenses: FinancialExpenseRecord[];
  creditNotes: CreditNoteRecord[];
  unitCostsByProductId: Map<string, number | null>;
  courierExpensesByOrderId: Map<string, number | null>;
  setShippingProviderConfigured(configured: boolean): void;
  setPaymentProviderRefundsConfigured(configured: boolean): void;
  setNextRefundStatus(status: 'SUCCESS' | 'PENDING' | 'ONHOLD' | 'CANCELLED'): void;
  setShiprocketWebhookToken(token: string): void;
  getShiprocketCreateCalls(): number;
  getCashfreeRefundCalls(): number;
  getLastShiprocketRawBody(): string | null;
}

export function createInMemoryPhase5Harness(options: {
  phase3: InMemoryPhase3Harness;
  phase4: InMemoryPhase4Harness;
}): InMemoryPhase5Harness {
  const { phase3, phase4 } = options;

  const categoriesById = new Map<string, AdminCategoryRecord>();
  const productsById = new Map<string, AdminProductRecord>();
  const stockMovements: StockMovementRecord[] = [];
  const inventoryIdempotency = new Map<string, { variantId: string; movementId: string }>();
  const shipmentsByOrderId = new Map<string, AdminShipmentRecord>();
  const allShipments: AdminShipmentRecord[] = [];
  const refundsByOrderId = new Map<string, AdminOrderRefundRecord>();
  const allRefunds: AdminOrderRefundRecord[] = phase4.allOrderRefunds;
  const courierWebhookEvents = new Set<string>();
  const preOrderIdempotencyKeys = new Set<string>();
  const collectionsById = new Map<string, AdminCollectionRecord>();
  const dropsById = new Map<string, DropScheduleRecord>();
  const preOrdersById = new Map<string, PreOrderCampaignRecord>();
  const preOrderCustomers: PreOrderCustomerRecord[] = [];
  const expenses: FinancialExpenseRecord[] = [];
  const creditNotes: CreditNoteRecord[] = [];
  const unitCostsByProductId = new Map<string, number | null>();
  const courierExpensesByOrderId = new Map<string, number | null>();

  let mediaConfigured = true;
  let shippingConfigured = true;
  let refundConfigured = true;
  let nextRefundStatus: 'SUCCESS' | 'PENDING' | 'ONHOLD' | 'CANCELLED' = 'SUCCESS';
  let shiprocketWebhookToken = 'sr-webhook-secret-token';
  let shiprocketCreateCalls = 0;
  let cashfreeRefundCalls = 0;
  let lastShiprocketRawBody: string | null = null;

  // Seed default active categories matching Phase 3 catalog categories
  const nowIso = toIstIsoTimestamp();
  const defaultCats: Array<{ slug: AdminCategoryRecord['slug']; name: string; sortOrder: number }> = [
    { slug: 'outerwear', name: 'Outerwear', sortOrder: 1 },
    { slug: 'tailoring', name: 'Tailoring', sortOrder: 2 },
    { slug: 'knitwear', name: 'Knitwear', sortOrder: 3 },
    { slug: 'streetwear', name: 'Streetwear', sortOrder: 4 },
    { slug: 'trousers', name: 'Trousers', sortOrder: 5 },
    { slug: 'dresses', name: 'Dresses', sortOrder: 6 },
    { slug: 'accessories', name: 'Accessories', sortOrder: 7 },
  ];
  for (const cat of defaultCats) {
    const id = `cat-${cat.slug}`;
    categoriesById.set(id, {
      id,
      slug: cat.slug,
      name: cat.name,
      description: `${cat.name} category`,
      imageUrl: null,
      sortOrder: cat.sortOrder,
      active: true,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  }

  // Mirror any pre-seeded Phase 3 products cleanly into Admin catalog store
  for (const p of phase3.productsById.values()) {
    productsById.set(p.id, {
      id: p.id,
      slug: p.slug,
      skuPrefix: p.skuPrefix,
      name: p.title,
      description: p.subtitle,
      brand: 'VIDEYA',
      category: p.category,
      collection: p.collectionTags[0] ?? 'aw26',
      regularPriceInr: p.compareAtPriceInr ?? p.priceInr,
      salePriceInr: p.compareAtPriceInr ? p.priceInr : null,
      costPriceInr: Math.round(p.priceInr * 0.45),
      status: p.status,
      preOrderEnabled: false,
      media: {
        frontImage: p.assets?.productFrontImage ?? 'https://cdn.example.com/front.jpg',
        backImage: p.assets?.productBackImage ?? 'https://cdn.example.com/back.jpg',
        gallery: p.assets?.productGallery ?? [],
        videoUrl: p.assets?.productVideo,
        model3DUrl: p.assets?.model3DUrl ?? undefined,
      },
      specs: {
        fabric: p.fabricSpec,
        gsm: '420 GSM',
        fit: 'Tailored',
        color: p.colors?.[0]?.name ?? 'Obsidian',
        material: p.assets?.fabricType ?? 'Wool Blend',
        careInstructions: 'Dry clean only',
      },
      variants: p.variants.map((v) => ({
        id: v.id,
        productId: p.id,
        sku: v.sku,
        size: v.size,
        colorName: v.colorName,
        colorHex: v.colorHex,
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
        priceOverrideInr: v.priceOverrideInr,
        active: v.active,
        createdAt: p.createdAt,
        updatedAt: p.updatedAt,
      })),
      images: p.images.map((img, idx) => ({
        id: img.id,
        productId: p.id,
        publicId: img.public_id,
        url: `https://res.cloudinary.com/videya/image/upload/${img.public_id}.jpg`,
        alt: img.alt,
        isPrimary: img.is_primary,
        sortOrder: idx,
        variantType: img.variant === 'front' ? 'front' : 'gallery',
        createdAt: p.createdAt,
      })),
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    });
    unitCostsByProductId.set(p.id, Math.round(p.priceInr * 100 * 0.45));
  }

  // Augment Phase 4 shipping & payment providers for fulfilment & refunds in test harness
  phase4.deps.shippingProvider = {
    ...phase4.deps.shippingProvider,
    isConfigured: () => shippingConfigured,
    createShipment: async (input) => {
      shiprocketCreateCalls += 1;
      const num = String(shiprocketCreateCalls).padStart(4, '0');
      return {
        provider: 'shiprocket',
        providerShipmentId: `SR-SHP-${num}`,
        awbCode: `AWB-VDY-${num}`,
        trackingNumber: `AWB-VDY-${num}`,
        trackingUrl: `https://shiprocket.co/tracking/AWB-VDY-${num}`,
        courierName: input.preferredCourier ?? 'Delhivery Express',
        manifestGeneratedAt: toIstIsoTimestamp(),
      };
    },
    verifyWebhookSignature: ({ tokenHeader, signatureHeader, rawBody }) => {
      lastShiprocketRawBody = rawBody;
      return tokenHeader === shiprocketWebhookToken || signatureHeader === shiprocketWebhookToken;
    },
  };

  const basePaymentProvider = phase4.deps.paymentProvider;
  phase4.deps.paymentProvider = {
    ...basePaymentProvider,
    isConfigured: () => refundConfigured,
    initiateRefund: async (input) => {
      cashfreeRefundCalls += 1;
      return {
        cfRefundId: `cf_rfnd_${cashfreeRefundCalls}`,
        refundId: input.refundId,
        refundStatus: nextRefundStatus,
        refundAmountPaise: input.refundAmountPaise,
      };
    },
    fetchRefundStatus: async (_gatewayOrderRef, refundId) => {
      return {
        cfRefundId: `cf_rfnd_reconciled_${refundId}`,
        refundId,
        refundStatus: nextRefundStatus,
        refundAmountPaise: 0,
      };
    },
  };

  function syncProductToPhase3(prod: AdminProductRecord): void {
    const existingP3 = phase3.productsById.get(prod.id);
    if (existingP3) {
      existingP3.status = prod.status;
      existingP3.title = prod.name;
      existingP3.priceInr = prod.salePriceInr ?? prod.regularPriceInr;
      existingP3.compareAtPriceInr = prod.salePriceInr ? prod.regularPriceInr : null;
      existingP3.variants = prod.variants.map((v) => ({
        id: v.id,
        productId: prod.id,
        sku: v.sku,
        size: v.size,
        colorName: v.colorName,
        colorHex: v.colorHex,
        stockQty: v.stockQty,
        lowStockThreshold: v.lowStockThreshold,
        priceOverrideInr: v.priceOverrideInr,
        active: v.active,
      }));
      existingP3.updatedAt = prod.updatedAt;
    }
  }

  const adminCatalogRepo: AdminCatalogRepositoryPort = {
    isConfigured: () => true,
    listCategories: async () =>
      Array.from(categoriesById.values()).sort((a, b) => a.sortOrder - b.sortOrder),
    findCategoryBySlug: async (slug) =>
      Array.from(categoriesById.values()).find((c) => c.slug === slug) ?? null,
    findCategoryById: async (id) => categoriesById.get(id) ?? null,
    createCategory: async (input) => {
      const now = toIstIsoTimestamp();
      const rec: AdminCategoryRecord = {
        id: `cat-${randomUUID().slice(0, 8)}`,
        slug: input.slug,
        name: input.name,
        description: input.description,
        imageUrl: input.imageUrl ?? null,
        sortOrder: input.sortOrder ?? categoriesById.size + 1,
        active: input.active ?? true,
        createdAt: now,
        updatedAt: now,
      };
      categoriesById.set(rec.id, rec);
      return rec;
    },
    updateCategory: async (id, patch) => {
      const cur = categoriesById.get(id);
      if (!cur) return null;
      const updated = { ...cur, ...patch, updatedAt: toIstIsoTimestamp() };
      categoriesById.set(id, updated);
      return updated;
    },
    countProductsByCategory: async (slug) =>
      Array.from(productsById.values()).filter((p) => p.category === slug).length,
    deleteCategory: async (id) => categoriesById.delete(id),

    listProducts: async (filter: AdminProductListFilter) => {
      let items = Array.from(productsById.values());
      if (filter.search) {
        const q = filter.search.toLowerCase();
        items = items.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.skuPrefix.toLowerCase().includes(q) ||
            p.slug.toLowerCase().includes(q)
        );
      }
      if (filter.category) {
        items = items.filter((p) => p.category === filter.category);
      }
      if (filter.status) {
        items = items.filter((p) => p.status === filter.status);
      }
      if (filter.lowStockOnly) {
        items = items.filter((p) => p.variants.some((v) => v.stockQty <= v.lowStockThreshold));
      }
      const total = items.length;
      const start = (filter.page - 1) * filter.limit;
      return { items: items.slice(start, start + filter.limit), total };
    },
    findProductById: async (id) => productsById.get(id) ?? null,
    findProductBySlug: async (slug) =>
      Array.from(productsById.values()).find((p) => p.slug === slug) ?? null,
    findProductBySkuPrefix: async (skuPrefix) =>
      Array.from(productsById.values()).find((p) => p.skuPrefix === skuPrefix) ?? null,
    createProduct: async (input) => {
      const id = `prod-vdy-${randomUUID().slice(0, 8)}`;
      const now = toIstIsoTimestamp();
      const variants: AdminProductVariantRecord[] = input.variants.map((v) => ({
        id: `var-${randomUUID().slice(0, 8)}`,
        productId: id,
        sku: v.sku.trim().toUpperCase(),
        size: v.size,
        colorName: v.colorName,
        colorHex: v.colorHex,
        stockQty: v.initialStockQty ?? 0,
        lowStockThreshold: v.lowStockThreshold ?? 5,
        priceOverrideInr: v.priceOverrideInr ?? null,
        active: v.active ?? true,
        createdAt: now,
        updatedAt: now,
      }));
      const frontImage = input.media?.frontImage ?? '';
      const images: AdminProductImageRecord[] = frontImage
        ? [
            {
              id: `img-${randomUUID().slice(0, 8)}`,
              productId: id,
              publicId: `videya/products/${id}-front`,
              url: frontImage,
              alt: input.name,
              isPrimary: true,
              sortOrder: 0,
              variantType: 'front',
              createdAt: now,
            },
          ]
        : [];
      const rec: AdminProductRecord = {
        id,
        slug: input.slug!,
        skuPrefix: input.skuPrefix,
        name: input.name,
        description: input.description,
        brand: input.brand ?? 'VIDEYA',
        category: input.category,
        collection: input.collection ?? 'aw26',
        regularPriceInr: input.regularPriceInr,
        salePriceInr: input.salePriceInr ?? null,
        costPriceInr: input.costPriceInr ?? null,
        status: input.status ?? 'draft',
        preOrderEnabled: input.preOrderEnabled ?? false,
        media: {
          frontImage,
          backImage: input.media?.backImage ?? '',
          gallery: input.media?.gallery ?? [],
          videoUrl: input.media?.videoUrl,
          model3DUrl: input.media?.model3DUrl,
        },
        specs: {
          fabric: input.specs?.fabric ?? 'Wool',
          gsm: input.specs?.gsm ?? '400',
          fit: input.specs?.fit ?? 'Regular',
          color: input.specs?.color ?? 'Black',
          material: input.specs?.material ?? 'Wool',
          careInstructions: input.specs?.careInstructions ?? 'Dry clean',
        },
        variants,
        images,
        createdAt: now,
        updatedAt: now,
      };
      productsById.set(id, rec);
      if (rec.costPriceInr !== null) {
        unitCostsByProductId.set(id, rec.costPriceInr * 100);
      }
      return rec;
    },
    updateProduct: async (id, patch) => {
      const cur = productsById.get(id);
      if (!cur) return null;
      const updated: AdminProductRecord = {
        ...cur,
        ...patch,
        media: patch.media ? { ...cur.media, ...patch.media } : cur.media,
        specs: patch.specs ? { ...cur.specs, ...patch.specs } : cur.specs,
        updatedAt: toIstIsoTimestamp(),
      };
      productsById.set(id, updated);
      syncProductToPhase3(updated);
      return updated;
    },
    listVariantsByProductId: async (productId) => productsById.get(productId)?.variants ?? [],
    findVariantById: async (variantId) => {
      for (const p of productsById.values()) {
        const found = p.variants.find((v) => v.id === variantId);
        if (found) return found;
      }
      return null;
    },
    findVariantBySku: async (sku) => {
      const norm = sku.toUpperCase();
      for (const p of productsById.values()) {
        const found = p.variants.find((v) => v.sku.toUpperCase() === norm);
        if (found) return found;
      }
      return null;
    },
    createVariant: async (input) => {
      const p = productsById.get(input.productId);
      if (!p) throw new NotFoundError('Product not found');
      const now = toIstIsoTimestamp();
      const v: AdminProductVariantRecord = {
        id: `var-${randomUUID().slice(0, 8)}`,
        productId: p.id,
        sku: input.sku,
        size: input.size,
        colorName: input.colorName,
        colorHex: input.colorHex,
        stockQty: input.stockQty,
        lowStockThreshold: input.lowStockThreshold,
        priceOverrideInr: input.priceOverrideInr,
        active: input.active,
        createdAt: now,
        updatedAt: now,
      };
      p.variants.push(v);
      syncProductToPhase3(p);
      return v;
    },
    updateVariant: async (variantId, patch) => {
      for (const p of productsById.values()) {
        const idx = p.variants.findIndex((v) => v.id === variantId);
        if (idx >= 0) {
          const updated: AdminProductVariantRecord = {
            ...p.variants[idx]!,
            ...patch,
            updatedAt: toIstIsoTimestamp(),
          };
          p.variants[idx] = updated;
          syncProductToPhase3(p);
          return updated;
        }
      }
      return null;
    },
    listImagesByProductId: async (productId) => productsById.get(productId)?.images ?? [],
    addImage: async (input) => {
      const p = productsById.get(input.productId);
      if (!p) throw new NotFoundError('Product not found');
      if (input.isPrimary) {
        p.images.forEach((img) => {
          img.isPrimary = false;
        });
      }
      const img: AdminProductImageRecord = {
        id: `img-${randomUUID().slice(0, 8)}`,
        productId: p.id,
        publicId: input.publicId,
        url: input.url,
        alt: input.alt,
        isPrimary: input.isPrimary || p.images.length === 0,
        sortOrder: input.sortOrder,
        variantType: input.variantType,
        createdAt: toIstIsoTimestamp(),
      };
      p.images.push(img);
      return img;
    },
    reorderImages: async (productId, orderedIds) => {
      const p = productsById.get(productId);
      if (!p) throw new NotFoundError('Product not found');
      const map = new Map(p.images.map((i) => [i.id, i]));
      p.images = orderedIds
        .map((id, idx) => {
          const item = map.get(id);
          return item ? { ...item, sortOrder: idx } : null;
        })
        .filter((x): x is AdminProductImageRecord => x !== null);
      return p.images;
    },
    setPrimaryImage: async (productId, imageId) => {
      const p = productsById.get(productId);
      if (!p) throw new NotFoundError('Product not found');
      p.images = p.images.map((img) => ({ ...img, isPrimary: img.id === imageId }));
      return p.images;
    },
    removeImage: async (productId, imageId) => {
      const p = productsById.get(productId);
      if (!p) return false;
      const before = p.images.length;
      p.images = p.images.filter((i) => i.id !== imageId);
      return p.images.length < before;
    },
  };

  const mediaProvider: MediaStorageProviderPort & { getCloudName?: () => string } = {
    isConfigured: () => mediaConfigured,
    getCloudName: () => 'videya-test-cloud',
    createUploadSignature: async (input) => ({
      provider: 'cloudinary',
      cloudName: 'videya-test-cloud',
      apiKey: 'test-cloudinary-key',
      timestamp: 1765000000,
      folder: `videya/${input.folder}`,
      publicId: `${input.publicIdPrefix ?? input.folder}-abc123`,
      resourceType: input.resourceType,
      signature: 'mock-sha1-signature',
      uploadUrl: `https://api.cloudinary.com/v1_1/videya-test-cloud/${input.resourceType}/upload`,
    }),
  };

  const adminInventoryRepo: AdminInventoryRepositoryPort = {
    isConfigured: () => true,
    listVariantsSummary: async (filter) => {
      const rows: InventoryVariantSummaryDto[] = [];
      for (const p of productsById.values()) {
        if (filter.productId && p.id !== filter.productId) continue;
        for (const v of p.variants) {
          if (filter.search) {
            const q = filter.search.toLowerCase();
            if (
              !v.sku.toLowerCase().includes(q) &&
              !p.name.toLowerCase().includes(q) &&
              !p.skuPrefix.toLowerCase().includes(q)
            ) {
              continue;
            }
          }
          const outOfStock = v.stockQty === 0;
          const lowStock = v.stockQty > 0 && v.stockQty <= v.lowStockThreshold;
          if (filter.outOfStockOnly && !outOfStock) continue;
          if (filter.lowStockOnly && v.stockQty > v.lowStockThreshold) continue;
          rows.push({
            variantId: v.id,
            productId: p.id,
            productName: p.name,
            skuPrefix: p.skuPrefix,
            category: p.category,
            productStatus: p.status,
            sku: v.sku,
            size: v.size,
            colorName: v.colorName,
            stockQty: v.stockQty,
            reservedQty: 0,
            availableQty: v.stockQty,
            lowStockThreshold: v.lowStockThreshold,
            lowStock,
            outOfStock,
            active: v.active,
            updatedAt: v.updatedAt,
          });
        }
      }
      const start = (filter.page - 1) * filter.limit;
      return { items: rows.slice(start, start + filter.limit), total: rows.length };
    },
    adjustVariantStockAtomic: async (input: AdjustInventoryInput) => {
      if (input.idempotencyKey) {
        const existing = inventoryIdempotency.get(input.idempotencyKey);
        if (existing) {
          if (existing.variantId !== input.variantId) {
            throw new ConflictError('Idempotency key reused across different variants.', 'IDEMPOTENCY_CONFLICT');
          }
          const mv = stockMovements.find((m) => m.id === existing.movementId)!;
          const summary = (await adminInventoryRepo.listVariantsSummary({ page: 1, limit: 500 })).items.find(
            (x) => x.variantId === input.variantId
          )!;
          return { variant: summary, movement: mv, replayed: true };
        }
      }

      for (const p of productsById.values()) {
        const variant = p.variants.find((v) => v.id === input.variantId);
        if (variant) {
          const beforeQty = variant.stockQty;
          const afterQty =
            input.newQty !== undefined ? input.newQty : beforeQty + (input.deltaQty ?? 0);
          if (afterQty < 0) {
            throw new ValidationError(
              `Stock adjustment would result in negative stock (${afterQty}).`,
              { variantId: variant.id, beforeQty, afterQty }
            );
          }
          const deltaQty = afterQty - beforeQty;
          variant.stockQty = afterQty;
          if (input.lowStockThreshold !== undefined) {
            variant.lowStockThreshold = input.lowStockThreshold;
          }
          variant.updatedAt = toIstIsoTimestamp();
          syncProductToPhase3(p);

          const mv: StockMovementRecord = {
            id: `mv-${randomUUID().slice(0, 8)}`,
            productId: p.id,
            productName: p.name,
            variantId: variant.id,
            variantSku: variant.sku,
            size: variant.size,
            movementType: input.movementType ?? 'ADMIN_ADJUSTMENT',
            deltaQty,
            beforeQty,
            afterQty,
            reason: input.reason,
            referenceType: 'admin_adjustment',
            referenceId: null,
            adminId: input.adminId,
            adminName: input.adminName,
            adminRole: input.adminRole,
            idempotencyKey: input.idempotencyKey ?? null,
            timestamp: toIstIsoTimestamp(),
          };
          stockMovements.unshift(mv);
          if (input.idempotencyKey) {
            inventoryIdempotency.set(input.idempotencyKey, {
              variantId: variant.id,
              movementId: mv.id,
            });
          }

          return {
            variant: {
              variantId: variant.id,
              productId: p.id,
              productName: p.name,
              skuPrefix: p.skuPrefix,
              category: p.category,
              productStatus: p.status,
              sku: variant.sku,
              size: variant.size,
              colorName: variant.colorName,
              stockQty: variant.stockQty,
              reservedQty: 0,
              availableQty: variant.stockQty,
              lowStockThreshold: variant.lowStockThreshold,
              lowStock: variant.stockQty > 0 && variant.stockQty <= variant.lowStockThreshold,
              outOfStock: variant.stockQty === 0,
              active: variant.active,
              updatedAt: variant.updatedAt,
            },
            movement: mv,
            replayed: false,
          };
        }
      }
      throw new NotFoundError(`Variant "${input.variantId}" was not found.`);
    },
    listStockMovements: async (filter) => {
      let items = [...stockMovements];
      if (filter.productId) items = items.filter((m) => m.productId === filter.productId);
      if (filter.variantId) items = items.filter((m) => m.variantId === filter.variantId);
      if (filter.sku) {
        const q = filter.sku.toLowerCase();
        items = items.filter((m) => m.variantSku.toLowerCase().includes(q));
      }
      const start = (filter.page - 1) * filter.limit;
      return { items: items.slice(start, start + filter.limit), total: items.length };
    },
  };

  const adminOrdersRepo: AdminOrdersRepositoryPort = {
    isConfigured: () => true,
    listOrders: async (filter) => {
      let items = Array.from(phase4.ordersById.values());
      if (filter.status) items = items.filter((o) => o.orderStatus === filter.status);
      if (filter.paymentStatus) items = items.filter((o) => o.paymentStatus === filter.paymentStatus);
      if (filter.dateRange) {
        items = items.filter((o) => isTimestampInIstRange(o.createdAt, filter.dateRange!));
      }
      if (filter.search) {
        const q = filter.search.toLowerCase();
        items = items.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(q) ||
            o.shippingAddress.fullName.toLowerCase().includes(q) ||
            o.shippingAddress.mobileNumber.includes(q)
        );
      }
      items.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const start = (filter.page - 1) * filter.limit;
      return { items: items.slice(start, start + filter.limit), total: items.length };
    },
    findOrderById: async (idOrNumber) => {
      const direct = phase4.ordersById.get(idOrNumber);
      if (direct) return direct;
      return (
        Array.from(phase4.ordersById.values()).find((o) => o.orderNumber === idOrNumber) ?? null
      );
    },
    updateOrderTrackingAndDelivery: async (params) => {
      const order = phase4.ordersById.get(params.orderId);
      if (!order) throw new NotFoundError('Order not found');
      const updated: OrderRecord = {
        ...order,
        trackingNumber: params.trackingNumber,
        courierName: params.courierName,
        deliveryOtpVerifiedAt:
          params.deliveryOtpVerifiedAt !== undefined
            ? params.deliveryOtpVerifiedAt
            : order.deliveryOtpVerifiedAt,
        deliveryOtpStatus: params.deliveryCompleted ? 'delivery_completed' : order.deliveryOtpStatus,
        updatedAt: toIstIsoTimestamp(),
      };
      phase4.ordersById.set(order.id, updated);
      return updated;
    },
    listShipments: async (filter) => {
      const merged = new Map<string, AdminShipmentRecord>();
      for (const s of shipmentsByOrderId.values()) merged.set(s.id, s);
      for (const s of allShipments) merged.set(s.id, s);
      let items = Array.from(merged.values()).sort((a, b) =>
        b.createdAt.localeCompare(a.createdAt)
      );
      if (filter.orderId) items = items.filter((s) => s.orderId === filter.orderId);
      if (filter.deliveryStatus) {
        items = items.filter((s) => s.deliveryStatus === filter.deliveryStatus);
      }
      const start = (filter.page - 1) * filter.limit;
      return { items: items.slice(start, start + filter.limit), total: items.length };
    },
    findShipmentByOrderId: async (orderId) => {
      for (let i = allShipments.length - 1; i >= 0; i -= 1) {
        const s = allShipments[i];
        if (s && s.orderId === orderId && s.dispatchStatus !== 'cancelled') {
          return s;
        }
      }
      const fallback = shipmentsByOrderId.get(orderId);
      if (fallback && fallback.dispatchStatus !== 'cancelled') {
        return fallback;
      }
      return null;
    },
    findShipmentByAwb: async (awbCode) =>
      allShipments.find((s) => s.awbCode === awbCode) ??
      Array.from(shipmentsByOrderId.values()).find((s) => s.awbCode === awbCode) ??
      null,
    createShipmentRecord: async (input) => {
      const hasActiveForOrder = allShipments.some(
        (s) => s.orderId === input.orderId && s.dispatchStatus !== 'cancelled'
      );
      if (hasActiveForOrder && input.dispatchStatus !== 'cancelled') {
        throw new ConflictError(
          `An active shipment already exists for order ${input.orderNumber}.`,
          'DUPLICATE_ACTIVE_SHIPMENT'
        );
      }
      if (allShipments.some((s) => s.awbCode === input.awbCode)) {
        throw new ConflictError(
          `Shipment with AWB "${input.awbCode}" already exists.`,
          'DUPLICATE_ACTIVE_SHIPMENT'
        );
      }

      const now = toIstIsoTimestamp();
      const rec: AdminShipmentRecord = {
        id: `shp-${randomUUID().slice(0, 8)}`,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        provider: input.provider,
        providerShipmentId: input.providerShipmentId,
        courierName: input.courierName,
        awbCode: input.awbCode,
        trackingNumber: input.trackingNumber,
        trackingUrl: input.trackingUrl,
        dispatchStatus: input.dispatchStatus,
        deliveryStatus: input.deliveryStatus,
        verifiedDeliveryAt: null,
        createdAt: now,
        updatedAt: now,
      };
      allShipments.push(rec);
      shipmentsByOrderId.set(input.orderId, rec);
      return rec;
    },
    updateShipmentStatus: async (params) => {
      for (let i = 0; i < allShipments.length; i += 1) {
        const s = allShipments[i];
        if (s && s.id === params.shipmentId) {
          const nextDispatch = params.dispatchStatus ?? s.dispatchStatus;
          if (
            nextDispatch !== 'cancelled' &&
            allShipments.some(
              (other) =>
                other.id !== s.id &&
                other.orderId === s.orderId &&
                other.dispatchStatus !== 'cancelled'
            )
          ) {
            throw new ConflictError(
              'An active shipment already exists for this order.',
              'DUPLICATE_ACTIVE_SHIPMENT'
            );
          }
          const updated: AdminShipmentRecord = {
            ...s,
            dispatchStatus: nextDispatch,
            deliveryStatus: params.deliveryStatus,
            verifiedDeliveryAt: params.verifiedDeliveryAt ?? s.verifiedDeliveryAt,
            updatedAt: toIstIsoTimestamp(),
          };
          allShipments[i] = updated;
          shipmentsByOrderId.set(s.orderId, updated);
          return updated;
        }
      }
      throw new NotFoundError('Shipment not found');
    },
    findRefundByOrderId: async (orderId) => {
      for (let i = allRefunds.length - 1; i >= 0; i -= 1) {
        const r = allRefunds[i];
        if (r && r.orderId === orderId) return r;
      }
      return null;
    },
    findRefundByCfPaymentId: async (cfPaymentId) => {
      for (let i = allRefunds.length - 1; i >= 0; i -= 1) {
        const r = allRefunds[i];
        if (r && r.cfPaymentId === cfPaymentId) return r;
      }
      return null;
    },
    listRefundsByOrderId: async (orderId) => allRefunds.filter((r) => r.orderId === orderId),
    createRefundRecord: async (input) => {
      const isActiveStatus = input.status === 'pending' || input.status === 'completed';
      if (allRefunds.some((r) => r.refundId === input.refundId)) {
        throw new ConflictError(
          `Refund ID ${input.refundId} already exists.`,
          'DUPLICATE_ACTIVE_REFUND'
        );
      }
      if (
        input.outboxDedupKey &&
        allRefunds.some((r) => r.outboxDedupKey === input.outboxDedupKey)
      ) {
        throw new ConflictError(
          `Outbox deduplication key ${input.outboxDedupKey} already processed.`,
          'DUPLICATE_ACTIVE_REFUND'
        );
      }
      if (isActiveStatus) {
        if (input.cfPaymentId) {
          const cfCollision = allRefunds.some(
            (r) =>
              r.cfPaymentId === input.cfPaymentId &&
              (r.status === 'pending' || r.status === 'completed')
          );
          if (cfCollision) {
            throw new ConflictError(
              `An active refund already exists for payment ${input.cfPaymentId}.`,
              'DUPLICATE_ACTIVE_REFUND'
            );
          }
        } else {
          const unlinkedCollision = allRefunds.some(
            (r) =>
              r.orderId === input.orderId &&
              !r.cfPaymentId &&
              (r.status === 'pending' || r.status === 'completed')
          );
          if (unlinkedCollision) {
            throw new ConflictError(
              `An active unlinked refund already exists for order ${input.orderNumber}.`,
              'DUPLICATE_ACTIVE_REFUND'
            );
          }
        }
      }

      const rec: AdminOrderRefundRecord = {
        id: `rf-${randomUUID().slice(0, 8)}`,
        orderId: input.orderId,
        orderNumber: input.orderNumber,
        gatewayOrderRef: input.gatewayOrderRef,
        refundId: input.refundId,
        cfRefundId: input.cfRefundId,
        cfPaymentId: input.cfPaymentId ?? null,
        outboxDedupKey: input.outboxDedupKey ?? null,
        amountPaise: input.amountPaise,
        status: input.status,
        reason: input.reason,
        initiatedByAdminId: input.initiatedByAdminId,
        createdAt: toIstIsoTimestamp(),
      };
      allRefunds.push(rec);
      refundsByOrderId.set(input.orderId, rec);
      return rec;
    },
    recordCourierWebhookEventIfNew: async (input) => {
      const compositeKey = `${input.provider}:${input.eventKey}`;
      if (courierWebhookEvents.has(compositeKey)) {
        return { inserted: false };
      }
      courierWebhookEvents.add(compositeKey);
      return { inserted: true };
    },
    processShiprocketForwardWebhookAtomic: async (input) => {
      const shipmentIdx = allShipments.findIndex((s) => s.awbCode === input.awbCode);
      const shipment =
        shipmentIdx >= 0
          ? allShipments[shipmentIdx]!
          : Array.from(shipmentsByOrderId.values()).find((s) => s.awbCode === input.awbCode);
      if (!shipment) {
        throw new NotFoundError(`Shipment with AWB "${input.awbCode}" was not found.`);
      }

      const order = phase4.ordersById.get(shipment.orderId);
      if (!order) {
        throw new NotFoundError(`Order "${shipment.orderId}" was not found.`);
      }

      const eventRank: Record<AdminShipmentDeliveryStatus, number> = {
        not_shipped: 0,
        in_transit: 1,
        out_for_delivery: 2,
        delivered: 3,
        rto: 3,
      };

      const targetOrderStatus: InternalOrderStatus =
        input.event === 'in_transit'
          ? 'shipped'
          : input.event === 'out_for_delivery'
            ? 'out_for_delivery'
            : input.event === 'delivered'
              ? 'delivered'
              : 'returned';

      const dedupeKey = `shiprocket:${input.eventKey}`;
      if (
        courierWebhookEvents.has(dedupeKey) ||
        eventRank[input.event] <= eventRank[shipment.deliveryStatus] ||
        order.orderStatus === targetOrderStatus
      ) {
        return {
          processed: false,
          reason: 'stale_or_duplicate',
          shipment: structuredClone(shipment),
          order: structuredClone(order),
        };
      }

      const otpPermittedForDelivery =
        order.deliveryOtpStatus === 'otp_verified' ||
        order.deliveryOtpStatus === 'delivery_completed' ||
        order.deliveryOtpStatus === 'unavailable';

      if (input.event === 'delivered' && !otpPermittedForDelivery) {
        courierWebhookEvents.add(dedupeKey);
        return {
          processed: false,
          reason: 'delivery_otp_pending',
          shipment: structuredClone(shipment),
          order: structuredClone(order),
        };
      }

      assertValidOrderTransition(order.orderStatus, targetOrderStatus);

      const updatedShipment: AdminShipmentRecord = {
        ...shipment,
        deliveryStatus: input.event,
        verifiedDeliveryAt:
          input.event === 'delivered' ? input.eventTimestamp : shipment.verifiedDeliveryAt,
        updatedAt: toIstIsoTimestamp(),
      };
      if (shipmentIdx >= 0) {
        allShipments[shipmentIdx] = updatedShipment;
      }
      shipmentsByOrderId.set(shipment.orderId, updatedShipment);

      let updatedOrder: OrderRecord;
      if (
        input.event === 'rto' &&
        order.paymentMethod === 'cod' &&
        order.paymentStatus === 'pending'
      ) {
        const released = await phase4.deps.orderRepo.releaseCodOrderReservationsAtomic({
          orderId: order.id,
          releaseReason: 'rto',
          nextOrderStatus: 'returned',
          trackingEvent: {
            ...input.trackingEvent,
            description: 'Verified Shiprocket RTO update for unpaid COD order; stock & coupon released.',
            locationOrHub: input.location ?? shipment.courierName,
          },
        });
        updatedOrder = released.order;
      } else {
        order.orderStatus = targetOrderStatus;
        order.trackingNumber = shipment.trackingNumber;
        order.courierName = shipment.courierName;
        if (input.event === 'delivered') {
          order.deliveryOtpStatus = 'delivery_completed';
          order.deliveryOtpVerifiedAt = order.deliveryOtpVerifiedAt ?? input.eventTimestamp;
        }
        order.timeline = [
          ...(order.timeline ?? []).filter((ev) => ev.key !== input.trackingEvent.key),
          {
            ...input.trackingEvent,
            locationOrHub: input.location ?? shipment.courierName,
          },
        ];
        order.updatedAt = input.eventTimestamp;
        updatedOrder = structuredClone(order);
      }

      courierWebhookEvents.add(dedupeKey);
      return {
        processed: true,
        shipment: structuredClone(updatedShipment),
        order: updatedOrder,
      };
    },
  };

  const adminCollectionsRepo: AdminCollectionsRepositoryPort = {
    isConfigured: () => true,
    listCollections: async () =>
      Array.from(collectionsById.values()).sort((a, b) => a.sortOrder - b.sortOrder),
    findCollectionById: async (id) => collectionsById.get(id) ?? null,
    findCollectionBySlug: async (slug) =>
      Array.from(collectionsById.values()).find((c) => c.slug === slug) ?? null,
    createCollection: async (input) => {
      const now = toIstIsoTimestamp();
      const rec: AdminCollectionRecord = {
        ...input,
        id: `col-${randomUUID().slice(0, 8)}`,
        createdAt: now,
        updatedAt: now,
      };
      collectionsById.set(rec.id, rec);
      return rec;
    },
    updateCollection: async (id, patch) => {
      const cur = collectionsById.get(id);
      if (!cur) return null;
      const updated = { ...cur, ...patch, updatedAt: toIstIsoTimestamp() };
      collectionsById.set(id, updated);
      return updated;
    },
    listDrops: async () => Array.from(dropsById.values()),
    findDropById: async (id) => dropsById.get(id) ?? null,
    findDropByCode: async (code) =>
      Array.from(dropsById.values()).find((d) => d.code === code) ?? null,
    createDrop: async (input) => {
      const now = toIstIsoTimestamp();
      const rec: DropScheduleRecord = {
        ...input,
        id: `drp-${randomUUID().slice(0, 8)}`,
        createdAt: now,
        updatedAt: now,
      };
      dropsById.set(rec.id, rec);
      return rec;
    },
    updateDrop: async (id, patch) => {
      const cur = dropsById.get(id);
      if (!cur) return null;
      const updated: DropScheduleRecord = {
        ...cur,
        ...patch,
        phase: (patch.phase ?? cur.phase) as DropPhase,
        updatedAt: toIstIsoTimestamp(),
      };
      dropsById.set(id, updated);
      return updated;
    },
  };

  const adminPreOrdersRepo: AdminPreOrdersRepositoryPort = {
    isConfigured: () => true,
    listCampaigns: async () => Array.from(preOrdersById.values()),
    findCampaignById: async (id) => preOrdersById.get(id) ?? null,
    createCampaign: async (input) => {
      const now = toIstIsoTimestamp();
      const rec: PreOrderCampaignRecord = {
        ...input,
        id: `pre-${randomUUID().slice(0, 8)}`,
        reservedQty: 0,
        fulfilledQty: 0,
        pendingQty: 0,
        createdAt: now,
        updatedAt: now,
      };
      preOrdersById.set(rec.id, rec);
      return rec;
    },
    updateCampaign: async (id, patch) => {
      const cur = preOrdersById.get(id);
      if (!cur) return null;
      const updated: PreOrderCampaignRecord = {
        ...cur,
        ...patch,
        updatedAt: toIstIsoTimestamp(),
      };
      preOrdersById.set(id, updated);
      return updated;
    },
    listCustomersByCampaignId: async (preOrderId) =>
      preOrderCustomers.filter((c) => c.preOrderId === preOrderId),
    reservePreOrderAtomic: async (input) => {
      const campaign = preOrdersById.get(input.preOrderId);
      if (!campaign) throw new NotFoundError('Pre-order not found');

      if (
        preOrderCustomers.some(
          (c) => c.preOrderId === campaign.id && c.orderNumber === input.orderNumber
        )
      ) {
        throw new ConflictError(
          `Order ${input.orderNumber} already holds a reservation for this pre-order campaign.`,
          'DUPLICATE_PREORDER_RESERVATION'
        );
      }

      if (input.idempotencyKey && preOrderIdempotencyKeys.has(input.idempotencyKey)) {
        throw new ConflictError(
          `Duplicate pre-order reservation idempotency key "${input.idempotencyKey}".`,
          'DUPLICATE_PREORDER_RESERVATION'
        );
      }

      if (campaign.reservedQty + input.quantity > campaign.maxQuantityLimit) {
        throw new ConflictError('Pre-order allocation exceeded.', 'PREORDER_ALLOCATION_EXCEEDED');
      }
      campaign.reservedQty += input.quantity;
      campaign.pendingQty += input.quantity;
      if (campaign.reservedQty >= campaign.maxQuantityLimit) {
        campaign.status = 'Sold Out';
      }
      campaign.updatedAt = toIstIsoTimestamp();
      if (input.idempotencyKey) {
        preOrderIdempotencyKeys.add(input.idempotencyKey);
      }

      const reservation: PreOrderCustomerRecord = {
        id: `prc-${randomUUID().slice(0, 8)}`,
        preOrderId: campaign.id,
        orderNumber: input.orderNumber,
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        size: input.size,
        quantity: input.quantity,
        reservedAtIst: input.reservedAtIst,
        fulfillmentStatus: 'reserved',
      };
      preOrderCustomers.push(reservation);
      return { campaign: { ...campaign }, reservation };
    },
  };

  const adminFinanceRepo: AdminFinanceRepositoryPort = {
    isConfigured: () => true,
    loadDatasetForRange: async (range) => {
      const matchingOrders: OrderFinanceSourceRow[] = Array.from(phase4.ordersById.values())
        .filter((o) => isTimestampInIstRange(o.createdAt, range))
        .map((o) => ({
          orderId: o.id,
          orderNumber: o.orderNumber,
          createdAt: o.createdAt,
          customerName: o.shippingAddress.fullName,
          orderStatus: o.orderStatus,
          paymentStatus: o.paymentStatus,
          paymentMethod: o.paymentMethod,
          productSubtotalPaise: o.billing.productSubtotalPaise,
          productDiscountPaise: o.billing.productDiscountPaise,
          couponDiscountPaise: o.billing.couponDiscountPaise,
          deliveryFeePaise: o.billing.deliveryFeePaise,
          packagingFeePaise: o.billing.packagingFeePaise,
          otherFeePaise: o.billing.otherFeePaise,
          taxableAmountPaise: o.billing.taxableAmountPaise,
          cgstPaise: o.billing.cgstPaise,
          sgstPaise: o.billing.sgstPaise,
          igstPaise: o.billing.igstPaise,
          refundedPaise: o.paymentStatus === 'refunded' ? o.billing.finalPayablePaise : 0,
          finalPayablePaise: o.billing.finalPayablePaise,
          gstSnapshotVerified: o.billing.taxableAmountPaise >= 0,
          actualCourierExpensePaise: courierExpensesByOrderId.get(o.id) ?? null,
          items: o.items.map((it) => {
            const p = productsById.get(it.productId);
            const hasUnitCost = unitCostsByProductId.has(it.productId);
            return {
              productId: it.productId,
              name: it.title,
              skuPrefix: p?.skuPrefix ?? it.sku,
              category: p?.category ?? 'outerwear',
              imageUrl: p?.media.frontImage ?? null,
              quantity: it.quantity,
              grossSalesPaise: it.unitMrpPaise * it.quantity,
              discountsPaise:
                it.unitDiscountPaise * it.quantity + it.couponDiscountAllocatedPaise,
              netSalesPaise: it.netLineAmountPaise,
              gstPaise: it.totalTaxPaise,
              unitCostPaise: hasUnitCost
                ? (unitCostsByProductId.get(it.productId) ?? null)
                : p?.costPriceInr != null
                  ? p.costPriceInr * 100
                  : null,
              returnQty: o.orderStatus === 'returned' ? it.quantity : 0,
            };
          }),
        }));

      const rangeExpenses = expenses.filter(
        (e) => e.expenseDateIst >= range.startDateIst && e.expenseDateIst <= range.endDateIst
      );
      const rangeCreditNotes = creditNotes.filter((cn) => isTimestampInIstRange(cn.issuedAt, range));

      return {
        range,
        orders: matchingOrders,
        creditNotes: rangeCreditNotes,
        expenses: rangeExpenses,
      };
    },
    listExpenses: async (range) =>
      expenses.filter(
        (e) => e.expenseDateIst >= range.startDateIst && e.expenseDateIst <= range.endDateIst
      ),
    createExpense: async (input) => {
      const rec: FinancialExpenseRecord = {
        id: `exp-${randomUUID().slice(0, 8)}`,
        expenseDateIst: input.expenseDateIst,
        category: input.category,
        amountPaise: input.amountPaise,
        source: input.source,
        recordingStatus: input.recordingStatus,
        referenceId: input.referenceId ?? null,
        explanation: input.explanation,
        createdByAdminId: input.createdByAdminId,
        createdAt: toIstIsoTimestamp(),
      };
      expenses.push(rec);
      return rec;
    },
  };

  const dashboardDataSource: DashboardDataSourcePort = {
    isConfigured: () => true,
    loadDashboardSnapshot: async (range) => {
      const dataset = await adminFinanceRepo.loadDatasetForRange(range);
      const orders = Array.from(phase4.ordersById.values()).filter((o) =>
        isTimestampInIstRange(o.createdAt, range)
      );
      let grossSalesPaise = 0;
      let netRevenuePaise = 0;
      for (const o of dataset.orders) {
        if (o.orderStatus !== 'cancelled' && o.orderStatus !== 'failed') {
          grossSalesPaise += o.productSubtotalPaise;
          netRevenuePaise += o.finalPayablePaise - o.refundedPaise;
        }
      }

      const inv = await adminInventoryRepo.listVariantsSummary({ page: 1, limit: 1000 });
      const activeProducts = Array.from(productsById.values()).filter(
        (p) => p.status === 'published'
      ).length;
      const lowStockAlerts = inv.items
        .filter((v) => v.lowStock || v.outOfStock)
        .map((v) => ({
          productId: v.productId,
          productName: v.productName,
          variantId: v.variantId,
          sku: v.sku,
          size: v.size,
          stockQty: v.stockQty,
          lowStockThreshold: v.lowStockThreshold,
          status: (v.outOfStock ? 'out_of_stock' : 'low_stock') as 'out_of_stock' | 'low_stock',
        }));

      let cogsComplete = dataset.orders.length > 0;
      let cogsPaise = 0;
      for (const o of dataset.orders) {
        if (o.orderStatus === 'cancelled' || o.orderStatus === 'failed') continue;
        for (const it of o.items) {
          if (it.unitCostPaise === null) cogsComplete = false;
          else cogsPaise += it.unitCostPaise * it.quantity;
        }
      }
      const expensesComplete =
        dataset.expenses.length > 0 &&
        dataset.expenses.every((e) => e.amountPaise !== null && e.recordingStatus === 'Recorded');
      const shippingCostPaise = dataset.expenses
        .filter((e) => e.category === 'courier_shiprocket')
        .reduce((s, e) => s + (e.amountPaise ?? 0), 0);
      const otherExpPaise = dataset.expenses
        .filter((e) => e.category !== 'courier_shiprocket')
        .reduce((s, e) => s + (e.amountPaise ?? 0), 0);

      const estimatedGrossProfitPaise =
        cogsComplete && expensesComplete
          ? netRevenuePaise - cogsPaise - shippingCostPaise - otherExpPaise
          : null;

      return {
        orderMetrics: {
          totalOrders: orders.length,
          pendingOrders: orders.filter((o) => o.orderStatus === 'payment_pending').length,
          confirmedOrders: orders.filter((o) => o.orderStatus === 'confirmed').length,
          shippedOrders: orders.filter((o) => o.orderStatus === 'shipped').length,
          deliveredOrders: orders.filter((o) => o.orderStatus === 'delivered').length,
          cancelledOrders: orders.filter((o) => o.orderStatus === 'cancelled').length,
          grossSalesInr: Math.round(grossSalesPaise) / 100,
          netRevenueInr: Math.round(netRevenuePaise) / 100,
        },
        catalogMetrics: {
          activeProducts,
          lowStockVariants: inv.items.filter((v) => v.lowStock).length,
          outOfStockVariants: inv.items.filter((v) => v.outOfStock).length,
          lowStockAlerts,
        },
        campaignMetrics: {
          activePreOrders: Array.from(preOrdersById.values()).filter((p) => p.enabled).length,
          upcomingDrops: Array.from(dropsById.values()).filter((d) => d.phase === 'upcoming').length,
          liveDrops: Array.from(dropsById.values()).filter((d) => d.phase === 'live').length,
        },
        financialCosts: {
          cogsComplete,
          expensesComplete,
          productCostInr: cogsComplete ? Math.round(cogsPaise) / 100 : null,
          shippingCostInr: expensesComplete ? Math.round(shippingCostPaise) / 100 : null,
          otherExpensesInr: expensesComplete ? Math.round(otherExpPaise) / 100 : null,
          estimatedGrossProfitInr:
            estimatedGrossProfitPaise !== null ? Math.round(estimatedGrossProfitPaise) / 100 : null,
          costCoverageNote:
            cogsComplete && expensesComplete
              ? 'Full COGS and expense reconciliation available.'
              : 'Cost/profit metrics pending complete COGS & expense reconciliation.',
        },
        trends: [{ label: range.endDateIst, ordersCount: orders.length, revenueInr: Math.round(netRevenuePaise) / 100 }],
        bestSelling: [],
      };
    },
  };

  return {
    deps: {
      adminCatalogRepo,
      mediaProvider,
      dashboardDataSource,
      adminInventoryRepo,
      adminOrdersRepo,
      adminCollectionsRepo,
      adminPreOrdersRepo,
      adminFinanceRepo,
    },
    categoriesById,
    productsById,
    stockMovements,
    shipmentsByOrderId,
    allShipments,
    refundsByOrderId,
    allRefunds,
    courierWebhookEvents,
    collectionsById,
    dropsById,
    preOrdersById,
    preOrderCustomers,
    expenses,
    creditNotes,
    unitCostsByProductId,
    courierExpensesByOrderId,
    setShippingProviderConfigured: (val) => {
      shippingConfigured = val;
    },
    setPaymentProviderRefundsConfigured: (val) => {
      refundConfigured = val;
    },
    setNextRefundStatus: (status) => {
      nextRefundStatus = status;
    },
    setShiprocketWebhookToken: (token) => {
      shiprocketWebhookToken = token;
    },
    getShiprocketCreateCalls: () => shiprocketCreateCalls,
    getCashfreeRefundCalls: () => cashfreeRefundCalls,
    getLastShiprocketRawBody: () => lastShiprocketRawBody,
  };
}
