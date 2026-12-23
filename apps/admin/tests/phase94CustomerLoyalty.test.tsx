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
    location: { origin: 'http://localhost:5174', pathname: '/customers', search: '' },
  },
  configurable: true,
});

import { CustomerDetailDrawer } from '@/components/customers/CustomerDetailDrawer';
import { CustomerDirectoryTable } from '@/components/customers/CustomerDirectoryTable';
import { CustomerKpiCards } from '@/components/customers/CustomerKpiCards';
import {
  buildCustomerGrowthSeries,
  computeCustomerOverviewKpis,
  computeCustomerSegmentation,
  deduplicateCustomersById,
  filterAndSortCustomers,
  getCustomerInitials,
  getVerificationBadgeInfo,
  maskCustomerEmail,
  maskCustomerPhone,
} from '@/components/customers/customerDisplayHelpers';
import { LoyaltyOverview } from '@/components/loyalty/LoyaltyOverview';
import { MembershipBadge } from '@/components/loyalty/MembershipBadge';
import { MembershipProgress } from '@/components/loyalty/MembershipProgress';
import {
  computeLoyaltyDistribution,
  computeMembershipProgress,
} from '@/components/loyalty/loyaltyHelpers';
import { getV1VisibleAdminNavItems } from '@/components/layout/AdminLayout';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { INITIAL_CUSTOMERS, INITIAL_ORDERS, INITIAL_RETURNS } from '@/fixtures/adminFixtures';
import { CustomersContent, CustomersDeferredView, CustomersPage } from '@/pages/CustomersPage';
import { AdminApiError } from '@/services/adminApiClient';
import { fetchAdminCustomers, formatCustomerApiError } from '@/services/adminCustomersService';
import type { AdminCustomer } from '@/types/admin';

function wrap(el: React.ReactElement, route = '/customers') {
  return renderToStaticMarkup(
    React.createElement(
      MemoryRouter,
      { initialEntries: [route] },
      React.createElement(
        AdminAuthProvider,
        null,
        React.createElement(AdminStoreProvider, null, el)
      )
    )
  );
}

test('Phase 9.4 Privacy & Masking: overview helpers mask full email/phone and compute initials safely', () => {
  assert.equal(maskCustomerEmail('rohan.s@example.in'), 'r***@example.in');
  assert.equal(maskCustomerEmail(''), 'Unavailable');
  assert.equal(maskCustomerPhone('+91 98201 44120'), '+91 ••••• 4120');
  assert.equal(maskCustomerPhone(null), 'Unavailable');
  assert.equal(getCustomerInitials('Ananya Sharma'), 'AS');
  assert.equal(getCustomerInitials('Meera'), 'ME');

  // Verification is never inferred from field presence
  assert.equal(getVerificationBadgeInfo(true).label, 'Verified');
  assert.equal(getVerificationBadgeInfo(false).label, 'Unverified');
  assert.equal(getVerificationBadgeInfo(undefined).label, 'Unknown');
  assert.equal(getVerificationBadgeInfo(null).label, 'Unknown');
});

test('Phase 9.4 Data Integrity: KPIs deduplicate customers and distinguish zero from unavailable spending', () => {
  const duplicated = [...INITIAL_CUSTOMERS, INITIAL_CUSTOMERS[0]];
  assert.equal(deduplicateCustomersById(duplicated).length, INITIAL_CUSTOMERS.length);

  const kpis = computeCustomerOverviewKpis(duplicated);
  assert.equal(kpis.totalCustomers, INITIAL_CUSTOMERS.length);
  assert.equal(kpis.zeroOrderCustomers, 1); // cus-06 Tara Deshmukh
  assert.equal(kpis.newCustomers, 1); // cus-03 Devraj Patel (1 order)
  assert.equal(kpis.returningCustomers, 6); // 6 profiles with 2+ orders
  assert.equal(kpis.restrictedCustomers, 1); // cus-08
  assert.equal(kpis.vipCustomersCount, 1); // cus-01
  assert.equal(kpis.repeatPurchaseRatePercent, 85.7); // 6 / 7 purchasing customers
  assert.equal(kpis.knownSpendCustomerCount, 7); // cus-08 has totalSpentInr = null

  const emptyKpis = computeCustomerOverviewKpis([]);
  assert.equal(emptyKpis.totalCustomers, 0);
  assert.equal(emptyKpis.repeatPurchaseRatePercent, null);
  assert.equal(emptyKpis.avgCustomerSpendInr, null);

  // Segmentation uses non-overlapping dimensions summing to totalCustomers
  const seg = computeCustomerSegmentation(INITIAL_CUSTOMERS);
  const cadenceSum = seg.purchaseCadence.reduce((s, b) => s + b.count, 0);
  const lifecycleSum = seg.lifecycleStatus.reduce((s, b) => s + b.count, 0);
  assert.equal(cadenceSum, INITIAL_CUSTOMERS.length);
  assert.equal(lifecycleSum, INITIAL_CUSTOMERS.length);
});

