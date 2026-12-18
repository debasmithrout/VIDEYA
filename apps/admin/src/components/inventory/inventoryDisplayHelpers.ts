import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import type { AdminProduct, GarmentCategory, GarmentSize, ProductStatus } from '@/types/admin';

export const V1_BACKEND_INVENTORY_SIZES: GarmentSize[] = [
  'XXS',
  'XS',
  'S',
  'M',
  'L',
  'XL',
  'XXL',
  'XXXL',
];
export const V1_1_NUMERIC_INVENTORY_SIZES: GarmentSize[] = ['28', '30', '32', '34', '36'];
export const ACTIVE_INVENTORY_SIZES: GarmentSize[] = V1_ADMIN_SCOPE.enableNumericSizes
  ? [...V1_BACKEND_INVENTORY_SIZES, ...V1_1_NUMERIC_INVENTORY_SIZES]
  : V1_BACKEND_INVENTORY_SIZES;

export type VariantStockState = 'ok' | 'low' | 'oos';
export type InventorySortOption = 'attention_first' | 'qty_asc' | 'qty_desc' | 'sku_asc';

export interface InventorySkuRow {
  productId: string;
  productName: string;
  productCategory: GarmentCategory;
  productCollection: string;
  productStatus: ProductStatus;
  productFrontImage: string;
  variantId: string;
  sku: string;
  size: GarmentSize;
  colorName: string;
  colorHex: string;
  stockQty: number;
  lowStockThreshold: number;
  stockState: VariantStockState;
}

export function classifyVariantStock(
  stockQty: number,
  lowStockThreshold: number
): VariantStockState {
  if (stockQty <= 0) return 'oos';
  if (stockQty <= lowStockThreshold) return 'low';
  return 'ok';
}

export function flattenInventoryRows(products: AdminProduct[]): InventorySkuRow[] {
  const rows: InventorySkuRow[] = [];
  for (const product of products) {
    for (const variant of product.variants) {
      rows.push({
        productId: product.id,
        productName: product.name,
        productCategory: product.category,
        productCollection: product.collection,
        productStatus: product.status,
        productFrontImage: product.media.frontImage,
        variantId: variant.id,
        sku: variant.sku,
        size: variant.size,
        colorName: variant.colorName,
        colorHex: variant.colorHex,
        stockQty: variant.stockQty,
        lowStockThreshold: variant.lowStockThreshold,
        stockState: classifyVariantStock(variant.stockQty, variant.lowStockThreshold),
      });
    }
  }
  return rows;
}

export interface CategoryInventoryStat {
  category: GarmentCategory;
  units: number;
  skus: number;
  lowOrOosSkus: number;
}

export interface InventorySummaryStats {
  totalSkus: number;
  inStockSkus: number;
  lowStockSkus: number;
  outOfStockSkus: number;
  totalPhysicalUnits: number;
  distinctProducts: number;
  categoryBreakdown: CategoryInventoryStat[];
}

export function computeInventoryStats(
  products: AdminProduct[],
  rows: InventorySkuRow[]
): InventorySummaryStats {
  let inStockSkus = 0;
  let lowStockSkus = 0;
  let outOfStockSkus = 0;
  let totalPhysicalUnits = 0;
  const byCategory = new Map<GarmentCategory, CategoryInventoryStat>();

  for (const r of rows) {
    totalPhysicalUnits += r.stockQty;
    if (r.stockState === 'oos') outOfStockSkus += 1;
    else if (r.stockState === 'low') lowStockSkus += 1;
    else inStockSkus += 1;

    const prev = byCategory.get(r.productCategory) ?? {
      category: r.productCategory,
      units: 0,
      skus: 0,
      lowOrOosSkus: 0,
    };
    prev.units += r.stockQty;
    prev.skus += 1;
    if (r.stockState !== 'ok') prev.lowOrOosSkus += 1;
    byCategory.set(r.productCategory, prev);
  }

  return {
    totalSkus: rows.length,
    inStockSkus,
    lowStockSkus,
    outOfStockSkus,
    totalPhysicalUnits,
    distinctProducts: products.length,
    categoryBreakdown: Array.from(byCategory.values()).sort((a, b) => b.units - a.units),
  };
}

export interface InventoryFilterCriteria {
  query: string;
  stockFilter: 'all' | VariantStockState;
  sizeFilter: 'all' | GarmentSize;
  categoryFilter: 'all' | GarmentCategory;
  sort: InventorySortOption;
}

export function filterAndSortInventoryRows(
  rows: InventorySkuRow[],
  criteria: InventoryFilterCriteria
): InventorySkuRow[] {
  const q = criteria.query.trim().toLowerCase();

  const filtered = rows.filter((row) => {
    if (criteria.stockFilter !== 'all' && row.stockState !== criteria.stockFilter) {
      return false;
    }
    if (criteria.sizeFilter !== 'all' && row.size !== criteria.sizeFilter) {
      return false;
    }
    if (criteria.categoryFilter !== 'all' && row.productCategory !== criteria.categoryFilter) {
      return false;
    }
    if (q) {
      const hay = `${row.productName} ${row.sku} ${row.colorName} ${row.productCategory} ${row.productCollection}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sorted = [...filtered];
  const stateRank: Record<VariantStockState, number> = { oos: 0, low: 1, ok: 2 };
  sorted.sort((a, b) => {
    if (criteria.sort === 'qty_asc') return a.stockQty - b.stockQty;
    if (criteria.sort === 'qty_desc') return b.stockQty - a.stockQty;
    if (criteria.sort === 'sku_asc') return a.sku.localeCompare(b.sku);
    const rankDiff = stateRank[a.stockState] - stateRank[b.stockState];
    return rankDiff !== 0 ? rankDiff : a.stockQty - b.stockQty;
  });
  return sorted;
}

export function validateStockAdjustment(
  newQty: number,
  lowThreshold: number,
  reason: string
): string | null {
  if (!Number.isFinite(newQty) || newQty < 0) {
    return 'Stock quantity must be 0 or greater.';
  }
  if (!Number.isFinite(lowThreshold) || lowThreshold < 0) {
    return 'Low-stock threshold must be 0 or greater.';
  }
  if (!reason.trim()) {
    return 'Adjustment reason is mandatory for audit attribution.';
  }
  return null;
}
