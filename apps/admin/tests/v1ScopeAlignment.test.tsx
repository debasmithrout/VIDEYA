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

import { getV1VisibleAdminNavItems } from '@/components/layout/AdminLayout';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { CollectionsDropsContent } from '@/pages/CollectionsDropsPage';
import { CustomersDeferredView } from '@/pages/CustomersPage';
import { DiscountsDeferredView } from '@/pages/DiscountsPage';
import { HomepageEditorDeferredView } from '@/pages/HomepageEditorPage';
import { InventoryContent } from '@/pages/InventoryPage';
import { ReviewsManagementContent } from '@/pages/ReviewsPage';
import { SettingsPage, SettingsReadOnlyPolicyView } from '@/pages/SettingsPage';
import { StaffRolesContent } from '@/pages/StaffRolesPage';

function renderAdmin(element: React.ReactElement, route = '/') {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [route] },
      React.createElement(
        AdminAuthProvider,
        null,
        React.createElement(AdminStoreProvider, null, element)
      )
    )
  );
}

test('v1.0 Admin Scope: all deferred v1.1 admin flags default to false cleanly', () => {
  assert.equal(V1_ADMIN_SCOPE.enableStyleGalleryModeration, false);
  assert.equal(V1_ADMIN_SCOPE.enableRestockDemand, false);
  assert.equal(V1_ADMIN_SCOPE.enableCustomersCrm, false);
  assert.equal(V1_ADMIN_SCOPE.enableVipLoyaltyCenter, false);
  assert.equal(V1_ADMIN_SCOPE.enableDiscountsCrud, false);
  assert.equal(V1_ADMIN_SCOPE.enableStaffRoleReassignment, false);
  assert.equal(V1_ADMIN_SCOPE.enableBrowserSettingsCrud, false);
  assert.equal(V1_ADMIN_SCOPE.enableHomepageCms, false);
  assert.equal(V1_ADMIN_SCOPE.enableLookbookCms, false);
  assert.equal(V1_ADMIN_SCOPE.enableNumericSizes, false);
});

test('v1.0 Admin Layout: sidebar hides deferred Customers, Discounts, Homepage Editor, Settings while retaining core ops', () => {
  const paths = getV1VisibleAdminNavItems(() => true).map((item) => item.to);
  assert.equal(paths.includes('/orders'), true);
  assert.equal(paths.includes('/returns'), true);
  assert.equal(paths.includes('/selling-gst'), true);
  assert.equal(paths.includes('/staff'), true);
  assert.equal(paths.includes('/reviews'), true);
  assert.equal(paths.includes('/inventory'), true);
  assert.equal(paths.includes('/collections'), true);
  assert.equal(paths.includes('/customers'), false);
  assert.equal(paths.includes('/discounts'), false);
  assert.equal(paths.includes('/homepage-editor'), false);
  assert.equal(paths.includes('/settings'), false);
});

test('v1.0 Admin Modules: Style Gallery tab, Restock Demand, Lookbook tab, Role Reassignment dropdown, and Browser Settings CRUD are disabled with fail-closed RBAC preserved', () => {
  // Fail-closed RBAC check when unauthenticated in SSR
  assert.equal(renderAdmin(React.createElement(SettingsPage), '/settings').includes('Read-Only in v1.0'), false);

  const reviewsHtml = renderAdmin(React.createElement(ReviewsManagementContent), '/reviews');
  assert.equal(reviewsHtml.includes('Style Gallery'), false);

  const inventoryHtml = renderAdmin(React.createElement(InventoryContent), '/inventory');
  assert.equal(inventoryHtml.includes('BACK-IN-STOCK DEMAND QUEUE'), false);
  assert.equal(inventoryHtml.includes('value="32"'), false);
  assert.equal(inventoryHtml.includes('value="XXXL"'), true);

  const collectionsHtml = renderAdmin(React.createElement(CollectionsDropsContent), '/collections');
  assert.equal(collectionsHtml.includes('Editorial Looks'), false);

  const staffHtml = renderAdmin(React.createElement(StaffRolesContent), '/staff');
  assert.equal(staffHtml.includes('Assign role for'), false);

  const settingsHtml = renderAdmin(React.createElement(SettingsReadOnlyPolicyView), '/settings');
  assert.equal(settingsHtml.includes('Read-Only in v1.0'), true);
  assert.equal(settingsHtml.includes('type="submit"'), false);

  assert.equal(renderAdmin(React.createElement(CustomersDeferredView), '/customers').includes('Deferred to v1.1'), true);
  assert.equal(renderAdmin(React.createElement(DiscountsDeferredView), '/discounts').includes('DEFERRED MODULE'), true);
  assert.equal(renderAdmin(React.createElement(HomepageEditorDeferredView), '/homepage-editor').includes('DEFERRED MODULE'), true);
});
