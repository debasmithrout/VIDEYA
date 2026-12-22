import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';
import {
  ContentStaffWorkspace,
  InventoryStaffWorkspace,
  ManagerWorkspace,
  OrderStaffWorkspace,
  type RoleWorkspaceSharedProps,
} from '../src/components/dashboard/RoleWorkspaces';
import { ROLE_PERMISSIONS } from '../src/context/AdminAuthContext';

const emptyProps: RoleWorkspaceSharedProps = {
  loading: false,
  usingDevFixtures: false,
  hasBackendError: false,
  errorMessage: null,
  orders: [],
  products: [],
  collections: [],
  drops: [],
  shipments: [],
  returns: [],
  activityLogs: [],
  pendingOrdersCount: 0,
  lowStockCount: 0,
  outOfStockCount: 0,
  pendingReturnsCount: 0,
  canReadFinance: true,
  canManageInventory: true,
  allowedPaths: new Set(['/orders', '/shipping', '/returns', '/analytics', '/inventory', '/pre-orders', '/reviews', '/collections', '/products', '/activity-logs']),
};

function wrap(el: React.ReactElement) {
  return renderToStaticMarkup(React.createElement(MemoryRouter, null, el));
}

test('Stage R 1: Manager workspace omits owner-only COGS/profit & staff/settings controls', () => {
  const html = wrap(React.createElement(ManagerWorkspace, emptyProps));
  assert.equal(html.includes('workspace-manager'), true);
  assert.equal(html.includes('Operations Overview'), true);
  assert.equal(html.includes('Gross Profit'), false);
  assert.equal(html.includes('href="/staff"'), false);
  assert.equal(html.includes('href="/settings"'), false);
});

test('Stage R 2: ORDER_STAFF workspace surfaces fulfillment queues & flags finance:read honestly', () => {
  const html = wrap(React.createElement(OrderStaffWorkspace, emptyProps));
  assert.equal(html.includes('workspace-order-staff'), true);
  assert.equal(html.includes('Orders &amp; Dispatch Queue'), true);
  assert.equal(html.includes('href="/orders"'), true);
  assert.equal(html.includes('href="/shipping"'), true);
  assert.equal(html.includes('finance:read'), true);
  assert.equal(html.includes('href="/staff"'), false);
});

test('Stage R 3: CONTENT_STAFF workspace focuses on catalog, media, collections & reviews', () => {
  const html = wrap(React.createElement(ContentStaffWorkspace, emptyProps));
  assert.equal(html.includes('workspace-content-staff'), true);
  assert.equal(html.includes('Content, Media &amp; Drops'), true);
  assert.equal(html.includes('href="/products"'), true);
  assert.equal(html.includes('href="/collections"'), true);
  assert.equal(html.includes('href="/reviews"'), true);
  assert.equal(html.includes('enableHomepageCms = false'), true);
});

test('Stage R 4: INVENTORY_STAFF workspace focuses on SKUs, low-stock & reorder queue', () => {
  const html = wrap(React.createElement(InventoryStaffWorkspace, emptyProps));
  assert.equal(html.includes('workspace-inventory-staff'), true);
  assert.equal(html.includes('Warehouse Inventory &amp; SKUs'), true);
  assert.equal(html.includes('Low &amp; Out-of-Stock Variants'), true);
  assert.equal(html.includes('href="/inventory"'), true);
  assert.equal(html.includes('finance:read'), true);
  assert.equal(html.includes('href="/staff"'), false);
});

test('Stage R 5: Backend RBAC role counts preserved exactly and CUSTOMER_SUPPORT not prematurely activated', () => {
  assert.equal(ROLE_PERMISSIONS.OWNER.length, 36);
  assert.equal(ROLE_PERMISSIONS.MANAGER.length, 28);
  assert.equal(ROLE_PERMISSIONS.INVENTORY_STAFF.length, 7);
  assert.equal(ROLE_PERMISSIONS.ORDER_STAFF.length, 12);
  assert.equal(ROLE_PERMISSIONS.CONTENT_STAFF.length, 12);
  assert.equal('CUSTOMER_SUPPORT' in ROLE_PERMISSIONS, false);
});

test('Stage R filters quick actions and does not claim an absent returns count', () => {
  const html = wrap(React.createElement(OrderStaffWorkspace, {
    ...emptyProps, allowedPaths: new Set<string>(), pendingReturnsCount: undefined,
  }));
  assert.equal(html.includes('href="/pre-orders"'), false);
  assert.ok(html.includes('Awaiting API'));
});

test('Stage R masks failed feeds and keeps retry errors generic', () => {
  const html = wrap(React.createElement(InventoryStaffWorkspace, {
    ...emptyProps, hasBackendError: true, errorMessage: 'internal failure detail',
    lowStockCount: 87654,
  }));
  assert.ok(html.includes('Feed unavailable'));
  assert.ok(!html.includes('internal failure detail'));
  assert.ok(!html.includes('87654'));
});
