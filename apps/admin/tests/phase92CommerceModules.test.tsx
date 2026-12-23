import assert from 'node:assert/strict';
import test from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

const memStorage = new Map<string, string>();
const mockStorage = {
  getItem: (k: string) => memStorage.get(k) ?? null,
  setItem: (k: string, v: string) => memStorage.set(k, v),
  removeItem: (k: string) => memStorage.delete(k),
  clear: () => memStorage.clear(),
  key: () => null,
  length: 0,
};

Object.defineProperty(globalThis, 'localStorage', { value: mockStorage, configurable: true });
Object.defineProperty(globalThis, 'window', {
  value: {
    localStorage: mockStorage,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener: () => {},
    removeEventListener: () => {},
    location: { origin: 'http://localhost:5174', pathname: '/', search: '' },
  },
  configurable: true,
});

import {
  MediaThumb,
  ModuleLoadingSkeleton,
  ModuleUnavailableState,
  PaginationBar,
} from '@/components/common/CommercePrimitives';
import { InventoryCharts } from '@/components/inventory/InventoryCharts';
import {
  classifyVariantStock,
  computeInventoryStats,
  filterAndSortInventoryRows,
  flattenInventoryRows,
  validateStockAdjustment,
} from '@/components/inventory/inventoryDisplayHelpers';
import {
  NEXT_ALLOWED_ACTIONS,
  ORDER_STATUS_META,
  computeOrderMetrics,
  filterAndSortOrders,
} from '@/components/orders/orderDisplayHelpers';
import {
  computeProductMetrics,
  createEmptyProduct,
  filterAndSortProducts,
  validateProductForm,
} from '@/components/products/productDisplayHelpers';
import { ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import { INITIAL_ADMIN_PRODUCTS, INITIAL_ORDERS } from '@/fixtures/adminFixtures';

function wrap(el: React.ReactElement) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/'] }, el));
}

test('Phase 9.2 Orders helpers: metrics, status transitions, and multi-criteria filtering preserve exact counts', () => {
  const metrics = computeOrderMetrics(INITIAL_ORDERS);
  assert.equal(metrics.totalLoaded, INITIAL_ORDERS.length);
  assert.equal(
    metrics.awaitingDispatchCount +
      metrics.inTransitCount +
      metrics.deliveredCount +
      metrics.attentionCount <=
      metrics.totalLoaded,
    true
  );

  // Every known status has metadata and defined allowed transitions
  assert.equal(Object.keys(ORDER_STATUS_META).length, 11);
  assert.equal(NEXT_ALLOWED_ACTIONS.payment_pending.some((a) => a.next === 'confirmed'), true);
  assert.equal(NEXT_ALLOWED_ACTIONS.refunded.length, 0);

  const delivered = filterAndSortOrders(INITIAL_ORDERS, {
    query: '',
    orderStatus: 'delivered',
    paymentStatus: 'all',
    shippingStatus: 'all',
    dateFrom: '',
    dateTo: '',
    sort: 'newest',
  });
  assert.equal(delivered.every((o) => o.orderStatus === 'delivered'), true);

  const highest = filterAndSortOrders(INITIAL_ORDERS, {
    query: '',
    orderStatus: 'all',
    paymentStatus: 'all',
    shippingStatus: 'all',
    dateFrom: '',
    dateTo: '',
    sort: 'highest_total',
  });
  for (let i = 1; i < highest.length; i++) {
    assert.equal(highest[i - 1].totalAmountInr >= highest[i].totalAmountInr, true);
  }
});

test('Phase 9.2 Products helpers: distinguishes Products vs Variants, filters cleanly, and validates payloads', () => {
  const metrics = computeProductMetrics(INITIAL_ADMIN_PRODUCTS);
  assert.equal(metrics.totalProducts, INITIAL_ADMIN_PRODUCTS.length);
  const exactVariantsCount = INITIAL_ADMIN_PRODUCTS.reduce((acc, p) => acc + p.variants.length, 0);
  assert.equal(metrics.totalVariants, exactVariantsCount);
  assert.equal(metrics.totalVariants > metrics.totalProducts, true);

  const outerwearOnly = filterAndSortProducts(INITIAL_ADMIN_PRODUCTS, {
    query: '',
    category: 'outerwear',
    collection: 'all',
    status: 'all',
    availability: 'all',
    sort: 'updated_desc',
  });
  assert.equal(outerwearOnly.every((p) => p.category === 'outerwear'), true);

  const draftProd = createEmptyProduct();
  assert.match(validateProductForm(draftProd) ?? '', /Product name is required/i);

  draftProd.name = 'Test Trench';
  draftProd.salePriceInr = draftProd.regularPriceInr + 500;
  assert.match(validateProductForm(draftProd) ?? '', /Sale price must be between/i);

  draftProd.salePriceInr = null;
  draftProd.variants = [
    ...draftProd.variants,
    { ...draftProd.variants[0], id: 'dup-id' },
  ];
  assert.match(validateProductForm(draftProd) ?? '', /Duplicate variant SKU/i);

  draftProd.variants = [draftProd.variants[0]];
  assert.equal(validateProductForm(draftProd), null);
});

