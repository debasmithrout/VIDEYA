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

import {
  computeCollectionMetrics,
  computeDropMetrics,
  filterAndSortCollections,
  formatIstWindowLabel,
  moveProductIdOrder,
  toggleProductAssociation,
  validateCollectionDraft,
  validateDropSchedule,
} from '@/components/collections/merchandisingHelpers';
import {
  classifyDiscountLifecycle,
  validateDiscountDraft,
} from '@/components/discounts/DiscountOverview';
import {
  PREORDER_STATUSES,
  computePreOrderMetrics,
  filterAndSortPreOrders,
  maskCustomerEmailForOps,
  validatePreOrderDraft,
} from '@/components/preorders/preOrderHelpers';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { CollectionsDropsContent } from '@/pages/CollectionsDropsPage';
import { DiscountsPage } from '@/pages/DiscountsPage';
import { HomepageEditorPage } from '@/pages/HomepageEditorPage';
import { PreOrdersContent } from '@/pages/PreOrdersPage';
import { isDevFixtureModeEnabled } from '@/services/adminApiClient';
import { evaluateAdminDropSchedule } from '@/services/adminOperationsService';
import type {
  AdminCollection,
  DiscountOffer,
  DropScheduleItem,
  PreOrderCampaign,
} from '@/types/admin';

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

test('Phase 9.6.1 Collections helpers: metrics, filters, association order/dedupe, & validation', () => {
  const sample: AdminCollection[] = [
    {
      id: 'c1',
      slug: 'winterwear',
      title: 'Winterwear Archive',
      description: 'Outerwear coats',
      coverImageUrl: '',
      productIds: ['p1', 'p2'],
      sortOrder: 1,
      published: true,
      launchDateIst: '2026-11-01T10:00',
      closingDateIst: null,
    },
    {
      id: 'c2',
      slug: 'future-capsule',
      title: 'Future Capsule',
      description: 'Scheduled launch',
      coverImageUrl: '',
      productIds: ['p2'],
      sortOrder: 2,
      published: false,
      launchDateIst: '2099-01-01T10:00',
      closingDateIst: null,
    },
  ];

  const nowMs = Date.parse('2026-12-21T15:00:00+05:30');
  const metrics = computeCollectionMetrics(sample, nowMs);
  assert.equal(metrics.totalCollections, 2);
  assert.equal(metrics.publishedCollections, 1);
  assert.equal(metrics.draftCollections, 1);
  assert.equal(metrics.scheduledCollections, 1);
  assert.equal(metrics.assignedProductLinks, 3);

  const attached = toggleProductAssociation(['p1', 'p2'], 'p2');
  assert.deepEqual(attached, ['p1']);
  const deduped = toggleProductAssociation(toggleProductAssociation(['p1'], 'p3'), 'p3');
  assert.deepEqual(deduped, ['p1']);

  assert.deepEqual(moveProductIdOrder(['p1', 'p2', 'p3'], 2, -1), ['p1', 'p3', 'p2']);
  assert.deepEqual(moveProductIdOrder(['p1', 'p2'], 0, -1), ['p1', 'p2']);

  const filtered = filterAndSortCollections(sample, [], {
    query: 'winter',
    publication: 'published',
    category: 'all',
    sort: 'sortOrder',
  }, nowMs);
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 'c1');

  const errs = validateCollectionDraft({
    ...sample[0],
    title: 'A',
    slug: 'Bad Slug!',
    closingDateIst: '2026-10-01T10:00',
  });
  assert.ok(errs.title);
  assert.ok(errs.slug);
  assert.ok(errs.closingDateIst);
});

test('Phase 9.6.1 Drops helpers & evaluate-schedule backend contract', async () => {
  const drops: DropScheduleItem[] = [
    {
      id: 'd1',
      code: 'RELEASE 04A',
      title: 'Thermal Transit',
      phase: 'live',
      launchDateIst: '2026-12-01T10:00',
      endDateIst: '2026-12-30T23:59',
      campaignBannerUrl: '',
      productIds: ['p1'],
      preOrderEnabled: true,
      autoPublishBlockedReason: 'Manual',
    },
    {
      id: 'd2',
      code: 'RELEASE 05',
      title: 'Monochrome Tailoring',
      phase: 'upcoming',
      launchDateIst: '2027-01-10T10:00',
      endDateIst: '2027-02-01T23:59',
      campaignBannerUrl: '',
      productIds: [],
      preOrderEnabled: false,
      autoPublishBlockedReason: 'Scheduled',
    },
  ];

  const metrics = computeDropMetrics(drops);
  assert.equal(metrics.totalDrops, 2);
  assert.equal(metrics.liveCount, 1);
  assert.equal(metrics.upcomingCount, 1);
  assert.equal(metrics.preOrderEnabledCount, 1);
  assert.ok(formatIstWindowLabel('2026-12-01T10:00').includes('IST'));

  const invalidDrop = validateDropSchedule({
    ...drops[0],
    endDateIst: '2026-11-01T10:00',
  });
  assert.ok(invalidDrop.endDateIst);

  const origFetch = globalThis.fetch;
  let capturedUrl = '';
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    capturedUrl = String(input);
    return new Response(
      JSON.stringify({
        success: false,
        error: { code: 'SERVICE_UNAVAILABLE', message: 'Drop scheduler offline' },
      }),
      { status: 503, headers: { 'content-type': 'application/json' } }
    );
  }) as typeof fetch;

  try {
    await assert.rejects(
      () => evaluateAdminDropSchedule('d1', '2026-12-21T10:00:00Z'),
      /Drop scheduler offline/
    );
    assert.ok(capturedUrl.endsWith('/admin/drops/d1/evaluate-schedule'));
  } finally {
    globalThis.fetch = origFetch;
  }
});

