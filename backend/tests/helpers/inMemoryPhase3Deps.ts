import { randomUUID } from 'node:crypto';
import { ConflictError } from '../../src/utils/errors.js';
import type { CartRepositoryPort } from '../../src/modules/cart/ports.js';
import type { CartItemRecord } from '../../src/modules/cart/types.js';
import type { CatalogRepositoryPort } from '../../src/modules/catalog/ports.js';
import type { CatalogProductRecord, CatalogVariantRecord } from '../../src/modules/catalog/types.js';
import type {
  CreateCustomerAddressData,
  CustomerAddressRepositoryPort,
  UpdateCustomerAddressData,
} from '../../src/modules/customer-addresses/ports.js';
import type { CustomerAddressRecord } from '../../src/modules/customer-addresses/types.js';
import type { Phase3Dependencies } from '../../src/routes/index.js';

export type TestCatalogRecordWithConfidential = CatalogProductRecord & {
  cost_price_inr?: number;
  costPriceInr?: number;
  supplierNotes?: string;
};

export interface InMemoryPhase3Harness {
  deps: Phase3Dependencies;
  productsById: Map<string, TestCatalogRecordWithConfidential>;
  addressesById: Map<string, CustomerAddressRecord>;
  cartItemsById: Map<string, CartItemRecord>;
  seedDefaultCatalog(): void;
}

/**
 * Test-only in-memory Phase 3 repositories kept strictly inside `tests/helpers/`.
 * Never shipped or referenced in `src/` runtime code.
 */