test('Phase 9.2 Inventory helpers & charts: classifies thresholds, flattens SKUs, enforces audit reason, and renders SVG telemetry', () => {
  assert.equal(classifyVariantStock(0, 5), 'oos');
  assert.equal(classifyVariantStock(3, 5), 'low');
  assert.equal(classifyVariantStock(5, 5), 'low');
  assert.equal(classifyVariantStock(6, 5), 'ok');

  const rows = flattenInventoryRows(INITIAL_ADMIN_PRODUCTS);
  const stats = computeInventoryStats(INITIAL_ADMIN_PRODUCTS, rows);
  assert.equal(stats.totalSkus, rows.length);
  assert.equal(stats.inStockSkus + stats.lowStockSkus + stats.outOfStockSkus, stats.totalSkus);
  assert.equal(stats.distinctProducts, INITIAL_ADMIN_PRODUCTS.length);

  const sortedAttention = filterAndSortInventoryRows(rows, {
    query: '',
    stockFilter: 'all',
    sizeFilter: 'all',
    categoryFilter: 'all',
    sort: 'attention_first',
  });
  if (stats.outOfStockSkus > 0) {
    assert.equal(sortedAttention[0].stockState, 'oos');
  }

  assert.match(validateStockAdjustment(10, 5, '   ') ?? '', /mandatory/i);
  assert.match(validateStockAdjustment(-1, 5, 'Audit') ?? '', /0 or greater/i);
  assert.equal(validateStockAdjustment(10, 5, 'Restock intake'), null);

  const chartsHtml = wrap(
    React.createElement(InventoryCharts, {
      stats,
      attentionRows: rows.filter((r) => r.stockState !== 'ok'),
      onSelectAttentionRow: () => {},
      canAdjust: true,
    })
  );
  assert.equal(chartsHtml.includes('Stock Status Distribution'), true);
  assert.equal(chartsHtml.includes('Inventory by Category'), true);
  assert.equal(chartsHtml.includes('Attention Queue'), true);
});

test('Phase 9.2 Primitives & RBAC: broken media fallbacks, loading/error states, pagination, and role matrix integrity', () => {
  const placeholderThumbHtml = wrap(
    React.createElement(MediaThumb, {
      src: '/placeholder/prod-01-front',
      alt: 'Kuro Blazer',
      fallbackCode: 'VDY-TL-01',
    })
  );
  assert.equal(placeholderThumbHtml.includes('<img'), false);
  assert.equal(placeholderThumbHtml.includes('VDY-TL-01'), true);

  const skeletonHtml = wrap(React.createElement(ModuleLoadingSkeleton, { rows: 3 }));
  assert.equal(skeletonHtml.includes('Loading module records'), true);

  const unavailableHtml = wrap(
    React.createElement(ModuleUnavailableState, {
      title: 'Live Orders Unavailable',
      message: '503 Service Unavailable',
      onRetry: () => {},
    })
  );
  assert.equal(unavailableHtml.includes('Live Orders Unavailable'), true);
  assert.equal(unavailableHtml.includes('Retry Live Sync'), true);

  const paginationHtml = wrap(
    React.createElement(PaginationBar, {
      totalItems: 25,
      page: 2,
      pageSize: 10,
      onPageChange: () => {},
      scopeNote: 'Loaded scope',
    })
  );
  assert.equal(paginationHtml.includes('2 / 3'), true);
  assert.equal(paginationHtml.includes('Loaded scope'), true);

  // Confirm RBAC boundaries remain intact across the 3 modules
  assert.equal(ROLE_PERMISSIONS.CONTENT_STAFF.includes('products:write'), true);
  assert.equal(ROLE_PERMISSIONS.CONTENT_STAFF.includes('orders:write'), false);
  assert.equal(ROLE_PERMISSIONS.ORDER_STAFF.includes('orders:write'), true);
  assert.equal(ROLE_PERMISSIONS.ORDER_STAFF.includes('inventory:write'), false);
  assert.equal(ROLE_PERMISSIONS.INVENTORY_STAFF.includes('inventory:write'), true);
  assert.equal(ROLE_PERMISSIONS.INVENTORY_STAFF.includes('orders:read'), false);
});