test('Phase 9.6.1 Pre-Orders helpers: 8 statuses, email masking, metrics & validation', () => {
  assert.equal(PREORDER_STATUSES.length, 8);
  assert.equal(maskCustomerEmailForOps('siddharth@example.in'), 'si***@example.in');

  const sample: PreOrderCampaign[] = [
    {
      id: 'pre-1',
      productId: 'p1',
      productName: 'Vortex Puffer',
      skuPrefix: 'VDY-OW-15',
      isNewDraft: false,
      imageUrl: '',
      preOrderPriceInr: 20000,
      openDateIst: '2026-12-01T10:00',
      closeDateIst: '2026-12-20T23:59',
      estimatedDispatchDateIst: '2027-01-05',
      maxQuantityLimit: 50,
      reservedQty: 10,
      fulfilledQty: 2,
      pendingQty: 8,
      enabled: true,
      status: 'Open',
    },
  ];

  const m = computePreOrderMetrics(sample);
  assert.equal(m.openCount, 1);
  assert.equal(m.totalReservedUnits, 10);
  assert.equal(m.estimatedReservedBookInr, 200000);

  const f = filterAndSortPreOrders(sample, {
    query: 'vortex',
    status: 'Open',
    enabledFilter: 'enabled',
    sort: 'reservedDesc',
  });
  assert.equal(f.length, 1);

  const errs = validatePreOrderDraft({
    ...sample[0],
    preOrderPriceInr: 0,
    closeDateIst: '2026-11-01T10:00',
  });
  assert.ok(errs.preOrderPriceInr);
  assert.ok(errs.closeDateIst);
});

test('Phase 9.6.1 Discounts validation & Production V1 scope locks (?preview=qa disabled)', () => {
  const offer: DiscountOffer = {
    id: 'd-1',
    code: 'WINTER30',
    title: 'Winter Offer',
    type: 'percentage',
    value: 30,
    scope: 'collection',
    targetIds: ['col-1'],
    minOrderInr: 5000,
    startDateIst: '2026-01-01T00:00',
    endDateIst: '2099-12-31T23:59',
    usageLimit: 100,
    usageCount: 5,
    active: true,
  };
  assert.equal(classifyDiscountLifecycle(offer, Date.parse('2026-12-21T10:00:00+05:30')), 'active');
  assert.equal(classifyDiscountLifecycle({ ...offer, active: false }), 'paused');
  assert.equal(
    classifyDiscountLifecycle(offer, Date.parse('2100-02-01T00:00:00+05:30')),
    'expired'
  );

  const badOffer = validateDiscountDraft({
    ...offer,
    code: 'A',
    value: 95,
    endDateIst: '2025-01-01T00:00',
  });
  assert.ok(badOffer.code);
  assert.ok(badOffer.value);
  assert.ok(badOffer.endDateIst);

  assert.equal(isDevFixtureModeEnabled(), false);
  const discHtml = renderAdmin(React.createElement(DiscountsPage), '/discounts?preview=qa');
  assert.equal(discHtml.includes('Inspect Phase 9.6.1 Promotions UI'), false);
  const homeHtml = renderAdmin(React.createElement(HomepageEditorPage), '/homepage-editor?preview=qa');
  assert.equal(homeHtml.includes('Inspect Phase 9.6.1 Homepage Studio'), false);
});

test('Phase 9.6.1 SSR pages preserve v1.0 Lookbook gate & Light Command Center', () => {
  const colHtml = renderAdmin(React.createElement(CollectionsDropsContent), '/collections');
  assert.ok(colHtml.includes('Collections &amp; Drop Scheduler') || colHtml.includes('Collections & Drop Scheduler'));
  assert.equal(colHtml.includes('Editorial Looks'), false);
  assert.equal(colHtml.includes('New Look'), false);

  const preHtml = renderAdmin(React.createElement(PreOrdersContent), '/pre-orders');
  assert.ok(preHtml.includes('Pre-Order Management'));
});

test('Phase 9.6.1 Master Backlog contains all required categories and corrects roadmap', () => {
  const rel = path.resolve(process.cwd(), 'docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md');
  const root = path.resolve(process.cwd(), 'apps/admin/docs/VIDEYA_FRONTEND_MASTER_BACKLOG.md');
  const target = fs.existsSync(rel) ? rel : root;
  const content = fs.readFileSync(target, 'utf8');

  for (const idPrefix of [
    'DEMO-001',
    'DEMO-005',
    'AUTH-001',
    'AUTH-005',
    'ACCOUNT-001',
    'ACCOUNT-004',
    'MAPS-001',
    'REVIEWS-001',
    'RETURNS-001',
    'VIP-001',
    'PAYMENT-001',
    'PAYMENT-003',
    'THEME-001',
    'THEME-006',
    'GLASS-001',
    'GLASS-006',
    'MERCH-001',
    'MERCH-006',
    'RESP-001',
    'RESP-003',
    'ADMIN-001',
    'ADMIN-009',
    'QA-001',
  ]) {
    assert.ok(content.includes(idPrefix), `Missing required backlog ID: ${idPrefix}`);
  }
  assert.ok(content.includes('No `testing` branch merge'));
  assert.ok(content.includes('Phase 9.6.1 — Merchandising & Campaign Control Center'));
});
