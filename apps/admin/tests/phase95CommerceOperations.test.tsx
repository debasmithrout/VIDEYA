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
    location: { origin: 'http://localhost:5174', pathname: '/shipping', search: '' },
  },
  configurable: true,
});

import {
  classifyReturnMediaUrl,
  computeReturnsAnalytics,
  RETURN_STATUS_META,
} from '@/components/returns/returnDisplayHelpers';
import { ReturnEvidenceViewer } from '@/components/returns/ReturnEvidenceViewer';
import { computeReviewAnalytics } from '@/components/reviews/reviewDisplayHelpers';
import { ReviewDirectoryTable } from '@/components/reviews/ReviewDirectoryTable';
import { DeliveryVerificationStatus } from '@/components/shipping/DeliveryVerificationStatus';
import { ShipmentDetailDrawer } from '@/components/shipping/ShipmentDetailDrawer';
import {
  buildFactualShipmentTimeline,
  buildShippingChartsData,
  computeShippingOverview,
  filterAndSortShipments,
  getShipmentExceptionReason,
} from '@/components/shipping/shippingDisplayHelpers';
import { V1_ADMIN_SCOPE } from '@/config/v1Scope';
import { AdminAuthProvider } from '@/context/AdminAuthContext';
import { AdminStoreProvider } from '@/context/AdminStoreContext';
import { INITIAL_ORDERS, INITIAL_SHIPMENTS } from '@/fixtures/adminFixtures';
import { CustomersDeferredView, CustomersPage } from '@/pages/CustomersPage';
import { ReturnsManagementContent } from '@/pages/ReturnsPage';
import { ShippingManagementContent } from '@/pages/ShippingPage';
import type { AdminProductReview } from '@/types/reviews';
import { ALL_ADMIN_RETURN_STATUSES, type AdminReturnSummaryDto } from '@/types/returns';

