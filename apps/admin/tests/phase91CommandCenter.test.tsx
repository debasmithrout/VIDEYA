import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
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

import { InventoryStatusCard } from '@/components/dashboard/InventoryStatusCard';
import { RecentOrdersCard } from '@/components/dashboard/RecentOrdersCard';
import { SalesOverviewChart } from '@/components/dashboard/SalesOverviewChart';
import {
  CustomerActivityCard,
  MarketingPerformanceCard,
} from '@/components/dashboard/SecondaryInsightsRow';
import {
  buildShipmentSegments,
  classifyShipmentRecord,
  ShipmentStatusChart,
} from '@/components/dashboard/ShipmentStatusChart';
import { TopSellingProductsCard } from '@/components/dashboard/TopSellingProductsCard';
import {
  getGroupedVisibleAdminNavItems,
  getV1VisibleAdminNavItems,
} from '@/components/layout/AdminLayout';
import { ROLE_PERMISSIONS } from '@/context/AdminAuthContext';
import {
  INITIAL_ADMIN_PRODUCTS,
  INITIAL_CUSTOMERS,
  INITIAL_ORDERS,
  INITIAL_SHIPMENTS,
} from '@/fixtures/adminFixtures';
import { buildDevSellingGstDashboard } from '@/fixtures/sellingGstFixtures';
import type { ShipmentRecord } from '@/types/admin';

function wrap(el: React.ReactElement) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/'] }, el));
}

test('Phase 9.1 Sidebar: groups navigation logically and enforces RBAC without leaking restricted modules or empty groups', () => {
  const ownerGroups = getGroupedVisibleAdminNavItems((perm) =>
    ROLE_PERMISSIONS.OWNER.includes(perm)
  );
  assert.deepEqual(
    ownerGroups.map((g) => g.id),
    ['OVERVIEW', 'COMMERCE', 'CUSTOMERS', 'OPERATIONS', 'ADMINISTRATION']
  );

  const inventoryGroups = getGroupedVisibleAdminNavItems((perm) =>
    ROLE_PERMISSIONS.INVENTORY_STAFF.includes(perm)
  );
  const invPaths = getV1VisibleAdminNavItems((perm) =>
    ROLE_PERMISSIONS.INVENTORY_STAFF.includes(perm)
  ).map((i) => i.to);

  assert.equal(invPaths.includes('/inventory'), true);
  assert.equal(invPaths.includes('/products'), true);
  assert.equal(invPaths.includes('/orders'), false);
  assert.equal(invPaths.includes('/staff'), false);
  assert.equal(invPaths.includes('/returns'), false);
  // CUSTOMERS and OPERATIONS groups are completely omitted when Inventory staff has zero routes inside them
  assert.equal(inventoryGroups.some((g) => g.id === 'CUSTOMERS' || g.id === 'OPERATIONS'), false);
});

test('Phase 9.1 Shipments: classifyShipmentRecord and buildShipmentSegments preserve exact totals across all 6 buckets', () => {
  const sample: ShipmentRecord[] = [
    ...INITIAL_SHIPMENTS,
    {
      id: 'shp-4',
      orderId: 'ord-x',
      orderNumber: 'VDY-X1',
      customerName: 'A',
      destinationCity: 'Delhi',
      courierName: 'Delhivery',
      trackingNumber: 'AWB1',
      dispatchStatus: 'dispatched',
      deliveryStatus: 'not_shipped',
      updatedAtIst: '02 Dec 2026',
      syncNote: '',
    },
    {
      id: 'shp-5',
      orderId: 'ord-y',
      orderNumber: 'VDY-Y1',
      customerName: 'B',
      destinationCity: 'Pune',
      courierName: 'BlueDart',
      trackingNumber: 'AWB2',
      dispatchStatus: 'dispatched',
      deliveryStatus: 'rto',
      updatedAtIst: '02 Dec 2026',
      syncNote: '',
    },
    {
      id: 'shp-6',
      orderId: 'ord-z',
      orderNumber: 'VDY-Z1',
      customerName: 'C',
      destinationCity: 'Mumbai',
      courierName: 'BlueDart',
      trackingNumber: null,
      dispatchStatus: 'cancelled',
      deliveryStatus: 'not_shipped',
      updatedAtIst: '02 Dec 2026',
      syncNote: '',
    },
  ];

  assert.equal(classifyShipmentRecord(sample[0]), 'pending');
  assert.equal(classifyShipmentRecord(sample[1]), 'in_transit');
  assert.equal(classifyShipmentRecord(sample[2]), 'delivered');
  assert.equal(classifyShipmentRecord(sample[3]), 'shipped');
  assert.equal(classifyShipmentRecord(sample[4]), 'returned');
  assert.equal(classifyShipmentRecord(sample[5]), 'cancelled');

  const res = buildShipmentSegments(sample);
  assert.equal(res.total, sample.length);
  assert.equal(
    res.segments.reduce((s, seg) => s + seg.count, 0),
    sample.length
  );
  assert.equal(buildShipmentSegments([]).total, 0);
});