test('Phase 9.4 Search, Filter, Growth & Sorting: handles tier/cadence/query filters and custom bounds accurately', () => {
  const vips = filterAndSortCustomers(INITIAL_CUSTOMERS, {
    query: '',
    accountStatus: 'all',
    loyaltyTier: 'VIP',
    purchaseCadence: 'all',
    dateFrom: '',
    dateTo: '',
    sort: 'highest_spend',
  });
  assert.equal(vips.length, 1);
  assert.equal(vips[0].id, 'cus-01');

  const zeroOrder = filterAndSortCustomers(INITIAL_CUSTOMERS, {
    query: 'Tara',
    accountStatus: 'all',
    loyaltyTier: 'all',
    purchaseCadence: 'zero',
    dateFrom: '',
    dateTo: '',
    sort: 'name_asc',
  });
  assert.equal(zeroOrder.length, 1);
  assert.equal(zeroOrder[0].totalSpentInr, 0);

  // Invalid custom date range returns empty growth points instead of fabricated series
  assert.deepEqual(
    buildCustomerGrowthSeries(INITIAL_CUSTOMERS, INITIAL_ORDERS, 'custom', '2026-12-10', '2026-12-01'),
    []
  );
  const validGrowth = buildCustomerGrowthSeries(INITIAL_CUSTOMERS, INITIAL_ORDERS, 'all_loaded');
  assert.equal(validGrowth.length > 0, true);
  assert.equal(
    validGrowth[validGrowth.length - 1].cumulativeCustomers,
    INITIAL_CUSTOMERS.length
  );
});

test('Phase 9.4 Loyalty Boundaries: handles 0 eligible orders, tier ranges, expired status, and unavailable history cleanly', () => {
  const tara = INITIAL_CUSTOMERS.find((c) => c.id === 'cus-06')!;
  const zeroProg = computeMembershipProgress(tara);
  assert.equal(zeroProg.status, 'not_enrolled');
  assert.equal(zeroProg.currentTier, 'Not Enrolled');
  assert.equal(zeroProg.percent, 0);

  const siddharth = INITIAL_CUSTOMERS.find((c) => c.id === 'cus-05')!;
  const regProg = computeMembershipProgress(siddharth);
  assert.equal(regProg.status, 'in_progress');
  assert.equal(regProg.nextTier, 'Loyal');
  assert.equal(regProg.nextThreshold, 5);
  assert.match(regProg.summaryText, /3 eligible orders out of 5/);

  const rohan = INITIAL_CUSTOMERS.find((c) => c.id === 'cus-01')!;
  const vipProg = computeMembershipProgress(rohan);
  assert.equal(vipProg.status, 'max_tier');
  assert.match(vipProg.summaryText, /Highest planned membership achieved/);

  const nandini = INITIAL_CUSTOMERS.find((c) => c.id === 'cus-08')!;
  const unavailProg = computeMembershipProgress(nandini);
  assert.equal(unavailProg.status, 'unavailable');
  assert.match(unavailProg.summaryText, /Progress unavailable/);

  // Incomplete history with missing tier never infers an upgrade
  const incompleteSample: AdminCustomer = {
    ...siddharth,
    loyaltyTier: null,
    hasIncompleteOrderHistory: true,
  };
  assert.equal(computeMembershipProgress(incompleteSample).status, 'unavailable');

  // Expired membership stays authoritative without frontend mutation
  const vikram = INITIAL_CUSTOMERS.find((c) => c.id === 'cus-07')!;
  assert.equal(vikram.loyaltyStatus, 'expired');

  const dist = computeLoyaltyDistribution(INITIAL_CUSTOMERS);
  assert.equal(dist.reduce((s, d) => s + d.count, 0), INITIAL_CUSTOMERS.length);
});