function renderWithProviders(element: React.ReactElement, route = '/') {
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

test('Phase 9.5 Returns: mutually exclusive 13-state counts, financial separation, and media safety', () => {
  const sampleReturns: AdminReturnSummaryDto[] = ALL_ADMIN_RETURN_STATUSES.map((status, idx) => ({
    id: `ret-${idx}`,
    returnNumber: `RET-VDY-${26000 + idx}`,
    orderId: `ord-${idx}`,
    orderNumber: `VDY-${26000 + idx}`,
    customerId: `cust-${idx}`,
    customerName: `Client ${idx}`,
    requestType: idx % 2 === 0 ? 'return' : 'exchange',
    reason: 'size_fit',
    status,
    totalRequestedQty: 1,
    estimatedRefundInr: 1000,
    createdAt: '2026-12-01T10:00:00Z',
    updatedAt: '2026-12-01T12:00:00Z',
  }));

  for (const status of ALL_ADMIN_RETURN_STATUSES) {
    assert.ok(RETURN_STATUS_META[status], `Missing status metadata for ${status}`);
  }

  const summary = computeReturnsAnalytics(sampleReturns);
  const sumOfStatuses = summary.statusDistribution.reduce((acc, s) => acc + s.count, 0);
  assert.equal(sumOfStatuses, 13);
  assert.equal(summary.kpis.loadedCount, 13);
  // Financial pools remain strictly separated: Requested vs Approved Pipeline vs Settled Refunded
  assert.equal(summary.kpis.requestedEstimateInr, 1000);
  assert.equal(summary.kpis.approvedPipelineInr, 7000);
  assert.equal(summary.kpis.settledRefundedInr, 1000);

  // Media classification & XSS safety
  assert.equal(classifyReturnMediaUrl('https://res.cloudinary.com/demo/image/upload/coat.jpg'), 'image');
  assert.equal(classifyReturnMediaUrl('https://res.cloudinary.com/demo/video/upload/unbox.mp4'), 'video');
  assert.equal(classifyReturnMediaUrl('https://cdn.example.com/clip.webm?v=1'), 'video');
  assert.equal(classifyReturnMediaUrl('javascript:alert(1)'), 'unsafe');

  const mediaHtml = renderToStaticMarkup(
    React.createElement(ReturnEvidenceViewer, {
      returnNumber: 'RET-VDY-26001',
      evidenceUrls: [
        'https://res.cloudinary.com/demo/image/upload/coat.jpg',
        'https://res.cloudinary.com/demo/video/upload/unbox.mp4',
        'javascript:alert(1)',
      ],
    })
  );
  assert.ok(mediaHtml.includes('<video'));
  assert.ok(mediaHtml.includes('controls'));
  assert.equal(mediaHtml.includes('autoplay'), false);
  assert.ok(mediaHtml.includes('Unsupported evidence URL blocked safely'));

  const emptyMediaHtml = renderToStaticMarkup(
    React.createElement(ReturnEvidenceViewer, {
      returnNumber: 'RET-VDY-26002',
      evidenceUrls: [],
    })
  );
  assert.ok(emptyMediaHtml.includes('No customer photo or video evidence'));
});

test('Phase 9.5 Reviews: verifiedPurchase strictly excludes null/false and PII stays off main directory', () => {
  const baseReview: AdminProductReview = {
    id: 'REV-BASE',
    customerId: 'cus-01',
    customerDisplayName: 'Rohan Sengupta',
    customerEmail: 'rohan.s@example.in',
    orderId: 'ord-101',
    orderNumber: 'VDY-26024',
    orderItemId: 'li-1',
    productId: 'prod-vdy-01',
    productName: 'Kuro Architectural Blazer',
    productSku: 'VDY-TL-01',
    productCategory: 'tailoring',
    productImageUrl: '/img/blazer.jpg',
    rating: 5,
    title: 'Sharp tailored lapel',
    comment: 'Excellent drape and heavy structured finish.',
    submittedAt: '2026-12-03T10:00:00Z',
    verifiedPurchase: true,
    moderationStatus: 'pending',
    images: [],
    reports: [],
    reportCount: 0,
    moderationHistory: [],
    officialResponse: null,
  };

  const unverifiedFixture: AdminProductReview = {
    ...baseReview,
    id: 'REV-UNVERIFIED-1',
    verifiedPurchase: false,
  };
  const unknownFixture: AdminProductReview = {
    ...baseReview,
    id: 'REV-NULL-1',
    verifiedPurchase: null,
  };
  const verifiedFixture: AdminProductReview = {
    ...baseReview,
    id: 'REV-VERIFIED-1',
    verifiedPurchase: true,
    customerEmail: 'private.client@example.com',
  };

  const snap = computeReviewAnalytics([unverifiedFixture, unknownFixture, verifiedFixture]);
  assert.equal(snap.verifiedCountInView, 1);
  assert.equal(snap.unverifiedCountInView, 2);
  const starSum = snap.ratingDistribution.reduce((acc, b) => acc + b.count, 0);
  assert.equal(starSum, 3);

  const tableHtml = renderWithProviders(
    React.createElement(ReviewDirectoryTable, {
      reviews: [unverifiedFixture, unknownFixture, verifiedFixture],
      pagination: { page: 1, limit: 6, total: 3, totalPages: 1 },
      canModerate: true,
      selectedIds: [],
      onToggleSelect: () => {},
      onToggleSelectAllPending: () => {},
      onClearSelection: () => {},
      onInspectReview: () => {},
      onOpenLightbox: () => {},
      onRequestDialog: () => {},
      onPageChange: () => {},
      onResetFilters: () => {},
    })
  );
  // Raw customer email MUST NOT leak into main directory table
  assert.equal(tableHtml.includes('private.client@example.com'), false);
  // V1.0 Style Gallery remains disabled
  assert.equal(V1_ADMIN_SCOPE.enableStyleGalleryModeration, false);
});

test('Phase 9.5 Shipping: Shipment metrics, Delivery OTP secret isolation, and Map absence disclosure', () => {
  const metrics = computeShippingOverview(INITIAL_SHIPMENTS);
  assert.equal(metrics.totalShipments, INITIAL_SHIPMENTS.length);
  assert.equal(metrics.pendingManifestCount, 1);
  assert.equal(metrics.inTransitCount, 1);
  assert.equal(metrics.deliveredCount, 1);
  assert.equal(metrics.missingTrackingCount, 1);

  const charts = buildShippingChartsData(INITIAL_SHIPMENTS);
  const sliceTotal = charts.statusSlices.reduce((acc, s) => acc + s.count, 0);
  assert.equal(sliceTotal, INITIAL_SHIPMENTS.length);
  assert.ok(charts.courierRows.length >= 2);

  const pendingOnly = filterAndSortShipments(INITIAL_SHIPMENTS, {
    query: '',
    chip: 'exceptions',
    dispatchStatus: 'all',
    deliveryStatus: 'all',
    courier: 'all',
    sort: 'newest',
  });
  assert.equal(pendingOnly.length, 1);
  assert.equal(getShipmentExceptionReason(pendingOnly[0])?.label, 'Awaiting Manifest Pickup');

  const inTransitShipment = INITIAL_SHIPMENTS[1];
  const steps = buildFactualShipmentTimeline(inTransitShipment, INITIAL_ORDERS[1]);
  assert.equal(steps.length, 4);
  assert.ok(steps[2].state === 'active' || steps[2].state === 'completed');

  const otpRestrictedHtml = renderToStaticMarkup(
    React.createElement(DeliveryVerificationStatus, {
      shipment: { ...inTransitShipment, deliveryStatus: 'out_for_delivery' },
      linkedOrder: INITIAL_ORDERS[1],
      canIssueOtp: false,
      busyAction: false,
      onRequestIssueOtp: () => {},
    })
  );
  assert.equal(otpRestrictedHtml.includes('Issue Delivery OTP'), false);
  assert.ok(otpRestrictedHtml.includes('Requires'));

  const otpAllowedHtml = renderToStaticMarkup(
    React.createElement(DeliveryVerificationStatus, {
      shipment: { ...inTransitShipment, deliveryStatus: 'out_for_delivery' },
      linkedOrder: INITIAL_ORDERS[1],
      canIssueOtp: true,
      busyAction: false,
      onRequestIssueOtp: () => {},
    })
  );
  assert.ok(otpAllowedHtml.includes('Issue Delivery OTP'));
  assert.ok(otpAllowedHtml.includes('Raw OTP codes remain hidden'));

  const drawerHtml = renderWithProviders(
    React.createElement(ShipmentDetailDrawer, {
      shipment: inTransitShipment,
      linkedOrder: INITIAL_ORDERS[1],
      canReadOrders: true,
      canReadReturns: true,
      canWriteShipping: true,
      canIssueOtp: true,
      onClose: () => {},
      onManifestShipment: async () => {},
      onIssueDeliveryOtp: async () => ({ expiresAt: '2026-12-21T12:00:00Z', sent: true }),
    })
  );
  assert.ok(drawerHtml.includes('Live Route Map &amp; Driver GPS Telemetry Unavailable'));
  assert.ok(drawerHtml.includes('Shipment &amp; Dispatch Dossier'));
});

test('Phase 9.5 Regression & Production Guard: Returns/Shipping render cleanly and Customers ?preview=qa stays blocked in PROD', () => {
  const returnsHtml = renderWithProviders(React.createElement(ReturnsManagementContent), '/returns');
  assert.ok(returnsHtml.includes('Returns &amp; Size Exchanges'));

  const shippingHtml = renderWithProviders(React.createElement(ShippingManagementContent), '/shipping');
  assert.ok(shippingHtml.includes('Shipping &amp; Delivery Management'));

  // Under production test runtime (__VIDEYA_PREVIEW_DEMO__=false, DEV=false), ?preview=qa MUST remain blocked
  const custHtml = renderWithProviders(
    React.createElement(CustomersPage),
    '/customers?preview=qa'
  );
  assert.equal(custHtml.includes('Open QA Preview Only'), false);
  assert.equal(custHtml.includes('Inspect Phase 9.4 CRM'), false);
  assert.equal(custHtml.includes('Customer Intelligence &amp; VIP Loyalty Center'), false);

  const deferredHtml = renderWithProviders(
    React.createElement(CustomersDeferredView, { canPreviewQa: false }),
    '/customers?preview=qa'
  );
  assert.ok(deferredHtml.includes('Customer Directory Deferred to v1.1'));
  assert.equal(deferredHtml.includes('Open QA Preview Only'), false);
});