export function createInMemoryPhase3Harness(): InMemoryPhase3Harness {
  const productsById = new Map<string, TestCatalogRecordWithConfidential>();
  const addressesById = new Map<string, CustomerAddressRecord>();
  const cartItemsById = new Map<string, CartItemRecord>();

  const catalogRepo: CatalogRepositoryPort = {
    isConfigured: () => true,
    listPublishedProducts: async () =>
      Array.from(productsById.values()).filter((p) => p.status === 'published'),
    findPublishedByIdOrSlug: async (idOrSlug) => {
      const cleaned = idOrSlug.trim();
      for (const p of productsById.values()) {
        if (p.status === 'published' && (p.slug === cleaned || p.id === cleaned)) {
          return p;
        }
      }
      return null;
    },
    findProductByIdRaw: async (id) => productsById.get(id.trim()) ?? null,
    findVariantById: async (variantId) => {
      const cleaned = variantId.trim();
      for (const p of productsById.values()) {
        const match = p.variants.find((v) => v.id === cleaned);
        if (match) return match;
      }
      return null;
    },
  };

  let lastAddressTs = 0;
  const nextAddressIso = (): string => {
    lastAddressTs = Math.max(Date.now(), lastAddressTs + 1);
    return new Date(lastAddressTs).toISOString();
  };

  /**
   * Simulates PostgreSQL partial unique index `uq_customer_addresses_one_default`
   * (`UNIQUE (customer_id) WHERE is_default = true`), throwing SQLSTATE `23505` if violated.
   */
  const assertSingleDefaultConstraint = (customerId: string, targetAddressId?: string): void => {
    for (const addr of addressesById.values()) {
      if (addr.customerId === customerId && addr.isDefault && addr.id !== targetAddressId) {
        throw Object.assign(
          new ConflictError(
            'duplicate key value violates unique constraint "uq_customer_addresses_one_default"',
            'DEFAULT_ADDRESS_CONFLICT',
            { sqlState: '23505', constraint: 'uq_customer_addresses_one_default' }
          ),
          { sqlState: '23505', constraint: 'uq_customer_addresses_one_default' }
        );
      }
    }
  };

  const addressRepo: CustomerAddressRepositoryPort = {
    isConfigured: () => true,
    listByCustomerId: async (customerId) =>
      Array.from(addressesById.values()).filter((a) => a.customerId === customerId),
    findByIdForCustomer: async (addressId, customerId) => {
      const found = addressesById.get(addressId.trim());
      if (!found || found.customerId !== customerId) return null;
      return { ...found };
    },
    createAddress: async (customerId, input: CreateCustomerAddressData) => {
      if (input.isDefault) {
        assertSingleDefaultConstraint(customerId);
      }
      const now = nextAddressIso();
      const record: CustomerAddressRecord = {
        id: randomUUID(),
        customerId,
        ...input,
        createdAt: now,
        updatedAt: now,
      };
      addressesById.set(record.id, record);
      return { ...record };
    },
    updateAddressForCustomer: async (
      addressId,
      customerId,
      patch: UpdateCustomerAddressData
    ) => {
      const rec = addressesById.get(addressId.trim());
      if (!rec || rec.customerId !== customerId) return null;
      if (patch.isDefault === true) {
        assertSingleDefaultConstraint(customerId, rec.id);
      }
      for (const [key, value] of Object.entries(patch)) {
        if (value !== undefined) {
          if (key === 'landmark' && value === '') {
            delete rec.landmark;
          } else {
            (rec as unknown as Record<string, unknown>)[key] = value;
          }
        }
      }
      rec.updatedAt = nextAddressIso();
      return { ...rec };
    },
    unsetDefaultAddresses: async (customerId) => {
      const now = nextAddressIso();
      for (const addr of addressesById.values()) {
        if (addr.customerId === customerId && addr.isDefault) {
          addr.isDefault = false;
          addr.updatedAt = now;
        }
      }
    },
    deleteAddressForCustomer: async (addressId, customerId) => {
      const rec = addressesById.get(addressId.trim());
      if (!rec || rec.customerId !== customerId) return false;
      addressesById.delete(rec.id);
      return true;
    },
  };

  const cartRepo: CartRepositoryPort = {
    isConfigured: () => true,
    listItemsByCustomerId: async (customerId) =>
      Array.from(cartItemsById.values()).filter((item) => item.customerId === customerId),
    findItemByIdForCustomer: async (itemId, customerId) => {
      const found = cartItemsById.get(itemId.trim());
      if (!found || found.customerId !== customerId) return null;
      return found;
    },
    findItemByCustomerProductVariant: async (customerId, productId, variantId) => {
      for (const item of cartItemsById.values()) {
        if (
          item.customerId === customerId &&
          item.productId === productId &&
          item.variantId === variantId
        ) {
          return item;
        }
      }
      return null;
    },
    insertItem: async (customerId, productId, variantId, quantity) => {
      const now = new Date().toISOString();
      const record: CartItemRecord = {
        id: randomUUID(),
        customerId,
        productId,
        variantId,
        quantity,
        createdAt: now,
        updatedAt: now,
      };
      cartItemsById.set(record.id, record);
      return record;
    },
    updateItemQuantity: async (itemId, customerId, quantity) => {
      const rec = cartItemsById.get(itemId.trim());
      if (!rec || rec.customerId !== customerId) return null;
      rec.quantity = quantity;
      rec.updatedAt = new Date().toISOString();
      return rec;
    },
    deleteItemForCustomer: async (itemId, customerId) => {
      const rec = cartItemsById.get(itemId.trim());
      if (!rec || rec.customerId !== customerId) return false;
      cartItemsById.delete(rec.id);
      return true;
    },
    clearCartForCustomer: async (customerId) => {
      for (const [id, item] of cartItemsById.entries()) {
        if (item.customerId === customerId) {
          cartItemsById.delete(id);
        }
      }
    },
  };

  const seedDefaultCatalog = () => {
    const v1: CatalogVariantRecord = {
      id: 'var-coat-m-navy',
      productId: 'prod-vdy-01',
      sku: 'VDY-01-M-NVY',
      size: 'M',
      colorName: 'Midnight Navy',
      colorHex: '#134371',
      stockQty: 8,
      lowStockThreshold: 3,
      priceOverrideInr: null,
      active: true,
    };
    const v2: CatalogVariantRecord = {
      id: 'var-coat-l-navy',
      productId: 'prod-vdy-01',
      sku: 'VDY-01-L-NVY',
      size: 'L',
      colorName: 'Midnight Navy',
      colorHex: '#134371',
      stockQty: 2,
      lowStockThreshold: 3,
      priceOverrideInr: 19990,
      active: true,
    };
    const vInactive: CatalogVariantRecord = {
      id: 'var-coat-xl-disabled',
      productId: 'prod-vdy-01',
      sku: 'VDY-01-XL-DIS',
      size: 'XL',
      colorName: 'Midnight Navy',
      colorHex: '#134371',
      stockQty: 5,
      lowStockThreshold: 3,
      priceOverrideInr: null,
      active: false,
    };

    productsById.set('prod-vdy-01', {
      id: 'prod-vdy-01',
      slug: 'merino-double-breasted-coat',
      skuPrefix: 'VDY-01',
      title: 'Merino Double-Breasted Overcoat',
      subtitle: '620 GSM Virgin Wool & Cashmere Blend',
      fabricSpec: '620 GSM Virgin Wool',
      category: 'outerwear',
      collectionTags: ['winterwear', 'atelier-aw26'],
      priceInr: 18990,
      compareAtPriceInr: 22990,
      badge: 'NEW DROP',
      isNewDrop: true,
      isFeaturedDeal: true,
      status: 'published',
      createdAt: '2026-12-01T10:00:00.000Z',
      images: [
        {
          id: 'img-01',
          public_id: 'videya/outerwear/merino-coat-front',
          alt: 'Merino coat front view',
          is_primary: true,
          tone: 'navy',
          silhouette: 'coat',
        },
      ],
      variants: [v1, v2, vInactive],
      // Confidential admin-only properties intentionally attached to simulate raw DB object projection safety
      cost_price_inr: 6400,
      costPriceInr: 6400,
      supplierNotes: 'Confidential internal margin 66%',
    });

    productsById.set('prod-vdy-02', {
      id: 'prod-vdy-02',
      slug: 'cashmere-ribbed-turtleneck',
      skuPrefix: 'VDY-02',
      title: 'Cashmere Ribbed Turtleneck',
      subtitle: 'Heavyweight 4-Ply Mongolian Knit',
      fabricSpec: '420 GSM Cashmere Knit',
      category: 'knitwear',
      collectionTags: ['winterwear'],
      priceInr: 8990,
      compareAtPriceInr: 10990,
      isNewDrop: false,
      isFeaturedDeal: false,
      status: 'published',
      createdAt: '2026-12-03T10:00:00.000Z',
      images: [
        {
          id: 'img-02',
          public_id: 'videya/knitwear/cashmere-knit-front',
          alt: 'Cashmere turtleneck',
          is_primary: true,
          tone: 'ivory',
          silhouette: 'knit',
        },
      ],
      variants: [
        {
          id: 'var-knit-s-ivory',
          productId: 'prod-vdy-02',
          sku: 'VDY-02-S-IVR',
          size: 'S',
          colorName: 'Ivory',
          colorHex: '#F3EFEA',
          stockQty: 12,
          lowStockThreshold: 3,
          priceOverrideInr: null,
          active: true,
        },
        {
          id: 'var-knit-m-oos',
          productId: 'prod-vdy-02',
          sku: 'VDY-02-M-IVR',
          size: 'M',
          colorName: 'Ivory',
          colorHex: '#F3EFEA',
          stockQty: 0,
          lowStockThreshold: 3,
          priceOverrideInr: null,
          active: true,
        },
      ],
      cost_price_inr: 3100,
    });

    productsById.set('prod-vdy-draft', {
      id: 'prod-vdy-draft',
      slug: 'unreleased-prototype-parka',
      skuPrefix: 'VDY-99',
      title: 'Unreleased Prototype Parka',
      subtitle: 'Internal Draft Sample',
      fabricSpec: 'Technical Nylon',
      category: 'outerwear',
      collectionTags: ['winterwear'],
      priceInr: 24990,
      compareAtPriceInr: null,
      isNewDrop: true,
      isFeaturedDeal: true,
      status: 'draft',
      createdAt: '2026-12-05T10:00:00.000Z',
      images: [],
      variants: [
        {
          id: 'var-draft-m',
          productId: 'prod-vdy-draft',
          sku: 'VDY-99-M-BLK',
          size: 'M',
          colorName: 'Obsidian',
          colorHex: '#10141C',
          stockQty: 10,
          lowStockThreshold: 3,
          priceOverrideInr: null,
          active: true,
        },
      ],
      cost_price_inr: 8900,
    });

    productsById.set('prod-vdy-archived', {
      id: 'prod-vdy-archived',
      slug: 'archived-tailored-blazer',
      skuPrefix: 'VDY-00',
      title: 'Archived Tailored Blazer',
      subtitle: 'Discontinued Season 0',
      fabricSpec: 'Wool Gabardine',
      category: 'tailoring',
      collectionTags: [],
      priceInr: 15990,
      compareAtPriceInr: null,
      isNewDrop: false,
      isFeaturedDeal: false,
      status: 'archived',
      createdAt: '2026-10-01T10:00:00.000Z',
      images: [],
      variants: [
        {
          id: 'var-archived-l',
          productId: 'prod-vdy-archived',
          sku: 'VDY-00-L-BLK',
          size: 'L',
          colorName: 'Obsidian',
          colorHex: '#10141C',
          stockQty: 5,
          lowStockThreshold: 3,
          priceOverrideInr: null,
          active: true,
        },
      ],
    });
  };

  return {
    deps: {
      catalogRepo,
      addressRepo,
      cartRepo,
    },
    productsById,
    addressesById,
    cartItemsById,
    seedDefaultCatalog,
  };
}