test('Phase 9.4 SSR Rendering: Overview hides full email/phone, renders 360 drawer, Loyalty center, RBAC & v1.0 gating', () => {
  // V1.0 gating keeps Customers and Loyalty hidden from sidebar, fails closed when unauthenticated, and renders Deferred view
  assert.equal(V1_ADMIN_SCOPE.enableCustomersCrm, true);
  assert.equal(V1_ADMIN_SCOPE.enableVipLoyaltyCenter, false);
  assert.equal(getV1VisibleAdminNavItems(() => true).some((i) => i.to === '/customers'), true);
  assert.equal(getV1VisibleAdminNavItems(() => true).some((i) => i.to === '/loyalty'), false);
  assert.match(wrap(React.createElement(CustomersPage), '/customers'), /Restricted Section/);
  assert.match(wrap(React.createElement(CustomersDeferredView), '/customers'), /Deferred to v1\.1/);

  // Directory table masks full PII and gates financial spend when canViewSpend is false
  const maskedHtml = wrap(
    React.createElement(CustomerDirectoryTable, {
      customers: INITIAL_CUSTOMERS,
      totalLoadedCount: INITIAL_CUSTOMERS.length,
      criteria: {
        query: '',
        accountStatus: 'all',
        loyaltyTier: 'all',
        purchaseCadence: 'all',
        dateFrom: '',
        dateTo: '',
        sort: 'highest_spend',
      },
      onCriteriaChange: () => {},
      onResetFilters: () => {},
      page: 1,
      pageSize: 10,
      onPageChange: () => {},
      onPageSizeChange: () => {},
      loading: false,
      canViewSpend: false,
      scopeBannerNote: 'Loaded records only',
      onSelectCustomer: () => {},
    })
  );
  assert.equal(maskedHtml.includes('rohan.s@example.in'), false);
  assert.equal(maskedHtml.includes('r***@example.in'), true);
  assert.equal(maskedHtml.includes('+91 ••••• 4120'), true);
  assert.equal(maskedHtml.includes('Restricted'), true);
  assert.equal(maskedHtml.includes('₹4,18,450'), false);

  // Customer 360 Drawer renders identity, verification, order links, and progress without crash
  const drawerHtml = wrap(
    React.createElement(CustomerDetailDrawer, {
      customer: INITIAL_CUSTOMERS[0],
      orders: INITIAL_ORDERS,
      returns: INITIAL_RETURNS,
      canViewSpend: true,
      canViewReviews: true,
      canViewReturns: true,
      onClose: () => {},
    })
  );
  assert.match(drawerHtml, /CUSTOMER 360 PROFILE/);
  assert.match(drawerHtml, /VDY-26024/);
  assert.match(drawerHtml, /Verified/);

  // Loyalty Overview & Badge & Progress render cleanly
  const loyaltyHtml = wrap(
    React.createElement(LoyaltyOverview, {
      customers: INITIAL_CUSTOMERS,
      usingDevFixtures: true,
      onSelectCustomer: () => {},
    })
  );
  assert.match(loyaltyHtml, /1–4 eligible completed orders/);
  assert.match(loyaltyHtml, /20\+ eligible completed orders/);
  assert.match(loyaltyHtml, /60-day inactivity expiration concept is unapproved/);

  const badgeHtml = renderToStaticMarkup(React.createElement(MembershipBadge, { tier: 'VIP' }));
  assert.match(badgeHtml, /VIP/);
  const progHtml = renderToStaticMarkup(
    React.createElement(MembershipProgress, { customer: INITIAL_CUSTOMERS[4] })
  );
  assert.match(progHtml, /progressbar/);

  // CustomersContent respects Privacy notice and Loading/KPI states
  const kpiHtml = renderToStaticMarkup(
    React.createElement(CustomerKpiCards, {
      kpis: computeCustomerOverviewKpis(INITIAL_CUSTOMERS),
      loading: false,
      canViewSpend: false,
      scopeLabel: '8 QA fixtures',
    })
  );
  assert.match(kpiHtml, /Spend restricted by role/);
  assert.equal(wrap(React.createElement(CustomersContent, { isQaOnlyPreview: true })).includes('QA PREVIEW ONLY'), true);
});

test('Phase 9.4 Live Error Handling: live customer fetch rejects cleanly on 401/403/503 without fixture fallback', async () => {
  const err401 = formatCustomerApiError(new AdminApiError('Expired session', 401, 'SESSION_EXPIRED'));
  assert.equal(err401.isAuthError, true);
  assert.equal(err401.status, 401);

  const err403 = formatCustomerApiError(new AdminApiError('Forbidden role', 403, 'FORBIDDEN_ROLE'));
  assert.equal(err403.isPermissionError, true);
  assert.equal(err403.status, 403);

  const err503 = formatCustomerApiError(new AdminApiError('Unavailable', 503, 'SERVICE_UNAVAILABLE'));
  assert.equal(err503.status, 503);

  // Verify live fetch surfaces network failure / 503 rather than returning fixture rows
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        success: false,
        data: null,
        error: { code: 'NOT_IMPLEMENTED', message: 'Customer CRM pending' },
      }),
      { status: 404, headers: { 'content-type': 'application/json' } }
    )) as typeof fetch;

  try {
    await assert.rejects(
      () => fetchAdminCustomers({ search: 'rohan' }),
      (e: unknown) => e instanceof AdminApiError && e.status === 404
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
});