test('Phase 9.1 Widgets: Sales, Inventory, Orders, Products, Shipments, Customer & Marketing render loading, empty, error, and INR values truthfully', () => {
  const devData = buildDevSellingGstDashboard('30d', '2026-11-15', '2026-12-02', 'complete');

  // Populated Chart with Electric Blue SVG & INR summary
  const salesHtml = wrap(
    React.createElement(SalesOverviewChart, {
      trendsByGranularity: devData.trends,
    })
  );
  assert.match(salesHtml, /Sales Overview/);
  assert.match(salesHtml, /#0A84FF/);
  assert.match(salesHtml, /₹/);

  // Empty & Error states never invent fake series
  const salesEmpty = wrap(
    React.createElement(SalesOverviewChart, {
      trendsByGranularity: { daily: [], weekly: [], monthly: [], yearly: [] },
    })
  );
  assert.match(salesEmpty, /No daily sales trend data/);

  const salesErr = wrap(
    React.createElement(SalesOverviewChart, {
      trendsByGranularity: { daily: [], weekly: [], monthly: [], yearly: [] },
      errorMessage: 'HTTP 503 Offline',
    })
  );
  assert.match(salesErr, /Sales Overview Unavailable/);
  assert.match(salesErr, /HTTP 503 Offline/);

  // Loading skeleton state
  const invLoading = wrap(
    React.createElement(InventoryStatusCard, {
      products: [],
      loading: true,
    })
  );
  assert.match(invLoading, /Loading inventory status/);

  const invPopulated = wrap(
    React.createElement(InventoryStatusCard, {
      products: INITIAL_ADMIN_PRODUCTS,
    })
  );
  assert.match(invPopulated, /In Stock/);
  assert.match(invPopulated, /Low Stock/);
  assert.match(invPopulated, /Out of Stock/);

  // Recent Orders & Empty State
  const ordersHtml = wrap(
    React.createElement(RecentOrdersCard, { orders: INITIAL_ORDERS })
  );
  assert.match(ordersHtml, /VDY-26024/);
  assert.match(ordersHtml, /View All Orders/);

  // Top Products Empty vs Populated
  const topEmpty = wrap(
    React.createElement(TopSellingProductsCard, {
      items: [],
      products: INITIAL_ADMIN_PRODUCTS,
    })
  );
  assert.match(topEmpty, /Product Sales Rankings Unavailable/);

  // Shipments Empty vs Populated
  const shpHtml = wrap(
    React.createElement(ShipmentStatusChart, { shipments: INITIAL_SHIPMENTS })
  );
  assert.match(shpHtml, /3/);

  // Customer Activity never fabricates growth rate
  const custHtml = wrap(
    React.createElement(CustomerActivityCard, {
      customers: INITIAL_CUSTOMERS,
      usingDevFixtures: true,
      canReadCustomers: true,
    })
  );
  assert.match(custHtml, /Baseline Pending/);
  assert.match(custHtml, /Returning/);

  // Marketing Card renders empty truthfully when no backend collections loaded
  const mktEmpty = wrap(
    React.createElement(MarketingPerformanceCard, {
      collections: [],
      products: [],
      productFinanceRows: [],
      discounts: [],
      drops: [],
      usingDevFixtures: false,
      canReadCollections: true,
    })
  );
  assert.match(mktEmpty, /Collection Performance Unavailable/);
});

test('Phase 9.1 Design Tokens & Branding: light command center tokens and official VIDEYA assets exist inside apps/admin', () => {
  const adminRoot = path.resolve(import.meta.dirname, '..');
  const tokensCss = fs.readFileSync(path.join(adminRoot, 'src/styles/tokens.css'), 'utf8');
  for (const hex of ['#F5F7FA', '#FFFFFF', '#101820', '#0A84FF', '#111827', '#64748B', '#E2E8F0', '#16A34A', '#D97706', '#DC2626']) {
    assert.equal(tokensCss.includes(hex), true, `Missing required token ${hex}`);
  }
  assert.equal(fs.existsSync(path.join(adminRoot, 'public/videya-mark-ivory.png')), true);
  assert.equal(fs.existsSync(path.join(adminRoot, 'public/videya-wordmark-ivory.png')), true);
});
